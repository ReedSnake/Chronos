# Chronos product and API specification

Status: canonical target contract.

This document is the single source of truth for Chronos product behavior and its public API contract. It replaces the former separate calendar, event, integration, and data-policy documents. Operational setup remains in [operations.md](operations.md).

## 1. Purpose and system structure

Chronos is a calendar service for company employees. Its primary purpose is to create, organize, share, and attend meetings. The application also exposes a restricted API so external services, such as a video-conferencing provider, can work on behalf of a consenting Chronos user.

The system has four parts:

| Part | Responsibility |
| --- | --- |
| `frontend/` | Browser application. It authenticates through the session API, renders all times in the user's display preference, and keeps short-lived invitation navigation state in the active browser session. |
| `backend/` | HTTP API, authorization, validation, business rules, email delivery, and external-service API-key verification. |
| MongoDB | Persistent application data: users, calendars, access records, events, invitations, integrations, and grants. |
| External services | Independent applications that store and use their own API key server-side. Chronos does not implement those applications. |

There is only one global account type: a Chronos user. `owner`, `admin`, `editor`, and `viewer` are permissions on an individual calendar, not global user roles.

## 2. Canonical resources and ownership

| Resource | Owner or source | Key rule |
| --- | --- | --- |
| User | The account holder | Owns personal data, integrations, API keys, and owned calendars. |
| Personal calendar | One per user | Created automatically with the account. It can be renamed but never duplicated or deleted through calendar operations. |
| Ordinary calendar | One owning user | The owner may share it with people, links, and permitted integrations. |
| Country holiday calendar | System-managed country resource | Created once when first needed for a country; it is reused by users whose selected country matches it. |
| Calendar membership | A user and a calendar | Identity-bound, persistent access with a calendar role. |
| Calendar email invitation | A calendar and an email address | One-day, email-bound invitation that becomes membership only after acceptance by the matching account. |
| Calendar share link | A calendar and a bearer token | View-only access without an account, email binding, or membership record. |
| Event | A calendar | Has a creator, type, time data, optional recurrence, and zero or more attendees according to its type. |
| Event invitation / attendance | An event and an attendee email or account | A confirmed attendee receives a linked copy in their personal calendar. |
| Integration | One owning user or company account | A named external application identity. |
| API key | One integration | Server-side bearer credential with limited scopes; the raw secret is shown only at creation. |
| Integration access grant | Integration and target user | Explicit consent allowing that integration to work on behalf of another user. |

## 3. Request conventions

### Authentication methods

Chronos supports three credentials. A route declares which of them it accepts.

| Credential | Header or transport | Intended caller |
| --- | --- | --- |
| Browser session | Secure, HttpOnly session cookie | Chronos frontend and signed-in users. |
| API key | `Authorization: Bearer <api-key>` | External service backend. Never put the key in a URL, browser storage, client-side source code, logs, or telemetry. |
| Calendar share link | `Authorization: CalendarLink <token>` | A person or system using a shared-calendar link. |

An API key is not a user account and never becomes a calendar member. It acts for its integration owner when no target is supplied, or for a target user only after an active grant has been checked on that request.

### Time and localization

- All API timestamps are ISO 8601 UTC instants, for example `2026-12-01T10:00:00Z`.
- Calendar records do not have a time-zone field. Event timestamps remain UTC. A user may select a display time zone; when unset, the frontend uses that client's device time zone. Sending `null` for the profile time-zone preference clears it. Invitation emails display event times in UTC.
- On upgrade, legacy `UTC` profile defaults are cleared so clients can use their device time zone; users who want UTC can select it explicitly again.
- Country is a user-profile setting used to select a holiday calendar. It is not an ordinary-calendar property.
- API identifiers, field names, role names, scopes, statuses, and `errorCode` values are English machine-readable values.
- An error always has a stable `errorCode`. A localized `message` may be returned when available; clients fall back to English when a translation is unavailable.

### Errors and non-disclosure

All failures use a stable shape:

```json
{
  "errorCode": "CALENDAR_NOT_FOUND",
  "message": "Calendar not found."
}
```

`message` is optional. There is no support-ticket or request-ID requirement.

The API must distinguish two authorization outcomes:

- Return `403 ACCESS_DENIED` when the caller is already allowed to know the resource exists but lacks an operation-level permission.
- Return a neutral `404`-style error, such as `CALENDAR_NOT_FOUND` or `EVENT_NOT_FOUND`, when revealing the resource would disclose its existence to an unauthorized caller or integration.

Validation errors return `400 VALIDATION_ERROR`; missing or invalid credentials return `401 AUTHENTICATION_REQUIRED` or `401 INVALID_API_KEY`; expired or invalid bearer links return the corresponding neutral credential error. Rate limits may exist, but their exact thresholds are not part of the current product contract.

## 4. Unified calendar access model

The same resource data and role vocabulary apply to membership, accepted email invitations, and permitted API keys. A public share link is deliberately different: it is always view-only and does not act as a user principal.

| Capability | Viewer | Editor | Admin | Owner |
| --- | --- | --- | --- | --- |
| Read calendar, members, and events | Yes | Yes | Yes | Yes |
| Update ordinary-calendar metadata | No | Yes | Yes | Yes |
| Create events | No | Yes | Yes | Yes |
| Edit an event created by the actor | No | Yes | Yes | Yes |
| Edit or delete another actor's event | No | No | Yes | Yes |
| Add or remove ordinary members | No | No | Yes, except admins | Yes |
| Change ordinary member roles | No | No | Yes, except admin roles | Yes |
| Create, list, and remove calendar invitations | No | No | Yes, except admin-role invitations | Yes |
| Create, list, and remove share links | No | No | Yes | Yes |
| Manage admin principals | No | No | No | Yes |
| Delete the calendar | No | No | No | Yes |

A share link never creates a `CalendarMember`, even if its holder later signs in, and it cannot create or modify any calendar data.

An API key is additionally limited by its scope and by the target user's calendar role. API keys do not manage Chronos accounts, integrations, raw keys, or ownership transfer. The initial API-key scopes are:

| Scope | Allows |
| --- | --- |
| `calendar:read` | Read calendars, members, events, and permitted event details. |
| `calendar:write` | Create and update calendars and events; add event attendees; send event invitations when the target user is an admin or owner, or an editor who created the event. |
| `calendar:delete` | Delete events or calendars only when the target user also has the necessary resource role. |

`calendar:write` includes read capability and `calendar:delete` includes write and read capability. Scopes are request capabilities, not replacements for calendar roles.

## 5. Users, profiles, and account deletion

### Profile visibility

A signed-in user may read another accessible user's name, bio, country, and avatar. Email and display time zone are returned only when both users share a non-holiday calendar (as its owner or a member). The current user receives their own email and settings through the current-user profile endpoints. Passwords, sessions, API keys, invitation tokens, and other secrets are never exposed.

### Country and holiday calendars

Every account receives its personal calendar at account creation. Selecting a country additionally makes that country's holiday calendar visible in `GET /api/calendars`.

- A holiday calendar is created only when a country first needs one and is shared by all users whose current profile country is that country.
- A country holiday calendar has no user owner and is returned with viewer access. Changing a profile country connects the user to that country's existing shared calendar; it does not mutate or transfer a calendar.
- Holiday events are synchronized into MongoDB and are system-managed. Users cannot create, edit, delete, invite attendees to, or share them through ordinary share links.
- Country calendars are country-visible by default: a user with the matching selected country can read them without a separate invitation or link. They are not anonymous public calendars.
- Changing country hides the former country calendar and exposes the new one. The old calendar remains available to other matching users.
- Clearing country hides holiday calendars from that user's list without deleting the country resources.

### Account deletion

`DELETE /api/users/me` removes the account and all data directly owned by or directly attached to it. This includes owned calendars and their dependent events, occurrence exceptions, memberships, invitations, share links, integrations, API keys, grants, pending pairing requests, personal event copies, avatar, notifications, and sessions. For a calendar owned by somebody else, the deleted user is removed rather than causing the other user's calendar to be deleted.

Events that are directly attributable only to the deleted user are removed from shared calendars; unrelated shared-calendar data remains intact.

## 6. Calendar lifecycle

### Calendar types

| Type | Creation | Mutable | Deletable | Shareable |
| --- | --- | --- | --- | --- |
| Personal | Automatic at account creation | Name and allowed preferences | No | Yes, subject to owner rules |
| Ordinary | Any authenticated user or permitted API key | According to calendar role | Owner only | Yes |
| Country holiday | Automatic on first country use | No | No | No ordinary link required or allowed |

`name` is the only required field for an ordinary-calendar creation request. A caller cannot create another personal calendar or set the main-calendar flag manually.

### Membership and leaving

- Everyone with access to a calendar may list its members and their public profile fields.
- Owners and admins may add or remove direct members and change roles below `admin`.
- An admin cannot create, promote, change, remove, or revoke an admin-level principal. Only the owner can manage admins.
- No one can remove the owner. A non-owner may leave a calendar themselves.
- If an owner explicitly leaves, the current rule is to delete that owned calendar and its dependent resources. Ownership transfer is intentionally not defined yet and must be designed before replacing this behavior.

### Email invitations

Calendar invitations are separate from direct membership.

1. An owner or permitted admin sends an invitation with an email and a role.
2. The invitation is valid for exactly 24 hours and is bound to the normalized email address.
3. The recipient may preview the invitation while unauthenticated, register or sign in, then explicitly accept it only through an account with the same verified email.
4. Acceptance creates a direct membership with the invited role.
5. The frontend may retain a link token only during the active browser session for navigation convenience. The server remains the authority for validity and email matching.

Bulk requests contain at most 50 addresses. Duplicate addresses in one request are ignored. Existing members and recipients with active pending invitations are skipped without another email. An expired or removed invitation may be issued again. Owners and admins may remove pending invitations, subject to the rule that an admin cannot manage an admin-level invitation.

### Public share links

Owners and admins can list and create view-only share links and choose their expiry. A share link always has the `viewer` role and may read its calendar, events, attendee email addresses, and invitation statuses. It is intentionally not tied to an account or email and does not create membership.

Removing a share link permanently deletes it; it must stop authorizing requests immediately. Links are bearer credentials and must not be indexed, posted publicly, or stored in browser persistence.

## 7. Events, attendees, and recurrence

### Event types

All four event types are supported.

| Type | Required time data | Additional rule |
| --- | --- | --- |
| `arrangement` | `startsAt`, `endsAt` | `endsAt` must be later than `startsAt`; attendees are required. |
| `task` | `deadline` | Uses a task status such as `todo`, `in_progress`, or `done`. |
| `reminder` | `remindAt` | Represents a one-time reminder. |
| `holiday` | `date`, `internationalName` | System holiday calendars use this type through synchronization; those calendars remain read-only to users. |

Every event has a type, title, calendar, creator, optional description, color, categories, attendees, and recurrence data. An event's `type` and `calendarId` are immutable after creation.

### Event authorization

- An editor can create an event and edit only events created by that editor.
- An admin or owner can edit or delete every event in the calendar.
- A viewer cannot mutate events.
- A permitted API key acts as the granted target user. Its scope and that target user's calendar role are both checked.

### Attendees and event invitations

An arrangement must have attendees. A request may add at most 50 attendee email addresses at once, while the total number of attendees on an event may exceed 50 through later batch additions. Duplicate email addresses are ignored.

An event's creator may send an invitation if they are an editor; calendar owners and admins may send invitations for any event. A permitted API key with `calendar:write` may do the same when acting for an authorized target user.

1. The sender adds an attendee, then sends that attendee's invitation.
2. An unauthenticated recipient can preview limited event information from the invitation link.
3. To accept and receive the event, the recipient signs in or registers with the invited email and accepts the invitation.
4. Acceptance creates a linked copy of the event in the recipient's personal calendar. For a recurring event, the linked copy is a linked recurring series.
5. Removing the attendee, revoking the invitation, deleting the source event, or losing access removes the linked personal-calendar copy.

The invitation token is secret, single-use for a response, time-limited, and stored only as a hash. Event lists must never return it. A valid calendar share link may expose attendee email addresses and invitation statuses so its holder can view an event exactly as it appears in the calendar; it must never expose invitation tokens or other private delivery data.

### Recurrence

Recurring events are defined from their UTC start time and repeat daily, weekly, monthly, or yearly. A recurrence either has no end or has an inclusive UTC end date. A weekly series follows its start weekday; a monthly series follows its start day-of-month, such as the 15th.

When changing or deleting a recurring event, the request explicitly selects one of these scopes:

| `applyTo` value | Behavior |
| --- | --- |
| `occurrence` | Changes or removes only the identified UTC occurrence and creates an exception record. |
| `series` | Changes or removes the full recurring series. |

The occurrence must be identified by its series ID plus UTC occurrence timestamp or a stable occurrence ID. List responses may generate ordinary occurrences dynamically, but exceptions must persist so a single-occurrence change survives future reads.

## 8. Integrations and API keys

### Integration lifecycle

A signed-in user creates integrations and their keys. An integration currently belongs to one owner, such as a company account. It has a name and `active` or `disabled` status.

- Disabling an integration immediately makes all of its keys unusable without deleting them.
- An owner may permanently delete an integration together with all of its API keys.
- One integration may have several keys for separate external services, deployments, or rotation.
- Key metadata includes label, prefix, scopes, status, and timestamps. The raw secret is returned only when the key is created.
- A key may be temporarily revoked and later reactivated by its owner, or permanently deleted. Permanent deletion cannot be reversed.

### Consent for another user

An integration can work with its owner's calendars by default. To work with another Chronos user, it must first receive that user's explicit consent.

1. The external application identifies the Chronos account it wants to connect and sends a pairing request with `targetUserId`, requested scopes, and optionally its own opaque external-user reference.
2. Chronos validates the API key but returns a neutral response that does not disclose whether the target account exists.
3. Chronos sends the target account an email confirmation and shows the pending request after the user signs in.
4. The user approves or rejects it. Approval creates an active integration grant for that exact integration, target user, and scope set.
5. The external service stores the approved Chronos `targetUserId` and supplies it on later calendar or event requests.
6. Every later request verifies the active grant, the API-key scope, and the target user's own calendar permission. Revocation stops future access immediately.

An external system's own user ID is only a correlation value. It never authorizes Chronos access. A missing, revoked, or unauthorized grant must use a neutral response so the external service cannot enumerate Chronos users or resources.

## 9. Endpoint behavior

The following tables define the target request behavior. All mutation bodies are validated; identifiers must be valid resource IDs; fields not documented for a route are rejected.

### System, account, profile, and notifications

| Method and path | Caller | Behavior |
| --- | --- | --- |
| `GET /api/health` | Any caller | Returns backend and database readiness for Docker or monitoring. |
| `GET /api/auth/status` | Any caller | Returns authentication-module availability. |
| `POST /api/auth/register`, `/resend-verification`, `/verify-email`, `/login`, `/logout` | Browser | Existing email-verification and session behavior. Registration provisions the personal calendar. |
| `GET /api/auth/me`, `GET /api/users/me` | Session | Returns the complete current-user profile. |
| `PATCH /api/users/me` | Session | Changes allowed own profile fields, including name and bio. |
| `PUT /api/users/me/country` | Session | Changes or clears country and therefore holiday-calendar visibility. |
| `PATCH /api/users/me/settings` | Session | Changes display-only preferences, including time zone and time format. Set `timeZone` to `null` to follow the client device time zone. This never changes stored UTC event times. |
| `PUT` / `DELETE /api/users/me/avatar` | Session | Replaces or removes the current avatar. |
| `DELETE /api/users/me` | Session | Applies the account-deletion cascade in section 5. |
| `GET /api/users/:id` | Session with permitted visibility | Returns email, name, bio, display time zone, country, and avatar metadata. |
| `GET /api/users/:id/avatar` | Allowed caller | Returns the display avatar when present. |
| `GET /api/notifications` | Session | Returns up to 100 notifications owned by the current user, ordered unread first and then by newest due time, plus an unread count. History remains available after calendar access changes. |
| `PATCH /api/notifications/read-all` | Session | Marks all of the current user's notification records as read. |
| `PATCH /api/notifications/:id/read` | Session | Marks one notification owned by the current user as read. Returns `404 NOTIFICATION_NOT_FOUND` for a missing ID or an ID belonging to another user. |

Notification records have this response shape:

```json
{
  "id": "userId:created:event:eventId:updatedAtMillis",
  "kind": "created",
  "targetType": "event",
  "targetId": "eventId",
  "title": "Planning meeting",
  "message": "Team calendar",
  "eventAt": "2026-12-01T10:00:00Z",
  "dueAt": "2026-12-01T09:00:00Z",
  "read": false
}
```

`kind` is one of `created`, `updated`, `deleted`, `canceled`, `timeCome`, or `system`. `targetType` is `event`, `calendar`, `reminder`, `recurringEvent`, or `null`; `targetId` and `eventAt` may be `null`. A deleted target is retained as notification history with `targetId: null`. Welcome notifications use `kind: "system"`, `targetType: null`, `targetId: null`, and `title: "welcome"`. Event and reminder notifications include the parent calendar name in `message`.

### Calendars, members, invitations, and links

| Method and path | Required access | Behavior |
| --- | --- | --- |
| `GET /api/calendars` | Session or permitted API key | Lists the personal calendar, selected-country holiday calendar, owned ordinary calendars, and calendars where the user is a member. API-key target access requires an active grant. |
| `POST /api/calendars` | Session or `calendar:write` key | Creates an ordinary calendar. `name` is required. The endpoint cannot create personal or holiday calendars. |
| `GET /api/calendars/:id` | Any calendar access | Returns calendar data allowed to the caller's role. |
| `PATCH /api/calendars/:id` | Editor or higher; applicable key scope | Updates ordinary-calendar metadata. Personal calendars retain their protected main status. Holiday calendars reject mutation. |
| `DELETE /api/calendars/:id` | Owner; applicable `calendar:delete` key | Permanently deletes an ordinary calendar and its dependent access records and events; existing notification history is retained with affected `targetId` values cleared. Personal and holiday calendars reject deletion. |
| `GET /api/calendars/:id/members` | Any calendar access | Lists the owner and direct members with permitted public profile fields. |
| `POST /api/calendars/:id/members` | Admin or owner | Adds an existing Chronos user with a non-admin role; owner may also add an admin. |
| `PATCH /api/calendars/:id/members/:memberId` | Admin or owner | Changes a member role, subject to the admin-management restriction. |
| `DELETE /api/calendars/:id/members/:memberId` | Admin or owner | Removes a non-owner member, subject to the admin-management restriction. |
| `DELETE /api/calendars/:id/members/me` | Direct member or owner | Leaves the calendar. A non-owner removes only their membership; an owner triggers calendar deletion under the current rule. |
| `GET /api/calendars/:id/invitations` | Admin or owner | Lists active and historical calendar-invitation metadata without tokens. |
| `POST /api/calendars/:id/invitations` | Admin or owner | Sends one 24-hour email invitation. Admins cannot create an admin invitation. |
| `POST /api/calendars/:id/invitations/bulk` | Admin or owner | Handles up to 50 emails; returns an outcome for every normalized address. |
| `DELETE /api/calendars/:id/invitations/:invitationId` | Admin or owner | Permanently removes a pending invitation, subject to the admin-management restriction. |
| `POST /api/calendar-invitations/remember` | Browser | Optional short-lived link validation for the active browser session; it does not grant membership. |
| `POST /api/calendar-invitations/claim` | Matching signed-in user | Explicitly accepts a valid invitation and creates membership. |
| `GET /api/calendars/:id/share-links` | Admin or owner | Lists share-link metadata, never raw tokens. |
| `POST /api/calendars/:id/share-links` | Admin or owner | Creates a view-only share link with caller-selected expiry and returns its secret URL once. |
| `DELETE /api/calendars/:id/share-links/:linkId` | Admin or owner | Permanently deletes the link and invalidates its credential immediately. |
| `GET /api/calendar-share` | Share link | Reads the linked calendar. The share-link API has no mutation endpoints. |

### Events and event invitations

| Method and path | Required access | Behavior |
| --- | --- | --- |
| `GET /api/calendars/:id/events` | Viewer or higher; `calendar:read` key | Lists filtered, paginated events and recurrence occurrences in UTC. Supports date range (up to 3653 days, approximately ten years), types, categories, page, and limit. |
| `POST /api/calendars/:id/events` | Editor or higher; `calendar:write` key | Creates an event. Arrangement creation rejects an empty attendee set. |
| `GET /api/calendars/:id/events/:eventId` | Viewer or higher; `calendar:read` key | Returns the stored event series, or the selected occurrence and its exception when `occurrenceId` is supplied. |
| `PATCH /api/calendars/:id/events/:eventId` | Event creator editor, admin, or owner; `calendar:write` key | Updates the event without changing its type or calendar. Recurring mutations require `applyTo: series` or `applyTo: occurrence`; occurrence updates also supply `occurrenceId` in the body. |
| `DELETE /api/calendars/:id/events/:eventId` | Admin or owner; `calendar:delete` key | Deletes an event or selected recurrence scope. Recurring mutations require `applyTo`; occurrence deletion also supplies `occurrenceId` in the query. |
| `POST /api/calendars/:id/events/:eventId/attendees` | Event creator editor, admin, or owner | Adds one to 50 attendees without replacing prior attendees. |
| `DELETE /api/calendars/:id/events/:eventId/attendees/:email` | Event creator editor, admin, or owner | Removes an attendee, revokes their invitation, and removes any linked personal-calendar copy. |
| `POST /api/calendars/:id/events/:eventId/invitations` | Event creator editor, admin, or owner; permitted `calendar:write` key | Sends or re-sends an invitation to a saved attendee. |
| `POST /api/event-invitations/preview` | Valid invitation token | Shows limited event information to an unauthenticated recipient. |
| `POST /api/event-invitations/respond` | Matching signed-in recipient and valid token | Accepts or declines; acceptance creates or removes the linked personal event as appropriate. |

### Integrations and grants

| Method and path | Required access | Behavior |
| --- | --- | --- |
| `GET`, `POST /api/integrations` | Session | Lists owned integrations or creates one. |
| `PATCH`, `DELETE /api/integrations/:id` | Owning session | Renames, enables/disables, or permanently deletes an integration with its keys. |
| `GET`, `POST /api/integrations/:id/keys` | Owning session | Lists non-secret metadata or creates a key and returns its raw value once. |
| `PATCH /api/integrations/:id/keys/:keyId` | Owning session | Revokes or reactivates a key without exposing its secret. |
| `DELETE /api/integrations/:id/keys/:keyId` | Owning session | Permanently deletes a key. |
| `POST /api/integrations/me/pairing-requests` | API key | Requests another user's consent with `targetUserId`, requested scopes, and optional external correlation value. Returns a neutral result. |
| `GET /api/integrations/me/pairing-requests/:id` | Same API key | Reads that request's status without exposing unauthorized user data. |
| `GET /api/me/integration-requests` | Target user's session | Lists pending consent requests for the current user. |
| `POST /api/me/integration-requests/resolve` | Target user's session | Resolves a verified email-link token to a pending consent request. |
| `POST /api/me/integration-requests/:id/approve` | Target user's session | Creates or activates the requested grant. |
| `POST /api/me/integration-requests/:id/reject` | Target user's session | Rejects the request permanently. |
| `GET /api/me/integration-grants` | Target user's session | Lists active and historical grants available for the user to review. |
| `DELETE /api/me/integration-grants/:id` | Target user's session | Revokes the grant and stops future integration access. |

## 10. Security and data-retention rules

- Store passwords only as secure hashes.
- Store API keys, share-link tokens, calendar-invitation tokens, pairing tokens, and event-invitation tokens only as secure hashes. Return raw secrets only when their creation flow explicitly requires it.
- Redact `Authorization` headers from all application, proxy, and monitoring logs.
- Validate authorization in backend services, not only in the frontend.
- Calendar deletion removes the calendar and its dependent events, memberships, invitations, and share links.
- Revocation or deletion must immediately stop future use of a credential or grant.
- The product currently has no immutable audit-log or support-ticket system. Operational timestamps are not an audit-retention guarantee.

## 11. Implementation alignment

This is the target contract used to update API documentation. The following implementation work remains before the runtime API can be described as fully conformant:

- **Localized errors:** return a localized user-facing `message` while preserving stable `errorCode` values, and do not require clients to depend on a request ID; current errors return only `errorCode` and `requestId`.
- **Linked attendee events:** create and maintain the attendee's personal-calendar copy after acceptance, and remove or update it when the source event or attendance changes.
- **Pairing-request contract:** replace the email-based request payload with the documented `targetUserId` and optional `externalSubject` fields, and align responses and persistence with that contract.


### Event attachments

All editable event types support an optional `attachments` replacement array on create or update. It contains new files as `{ "name": "...", "data": "<base64>" }` and retained files as `{ "id": "..." }`. Omitting the field preserves existing attachments; an empty array removes all. Up to three files and 5 MiB total decoded bytes are permitted. Supported extensions: JPG/JPEG, PNG, WebP, GIF, PDF, TXT, CSV, ZIP, DOCX, XLSX and PPTX. Attachment metadata is returned with authenticated events; file bytes are never included in event JSON responses. Download through `GET /api/calendars/:id/events/:eventId/attachments/:attachmentId` with calendar read access. Files are served as downloads, not public URLs. Attachments belong to the series for recurring events; occurrence edits cannot change them. Public calendar links do not expose attachment metadata or bytes. Attachments are stored with the parent event and are removed when the event is deleted.
