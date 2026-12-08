// Keep browser validation rules, but show messages in the application's selected language.
export function validateAuthForm(form, t) {
  for (const field of form.elements) {
    if (!field.willValidate || field.validity.valid) continue;
    const v = field.validity;
    const key = v.valueMissing ? (field.id === 'register-country' ? 'countryRequired' : 'required') : v.typeMismatch && field.type === 'email' ? 'email' : v.tooShort && field.id === 'register-password' ? 'passwordShort' : v.tooLong ? 'tooLong' : 'invalid';
    field.focus();
    return t('authValidation.' + key);
  }
  const password = form.querySelector('#register-password');
  if (password && password.value.length < 10) { password.focus(); return t('authValidation.passwordShort'); }
  return '';
}
