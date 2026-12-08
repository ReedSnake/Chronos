import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateAuthForm } from '../src/components/auth/authValidation.js';

function missingField(id) {
  return { id, willValidate: true, validity: { valid: false, valueMissing: true },
    focused: false, focus() { this.focused = true; } };
}
function formWith(...elements) {
  return { elements, querySelector: () => null };
}
for (const [locale, expected] of [['uk', 'Оберіть країну.'], ['en', 'Select a country.']]) {
  const messages = JSON.parse(readFileSync(new URL(`../src/i18n/${locale}.json`, import.meta.url), 'utf8'));
  const t = key => messages.authValidation[key.split('.')[1]];
  test(`missing registration country uses localized country message (${locale})`, () => {
    const country = missingField('register-country');
    assert.equal(validateAuthForm(formWith(country), t), expected);
    assert.equal(country.focused, true);
  });
  test(`other missing fields retain required message (${locale})`, () => {
    const email = missingField('register-email');
    const country = missingField('register-country');
    assert.equal(validateAuthForm(formWith(email, country), t), messages.authValidation.required);
    assert.equal(email.focused, true);
    assert.equal(country.focused, false);
  });
}
