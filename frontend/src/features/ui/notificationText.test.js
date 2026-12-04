import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notificationText, formatNotificationDate } from './notificationText.js';

const messages = Object.fromEntries(['en', 'uk'].map((locale) => [
  locale,
  JSON.parse(readFileSync(new URL(`../../i18n/${locale}.json`, import.meta.url), 'utf8')),
]));
const translate = (locale) => (key, values = {}) => {
  const message = key.split('.').reduce((value, segment) => value?.[segment], messages[locale]);
  return typeof message === 'string'
    ? message.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? `{${name}}`)
    : key;
};
const text = (notification, locale, timeZone = 'UTC') => notificationText(notification, locale, timeZone, translate(locale));

test('welcome notification is localized', () => {
  assert.equal(text({kind:'welcome'}, 'uk').title, 'Вітаємо в Chronos!');
  assert.equal(text({kind:'welcome'}, 'en').title, 'Welcome to Chronos!');
});
test('reminder includes the event title', () => {
  assert.deepEqual(text({kind:'reminder', title:'Study'}, 'en'), { title:'Reminder due', body:'Study' });
});

test('deadline message includes task, calendar and actual deadline in account time zone', () => {
  const data = { kind:'task_deadline', title:'Study', calendarName:'Team', eventAt:'2026-11-25T09:00:00Z' };
  const en = text(data, 'en', 'Europe/Kyiv');
  assert.equal(en.title, 'Task deadline approaching');
  assert.match(en.body, /Study · Team/);
  assert.match(en.body, /11:00/);
  assert.equal(text(data, 'uk').title, 'Наближається дедлайн');
});
test('shared calendar activity is localized and identifies its calendar', () => {
  for (const kind of ['event_created','event_updated','event_deleted','event_canceled','calendar_updated']) {
    const n = { kind, title:'Meeting', calendarName:'Team' };
    assert.notEqual(text(n, 'en').title, 'Reminder due');
    assert.notEqual(text(n, 'uk').title, 'Час нагадування');
    assert.equal(text(n, 'en').body, 'Meeting · Team');
  }
});


test('notification dates and deadline text follow the profile clock format in either language', () => {
  const eventAt = '2026-12-04T15:30:00Z';
  for (const locale of ['en', 'uk']) {
    const data = { kind: 'task_deadline', title: 'Study', eventAt };
    assert.match(formatNotificationDate(eventAt, locale, 'Europe/Kyiv', '24h'), /17:30/);
    assert.match(notificationText(data, locale, 'Europe/Kyiv', translate(locale), '24h').body, /17:30/);
    assert.match(formatNotificationDate(eventAt, locale, 'Europe/Kyiv', '12h'), /5:30/);
    assert.match(notificationText(data, locale, 'Europe/Kyiv', translate(locale), '12h').body, /5:30/);
  }
  assert.match(formatNotificationDate(eventAt, 'en', 'America/New_York', '24h'), /10:30/);
  assert.match(formatNotificationDate('2026-07-04T15:30:00Z', 'en', 'Europe/Kyiv', '24h'), /18:30/);
});

test('midnight is displayed as 00:00 on the correct local date; invalid timestamps are safe', () => {
  assert.match(formatNotificationDate('2026-12-04T22:00:00Z', 'en', 'Europe/Kyiv', '24h'), /Dec 5, 2026.*00:00/);
  assert.match(formatNotificationDate('2026-12-04T22:00:00Z', 'en', 'Europe/Kyiv', '12h'), /Dec 5, 2026.*12:00.*AM/);
  assert.equal(formatNotificationDate(null, 'en'), '');
  assert.equal(formatNotificationDate('invalid', 'en'), '');
});
