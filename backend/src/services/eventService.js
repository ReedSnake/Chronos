const { listHolidays, getHoliday } = require('./holidayService');
const Calendar = require('../models/Calendar');
const Event = require('../models/Event');
const EventOccurrenceException = require('../models/EventOccurrenceException');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const { notifyCalendarChange } = require('./notificationService');
const { getUserCalendarAccess } = require('./calendarService');
const { occurrencesForEvent, occurrenceAt, isScheduledOccurrence, MAX_OCCURRENCES } = require('./eventRecurrence');
const { resolveAttachments } = require('./eventAttachments');
const { hasCalendarRole } = require('../constants/calendarRoles');

function attendeeResponse(attendee) {
  return {
    email: attendee.email,
    expiresAt: attendee.expiresAt || null,
    inviteStatus: attendee.inviteStatus,
    invitationSentAt: attendee.invitationSentAt || null,
  };
}

function eventResponse(event) {
  return {
    id: String(event._id),
    calendarId: String(event.calendarId),
    createdBy: event.createdByUserId ? {
      type: 'user',
      id: String(event.createdByUserId),
    } : null,
    occurrenceId: event.occurrenceId || null,
    isOccurrence: Boolean(event.isOccurrence),
    type: event.type,
    title: event.title,
    description: event.description || '',
    color: event.color,
    isRecurring: Boolean(event.isRecurring),
    recurrenceInterval: event.recurrenceInterval || null,
    recurrenceEndDate: event.recurrenceEndDate || null,
    startsAt: event.startsAt,
    endsAt: event.endsAt || null,
    locationUrl: event.locationUrl || null,
    status: event.status || null,
    attendees: (event.attendees || []).map(attendeeResponse),
    categories: event.categories || [],
    attachments: (event.attachments || []).map(a=>({id:a.id,name:a.name,mimeType:a.mimeType,size:a.size})),
    deadline: event.deadline || null,
    subCategory: event.subCategory || null,
    remindAt: event.remindAt || null,
    date: event.date || null,
    internationalName: event.internationalName || null,
    createdAt: event.createdAt || null,
    updatedAt: event.updatedAt || null,
  };
}

function windowForFilters(filters) {
  const now = Date.now();
  const from = filters.from || (filters.to ? new Date(filters.to.getTime() - 90 * 86400000) : new Date(now - 30 * 86400000));
  const to = filters.to || new Date(from.getTime() + 90 * 86400000);
  return { from, to };
}

function baseEventQuery(calendarId, filters, from, to) {
  return {
    calendarId,
    ...(filters.types.length ? { type: { $in: filters.types } } : {}),
    ...(filters.categories.length ? { categories: { $in: filters.categories } } : {}),
    startsAt: { $lte: to },
    $or: [
      { isRecurring: true, $or: [{ recurrenceEndDate: null }, { recurrenceEndDate: { $gte: new Date(from.getTime() - 2 * 86400000) } }] },
      { isRecurring: { $ne: true }, $or: [{ startsAt: { $gte: from } }, { endsAt: { $gte: from } }] },
    ],
  };
}

async function listEvents(calendarId, filters, timeZone = 'UTC', holidayCalendar = null) {
  const { from, to } = windowForFilters(filters);
  if (to - from > 3653 * 86400000) {
    throw new AppError('The event range cannot exceed 3653 days', 400, 'EVENT_RANGE_TOO_LARGE');
  }
  if (holidayCalendar) {
    const records = await listHolidays(holidayCalendar, filters, from, to);
    records.sort((a, b) => a.startsAt - b.startsAt || String(a._id).localeCompare(String(b._id)));
    const total = records.length;
    return { events: records.slice((filters.page - 1) * filters.limit, filters.page * filters.limit).map(eventResponse), pagination: { page: filters.page, limit: filters.limit, total, totalPages: Math.max(1, Math.ceil(total / filters.limit)) } };
  }
  const movedExceptions = await EventOccurrenceException.find({
    calendarId,
    isCancelled: false,
    $or: ['startsAt', 'deadline', 'remindAt', 'date', 'endsAt'].map((field) => ({
      [`overrides.${field}`]: { $gte: from, $lte: to },
    })),
  }).select('eventId').lean();
  const movedEventIds = [...new Set(movedExceptions.map((item) => String(item.eventId)))];
  const eventQuery = baseEventQuery(calendarId, filters, from, to);
  if (movedEventIds.length) {
    eventQuery.$or.push({
      _id: { $in: movedEventIds },
      ...(filters.types.length ? { type: { $in: filters.types } } : {}),
      ...(filters.categories.length ? { categories: { $in: filters.categories } } : {}),
    });
  }
  const records = await Event.find(eventQuery).limit(10001).lean();
  if (records.length > 10000) throw new AppError('Too many events in the selected range', 400, 'EVENT_RANGE_TOO_LARGE');
  const recurringIds = records.filter((record) => record.isRecurring).map((record) => record._id);
  const exceptions = recurringIds.length
    ? await EventOccurrenceException.find({ calendarId, eventId: { $in: recurringIds } }).lean()
    : [];
  const exceptionsByEvent = new Map();
  for (const exception of exceptions) {
    const key = String(exception.eventId);
    const values = exceptionsByEvent.get(key) || [];
    values.push(exception);
    exceptionsByEvent.set(key, values);
  }
  const result = [];
  for (const record of records) {
    result.push(...occurrencesForEvent(record, from, to, timeZone, exceptionsByEvent.get(String(record._id)) || []));
    if (result.length > MAX_OCCURRENCES) throw new AppError('Too many occurrences in the selected range', 400, 'EVENT_RANGE_TOO_LARGE');
  }
  result.sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)
    || String(a._id).localeCompare(String(b._id)));
  const total = result.length;
  const events = result.slice((filters.page - 1) * filters.limit, filters.page * filters.limit);
  return {
    events: events.map(eventResponse),
    pagination: { page: filters.page, limit: filters.limit, total, totalPages: Math.max(1, Math.ceil(total / filters.limit)) },
  };
}

async function listCalendarEvents(userId, calendarId, filters) {
  const { calendar } = await getUserCalendarAccess(userId, calendarId, 'viewer');
  if (filters.title) {
    // Search saved records by either holiday name, event title, or recognized type, without date limits.
    const escaped = filters.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameMatch = { $regex: escaped, $options: 'i' };
    const query = {
      calendarId,
      $or: [
        { title: nameMatch },
        { type: 'holiday', internationalName: nameMatch },
        ...(filters.searchTypes?.length ? [{ type: { $in: filters.searchTypes } }] : []),
      ],
      ...(filters.types.length ? { type: { $in: filters.types } } : {}),
      ...(filters.categories.length ? { categories: { $in: filters.categories } } : {}),
    };
    const [records, total] = await Promise.all([
      Event.find(query).sort({ startsAt: -1, _id: 1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit).lean(),
      Event.countDocuments(query),
    ]);
    return { events: records.map(record => eventResponse(calendar?.isHolidayCalendar ? { ...record, color: calendar.color } : record)), pagination: { page: filters.page, limit: filters.limit, total, totalPages: Math.max(1, Math.ceil(total / filters.limit)) } };
  }
  return listEvents(calendarId, filters, 'UTC', calendar?.isHolidayCalendar ? calendar : null);
}

async function listSharedCalendarEvents(link, filters) {
  // A public link can only read; recurrence is anchored to UTC instants.
  const calendar = await Calendar.findById(link.calendarId);
  if (!calendar) throw new AppError('Calendar not found', 404, 'CALENDAR_NOT_FOUND');
  if (calendar.isHolidayCalendar) throw missing();
  const result = await listEvents(link.calendarId, filters);
  // Shared links do not grant access to private file metadata or content.
  return {...result,events:result.events.map(event=>({...event,attachments:[]}))};
}

function missing() { return new AppError('Event not found', 404, 'EVENT_NOT_FOUND'); }

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function handleEventValidationError(error) {
  if (error?.name === 'VersionError') throw new AppError('Event changed; reload and try again', 409, 'EVENT_CHANGED');
  if (['ValidationError', 'CastError'].includes(error?.name)) {
    throw new AppError('Invalid event fields', 400, 'VALIDATION_ERROR');
  }
  throw error;
}

async function getCalendarEvent(userId, calendarId, eventId, occurrence = null) {
  const { calendar } = await getUserCalendarAccess(userId, calendarId, 'viewer');
  const event = calendar?.isHolidayCalendar
    ? await getHoliday(calendar, eventId) : await Event.findOne({ _id: eventId, calendarId });
  if (!event) throw missing();
  if (occurrence) {
    if (!isScheduledOccurrence(event, occurrence.occurrenceStartAt, 'UTC')) throw missing();
    const exception = await EventOccurrenceException.findOne({
      calendarId, eventId, originalStartAt: occurrence.occurrenceStartAt,
    }).lean();
    if (exception?.isCancelled) throw missing();
    const result = occurrenceAt(event, occurrence.occurrenceStartAt, 'UTC');
    Object.assign(result, exception?.overrides || {});
    return eventResponse(result);
  }
  return eventResponse(event);
}

function validateRecurrenceBound(event) {
  if (!event.isRecurring || !event.recurrenceEndDate) return;
  const start = new Date(event.startsAt);
  const end = new Date(event.recurrenceEndDate);
  if (end.toISOString().endsWith('T23:59:59.999Z')) {
    const startDay = start.toISOString().slice(0, 10);
    if (end.toISOString().slice(0, 10) < startDay) {
      throw new AppError('Recurrence end precedes the first event', 400, 'VALIDATION_ERROR');
    }
  } else if (end < start) {
    throw new AppError('Recurrence end precedes the first event', 400, 'VALIDATION_ERROR');
  }
}

async function createCalendarEvent(userId, calendarId, values) {
  const { calendar } = await getUserCalendarAccess(userId, calendarId, 'editor');
  if (Object.hasOwn(values,'attachments')) Object.assign(values,resolveAttachments(values.attachments));
  validateRecurrenceBound(values);
  try {
    const event = await Event.create({
      ...values,
      calendarId,
      createdByUserId: userId,
    });
    await notifyCalendarChange(calendar, userId, 'event_created', event);
    return eventResponse(event);
  } catch (error) { handleEventValidationError(error); }
}

async function updateCalendarEvent(userId, calendarId, eventId, validateValues, occurrence = null, applyTo = null) {
  const { calendar, role } = await getUserCalendarAccess(userId, calendarId);
  if (calendar.isHolidayCalendar) {
    throw new AppError('National holidays are read-only', 403, 'HOLIDAY_CALENDAR_READ_ONLY');
  }
  if (!hasCalendarRole(role, 'editor')) {
    throw new AppError('You cannot edit events in this calendar', 403, 'EVENT_EDIT_FORBIDDEN');
  }
  const event = await Event.findOne({ _id: eventId, calendarId }).select('+attendees.inviteToken +attendees.lastInviteAttemptAt +attachmentData');
  if (!event) throw missing();
  if (role === 'editor' && String(event.createdByUserId) !== String(userId)) {
    throw new AppError('Editors can only edit events they created', 403, 'EVENT_EDIT_FORBIDDEN');
  }
  if ((event.isRecurring && !applyTo) || (occurrence && !event.isRecurring)) {
    throw new AppError('A recurring event requires a valid mutation scope', 400, 'INVALID_RECURRENCE_SCOPE');
  }
  if (occurrence) {
    if (!isScheduledOccurrence(event, occurrence.occurrenceStartAt, 'UTC')) throw missing();
    const existing = await EventOccurrenceException.findOne({
      calendarId, eventId, originalStartAt: occurrence.occurrenceStartAt,
    }).lean();
    if (existing?.isCancelled) throw missing();
    const currentOccurrence = occurrenceAt(event, occurrence.occurrenceStartAt, 'UTC');
    Object.assign(currentOccurrence, existing?.overrides || {});
    const values = validateValues(event.type);
    if (values.attendees) {
      const currentAttendees = new Map((currentOccurrence.attendees || []).map((attendee) => [attendee.email, attendee]));
      values.attendees = values.attendees.map((attendee) => {
        const existingAttendee = currentAttendees.get(attendee.email);
        return existingAttendee
          ? { email: existingAttendee.email, inviteStatus: existingAttendee.inviteStatus }
          : attendee;
      });
    }
    const candidateOccurrence = { ...currentOccurrence, ...values };
    if (event.type === 'arrangement' && candidateOccurrence.endsAt <= candidateOccurrence.startsAt) {
      throw new AppError('An arrangement must end after it starts', 400, 'VALIDATION_ERROR');
    }
    const overrides = { ...(existing?.overrides || {}), ...values };
    let saved;
    try {
      saved = await EventOccurrenceException.findOneAndUpdate(
        { calendarId, eventId, originalStartAt: occurrence.occurrenceStartAt },
        { $set: { isCancelled: false, overrides } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
      ).lean();
    } catch (error) {
      if (error?.code === 11000) throw new AppError('Event occurrence changed; reload and try again', 409, 'EVENT_CHANGED');
      handleEventValidationError(error);
    }
    const updatedOccurrence = { ...currentOccurrence, ...saved.overrides, updatedAt: saved.updatedAt };
    await notifyCalendarChange(calendar, userId, 'event_updated', updatedOccurrence);
    return eventResponse(updatedOccurrence);
  }
  const values = validateValues(event.type);
  if (values.attendees) {
    const existing = new Map(event.attendees.map((attendee) => [attendee.email, attendee]));
    values.attendees = values.attendees.map((attendee) => existing.get(attendee.email) || attendee);
  }
  if (Object.hasOwn(values,'attachments')) Object.assign(values,resolveAttachments(values.attachments,event.attachments,event.attachmentData));
  const previousStatus = event.status;
  event.set(values);
  const changed = event.isModified();
  validateRecurrenceBound(event);
  try {
    await event.save(); // Full Mongoose document validation, not findOneAndUpdate bypass.
  } catch (error) { handleEventValidationError(error); }
  if (changed) await notifyCalendarChange(calendar, userId, event.status === 'canceled' && previousStatus !== 'canceled' ? 'event_canceled' : 'event_updated', event);
  return eventResponse(event);
}

async function deleteCalendarEvent(userId, calendarId, eventId, occurrence = null, applyTo = null) {
  const { calendar, role } = await getUserCalendarAccess(userId, calendarId);
  if (calendar.isHolidayCalendar) {
    throw new AppError('National holidays are read-only', 403, 'HOLIDAY_CALENDAR_READ_ONLY');
  }
  if (!hasCalendarRole(role, 'admin')) {
    throw new AppError('Only calendar admins and owners can delete events', 403, 'EVENT_DELETE_FORBIDDEN');
  }
  const event = await Event.findOne({ _id: eventId, calendarId });
  if (!event) throw missing();
  if ((event.isRecurring && !applyTo) || (occurrence && !event.isRecurring)) {
    throw new AppError('A recurring event requires a valid mutation scope', 400, 'INVALID_RECURRENCE_SCOPE');
  }
  if (occurrence) {
    if (!isScheduledOccurrence(event, occurrence.occurrenceStartAt, 'UTC')) throw missing();
    const existing = await EventOccurrenceException.findOne({
      calendarId, eventId, originalStartAt: occurrence.occurrenceStartAt,
    }).lean();
    if (existing?.isCancelled) throw missing();
    try {
      await EventOccurrenceException.findOneAndUpdate(
        { calendarId, eventId, originalStartAt: occurrence.occurrenceStartAt },
        { $set: { isCancelled: true, overrides: {} } },
        { upsert: true, runValidators: true, setDefaultsOnInsert: true },
      );
    } catch (error) {
      if (error?.code === 11000) throw new AppError('Event occurrence changed; reload and try again', 409, 'EVENT_CHANGED');
      handleEventValidationError(error);
    }
    const deletedOccurrence = occurrenceAt(event, occurrence.occurrenceStartAt, 'UTC');
    await Notification.updateMany({
      targetType: { $in: ['event', 'reminder', 'recurringEvent'] },
      targetId: eventId,
      _id: { $regex: `:${escapeRegExp(deletedOccurrence.occurrenceId)}:\\d+$` },
    }, { $set: { targetId: null } });
    await notifyCalendarChange(calendar, userId, 'event_deleted', deletedOccurrence);
    return;
  }
  const deleted = await Event.findOneAndDelete({ _id: eventId, calendarId });
  if (!deleted) throw missing();
  await Notification.updateMany({
    targetType: { $in: ['event', 'reminder', 'recurringEvent'] },
    targetId: eventId,
  }, { $set: { targetId: null } });
  await EventOccurrenceException.deleteMany({ calendarId, eventId });
  await notifyCalendarChange(calendar, userId, 'event_deleted', deleted);
}

async function getEventAttachment(userId, calendarId, eventId, attachmentId) {
  const {calendar}=await getUserCalendarAccess(userId,calendarId,'viewer');
  if (calendar.isHolidayCalendar) throw missing();
  const event=await Event.findOne({_id:eventId,calendarId}).select('attachments +attachmentData');
  const meta=event?.attachments?.find(a=>a.id===attachmentId);
  const data=event?.attachmentData?.find(a=>a.id===attachmentId)?.data;
  if (!meta || !data) throw new AppError('Attachment not found',404,'ATTACHMENT_NOT_FOUND');
  return {name:meta.name,bytes:Buffer.from(data,'base64')};
}

module.exports = {
  getEventAttachment,
  eventResponse, listCalendarEvents, listSharedCalendarEvents,
  createCalendarEvent, getCalendarEvent, updateCalendarEvent, deleteCalendarEvent,
};
