import { FlowSurface } from '../components/layout/FlowSurface';
import { useEffect, useMemo, useRef, useState } from 'react';
import { applicationContainer } from '../app/applicationContainer';
import { useLocale } from '../i18n/LocaleProvider';
import { getLocalizedApiError } from '../i18n/apiErrors';
import { CalendarWorkspace } from '../features/calendars/CalendarWorkspace';

function tokenFromHash() {
  return new URLSearchParams(window.location.hash.slice(1)).get('token');
}

export function CalendarSharePage() {
  const { locale, t } = useLocale();
  const token = useRef(tokenFromHash()).current;
  const [calendar, setCalendar] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError(t('calendarShare.invalid'));
      setLoading(false);
      return;
    }

    let active = true;
    applicationContainer.calendarService.getShared(token)
      .then((result) => { if (active) setCalendar(result.calendar); })
      .catch((requestError) => {
        if (active) setError(getLocalizedApiError(requestError, t, 'calendarShare.invalid'));
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [t, token]);

  const calendarService = useMemo(() => ({
    listEvents: (_calendarId, filters) => applicationContainer.calendarService.listSharedEvents(token, filters),
  }), [token]);

  const title = t('ui.inline.pages.calendarSharePage.shared-calendar-92c4c4');
  if (loading) return <FlowSurface title={title}><p role="status">{t('common.loading')}</p></FlowSurface>;
  if (error || !calendar) return <FlowSurface title={title} icon="x" tone="error"><p role="alert">{error || t('calendarShare.invalid')}</p></FlowSurface>;

  return <CalendarWorkspace
    key={`share:${calendar.id}`}
    calendarId={calendar.id}
    calendarService={calendarService}
    initialCalendar={calendar}
    initialCalendars={[calendar]}
    publicView
  />;
}
