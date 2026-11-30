import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notificationText } from './notificationText.js';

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
