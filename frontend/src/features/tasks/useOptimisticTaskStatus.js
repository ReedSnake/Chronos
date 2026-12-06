import { useCallback } from 'react';

export async function mutateTaskStatus({
  calendarService,
  item,
  nextStatus,
  calendarId = item.calendarId,
  applyStatus,
}) {
  const previousStatus = item.status;
  applyStatus(item, nextStatus, calendarId);
  try {
    if (item.isRecurring) {
      await calendarService.updateEvent(calendarId, item.id, { status: nextStatus }, 'series');
    } else {
      await calendarService.updateEvent(calendarId, item.id, { status: nextStatus });
    }
  } catch (error) {
    applyStatus(item, previousStatus, calendarId);
    throw error;
  }
}

export function useOptimisticTaskStatus(calendarService, applyStatus) {
  return useCallback((item, nextStatus, calendarId = item.calendarId) => (
    mutateTaskStatus({ calendarService, item, nextStatus, calendarId, applyStatus })
  ), [calendarService, applyStatus]);
}
