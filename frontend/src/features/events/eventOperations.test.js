import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteEventRecord,
  inviteEventAttendee,
  loadEventForEditing,
  markInvitationSent,
  persistEvent,
} from './eventOperations.js';

test('event operations load, update, create and delete using the selected calendar', async () => {
  const calls = [];
  const calendarService = {
    async getEvent(...args) { calls.push(['get', ...args]); return { event: { id: 'event-1' } }; },
    async updateEvent(...args) { calls.push(['update', ...args]); },
    async createEvent(...args) { calls.push(['create', ...args]); },
    async deleteEvent(...args) { calls.push(['delete', ...args]); },
  };
  const values = { title: 'Updated' };

  assert.deepEqual(await loadEventForEditing(calendarService, 'calendar-1', 'event-1'), { id: 'event-1' });
  await loadEventForEditing(calendarService, 'calendar-1', 'event-1', 'event-1@2026-12-01T10:00:00.000Z');
  await persistEvent(calendarService, { calendarId: 'calendar-1', eventId: 'event-1', values, applyTo: 'occurrence', occurrenceId: 'event-1@2026-12-01T10:00:00.000Z' });
  await persistEvent(calendarService, { calendarId: 'calendar-1', values });
  await deleteEventRecord(calendarService, 'calendar-1', 'event-1', 'occurrence', 'event-1@2026-12-01T10:00:00.000Z');

  assert.deepEqual(calls, [
    ['get', 'calendar-1', 'event-1'],
    ['get', 'calendar-1', 'event-1', 'event-1@2026-12-01T10:00:00.000Z'],
    ['update', 'calendar-1', 'event-1', values, 'occurrence', 'event-1@2026-12-01T10:00:00.000Z'],
    ['create', 'calendar-1', values],
    ['delete', 'calendar-1', 'event-1', 'occurrence', 'event-1@2026-12-01T10:00:00.000Z'],
  ]);
});

test('event invitation sends first and returns refreshed attendees when available', async () => {
  const calls = [];
  const attendees = [{ email: 'person@example.com', inviteStatus: 'pending' }];
  const calendarService = {
    async sendEventInvitation(...args) { calls.push(['send', ...args]); },
    async getEvent(...args) { calls.push(['get', ...args]); return { event: { attendees } }; },
  };

  assert.deepEqual(await inviteEventAttendee(calendarService, 'calendar-1', 'event-1', 'person@example.com'), attendees);
  assert.deepEqual(calls, [
    ['send', 'calendar-1', 'event-1', 'person@example.com'],
    ['get', 'calendar-1', 'event-1'],
  ]);
});

test('invitation refresh failure uses local sent state, but send failure propagates', async () => {
  const before = [{ email: 'person@example.com', inviteStatus: 'pending' }, { email: 'other@example.com' }];
  const refreshed = markInvitationSent(before, 'person@example.com');
  assert.ok(refreshed[0].invitationSentAt);
  assert.equal(refreshed[1].invitationSentAt, undefined);
  assert.equal(before[0].invitationSentAt, undefined);

  const calendarService = {
    async sendEventInvitation() {},
    async getEvent() { throw new Error('refresh failed'); },
  };
  assert.equal(await inviteEventAttendee(calendarService, 'calendar-1', 'event-1', 'person@example.com'), null);
  await assert.rejects(inviteEventAttendee({
    async sendEventInvitation() { throw new Error('send failed'); },
  }, 'calendar-1', 'event-1', 'person@example.com'), { message: 'send failed' });
});
