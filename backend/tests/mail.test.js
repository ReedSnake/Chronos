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
