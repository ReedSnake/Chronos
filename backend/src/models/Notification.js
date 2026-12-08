const { Schema, model } = require('mongoose');

const schema = new Schema({
  _id: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['created', 'updated', 'deleted', 'canceled', 'timeCome', 'system'], required: true },
  targetType: { type: String, enum: ['event', 'calendar', 'reminder', 'recurringEvent', null], default: null },
  targetId: { type: Schema.Types.ObjectId, default: null },
  title: { type: String, required: true },
  message: { type: String, default: '' },
  eventAt: { type: Date, default: null },
  dueAt: { type: Date, required: true },
  read: { type: Boolean, default: false },
}, { collection: 'notifications', versionKey: false });

schema.index({ userId: 1, dueAt: -1 });
schema.index({ userId: 1, read: 1 });

module.exports = model('Notification', schema);
