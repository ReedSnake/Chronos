const { Schema, model } = require('mongoose');

const calendarSchema = new Schema({
  ownerUserId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required() { return !this.isHolidayCalendar; },
    immutable: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 120,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: '',
  },
  color: {
    type: String,
    trim: true,
    uppercase: true,
    match: /^#[0-9A-F]{6}$/,
    default: '#3B82F6',
  },
  isMain: {
    type: Boolean,
    default: false,
  },
  isHolidayCalendar: { type: Boolean, default: false, immutable: true },
  countryCode: {
    type: String,
    trim: true,
    uppercase: true,
    match: /^[A-Z]{2}$/,
    default: null,
  },
  defaultView: {
    type: String,
    enum: ['month', 'agenda'],
    default: 'month',
  },
  isArchived: {
    type: Boolean,
    default: false,
    index: true,
  },
  defaultEventDurationMinutes: {
    type: Number,
    min: 5,
    max: 1440,
    default: 60,
  },
}, {
  collection: 'calendars',
  timestamps: true,
});

// The different compound key patterns avoid colliding with legacy indexes
// that used the same ownerUserId-only index name for different options.
calendarSchema.index({ ownerUserId: 1, updatedAt: -1 });
// One automatic main calendar per user.
calendarSchema.index(
  { ownerUserId: 1, isMain: 1 },
  { unique: true, partialFilterExpression: { isMain: true } },
);

calendarSchema.index(
  { countryCode: 1 },
  { unique: true, partialFilterExpression: { isHolidayCalendar: true } },
);

calendarSchema.pre('validate', function validateCalendar() {
  if (this.isHolidayCalendar && (this.ownerUserId || !this.countryCode || this.isMain)) {
    this.invalidate('isHolidayCalendar', 'A holiday calendar must be a country-scoped system calendar without an owner');
  }
  if (!this.isHolidayCalendar && !this.ownerUserId) {
    this.invalidate('ownerUserId', 'An ordinary calendar requires an owner');
  }
  if (this.isMain && (this.isArchived || this.isHolidayCalendar)) {
    this.invalidate('isMain', 'The main calendar must be visible and personal');
  }
});

module.exports = model('Calendar', calendarSchema);
