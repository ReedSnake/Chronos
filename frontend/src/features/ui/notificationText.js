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
  if (notification.kind === 'system') {
    return {
      title: t(`ui.notificationText.system.${notification.title}`),
      body: t(`ui.notificationText.welcomeBody`),
      subtitle: '',
      date: '',
    };
  }
  const action = notification.targetType || 'unknown';
  const actionKey = `ui.notificationText.actions.${notification.kind}.${action}`;
  const fallbackTitle = t('ui.notificationText.actions.unknown');
  const title = t(actionKey);
  return {
    title: title === actionKey ? fallbackTitle : title,
    body: notification.title || '',
    subtitle: notification.message || '',
    date: notification.kind === 'timeCome'
      ? formatNotificationDate(notification.eventAt, locale, timeZone, timeFormat)
      : '',
  };
}
