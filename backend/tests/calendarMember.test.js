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

for (const role of ['viewer', 'editor', 'admin']) {
  test(`a ${role} can leave a calendar without deleting events or other memberships`, async () => {
    const memberships = [{ calendarId: 'calendar-id', userId: 'self', role }, { calendarId: 'calendar-id', userId: 'other', role: 'editor' }, { calendarId: 'other-calendar', userId: 'self', role }];
    const service = loadWithMocks('../src/services/calendarMemberService.js', {
      '../models/User': {}, '../models/CalendarInvitation': {},
      '../models/CalendarMember': { deleteOne: async (filter) => {
        assert.deepEqual(filter, { calendarId: 'calendar-id', userId: 'self' });
        const index = memberships.findIndex(m => m.calendarId === filter.calendarId && m.userId === filter.userId);
        if (index < 0) return { deletedCount: 0 };
        memberships.splice(index, 1); return { deletedCount: 1 };
      } },
      './calendarService': {
        getUserCalendarAccess: async (user, id, requiredRole) => {
          assert.equal(user, 'self'); assert.equal(id, 'calendar-id');
          assert.ok(requiredRole === undefined || requiredRole === 'viewer');
          if (!memberships.some(m => m.userId === user && m.calendarId === id)) {
            throw new (require('../src/utils/AppError'))('Calendar not found', 404, 'CALENDAR_NOT_FOUND');
          }
          return { calendar: { ownerUserId: 'owner-id', isArchived: true }, role };
        },
        deleteCalendarForUser: async () => assert.fail('Only an owner may delete a calendar'),
      },
    });
    await service.leaveCalendar('self', 'calendar-id');
    assert.deepEqual(memberships.map(m => [m.calendarId, m.userId]), [['calendar-id', 'other'], ['other-calendar', 'self']]);
    await assert.rejects(service.leaveCalendar('self', 'calendar-id'), { code: 'CALENDAR_NOT_FOUND' });
  });
}

test('country holiday access is not a membership and cannot be left', async () => {
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {}, '../models/CalendarInvitation': {}, '../models/CalendarMember': {},
    './calendarService': { getUserCalendarAccess: async () => ({ calendar: { isHolidayCalendar: true }, role: 'viewer' }) },
  });
  await assert.rejects(service.leaveCalendar('self', 'holiday-id'), { code: 'HOLIDAY_CALENDAR_READ_ONLY' });
});

test('owner departure delegates to the existing protected calendar deletion service', async () => {
  const service = loadWithMocks('../src/services/calendarMemberService.js', {
    '../models/User': {}, '../models/CalendarInvitation': {}, '../models/CalendarMember': {},
    './calendarService': {
      getUserCalendarAccess: async () => ({ calendar: { isMain: true }, role: 'owner' }),
      deleteCalendarForUser: async (user, id) => {
        assert.equal(user, 'owner-id'); assert.equal(id, 'main-id');
        throw new (require('../src/utils/AppError'))('Main calendar protected', 403, 'CALENDAR_MAIN_FORBIDDEN');
      },
    },
  });
  await assert.rejects(service.leaveCalendar('owner-id', 'main-id'), { code: 'CALENDAR_MAIN_FORBIDDEN' });
});

test('self-leave route is registered before the generic member-id route and requires session authentication', () => {
  const routes = [];
  const router = Object.fromEntries(['get', 'post', 'patch', 'delete'].map(method => [method, (...args) => routes.push([method, ...args])]));
  const auth = () => {}; const origin = () => {}; const leave = () => {}; const remove = () => {};
  loadWithMocks('../src/routes/calendarMemberRoutes.js', {
    express: { Router: () => router }, '../controllers/calendarMemberController': { leave, remove },
    '../middlewares/requireAuth': auth, '../middlewares/authOrigin': origin, '../utils/asyncHandler': handler => handler,
  });
  assert.deepEqual(routes.filter(([method]) => method === 'delete'), [
    ['delete', '/:id/members/me', origin, auth, leave], ['delete', '/:id/members/:memberId', origin, auth, remove],
  ]);
});
