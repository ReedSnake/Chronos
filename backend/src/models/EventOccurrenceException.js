const { Schema, model } = require('mongoose');

const attendeeSchema = new Schema({
  email: { type: String, required: true, trim: true, lowercase: true },
  inviteStatus: { type: String, enum: ['pending', 'accepted', 'declined'] },
}, { _id: false });

const overrideSchema = new Schema({
  title: { type: String, trim: true, minlength: 1, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 4000 },
  color: { type: String, trim: true, uppercase: true, match: /^#[0-9A-F]{6}$/ },
  startsAt: { type: Date },
  endsAt: { type: Date },
  locationUrl: { type: String, trim: true, maxlength: 2000 },
  status: { type: String, enum: ['scheduled', 'canceled', 'todo', 'in_progress', 'done'] },
  attendees: { type: [attendeeSchema] },
  categories: { type: [{ type: String, trim: true, lowercase: true, maxlength: 64 }] },
  deadline: { type: Date },
  remindAt: { type: Date },
  date: { type: Date },
  internationalName: { type: String, trim: true, maxlength: 200 },
}, { _id: false, strict: 'throw' });

const schema = new Schema({
  calendarId: {
    type: Schema.Types.ObjectId,
    ref: 'Calendar',
    required: true,
    immutable: true,
  },
  eventId: {
    type: Schema.Types.ObjectId,
    ref: 'Event',
    required: true,
    immutable: true,
  },
  originalStartAt: { type: Date, required: true, immutable: true },
  isCancelled: { type: Boolean, default: false, required: true },
  overrides: { type: overrideSchema, default: () => ({}) },
}, { collection: 'event_occurrence_exceptions', timestamps: true });

schema.index({ eventId: 1, originalStartAt: 1 }, { unique: true });
schema.index({ calendarId: 1, 'overrides.startsAt': 1 });
schema.index({ calendarId: 1, 'overrides.deadline': 1 });
schema.index({ calendarId: 1, 'overrides.remindAt': 1 });
schema.index({ calendarId: 1, 'overrides.date': 1 });

module.exports = model('EventOccurrenceException', schema);
