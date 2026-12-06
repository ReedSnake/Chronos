import { useEffect, useState } from 'react';
import { getLocalizedApiError } from '../../i18n/apiErrors';
import { fromCalendarInput } from '../events/eventForm';
import { loadCalendarEvents } from '../../services/calendarEventLoader';

function calendarEventFilters(filters, timeZone) {
  const from = filters.from ? fromCalendarInput(`${filters.from}T00:00`, timeZone) : undefined;
  let to;
  if (filters.to) {
    const following = new Date(`${filters.to}T00:00:00.000Z`);
    following.setUTCDate(following.getUTCDate() + 1);
    const next = fromCalendarInput(`${following.toISOString().slice(0, 10)}T00:00`, timeZone);
    to = new Date(new Date(next).getTime() - 1).toISOString();
  }
  return { ...filters, from, to };
}

export function useCalendarEvents({
  accessReady,
  status,
  calendarId,
  calendarService,
  calendar,
  calendars,
  filters,
  zone,
  additionalCalendars,
  refresh,
  t,
}) {
  const [timelineCalendars, setTimelineCalendars] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState('');
  const [events, setEvents] = useState([]);
  const [partial, setPartial] = useState(false);

  useEffect(() => {
    if (!accessReady || !calendarId || calendar?.id !== calendarId) return;
    let active = true;
    setEventsLoading(true);
    setEvents([]);
    setEventsError('');
    setPartial(false);
    const sources = [
      calendar,
      ...calendars.filter((item) => item.id !== calendarId && !item.isArchived && additionalCalendars.includes(item.id)),
    ];
    setTimelineCalendars(sources);
    const request = loadCalendarEvents(
      calendarService,
      sources,
      (source) => calendarEventFilters(filters, source.isHolidayCalendar ? 'UTC' : zone),
      Math.max(sources.length, 1),
    ).then(({ groups, errors, failed }) => {
      if (!active) return [];
      if (failed === sources.length) throw errors[0];
      setPartial(failed > 0);
      return groups.flatMap(({ calendar: source, events: items }) => (
        items.map((event) => ({ ...event, calendarId: source.id, calendarName: source.name }))
      ));
    });
    request
      .then((items) => { if (active) setEvents(items); })
      .catch((err) => { if (active) setEventsError(getLocalizedApiError(err, t, 'calendarView.eventsError')); })
      .finally(() => { if (active) setEventsLoading(false); });
    return () => { active = false; };
  }, [accessReady, calendarId, calendar?.id, calendarService, zone, filters, refresh, status, t, calendars, additionalCalendars]);

  return {
    timelineCalendars,
    eventsLoading,
    eventsError,
    setEventsError,
    events,
    setEvents,
    partial,
  };
}
