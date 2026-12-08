const test = require('node:test');
const assert = require('node:assert/strict');
const Notification = require('../src/models/Notification');
const { dueReminders, reminderRecord, welcomeRecord } = require('../src/services/notificationModel');
const event = { _id: 'event', calendarId: 'calendar', title: 'Meeting preparation', type: 'reminder', startsAt: new Date('2026-11-24T09:00:00Z'), remindAt: new Date('2026-11-24T09:00:00Z'), createdAt: new Date('2026-11-23T09:00:00Z') };
const from = new Date('2026-11-24T08:00:00Z');
const to = new Date('2026-11-24T10:00:00Z');

test('notification schema contains only the inbox contract fields and indexes', () => {
  assert.deepEqual(Object.keys(Notification.schema.paths).sort(), [
    '_id', 'dueAt', 'eventAt', 'kind', 'message', 'read', 'targetId', 'targetType', 'title', 'userId',
  ]);
  assert.deepEqual(Notification.schema.indexes().map(([fields]) => fields), [
    { userId: 1, dueAt: -1 },
    { userId: 1, read: 1 },
  ]);
  assert.notEqual(Notification.schema.options.timestamps, true);
});

test('reminders trigger at their due time, not before it', () => {
  assert.equal(dueReminders(event, from, new Date('2026-11-24T08:59:59Z'), 'UTC').length, 0);
  assert.equal(dueReminders(event, from, to, 'UTC').length, 1);
});
test('canceled, unrelated or retroactively created events do not trigger', () => {
  for (const changes of [{ status: 'canceled' }, { type: 'task' }, { createdAt: to }]) assert.equal(dueReminders({ ...event, ...changes }, from, to, 'UTC').length, 0);
});
test('repeating reminders have distinct occurrence keys; repeat scans have identical keys', () => {
  const recurring = { ...event, isRecurring: true, recurrenceInterval: 'daily' };
  const occurrences = dueReminders(recurring, from, new Date('2026-11-25T10:00:00Z'), 'Europe/Kyiv');
  assert.equal(occurrences.length, 2);
  const first = reminderRecord('user', occurrences[0], { name: 'Team' });
  assert.equal(first._id, reminderRecord('user', occurrences[0], { name: 'Team' })._id);
  assert.notEqual(first._id, reminderRecord('user', occurrences[1], { name: 'Team' })._id);
  assert.notEqual(first._id, reminderRecord('other', occurrences[0], { name: 'Team' })._id);
  assert.equal(first.kind, 'timeCome');
  assert.equal(first.targetType, 'reminder');
  assert.equal(first.targetId, event._id);
  assert.equal(first.message, 'Team');
});
test('expired recurrence does not generate an extra notification', () => {
  assert.equal(dueReminders({ ...event, isRecurring: true, recurrenceInterval: 'daily', recurrenceEndDate: to }, new Date('2026-11-25T08:00:00Z'), new Date('2026-11-25T10:00:00Z'), 'UTC').length, 0);
});
test('welcome identity is stable across logins and unique to the account', () => {
  const user = { _id: 'user', emailVerifiedAt: from };
  assert.equal(welcomeRecord(user)._id, welcomeRecord({ ...user, emailVerifiedAt: to })._id);
  assert.notEqual(welcomeRecord(user)._id, welcomeRecord({ ...user, _id: 'other' })._id);
  assert.deepEqual(
    { kind: welcomeRecord(user).kind, targetType: welcomeRecord(user).targetType, targetId: welcomeRecord(user).targetId, title: welcomeRecord(user).title, message: welcomeRecord(user).message },
    { kind: 'system', targetType: null, targetId: null, title: 'welcome', message: '' },
  );
});

const Module = require('node:module');
const path = require('node:path');
const { readFileSync } = require('node:fs');
function mockService(replacements) {
  const filename = path.resolve(__dirname, '../src/services/notificationService.js');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  replacements = {
    '../models/EventOccurrenceException': { find: () => ({ select() { return this; }, lean: async () => [] }) },
    ...replacements,
  };
  const prior = Module._load;
  Module._load = function mocked(request, parent, isMain) {
    if (parent?.filename === filename && Object.hasOwn(replacements, request)) return replacements[request];
    return prior.call(this, request, parent, isMain);
  };
  try { loaded._compile(readFileSync(filename, 'utf8'), filename); }
  finally { Module._load = prior; }
  return loaded.exports;
}

test('welcome only for newly registered verified users; repeated scans upsert without resetting read status', async () => {
  const writes = [];
  const service = mockService({ mongoose: {}, '../models/Notification': { updateOne: async (...args) => writes.push(args) }, '../models/Calendar': {}, '../models/CalendarMember': {}, '../models/Event': {}, '../config/logger': {} });
  await service.ensureWelcome({ _id: 'legacy', emailVerifiedAt: from });
  await service.ensureWelcome({ _id: 'unverified', welcomeNotificationEnabled: true });
  const user = { _id: 'new', emailVerifiedAt: from, welcomeNotificationEnabled: true };
  await service.ensureWelcome(user);
  await service.ensureWelcome(user);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0][0], writes[1][0]);
  assert.equal(writes[0][2].upsert, true);
  assert.ok(writes[0][1].$setOnInsert);
  assert.equal(writes[0][1].$set, undefined);
});

test('mark read scopes directly to the user and reports missing or foreign IDs as not found', async () => {
  let filter;
  const service = mockService({
    mongoose: {},
    '../models/Notification': {
      updateOne: async (f) => { filter = f; return { matchedCount: 1 }; },
      updateMany: async (f) => { filter = f; },
    },
    '../models/Calendar': {},
    '../models/CalendarMember': {},
    '../models/Event': {},
    '../config/logger': {},
  });
  await service.markRead('current', 'current:system:global:welcome');
  assert.deepEqual(filter, { userId: 'current', _id: 'current:system:global:welcome' });
  await service.markRead('current');
  assert.deepEqual(filter, { userId: 'current', read: false });

  const missingService = mockService({
    mongoose: {},
    '../models/Notification': { updateOne: async () => ({ matchedCount: 0 }) },
    '../models/Calendar': {},
    '../models/CalendarMember': {},
    '../models/Event': {},
    '../config/logger': {},
  });
  await assert.rejects(missingService.markRead('current', 'someone-elses-id'), {
    statusCode: 404,
    code: 'NOTIFICATION_NOT_FOUND',
  });
});

test('inbox returns notifications with deleted targets and uses ownership-only unread filtering', async () => {
  const row = {
    _id: 'u:updated:calendar:calendar:1',
    kind: 'updated',
    targetType: 'calendar',
    targetId: null,
    title: 'Team',
    message: '',
    eventAt: null,
    dueAt: from,
    read: false,
  };
  let listFilter;
  let countFilter;
  const service = mockService({
    mongoose: {},
    '../models/Notification': {
      find: (filter) => {
        listFilter = filter;
        return { sort: () => ({ limit: () => ({ lean: async () => [row] }) }) };
      },
      countDocuments: async (filter) => { countFilter = filter; return 1; },
    },
    '../models/Calendar': {},
    '../models/CalendarMember': {},
    '../models/Event': {},
    '../config/logger': {},
  });
  const result = await service.list({ _id: 'u' });
  assert.deepEqual(listFilter, { userId: 'u' });
  assert.deepEqual(countFilter, { userId: 'u', read: false });
  assert.deepEqual(result, {
    notifications: [{
      id: row._id,
      kind: row.kind,
      targetType: row.targetType,
      targetId: row.targetId,
      title: row.title,
      message: row.message,
      eventAt: null,
      dueAt: from,
      read: false,
    }],
    unreadCount: 1,
  });
});

const { upcomingDeadlines, deadlineRecord, calendarRecipients, changeRecord } = require('../src/services/notificationModel');
const task = { ...event, type: 'task', status: 'todo', startsAt: new Date('2026-11-25T09:00:00Z'), deadline: new Date('2026-11-25T09:00:00Z') };
const calendar = { _id: 'calendar', ownerUserId: 'owner', name: 'Team' };

test('deadline warnings cover only unfinished tasks in the next 24 hours, including newly created tasks', () => {
  assert.equal(upcomingDeadlines(task, from, 'UTC').length, 0);
  assert.equal(upcomingDeadlines(task, new Date('2026-11-24T09:00:00Z'), 'UTC').length, 1);
  assert.equal(upcomingDeadlines({ ...task, status: 'in_progress', createdAt: to }, to, 'UTC').length, 1);
  assert.equal(upcomingDeadlines({ ...task, status: 'done' }, to, 'UTC').length, 0);
  assert.equal(upcomingDeadlines(task, task.deadline, 'UTC').length, 0);
});
test('recurring task warnings use each occurrence deadline and stable per-user IDs', () => {
  const recurring = { ...task, isRecurring: true, recurrenceInterval: 'daily' };
  const first = upcomingDeadlines(recurring, to, 'Europe/Kyiv')[0];
  const second = upcomingDeadlines(recurring, new Date('2026-11-25T10:00:00Z'), 'Europe/Kyiv')[0];
  const record = deadlineRecord('owner', first, calendar, to);
  assert.equal(record.eventAt.toISOString(), '2026-11-25T09:00:00.000Z');
  assert.equal(record._id, deadlineRecord('owner', first, calendar, new Date(to.getTime()+1000))._id);
  assert.notEqual(record._id, deadlineRecord('owner', second, calendar, to)._id);
  assert.notEqual(record._id, deadlineRecord('other', first, calendar, to)._id);
  assert.equal(record.kind, 'timeCome');
  assert.equal(record.targetType, 'recurringEvent');
  assert.equal(record.targetId, task._id);
  assert.equal(record.message, 'Team');
  assert.match(record._id, /recurringEvent:.*@2026-11-25T09:00:00\.000Z:/);
});
test('calendar change recipients are unique current members and owner, excluding actor', () => {
  const members = [{ userId: 'editor' }, { userId: 'viewer' }, { userId: 'owner' }];
  assert.deepEqual(calendarRecipients(calendar, members, 'editor'), ['owner', 'viewer']);
  assert.deepEqual(calendarRecipients(calendar, members, 'owner'), ['editor', 'viewer']);
  const deleted = changeRecord('viewer', calendar, 'event_deleted', task, to);
  assert.equal(deleted.kind, 'deleted');
  assert.equal(deleted.targetId, null);
  assert.equal(deleted.title, task.title);
  assert.equal(deleted.message, 'Team');
});
test('change notification identifiers are deterministic and versioned by update timestamp', () => {
  const changedEvent = { ...task, updatedAt: from };
  const first = changeRecord('viewer', calendar, 'event_updated', changedEvent, to);
  const repeat = changeRecord('viewer', calendar, 'event_updated', changedEvent, new Date(to.getTime() + 1000));
  const nextVersion = changeRecord('viewer', calendar, 'event_updated', { ...changedEvent, updatedAt: to }, to);
  assert.equal(first._id, repeat._id);
  assert.notEqual(first._id, nextVersion._id);
  assert.match(first._id, /^viewer:updated:event:event:/);
});
test('shared calendar changes persist for others only; private calendars send nothing', async () => {
  const writes = [];
  let members = [{ userId: 'editor' }, { userId: 'viewer' }];
  const service = mockService({ mongoose: {}, '../models/Notification': { updateOne: async (_, update) => writes.push(update.$setOnInsert) }, '../models/Calendar': {}, '../models/CalendarMember': { find: () => ({ select: () => ({ lean: async () => members }) }) }, '../models/Event': {}, '../config/logger': { warn: () => assert.fail('unexpected error') } });
  await service.notifyCalendarChange(calendar, 'editor', 'event_updated', task);
  assert.deepEqual(writes.map(n => n.userId), ['owner','viewer']);
  assert.ok(writes.every(n => n.kind === 'updated' && n.targetId === task._id && n.message === 'Team'));
  members = [];
  await service.notifyCalendarChange(calendar, 'owner', 'event_created', task);
  assert.equal(writes.length, 2);
});
test('deadline worker uses upcoming task window and skips inaccessible archived calendars', async () => {
  const writes = [];
  const archivedTask = { ...task, calendarId: 'archived' };
  let query;
  const service = mockService({ mongoose: {}, '../models/Notification': { updateOne: async (_, update) => writes.push(update.$setOnInsert) }, '../models/Calendar': { findOne: filter => ({ select: () => ({ lean: async () => filter._id === 'calendar' ? calendar : null }) }) }, '../models/CalendarMember': { find: () => ({ select: () => ({ lean: async () => [{ userId: 'viewer' }] }) }) }, '../models/Event': { find: q => { query = q; return { lean: () => ({ cursor: () => [task, archivedTask] }) }; } }, '../config/logger': {} });
  await service.generateUpcomingDeadlines(to);
  assert.deepEqual(query.status.$in, ['todo', 'in_progress']);
  assert.deepEqual(writes.map(n => n.userId), ['owner','viewer']);
  assert.ok(writes.every(n => n.kind === 'timeCome' && n.targetType === 'event'));
});
