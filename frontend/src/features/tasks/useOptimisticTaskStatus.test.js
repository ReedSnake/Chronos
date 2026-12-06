import test from 'node:test';
import assert from 'node:assert/strict';
import { mutateTaskStatus } from './useOptimisticTaskStatus.js';

test('mutateTaskStatus applies the new status before saving', async () => {
  const item = { id: 'event-1', calendarId: 'calendar-1', status: 'todo' };
  let status = item.status;
  let resolveSave;
  const calendarService = {
    updateEvent: async (...args) => {
      assert.equal(status, 'done');
      assert.deepEqual(args, ['calendar-1', 'event-1', { status: 'done' }]);
      await new Promise(resolve => { resolveSave = resolve; });
    },
  };

  const pending = mutateTaskStatus({
    calendarService,
    item,
    nextStatus: 'done',
    applyStatus: (_item, nextStatus) => { status = nextStatus; },
  });

  assert.equal(status, 'done');
  resolveSave();
  await pending;
  assert.equal(status, 'done');
});

test('mutateTaskStatus restores the previous status when saving fails', async () => {
  const item = { id: 'event-1', calendarId: 'calendar-1', status: 'in_progress' };
  let status = item.status;
  const failure = new Error('save failed');

  await assert.rejects(mutateTaskStatus({
    calendarService: { updateEvent: async () => { throw failure; } },
    item,
    nextStatus: 'done',
    applyStatus: (_item, nextStatus) => { status = nextStatus; },
  }), failure);

  assert.equal(status, 'in_progress');
});
