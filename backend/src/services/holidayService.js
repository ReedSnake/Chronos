const { createHash } = require('node:crypto');
const AppError = require('../utils/AppError');
const Event = require('../models/Event');

const providerCache = new Map();
const syncCache = new Map();
const TTL = 12 * 60 * 60 * 1000;
const MAX_CACHE = 256;
const BASE = 'https://date.nager.at/api/v3/PublicHolidays';

function unavailable() {
  return new AppError('National holidays are temporarily unavailable', 503, 'HOLIDAYS_UNAVAILABLE');
}

function normalizeHolidays(payload, country, year) {
  if (!Array.isArray(payload) || payload.length > 1000) throw unavailable();
  const result = new Map();
  for (const item of payload) {
    if (!item || item.countryCode !== country || item.global !== true || !item.types?.includes('Public')) continue;
    if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !item.date.startsWith(`${year}-`)) continue;
    const date = new Date(`${item.date}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== item.date) continue;
    if (typeof item.localName !== 'string' || typeof item.name !== 'string' || !item.localName.trim() || !item.name.trim()) continue;
    const id = item.date.replaceAll('-', '') + createHash('sha256').update(JSON.stringify([country, item.date, item.name, item.localName])).digest('hex').slice(0, 16);
    result.set(id, {
      _id: id,
      type: 'holiday',
      title: item.localName.slice(0, 200),
      internationalName: item.name.slice(0, 200),
      startsAt: date,
      date,
      categories: ['holiday'],
      createdByUserId: null,
    });
  }
  return [...result.values()];
}

async function fetchHolidays(country, year) {
  if (!/^[A-Z]{2}$/.test(country || '') || !Number.isInteger(year) || year < 1900 || year > 2100) {
    throw new AppError('Holiday year or country is not supported', 400, 'HOLIDAYS_RANGE_UNSUPPORTED');
  }
  const key = `${country}:${year}`;
  const existing = providerCache.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.promise;
  const promise = (async () => {
    try {
      const response = await fetch(`${BASE}/${year}/${country}`, {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw unavailable();
      return normalizeHolidays(await response.json(), country, year);
    } catch (error) {
      if (error?.code === 'HOLIDAYS_UNAVAILABLE') throw error;
      throw unavailable();
    }
  })();
  if (providerCache.size >= MAX_CACHE) providerCache.delete(providerCache.keys().next().value);
  providerCache.set(key, { promise, expiresAt: Date.now() + TTL });
  try { return await promise; } catch (error) {
    if (providerCache.get(key)?.promise === promise) providerCache.delete(key);
    throw error;
  }
}

function yearWindow(year) {
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

async function refreshHolidayYear(calendar, year) {
  const { from, to } = yearWindow(year);
  const query = { calendarId: calendar._id, type: 'holiday', date: { $gte: from, $lt: to } };
  const stored = await Event.find(query).lean();
  try {
    const holidays = await fetchHolidays(calendar.countryCode, year);
    if (holidays.length) {
      await Event.bulkWrite(holidays.map((holiday) => ({
        updateOne: {
          filter: { _id: holiday._id, calendarId: calendar._id },
          update: { $set: {
            type: holiday.type,
            title: holiday.title,
            internationalName: holiday.internationalName,
            startsAt: holiday.startsAt,
            date: holiday.date,
            categories: holiday.categories,
            createdByUserId: null,
          } },
          upsert: true,
        },
      })), { ordered: false });
    }
    const ids = holidays.map((holiday) => holiday._id);
    await Event.deleteMany({ ...query, _id: { $nin: ids } });
  } catch (error) {
    if (!stored.length || error?.code !== 'HOLIDAYS_UNAVAILABLE') throw error;
  }
}

async function ensureHolidayYear(calendar, year) {
  const key = `${calendar.countryCode}:${year}`;
  const existing = syncCache.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.promise;
  const promise = refreshHolidayYear(calendar, year);
  if (syncCache.size >= MAX_CACHE) syncCache.delete(syncCache.keys().next().value);
  syncCache.set(key, { promise, expiresAt: Date.now() + TTL });
  try { return await promise; } catch (error) {
    if (syncCache.get(key)?.promise === promise) syncCache.delete(key);
    throw error;
  }
}

function withCalendar(event, calendar) {
  return {
    ...event,
    _id: String(event._id),
    calendarId: String(calendar._id),
    color: calendar.color,
  };
}

async function listHolidays(calendar, filters, from, to) {
  if (!calendar.countryCode || (filters.types.length && !filters.types.includes('holiday')) ||
      (filters.categories.length && !filters.categories.includes('holiday'))) return [];
  const years = [];
  for (let year = from.getUTCFullYear(); year <= to.getUTCFullYear(); year += 1) years.push(year);
  await Promise.all(years.map((year) => ensureHolidayYear(calendar, year)));
  const records = await Event.find({
    calendarId: calendar._id,
    type: 'holiday',
    date: { $gte: from, $lte: to },
  }).lean();
  return records.map((event) => withCalendar(event, calendar));
}

async function getHoliday(calendar, id) {
  if (!calendar.countryCode || !/^\d{8}[a-f0-9]{16}$/.test(id)) return null;
  const year = Number(id.slice(0, 4));
  if (year < 1900 || year > 2100) return null;
  await ensureHolidayYear(calendar, year);
  const event = await Event.findOne({ _id: id, calendarId: calendar._id, type: 'holiday' }).lean();
  return event ? withCalendar(event, calendar) : null;
}

module.exports = { listHolidays, getHoliday, normalizeHolidays };
