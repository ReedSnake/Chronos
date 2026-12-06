import { Link } from 'react-router-dom';
import { TablerIcon } from '../../components/layout/TablerIcon';
import { EventDialog } from '../events/EventDialog';
import { useLocale } from '../../i18n/LocaleProvider';
import './guest-account-prompt.css';

export function GuestAccountPrompt({ returnTo, onClose }) {
  const { t, localizedPath } = useLocale();
  const title = t('calendarShare.guestTitle');
  return <EventDialog className="event-dialog guest-account-dialog" label={title} onClose={onClose}>
    <div className="guest-account-content">
      <button type="button" className="guest-account-close" aria-label={t('calendarShare.guestContinue')} onClick={onClose}><TablerIcon name="x" size={19}/></button>
      <span className="guest-account-symbol" aria-hidden="true"><TablerIcon name="calendar" size={27}/></span>
      <h2>{title}</h2>
      <p>{t('calendarShare.guestDescription')}</p>
      <div className="guest-account-actions">
        <Link className="guest-account-primary" to={localizedPath('/register')} state={{ returnTo }} onClick={onClose}>{t('calendarShare.guestRegister')}</Link>
        <Link className="guest-account-secondary" to={localizedPath('/login')} state={{ returnTo }} onClick={onClose}>{t('common.signIn')}</Link>
        <button type="button" className="guest-account-continue" onClick={onClose}>{t('calendarShare.guestContinue')}</button>
      </div>
    </div>
  </EventDialog>;
}
