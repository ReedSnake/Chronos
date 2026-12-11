import { confirmAction } from '../ui/confirmAction';
import { getLocalizedApiError } from '../../i18n/apiErrors';
import { canDeleteCalendarEvent, canEditCalendarEvent } from './calendarPermissions';
import {
  canMoveEvent,
  duplicateEventPayload,
  eventIdentity,
  moveEventPatch,
  overlappingMeetings,
  resizeEventPatch,
} from '../events/eventQuickModel';
import { eventDayKey } from '../events/eventForm';
import {
  deleteEventRecord,
  inviteEventAttendee,
  loadEventForEditing,
  markInvitationSent,
  persistEvent,
} from '../events/eventOperations';

export function createCalendarEventActions({
  calendarService,
  calendarId,
  calendars,
  allEvents,
  zone,
  userId,
  publicView,
  canEdit,
  eventCalendar,
  selection,
  editing,
  eventCanEdit,
  eventCanDelete,
  busy,
  eventsLoading,
  quickLock,
  taskMutation,
  dragRef,
  setBusy,
  setEventsError,
  setEvents,
  setSelection,
  setEditing,
  setEditorOpen,
  setRefresh,
  setQuickMenu,
  setDragging,
  setPlannerDate,
  updateTaskStatus,
  notify,
  t,
}) {
  async function startEdit(occurrenceOnly = true) {
    if (!selection || !eventCanEdit || busy || quickLock.current) return;
    quickLock.current = true;
    setBusy(true);
    setEventsError('');
    try {
      const event = await loadEventForEditing(
        calendarService, eventCalendar.id, selection.id,
        occurrenceOnly ? selection.occurrenceId : null,
      );
      setEditing(event);
      setEditorOpen(true);
    } catch (err) {
      setEventsError(getLocalizedApiError(err, t, 'calendarView.event.loadError'));
    } finally {
      quickLock.current = false;
      setBusy(false);
    }
  }

  async function saveEvent(values) {
    if (busy || quickLock.current || taskMutation.current) throw Error(t('calendarView.event.saveError'));
    if (values.type === 'arrangement' || editing?.type === 'arrangement') {
      const candidate = { ...editing, ...values, type: 'arrangement', calendarId: editing ? eventCalendar.id : calendarId };
      if (overlappingMeetings(candidate, allEvents).length && !await confirmAction(t('ui.calendarWorkspace.overlapSave'))) {
        throw Error(t('ui.calendarWorkspace.saveCanceled'));
      }
    }
    quickLock.current = true;
    setBusy(true);
    setEventsError('');
    try {
      if ((editing && !canEditCalendarEvent(eventCalendar, editing, userId)) || (!editing && !canEdit)) {
        throw Error(t('calendarView.event.saveError'));
      }
      await persistEvent(calendarService, {
        calendarId: editing ? eventCalendar.id : calendarId,
        eventId: editing?.id,
        values,
        applyTo: editing?.isRecurring ? (editing.isOccurrence ? 'occurrence' : 'series') : null,
        occurrenceId: editing?.occurrenceId,
      });
      const savedDay = eventDayKey({ ...editing, ...values }, zone);
      if (savedDay) setPlannerDate(savedDay);
      setEditing(null);
      setEditorOpen(false);
      setSelection(null);
      notify(t('ui.calendarWorkspace.eventSaved'));
      setRefresh((current) => current + 1);
    } catch (err) {
      throw new Error(getLocalizedApiError(err, t, 'calendarView.event.saveError'));
    } finally {
      quickLock.current = false;
      setBusy(false);
    }
  }

  async function deleteEvent(occurrenceOnly = true) {
    const occurrenceId = occurrenceOnly ? selection?.occurrenceId : null;
    if (!selection || !eventCanDelete || busy || quickLock.current || taskMutation.current ||
      !await confirmAction(t(occurrenceId ? 'calendarView.event.confirmDeleteOccurrence'
        : selection.isRecurring ? 'calendarView.event.confirmDeleteSeries' : 'calendarView.event.confirmDelete'),{danger:true})) return;
    quickLock.current = true;
    setBusy(true);
    setEventsError('');
    try {
      await deleteEventRecord(
        calendarService,
        eventCalendar.id,
        selection.id,
        selection.isRecurring ? (occurrenceId ? 'occurrence' : 'series') : null,
        occurrenceId,
      );
      setSelection(null);
      setRefresh((current) => current + 1);
    } catch (err) {
      setEventsError(getLocalizedApiError(err, t, 'calendarView.event.deleteError'));
    } finally {
      quickLock.current = false;
      setBusy(false);
    }
  }

  async function sendInvitation(email) {
    if (!selection || !eventCanEdit) return;
    const id = selection.id;
    const attendees = await inviteEventAttendee(calendarService, eventCalendar.id, id, email);
    setSelection((current) => current?.id === id
      ? { ...current, attendees: attendees || markInvitationSent(current.attendees, email) }
      : current);
    setRefresh((current) => current + 1);
  }

  function canEditEvent(item) {
    const source = calendars.find((calendar) => calendar.id === (item.calendarId || calendarId));
    return !publicView && canEditCalendarEvent(source, item, userId);
  }

  function canDeleteEvent(item) {
    const source = calendars.find((calendar) => calendar.id === (item.calendarId || calendarId));
    return !publicView && canDeleteCalendarEvent(source);
  }

  async function confirmConflict(candidate) {
    return !overlappingMeetings(candidate, allEvents).length || await confirmAction(t('ui.calendarWorkspace.overlapContinue'));
  }

  async function patchEvent(item, patch, { undo = false } = {}) {
    if (busy || eventsLoading || quickLock.current || !canEditEvent(item) || item.isRecurring) return;
    const source = item.calendarId || calendarId;
    const previous = Object.fromEntries(Object.keys(patch).map((key) => [key, item[key]]));
    const candidate = { ...item, ...patch };
    if (!undo && !await confirmConflict(candidate)) return;
    quickLock.current = true;
    setBusy(true);
    setEventsError('');
    const identity = (event) => event.id === item.id && (event.calendarId || calendarId) === source;
    const update = (event) => identity(event)
      ? {
        ...event,
        ...patch,
        ...(event.type === 'task' && patch.deadline ? { startsAt: patch.deadline } : {}),
        ...(event.type === 'reminder' && patch.remindAt ? { startsAt: patch.remindAt } : {}),
      }
      : event;
    const rollback = (event) => identity(event)
      ? {
        ...event,
        ...previous,
        ...(event.type === 'task' && previous.deadline ? { startsAt: previous.deadline } : {}),
        ...(event.type === 'reminder' && previous.remindAt ? { startsAt: previous.remindAt } : {}),
      }
      : event;
    setEvents((current) => current.map(update));
    setSelection((current) => current ? update(current) : null);
    try {
      await calendarService.updateEvent(source, item.id, patch);
      setQuickMenu(null);
      setRefresh((current) => current + 1);
      notify(t('ui.calendarWorkspace.changesSaved'), undo ? null : async () => {
        if (quickLock.current) return;
        try {
          const { event: latest } = await calendarService.getEvent(source, item.id);
          if (Object.keys(patch).some((key) => String(latest[key]) !== String(patch[key]))) throw Error('Event changed');
          await calendarService.updateEvent(source, item.id, previous);
          setRefresh((current) => current + 1);
          notify(t('ui.calendarWorkspace.changeUndone'));
        } catch {
          notify(t('ui.calendarWorkspace.undoFailed'));
        }
      });
    } catch (err) {
      setEvents((current) => current.map(rollback));
      setSelection((current) => current ? rollback(current) : null);
      setEventsError(getLocalizedApiError(err, t, 'calendarView.event.saveError'));
      notify(t('ui.calendarWorkspace.changesNotSaved'));
    } finally {
      quickLock.current = false;
      setBusy(false);
    }
  }

  function startDrag(item, mode, event) {
    if (!canMoveEvent(item) || !canEditEvent(item) || busy) {
      event.preventDefault();
      return;
    }
    const next = { item, mode };
    dragRef.current = next;
    setDragging(next);
    event.dataTransfer.setData('application/x-chronos-event', eventIdentity(item));
    event.dataTransfer.effectAllowed = 'move';
  }

  function endDrag() {
    dragRef.current = null;
    setDragging(null);
  }

  function dropEvent(date, minute) {
    const drag = dragRef.current;
    endDrag();
    if (!drag) return;
    try {
      const patch = drag.mode === 'resize'
        ? resizeEventPatch(drag.item, date, minute, zone)
        : moveEventPatch(drag.item, date, minute, zone);
      void patchEvent(drag.item, patch);
    } catch {
      notify(t('ui.calendarWorkspace.invalidTimeDuration'));
    }
  }

  function quickEdit(item, { title, time, duration, status }) {
    if (!title) return;
    try {
      const patch = { title };
      if (item.type === 'task' && ['todo', 'in_progress', 'done'].includes(status)) patch.status = status;
      if (canMoveEvent(item)) {
        const [date, clock] = time.split('T');
        const [hour, minute] = clock.split(':').map(Number);
        Object.assign(patch, moveEventPatch(item, date, hour * 60 + minute, zone));
        if (item.type === 'arrangement') patch.endsAt = new Date(Date.parse(patch.startsAt) + duration * 60000).toISOString();
      }
      void patchEvent(item, patch);
    } catch {
      notify(t('ui.calendarWorkspace.checkDateTime'));
    }
  }

  async function duplicate(item, date = null) {
    if (busy || quickLock.current || !canEditEvent(item)) return;
    const target = date ? calendarId : item.calendarId || calendarId;
    if (date && !canEdit) return;
    quickLock.current = true;
    setBusy(true);
    try {
      const values = duplicateEventPayload(item);
      if (date && item.type !== 'holiday') Object.assign(values, moveEventPatch({ ...item, isRecurring: false }, date, null, zone));
      else if (date) values.date = date;
      if (!await confirmConflict({ ...values, calendarId: target })) return;
      await calendarService.createEvent(target, values);
      setQuickMenu(null);
      setRefresh((current) => current + 1);
      notify(t('ui.calendarWorkspace.copyCreated'));
    } catch (err) {
      notify(getLocalizedApiError(err, t, 'calendarView.event.saveError'));
    } finally {
      quickLock.current = false;
      setBusy(false);
    }
  }

  async function quickDelete(item) {
    if (busy || quickLock.current || !canDeleteEvent(item) ||
      !await confirmAction(t(item.isRecurring ? 'calendarView.event.confirmDeleteSeries' : 'calendarView.event.confirmDelete'),{danger:true})) return;
    quickLock.current = true;
    setBusy(true);
    try {
      await calendarService.deleteEvent(
        item.calendarId || calendarId, item.id,
        item.isRecurring ? 'series' : null,
      );
      setQuickMenu(null);
      setRefresh((current) => current + 1);
      notify(t('ui.calendarWorkspace.eventDeleted'));
    } catch (err) {
      notify(getLocalizedApiError(err, t, 'calendarView.event.deleteError'));
    } finally {
      quickLock.current = false;
      setBusy(false);
    }
  }

  function canChangeTask(item) {
    const source = calendars.find((calendar) => calendar.id === (item.calendarId || calendarId));
    return !publicView && item.type === 'task' && canEditCalendarEvent(source, item, userId);
  }

  async function toggleTask(item) {
    if (busy || quickLock.current || taskMutation.current || !canChangeTask(item)) return;
    if (item.isRecurring && !await confirmAction(t('calendarView.event.confirmEditSeries'))) return;
    taskMutation.current = true;
    setBusy(true);
    setEventsError('');
    const sourceId = item.calendarId || calendarId;
    const nextStatus = item.status === 'done' ? 'todo' : 'done';
    try {
      await updateTaskStatus(item, nextStatus, sourceId);
      notify(t('ui.calendarWorkspace.statusUpdated'));
    } catch (err) {
      setEventsError(getLocalizedApiError(err, t, 'calendarView.event.saveError'));
    } finally {
      taskMutation.current = false;
      setBusy(false);
    }
  }

  return {
    startEdit,
    startEditSeries: () => startEdit(false),
    saveEvent,
    deleteEvent,
    deleteEventSeries: () => deleteEvent(false),
    sendInvitation,
    canEditEvent,
    canDeleteEvent,
    patchEvent,
    startDrag,
    endDrag,
    dropEvent,
    quickEdit,
    duplicate,
    quickDelete,
    canChangeTask,
    toggleTask,
  };
}
