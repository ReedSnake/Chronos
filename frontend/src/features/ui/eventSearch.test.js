import test from 'node:test';
import assert from 'node:assert/strict';
import { searchEventsByTitle } from './eventSearch.js';

test('title search uses active calendars, no date range, and ranks exact names first', async () => {
  const calls = [];
  const service = {
    list: async () => ({ calendars: [{ id: 'a', name: 'Work' }, { id: 'b', name: 'Personal' }, { id: 'old', isArchived: true }] }),
    listEvents: async (id, filters) => {
      calls.push([id, filters]);
      return { events: id === 'a' ? [{ id: '1', title: 'Planning meeting', startsAt: '2030-01-01' }, { id: '2', title: 'Other', description: 'Planning' }] : [{ id: '3', title: 'Planning', startsAt: '2020-01-01' }] };
    },
  };
  const result = await searchEventsByTitle(service, '  planning ');
  assert.deepEqual(calls, [['a', { title: 'planning', limit: 30 }], ['b', { title: 'planning', limit: 30 }]]);
  assert.deepEqual(result.events.map(event => event.id), ['3', '1']);
  assert.equal(result.events[0].calendarName, 'Personal');
  assert.equal(result.failed, 0);
});
test('empty search makes no requests; partial and total failures are distinguished', async () => {
  assert.deepEqual(await searchEventsByTitle({}, ' '), { events: [], failed: 0 });
  const service = { list: async () => ({ calendars: [{ id: 'a' }, { id: 'b' }] }), listEvents: async id => { if (id === 'a') throw Error('offline'); return { events: [{ title: 'Task' }] }; } };
  assert.equal((await searchEventsByTitle(service, 'task')).failed, 1);
  await assert.rejects(searchEventsByTitle({ ...service, listEvents: async () => { throw Error('offline'); } }, 'task'));
});

test('type keywords find events even when their titles do not contain the keyword', async () => {
  const calls = [];
  const service = {
    list: async () => ({ calendars: [{ id: 'a', name: 'Personal' }] }),
    listEvents: async (id, filters) => {
      calls.push(filters);
      return { events: [{ id: '1', title: 'Buy milk', type: 'task' }, { id: '2', title: 'Task review', type: 'arrangement' }, { id: '3', title: 'Call', type: 'reminder' }] };
    },
  };
  assert.deepEqual((await searchEventsByTitle(service, 'Task')).events.map(e => e.id), ['2', '1']);
  assert.deepEqual(calls[0], { title: 'Task', limit: 30, searchTypes: ['task'] });
  assert.deepEqual((await searchEventsByTitle(service, 'ЗАВДАННЯ')).events.map(e => e.id), ['1']);
  for (const [keyword, type] of [['Arrangement', 'arrangement'], ['Reminder', 'reminder'], ['Holiday', 'holiday'], ['Свято', 'holiday']]) {
    await searchEventsByTitle(service, keyword);
    assert.deepEqual(calls.at(-1).searchTypes, [type]);
  }
});


test('international holiday names survive client filtering and rank exact matches before prefixes and fragments', async () => {
  const service = {
    list: async () => ({ calendars: [{ id: 'holidays', name: 'Ukraine' }] }),
    listEvents: async () => ({ events: [
      { id: 'fragment', type: 'holiday', title: 'Переддень Різдва', internationalName: 'Orthodox Christmas Eve', startsAt: '2028-01-06' },
      { id: 'prefix', type: 'holiday', title: 'Різдвяний день', internationalName: 'Christmas Day', startsAt: '2027-12-25' },
      { id: 'exact', type: 'holiday', title: 'Різдво', internationalName: 'Christmas', startsAt: '2026-12-25' },
      { id: 'local', type: 'holiday', title: 'Christmas Island Day', internationalName: 'Island Day', startsAt: '2026-12-01' },
      { id: 'unrelated', type: 'task', title: 'Buy gifts', description: 'Christmas' },
    ] }),
  };
  assert.deepEqual((await searchEventsByTitle(service, ' CHRISTMAS ')).events.map(e => e.id), ['exact', 'prefix', 'local', 'fragment']);
  assert.deepEqual((await searchEventsByTitle(service, 'різд')).events.map(e => e.id), ['prefix', 'exact', 'fragment']);
});
