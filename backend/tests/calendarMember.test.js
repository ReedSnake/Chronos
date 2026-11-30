const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const Module = require('node:module');
const { readFileSync } = require('node:fs');
const {
  validateCalendarMemberCreate,
  validateCalendarMemberUpdate,
} = require('../src/validators/calendarValidators');

function loadWithMocks(relativePath, replacements) {
  const filename = path.resolve(__dirname, relativePath);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const prior = Module._load;
  Module._load = function mocked(request, parent, isMain) {
    if (parent?.filename === filename && Object.hasOwn(replacements, request)) return replacements[request];
    return prior.call(this, request, parent, isMain);
  };
  try { loaded._compile(readFileSync(filename, 'utf8'), filename); }
  finally { Module._load = prior; }
  return loaded.exports;
}

test('calendar member validation limits direct membership to an email and calendar role', () => {
  assert.deepEqual(validateCalendarMemberCreate({ email: ' Member@example.test ', role: 'editor' }), {
    email: 'member@example.test', role: 'editor',
  });
  assert.deepEqual(validateCalendarMemberUpdate({ role: 'viewer' }), { role: 'viewer' });
  assert.throws(() => validateCalendarMemberCreate({ email: 'member@example.test', role: 'owner' }));
  assert.throws(() => validateCalendarMemberUpdate({ role: 'owner' }));
});

test('an admin can add a verified existing user as a calendar member', async () => {
  let created;
  let revokedInvitation;
  let invitationFilter;
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {
      findOne: () => ({ select: async () => ({ _id: 'member-id', name: 'Member', email: 'member@example.test' }) }),
    },
    '../models/CalendarMember': {
      findOne: async () => null,
      create: async (value) => { created = value; return { _id: 'membership-id', ...value, createdAt: null }; },
    },
    '../models/CalendarInvitation': {
      exists: async () => false,
      updateMany: async (...args) => { revokedInvitation = args; invitationFilter = args[0]; },
    },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { ownerUserId: 'owner-id' }, role: 'admin' }),
    },
  });
  const member = await service.createCalendarMember('admin-id', 'calendar-id', {
    email: 'member@example.test', role: 'editor',
  });
  assert.deepEqual(created, {
    calendarId: 'calendar-id', userId: 'member-id', role: 'editor', addedByUserId: 'admin-id',
  });
  assert.equal(member.email, 'member@example.test');
  assert.equal(member.role, 'editor');
  assert.deepEqual(revokedInvitation[0], {
    calendarId: 'calendar-id', email: 'member@example.test', status: 'pending', role: { $ne: 'admin' },
  });
  assert.deepEqual(invitationFilter.role, { $ne: 'admin' });
});

test('an admin can update and remove a non-admin member', async () => {
  let deleted;
  const membership = { _id: 'membership-id', userId: 'member-id', role: 'viewer', calendarId: 'calendar-id' };
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {
      findById: () => ({ select: async () => ({ _id: 'member-id', name: 'Member', email: 'member@example.test' }) }),
    },
    '../models/CalendarMember': {
      findOne: async () => membership,
      findOneAndUpdate: async (_filter, update) => ({ ...membership, role: update.$set.role }),
      deleteOne: async (filter) => { deleted = filter; return { deletedCount: 1 }; },
    },
    '../models/CalendarInvitation': { exists: async () => false, updateMany: async () => {} },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { ownerUserId: 'owner-id' }, role: 'admin' }),
    },
  });
  const updated = await service.updateCalendarMember('admin-id', 'calendar-id', 'membership-id', { role: 'editor' });
  await service.removeCalendarMember('admin-id', 'calendar-id', 'membership-id');
  assert.equal(updated.role, 'editor');
  assert.deepEqual(deleted, { _id: 'membership-id', calendarId: 'calendar-id', role: { $ne: 'admin' } });
});

test('admins cannot create, promote, change, or remove admin-role members', async () => {
  let membership = { _id: 'membership-id', userId: 'member-id', role: 'viewer', calendarId: 'calendar-id' };
  let writes = 0;
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {
      findOne: () => ({ select: async () => ({ _id: 'new-member-id', name: 'New member', email: 'new@example.test' }) }),
      findById: () => ({ select: async () => ({ name: 'Member', email: 'member@example.test' }) }),
    },
    '../models/CalendarMember': {
      findOne: async () => membership,
      create: async () => { writes += 1; },
      findOneAndUpdate: async () => { writes += 1; },
      deleteOne: async () => { writes += 1; return { deletedCount: 1 }; },
    },
    '../models/CalendarInvitation': { updateMany: async () => {} },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { ownerUserId: 'owner-id' }, role: 'admin' }),
    },
  });
  const forbidden = (error) => error.statusCode === 403 && error.code === 'CALENDAR_ADMIN_ROLE_FORBIDDEN';
  await assert.rejects(service.createCalendarMember('admin-id', 'calendar-id', {
    email: 'new@example.test', role: 'admin',
  }), forbidden);
  await assert.rejects(service.updateCalendarMember('admin-id', 'calendar-id', 'membership-id', { role: 'admin' }), forbidden);
  membership = { ...membership, role: 'admin' };
  await assert.rejects(service.updateCalendarMember('admin-id', 'calendar-id', 'membership-id', { role: 'editor' }), forbidden);
  await assert.rejects(service.removeCalendarMember('admin-id', 'calendar-id', 'membership-id'), forbidden);
  assert.equal(writes, 0);
});

test('the owner can assign and manage admin-role members', async () => {
  let created;
  let updated;
  let deleted = 0;
  const adminMember = { _id: 'membership-id', userId: 'member-id', role: 'admin', calendarId: 'calendar-id' };
  let memberReads = 0;
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {
      findOne: () => ({ select: async () => ({ _id: 'new-member-id', name: 'New member', email: 'new@example.test' }) }),
      findById: () => ({ select: async () => ({ name: 'Member', email: 'member@example.test' }) }),
    },
    '../models/CalendarMember': {
      findOne: async () => (memberReads++ === 0 ? null : adminMember),
      create: async (value) => { created = value; return { _id: 'new-membership-id', ...value }; },
      findOneAndUpdate: async (_filter, value) => {
        updated = value.$set.role;
        return { ...adminMember, role: updated };
      },
      deleteOne: async () => { deleted += 1; return { deletedCount: 1 }; },
    },
    '../models/CalendarInvitation': { updateMany: async () => {} },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { ownerUserId: 'owner-id' }, role: 'owner' }),
    },
  });
  await service.createCalendarMember('owner-id', 'calendar-id', { email: 'new@example.test', role: 'admin' });
  await service.updateCalendarMember('owner-id', 'calendar-id', 'membership-id', { role: 'editor' });
  await service.removeCalendarMember('owner-id', 'calendar-id', 'membership-id');
  assert.equal(created.role, 'admin');
  assert.equal(updated, 'editor');
  assert.equal(deleted, 1);
});

test('admins cannot add a member when it would cancel an admin-role invitation', async () => {
  let created = false;
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {
      findOne: () => ({ select: async () => ({ _id: 'member-id', name: 'Member', email: 'member@example.test' }) }),
    },
    '../models/CalendarMember': {
      findOne: async () => null,
      create: async () => { created = true; },
    },
    '../models/CalendarInvitation': {
      exists: async () => true,
      updateMany: async () => {},
    },
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { ownerUserId: 'owner-id' }, role: 'admin' }),
    },
  });
  await assert.rejects(service.createCalendarMember('admin-id', 'calendar-id', {
    email: 'member@example.test', role: 'editor',
  }), (error) => error.statusCode === 403 && error.code === 'CALENDAR_ADMIN_ROLE_FORBIDDEN');
  assert.equal(created, false);
});
