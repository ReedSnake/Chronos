const User = require('../../models/User');
const MIGRATION_ID = 'user-time-zone-device-default-v1';

let migrationPromise;

async function migrateLegacyUserTimeZones(userModel = User) {
  const migrations = userModel.db.collection('schema_migrations');
  if (await migrations.findOne({ _id: MIGRATION_ID })) return;

  await userModel.collection.updateMany(
    { 'settings.timeZone': 'UTC' },
    { $unset: { 'settings.timeZone': '' } },
  );
  try {
    await migrations.updateOne(
      { _id: MIGRATION_ID },
      { $setOnInsert: { appliedAt: new Date() } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

function runUserTimeZoneMigration() {
  if (!migrationPromise) {
    migrationPromise = migrateLegacyUserTimeZones().catch((error) => {
      migrationPromise = undefined;
      throw error;
    });
  }
  return migrationPromise;
}

module.exports = { migrateLegacyUserTimeZones, runUserTimeZoneMigration };
