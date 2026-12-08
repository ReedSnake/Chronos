export function canWriteCalendar(calendar) {
  return Boolean(calendar
    && !calendar.isArchived
    && !calendar.isHolidayCalendar
    && ['owner', 'admin', 'editor'].includes(calendar.role));
}

export function canEditCalendarEvent(calendar, event, userId) {
  if (!calendar || calendar.isArchived || calendar.isHolidayCalendar) return false;
  if (calendar.role === 'owner' || calendar.role === 'admin') return true;
  return calendar.role === 'editor'
    && event?.createdBy?.type === 'user'
    && String(event.createdBy.id) === String(userId);
}

export function canDeleteCalendarEvent(calendar) {
  return Boolean(calendar
    && !calendar.isArchived
    && !calendar.isHolidayCalendar
    && ['owner', 'admin'].includes(calendar.role));
}

export function canDeleteCalendar(calendar) {
  return Boolean(calendar
    && !calendar.isMain
    && !calendar.isHolidayCalendar
    && calendar.role === 'owner');
}

export function canLeaveCalendar(calendar) {
  return Boolean(calendar
    && !calendar.isHolidayCalendar
    && ['admin', 'editor', 'viewer'].includes(calendar.role));
}
