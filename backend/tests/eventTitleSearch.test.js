const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { readFileSync } = require('node:fs');
const { validateEventFilters } = require('../src/validators/eventValidators');

function mockService(Event, getUserCalendarAccess) {
  const filename = require.resolve('../src/services/eventService');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(require('node:path').dirname(filename));
  const replacements = {
    '../models/Event': Event, '../models/Calendar': {}, '../models/EventOccurrenceException': {}, '../models/Notification': {},
    './holidayService': {}, './notificationService': {}, './calendarService': { getUserCalendarAccess },
  };
  const prior = Module._load;
  Module._load = function(request, parent, isMain) {
    if (parent?.filename === filename && Object.hasOwn(replacements, request)) return replacements[request];
    return prior.call(this, request, parent, isMain);
  };
  try { loaded._compile(readFileSync(filename, 'utf8'), filename); } finally { Module._load = prior; }
  return loaded.exports;
}

test('title filter is validated and does not change regular list or public link filters', () => {
  assert.equal(validateEventFilters({ title: '  Task  ' }, { allowTargetUserId: true }).title, 'Task');
  assert.equal(validateEventFilters({}).title, undefined);
  for (const title of ['', ' ', {}, ['a'], 'x'.repeat(201)]) assert.throws(() => validateEventFilters({ title }, { allowTargetUserId: true }));
  assert.throws(() => validateEventFilters({ title: 'task' }));
  assert.throws(() => validateEventFilters({ title: 'task', from: '2026-01-01' }, { allowTargetUserId: true }));
});

test('title search enforces access and escapes regex special characters without a date limit', async () => {
  const calls = [];
  const record = { _id: 'task-id', calendarId: 'cal', title: 'Task (a).*', type: 'task', startsAt: new Date('2020-01-01') };
  const Event = {
    find(query) { calls.push(['find', query]); return { sort() { return this; }, skip(n) { assert.equal(n, 0); return this; }, limit(n) { assert.equal(n, 30); return this; }, lean: async () => [record] }; },
    countDocuments: async query => { calls.push(['count', query]); return 1; },
  };
  const service = mockService(Event, async (...args) => { calls.push(['access', args]); return { calendar: {} }; });
  const filters = validateEventFilters({ title: '(a).*', limit: '30' }, { allowTargetUserId: true });
  const result = await service.listCalendarEvents('user', 'cal', filters);
  assert.deepEqual(calls[0], ['access', ['user', 'cal', 'viewer']]);
  const nameMatch = { $regex: '\\(a\\)\\.\\*', $options: 'i' };
  assert.deepEqual(calls[1][1], { calendarId: 'cal', $or: [{ title: nameMatch }, { type: 'holiday', internationalName: nameMatch }] });
  assert.equal(result.events[0].id, 'task-id');
  assert.equal(result.pagination.total, 1);
  const denied = mockService({ find() { assert.fail('must not query without access'); } }, async () => { throw Error('denied'); });
  await assert.rejects(denied.listCalendarEvents('other', 'cal', filters), /denied/);
});

test('type keyword search is validated and matches title OR type within the authorized calendar', async () => {
  assert.throws(() => validateEventFilters({ searchTypes: 'task' }, { allowTargetUserId: true }));
  assert.throws(() => validateEventFilters({ title: 'Task', searchTypes: 'unknown' }, { allowTargetUserId: true }));
  assert.throws(() => validateEventFilters({ title: 'Task', searchTypes: 'task' }));
  const filters = validateEventFilters({ title: 'Task', searchTypes: 'task', types: 'task,reminder' }, { allowTargetUserId: true });
  const calls = [];
  const Event = {
    find(query) { calls.push(query); return { sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => [{ _id: 'a', calendarId: 'cal', title: 'Buy milk', type: 'task' }] }; },
    countDocuments: async query => { calls.push(query); return 1; },
  };
  const service = mockService(Event, async () => ({ calendar: {} }));
  const result = await service.listCalendarEvents('user', 'cal', filters);
  const expected = { calendarId: 'cal', $or: [{ title: { $regex: 'Task', $options: 'i' } }, { type: 'holiday', internationalName: { $regex: 'Task', $options: 'i' } }, { type: { $in: ['task'] } }], type: { $in: ['task', 'reminder'] } };
  assert.deepEqual(calls, [expected, expected]);
  assert.equal(result.events[0].title, 'Buy milk');
});


test('holiday names are searchable in either language, within the authorized calendar', async () => {
  const records = [
    { _id: 'holiday', calendarId: 'cal', type: 'holiday', title: 'Різдво', internationalName: 'Christmas Day' },
    { _id: 'other', calendarId: 'other-cal', type: 'holiday', title: 'Різдво', internationalName: 'Christmas Day' },
    { _id: 'task', calendarId: 'cal', type: 'task', title: 'Other', internationalName: 'Christmas Day' },
  ];
  const matching = query => records.filter(record => record.calendarId === query.calendarId && query.$or.some(clause => Object.entries(clause).every(([key, value]) => value.$regex !== undefined ? new RegExp(value.$regex, value.$options).test(record[key] ?? '') : record[key] === value)));
  const Event = {
    find(query) { return { sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => matching(query) }; },
    countDocuments: async query => matching(query).length,
  };
  for (const calendar of [{}, { isHolidayCalendar: true, color: '#123456' }]) {
    const service = mockService(Event, async () => ({ calendar }));
    for (const title of ['christmas', 'CHRISTMAS DAY', 'різд']) {
      const result = await service.listCalendarEvents('user', 'cal', validateEventFilters({ title }, { allowTargetUserId: true }));
      assert.deepEqual(result.events.map(event => event.id), ['holiday']);
      assert.equal(result.events[0].internationalName, 'Christmas Day');
      assert.equal(result.pagination.total, 1);
    }
  }
});
