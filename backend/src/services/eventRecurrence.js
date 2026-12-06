const AppError = require('../utils/AppError');
const DAY_MS = 86400000;
const MAX_OCCURRENCES = 25000;
const formatterCache = new Map();

function formatter(timeZone) {
  if (!formatterCache.has(timeZone)) formatterCache.set(timeZone, new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }));
  return formatterCache.get(timeZone);
}

function localParts(date, timeZone) {
  const result = Object.fromEntries(formatter(timeZone).formatToParts(date)
    .filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));
  return { ...result, millisecond: date.getUTCMilliseconds() };
}

function localAsUtc(parts) {
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, parts.millisecond);
}

function fromLocalParts(parts, timeZone) {
  const target = localAsUtc(parts);
  let guess = target;
  for (let i = 0; i < 4; i += 1) {
    const shown = localAsUtc(localParts(new Date(guess), timeZone));
    const next = guess + target - shown;
    if (next === guess) break;
    guess = next;
  }
  // A wall time in a DST gap does not exist; move forward to the first possible
  // local time instead of moving the occurrence into the previous day.
  if (localAsUtc(localParts(new Date(guess), timeZone)) < target) {
    guess += target - localAsUtc(localParts(new Date(guess), timeZone));
  }
  return new Date(guess);
}

function dayNumber(parts) { return Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS; }
function dateAtIndex(anchor, interval, index, timeZone) {
  let year = anchor.year;
  let month = anchor.month;
  let day = anchor.day;
  if (interval === 'daily' || interval === 'weekly') {
    const next = new Date(Date.UTC(year, month - 1, day + index * (interval === 'weekly' ? 7 : 1)));
    year = next.getUTCFullYear(); month = next.getUTCMonth() + 1; day = next.getUTCDate();
  } else if (interval === 'monthly') {
    const first = new Date(Date.UTC(year, month - 1 + index, 1));
    year = first.getUTCFullYear(); month = first.getUTCMonth() + 1;
    day = Math.min(day, new Date(Date.UTC(year, month, 0)).getUTCDate());
  } else if (interval === 'yearly') {
    year += index;
    day = Math.min(day, new Date(Date.UTC(year, month, 0)).getUTCDate());
  }
  return fromLocalParts({ ...anchor, year, month, day }, timeZone);
}

function firstIndex(anchor, interval, start, timeZone) {
  const target = localParts(start, timeZone);
  let estimate = 0;
  if (interval === 'daily') estimate = dayNumber(target) - dayNumber(anchor);
  if (interval === 'weekly') estimate = Math.floor((dayNumber(target) - dayNumber(anchor)) / 7);
  if (interval === 'monthly') estimate = (target.year - anchor.year) * 12 + target.month - anchor.month;
  if (interval === 'yearly') estimate = target.year - anchor.year;
  return Math.max(0, estimate - 2);
}

function occurrenceAt(event, occurrenceStart, timeZone) {
  const source = event?.toObject ? event.toObject() : event;
  const startsAt = new Date(source.startsAt);
  const endsAt = source.endsAt ? new Date(source.endsAt) : null;
  const duration = endsAt ? Math.max(0, endsAt - startsAt) : 0;
  const shift = occurrenceStart.getTime() - startsAt.getTime();
  const shifted = (value) => value ? new Date(new Date(value).getTime() + shift) : null;
  return {
    ...source,
    startsAt: occurrenceStart,
    endsAt: shifted(source.endsAt),
    deadline: shifted(source.deadline),
    remindAt: shifted(source.remindAt),
    date: shifted(source.date),
    occurrenceId: `${source._id}@${occurrenceStart.toISOString()}`,
    isOccurrence: true,
  };
}

function isScheduledOccurrence(event, occurrenceStart, timeZone) {
  const startsAt = new Date(event.startsAt);
  if (!event.isRecurring || !event.recurrenceInterval || occurrenceStart < startsAt) return false;
  const zone = event.type === 'holiday' ? 'UTC' : timeZone;
  if (event.recurrenceEndDate) {
    const end = new Date(event.recurrenceEndDate);
    if (end.toISOString().endsWith('T23:59:59.999Z')) {
      const local = localParts(occurrenceStart, zone);
      const occurrenceDay = `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
      if (occurrenceDay > end.toISOString().slice(0, 10)) return false;
    } else if (occurrenceStart > end) return false;
  }
  const anchor = localParts(startsAt, zone);
  const index = firstIndex(anchor, event.recurrenceInterval, new Date(occurrenceStart.getTime() - 3 * DAY_MS), zone);
  for (let current = index; current < index + 8; current += 1) {
    const candidate = dateAtIndex(anchor, event.recurrenceInterval, current, zone);
    if (candidate.getTime() === occurrenceStart.getTime()) return true;
    if (candidate > new Date(occurrenceStart.getTime() + 3 * DAY_MS)) break;
  }
  return false;
}

function effectiveStart(event) {
  if (event.type === 'task') return new Date(event.deadline || event.startsAt);
  if (event.type === 'reminder') return new Date(event.remindAt || event.startsAt);
  if (event.type === 'holiday') return new Date(event.date || event.startsAt);
  return new Date(event.startsAt);
}

function overlapsRange(event, from, to) {
  const start = effectiveStart(event);
  const end = event.type === 'arrangement' && event.endsAt ? new Date(event.endsAt) : start;
  return start <= to && end >= from;
}

function occurrencesForEvent(event, from, to, timeZone = 'UTC', exceptions = []) {
  const startsAt = new Date(event.startsAt);
  const endsAt = event.endsAt ? new Date(event.endsAt) : null;
  const duration = endsAt ? Math.max(0, endsAt - startsAt) : 0;
  if (!event.isRecurring || !event.recurrenceInterval) {
    return startsAt <= to && (endsAt || startsAt) >= from ? [{ ...event, startsAt }] : [];
  }
  const zone = event.type === 'holiday' ? 'UTC' : timeZone;
  const anchor = localParts(startsAt, zone);
  const lookBack = new Date(from.getTime() - duration);
  const index = firstIndex(anchor, event.recurrenceInterval, lookBack, zone);
  const exceptionByStart = new Map(exceptions.map((exception) => [
    new Date(exception.originalStartAt).toISOString(),
    exception,
  ]));
  const output = [];
  const seen = new Set();
  const end = event.recurrenceEndDate ? new Date(event.recurrenceEndDate) : null;
  // A date-only recurrenceEndDate is stored as the end of that UTC day.
  // Interpret its calendar DAY in the requested time zone, not as a UTC instant.
  const endIsCalendarDay = end?.toISOString().endsWith('T23:59:59.999Z');
  const endDay = endIsCalendarDay ? end.toISOString().slice(0, 10) : null;
  // The index is advanced arithmetically even for a series created years ago.
  for (let i = index; ; i += 1) {
    if (output.length > MAX_OCCURRENCES) throw new AppError('Too many occurrences in the selected range', 400, 'EVENT_RANGE_TOO_LARGE');
    const occurrenceStart = dateAtIndex(anchor, event.recurrenceInterval, i, zone);
    if (occurrenceStart > to) break;
    if (endDay) {
      const local = localParts(occurrenceStart, zone);
      const dateKey = `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
      if (dateKey > endDay) break;
    } else if (end && occurrenceStart > end) break;
    if (occurrenceStart < startsAt || occurrenceStart.getTime() + duration < from.getTime()) continue;
    const key = occurrenceStart.toISOString();
    seen.add(key);
    const exception = exceptionByStart.get(key);
    if (exception?.isCancelled) continue;
    const occurrence = occurrenceAt(event, occurrenceStart, zone);
    Object.assign(occurrence, exception?.overrides?.toObject?.() || exception?.overrides || {});
    if (overlapsRange(occurrence, from, to)) output.push(occurrence);
  }
  for (const exception of exceptions) {
    const occurrenceStart = new Date(exception.originalStartAt);
    const key = occurrenceStart.toISOString();
    if (seen.has(key) || exception.isCancelled || !isScheduledOccurrence(event, occurrenceStart, zone)) continue;
    const occurrence = occurrenceAt(event, occurrenceStart, zone);
    Object.assign(occurrence, exception.overrides?.toObject?.() || exception.overrides || {});
    if (overlapsRange(occurrence, from, to)) output.push(occurrence);
  }
  return output;
}

module.exports = {
  MAX_OCCURRENCES, occurrencesForEvent, occurrenceAt,
  localParts, fromLocalParts, isScheduledOccurrence,
};
