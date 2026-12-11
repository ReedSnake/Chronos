import { confirmAction } from '../features/ui/confirmAction';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { applicationContainer } from '../app/applicationContainer';
import { useAuth } from '../features/auth/AuthContext';
import { useLocale } from '../i18n/LocaleProvider';
import { getLocalizedApiError } from '../i18n/apiErrors';
import { EventEditor } from '../features/events/EventEditor';
import { eventDayKey } from '../features/events/eventForm';
import { isCalendarDay } from '../features/events/calendarInteractions';
import { TablerIcon as Icon } from '../components/layout/TablerIcon';
import { canWriteCalendar } from '../features/calendars/calendarPermissions';
import { persistEvent } from '../features/events/eventOperations';
import { useCalendarMetadata } from '../features/calendars/useCalendarMetadata';
import { getUserTimeZone } from '../utils/timeZone';

export function CreateEventPage() {
  const { calendarId } = useParams();
  const { status,user } = useAuth();
  const zone=getUserTimeZone(user);
  const { localizedPath, locale, t } = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const back = localizedPath('/calendars/view/' + calendarId);
  const { calendar, calendarLoading: loading } = useCalendarMetadata({
    accessReady: status === 'authenticated',
    status,
    calendarId,
    calendarService: applicationContainer.calendarService,
    clearErrorOnLoad: true,
    setError,
    t,
  });
  const canEdit = canWriteCalendar(calendar);
  const requested = new URLSearchParams(search).get('date');
  const initialDay = isCalendarDay(requested) ? requested : eventDayKey({startsAt:new Date()},zone);
  function close() { if (!lock.current) navigate(back + '?date=' + encodeURIComponent(initialDay)); }
  async function save(values) {
    if (!canEdit || lock.current) return;
    lock.current=true;setSaving(true);
    try {
      await persistEvent(applicationContainer.calendarService,{calendarId,values});
      const savedDay=eventDayKey(values,zone) || initialDay;
      navigate(back + '?date=' + encodeURIComponent(savedDay),{replace:true});
    } catch(err) {
      throw new Error(getLocalizedApiError(err,t,'calendarView.event.saveError'));
    } finally { lock.current=false;setSaving(false); }
  }
  return <section className="create-event-page">
    <Link className="create-event-back" to={back+'?date='+encodeURIComponent(initialDay)} onClick={async e=>{if(saving){e.preventDefault();return;}if(document.querySelector('[data-unsaved="true"]')){e.preventDefault();if(await confirmAction(t('ui.inline.pages.createEventPage.leave-without-saving-39ac82')))close();}}}><Icon name="chevron-left" size={18}/>{t('ui.inline.pages.createEventPage.back-to-calendar-2772d9')}</Link>
    {status==='loading'||status==='authenticated'&&loading ? <p role="status">{t('common.loading')}</p> : status!=='authenticated' ? <p><Link to={localizedPath('/login')} state={{returnTo:localizedPath('/calendars/view/'+calendarId+'/new')+search}}>{t('common.signIn')}</Link></p> : error ? <p role="alert">{error}</p> : !canEdit ? <p role="alert">{t('ui.inline.pages.createEventPage.you-do-not-have-permission-to-crea-791fe3')}</p> : <div className="calendar-editor-shell create-event-surface"><EventEditor key={calendar.id+initialDay} calendar={calendar} initialType={new URLSearchParams(search).get('type')==='task'?'task':'arrangement'} initialDay={initialDay} saving={saving} onSave={save} onCancel={close}/></div>}
  </section>;
}
