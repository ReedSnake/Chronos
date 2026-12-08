export class CalendarService {
  constructor(httpClient) {
    this.httpClient = httpClient;
  }

  list() { return this.httpClient.get('/calendars'); }
  get(id) { return this.httpClient.get(`/calendars/${encodeURIComponent(id)}`); }
  listEvents(id, { from, to, types = [], categories = [], page, limit, title, searchTypes = [] } = {}) {
    const query = new URLSearchParams();
    if (title) query.set('title', title);
    if (searchTypes.length) query.set('searchTypes', searchTypes.join(','));
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    if (types.length) query.set('types', types.join(','));
    if (categories.length) query.set('categories', categories.join(','));
    if (page) query.set('page', String(page));
    if (limit) query.set('limit', String(limit));
    const suffix = query.size ? `?${query.toString()}` : '';
    return this.httpClient.get(`/calendars/${encodeURIComponent(id)}/events${suffix}`);
  }
  getEvent(id, eventId, occurrenceId) {
    const query = occurrenceId ? `?occurrenceId=${encodeURIComponent(occurrenceId)}` : '';
    return this.httpClient.get(`/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}${query}`);
  }
  sendEventInvitation(id, eventId, email) { return this.httpClient.post(`/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/invitations`, { email }, { timeoutMs: 30000 }); }
  previewEventInvitation(token) { return this.httpClient.post('/event-invitations/preview', { token }); }
  respondEventInvitation(token, response) { return this.httpClient.post('/event-invitations/respond', { token, response }); }
  createEvent(id, values) { return values.attachments?this.httpClient.post(`/calendars/${encodeURIComponent(id)}/events`, values,{timeoutMs:30000}):this.httpClient.post(`/calendars/${encodeURIComponent(id)}/events`,values); }
  downloadAttachment(id,eventId,attachmentId) { return this.httpClient.download(`/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/attachments/${encodeURIComponent(attachmentId)}`); }
  updateEvent(id, eventId, values, applyTo, occurrenceId) {
    const body = { ...values };
    if (applyTo) body.applyTo = applyTo;
    if (occurrenceId) body.occurrenceId = occurrenceId;
    return values.attachments?this.httpClient.patch(`/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`,body,{timeoutMs:30000}):this.httpClient.patch(`/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`,body);
  }
  deleteEvent(id, eventId, applyTo, occurrenceId) {
    const params = new URLSearchParams();
    if (applyTo) params.set('applyTo', applyTo);
    if (occurrenceId) params.set('occurrenceId', occurrenceId);
    const query = params.size ? `?${params.toString()}` : '';
    return this.httpClient.delete(`/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}${query}`);
  }
  create(values) { return this.httpClient.post('/calendars', values); }
  update(id, values) { return this.httpClient.patch(`/calendars/${encodeURIComponent(id)}`, values); }
  remove(id) { return this.httpClient.delete(`/calendars/${encodeURIComponent(id)}`); }
  createShareLink(id, values) { return this.httpClient.post(`/calendars/${encodeURIComponent(id)}/share-links`, values); }
  listShareLinks(id) { return this.httpClient.get(`/calendars/${encodeURIComponent(id)}/share-links`); }
  revokeShareLink(id, linkId) { return this.httpClient.delete(`/calendars/${encodeURIComponent(id)}/share-links/${encodeURIComponent(linkId)}`); }
  createInvitation(id, values) { return this.httpClient.post(`/calendars/${encodeURIComponent(id)}/invitations`, values); }
  createBulkInvitations(id, values) { return this.httpClient.post(`/calendars/${encodeURIComponent(id)}/invitations/bulk`, values, { timeoutMs: 30000 }); }
  listInvitations(id) { return this.httpClient.get(`/calendars/${encodeURIComponent(id)}/invitations`); }
  revokeInvitation(id, invitationId) { return this.httpClient.delete(`/calendars/${encodeURIComponent(id)}/invitations/${encodeURIComponent(invitationId)}`); }
  listMembers(id) { return this.httpClient.get(`/calendars/${encodeURIComponent(id)}/members`); }
  createMember(id, values) { return this.httpClient.post(`/calendars/${encodeURIComponent(id)}/members`, values); }
  updateMember(id, memberId, values) { return this.httpClient.patch(`/calendars/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`, values); }
  leave(id) { return this.httpClient.delete(`/calendars/${encodeURIComponent(id)}/members/me`); }
  removeMember(id, memberId) { return this.httpClient.delete(`/calendars/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`); }
  rememberInvitation(token) { return this.httpClient.post('/calendar-invitations/remember', { token }); }
  claimInvitation() { return this.httpClient.post('/calendar-invitations/claim', {}); }

  getShared(token) { return this.httpClient.get('/calendar-share', { headers: { Authorization: `CalendarLink ${token}` } }); }
  listSharedEvents(token, filters = {}) {
    const query = new URLSearchParams();
    if (filters?.from) query.set('from', filters.from);
    if (filters?.to) query.set('to', filters.to);
    if (filters.types?.length) query.set('types', filters.types.join(','));
    if (filters.categories?.length) query.set('categories', filters.categories.join(','));
    if (filters.page) query.set('page', String(filters.page));
    if (filters.limit) query.set('limit', String(filters.limit));
    const suffix = query.size ? `?${query.toString()}` : '';
    return this.httpClient.get(`/calendar-share/events${suffix}`, { headers: { Authorization: `CalendarLink ${token}` } });
  }
}
