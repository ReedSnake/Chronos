import test from 'node:test';
import assert from 'node:assert/strict';
import { getDeviceTimeZone, getUserTimeZone } from './timeZone.js';

test('uses the selected account time zone, including an explicit UTC choice', () => {
  assert.equal(getUserTimeZone({ settings: { timeZone: 'Europe/Kyiv' } }), 'Europe/Kyiv');
  assert.equal(getUserTimeZone({ settings: { timeZone: 'UTC' } }), 'UTC');
});

test('uses the device time zone when the account has no selected time zone', () => {
  assert.equal(getUserTimeZone({ settings: { timeZone: null } }), getDeviceTimeZone());
  assert.equal(getUserTimeZone({ settings: {} }), getDeviceTimeZone());
  assert.equal(getUserTimeZone(null), getDeviceTimeZone());
});
