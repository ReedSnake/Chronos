export async function loadEventForEditing(calendarService, calendarId, eventId, occurrenceId) {
  const response = occurrenceId
    ? await calendarService.getEvent(calendarId, eventId, occurrenceId)
    : await calendarService.getEvent(calendarId, eventId);
  const { event } = response;
  return event;
}

export function persistEvent(calendarService, { calendarId, eventId, values, applyTo, occurrenceId }) {
  return eventId
    ? calendarService.updateEvent(calendarId, eventId, values, applyTo, occurrenceId)
    : calendarService.createEvent(calendarId, values);
}

export function deleteEventRecord(calendarService, calendarId, eventId, applyTo, occurrenceId) {
  return calendarService.deleteEvent(calendarId, eventId, applyTo, occurrenceId);
}

export async function inviteEventAttendee(calendarService, calendarId, eventId, email) {
  await calendarService.sendEventInvitation(calendarId, eventId, email);
  try {
    const { event } = await calendarService.getEvent(calendarId, eventId);
    return event.attendees || null;
  } catch {
    // The invitation is already sent, so a failed refresh can use local sent-state feedback.
    return null;
  }
}

export function markInvitationSent(attendees = [], email) {
  const invitationSentAt = new Date().toISOString();
  return attendees.map((attendee) => attendee.email === email
    ? { ...attendee, invitationSentAt }
    : attendee);
}
