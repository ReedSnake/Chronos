import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notificationText, formatNotificationDate } from './notificationText.js';

const messages = Object.fromEntries(['en', 'uk'].map((locale) => [
  locale,
  JSON.parse(readFileSync(new URL(`../../i18n/${locale}.json`, import.meta.url), 'utf8')),
]));
const translate = (locale) => (key) => key.split('.').reduce((value, segment) => value?.[segment], messages[locale]) ?? key;
const text = (notification, locale, timeZone = 'UTC', timeFormat = '24h') => (
  notificationText(notification, locale, timeZone, translate(locale), timeFormat)
);

test('system welcome notification uses its title as the translation key', () => {
  for (const locale of ['en', 'uk']) {
    const welcome = text({ kind: 'system', title: 'welcome', message: '', targetType: null }, locale);
    assert.equal(welcome.title, messages[locale].ui.notificationText.system.welcome);
    assert.equal(welcome.body, messages[locale].ui.notificationText.welcomeBody);
  }
});

test('notification action title is localized from kind and target type', () => {
  const notice = { kind: 'created', targetType: 'event', title: 'Planning', message: 'Team' };
  for (const locale of ['en', 'uk']) {
    const localized = text(notice, locale);
    assert.equal(localized.title, messages[locale].ui.notificationText.actions.created.event);
    assert.equal(localized.body, 'Planning');
    assert.equal(localized.subtitle, 'Team');
  }
});

test('timeCome event shows its deadline in the account time zone', () => {
  const data = { kind: 'timeCome', targetType: 'event', title: 'Study', message: 'Team', eventAt: '2026-11-25T09:00:00Z' };
  const en = text(data, 'en', 'Europe/Kyiv');
  assert.equal(en.title, 'Task deadline approaching');
  assert.equal(en.body, 'Study');
  assert.equal(en.subtitle, 'Team');
  assert.match(en.date, /11:00/);
  assert.equal(text(data, 'uk').title, messages.uk.ui.notificationText.actions.timeCome.event);
});

test('every supported action kind and target type has a localized title', () => {
  for (const locale of ['en', 'uk']) {
    for (const kind of ['created', 'updated', 'deleted', 'canceled', 'timeCome']) {
      for (const targetType of ['event', 'calendar', 'reminder', 'recurringEvent']) {
        const result = text({ kind, targetType, title: 'Meeting', message: '' }, locale);
        assert.equal(result.title, messages[locale].ui.notificationText.actions[kind][targetType]);
      }
    }
    assert.ok(messages[locale].chronosUx.notificationTargetUnavailable);
  }
});

test('notification dates follow account timezone and clock format, with invalid timestamps safe', () => {
  const eventAt = '2026-12-04T15:30:00Z';
  for (const locale of ['en', 'uk']) {
    assert.match(formatNotificationDate(eventAt, locale, 'Europe/Kyiv', '24h'), /17:30/);
    assert.match(text({ kind: 'timeCome', targetType: 'event', title: '', eventAt }, locale, 'Europe/Kyiv', '24h').date, /17:30/);
    assert.match(formatNotificationDate(eventAt, locale, 'Europe/Kyiv', '12h'), /5:30/);
    assert.match(text({ kind: 'timeCome', targetType: 'event', title: '', eventAt }, locale, 'Europe/Kyiv', '12h').date, /5:30/);
  }
  assert.match(formatNotificationDate(eventAt, 'en', 'America/New_York', '24h'), /10:30/);
  assert.match(formatNotificationDate('2026-07-04T15:30:00Z', 'en', 'Europe/Kyiv', '24h'), /18:30/);
  assert.equal(formatNotificationDate(null, 'en'), '');
  assert.equal(formatNotificationDate('invalid', 'en'), '');
});
