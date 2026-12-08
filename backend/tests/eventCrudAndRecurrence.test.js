const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const Module = require('node:module');
const { readFileSync } = require('node:fs');
const {
  validateEventCreate,
  validateEventUpdate,
  validateEventOccurrenceUpdate,
  validateEventFilters,
  validateEventId,
  validateEventMutationScope,
  validateOccurrenceId,
} = require('../src/validators/eventValidators');
const { occurrencesForEvent } = require('../src/services/eventRecurrence');

const CALENDAR = '0123456789abcdef01234567';
const EVENT_ID = '123456789abcdef012345678';

function loadWithMocks(relativePath, replacements) {
  const filename = path.resolve(__dirname, relativePath);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  replacements = {
    '../models/Notification': { updateMany: async () => {} },
    '../models/EventOccurrenceException': {
      find: () => ({ select() { return this; }, lean: async () => [] }),
      findOne: () => ({ lean: async () => null }),
      findOneAndUpdate: () => ({ lean: async () => null }),
      deleteMany: async () => {},
    },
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

test('event payloads use typed dates, default statuses, and strictly validated email arrays', () => {
  const arrangement = validateEventCreate({ type: 'arrangement', title: ' Team sync ', startsAt: '2026-12-01T10:00:00Z', endsAt: '2026-12-01T11:00:00Z', attendees: [' X@Example.test ', 'x@example.test'] });
  assert.equal(arrangement.title, 'Team sync');
  assert.equal(arrangement.status, 'scheduled');
  assert.deepEqual(arrangement.attendees, [{ email: 'x@example.test', inviteStatus: 'pending' }]);
  assert.equal(arrangement.startsAt.toISOString(), '2026-12-01T10:00:00.000Z');
  const task = validateEventCreate({ type: 'task', title: 'Release', deadline: '2026-12-01T10:00:00Z' });
  assert.equal(task.status, 'todo');
  assert.equal(task.startsAt.toISOString(), task.deadline.toISOString());
  assert.equal(validateEventCreate({ type: 'holiday', title: 'Freedom', date: '2026-12-01', internationalName: 'Freedom Day' }).startsAt.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(validateEventCreate({ type: 'reminder', title: 'Call', remindAt: '2026-12-01T10:00:00Z' }).startsAt.toISOString(), '2026-12-01T10:00:00.000Z');
  assert.throws(() => validateEventCreate({ type: 'task', title: 'Bad', deadline: '2026-02-30' }), /valid date/);
  assert.throws(() => validateEventCreate({ type: 'reminder', title: 'Bad', remindAt: '2026-12-01T10:00' }), /time zone/);
  assert.throws(() => validateEventCreate({ type: 'task', title: 'Bad', deadline: '2026-12-01', attendees: ['not-an-email'] }), /valid email/);
  assert.throws(() => validateEventUpdate({ type: 'holiday' }, 'task'), /Allowed fields/);
  assert.throws(() => validateEventId('not-a-valid-id'), /Invalid event ID/);
  assert.equal(validateEventId(EVENT_ID), EVENT_ID);
  assert.throws(() => validateEventFilters({ from: '2020-01-01', to: '2036-12-31' }), /3653 days/);
});

test('recurring daily, weekly, monthly (31st), yearly (leap day) produce stable occurrence IDs', () => {
  const base = { _id: EVENT_ID, type: 'arrangement', isRecurring: true, startsAt: new Date('2026-01-31T10:00:00Z'), endsAt: new Date('2026-01-31T11:00:00Z') };
  const from = new Date('2026-01-01'); const to = new Date('2026-05-01');
  const months = occurrencesForEvent({ ...base, recurrenceInterval: 'monthly' }, from, to);
  assert.deepEqual(months.map((item) => item.startsAt.toISOString().slice(0, 10)), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  assert.notEqual(months[0].occurrenceId, months[1].occurrenceId);
  assert.equal(months[2].endsAt - months[2].startsAt, 3600000);
  const days = occurrencesForEvent({ ...base, recurrenceInterval: 'daily', recurrenceEndDate: new Date('2026-02-02T23:59:59Z') }, from, to);
  assert.equal(days.length, 3);
  const weeks = occurrencesForEvent({ ...base, recurrenceInterval: 'weekly' }, from, new Date('2026-02-15'));
  assert.equal(weeks.length, 3);
  const leaps = occurrencesForEvent({ ...base, startsAt: new Date('2024-02-29T10:00:00Z'), recurrenceInterval: 'yearly' }, new Date('2024-01-01'), new Date('2028-12-31'));
  assert.deepEqual(leaps.map((item) => item.startsAt.toISOString().slice(0, 10)), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
});

test('recurrence helper retains a supplied time zone local wall clock across DST', () => {
  const base = { _id: EVENT_ID, type: 'arrangement', isRecurring: true, recurrenceInterval: 'daily', startsAt: new Date('2026-03-27T08:00:00Z'), endsAt: new Date('2026-03-27T09:00:00Z') };
  const results = occurrencesForEvent(base, new Date('2026-03-27'), new Date('2026-03-31'), 'Europe/Kyiv');
  assert.deepEqual(results.map((item) => item.startsAt.toISOString()), [
    '2026-03-27T08:00:00.000Z', '2026-03-28T08:00:00.000Z',
    '2026-03-29T07:00:00.000Z', '2026-03-30T07:00:00.000Z',
  ]);
});

test('one recurring occurrence can move or be cancelled while sibling dates stay unchanged', () => {
  const base = {
    _id: EVENT_ID, type: 'arrangement', title: 'Daily sync', isRecurring: true,
    recurrenceInterval: 'daily', startsAt: new Date('2026-12-01T10:00:00Z'),
    endsAt: new Date('2026-12-01T11:00:00Z'),
  };
  const exceptions = [
    {
      originalStartAt: new Date('2026-12-02T10:00:00Z'),
      isCancelled: false,
      overrides: { title: 'Moved sync', startsAt: new Date('2026-12-05T14:00:00Z'), endsAt: new Date('2026-12-05T15:00:00Z') },
    },
    { originalStartAt: new Date('2026-12-03T10:00:00Z'), isCancelled: true, overrides: {} },
  ];
  const results = occurrencesForEvent(base, new Date('2026-12-01'), new Date('2026-12-04T23:59:59.999Z'), 'UTC', exceptions);
  assert.deepEqual(results.map((item) => item.title), ['Daily sync', 'Daily sync']);
  assert.deepEqual(results.map((item) => item.startsAt.toISOString()), [
    '2026-12-01T10:00:00.000Z', '2026-12-04T10:00:00.000Z',
  ]);

  const movedIntoRange = occurrencesForEvent(
    base, new Date('2026-12-05'), new Date('2026-12-05T23:59:59Z'), 'UTC', exceptions,
  );
  const moved = movedIntoRange.find((item) => item.occurrenceId === `${EVENT_ID}@2026-12-02T10:00:00.000Z`);
  assert.equal(moved.title, 'Moved sync');
  assert.equal(moved.startsAt.toISOString(), '2026-12-05T14:00:00.000Z');
});

test('occurrence mutations reject recurrence changes and bind IDs to their parent event', () => {
  const occurrenceId = `${EVENT_ID}@2026-12-01T10:00:00.000Z`;
  assert.deepEqual(validateOccurrenceId(occurrenceId, EVENT_ID), {
    occurrenceId, occurrenceStartAt: new Date('2026-12-01T10:00:00.000Z'),
  });
  assert.throws(() => validateOccurrenceId(`${CALENDAR}@2026-12-01T10:00:00.000Z`, EVENT_ID), /does not belong/);
  assert.throws(() => validateOccurrenceId(`${EVENT_ID}@bad`, EVENT_ID), /ISO date/);
  assert.throws(() => validateEventOccurrenceUpdate({ recurrenceInterval: 'weekly' }, 'arrangement'),
    /cannot change recurrence/);
  assert.deepEqual(validateEventMutationScope({
    applyTo: 'occurrence', occurrenceId,
    title: 'One day only',
  }, EVENT_ID), {
    applyTo: 'occurrence',
    occurrence: { occurrenceId, occurrenceStartAt: new Date('2026-12-01T10:00:00.000Z') },
    values: { title: 'One day only' },
  });
  assert.throws(() => validateEventMutationScope({ applyTo: 'occurrence' }, EVENT_ID), /occurrenceId is required/);
});

test('occurrence updates and deletes persist exceptions without mutating the parent series', async () => {
  const occurrence = {
    occurrenceId: `${EVENT_ID}@2026-12-02T10:00:00.000Z`,
    occurrenceStartAt: new Date('2026-12-02T10:00:00.000Z'),
  };
  const series = {
    _id: EVENT_ID, calendarId: CALENDAR, createdByUserId: 'owner',
    type: 'arrangement', title: 'Daily sync', status: 'scheduled', attendees: [],
    startsAt: new Date('2026-12-01T10:00:00.000Z'),
    endsAt: new Date('2026-12-01T11:00:00.000Z'),
    isRecurring: true, recurrenceInterval: 'daily',
  };
  const exceptionWrites = [];
  const notifications = [];
  const targetClears = [];
  let exception = null;
  const eventQuery = {
    select: async () => series,
    then: (resolve) => Promise.resolve(series).then(resolve),
  };
  const service = loadWithMocks('../src/services/eventService.js', {
    '../models/Notification': { updateMany: async (...args) => targetClears.push(args) },
    '../models/Event': {
      findOne: () => eventQuery,
      findOneAndDelete: async () => series,
    },
    '../models/EventOccurrenceException': {
      findOne: () => ({ lean: async () => exception }),
      findOneAndUpdate: (filter, update) => {
        exceptionWrites.push({ filter, update });
        exception = {
          ...filter,
          isCancelled: update.$set.isCancelled,
          overrides: update.$set.overrides,
        };
        return { lean: async () => exception };
      },
      find: () => ({ select() { return this; }, lean: async () => [] }),
      deleteMany: async () => {},
    },
    './notificationService': {
      notifyCalendarChange: async (...args) => notifications.push(args),
    },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { _id: CALENDAR }, role: 'owner' }),
    },
  });

  const updated = await service.updateCalendarEvent(
    'owner', CALENDAR, EVENT_ID, () => ({ title: 'Moved sync' }), occurrence, 'occurrence',
  );
  assert.equal(updated.title, 'Moved sync');
  assert.equal(updated.occurrenceId, occurrence.occurrenceId);
  assert.equal(series.title, 'Daily sync');
  assert.deepEqual(exceptionWrites[0].filter, {
    calendarId: CALENDAR, eventId: EVENT_ID, originalStartAt: occurrence.occurrenceStartAt,
  });
  assert.equal(exceptionWrites[0].update.$set.overrides.title, 'Moved sync');

  await service.deleteCalendarEvent('owner', CALENDAR, EVENT_ID, occurrence, 'occurrence');
  assert.equal(exceptionWrites[1].update.$set.isCancelled, true);
  assert.deepEqual(targetClears[0][0].targetType, { $in: ['event', 'reminder', 'recurringEvent'] });
  assert.equal(targetClears[0][0].targetId, EVENT_ID);
  assert.equal(new RegExp(targetClears[0][0]._id.$regex).test(`user:timeCome:recurringEvent:${occurrence.occurrenceId}:123`), true);
  assert.deepEqual(targetClears[0][1], { $set: { targetId: null } });
  assert.deepEqual(notifications.map((call) => call[2]), ['event_updated', 'event_deleted']);
});

test('CRUD checks editor/viewer permissions and scopes events to the selected calendar', async () => {
  const calls = [];
  const changes = [];
  const targetClears = [];
  let eventExists = true;
  let actorRole = 'editor';
  const stored = { _id: EVENT_ID, calendarId: CALENDAR, createdByUserId: 'u', type: 'task', title: 'Draft', deadline: new Date('2026-12-01T10:00:00Z'), startsAt: new Date('2026-12-01T10:00:00Z'), attendees: [], set(values) { Object.assign(this, values); }, isModified: () => true, save: async () => { calls.push('saved'); } };
  const service = loadWithMocks('../src/services/eventService.js', {
    '../models/Notification': { updateMany: async (...args) => targetClears.push(args) },
    './notificationService': { notifyCalendarChange: async (calendar, actor, kind) => changes.push(kind) },
    '../models/Event': {
      create: async (values) => ({ _id: EVENT_ID, ...values }),
      findOne: (query) => { calls.push(query); const value = eventExists ? stored : null; return { then: (resolve) => Promise.resolve(value).then(resolve), select: async () => value }; },
      findOneAndDelete: async (query) => { calls.push(query); return eventExists ? stored : null; },
    },
    './calendarService': {
      getUserCalendarAccess: async (userId, calendarId, requiredRole) => { calls.push({ userId, calendarId, role: requiredRole }); return { calendar: { timeZone: 'UTC' }, role: actorRole }; },
    },
  });
  const data = await service.createCalendarEvent('u', CALENDAR, validateEventCreate({ type: 'reminder', title: 'Call', remindAt: '2026-12-01T10:00:00Z', attendees: ['friend@example.test'] }));
  assert.equal(data.attendees[0].inviteToken, undefined);
  assert.deepEqual(data.createdBy, { type: 'user', id: 'u' });
  assert.equal(calls[0].role, 'editor');
  const result = await service.getCalendarEvent('u', CALENDAR, EVENT_ID);
  assert.equal(result.title, 'Draft');
  assert.equal(calls.at(-2).role, 'viewer');
  await service.updateCalendarEvent('u', CALENDAR, EVENT_ID, (type) => validateEventUpdate({ title: 'Final' }, type));
  assert.equal(stored.title, 'Final');
  actorRole = 'admin';
  await service.deleteCalendarEvent('u', CALENDAR, EVENT_ID);
  assert.deepEqual(calls.at(-1), { _id: EVENT_ID, calendarId: CALENDAR });
  assert.deepEqual(targetClears[0], [
    { targetType: { $in: ['event', 'reminder', 'recurringEvent'] }, targetId: EVENT_ID },
    { $set: { targetId: null } },
  ]);
  assert.deepEqual(changes, ['event_created', 'event_updated', 'event_deleted']);
  eventExists = false;
  await assert.rejects(service.getCalendarEvent('u', CALENDAR, EVENT_ID), (error) => error.code === 'EVENT_NOT_FOUND');
});

test('editors can update only events they created and cannot delete events', async () => {
  let actorRole = 'editor';
  let saves = 0;
  let deletes = 0;
  const stored = {
    _id: EVENT_ID, calendarId: CALENDAR, createdByUserId: 'other-user',
    type: 'task', title: 'Draft', attendees: [],
    set(values) { Object.assign(this, values); },
    isModified: () => true,
    save: async () => { saves += 1; },
  };
  const service = loadWithMocks('../src/services/eventService.js', {
    './notificationService': { notifyCalendarChange: async () => {} },
    '../models/Event': {
      findOne: () => ({ select: async () => stored }),
      findOneAndDelete: async () => { deletes += 1; return stored; },
    },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { timeZone: 'UTC' }, role: actorRole }),
    },
  });

  await assert.rejects(
    service.updateCalendarEvent('editor', CALENDAR, EVENT_ID, () => ({ title: 'Blocked' })),
    { code: 'EVENT_EDIT_FORBIDDEN' },
  );
  assert.equal(saves, 0);

  stored.createdByUserId = 'editor';
  await service.updateCalendarEvent('editor', CALENDAR, EVENT_ID, () => ({ title: 'Allowed' }));
  assert.equal(stored.title, 'Allowed');
  assert.equal(saves, 1);
  await assert.rejects(service.deleteCalendarEvent('editor', CALENDAR, EVENT_ID), { code: 'EVENT_DELETE_FORBIDDEN' });
  assert.equal(deletes, 0);

  actorRole = 'admin';
  stored.createdByUserId = 'other-user';
  await service.updateCalendarEvent('admin', CALENDAR, EVENT_ID, () => ({ title: 'Admin edit' }));
  assert.equal(stored.title, 'Admin edit');
  await service.deleteCalendarEvent('admin', CALENDAR, EVENT_ID);
  assert.equal(deletes, 1);
});

test('event listing expands and paginates occurrences without disclosing attendee tokens', async () => {
  let observedQuery;
  const service = loadWithMocks('../src/services/eventService.js', {
    './notificationService': { notifyCalendarChange: async () => {} },
    '../models/Event': { find: (query) => { observedQuery = query; return { limit: () => ({ lean: async () => [{
      _id: EVENT_ID, calendarId: CALENDAR, type: 'task', title: 'Daily work',
      startsAt: new Date('2026-12-01T12:00:00.000Z'), deadline: new Date('2026-12-01T12:00:00.000Z'),
      isRecurring: true, recurrenceInterval: 'daily', attendees: [{ email: 'x@example.com', inviteToken: 'private-value' }],
    }] }) }; } },
    './calendarService': { getUserCalendarAccess: async () => ({ calendar: { timeZone: 'UTC' } }) },
  });
  const filters = { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-04T23:59:59Z'), page: 2, limit: 2, types: [], categories: [] };
  const result = await service.listCalendarEvents('u', CALENDAR, filters);
  assert.equal(result.pagination.total, 4);
  assert.equal(result.pagination.totalPages, 2);
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].startsAt.toISOString(), '2026-12-03T12:00:00.000Z');
  assert.equal(result.events[0].id, EVENT_ID);
  assert.ok(result.events[0].occurrenceId);
  assert.equal(result.events[0].attendees[0].inviteToken, undefined);
  assert.deepEqual(observedQuery.$or[0].isRecurring, true);
});

test('calendar recurrence generation uses UTC instead of a legacy calendar time zone', async () => {
  const service = loadWithMocks('../src/services/eventService.js', {
    './notificationService': { notifyCalendarChange: async () => {} },
    '../models/Event': { find: () => ({ limit: () => ({ lean: async () => [{
      _id: EVENT_ID, calendarId: CALENDAR, type: 'arrangement', title: 'Weekly sync',
      startsAt: new Date('2026-03-22T08:00:00.000Z'), endsAt: new Date('2026-03-22T09:00:00.000Z'),
      isRecurring: true, recurrenceInterval: 'weekly',
    }] }) }) },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { timeZone: 'Europe/Kyiv' } }),
    },
  });
  const result = await service.listCalendarEvents('u', CALENDAR, {
    from: new Date('2026-03-29T00:00:00.000Z'),
    to: new Date('2026-03-29T23:59:59.999Z'),
    page: 1, limit: 10, types: [], categories: [],
  });
  assert.equal(result.events[0].startsAt.toISOString(), '2026-03-29T08:00:00.000Z');
});

test('public share event listings include attendees without their invite tokens', async () => {
  const service = loadWithMocks('../src/services/eventService.js', {
    './notificationService': { notifyCalendarChange: async () => {} },
    '../models/Calendar': { findById: async () => ({ timeZone: 'UTC' }) },
    '../models/Event': { find: () => ({ limit: () => ({ lean: async () => [{
      _id: EVENT_ID, calendarId: CALENDAR, type: 'arrangement', title: 'Team sync',
      startsAt: new Date('2026-12-01T12:00:00.000Z'), endsAt: new Date('2026-12-01T13:00:00.000Z'),
      attendees: [{ email: 'person@example.test', inviteStatus: 'accepted', inviteToken: 'private-value' }],
    }] }) }) },
    './calendarService': { getUserCalendarAccess: async () => ({ calendar: { timeZone: 'UTC' } }) },
  });

  const result = await service.listSharedCalendarEvents(
    { calendarId: CALENDAR },
    { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-01T23:59:59Z'), page: 1, limit: 100, types: [], categories: [] },
  );

  assert.deepEqual(result.events[0].attendees, [{
    email: 'person@example.test', expiresAt: null, inviteStatus: 'accepted', invitationSentAt: null,
  }]);
  assert.equal(result.events[0].attendees[0].inviteToken, undefined);
});

test('permission denial occurs before any event mutation', async () => {
  let written = false;
  const service = loadWithMocks('../src/services/eventService.js', {
    './notificationService': { notifyCalendarChange: async () => {} },
    '../models/Event': { create: async () => { written = true; }, deleteOne: async () => { written = true; } },
    './calendarService': { getUserCalendarAccess: async () => { throw new Error('No editor role'); } },
  });
  await assert.rejects(service.createCalendarEvent('u', CALENDAR, { title: 'Blocked' }), /No editor role/);
  await assert.rejects(service.deleteCalendarEvent('u', CALENDAR, EVENT_ID), /No editor role/);
  assert.equal(written, false);
});

test('date-only recurrence end is inclusive of the requested time zone day', () => {
  const event = {
    _id: EVENT_ID, type: 'arrangement', isRecurring: true, recurrenceInterval: 'daily',
    startsAt: new Date('2026-11-28T07:30:00.000Z'), // Nov 27, 23:30 Los Angeles
    recurrenceEndDate: new Date('2026-11-30T23:59:59.999Z'),
  };
  const results = occurrencesForEvent(event, new Date('2026-11-28T00:00:00Z'), new Date('2026-12-02T00:00:00Z'), 'America/Los_Angeles');
  assert.deepEqual(results.map((entry) => entry.startsAt.toISOString()), [
    '2026-11-28T07:30:00.000Z', '2026-11-29T07:30:00.000Z',
    '2026-11-30T07:30:00.000Z', '2026-12-01T07:30:00.000Z',
  ]);
});
