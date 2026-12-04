export function formatNotificationDate(value, locale, timeZone = 'UTC', timeFormat = '24h') {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium', timeStyle: 'short', timeZone,
    hourCycle: timeFormat === '12h' ? 'h12' : 'h23',
  }).format(date);
}

export function notificationText(notification, locale, timeZone = 'UTC', t, timeFormat = '24h') {
  if (notification.kind === 'welcome') return {
    title: t('ui.notificationText.welcomeTitle'),
    body: t('ui.notificationText.welcomeBody'),
  };
  const eventBody = [notification.title, notification.calendarName].filter(Boolean).join(' · ');
  if (notification.kind === 'task_deadline') {
    const date = formatNotificationDate(notification.eventAt, locale, timeZone, timeFormat);
    return {
      title: t('ui.notificationText.taskDeadlineTitle'),
      body: [eventBody, date && `${t('ui.notificationText.duePrefix')} ${date}`].filter(Boolean).join(' · '),
    };
  }
  const changes = {
    event_created: 'eventCreated',
    event_updated: 'eventUpdated',
    event_canceled: 'eventCanceled',
    event_deleted: 'eventDeleted',
    calendar_updated: 'calendarUpdated',
  };
  if (changes[notification.kind]) return { title: t(`ui.notificationText.${changes[notification.kind]}`), body: eventBody };
  return { title: t('ui.notificationText.reminderTitle'), body: notification.title };
}
