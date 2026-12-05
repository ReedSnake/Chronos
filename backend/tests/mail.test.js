const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const Module = require('node:module');
const { readFileSync } = require('node:fs');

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

test('event invitation emails render UTC regardless of calendar or recipient preferences', async () => {
  let message;
  const mail = loadWithMocks('../src/config/mail.js', {
    nodemailer: {
      createTransport: () => ({ sendMail: async (value) => { message = value; } }),
    },
    './config': {
      mail: {
        user: 'sender@example.test',
        appPassword: 'test-password',
        frontendUrl: 'https://chronos.example.test',
      },
    },
  });
  await mail.sendEventInvitationEmail('recipient@example.test', {
    token: 'invitation-token',
    title: 'Team sync',
    startsAt: '2026-12-01T10:00:00Z',
    type: 'arrangement',
    isRecurring: false,
  });
  assert.match(message.text, /December 1, 2026 at 10:00 AM \(UTC\)/);
});

test('verification emails include the branded HTML, copyable link and plain text in both languages', async () => {
  let message;
  const mail = loadWithMocks('../src/config/mail.js', {
    nodemailer: { createTransport: () => ({ sendMail: async (value) => { message = value; } }) },
    './config': { mail: { user: 'sender@example.test', appPassword: 'test-password', frontendUrl: 'https://chronos.example.test' } },
  });
  const token = 'ab'.repeat(32);
  const link = `https://chronos.example.test/verify-email#token=${token}`;
  for (const [locale, subject, button, expiry] of [
    ['en', 'Confirm your Chronos email', 'Confirm email', '30 minutes'],
    ['uk', 'Підтвердьте email у Chronos', 'Підтвердити пошту', '30 хвилин'],
  ]) {
    await mail.sendVerificationEmail('recipient@example.test', token, locale);
    assert.equal(message.subject, subject);
    assert.ok(message.text.includes(link));
    assert.ok(message.text.includes(expiry));
    assert.ok(message.html.includes(`lang="${locale}"`));
    assert.ok(message.html.includes(button));
    assert.ok(message.html.includes(`href="${link}"`));
    assert.ok(message.html.includes(`>${link}</a>`));
    assert.ok(message.html.includes(expiry));
    assertExternalLogo(message);
    assert.ok(!message.html.includes('?token='));
  }
});

function captureMail() {
  const messages = [];
  const mail = loadWithMocks('../src/config/mail.js', {
    nodemailer: { createTransport: () => ({ sendMail: async (value) => { messages.push(value); } }) },
    './config': { mail: { user: 'sender@example.test', appPassword: 'test-password', frontendUrl: 'https://chronos.example.test' } },
  });
  return { mail, messages };
}

function assertExternalLogo(message) {
  assert.equal(message.attachments, undefined);
  assert.doesNotMatch(message.html, /cid:|data:image/);
  const sources = [...message.html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(sources, ['https://chronos.example.test/chronos-logo.png']);
  const logoUrl = new URL(sources[0]);
  assert.equal(logoUrl.search, '');
  assert.equal(logoUrl.hash, '');
}

function assertBranded(message, locale, route, token, button, expiry) {
  const link = `https://chronos.example.test${route}#token=${encodeURIComponent(token)}`;
  assert.equal(message.to, 'recipient@example.test');
  assert.ok(message.text.includes(link));
  assert.ok(message.text.includes(expiry));
  assert.ok(message.html.includes(`lang="${locale}"`));
  assert.ok(message.html.includes(button));
  assert.ok(message.html.includes(`>${link}</a>`));
  assert.equal(message.html.split(`href="${link}"`).length - 1, 2);
  assert.ok(message.html.includes(expiry));
  assertExternalLogo(message);
  assert.ok(!message.html.includes('?token='));
}

for (const locale of ['en', 'uk']) {
  const uk = locale === 'uk';
  test(`event invitation uses the branded template in ${locale}`, async () => {
    const { mail, messages } = captureMail();
    const token = 'event+token&';
    await mail.sendEventInvitationEmail('recipient@example.test', {
      token, title: '<img src=x onerror=alert(1)> & Team', startsAt: '2026-12-01T10:00:00Z',
      type: 'arrangement', isRecurring: true,
    }, locale);
    const [message] = messages;
    assertBranded(message, locale, `/${locale}/event-invite`, token,
      uk ? 'Переглянути запрошення' : 'View invitation', uk ? '7 днів' : '7 days');
    assert.ok(message.text.includes('<img src=x onerror=alert(1)> & Team'));
    assert.ok(message.html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; Team'));
    assert.ok(!message.html.includes('<img src=x'));
    assert.ok(message.html.includes(uk ? 'всієї серії' : 'entire series'));
    assert.ok(message.html.includes('(UTC)'));
  });
  test(`calendar invitation uses the branded template in ${locale}`, async () => {
    const { mail, messages } = captureMail();
    await mail.sendCalendarInvitationEmail('recipient@example.test', {
      token: 'calendar-token', calendarName: '<Team & family>', role: 'editor',
    }, locale);
    const [message] = messages;
    assertBranded(message, locale, '/calendar-invite', 'calendar-token',
      uk ? 'Переглянути запрошення' : 'View invitation', uk ? 'до завершення строку дії' : 'before it expires');
    assert.ok(message.html.includes('&lt;Team &amp; family&gt;'));
    assert.ok(message.html.includes(uk ? 'редагування' : 'editor'));
    assert.ok(!message.html.includes('7 days'));
  });
  test(`integration request uses the branded template in ${locale}`, async () => {
    const { mail, messages } = captureMail();
    await mail.sendIntegrationPairingEmail('recipient@example.test', {
      token: 'integration-token', integrationName: '<Calendar Bot>', scopes: ['calendar:read', 'calendar:write'],
    }, locale);
    const [message] = messages;
    assertBranded(message, locale, '/integrations/approve', 'integration-token',
      uk ? 'Переглянути запит' : 'Review request', uk ? '30 хвилин' : '30 minutes');
    assert.ok(message.html.includes('&lt;Calendar Bot&gt;'));
    assert.ok(message.html.includes(uk ? 'читання календарів, редагування календарів' : 'read calendars, edit calendars'));
  });
}

test('non-recurring holiday invitation shows a date without a time or recurrence note', async () => {
  const { mail, messages } = captureMail();
  await mail.sendEventInvitationEmail('recipient@example.test', {
    token: 'holiday-token', title: 'Holiday', startsAt: '2026-12-01T00:00:00Z',
    type: 'holiday', isRecurring: false,
  });
  assert.match(messages[0].text, /Date: December 1, 2026 \(UTC\)/);
  assert.doesNotMatch(messages[0].text, /12:00 AM|entire series/);
});


test('HTTP development emails keep the text brand and confirmation link without loading an insecure image', async () => {
  let message;
  const mail = loadWithMocks('../src/config/mail.js', {
    nodemailer: { createTransport: () => ({ sendMail: async (value) => { message = value; } }) },
    './config': { mail: { user: 'sender@example.test', appPassword: 'test-password', frontendUrl: 'http://localhost:5173' } },
  });
  await mail.sendVerificationEmail('recipient@example.test', 'test-token', 'en');
  assert.equal(message.attachments, undefined);
  assert.doesNotMatch(message.html, /<img\b|cid:|data:image/);
  assert.match(message.html, />Chronos<\/span>/);
  assert.ok(message.html.includes('http://localhost:5173/verify-email#token=test-token'));
});
