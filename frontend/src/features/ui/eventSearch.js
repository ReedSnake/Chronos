import { eventSearchNames, matchesEvent } from '../events/calendarInteractions.js';

// Match the names shown in the event-type selector in either supported language.
const TYPE_KEYWORDS = {
  arrangement: ['arrangement', 'arrangements', 'meeting', 'meetings', 'зустріч', 'зустрічі'],
  task: ['task', 'tasks', 'завдання', 'задача', 'задачі'],
  reminder: ['reminder', 'reminders', 'нагадування'],
  holiday: ['holiday', 'holidays', 'свято', 'свята'],
};

export function eventTypesForQuery(query) {
  const term = String(query ?? '').trim().toLowerCase();
  return Object.entries(TYPE_KEYWORDS).filter(([, words]) => words.includes(term)).map(([type]) => type);
}

// A small result set per calendar keeps the dropdown fast and avoids downloading
// unrelated events or expanding recurring series for every keystroke.
export async function searchEventsByTitle(service, title) {
  const query = String(title ?? '').trim();
  if (!query) return { events: [], failed: 0 };
  const searchTypes = eventTypesForQuery(query);
  const { calendars = [] } = await service.list();
  const active = calendars.filter(calendar => !calendar.isArchived);
  const events = [];
  let failed = 0;
  for (let i = 0; i < active.length; i += 4) {
    const batch = await Promise.allSettled(active.slice(i, i + 4).map(async calendar => {
      const response = await service.listEvents(calendar.id, { title: query, limit: 30, ...(searchTypes.length ? { searchTypes } : {}) });
      return (response.events || []).filter(event => matchesEvent(event, query) || searchTypes.includes(event.type)).map(event => ({ ...event, calendarId: calendar.id, calendarName: calendar.name }));
    }));
    for (const result of batch) {
      if (result.status === 'fulfilled') events.push(...result.value);
      else failed += 1;
    }
  }
  if (active.length && failed === active.length) throw new Error('Search failed');
  const normalized = query.toLowerCase();
  const rank = event => {
    const names = eventSearchNames(event);
    return names.includes(normalized) ? 0 : names.some(name => name.startsWith(normalized)) ? 1 : 2;
  };
  events.sort((a, b) => rank(a) - rank(b) || Date.parse(b.startsAt) - Date.parse(a.startsAt));
  return { events: events.slice(0, 30), failed };
}
