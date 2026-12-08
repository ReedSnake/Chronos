import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canWriteCalendar,
  canDeleteCalendar,
  canLeaveCalendar,
  canDeleteCalendarEvent,
  canEditCalendarEvent,
} from './calendarPermissions.js';

const event = { createdBy: { type: 'user', id: 'editor-1' } };

test('only active, non-holiday calendars with a write role are writable', () => {
  assert.equal(canWriteCalendar({ role: 'owner' }), true);
  assert.equal(canWriteCalendar({ role: 'admin' }), true);
  assert.equal(canWriteCalendar({ role: 'editor' }), true);
  assert.equal(canWriteCalendar({ role: 'viewer' }), false);
  assert.equal(canWriteCalendar({ role: 'owner', isArchived: true }), false);
  assert.equal(canWriteCalendar({ role: 'owner', isHolidayCalendar: true }), false);
  assert.equal(canWriteCalendar(null), false);
});

test('editors can edit only their own events while admins and owners can edit any event', () => {
  assert.equal(canEditCalendarEvent({ role: 'editor' }, event, 'editor-1'), true);
  assert.equal(canEditCalendarEvent({ role: 'editor' }, event, 'editor-2'), false);
  assert.equal(canEditCalendarEvent({ role: 'editor' }, {}, 'editor-1'), false);
  assert.equal(canEditCalendarEvent({ role: 'admin' }, {}, 'admin-1'), true);
  assert.equal(canEditCalendarEvent({ role: 'owner' }, {}, 'owner-1'), true);
});

test('only admins and owners can delete events, and only owners can delete ordinary calendars', () => {
  assert.equal(canDeleteCalendarEvent({ role: 'editor' }), false);
  assert.equal(canDeleteCalendarEvent({ role: 'admin' }), true);
  assert.equal(canDeleteCalendarEvent({ role: 'owner' }), true);
  assert.equal(canDeleteCalendar({ role: 'admin' }), false);
  assert.equal(canDeleteCalendar({ role: 'owner' }), true);
  assert.equal(canDeleteCalendar({ role: 'owner', isMain: true }), false);
});

test('all direct member roles can leave, including archived calendars, but owners and holiday viewers cannot', () => {
  for (const role of ['viewer', 'editor', 'admin']) {
    assert.equal(canLeaveCalendar({ role }), true);
    assert.equal(canLeaveCalendar({ role, isArchived: true }), true);
  }
  assert.equal(canLeaveCalendar({ role: 'viewer', isMain: true }), true);
  assert.equal(canLeaveCalendar({ role: 'viewer', isHolidayCalendar: true }), false);
  assert.equal(canLeaveCalendar({ role: 'owner' }), false);
  assert.equal(canLeaveCalendar({ role: 'owner', isMain: true }), false);
  assert.equal(canLeaveCalendar(null), false);
});
