const assert = require('node:assert/strict');
const test = require('node:test');
const { migrateCalendarTimeZones } = require('../src/database/migrations/calendarTimeZone');

test('calendar time-zone migration unsets only legacy timeZone fields', async () => {
  let update;
  await migrateCalendarTimeZones({
    collection: {
      updateMany: async (...args) => { update = args; },
    },
  });
  assert.deepEqual(update, [
    { timeZone: { $exists: true } },
    { $unset: { timeZone: '' } },
  ]);
});
