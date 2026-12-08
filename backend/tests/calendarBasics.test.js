const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const Module = require('node:module');
const path = require('node:path');

function loadWithMocks(relative, replacements) {
  const filename = path.resolve(__dirname, relative);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  replacements = {
    '../models/EventOccurrenceException': { deleteMany: async () => {} },
    ...replacements,
  };
  const original = Module._load;
  Module._load = function (request, parent, isMain) {
    if (parent?.filename === filename && Object.hasOwn(replacements, request)) return replacements[request];
    return original.call(this, request, parent, isMain);
  };
  try { loaded._compile(readFileSync(filename, 'utf8'), filename); }
  finally { Module._load = original; }
  return loaded.exports;
}

test('main and holiday calendar provisioning preserves existing names, country visibility and data', async () => {
  const records = [];
  const user = { _id: 'user', country: 'UA' };
  const find = (filter) => records.find((record) => Object.entries(filter).every(([k, v]) => record[k] === v));
  const service = loadWithMocks('../src/services/personalCalendarService.js', {
    '../database/migrations/holidayCalendars': { runHolidayCalendarMigration: async () => {} },
    '../models/Calendar': {
      init: async () => {}, findOne: async (filter) => find(filter),
      findOneAndUpdate: async (filter, update, options) => {
        let record = find(filter);
        if (!record && options.upsert) { record = { ...filter, ...update.$setOnInsert }; records.push(record); }
        if (record && update.$set) Object.assign(record, update.$set);
        return record;
      },
    },
    '../models/User': { findById: () => ({ select: () => ({ lean: async () => user }) }) },
  });
  await service.ensureMainCalendar(user);
  records[0].name = 'My existing calendar';
  records[0].isArchived = true;
  await service.ensurePersonalCalendars(user._id);
  assert.equal(records.length, 2);
  assert.equal(records[0].name, 'My existing calendar');
  assert.equal(records[0].isArchived, false);
  assert.equal(Object.hasOwn(records[0], 'timeZone'), false);
  const holidays = records[1];
  assert.equal(holidays.countryCode, 'UA');
  assert.equal(holidays.ownerUserId, undefined);
  assert.equal(holidays.isHolidayCalendar, true);
  assert.equal(Object.hasOwn(holidays, 'timeZone'), false);
  user.country = 'DE';
  const switched = await service.ensurePersonalCalendars(user._id);
  assert.equal(records.length, 3);
  assert.equal(holidays.countryCode, 'UA');
  assert.equal(switched.countryCode, 'DE');
  user._id = 'another-user';
  const shared = await service.ensurePersonalCalendars(user._id);
  assert.equal(shared, records[2]);
  assert.equal(records.length, 4);
  delete user.country;
  await service.ensurePersonalCalendars(user._id);
  assert.equal(records[2].countryCode, 'DE');
});

test('legacy personal holiday calendars are merged by country and made ownerless', async () => {
  const calendars = [
    { _id: 'ua-one', ownerUserId: 'user-one', countryCode: 'UA', isHolidayCalendar: true },
    { _id: 'ua-two', ownerUserId: 'user-two', countryCode: 'ua', isHolidayCalendar: true },
    { _id: 'de-one', ownerUserId: 'user-three', countryCode: 'DE', isHolidayCalendar: true },
    { _id: 'no-country', ownerUserId: 'user-four', countryCode: null, isHolidayCalendar: true },
  ];
  const events = [
    { _id: 'ua-event', calendarId: 'ua-two', type: 'holiday' },
    { _id: 'orphan-event', calendarId: 'no-country', type: 'holiday' },
  ];
  const droppedIndexes = [];
  const migration = require('../src/database/migrations/holidayCalendars');
  await migration.migrateHolidayCalendars({
    collection: {
      indexes: async () => [{
        name: 'ownerUserId_1_isHolidayCalendar_1',
        key: { ownerUserId: 1, isHolidayCalendar: 1 },
        unique: true,
        partialFilterExpression: { isHolidayCalendar: true },
      }],
      dropIndex: async (name) => droppedIndexes.push(name),
      updateOne: async ({ _id }, update) => {
        const calendar = calendars.find((item) => item._id === _id);
        Object.assign(calendar, update.$set);
        delete calendar.ownerUserId;
      },
      deleteOne: async ({ _id }) => {
        const index = calendars.findIndex((item) => item._id === _id);
        if (index >= 0) calendars.splice(index, 1);
      },
    },
    find: () => ({ lean: async () => calendars.filter((calendar) => calendar.isHolidayCalendar) }),
  }, {
    collection: {
      updateMany: async ({ calendarId }, update) => {
        for (const event of events) if (event.calendarId === calendarId) Object.assign(event, update.$set);
      },
      deleteMany: async ({ calendarId }) => {
        for (let index = events.length - 1; index >= 0; index -= 1) {
          if (events[index].calendarId === calendarId && events[index].type === 'holiday') events.splice(index, 1);
        }
      },
    },
  });

  assert.deepEqual(droppedIndexes, ['ownerUserId_1_isHolidayCalendar_1']);
  assert.deepEqual(calendars.map((calendar) => [calendar._id, calendar.countryCode, calendar.ownerUserId]), [
    ['ua-one', 'UA', undefined],
    ['de-one', 'DE', undefined],
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0].calendarId, 'ua-one');
});

test('main calendar cannot be demoted, archived or deleted', async () => {
  let writes = 0;
  const preferences = new Map();
  const calendar = { _id: 'main', ownerUserId: 'owner', isMain: true };
  const service = loadWithMocks('../src/services/calendarService.js', {
    '../models/Calendar': { find: () => ({ sort: async () => [] }), findById: async () => calendar, findByIdAndUpdate: async () => { writes += 1; return calendar; } },
    '../models/CalendarMember': { find: () => ({ select: () => ({ lean: async () => [] }) }), findOne: async () => ({ role: 'admin' }) },
    '../models/User': {
      findById: (userId) => ({ select: () => ({ lean: async () => ({ country: userId === 'stranger' ? 'DE' : 'UA', holidayCalendarHidden: preferences.get(userId) }) }) }),
      findOneAndUpdate: async (filter, update) => { preferences.set(filter._id, update.$set.holidayCalendarHidden); return { holidayCalendarHidden: preferences.get(filter._id) }; },
    },
    '../models/CalendarShareLink': {}, '../models/CalendarInvitation': {}, '../models/Event': {},
    '../models/Notification': {}, './notificationService': { notifyCalendarChange: async () => {} },
    './personalCalendarService': { ensurePersonalCalendars: async () => calendar },
  });
  for (const task of [
    () => service.createCalendar('owner', { isMain: true }),
    () => service.updateCalendarForUser('owner', 'main', { isMain: false }),
    () => service.updateCalendarForUser('admin', 'main', { isArchived: true }),
    () => service.deleteCalendarForUser('owner', 'main'),
    () => service.deleteCalendarForUser('admin', 'main'),
  ]) await assert.rejects(task, { code: 'CALENDAR_MAIN_FORBIDDEN' });
  assert.equal(writes, 0);
  await service.updateCalendarForUser('owner', 'main', { name: 'New title' });
  assert.equal(writes, 1);
  calendar.countryCode = 'UA';
  calendar.isMain = false;
  delete calendar.ownerUserId;
  calendar.isHolidayCalendar = true;
  assert.equal((await service.getUserCalendarAccess('owner', 'main')).role, 'viewer');
  await assert.rejects(() => service.getUserCalendarAccess('owner', 'main', 'editor'), { code: 'HOLIDAY_CALENDAR_READ_ONLY' });
  await assert.rejects(() => service.getUserCalendarAccess('stranger', 'main'), { code: 'CALENDAR_NOT_FOUND' });
  await assert.rejects(() => service.updateCalendarForUser('owner', 'main', { name: 'Changed' }), { code: 'HOLIDAY_CALENDAR_READ_ONLY' });
  await assert.rejects(() => service.updateCalendarForUser('owner', 'main', { isArchived: true, name: 'Changed' }), { code: 'HOLIDAY_CALENDAR_READ_ONLY' });
  assert.equal((await service.updateCalendarForUser('owner', 'main', { isArchived: true })).isArchived, true);
  assert.equal((await service.getCalendarForUser('owner', 'main')).isArchived, true);
  assert.equal((await service.getCalendarForUser('admin', 'main')).isArchived, false);
  assert.equal((await service.listCalendars('owner'))[0].isArchived, true);
  assert.equal((await service.listCalendars('admin'))[0].isArchived, false);
  assert.equal((await service.updateCalendarForUser('owner', 'main', { isArchived: false })).isArchived, false);
  assert.equal((await service.listCalendars('owner'))[0].isArchived, false);
  await assert.rejects(() => service.deleteCalendarForUser('owner', 'main'), { code: 'HOLIDAY_CALENDAR_READ_ONLY' });
  await assert.rejects(() => service.updateCalendarForUser('stranger', 'main', { isArchived: true }), { code: 'CALENDAR_NOT_FOUND' });
  assert.equal(writes, 1);
});

test('only the calendar owner can delete an ordinary calendar', async () => {
  let deleted = 0;
  const service = loadWithMocks('../src/services/calendarService.js', {
    '../models/Calendar': {
      findById: async () => ({ _id: 'team', ownerUserId: 'owner', isMain: false }),
      deleteOne: async () => { deleted += 1; return { deletedCount: 1 }; },
    },
    '../models/CalendarMember': {
      findOne: async ({ userId }) => ({ role: userId === 'admin' ? 'admin' : 'editor' }),
      deleteMany: async () => {},
    },
    '../models/CalendarShareLink': { deleteMany: async () => {} },
    '../models/CalendarInvitation': { deleteMany: async () => {} },
    '../models/Event': {
      find: () => ({ select() { return this; }, lean: async () => [{ _id: 'team-event' }] }),
      deleteMany: async () => {},
    },
    '../models/Notification': { updateMany: async (filter, update) => { assert.deepEqual(filter.targetId.$in, ['team', 'team-event']); assert.deepEqual(update, { $set: { targetId: null } }); } },
    './personalCalendarService': {},
    './notificationService': { notifyCalendarChange: async () => {} },
  });

  await assert.rejects(service.deleteCalendarForUser('admin', 'team'), { code: 'CALENDAR_DELETE_FORBIDDEN' });
  await assert.rejects(service.deleteCalendarForUser('editor', 'team'), { code: 'CALENDAR_DELETE_FORBIDDEN' });
  assert.equal(deleted, 0);

  await service.deleteCalendarForUser('owner', 'team');
  assert.equal(deleted, 1);
});

test('national holidays use country, exact dates, stable IDs, filtering and one cached provider request', async (t) => {
  const stored = [];
  const matches = (event, query) => Object.entries(query).every(([key, value]) => {
    if (key === 'date') return event.date >= value.$gte && (value.$lt ? event.date < value.$lt : event.date <= value.$lte);
    if (key === '_id' && value.$nin) return !value.$nin.includes(event._id);
    return event[key] === value;
  });
  const eventModel = {
    find: (query) => ({ lean: async () => stored.filter((event) => matches(event, query)) }),
    findOne: (query) => ({ lean: async () => stored.find((event) => event._id === query._id && event.calendarId === query.calendarId) || null }),
    bulkWrite: async (operations) => {
      for (const { updateOne } of operations) {
        const index = stored.findIndex((event) => event._id === updateOne.filter._id && event.calendarId === updateOne.filter.calendarId);
        if (index < 0) stored.push({ ...updateOne.update.$set, _id: updateOne.filter._id, calendarId: updateOne.filter.calendarId });
        else Object.assign(stored[index], updateOne.update.$set);
      }
    },
    deleteMany: async (query) => {
      for (let index = stored.length - 1; index >= 0; index -= 1) {
        if (matches(stored[index], query) && !query._id.$nin.includes(stored[index]._id)) stored.splice(index, 1);
      }
    },
  };
  const service = loadWithMocks('../src/services/holidayService.js', {
    '../models/Event': eventModel,
  });
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  let calls = 0;
  const record = { countryCode: 'UA', date: '2026-01-01', localName: 'Новий рік', name: 'New Year', global: true, types: ['Public'] };
  global.fetch = async (url) => {
    calls += 1;
    assert.equal(url, 'https://date.nager.at/api/v3/PublicHolidays/2026/UA');
    return { ok: true, json: async () => [record, record, { ...record, global: false }, { ...record, types: ['Observance'] }, { ...record, date: '2026-02-30' }] };
  };
  const calendar = { _id: 'holiday-calendar', countryCode: 'UA', color: '#D97706' };
  const from = new Date('2026-01-01'), to = new Date('2026-01-31');
  const events = await service.listHolidays(calendar, { types: [], categories: [] }, from, to);
  assert.equal(events.length, 1);
  assert.equal(stored.length, 1);
  assert.equal(events[0].title, record.localName);
  assert.equal(events[0].date.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.match(events[0]._id, /^[a-f0-9]{24}$/);
  assert.deepEqual(await service.getHoliday(calendar, events[0]._id), events[0]);
  assert.equal(calls, 1);
  assert.deepEqual(await service.listHolidays(calendar, { types: ['task'], categories: [] }, from, to), []);
  global.fetch = async () => { throw new Error('network down'); };
  const restartedService = loadWithMocks('../src/services/holidayService.js', { '../models/Event': eventModel });
  const savedEvents = await restartedService.listHolidays(calendar, { types: [], categories: [] }, from, to);
  assert.equal(savedEvents.length, 1);
  assert.equal(savedEvents[0].title, record.localName);
  await assert.rejects(() => restartedService.listHolidays({ ...calendar, _id: 'german-holidays', countryCode: 'DE' }, { types: [], categories: [] }, from, to), { code: 'HOLIDAYS_UNAVAILABLE' });
});

test('event invitation stores only a hash, checks editor access, and consumes a valid response once', async () => {
  let token, stored, answered = false, role, sentAt = false;
  const email = 'friend@example.test';
  const event = { title: 'Review', startsAt: new Date('2026-12-01'), type: 'arrangement' };
  const service = loadWithMocks('../src/services/eventInvitationService.js', {
    '../models/Event': {
      findOneAndUpdate: async (filter, update) => {
        assert.equal(filter.attendees.$elemMatch.email, email);
        stored = update.$set['attendees.$.inviteToken'];
        assert.ok(update.$set['attendees.$.expiresAt'] > new Date());
        return event;
      },
      exists: async () => true,
      findOne: (filter) => filter._id
        ? ({ select: async () => ({ createdByUserId: 'owner' }) })
        : ({ select: () => ({ lean: async () => !answered && filter.attendees.$elemMatch.inviteToken === stored ? event : null }) }),
      updateOne: async (filter, update) => {
        const query = filter.attendees.$elemMatch;
        if (query.inviteToken !== stored || answered) return { modifiedCount: 0 };
        if (update.$set['attendees.$.inviteStatus']) {
          assert.equal(update.$set['attendees.$.inviteToken'], null);
          answered = true;
        } else if (update.$set['attendees.$.invitationSentAt']) sentAt = true;
        return { modifiedCount: 1 };
      },
    },
    './calendarService': { getUserCalendarAccess: async (user, id, requiredRole) => { role = requiredRole; return { calendar: { timeZone: 'UTC' }, role: 'owner' }; } },
    '../config/mail': { ensureMailConfigured: () => {}, sendEventInvitationEmail: async (to, values) => { assert.equal(to, email); assert.equal(Object.hasOwn(values, 'timeZone'), false); token = values.token; } },
    './emailDeliveryQueue': { enqueueEmailDelivery: (deliver) => deliver() },
  });
  assert.deepEqual(await service.sendInvitation('owner', 'calendar', 'event', email, 'en'), { messageCode: 'EVENT_INVITATION_SENT' });
  assert.equal(role, 'editor');
  assert.equal(stored, createHash('sha256').update(token).digest('hex'));
  assert.notEqual(token, stored);
  assert.equal(sentAt, true);
  assert.equal((await service.previewInvitation(token)).title, 'Review');
  assert.deepEqual(await service.respondInvitation(token, 'accepted'), { status: 'accepted' });
  await assert.rejects(() => service.respondInvitation(token, 'declined'), { code: 'EVENT_INVITATION_INVALID' });
  await assert.rejects(() => service.previewInvitation('invalid'), { code: 'EVENT_INVITATION_INVALID' });
});

test('editor cannot send an invitation for an event created by another user', async () => {
  let invitationUpdates = 0;
  const service = loadWithMocks('../src/services/eventInvitationService.js', {
    '../models/Event': {
      findOne: () => ({ select: async () => ({ createdByUserId: 'owner' }) }),
      findOneAndUpdate: async () => { invitationUpdates += 1; },
    },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { timeZone: 'UTC' }, role: 'editor' }),
    },
    '../config/mail': { ensureMailConfigured: () => {}, sendEventInvitationEmail: async () => {} },
    './emailDeliveryQueue': { enqueueEmailDelivery: (deliver) => deliver() },
  });

  await assert.rejects(
    () => service.sendInvitation('editor', 'calendar', 'event', 'friend@example.test', 'en'),
    { code: 'EVENT_EDIT_FORBIDDEN' },
  );
  assert.equal(invitationUpdates, 0);
});

test('failed SMTP clears the active invitation token and does not report success', async () => {
  let revoked = false;
  const service = loadWithMocks('../src/services/eventInvitationService.js', {
    '../models/Event': {
      findOne: () => ({ select: async () => ({ createdByUserId: 'owner' }) }),
      findOneAndUpdate: async () => ({ title: 'Test', startsAt: new Date(), type: 'task' }),
      exists: async () => true,
      updateOne: async (filter, update) => { revoked = update.$set['attendees.$.inviteToken'] === null; },
    },
    './calendarService': { getUserCalendarAccess: async () => ({ calendar: { timeZone: 'UTC' }, role: 'owner' }) },
    '../config/mail': { ensureMailConfigured: () => {}, sendEventInvitationEmail: async () => { throw new Error('private details'); } },
    './emailDeliveryQueue': { enqueueEmailDelivery: (deliver) => deliver() },
  });
  await assert.rejects(() => service.sendInvitation('owner', 'calendar', 'event', 'friend@example.test', 'en'), { code: 'EMAIL_DELIVERY_FAILED' });
  assert.equal(revoked, true);
});

test('shared calendar settings notify only after a real successful change', async () => {
  const changes = [];
  let current = { _id: 'team', ownerUserId: 'owner', name: 'Team' };
  const service = loadWithMocks('../src/services/calendarService.js', {
    '../models/Calendar': { findById: async () => current, findByIdAndUpdate: async (_, update) => { current = { ...current, ...update.$set }; return current; } },
    '../models/CalendarMember': { findOne: async () => ({ role: 'editor' }) },
    '../models/CalendarShareLink': {}, '../models/CalendarInvitation': {}, '../models/Event': {}, '../models/Notification': {}, './personalCalendarService': {},
    './notificationService': { notifyCalendarChange: async (calendar, actor, kind) => changes.push([calendar.name, actor, kind]) },
  });
  await service.updateCalendarForUser('editor', 'team', { name: 'Team' });
  assert.equal(changes.length, 0);
  await service.updateCalendarForUser('editor', 'team', { name: 'Work' });
  assert.deepEqual(changes, [['Work','editor','calendar_updated']]);
});
