import { useEffect, useRef } from 'react';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { useLocale } from '../../i18n/LocaleProvider';

export function CalendarActionConfirmation({ id, action, name, busy, error, onCancel, onConfirm }) {
  const { t } = useLocale();
  const cancelRef = useRef(null);
  const leaving = action === 'leave';
  useEffect(() => { cancelRef.current?.focus(); }, []);

  return <section id={id} className={`cm-delete-confirm${leaving ? " cm-leave-confirm" : ""}`} role="group" aria-labelledby={id + '-title'} aria-describedby={id + '-description'} aria-busy={busy} onKeyDown={event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onCancel();
    }
  }}>
    <span className="cm-delete-icon" aria-hidden="true"><Icon name={leaving ? 'logout' : 'trash'} size={16}/></span>
    <div><h3 id={id + '-title'}>{t(leaving ? 'calendars.confirmLeave' : 'calendars.confirmDelete', { name })}</h3><p id={id + '-description'}>{t(leaving ? 'calendars.leaveWarning' : 'calendars.deleteWarning')}</p></div>
    {error && <p className="cm-error" role="alert">{error}</p>}
    <div className="cm-delete-actions">
      <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel}>{t('calendarView.event.cancel')}</button>
      <button type="button" className="cm-delete-confirm-button" disabled={busy} onClick={onConfirm}>{busy ? t('common.loading') : t(leaving ? 'calendars.leaveConfirmAction' : 'calendarView.event.delete')}</button>
    </div>
  </section>;
}
