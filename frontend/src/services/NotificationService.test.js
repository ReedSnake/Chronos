import test from 'node:test';
import assert from 'node:assert/strict';
import { NotificationService } from './NotificationService.js';

test('notification service accepts the new inbox contract', async () => {
  const inbox = {
    notifications: [{
      id: 'user:created:event:event:1',
      kind: 'created',
      targetType: 'event',
      targetId: '0123456789abcdef01234567',
      title: 'Planning',
      message: 'Team',
      eventAt: '2026-12-01T10:00:00Z',
      dueAt: '2026-12-01T09:00:00Z',
      read: false,
    }],
    unreadCount: 1,
  };
  const service = new NotificationService({ get: async () => inbox });
  assert.equal(await service.list(), inbox);
});

test('notification service rejects the legacy readAt and calendarId shape', async () => {
  const service = new NotificationService({
    get: async () => ({ notifications: [{ id: 'legacy', readAt: null, calendarId: 'calendar' }], unreadCount: 1 }),
  });
  await assert.rejects(service.list(), { message: 'INVALID_NOTIFICATIONS_RESPONSE' });
});
