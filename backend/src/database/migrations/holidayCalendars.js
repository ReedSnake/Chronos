const Calendar = require('../../models/Calendar');
const Event = require('../../models/Event');

let migrationPromise;

async function migrateHolidayCalendars(calendarModel = Calendar, eventModel = Event) {
  const indexes = await calendarModel.collection.indexes().catch((error) => {
    if (error.code === 26 || error.codeName === 'NamespaceNotFound') return [];
    throw error;
  });
  for (const index of indexes) {
    if (index.unique
      && index.key?.ownerUserId === 1
      && index.key?.isHolidayCalendar === 1
      && index.partialFilterExpression?.isHolidayCalendar === true) {
      await calendarModel.collection.dropIndex(index.name);
    }
  }

  const calendars = await calendarModel.find({ isHolidayCalendar: true }).lean();
  const byCountry = new Map();
  const withoutCountry = [];
  for (const calendar of calendars) {
    const countryCode = typeof calendar.countryCode === 'string'
      ? calendar.countryCode.trim().toUpperCase() : '';
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      withoutCountry.push(calendar);
      continue;
    }
    const group = byCountry.get(countryCode) || [];
    group.push(calendar);
    byCountry.set(countryCode, group);
  }

  for (const [countryCode, group] of byCountry) {
    group.sort((first, second) => Number(Boolean(first.ownerUserId)) - Number(Boolean(second.ownerUserId))
      || String(first._id).localeCompare(String(second._id)));
    const [canonical, ...duplicates] = group;
    await calendarModel.collection.updateOne(
      { _id: canonical._id },
      { $set: {
        isHolidayCalendar: true,
        countryCode,
        name: 'National holidays',
        color: '#D97706',
        isMain: false,
        isArchived: false,
      }, $unset: { ownerUserId: 1 } },
    );
    for (const duplicate of duplicates) {
      await eventModel.collection.updateMany(
        { calendarId: duplicate._id },
        { $set: { calendarId: canonical._id } },
      );
      await calendarModel.collection.deleteOne({ _id: duplicate._id });
    }
  }

  for (const calendar of withoutCountry) {
    await eventModel.collection.deleteMany({ calendarId: calendar._id, type: 'holiday' });
    await calendarModel.collection.deleteOne({ _id: calendar._id });
  }
}

function runHolidayCalendarMigration() {
  if (!migrationPromise) {
    migrationPromise = migrateHolidayCalendars().catch((error) => {
      migrationPromise = undefined;
      throw error;
    });
  }
  return migrationPromise;
}

module.exports = { migrateHolidayCalendars, runHolidayCalendarMigration };
