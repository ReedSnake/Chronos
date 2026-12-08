const assert = require('node:assert/strict');
const test = require('node:test');
const { migrateNotifications } = require('../src/database/migrations/notifications');

function migrationModel(initial) {
  const rows = initial.map((record) => ({ ...record }));
  const droppedIndexes = [];
  const migrationRows = new Set();
  const collection = {
    find: () => ({
      async *[Symbol.asyncIterator]() {
        for (const row of [...rows]) yield { ...row };
      },
    }),
    updateOne: async (filter, update) => {
      let row = rows.find((item) => item._id === filter._id);
      if (!row) {
        row = { _id: filter._id };
        rows.push(row);
      }
      Object.assign(row, update.$set);
      for (const field of Object.keys(update.$unset)) delete row[field];
    },
    deleteOne: async ({ _id }) => {
      const index = rows.findIndex((row) => row._id === _id);
      if (index >= 0) rows.splice(index, 1);
    },
    indexes: async () => [{ name: 'userId_1_readAt_1' }, { name: 'userId_1_dueAt_-1' }],
    dropIndex: async (name) => droppedIndexes.push(name),
  };
  return {
    rows,
    droppedIndexes,
    db: {
      collection: () => ({
        findOne: async ({ _id }) => migrationRows.has(_id) ? { _id } : null,
        updateOne: async ({ _id }) => migrationRows.add(_id),
      }),
    },
    collection,
  };
}

test('notification migration normalizes legacy records and replaces the readAt index', async () => {
  const dueAt = new Date('2026-12-01T10:00:00Z');
  const updatedAt = new Date('2026-11-30T10:00:00Z');
  const model = migrationModel([
    {
      _id: 'legacy-welcome',
      userId: 'user',
      kind: 'welcome',
      title: 'old welcome title',
      dueAt,
      readAt: null,
      createdAt: updatedAt,
      updatedAt,
      __v: 0,
    },
    {
      _id: 'legacy-reminder',
      userId: 'user',
      kind: 'reminder',
      eventId: 'event',
      calendarId: 'calendar',
      occurrenceId: 'event@2026-12-01T10:00:00.000Z',
      title: 'Planning',
      calendarName: 'Team',
      eventAt: dueAt,
      dueAt,
      readAt: dueAt,
      createdAt: updatedAt,
      updatedAt,
    },
    {
      _id: 'legacy-calendar',
      userId: 'user',
      kind: 'calendar_updated',
      calendarId: 'calendar',
      title: 'Team',
      calendarName: 'Team',
      dueAt,
      readAt: null,
      updatedAt,
    },
    {
      _id: 'legacy-deleted',
      userId: 'user',
      kind: 'event_deleted',
      eventId: 'event',
      title: 'Removed event',
      calendarName: 'Team',
      dueAt,
      readAt: null,
      updatedAt,
    },
  ]);

  await migrateNotifications(model);
  assert.equal(model.rows.length, 4);
  const welcome = model.rows.find((row) => row.kind === 'system');
  assert.equal(welcome._id, 'user:system:system:global:welcome');
  assert.equal(welcome.title, 'welcome');
  assert.equal(welcome.message, '');

  const reminder = model.rows.find((row) => row.kind === 'timeCome');
  assert.equal(reminder._id, `user:timeCome:reminder:event@2026-12-01T10:00:00.000Z:${dueAt.getTime()}`);
  assert.deepEqual(
    { targetType: reminder.targetType, targetId: reminder.targetId, title: reminder.title, message: reminder.message, read: reminder.read },
    { targetType: 'reminder', targetId: 'event', title: 'Planning', message: 'Team', read: true },
  );
  const calendar = model.rows.find((row) => row.targetType === 'calendar');
  assert.equal(calendar._id, `user:updated:calendar:calendar:${updatedAt.getTime()}`);
  assert.equal(calendar.targetId, 'calendar');
  const deleted = model.rows.find((row) => row.kind === 'deleted');
  assert.equal(deleted._id, `user:deleted:event:event:${updatedAt.getTime()}`);
  assert.equal(deleted.targetId, null);
  assert.equal(model.droppedIndexes.length, 1);
  assert.equal(model.droppedIndexes[0], 'userId_1_readAt_1');
  for (const row of model.rows) {
    for (const legacyField of ['calendarId', 'eventId', 'occurrenceId', 'calendarName', 'readAt', 'createdAt', 'updatedAt', '__v']) {
      assert.equal(Object.hasOwn(row, legacyField), false);
    }
  }

  await migrateNotifications(model);
  assert.equal(model.rows.length, 4);
  assert.equal(model.droppedIndexes.length, 1);
});
