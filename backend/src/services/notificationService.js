const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const Notification = require('../models/Notification');
const Calendar = require('../models/Calendar');
const CalendarMember = require('../models/CalendarMember');
const Event = require('../models/Event');
const EventOccurrenceException = require('../models/EventOccurrenceException');
const logger = require('../config/logger');
const { CATCH_UP_MS, DEADLINE_LEAD_MS, dueReminders, reminderRecord, welcomeRecord,
  upcomingDeadlines, deadlineRecord, calendarRecipients, changeRecord } = require('./notificationModel');

async function insertOnce(record) {
  try {
    await Notification.updateOne({ _id: record._id }, { $setOnInsert: { ...record, createdAt: new Date(), updatedAt: new Date() } }, { upsert: true, timestamps: false });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

async function ensureWelcome(user) {
  if (user.welcomeNotificationEnabled && user.emailVerifiedAt) await insertOnce(welcomeRecord(user));
}

async function accessFilter(userId) {
  const memberships = await CalendarMember.find({ userId }).select('calendarId').lean();
  const calendars = await Calendar.find({ $or: [{ ownerUserId: userId }, { _id: { $in: memberships.map(m => m.calendarId) } }] }).select('_id').lean();
  return { userId, $or: [{ kind: 'welcome' }, { calendarId: { $in: calendars.map(c => c._id) } }] };
}

async function list(user) {
  await ensureWelcome(user);
  const filter = await accessFilter(user._id);
  const [rows, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ readAt: 1, dueAt: -1, _id: -1 }).limit(100).lean(),
    Notification.countDocuments({ ...filter, readAt: null }),
  ]);
  return { notifications: rows.map(row => ({ id: row._id, kind: row.kind, title: row.title, calendarName: row.calendarName || '', eventAt: row.eventAt || null, calendarId: row.calendarId, eventId: row.eventId, occurrenceId: row.occurrenceId, dueAt: row.dueAt, readAt: row.readAt || null })), unreadCount };
}

async function markRead(userId, id) {
  const filter = await accessFilter(userId);
  await Notification.updateMany({ ...filter, readAt: null, ...(id ? { _id: id } : {}) }, { $set: { readAt: new Date() } });
}

async function movedOccurrenceEventIds(from, to) {
  const rows = await EventOccurrenceException.find({
    isCancelled: false,
    $or: ['startsAt', 'deadline', 'remindAt', 'date', 'endsAt'].map((field) => ({
      [`overrides.${field}`]: { $gte: from, $lte: to },
    })),
  }).select('eventId').lean();
  return [...new Set(rows.map((row) => String(row.eventId)))];
}

async function generateDueReminders(from, to) {
  const movedEventIds = await movedOccurrenceEventIds(from, to);
  const query = { type: 'reminder', status: { $ne: 'canceled' }, $or: [
    { isRecurring: { $ne: true }, startsAt: { $gte: from, $lte: to } },
    { isRecurring: true, startsAt: { $lte: to }, $or: [{ recurrenceEndDate: null }, { recurrenceEndDate: { $gte: new Date(from.getTime() - 2 * 86400000) } }] },
    ...(movedEventIds.length ? [{ _id: { $in: movedEventIds } }] : []),
  ] };
  // Process a bounded cursor rather than loading every event into memory.
  for await (const event of Event.find(query).lean().cursor()) {
    const calendar = await Calendar.findOne({ _id: event.calendarId, isArchived: { $ne: true } }).select('ownerUserId').lean();
    if (!calendar) continue;
    const exceptions = event.isRecurring
      ? await EventOccurrenceException.find({ eventId: event._id }).lean()
      : [];
    const due = dueReminders(event, from, to, 'UTC', exceptions);
    if (!due.length) continue;
    const members = await CalendarMember.find({ calendarId: calendar._id }).select('userId createdAt').lean();
    for (const occurrence of due) {
      const recipients = new Set([String(calendar.ownerUserId), ...members.filter(member => !member.createdAt || member.createdAt <= occurrence.startsAt).map(member => String(member.userId))]);
      for (const userId of recipients) await insertOnce(reminderRecord(userId, occurrence));
    }
  }
}

async function generateUpcomingDeadlines(now) {
  const end = new Date(now.getTime() + DEADLINE_LEAD_MS);
  const movedEventIds = await movedOccurrenceEventIds(now, end);
  const query = { type: 'task', status: { $in: ['todo', 'in_progress'] }, $or: [
    { isRecurring: { $ne: true }, startsAt: { $gt: now, $lte: end } },
    { isRecurring: true, startsAt: { $lte: end }, $or: [{ recurrenceEndDate: null }, { recurrenceEndDate: { $gte: new Date(now.getTime() - 2 * 86400000) } }] },
    ...(movedEventIds.length ? [{ _id: { $in: movedEventIds } }] : []),
  ] };
  for await (const event of Event.find(query).lean().cursor()) {
    const calendar = await Calendar.findOne({ _id: event.calendarId, isArchived: { $ne: true } }).select('ownerUserId name').lean();
    if (!calendar) continue;
    const exceptions = event.isRecurring
      ? await EventOccurrenceException.find({ eventId: event._id }).lean()
      : [];
    const upcoming = upcomingDeadlines(event, now, 'UTC', exceptions);
    if (!upcoming.length) continue;
    const members = await CalendarMember.find({ calendarId: calendar._id }).select('userId').lean();
    for (const occurrence of upcoming) {
      for (const userId of calendarRecipients(calendar, members)) await insertOnce(deadlineRecord(userId, occurrence, calendar, now));
    }
  }
}

// Notification delivery must not turn a successfully persisted calendar edit into a failed API request.
async function notifyCalendarChange(calendar, actorUserId, kind, event = null) {
  if (!calendar || calendar.isHolidayCalendar) return;
  try {
    const members = await CalendarMember.find({ calendarId: calendar._id }).select('userId').lean();
    if (!members.length) return;
    const changeId = randomUUID();
    const now = new Date();
    for (const userId of calendarRecipients(calendar, members, actorUserId)) {
      await insertOnce(changeRecord(userId, calendar, kind, event, changeId, now));
    }
  } catch (error) {
    logger.warn({ code: error.code || 'CALENDAR_NOTIFICATION_FAILED' }, 'Calendar change notification delivery failed');
  }
}

function startNotificationWorker() {
  let stopped = false;
  let timer;
  let running;
  let lastSuccessfulScan;
  const tick = async () => {
    if (stopped) return;
    try {
      if (mongoose.connection.readyState === 1) {
        const now = new Date();
        const from = new Date(Math.max(now.getTime() - CATCH_UP_MS, lastSuccessfulScan ? lastSuccessfulScan.getTime() - 120000 : 0));
        await generateDueReminders(from, now);
        lastSuccessfulScan = now;
        await generateUpcomingDeadlines(now);
      }
    } catch (error) {
      logger.warn({ code: error.code || 'NOTIFICATION_SCAN_FAILED' }, 'Scheduled notification scan failed');
    } finally {
      if (!stopped) { timer = setTimeout(run, 30000); timer.unref(); }
    }
  };
  function run() { running = tick(); }
  run();
  return async () => { stopped = true; clearTimeout(timer); await running; };
}

module.exports = { ensureWelcome, list, markRead, generateDueReminders, generateUpcomingDeadlines, notifyCalendarChange, startNotificationWorker };
