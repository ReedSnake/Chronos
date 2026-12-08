const { occurrencesForEvent } = require('./eventRecurrence');
const CATCH_UP_MS = 24 * 60 * 60 * 1000;
const DEADLINE_LEAD_MS = 24 * 60 * 60 * 1000;

function notificationId(userId, kind, targetType, occurrenceId, targetId, versionKey) {
  return `${userId}:${kind}:${targetType || 'system'}:${occurrenceId || targetId || 'global'}:${versionKey}`;
}

function eventTargetType(event) {
  if (event.type === 'reminder') return 'reminder';
  return event.isRecurring || event.isOccurrence ? 'recurringEvent' : 'event';
}

function dueReminders(event, from, to, zone, exceptions = []) {
  if (event.type !== 'reminder' || event.status === 'canceled') return [];
  return occurrencesForEvent(event, from, to, zone, exceptions).filter((occurrence) => {
    const due = new Date(occurrence.remindAt || occurrence.startsAt);
    return due >= from && due <= to && (!event.createdAt || due >= new Date(event.createdAt));
  });
}

function reminderRecord(userId, event, calendar) {
  const eventAt = new Date(event.remindAt || event.startsAt);
  const occurrenceId = event.occurrenceId || null;
  return {
    _id: notificationId(userId, 'timeCome', 'reminder', occurrenceId, event._id, eventAt.getTime()),
    userId,
    kind: 'timeCome',
    targetType: 'reminder',
    targetId: event._id,
    title: event.title,
    message: calendar.name || '',
    eventAt,
    dueAt: eventAt,
    read: false,
  };
}

function welcomeRecord(user) {
  const dueAt = user.emailVerifiedAt || new Date();
  return {
    _id: notificationId(user._id, 'system', null, null, null, 'welcome'),
    userId: user._id,
    kind: 'system',
    targetType: null,
    targetId: null,
    title: 'welcome',
    message: '',
    eventAt: null,
    dueAt,
    read: false,
  };
}

function upcomingDeadlines(event, now, zone, exceptions = []) {
  if (event.type !== 'task' || !['todo', 'in_progress'].includes(event.status)) return [];
  const end = new Date(now.getTime() + DEADLINE_LEAD_MS);
  return occurrencesForEvent(event, now, end, zone, exceptions).filter(occurrence => {
    const deadline = new Date(occurrence.deadline || occurrence.startsAt);
    return deadline > now && deadline <= end;
  });
}

function deadlineRecord(userId, event, calendar, now) {
  const eventAt = new Date(event.deadline || event.startsAt);
  const targetType = eventTargetType(event);
  const occurrenceId = event.occurrenceId || null;
  return {
    _id: notificationId(userId, 'timeCome', targetType, occurrenceId, event._id, eventAt.getTime()),
    userId,
    kind: 'timeCome',
    targetType,
    targetId: event._id,
    title: event.title,
    message: calendar.name || '',
    eventAt,
    dueAt: now,
    read: false,
  };
}

function calendarRecipients(calendar, members, actorUserId = null) {
  const ids = new Set([calendar.ownerUserId, ...members.map(member => member.userId)]
    .filter(Boolean).map(String));
  if (actorUserId != null) ids.delete(String(actorUserId));
  return [...ids];
}

function changeRecord(userId, calendar, legacyKind, event, now) {
  const kind = {
    event_created: 'created',
    event_updated: 'updated',
    event_canceled: 'canceled',
    event_deleted: 'deleted',
    calendar_updated: 'updated',
  }[legacyKind];
  const targetType = legacyKind === 'calendar_updated' ? 'calendar' : eventTargetType(event || {});
  const occurrenceId = event?.isOccurrence ? event.occurrenceId : null;
  const targetId = legacyKind === 'event_deleted' ? null : legacyKind === 'calendar_updated' ? calendar._id : event?._id || null;
  const versionAt = event?.updatedAt || calendar.updatedAt || now;
  const versionKey = new Date(versionAt).getTime();
  const identityId = occurrenceId || targetId || event?._id || null;
  return {
    _id: notificationId(userId, kind, targetType, identityId, null, versionKey),
    userId,
    kind,
    targetType,
    targetId,
    title: legacyKind === 'calendar_updated' ? calendar.name || '' : event?.title || '',
    message: legacyKind === 'calendar_updated' ? '' : calendar.name || '',
    eventAt: event?.startsAt ? new Date(event.startsAt) : null,
    dueAt: now,
    read: false,
  };
}

module.exports = {
  CATCH_UP_MS,
  DEADLINE_LEAD_MS,
  dueReminders,
  reminderRecord,
  welcomeRecord,
  upcomingDeadlines,
  deadlineRecord,
  calendarRecipients,
  changeRecord,
  notificationId,
};
