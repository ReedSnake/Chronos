const Calendar = require('../../models/Calendar');

let migrationPromise;

async function migrateCalendarTimeZones(calendarModel = Calendar) {
  await calendarModel.collection.updateMany(
    { timeZone: { $exists: true } },
    { $unset: { timeZone: '' } },
  );
}

function runCalendarTimeZoneMigration() {
  if (!migrationPromise) {
    migrationPromise = migrateCalendarTimeZones().catch((error) => {
      migrationPromise = undefined;
      throw error;
    });
  }
  return migrationPromise;
}

module.exports = { migrateCalendarTimeZones, runCalendarTimeZoneMigration };
