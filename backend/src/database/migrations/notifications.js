const Notification = require('../../models/Notification');

const MIGRATION_ID = 'notification-inbox-contract-v1';
const LEGACY_FIELDS = {
  calendarId: '',
  eventId: '',
  occurrenceId: '',
  calendarName: '',
  readAt: '',
  createdAt: '',
  updatedAt: '',
  __v: '',
};
const kinds = new Set(['created', 'updated', 'deleted', 'canceled', 'timeCome', 'system']);
let migrationPromise;

function milliseconds(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Notification migration encountered an invalid timestamp');
  return date.getTime();
}

function notificationFields(source) {
  if (source.userId == null) throw new Error('Notification migration encountered a record without userId');
  let kind = source.kind;
  let targetType = source.targetType || null;
  if (!kinds.has(kind)) {
    const mapped = {
      welcome: ['system', null],
      reminder: ['timeCome', 'reminder'],
      task_deadline: ['timeCome', source.occurrenceId ? 'recurringEvent' : 'event'],
      event_created: ['created', source.occurrenceId ? 'recurringEvent' : 'event'],
      event_updated: ['updated', source.occurrenceId ? 'recurringEvent' : 'event'],
      event_canceled: ['canceled', source.occurrenceId ? 'recurringEvent' : 'event'],
      event_deleted: ['deleted', source.occurrenceId ? 'recurringEvent' : 'event'],
      calendar_updated: ['updated', 'calendar'],
    }[kind];
    if (!mapped) throw new Error(`Notification migration encountered unsupported kind: ${String(kind)}`);
    [kind, targetType] = mapped;
  }
  if (kind === 'system') targetType = null;
  if (!targetType && kind !== 'system') {
    targetType = source.calendarId && !source.eventId
      ? 'calendar'
      : source.occurrenceId ? 'recurringEvent' : source.eventId ? 'event' : null;
  }

  const targetId = kind === 'system' || kind === 'deleted'
    ? null
    : source.targetId ?? (targetType === 'calendar' ? source.calendarId : source.eventId) ?? null;
  const dueAtValue = source.dueAt || source.createdAt || source.updatedAt;
  if (!dueAtValue) throw new Error('Notification migration encountered a record without dueAt');
  const dueAt = new Date(dueAtValue);
  if (!Number.isFinite(dueAt.getTime())) throw new Error('Notification migration encountered an invalid dueAt');
  const eventAt = source.eventAt ? new Date(source.eventAt) : null;
  if (eventAt && !Number.isFinite(eventAt.getTime())) throw new Error('Notification migration encountered an invalid eventAt');
  const read = typeof source.read === 'boolean' ? source.read : Boolean(source.readAt);
  const title = kind === 'system' && source.kind === 'welcome'
    ? 'welcome'
    : String(source.title || '');
  const message = kind === 'system' ? '' : String(source.message ?? source.calendarName ?? '');
  const versionAt = kind === 'system'
    ? 'welcome'
    : kind === 'timeCome'
      ? milliseconds(eventAt || dueAt)
      : milliseconds(source.updatedAt || source.createdAt || eventAt || dueAt);
  const identityId = source.occurrenceId || targetId || (kind === 'deleted' ? source.eventId : null);

  return {
    _id: `${source.userId}:${kind}:${targetType || 'system'}:${identityId || 'global'}:${versionAt}`,
    userId: source.userId,
    kind,
    targetType,
    targetId,
    title,
    message,
    eventAt,
    dueAt,
    read,
  };
}

async function migrateNotifications(notificationModel = Notification) {
  const collection = notificationModel.collection;
  const migrations = notificationModel.db.collection('schema_migrations');
  if (await migrations.findOne({ _id: MIGRATION_ID })) return;

  for await (const source of collection.find({})) {
    const record = notificationFields(source);
    const { _id, ...fields } = record;
    try {
      await collection.updateOne(
        { _id },
        { $set: fields, $unset: LEGACY_FIELDS },
        { upsert: true },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      await collection.updateOne({ _id }, { $set: fields, $unset: LEGACY_FIELDS });
    }
    if (String(source._id) !== _id) {
      await collection.deleteOne({ _id: source._id });
    }
  }

  const indexes = await collection.indexes().catch((error) => {
    if (error.code === 26 || error.codeName === 'NamespaceNotFound') return [];
    throw error;
  });
  if (indexes.some((index) => index.name === 'userId_1_readAt_1')) {
    try {
      await collection.dropIndex('userId_1_readAt_1');
    } catch (error) {
      if (error.code !== 27 && error.codeName !== 'IndexNotFound') throw error;
    }
  }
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

function runNotificationMigration() {
  if (!migrationPromise) {
    migrationPromise = migrateNotifications().catch((error) => {
      migrationPromise = undefined;
      throw error;
    });
  }
  return migrationPromise;
}

module.exports = {
  migrateNotifications,
  notificationFields,
  runNotificationMigration,
};
