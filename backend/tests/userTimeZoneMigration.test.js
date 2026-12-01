const assert = require('node:assert/strict');
const test = require('node:test');
const { migrateLegacyUserTimeZones } = require('../src/database/migrations/userTimeZone');

test('legacy UTC profile defaults become unset display preferences', async () => {
  const calls = [];
  let migrationDone = false;
  await migrateLegacyUserTimeZones({
    db: {
      collection: (name) => {
        assert.equal(name, 'schema_migrations');
        return {
          findOne: async () => null,
          updateOne: async (...args) => { calls.push(['migration', ...args]); migrationDone = true; },
        };
      },
    },
    collection: {
      updateMany: async (...args) => { calls.push(['users', ...args]); },
    },
  });
  assert.deepEqual(calls[0], ['users',
    { 'settings.timeZone': 'UTC' },
    { $unset: { 'settings.timeZone': '' } },
  ]);
  assert.equal(calls[1][0], 'migration');
  assert.deepEqual(calls[1][1], { _id: 'user-time-zone-device-default-v1' });
  assert.deepEqual(Object.keys(calls[1][2].$setOnInsert), ['appliedAt']);
  assert.ok(calls[1][2].$setOnInsert.appliedAt instanceof Date);
  assert.equal(calls[1][3].upsert, true);
  assert.equal(migrationDone, true);
});

test('completed user time-zone migration does not clear an explicitly selected UTC later', async () => {
  let updates = 0;
  await migrateLegacyUserTimeZones({
    db: { collection: () => ({ findOne: async () => ({ _id: 'user-time-zone-device-default-v1' }) }) },
    collection: { updateMany: async () => { updates += 1; } },
  });
  assert.equal(updates, 0);
});
