const config = require('./config');

const json = (schema) => ({ 'application/json': { schema } });
const response = (description, schema) => ({
  description,
  ...(schema ? { content: json(schema) } : {}),
});
const error = (description) => response(description, { $ref: '#/components/schemas/Error' });
const object = (properties, required = [], extra = false) => ({
  type: 'object',
  ...(required.length ? { required } : {}),
  properties,
  additionalProperties: extra,
});

const id = { type: 'string', pattern: '^[a-fA-F0-9]{24}$' };
const utcDateTime = {
  type: 'string',
  format: 'date-time',
  description: 'ISO 8601 UTC instant, for example 2026-12-01T10:00:00Z.',
};
const calendarId = { name: 'id', in: 'path', required: true, schema: id };
const eventId = { name: 'eventId', in: 'path', required: true, schema: id };
const memberId = { name: 'memberId', in: 'path', required: true, schema: id };
const invitationId = { name: 'invitationId', in: 'path', required: true, schema: id };
const linkId = { name: 'linkId', in: 'path', required: true, schema: id };
const keyId = { name: 'keyId', in: 'path', required: true, schema: id };
const targetUserId = {
  name: 'targetUserId',
  in: 'query',
  required: false,
  schema: id,
  description: 'API-key requests only. The target must have an active grant for the requested scope.',
};

const session = [{ SessionCookie: [] }];
const apiKey = [{ ApiKey: [] }];
const sessionOrApiKey = [{ SessionCookie: [] }, { ApiKey: [] }];
const calendarAccess = [{ SessionCookie: [] }, { ApiKey: [] }, { CalendarLink: [] }];
const calendarManagement = [{ SessionCookie: [] }, { CalendarLink: [] }];

const statusResponse = object({
  status: { type: 'string', example: 'ok' },
  timestamp: utcDateTime,
  database: object({ status: { type: 'string', example: 'connected' } }, ['status']),
}, ['status', 'timestamp']);

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Chronos API',
      version: '2.0.0-target',
      description: [
        'Chronos calendar API for the browser frontend and restricted external integrations.',
        'This is the target API contract defined by docs/chronos-api.md. All timestamps are UTC; clients apply display time zones.',
        'Every error has a stable errorCode. A localized message is optional and falls back to English when available.',
      ].join(' '),
    },
    servers: [{
      url: config.documentation.serverUrl,
      description: 'Configured API server',
    }],
    tags: [
      { name: 'System', description: 'Service readiness.' },
      { name: 'Auth', description: 'Existing email verification and browser-session flows.' },
      { name: 'Users', description: 'Profiles, preferences, country selection, and account deletion.' },
      { name: 'Notifications', description: 'Basic in-app notification inbox.' },
      { name: 'Calendars', description: 'Calendars, memberships, email invitations, and share links.' },
      { name: 'Events', description: 'Event types, recurrence, attendees, and event invitations.' },
      { name: 'Integrations', description: 'External-service integrations, API keys, and user consent grants.' },
    ],
    components: {
      securitySchemes: {
        SessionCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: 'chronos_session',
          description: 'Secure HttpOnly browser session cookie.',
        },
        ApiKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Chronos API key',
          description: 'External-service key. Send only in Authorization: Bearer <api-key>.',
        },
        CalendarLink: {
          type: 'apiKey',
          in: 'header',
          name: 'Authorization',
          description: 'Calendar-link bearer credential. Send Authorization: CalendarLink <token>.',
        },
      },
      schemas: {
        Error: object({
          errorCode: { type: 'string', example: 'CALENDAR_NOT_FOUND' },
          message: { type: 'string', nullable: true, example: 'Calendar not found.' },
        }, ['errorCode']),
        AuthStatus: object({
          service: { type: 'string', example: 'auth' },
          status: { type: 'string', example: 'available' },
          message: { type: 'string', example: 'Email authentication is available.' },
          timestamp: utcDateTime,
        }, ['service', 'status', 'timestamp']),
        UserProfile: object({
          id,
          email: { type: 'string', format: 'email' },
          name: { type: 'string', maxLength: 120 },
          bio: { type: 'string', maxLength: 500 },
          timeZone: { type: 'string', nullable: true, example: 'Europe/Kyiv', description: 'Display preference only; stored event data remains UTC.' },
          settings: object({
            timeZone: { type: 'string', nullable: true, example: 'Europe/Kyiv', description: 'Null means the client uses its device time zone.' },
            weekStartsOn: { type: 'string', enum: ['monday', 'sunday'] },
            timeFormat: { type: 'string', enum: ['12h', '24h'] },
          }),
          country: { type: 'string', nullable: true, example: 'UA', description: 'Selected country used to expose a country holiday calendar.' },
          avatarUrl: { type: 'string', format: 'uri', nullable: true },
          emailVerified: { type: 'boolean' },
        }, ['id', 'email', 'name']),
        Calendar: object({
          id,
          ownerUserId: { ...id, nullable: true, description: 'Shared country holiday calendars have no user owner.' },
          name: { type: 'string', minLength: 1, maxLength: 120 },
          description: { type: 'string', maxLength: 2000 },
          color: { type: 'string', example: '#3B82F6' },
          kind: { type: 'string', enum: ['personal', 'ordinary', 'holiday'] },
          country: { type: 'string', nullable: true, example: 'UA', description: 'Read-only source country for holiday calendars only.' },
          isMain: { type: 'boolean', readOnly: true },
          isHolidayCalendar: { type: 'boolean', readOnly: true, description: 'Country holiday calendars are shared, ownerless, and viewer-only.' },
          defaultView: { type: 'string', enum: ['month', 'agenda'] },
          isArchived: { type: 'boolean' },
          defaultEventDurationMinutes: { type: 'integer', minimum: 5, maximum: 1440 },
          callerRole: { type: 'string', enum: ['viewer', 'editor', 'admin', 'owner'] },
          createdAt: utcDateTime,
          updatedAt: utcDateTime,
        }, ['id', 'name', 'kind']),
        CalendarMember: object({
          id,
          calendarId: id,
          user: { $ref: '#/components/schemas/UserProfile' },
          role: { type: 'string', enum: ['viewer', 'editor', 'admin', 'owner'] },
          addedAt: utcDateTime,
        }, ['id', 'calendarId', 'user', 'role']),
        CalendarInvitation: object({
          id,
          calendarId: id,
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['viewer', 'editor', 'admin'] },
          status: { type: 'string', enum: ['pending', 'accepted', 'declined', 'removed', 'expired'] },
          expiresAt: utcDateTime,
          createdAt: utcDateTime,
        }, ['id', 'calendarId', 'email', 'role', 'status', 'expiresAt']),
        CalendarShareLink: object({
          id,
          calendarId: id,
          role: { type: 'string', enum: ['viewer'] },
          expiresAt: { ...utcDateTime, nullable: true },
          createdAt: utcDateTime,
          lastUsedAt: { ...utcDateTime, nullable: true },
        }, ['id', 'calendarId', 'role']),
        Recurrence: object({
          frequency: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly'] },
          endsAt: { ...utcDateTime, nullable: true, description: 'Inclusive UTC end. Null means no end date.' },
        }, ['frequency']),
        EventAttendee: object({
          email: { type: 'string', format: 'email' },
          userId: { ...id, nullable: true },
          invitationStatus: { type: 'string', enum: ['pending', 'accepted', 'declined', 'revoked'] },
          personalEventId: { ...id, nullable: true, description: 'Linked personal-calendar copy after acceptance.' },
        }, ['email', 'invitationStatus']),
        Event: object({
          id,
          calendarId: id,
          createdBy: {
            ...object({
              type: { type: 'string', enum: ['user', 'shareLink', 'integration'] },
              id,
            }, ['type', 'id']),
            nullable: true,
            description: 'Null only for legacy events whose creator was not recorded.',
          },
          type: { type: 'string', enum: ['arrangement', 'task', 'reminder', 'holiday'] },
          title: { type: 'string', minLength: 1, maxLength: 200 },
          description: { type: 'string', maxLength: 4000 },
          color: { type: 'string', example: '#3B82F6' },
          categories: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 20 },
          startsAt: utcDateTime,
          endsAt: { ...utcDateTime, nullable: true },
          deadline: { ...utcDateTime, nullable: true },
          remindAt: { ...utcDateTime, nullable: true },
          date: { type: 'string', format: 'date', nullable: true, description: 'UTC calendar date for a holiday.' },
          internationalName: { type: 'string', nullable: true },
          locationUrl: { type: 'string', format: 'uri', nullable: true },
          status: { type: 'string', nullable: true },
          attendees: { type: 'array', items: { $ref: '#/components/schemas/EventAttendee' } },
          recurrence: { allOf: [{ $ref: '#/components/schemas/Recurrence' }], nullable: true },
          occurrenceId: { type: 'string', nullable: true, description: 'Present on a generated recurring occurrence.' },
          createdAt: utcDateTime,
          updatedAt: utcDateTime,
        }, ['id', 'calendarId', 'createdBy', 'type', 'title', 'startsAt']),
        Notification: object({
          id: { type: 'string', description: 'Deterministic user-scoped notification identifier.' },
          kind: { type: 'string', enum: ['created', 'updated', 'deleted', 'canceled', 'timeCome', 'system'] },
          targetType: { type: 'string', enum: ['event', 'calendar', 'reminder', 'recurringEvent'], nullable: true },
          targetId: { ...id, nullable: true },
          title: { type: 'string' },
          message: { type: 'string' },
          eventAt: { ...utcDateTime, nullable: true },
          dueAt: utcDateTime,
          read: { type: 'boolean' },
        }, ['id', 'kind', 'targetType', 'targetId', 'title', 'message', 'eventAt', 'dueAt', 'read']),
        NotificationInbox: object({
          notifications: { type: 'array', items: { $ref: '#/components/schemas/Notification' } },
          unreadCount: { type: 'integer', minimum: 0 },
        }, ['notifications', 'unreadCount']),
        Pagination: object({
          page: { type: 'integer', minimum: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
          total: { type: 'integer', minimum: 0 },
          totalPages: { type: 'integer', minimum: 0 },
        }, ['page', 'limit', 'total', 'totalPages']),
        Integration: object({
          id,
          name: { type: 'string', minLength: 1, maxLength: 120 },
          status: { type: 'string', enum: ['active', 'disabled'] },
          createdAt: utcDateTime,
          updatedAt: utcDateTime,
        }, ['id', 'name', 'status']),
        ApiKey: object({
          id,
          label: { type: 'string', minLength: 1, maxLength: 120 },
          prefix: { type: 'string', example: 'ck_abc123def456' },
          scopes: { type: 'array', items: { type: 'string', enum: ['calendar:read', 'calendar:write', 'calendar:delete'] } },
          status: { type: 'string', enum: ['active', 'revoked'] },
          lastUsedAt: { ...utcDateTime, nullable: true },
          revokedAt: { ...utcDateTime, nullable: true },
          createdAt: utcDateTime,
          updatedAt: utcDateTime,
        }, ['id', 'label', 'prefix', 'scopes', 'status']),
        IntegrationGrant: object({
          id,
          integration: { $ref: '#/components/schemas/Integration' },
          userId: id,
          scopes: { type: 'array', items: { type: 'string', enum: ['calendar:read', 'calendar:write', 'calendar:delete'] } },
          status: { type: 'string', enum: ['pending', 'active', 'revoked', 'rejected'] },
          grantedAt: { ...utcDateTime, nullable: true },
          revokedAt: { ...utcDateTime, nullable: true },
        }, ['id', 'integration', 'userId', 'scopes', 'status']),
        PairingRequest: object({
          id,
          targetUserId: { ...id, nullable: true, description: 'Returned only after the caller is authorized to know it.' },
          externalSubject: { type: 'string', nullable: true, maxLength: 256 },
          scopes: { type: 'array', items: { type: 'string', enum: ['calendar:read', 'calendar:write', 'calendar:delete'] } },
          status: { type: 'string', enum: ['pending', 'approved', 'rejected', 'expired', 'cancelled'] },
          expiresAt: utcDateTime,
        }, ['id', 'scopes', 'status', 'expiresAt']),
      },
    },
    paths: {
      '/api/health': {
        get: {
          tags: ['System'],
          summary: 'Get backend and database readiness.',
          responses: {
            200: response('Backend and database are ready.', statusResponse),
            503: response('Backend is running but the database is unavailable.', statusResponse),
          },
        },
      },
      '/api/auth/status': {
        get: {
          tags: ['Auth'],
          summary: 'Get authentication module availability.',
          responses: { 200: response('Authentication status.', { $ref: '#/components/schemas/AuthStatus' }) },
        },
      },
      '/api/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Register an account and provision its personal calendar.',
          requestBody: { required: true, content: json(object({
            name: { type: 'string', maxLength: 120 },
            email: { type: 'string', format: 'email' },
            password: { type: 'string', format: 'password' },
            country: { type: 'string', pattern: '^[A-Za-z]{2}$', example: 'UA', description: 'Supported national holiday country.' },
            timeZone: { type: 'string', example: 'Europe/Kyiv', description: 'IANA time zone for user preferences.' },
          }, ['name', 'email', 'password'])) },
          responses: { 201: response('Verification email accepted.'), 400: error('Invalid registration.'), 409: error('Email already exists.'), 503: error('Email delivery or country service unavailable.') },
        },
      },
      '/api/auth/resend-verification': {
        post: {
          tags: ['Auth'],
          summary: 'Request another verification email.',
          requestBody: { required: true, content: json(object({ email: { type: 'string', format: 'email' } }, ['email'])) },
          responses: { 200: response('Neutral verification response.'), 400: error('Invalid email.'), 503: error('Email delivery unavailable.') },
        },
      },
      '/api/auth/verify-email': {
        post: {
          tags: ['Auth'],
          summary: 'Verify an email token and establish a browser session.',
          requestBody: { required: true, content: json(object({ token: { type: 'string' } }, ['token'])) },
          responses: { 200: response('Verified profile and session.'), 400: error('Invalid or expired verification token.') },
        },
      },
      '/api/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Start a session for a verified user.',
          requestBody: { required: true, content: json(object({
            email: { type: 'string', format: 'email' }, password: { type: 'string', format: 'password' },
          }, ['email', 'password'])) },
          responses: { 200: response('Session established.'), 401: error('Invalid credentials.'), 403: error('Email is not verified.') },
        },
      },
      '/api/auth/me': {
        get: { tags: ['Auth'], summary: 'Backward-compatible alias for the current profile.', security: session, responses: { 200: response('Own profile.', { $ref: '#/components/schemas/UserProfile' }), 401: error('Authentication required.') } },
      },
      '/api/auth/logout': {
        post: { tags: ['Auth'], summary: 'End the current browser session.', security: session, responses: { 204: response('Session ended.'), 401: error('Authentication required.') } },
      },
      '/api/users/me': {
        get: { tags: ['Users'], summary: 'Get the complete current-user profile.', security: session, responses: { 200: response('Own profile.', { $ref: '#/components/schemas/UserProfile' }), 401: error('Authentication required.') } },
        patch: {
          tags: ['Users'], summary: 'Update own profile fields.', security: session,
          requestBody: { required: true, content: json(object({ name: { type: 'string', maxLength: 120 }, bio: { type: 'string', maxLength: 500 } })) },
          responses: { 200: response('Updated profile.', { $ref: '#/components/schemas/UserProfile' }), 400: error('Invalid profile update.'), 401: error('Authentication required.') },
        },
        delete: { tags: ['Users'], summary: 'Delete the account and all directly owned or attached data.', security: session, responses: { 204: response('Account deleted.'), 401: error('Authentication required.') } },
      },
      '/api/users/me/country': {
        put: {
          tags: ['Users'], summary: 'Set or clear the country used to expose a holiday calendar.', security: session,
          requestBody: { required: true, content: json(object({ country: { type: 'string', nullable: true, example: 'UA' } }, ['country'])) },
          responses: { 200: response('Country updated.', { $ref: '#/components/schemas/UserProfile' }), 400: error('Unsupported country.'), 401: error('Authentication required.') },
        },
      },
      '/api/users/me/settings': {
        patch: {
          tags: ['Users'], summary: 'Update display-only preferences; this does not change stored UTC event times.', security: session,
          requestBody: { required: true, content: json(object({
            timeZone: { type: 'string', nullable: true, example: 'Europe/Kyiv', description: 'Null clears the preference and follows the client device time zone.' },
            weekStartsOn: { type: 'string', enum: ['monday', 'sunday'] },
            timeFormat: { type: 'string', enum: ['12h', '24h'] },
          })) },
          responses: { 200: response('Settings updated.'), 400: error('Invalid settings.'), 401: error('Authentication required.') },
        },
      },
      '/api/users/me/avatar': {
        put: {
          tags: ['Users'], summary: 'Replace the current avatar with an image up to 2 MB.', security: session,
          requestBody: { required: true, content: {
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } },
          } },
          responses: { 200: response('Avatar updated.'), 400: error('Invalid image.'), 413: error('Image is too large.'), 415: error('Unsupported image format.') },
        },
        delete: { tags: ['Users'], summary: 'Remove the current avatar.', security: session, responses: { 200: response('Avatar removed.'), 401: error('Authentication required.') } },
      },
      '/api/users/{id}': {
        get: {
          tags: ['Users'], summary: 'Read a permitted user profile.', security: session,
          parameters: [{ name: 'id', in: 'path', required: true, schema: id }],
          responses: { 200: response('Profile fields visible to signed-in users.', { $ref: '#/components/schemas/UserProfile' }), 401: error('Authentication required.'), 404: error('Profile unavailable.') },
        },
      },
      '/api/users/{id}/avatar': {
        get: {
          tags: ['Users'], summary: 'Fetch a visible user avatar.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: id }],
          responses: { 200: response('Avatar image.'), 404: error('Avatar unavailable.') },
        },
      },
      '/api/notifications': {
        get: { tags: ['Notifications'], summary: 'List the current user\'s notification inbox.', security: session, responses: { 200: response('Notifications and unread count.', { $ref: '#/components/schemas/NotificationInbox' }), 401: error('Authentication required.') } },
      },
      '/api/notifications/read-all': {
        patch: { tags: ['Notifications'], summary: 'Mark all of the current user\'s notifications as read.', security: session, responses: { 200: response('Notifications updated.'), 401: error('Authentication required.') } },
      },
      '/api/notifications/{id}/read': {
        patch: { tags: ['Notifications'], summary: 'Mark one current-user notification as read.', security: session, parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: response('Notification updated.'), 401: error('Authentication required.'), 404: error('No notification owned by the current user matches this ID (NOTIFICATION_NOT_FOUND).') } },
      },
      '/api/calendars': {
        get: {
          tags: ['Calendars'], summary: 'List a user\'s personal, matching holiday, owned, and member calendars.', security: sessionOrApiKey,
          parameters: [targetUserId],
          responses: { 200: response('Accessible calendars.', object({ calendars: { type: 'array', items: { $ref: '#/components/schemas/Calendar' } } }, ['calendars'])), 401: error('Credential required or invalid.'), 404: error('Target user unavailable.') },
        },
        post: {
          tags: ['Calendars'], summary: 'Create an ordinary calendar. Name is the only required creation field.', security: sessionOrApiKey,
          requestBody: { required: true, content: json(object({
            name: { type: 'string', minLength: 1, maxLength: 120 }, description: { type: 'string', maxLength: 2000 }, color: { type: 'string', example: '#3B82F6' },
            defaultView: { type: 'string', enum: ['month', 'agenda'] }, isArchived: { type: 'boolean' }, defaultEventDurationMinutes: { type: 'integer', minimum: 5, maximum: 1440 }, targetUserId: id,
          }, ['name'])) },
          responses: { 201: response('Calendar created.', object({ calendar: { $ref: '#/components/schemas/Calendar' } }, ['calendar'])), 400: error('Invalid calendar.'), 401: error('Credential required or invalid.'), 404: error('Target user unavailable.') },
        },
      },
      '/api/calendars/{id}': {
        get: {
          tags: ['Calendars'], summary: 'Get a calendar through a permitted access method.', security: calendarAccess,
          parameters: [calendarId, targetUserId],
          responses: { 200: response('Calendar.', object({ calendar: { $ref: '#/components/schemas/Calendar' } }, ['calendar'])), 401: error('Credential required or invalid.'), 404: error('Calendar unavailable.') },
        },
        patch: {
          tags: ['Calendars'], summary: 'Update ordinary-calendar metadata with editor or higher access.', security: calendarAccess,
          parameters: [calendarId, targetUserId],
          requestBody: { required: true, content: json(object({ name: { type: 'string', minLength: 1, maxLength: 120 }, description: { type: 'string', maxLength: 2000 }, color: { type: 'string', example: '#3B82F6' }, defaultView: { type: 'string', enum: ['month', 'agenda'] }, isArchived: { type: 'boolean' }, defaultEventDurationMinutes: { type: 'integer', minimum: 5, maximum: 1440 } })) },
          responses: { 200: response('Calendar updated.', object({ calendar: { $ref: '#/components/schemas/Calendar' } }, ['calendar'])), 400: error('Invalid update.'), 403: error('The calendar is read-only or access is insufficient.'), 404: error('Calendar unavailable.') },
        },
        delete: {
          tags: ['Calendars'], summary: 'Delete an ordinary calendar. Only its owner may delete it.', security: sessionOrApiKey,
          parameters: [calendarId, targetUserId],
          responses: { 204: response('Calendar deleted.'), 403: error('Only the owner can delete this calendar.'), 404: error('Calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/members': {
        get: {
          tags: ['Calendars'], summary: 'List owner and direct members. Any calendar access level can read the list.', security: calendarAccess,
          parameters: [calendarId],
          responses: { 200: response('Members.', object({ members: { type: 'array', items: { $ref: '#/components/schemas/CalendarMember' } } }, ['members'])), 404: error('Calendar unavailable.') },
        },
        post: {
          tags: ['Calendars'], summary: 'Add an existing user as a direct member.', security: calendarManagement,
          parameters: [calendarId],
          requestBody: { required: true, content: json(object({ email: { type: 'string', format: 'email' }, role: { type: 'string', enum: ['viewer', 'editor', 'admin'] } }, ['email', 'role'])) },
          responses: { 201: response('Member added.', object({ member: { $ref: '#/components/schemas/CalendarMember' } }, ['member'])), 403: error('Admins cannot manage admin-level members.'), 404: error('User or calendar unavailable.'), 409: error('User is already a member.') },
        },
      },
      '/api/calendars/{id}/members/{memberId}': {
        patch: {
          tags: ['Calendars'], summary: 'Change a direct-member role.', security: calendarManagement,
          parameters: [calendarId, memberId],
          requestBody: { required: true, content: json(object({ role: { type: 'string', enum: ['viewer', 'editor', 'admin'] } }, ['role'])) },
          responses: { 200: response('Member updated.', object({ member: { $ref: '#/components/schemas/CalendarMember' } }, ['member'])), 403: error('Role management is not allowed.'), 404: error('Member or calendar unavailable.') },
        },
        delete: {
          tags: ['Calendars'], summary: 'Remove a direct member other than the owner.', security: calendarManagement,
          parameters: [calendarId, memberId],
          responses: { 204: response('Member removed.'), 403: error('The owner or an admin-level member cannot be removed by this caller.'), 404: error('Member or calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/members/me': {
        delete: {
          tags: ['Calendars'], summary: 'Leave a calendar. Owner departure deletes the owned calendar under the current rule.', security: session,
          parameters: [calendarId],
          responses: { 204: response('Membership or owned calendar removed.'), 403: error('Main and holiday calendars cannot be deleted.'), 404: error('Calendar membership unavailable.') },
        },
      },
      '/api/calendars/{id}/invitations': {
        get: {
          tags: ['Calendars'], summary: 'List calendar email invitations.', security: calendarManagement,
          parameters: [calendarId], responses: { 200: response('Invitation metadata.', object({ invitations: { type: 'array', items: { $ref: '#/components/schemas/CalendarInvitation' } } }, ['invitations'])), 403: error('Admin or owner access required.'), 404: error('Calendar unavailable.') },
        },
        post: {
          tags: ['Calendars'], summary: 'Create a one-day email invitation.', security: calendarManagement,
          parameters: [calendarId],
          requestBody: { required: true, content: json(object({ email: { type: 'string', format: 'email' }, role: { type: 'string', enum: ['viewer', 'editor', 'admin'] } }, ['email', 'role'])) },
          responses: { 201: response('Invitation sent.', object({ invitation: { $ref: '#/components/schemas/CalendarInvitation' } }, ['invitation'])), 403: error('Admin-role invitation is not allowed for this caller.'), 409: error('Recipient is already a member or has an active invitation.'), 503: error('Email delivery unavailable.') },
        },
      },
      '/api/calendars/{id}/invitations/bulk': {
        post: {
          tags: ['Calendars'], summary: 'Create up to 50 one-day email invitations, skipping duplicates and active recipients.', security: calendarManagement,
          parameters: [calendarId],
          requestBody: { required: true, content: json(object({ emails: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'string', format: 'email' } }, role: { type: 'string', enum: ['viewer', 'editor', 'admin'] } }, ['emails', 'role'])) },
          responses: { 201: response('Per-address invitation results.'), 400: error('Invalid invitation request.'), 403: error('Admin-role invitation is not allowed for this caller.'), 503: error('Email delivery unavailable.') },
        },
      },
      '/api/calendars/{id}/invitations/{invitationId}': {
        delete: {
          tags: ['Calendars'], summary: 'Permanently remove a pending calendar invitation.', security: calendarManagement,
          parameters: [calendarId, invitationId],
          responses: { 204: response('Invitation removed.'), 403: error('Invitation role cannot be managed by this caller.'), 404: error('Invitation or calendar unavailable.') },
        },
      },
      '/api/calendar-invitations/remember': {
        post: {
          tags: ['Calendars'], summary: 'Optionally validate an invitation token for the active browser session.',
          requestBody: { required: true, content: json(object({ token: { type: 'string' } }, ['token'])) },
          responses: { 204: response('Invitation remembered temporarily.'), 400: error('Invitation is invalid or expired.') },
        },
      },
      '/api/calendar-invitations/claim': {
        post: {
          tags: ['Calendars'], summary: 'Explicitly accept a valid invitation for the matching signed-in email.', security: session,
          requestBody: { required: false, content: json(object({ token: { type: 'string', nullable: true } })) },
          responses: { 200: response('Membership created.', object({ member: { $ref: '#/components/schemas/CalendarMember' } }, ['member'])), 400: error('Invitation is invalid, expired, or belongs to another email.'), 401: error('Authentication required.') },
        },
      },
      '/api/calendars/{id}/share-links': {
        get: {
          tags: ['Calendars'], summary: 'List share-link metadata without raw tokens.', security: calendarManagement,
          parameters: [calendarId], responses: { 200: response('Share links.', object({ links: { type: 'array', items: { $ref: '#/components/schemas/CalendarShareLink' } } }, ['links'])), 403: error('Admin or owner access required.'), 404: error('Calendar unavailable.') },
        },
        post: {
          tags: ['Calendars'], summary: 'Create a view-only calendar share link.', security: calendarManagement,
          parameters: [calendarId],
          requestBody: { required: true, content: json(object({ expiresInMinutes: { type: 'integer', nullable: true, minimum: 5, maximum: 43200, description: 'Null means no expiry.' } }, ['expiresInMinutes'])) },
          responses: { 201: response('View-only share URL and token returned once.'), 404: error('Calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/share-links/{linkId}': {
        delete: {
          tags: ['Calendars'], summary: 'Permanently delete a share link and invalidate it immediately.', security: calendarManagement,
          parameters: [calendarId, linkId], responses: { 204: response('Share link deleted.'), 403: error('Admin or owner access required.'), 404: error('Link or calendar unavailable.') },
        },
      },
      '/api/calendar-share': {
        get: { tags: ['Calendars'], summary: 'Discover the calendar represented by a view-only share link.', security: [{ CalendarLink: [] }], responses: { 200: response('Shared calendar.', object({ calendar: { $ref: '#/components/schemas/Calendar' } }, ['calendar'])), 401: error('Share link is invalid or expired.') } },
      },
      '/api/calendar-share/events': {
        get: {
          tags: ['Calendars'], deprecated: true, summary: 'Compatibility route for listing shared events; use the calendar event route after discovery.', security: [{ CalendarLink: [] }],
          parameters: [
            { name: 'from', in: 'query', description: 'Together with to, selects an interval of up to 3653 days (approximately ten years).', schema: utcDateTime }, { name: 'to', in: 'query', description: 'Together with from, selects an interval of up to 3653 days (approximately ten years).', schema: utcDateTime },
            { name: 'types', in: 'query', schema: { type: 'string', example: 'arrangement,task' } }, { name: 'categories', in: 'query', schema: { type: 'string', example: 'work,personal' } },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } },
          ],
          responses: { 200: response('Events, including attendee emails and invitation statuses. Invitation tokens are never returned.'), 401: error('Share link is invalid or expired.') },
        },
      },
      '/api/calendars/{id}/events': {
        get: {
          tags: ['Events'], summary: 'List filtered, paginated stored events and recurring occurrences in UTC.', security: calendarAccess,
          parameters: [calendarId, targetUserId,
            { name: 'from', in: 'query', description: 'Together with to, selects an interval of up to 3653 days (approximately ten years).', schema: utcDateTime }, { name: 'to', in: 'query', description: 'Together with from, selects an interval of up to 3653 days (approximately ten years).', schema: utcDateTime },
            { name: 'types', in: 'query', schema: { type: 'string', example: 'arrangement,task' } },
            { name: 'categories', in: 'query', schema: { type: 'string', example: 'work,personal' } },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } },
          ],
          responses: { 200: response('Events and pagination.', object({ events: { type: 'array', items: { $ref: '#/components/schemas/Event' } }, pagination: { $ref: '#/components/schemas/Pagination' } }, ['events', 'pagination'])), 400: error('Invalid filters.'), 404: error('Calendar unavailable.') },
        },
        post: {
          tags: ['Events'], summary: 'Create an arrangement, task, reminder, or event record.', security: calendarAccess,
          parameters: [calendarId, targetUserId],
          requestBody: { required: true, content: json(object({
            type: { type: 'string', enum: ['arrangement', 'task', 'reminder', 'holiday'] }, title: { type: 'string', minLength: 1, maxLength: 200 }, description: { type: 'string', maxLength: 4000 }, color: { type: 'string' }, categories: { type: 'array', maxItems: 20, items: { type: 'string' } },
            startsAt: utcDateTime, endsAt: utcDateTime, deadline: utcDateTime, remindAt: utcDateTime, date: { type: 'string', format: 'date' }, internationalName: { type: 'string' }, locationUrl: { type: 'string', format: 'uri' }, status: { type: 'string' },
            attendees: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'string', format: 'email' }, description: 'Required for an arrangement; later batches may increase the total attendee count.' },
            recurrence: { $ref: '#/components/schemas/Recurrence' },
          }, ['type', 'title'])) },
          responses: { 201: response('Event created.', object({ event: { $ref: '#/components/schemas/Event' } }, ['event'])), 400: error('Invalid event. An arrangement needs an end after its start and at least one attendee.'), 403: error('Event creation is not allowed.'), 404: error('Calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/events/{eventId}': {
        get: {
          tags: ['Events'], summary: 'Get one stored event series.', security: calendarAccess,
          parameters: [calendarId, eventId, targetUserId, { name: 'occurrenceId', in: 'query', schema: { type: 'string' }, description: 'Returns the selected occurrence with any persisted exception.' }], responses: { 200: response('Event or occurrence.', object({ event: { $ref: '#/components/schemas/Event' } }, ['event'])), 404: error('Event or calendar unavailable.') },
        },
        patch: {
          tags: ['Events'], summary: 'Update an event without changing its type or calendar. Recurring requests select a series or occurrence scope.', security: calendarAccess,
          parameters: [calendarId, eventId, targetUserId],
          requestBody: { required: true, content: json(object({
            title: { type: 'string', maxLength: 200 }, description: { type: 'string', maxLength: 4000 }, color: { type: 'string' }, categories: { type: 'array', items: { type: 'string' } }, startsAt: utcDateTime, endsAt: utcDateTime, deadline: utcDateTime, remindAt: utcDateTime, locationUrl: { type: 'string', format: 'uri' }, status: { type: 'string' }, recurrence: { $ref: '#/components/schemas/Recurrence' },
            applyTo: { type: 'string', enum: ['series', 'occurrence'], description: 'Required when changing a recurring event.' }, occurrenceId: { type: 'string', description: 'Required when applyTo is occurrence.' },
          })) },
          responses: { 200: response('Event or occurrence updated.', object({ event: { $ref: '#/components/schemas/Event' } }, ['event'])), 400: error('Invalid event update or recurrence scope.'), 403: error('The caller cannot edit this event.'), 404: error('Event or calendar unavailable.') },
        },
        delete: {
          tags: ['Events'], summary: 'Delete an event or selected recurring scope. Admin or owner access is required.', security: calendarAccess,
          parameters: [calendarId, eventId, targetUserId, { name: 'applyTo', in: 'query', schema: { type: 'string', enum: ['series', 'occurrence'] }, description: 'Required for recurring events.' }, { name: 'occurrenceId', in: 'query', schema: { type: 'string' }, description: 'Required for an occurrence-only deletion.' }],
          responses: { 204: response('Event or occurrence deleted.'), 400: error('Invalid recurrence scope.'), 403: error('The caller cannot delete this event.'), 404: error('Event or calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/events/{eventId}/attendees': {
        post: {
          tags: ['Events'], summary: 'Add one to 50 attendees without replacing existing attendees.', security: calendarAccess,
          parameters: [calendarId, eventId],
          requestBody: { required: true, content: json(object({ emails: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'string', format: 'email' } } }, ['emails'])) },
          responses: { 200: response('Attendees added.', object({ event: { $ref: '#/components/schemas/Event' } }, ['event'])), 403: error('The caller cannot manage this event.'), 404: error('Event or calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/events/{eventId}/attendees/{email}': {
        delete: {
          tags: ['Events'], summary: 'Remove an attendee, revoke their invitation, and remove any linked personal event.', security: calendarAccess,
          parameters: [calendarId, eventId, { name: 'email', in: 'path', required: true, schema: { type: 'string', format: 'email' } }],
          responses: { 204: response('Attendee removed.'), 403: error('The caller cannot manage this event.'), 404: error('Attendee, event, or calendar unavailable.') },
        },
      },
      '/api/calendars/{id}/events/{eventId}/invitations': {
        post: {
          tags: ['Events'], summary: 'Send or resend an invitation to a saved attendee. Event creator editor, admin, or owner access is required.', security: sessionOrApiKey,
          parameters: [calendarId, eventId, targetUserId],
          requestBody: { required: true, content: json(object({ email: { type: 'string', format: 'email' } }, ['email'])) },
          responses: { 200: response('Event invitation sent.'), 400: error('Attendee is not saved on this event.'), 403: error('Event creator editor, admin, or owner access and a permitted key scope are required.'), 404: error('Event or calendar unavailable.'), 503: error('Email delivery unavailable.') },
        },
      },
      '/api/event-invitations/preview': {
        post: {
          tags: ['Events'], summary: 'Preview limited event information from a valid invitation token without signing in.',
          requestBody: { required: true, content: json(object({ token: { type: 'string' } }, ['token'])) },
          responses: { 200: response('Limited event information.'), 400: error('Invitation token is invalid, expired, or revoked.') },
        },
      },
      '/api/event-invitations/respond': {
        post: {
          tags: ['Events'], summary: 'Accept or decline an event invitation with the matching signed-in account.', security: session,
          requestBody: { required: true, content: json(object({ token: { type: 'string' }, response: { type: 'string', enum: ['accepted', 'declined'] } }, ['token', 'response'])) },
          responses: { 200: response('Response stored; acceptance creates the linked personal event.'), 400: error('Invitation token is invalid, expired, or belongs to another email.'), 401: error('Authentication required.') },
        },
      },
      '/api/integrations': {
        get: { tags: ['Integrations'], summary: 'List integrations owned by the signed-in user.', security: session, responses: { 200: response('Owned integrations.', object({ integrations: { type: 'array', items: { $ref: '#/components/schemas/Integration' } } }, ['integrations'])), 401: error('Authentication required.') } },
        post: { tags: ['Integrations'], summary: 'Create an integration owned by the signed-in user.', security: session, requestBody: { required: true, content: json(object({ name: { type: 'string', minLength: 1, maxLength: 120 } }, ['name'])) }, responses: { 201: response('Integration created.', object({ integration: { $ref: '#/components/schemas/Integration' } }, ['integration'])), 400: error('Invalid integration.'), 401: error('Authentication required.') } },
      },
      '/api/integrations/{id}': {
        patch: {
          tags: ['Integrations'], summary: 'Rename, disable, or enable an owned integration. Disabling makes all keys unusable.', security: session,
          parameters: [calendarId],
          requestBody: { required: true, content: json(object({ name: { type: 'string', maxLength: 120 }, status: { type: 'string', enum: ['active', 'disabled'] } })) },
          responses: { 200: response('Integration updated.', object({ integration: { $ref: '#/components/schemas/Integration' } }, ['integration'])), 404: error('Integration unavailable.') },
        },
        delete: {
          tags: ['Integrations'], summary: 'Permanently delete an owned integration and all of its keys.', security: session,
          parameters: [calendarId], responses: { 204: response('Integration and keys deleted.'), 404: error('Integration unavailable.') },
        },
      },
      '/api/integrations/{id}/keys': {
        get: {
          tags: ['Integrations'], summary: 'List non-secret API-key metadata.', security: session,
          parameters: [calendarId], responses: { 200: response('Key metadata.', object({ keys: { type: 'array', items: { $ref: '#/components/schemas/ApiKey' } } }, ['keys'])), 404: error('Integration unavailable.') },
        },
        post: {
          tags: ['Integrations'], summary: 'Create an API key and return its raw secret exactly once.', security: session,
          parameters: [calendarId],
          requestBody: { required: true, content: json(object({ label: { type: 'string', minLength: 1, maxLength: 120 }, scopes: { type: 'array', minItems: 1, items: { type: 'string', enum: ['calendar:read', 'calendar:write', 'calendar:delete'] } } }, ['label', 'scopes'])) },
          responses: { 201: response('Key metadata and raw key. Store the secret server-side now.'), 400: error('Invalid key request.'), 404: error('Integration unavailable.') },
        },
      },
      '/api/integrations/{id}/keys/{keyId}': {
        patch: {
          tags: ['Integrations'], summary: 'Revoke or reactivate an API key without changing its secret.', security: session,
          parameters: [calendarId, keyId],
          requestBody: { required: true, content: json(object({ status: { type: 'string', enum: ['active', 'revoked'] } }, ['status'])) },
          responses: { 200: response('Key status updated.', object({ key: { $ref: '#/components/schemas/ApiKey' } }, ['key'])), 404: error('Key or integration unavailable.') },
        },
        delete: {
          tags: ['Integrations'], summary: 'Permanently delete an API key.', security: session,
          parameters: [calendarId, keyId], responses: { 204: response('Key deleted.'), 404: error('Key or integration unavailable.') },
        },
      },
      '/api/integrations/me/pairing-requests': {
        post: {
          tags: ['Integrations'], summary: 'Request a target user\'s explicit consent for an API-key integration.', security: apiKey,
          requestBody: { required: true, content: json(object({ targetUserId: id, scopes: { type: 'array', minItems: 1, items: { type: 'string', enum: ['calendar:read', 'calendar:write', 'calendar:delete'] } }, externalSubject: { type: 'string', maxLength: 256 } }, ['targetUserId', 'scopes'])) },
          responses: { 202: response('Neutral pairing-request response.', object({ request: { $ref: '#/components/schemas/PairingRequest' } }, ['request'])), 401: error('Invalid API key.'), 403: error('Requested scopes exceed the API key.') },
        },
      },
      '/api/integrations/me/pairing-requests/{id}': {
        get: {
          tags: ['Integrations'], summary: 'Read the status of a pairing request created by the same API-key integration.', security: apiKey,
          parameters: [{ name: 'id', in: 'path', required: true, schema: id }], responses: { 200: response('Pairing request.', { $ref: '#/components/schemas/PairingRequest' }), 401: error('Invalid API key.'), 404: error('Pairing request unavailable.') },
        },
      },
      '/api/me/integration-requests': {
        get: { tags: ['Integrations'], summary: 'List pending integration consent requests for the signed-in user.', security: session, responses: { 200: response('Pending requests.', object({ requests: { type: 'array', items: { $ref: '#/components/schemas/PairingRequest' } } }, ['requests'])), 401: error('Authentication required.') } },
      },
      '/api/me/integration-requests/resolve': {
        post: { tags: ['Integrations'], summary: 'Resolve a verified email-link token to a pending consent request.', security: session, requestBody: { required: true, content: json(object({ token: { type: 'string' } }, ['token'])) }, responses: { 200: response('Pending request details.', { $ref: '#/components/schemas/PairingRequest' }), 400: error('Token is invalid or expired.'), 401: error('Authentication required.') } },
      },
      '/api/me/integration-requests/{id}/approve': {
        post: { tags: ['Integrations'], summary: 'Approve a pending integration request and activate its grant.', security: session, parameters: [{ name: 'id', in: 'path', required: true, schema: id }], responses: { 200: response('Active integration grant.', object({ grant: { $ref: '#/components/schemas/IntegrationGrant' } }, ['grant'])), 400: error('Request is invalid or expired.'), 401: error('Authentication required.') } },
      },
      '/api/me/integration-requests/{id}/reject': {
        post: { tags: ['Integrations'], summary: 'Reject a pending integration request.', security: session, parameters: [{ name: 'id', in: 'path', required: true, schema: id }], responses: { 204: response('Request rejected.'), 400: error('Request is invalid or expired.'), 401: error('Authentication required.') } },
      },
      '/api/me/integration-grants': {
        get: { tags: ['Integrations'], summary: 'List the current user\'s integration grants.', security: session, responses: { 200: response('Integration grants.', object({ grants: { type: 'array', items: { $ref: '#/components/schemas/IntegrationGrant' } } }, ['grants'])), 401: error('Authentication required.') } },
      },
      '/api/me/integration-grants/{id}': {
        delete: { tags: ['Integrations'], summary: 'Revoke an integration grant immediately.', security: session, parameters: [{ name: 'id', in: 'path', required: true, schema: id }], responses: { 204: response('Grant revoked.'), 401: error('Authentication required.'), 404: error('Grant unavailable.') } },
      },
    },
  },
  apis: [],
};

module.exports = options.definition;
