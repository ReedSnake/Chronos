const { getApiTarget } = require('../services/calendarApiAccessService');
const eventService = require('../services/eventService');
const { validateCalendarId } = require('../validators/calendarValidators');
const {
  validateEventCreate,
  validateEventUpdate,
  validateEventOccurrenceUpdate,
  validateEventId,
  validateOccurrenceId,
  validateEventMutationScope,
  validateEventFilters,
} = require('../validators/eventValidators');

async function target(req, scope) {
  return await getApiTarget(req, scope) || req.authUser._id;
}

async function list(req, res) {
  const filters = validateEventFilters(req.query, { allowTargetUserId: true });
  res.status(200).json(await eventService.listCalendarEvents(
    await target(req, 'calendar:read'), validateCalendarId(req.params.id), filters,
  ));
}

async function get(req, res) {
  const eventId = validateEventId(req.params.eventId);
  res.status(200).json({ event: await eventService.getCalendarEvent(
    await target(req, 'calendar:read'), validateCalendarId(req.params.id), eventId,
    validateOccurrenceId(req.query.occurrenceId, eventId),
  ) });
}

async function create(req, res) {
  const values = validateEventCreate(req.body);
  res.status(201).json({ event: await eventService.createCalendarEvent(
    await target(req, 'calendar:write'), validateCalendarId(req.params.id), values,
  ) });
}

async function update(req, res) {
  const eventId = validateEventId(req.params.eventId);
  const { values, applyTo, occurrence } = validateEventMutationScope(req.body, eventId);
  res.status(200).json({ event: await eventService.updateCalendarEvent(
    await target(req, 'calendar:write'), validateCalendarId(req.params.id), eventId,
    (type) => occurrence
      ? validateEventOccurrenceUpdate(values, type)
      : validateEventUpdate(values, type),
    occurrence,
    applyTo,
  ) });
}

async function remove(req, res) {
  const eventId = validateEventId(req.params.eventId);
  const { applyTo, occurrence } = validateEventMutationScope(req.query, eventId);
  await eventService.deleteCalendarEvent(
    await target(req, 'calendar:write'), validateCalendarId(req.params.id), eventId,
    occurrence, applyTo,
  );
  res.status(204).end();
}

async function listShared(req, res) {
  res.status(200).json(await eventService.listSharedCalendarEvents(
    req.calendarShareLink, validateEventFilters(req.query),
  ));
}

async function downloadAttachment(req,res) {
  const file=await eventService.getEventAttachment(await target(req,'calendar:read'),validateCalendarId(req.params.id),validateEventId(req.params.eventId),req.params.attachmentId);
  res.set('Cache-Control','private, no-store');
  res.set('X-Content-Type-Options','nosniff');
  res.attachment(file.name);
  res.type('application/octet-stream').send(file.bytes);
}
module.exports = { list, get, create, update, remove, listShared, downloadAttachment };
