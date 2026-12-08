import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { useLocale } from '../../i18n/LocaleProvider';
import { notificationText } from './notificationText';

export function NotificationToast({ notification, onOpen, onDismiss, timeZone, timeFormat }) {
  const { locale, t } = useLocale();
  if (!notification) return null;
  const text = notificationText(notification, locale, timeZone, t, timeFormat);
  return <aside className="notification-toast" aria-label={t('ui.inline.features.ui.notificationToast.new-notification-368765')}>
    <div className="notification-toast-icon"><Icon name={notification.kind === 'system' ? 'clock' : 'bell'} size={21}/></div>
    <div className="notification-toast-content" role="status"><strong>{text.title}</strong><p>{text.body}</p>{text.subtitle&&<p>{text.subtitle}</p>}<button type="button" onClick={onOpen}>{t('ui.inline.features.ui.notificationToast.view-notifications-e0ac9b')}</button></div>
    <button className="notification-toast-close" type="button" onClick={onDismiss} aria-label={t('ui.inline.features.ui.notificationToast.dismiss-78d1fb')}><Icon name="x" size={17}/></button>
  </aside>;
}
