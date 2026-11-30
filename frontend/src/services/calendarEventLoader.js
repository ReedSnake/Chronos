async function listAllEvents(service, calendarId, filters) {
  const events = [];
  for (let page = 1; page <= 100; page += 1) {
    const result = await service.listEvents(calendarId, { ...filters, page, limit: 100 });
    events.push(...(result.events || []));
    if (page >= (result.pagination?.totalPages || 1)) return events;
  }
  throw new Error('EVENT_RANGE_TOO_LARGE');
}

export async function loadCalendarEvents(service, calendars, getFilters, concurrency = 4) {
  const groups = [];
  const errors = [];
  for (let index = 0; index < calendars.length; index += concurrency) {
    const batch = await Promise.allSettled(
      calendars.slice(index, index + concurrency).map(async (calendar) => ({
        calendar,
        events: await listAllEvents(service, calendar.id, getFilters(calendar)),
      })),
    );
    for (const result of batch) {
      if (result.status === 'fulfilled') groups.push(result.value);
      else errors.push(result.reason);
    }
  }
  return { groups, errors, failed: errors.length };
}
