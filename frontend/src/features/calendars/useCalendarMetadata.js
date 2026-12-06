import { useEffect, useState } from 'react';
import { getLocalizedApiError } from '../../i18n/apiErrors';

export function useCalendarMetadata({
  accessReady,
  status,
  calendarId,
  calendarService,
  initialCalendar = null,
  clearErrorOnLoad = false,
  setError,
  t,
}) {
  const [calendar, setCalendar] = useState(null);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarRetry, setCalendarRetry] = useState(0);

  useEffect(() => {
    if (!accessReady || !calendarId) {
      setCalendar(null);
      setCalendarLoading(false);
      return;
    }
    let active = true;
    setCalendarLoading(true);
    setCalendar(null);
    if (clearErrorOnLoad) setError('');
    const request = initialCalendar?.id === calendarId
      ? Promise.resolve({ calendar: initialCalendar })
      : calendarService.get(calendarId);
    request
      .then(({ calendar: item }) => {
        if (!active) return;
        setCalendar(item);
        setError('');
      })
      .catch((err) => { if (active) setError(getLocalizedApiError(err, t, 'calendarView.loadError')); })
      .finally(() => { if (active) setCalendarLoading(false); });
    return () => { active = false; };
  }, [accessReady, calendarId, calendarService, initialCalendar, clearErrorOnLoad, status, t, calendarRetry, setError]);

  return {
    calendar,
    calendarLoading,
    retryCalendar: () => setCalendarRetry((value) => value + 1),
  };
}
