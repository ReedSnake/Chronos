import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCalendarEvents } from './calendarEventLoader.js';

test('loadCalendarEvents paginates each calendar and preserves query filters', async () => {
  const requests = [];
  const service = {
    async listEvents(id, filters) {
      requests.push({ id, filters });
      return {
        events: [{ id: `${id}-${filters.page}` }],
        pagination: { totalPages: id === 'calendar-1' ? 2 : 1 },
      };
    },
  };
  const calendars = [{ id: 'calendar-1' }, { id: 'calendar-2' }];

  const result = await loadCalendarEvents(service, calendars, () => ({ types: ['task'] }));

  assert.deepEqual(result.groups.map(({ calendar, events }) => [calendar.id, events.map(event => event.id)]), [
    ['calendar-1', ['calendar-1-1', 'calendar-1-2']],
    ['calendar-2', ['calendar-2-1']],
  ]);
  assert.equal(result.failed, 0);
  assert.deepEqual(requests.map(({ id, filters }) => [id, filters.page, filters.limit, filters.types]), [
    ['calendar-1', 1, 100, ['task']],
    ['calendar-2', 1, 100, ['task']],
    ['calendar-1', 2, 100, ['task']],
  ]);
});

test('loadCalendarEvents returns successful calendars and reports failed calendars', async () => {
  const service = {
    async listEvents(id) {
      if (id === 'calendar-2') throw new Error('request failed');
      return { events: [{ id: 'event-1' }], pagination: { totalPages: 1 } };
    },
  };

  const result = await loadCalendarEvents(
    service,
    [{ id: 'calendar-1' }, { id: 'calendar-2' }],
    () => ({}),
  );

  assert.deepEqual(result.groups.map(({ calendar }) => calendar.id), ['calendar-1']);
  assert.equal(result.failed, 1);
  assert.equal(result.errors[0].message, 'request failed');
});

test('loadCalendarEvents reports ranges exceeding the supported page limit', async () => {
  const service = {
    async listEvents() {
      return { events: [], pagination: { totalPages: 101 } };
    },
  };

  const result = await loadCalendarEvents(service, [{ id: 'calendar-1' }], () => ({}));

  assert.deepEqual(result.groups, []);
  assert.equal(result.failed, 1);
  assert.equal(result.errors[0].message, 'EVENT_RANGE_TOO_LARGE');
});
