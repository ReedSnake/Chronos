const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const Module = require('node:module');
const { readFileSync } = require('node:fs');
const { validateProfile, validateCountry, validateSettings, validateUserId } = require('../src/validators/userValidators');

function loadWithMocks(relativePath, replacements) {
  const filename = path.resolve(__dirname, relativePath);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  replacements = {
    '../models/Notification': { deleteMany: async () => {}, updateMany: async () => {} },
    '../models/EventOccurrenceException': { deleteMany: async () => {} },
    ...replacements,
  };
  const prior = Module._load;
  Module._load = function mocked(request, parent, isMain) {
    if (parent?.filename === filename && Object.hasOwn(replacements, request)) return replacements[request];
    return prior.call(this, request, parent, isMain);
  };
  try { loaded._compile(readFileSync(filename, 'utf8'), filename); }
  finally { Module._load = prior; }
  return loaded.exports;
}

function emptyCalendarCleanupMocks() {
  return {
    '../models/Calendar': {
      find: () => ({ select: () => ({ lean: async () => [] }) }),
      deleteMany: async () => {},
    },
    '../models/CalendarMember': { deleteMany: async () => {}, updateMany: async () => {} },
    '../models/CalendarShareLink': { deleteMany: async () => {} },
    '../models/CalendarInvitation': { deleteMany: async () => {} },
    '../models/Event': { find: () => ({ select: () => ({ lean: async () => [] }) }), deleteMany: async () => {}, updateMany: async () => {} },
    '../models/Integration': {
      find: () => ({ select: () => ({ lean: async () => [] }) }),
      deleteMany: async () => {},
    },
    '../models/ApiKey': { deleteMany: async () => {} },
    '../models/IntegrationAccessGrant': { deleteMany: async () => {} },
    '../models/PairingRequest': { deleteMany: async () => {} },
  };
}

test('profile validation only accepts profile fields and safe values', () => {
  assert.deepEqual(validateProfile({ name: '  Maya  ', bio: '  hi  ' }), { name: 'Maya', bio: 'hi' });
  assert.deepEqual(validateProfile({ bio: '' }), { bio: '' });
  for (const body of [{}, { name: ' ' }, { bio: 'x'.repeat(501) }, { email: 'attacker@test.com' }, { settings: {} }, { $set: { email: 'a' } }]) {
    assert.throws(() => validateProfile(body), (e) => e.statusCode === 400);
  }
});

test('country, settings and user ID validation rejects invalid values and fields', () => {
  assert.deepEqual(validateCountry({ country: ' ua ' }), { country: 'UA' });
  assert.deepEqual(validateCountry({ country: null }), { country: null });
  assert.throws(() => validateCountry({ country: 'Ukraine' }));
  assert.throws(() => validateCountry({ country: 'UA', role: 'admin' }));
  assert.deepEqual(validateSettings({ timeZone: 'Europe/Kyiv', weekStartsOn: 'monday' }), {
    'settings.timeZone': 'Europe/Kyiv', 'settings.weekStartsOn': 'monday',
  });
  assert.deepEqual(validateSettings({ timeZone: null }), { 'settings.timeZone': null });
  assert.throws(() => validateSettings({ language: 'uk' }));
  assert.throws(() => validateSettings({ timeZone: 'not-a-time-zone' }));
  assert.throws(() => validateSettings({ emailNotifications: true }));
  assert.throws(() => validateSettings({ timeFormat: '13h' }));
  assert.equal(validateUserId('0123456789abcdef01234567'), '0123456789abcdef01234567');
  assert.throws(() => validateUserId('$ne'));
});

test('own profile includes email/settings but limited profile never includes them', () => {
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {}, '../models/Avatar': {}, '../models/AuthSession': {}, './sessionService': {},
  });
  const user = { _id: '0123456789abcdef01234567', name: 'Maya', bio: 'Hello', email: 'maya@example.test',
    country: 'UA', emailVerifiedAt: new Date(), avatarUpdatedAt: new Date('2026-01-01'),
    settings: {}, createdAt: new Date('2025-01-01') };
  const own = service.ownProfile(user);
  assert.equal(own.email, 'maya@example.test');
  assert.equal(own.settings.timeZone, null);
  assert.equal(Object.hasOwn(own.settings, 'language'), false);
  assert.equal(own.settings.weekStartsOn, 'monday');
  assert.match(own.avatarUrl, /users\/0123456789abcdef01234567\/avatar\?v=/);
  const limited = service.limitedProfile(user);
  assert.deepEqual(Object.keys(limited), ['id', 'name', 'bio', 'country', 'avatarUrl', 'createdAt']);
  assert.equal(limited.name, own.name);
});

test('public profile includes contact details only when users share a calendar', async () => {
  const profileId = '0123456789abcdef01234567';
  const viewerId = '1123456789abcdef01234567';
  const user = {
    _id: profileId, name: 'Maya', bio: 'Hello', email: 'maya@example.test',
    settings: { timeZone: 'Europe/Kyiv' },
  };
  let shared = false;
  const findRows = (rows) => ({ select: () => ({ lean: async () => rows }) });
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': { findById: async () => user },
    '../models/Calendar': {
      find: (filter) => findRows(filter.ownerUserId === viewerId
        ? [{ _id: shared ? 'calendar-1' : 'calendar-v' }] : []),
    },
    '../models/CalendarMember': {
      find: (filter) => findRows(filter.userId === profileId
        ? [{ calendarId: shared ? 'calendar-1' : 'calendar-p' }] : []),
    },
    '../models/Avatar': {}, '../models/AuthSession': {}, './sessionService': {},
  });

  const privateProfile = await service.getPublicProfile(profileId, viewerId);
  assert.equal(Object.hasOwn(privateProfile, 'email'), false);
  assert.equal(Object.hasOwn(privateProfile, 'timeZone'), false);

  shared = true;
  const sharedProfile = await service.getPublicProfile(profileId, viewerId);
  assert.equal(sharedProfile.email, user.email);
  assert.equal(sharedProfile.timeZone, 'Europe/Kyiv');
});

test('updates whitelist $set fields, verifies countries externally, and clears a country without a provider call', async () => {
  const calls = [];
  const user = { _id: '0123456789abcdef01234567', name: 'Maya', email: 'm@example.test' };
  const verifiedCountries = [];
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findByIdAndUpdate: async (...args) => { calls.push(args); return user; },
      findById: async () => null,
    },
    '../models/Avatar': {}, '../models/AuthSession': {}, './sessionService': {},
    './countryService': { ensureCountryIsAvailable: async (country) => { verifiedCountries.push(country); } },
  });
  await service.updateProfile(user._id, validateProfile({ name: ' Hello ' }));
  assert.deepEqual(calls[0][1], { $set: { name: 'Hello' } });
  assert.equal(calls[0][2].runValidators, true);
  await service.updateCountry(user._id, validateCountry({ country: 'ua' }));
  assert.deepEqual(verifiedCountries, ['UA']);
  assert.deepEqual(calls[1][1], { $set: { country: 'UA' } });
  await service.updateCountry(user._id, validateCountry({ country: null }));
  assert.deepEqual(calls[2][1], { $unset: { country: '' } });
  assert.deepEqual(verifiedCountries, ['UA']);
  await service.updateSettings(user._id, validateSettings({ timeZone: null }));
  assert.deepEqual(calls[3][1], { $set: { 'settings.timeZone': null } });
  await assert.rejects(() => service.getPublicProfile('0123456789abcdef01234567'), (e) => e.statusCode === 404);
});

test('country provider accepts listed codes, rejects unlisted codes, and maps failures to 503', async (t) => {
  const countryService = require('../src/services/countryService');
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });

  global.fetch = async (url, options) => {
    assert.equal(url, 'https://date.nager.at/api/v3/AvailableCountries');
    assert.equal(options.headers.Accept, 'application/json');
    return { ok: true, json: async () => [{ countryCode: 'UA', name: 'Ukraine' }] };
  };
  await countryService.ensureCountryIsAvailable('UA');
  await assert.rejects(() => countryService.ensureCountryIsAvailable('DE'),
    (error) => error.statusCode === 400 && error.code === 'UNSUPPORTED_COUNTRY');

  global.fetch = async () => { throw new Error('Network unavailable'); };
  await assert.rejects(() => countryService.ensureCountryIsAvailable('UA'),
    (error) => error.statusCode === 503 && error.code === 'COUNTRIES_SERVICE_UNAVAILABLE');
});

test('image service rejects unsupported, oversized and spoofed images', async () => {
  let saved;
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': { findByIdAndUpdate: async () => ({ _id: '0123456789abcdef01234567', name: 'Maya', email: 'm@example.test' }) },
    '../models/Avatar': { findOneAndUpdate: async (...args) => { saved = args; } },
    '../models/AuthSession': {}, './sessionService': {},
  });
  const uid = '0123456789abcdef01234567';
  await assert.rejects(() => service.setAvatar(uid, Buffer.from('evil'), 'image/png'), (e) => e.statusCode === 400);
  await assert.rejects(() => service.setAvatar(uid, Buffer.from('png'), 'text/plain'), (e) => e.statusCode === 415);
  await assert.rejects(() => service.setAvatar(uid, Buffer.alloc(2 * 1024 * 1024 + 1), 'image/jpeg'), (e) => e.statusCode === 400);
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  await service.setAvatar(uid, png, 'image/png');
  assert.equal(saved[0].userId, uid);
  assert.equal(saved[1].$set.contentType, 'image/png');
});

test('account deletion revokes sessions and removes avatar before deleting the user', async () => {
  const userId = '0123456789abcdef01234567';
  const calls = [];
  const req = { headers: {} };
  const res = {};
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findById: (id) => { assert.equal(id, userId); calls.push('lookup'); return { select: () => ({ lean: async () => ({ _id: id, email: 'maya@example.test' }) }) }; },
      deleteOne: async (filter) => { assert.deepEqual(filter, { _id: userId }); calls.push('user'); return { deletedCount: 1 }; },
    },
    '../models/Avatar': {
      deleteOne: async (filter) => { assert.deepEqual(filter, { userId }); calls.push('avatar'); },
    },
    '../models/AuthSession': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { userId }); calls.push('sessions'); },
    },
    '../models/Calendar': {
      find: (filter) => {
        assert.deepEqual(filter, { ownerUserId: userId });
        calls.push('calendars');
        return { select: () => ({ lean: async () => [] }) };
      },
      deleteMany: async () => { calls.push('calendar-delete'); },
    },
    '../models/CalendarMember': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { userId }); calls.push('members'); },
      updateMany: async (filter, update) => { assert.deepEqual(filter, { addedByUserId: userId }); assert.deepEqual(update, { $set: { addedByUserId: null } }); calls.push('member-references'); },
    },
    '../models/CalendarShareLink': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { createdByUserId: userId }); calls.push('share-links'); },
    },
    '../models/CalendarInvitation': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { $or: [{ invitedByUserId: userId }, { targetUserId: userId }, { email: 'maya@example.test' }] }); calls.push('invitations'); },
    },
    '../models/Event': {
      updateMany: async (filter, update) => { assert.deepEqual(filter, { 'attendees.email': 'maya@example.test' }); assert.deepEqual(update, { $pull: { attendees: { email: 'maya@example.test' } } }); calls.push('attendees'); },
    },
    '../models/ApiKey': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { ownerUserId: userId }); calls.push('keys'); },
    },
    '../models/Integration': {
      find: (filter) => {
        assert.deepEqual(filter, { ownerUserId: userId });
        calls.push('integration-list');
        return { select: () => ({ lean: async () => [] }) };
      },
      deleteMany: async (filter) => { assert.deepEqual(filter, { ownerUserId: userId }); calls.push('integrations'); },
    },
    '../models/IntegrationAccessGrant': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { userId }); calls.push('grants'); },
    },
    '../models/PairingRequest': {
      deleteMany: async (filter) => { assert.deepEqual(filter, { $or: [{ targetUserId: userId }, { targetEmail: 'maya@example.test' }] }); calls.push('pairings'); },
    },
    './sessionService': {
      revokeSession: async (request, response) => {
        assert.equal(request, req);
        assert.equal(response, res);
        calls.push('cookie');
      },
    },
  });
  await service.deleteAccount(userId, req, res);
  assert.deepEqual(calls, ['lookup', 'cookie', 'sessions', 'avatar', 'calendars', 'members', 'member-references', 'share-links', 'invitations', 'attendees', 'integration-list', 'keys', 'pairings', 'grants', 'integrations', 'user']);
});

test('account deletion returns 404 without clearing data when the user no longer exists', async () => {
  const calls = [];
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findById: () => ({ select: () => ({ lean: async () => null }) }),
      deleteOne: async () => { calls.push('user'); },
    },
    '../models/Avatar': { deleteOne: async () => { calls.push('avatar'); } },
    '../models/AuthSession': { deleteMany: async () => { calls.push('sessions'); } },
    './sessionService': { revokeSession: async () => { calls.push('cookie'); } },
    ...emptyCalendarCleanupMocks(),
  });
  await assert.rejects(() => service.deleteAccount('0123456789abcdef01234567', {}, {}),
    (error) => error.statusCode === 404 && error.code === 'USER_NOT_FOUND');
  assert.deepEqual(calls, []);
});

test('account deletion keeps the user when session revocation fails', async () => {
  const calls = [];
  const failure = new Error('Session store unavailable');
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findById: () => ({ select: () => ({ lean: async () => ({ _id: '0123456789abcdef01234567', email: 'maya@example.test' }) }) }),
      deleteOne: async () => { calls.push('user'); },
    },
    '../models/Avatar': { deleteOne: async () => { calls.push('avatar'); } },
    '../models/AuthSession': { deleteMany: async () => { calls.push('sessions'); } },
    './sessionService': { revokeSession: async () => { calls.push('cookie'); throw failure; } },
    ...emptyCalendarCleanupMocks(),
  });
  await assert.rejects(() => service.deleteAccount('0123456789abcdef01234567', {}, {}), failure);
  assert.deepEqual(calls, ['cookie']);
});

test('account deletion keeps the user when related-data cleanup fails', async () => {
  const userId = '0123456789abcdef01234567';
  for (const failingStep of ['sessions', 'avatar']) {
    const calls = [];
    const failure = new Error(`${failingStep} cleanup failed`);
    const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
      '../models/User': {
        findById: () => ({ select: () => ({ lean: async () => ({ _id: userId, email: 'maya@example.test' }) }) }),
        deleteOne: async () => { calls.push('user'); return { deletedCount: 1 }; },
      },
      '../models/Avatar': {
        deleteOne: async () => { calls.push('avatar'); if (failingStep === 'avatar') throw failure; },
      },
      '../models/AuthSession': {
        deleteMany: async () => { calls.push('sessions'); if (failingStep === 'sessions') throw failure; },
      },
      './sessionService': { revokeSession: async () => { calls.push('cookie'); } },
      ...emptyCalendarCleanupMocks(),
    });
    await assert.rejects(() => service.deleteAccount(userId, {}, {}), failure);
    assert.deepEqual(calls, failingStep === 'sessions'
      ? ['cookie', 'sessions']
      : ['cookie', 'sessions', 'avatar']);
  }
});

test('account deletion can be retried after a temporary avatar cleanup failure', async () => {
  const userId = '0123456789abcdef01234567';
  let attempt = 0;
  let deleted = 0;
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findById: () => ({ select: () => ({ lean: async () => ({ _id: userId, email: 'maya@example.test' }) }) }),
      deleteOne: async () => { deleted++; return { deletedCount: 1 }; },
    },
    '../models/Avatar': {
      deleteOne: async () => { if (++attempt === 1) throw new Error('Temporary database error'); },
    },
    '../models/AuthSession': { deleteMany: async () => {} },
    './sessionService': { revokeSession: async () => {} },
    ...emptyCalendarCleanupMocks(),
  });
  await assert.rejects(() => service.deleteAccount(userId, {}, {}), /Temporary database error/);
  assert.equal(deleted, 0);
  await service.deleteAccount(userId, {}, {});
  assert.equal(attempt, 2);
  assert.equal(deleted, 1);
});

test('account deletion reports a race when the final user deletion finds no account', async () => {
  const userId = '0123456789abcdef01234567';
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findById: () => ({ select: () => ({ lean: async () => ({ _id: userId, email: 'maya@example.test' }) }) }),
      deleteOne: async () => ({ deletedCount: 0 }),
    },
    '../models/Avatar': { deleteOne: async () => {} },
    '../models/AuthSession': { deleteMany: async () => {} },
    './sessionService': { revokeSession: async () => {} },
    ...emptyCalendarCleanupMocks(),
  });
  await assert.rejects(() => service.deleteAccount(userId, {}, {}),
    (error) => error.statusCode === 404 && error.code === 'USER_NOT_FOUND');
});

test('account deletion clears owned records and external references to the deleted user', async () => {
  const userId = '0123456789abcdef01234567';
  const email = 'maya@example.test';
  const calendarId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const eventId = 'cccccccccccccccccccccccc';
  const integrationId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  const queries = {};
  const capture = (key) => async (filter, update) => { (queries[key] ||= []).push({ filter, update }); };
  const service = loadWithMocks('../src/services/userService.js', {
    './personalCalendarService': { ensurePersonalCalendars: async () => {} },
    '../models/User': {
      findById: () => ({ select: () => ({ lean: async () => ({ _id: userId, email }) }) }),
      deleteOne: async () => ({ deletedCount: 1 }),
    },
    '../models/Avatar': { deleteOne: async () => {} },
    '../models/AuthSession': { deleteMany: async () => {} },
    './sessionService': { revokeSession: async () => {} },
    '../models/Calendar': {
      find: () => ({ select: () => ({ lean: async () => [{ _id: calendarId }] }) }),
      deleteMany: capture('calendar'),
    },
    '../models/CalendarMember': { deleteMany: capture('members'), updateMany: capture('memberReferences') },
    '../models/CalendarShareLink': { deleteMany: capture('links') },
    '../models/CalendarInvitation': { deleteMany: capture('invitations') },
    '../models/Event': {
      find: (filter) => {
        assert.deepEqual(filter, { calendarId: { $in: [calendarId] } });
        return { select: () => ({ lean: async () => [{ _id: eventId }] }) };
      },
      updateMany: capture('attendeeReferences'),
      deleteMany: capture('events'),
    },
    '../models/Notification': { deleteMany: capture('notifications'), updateMany: capture('clearedTargets') },
    '../models/ApiKey': { deleteMany: capture('keys') },
    '../models/Integration': {
      find: () => ({ select: () => ({ lean: async () => [{ _id: integrationId }] }) }),
      deleteMany: capture('integrations'),
    },
    '../models/IntegrationAccessGrant': { deleteMany: capture('grants') },
    '../models/PairingRequest': { deleteMany: capture('pairings') },
  });

  await service.deleteAccount(userId, {}, {});
  assert.deepEqual(queries.invitations.map(({ filter }) => filter), [
    { $or: [{ invitedByUserId: userId }, { targetUserId: userId }, { email }] },
    { calendarId: { $in: [calendarId] } },
  ]);
  assert.deepEqual(queries.memberReferences[0].update, { $set: { addedByUserId: null } });
  assert.deepEqual(queries.attendeeReferences[0], {
    filter: { 'attendees.email': email }, update: { $pull: { attendees: { email } } },
  });
  assert.deepEqual(queries.events[0].filter, { calendarId: { $in: [calendarId] } });
  assert.deepEqual(queries.notifications.map(({ filter }) => filter), [{ userId }]);
  assert.deepEqual(queries.clearedTargets, [{
    filter: {
      targetType: { $in: ['calendar', 'event', 'reminder', 'recurringEvent'] },
      targetId: { $in: [calendarId, eventId] },
    },
    update: { $set: { targetId: null } },
  }]);
  assert.deepEqual(queries.pairings[0].filter, { $or: [
    { targetUserId: userId }, { targetEmail: email }, { integrationId: { $in: [integrationId] } },
  ] });
  assert.deepEqual(queries.grants[0].filter, { $or: [{ userId }, { integrationId: { $in: [integrationId] } }] });
});
