const nodemailer = require('nodemailer');
const config = require('./config');
const AppError = require('../utils/AppError');
const { buildVerificationEmail } = require('./verificationEmail');
const { buildBrandedEmail } = require('./emailTemplate');

function ensureMailConfigured() {
  if (!config.mail.user || !config.mail.appPassword || !config.mail.frontendUrl) {
    throw new AppError('Email delivery is not configured', 503, 'EMAIL_NOT_CONFIGURED');
  }
}

let transporter;
function getTransporter() {
  ensureMailConfigured();
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: config.mail.user, pass: config.mail.appPassword },
      tls: { minVersion: 'TLSv1.2' },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  return transporter;
}

function localizedScopeList(scopes, locale) {
  const labels = {
    en: { 'calendar:read': 'read calendars', 'calendar:write': 'edit calendars', 'calendar:delete': 'delete calendars' },
    uk: { 'calendar:read': 'читання календарів', 'calendar:write': 'редагування календарів', 'calendar:delete': 'видалення календарів' },
  };
  return scopes.map((scope) => labels[locale]?.[scope] || scope).join(', ');
}

function emailLocale(locale) {
  return locale === 'uk' ? 'uk' : 'en';
}

async function sendVerificationEmail(email, token, locale = 'en') {
  const url = new URL('/verify-email', config.mail.frontendUrl);
  // Fragment tokens never reach Nginx access logs or HTTP Referer headers.
  url.hash = `token=${encodeURIComponent(token)}`;
  const content = buildVerificationEmail(url, emailLocale(locale));
  await getTransporter().sendMail({
    from: config.mail.user,
    to: email,
    ...content,
  });
}

async function sendIntegrationPairingEmail(email, { token, integrationName, scopes }, locale = 'en') {
  const url = new URL('/integrations/approve', config.mail.frontendUrl);
  // The browser reads the fragment and sends it only over HTTPS after authentication.
  url.hash = `token=${encodeURIComponent(token)}`;
  const selectedLocale = emailLocale(locale);
  const scopeList = localizedScopeList(scopes, selectedLocale);
  const copy = selectedLocale === 'uk'
    ? {
      subject: `Підтвердьте доступ ${integrationName} до календарів Chronos`,
      heading: 'Запит на доступ до календарів',
      intro: 'Інтеграція запитує дозвіл на доступ до ваших календарів Chronos. Перевірте права перед підтвердженням.',
      details: [{ label: 'Інтеграція', value: integrationName }, { label: 'Запитувані права', value: scopeList }],
      button: 'Переглянути запит',
      expiry: 'Посилання дійсне протягом 30 хвилин.',
      ignore: 'Якщо ви не очікували на цей запит, проігноруйте цей лист.',
    }
    : {
      subject: `Approve ${integrationName} access to your Chronos calendars`,
      heading: 'Calendar access request',
      intro: 'An integration is requesting access to your Chronos calendars. Review the permissions before approving.',
      details: [{ label: 'Integration', value: integrationName }, { label: 'Requested permissions', value: scopeList }],
      button: 'Review request',
      expiry: 'This link is valid for 30 minutes.',
      ignore: 'If you did not expect this request, ignore this email.',
    };
  const content = buildBrandedEmail(url, selectedLocale, copy);
  await getTransporter().sendMail({
    from: config.mail.user,
    to: email,
    ...content,
  });
}

async function sendCalendarInvitationEmail(email, { token, calendarName, role }, locale = 'en') {
  const url = new URL('/calendar-invite', config.mail.frontendUrl);
  url.hash = `token=${encodeURIComponent(token)}`;
  const selectedLocale = emailLocale(locale);
  const roleLabel = selectedLocale === 'uk'
    ? ({ viewer: 'перегляд', editor: 'редагування', admin: 'адміністрування' }[role] || role)
    : role;
  const copy = selectedLocale === 'uk'
    ? {
      subject: `Запрошення до календаря ${calendarName} у Chronos`,
      heading: 'Вас запросили до календаря',
      intro: 'Приєднуйтеся до спільного календаря в Chronos, щоб планувати разом.',
      details: [{ label: 'Календар', value: calendarName }, { label: 'Права доступу', value: roleLabel }],
      button: 'Переглянути запрошення',
      expiry: 'Відкрийте запрошення до завершення строку дії.',
      ignore: 'Якщо ви не очікували на це запрошення, проігноруйте цей лист.',
    }
    : {
      subject: `Invitation to ${calendarName} in Chronos`,
      heading: 'You’re invited to a calendar',
      intro: 'Join a shared calendar in Chronos and start planning together.',
      details: [{ label: 'Calendar', value: calendarName }, { label: 'Access', value: roleLabel }],
      button: 'View invitation',
      expiry: 'Open this invitation before it expires.',
      ignore: 'If you did not expect this invitation, ignore this email.',
    };
  const content = buildBrandedEmail(url, selectedLocale, copy);
  await getTransporter().sendMail({
    from: config.mail.user,
    to: email,
    ...content,
  });
}

async function sendEventInvitationEmail(email, { token, title, startsAt, type, isRecurring }, locale = 'en') {
  const uk = emailLocale(locale) === 'uk';
  const url = new URL(`/${uk ? 'uk' : 'en'}/event-invite`, config.mail.frontendUrl);
  url.hash = `token=${encodeURIComponent(token)}`;
  const date = new Intl.DateTimeFormat(uk ? 'uk-UA' : 'en-US', {
    dateStyle: 'long', ...(type === 'holiday' ? {} : { timeStyle: 'short' }), timeZone: 'UTC',
  }).format(new Date(startsAt));
  const copy = uk ? {
    subject: 'Запрошення на подію Chronos',
    heading: 'Вас запросили на подію',
    intro: 'Перегляньте деталі події та повідомте, чи зможете долучитися.',
    details: [{ label: 'Подія', value: title }, { label: 'Дата й час (UTC)', value: `${date} (UTC)` }],
    note: isRecurring ? 'Запрошення стосується всієї серії. Вказано дату початку серії.' : '',
    button: 'Переглянути запрошення',
    expiry: 'Прийміть або відхиліть запрошення протягом 7 днів.',
    ignore: 'Якщо ви не очікували цього листа, проігноруйте його.',
  } : {
    subject: 'Chronos event invitation',
    heading: 'You’re invited to an event',
    intro: 'Review the event details and let the organizer know whether you can join.',
    details: [{ label: 'Event', value: title }, { label: 'Date and time (UTC)', value: `${date} (UTC)` }],
    note: isRecurring ? 'This invitation covers the entire series. The date shown is the first occurrence.' : '',
    button: 'View invitation',
    expiry: 'Accept or decline within 7 days.',
    ignore: 'If you did not expect this email, ignore it.',
  };
  if (type === 'holiday') copy.details[1].label = uk ? 'Дата' : 'Date';
  const content = buildBrandedEmail(url, emailLocale(locale), copy);
  await getTransporter().sendMail({ from: config.mail.user, to: email, ...content });
}

module.exports = { sendEventInvitationEmail, ensureMailConfigured, sendVerificationEmail, sendIntegrationPairingEmail, sendCalendarInvitationEmail };
