const User = require('../models/User');
const CalendarMember = require('../models/CalendarMember');
const CalendarInvitation = require('../models/CalendarInvitation');
const AppError = require('../utils/AppError');
const { getUserCalendarAccess, deleteCalendarForUser } = require('./calendarService');
const { canManageCalendarAdminRole } = require('../constants/calendarRoles');

function assertCanManageAdminRole(actorRole) {
  if (!canManageCalendarAdminRole(actorRole)) {
    throw new AppError('Only the calendar owner can manage admin roles', 403, 'CALENDAR_ADMIN_ROLE_FORBIDDEN');
  }
}

function memberResponse(member, user) {
  return {
    id: String(member._id),
    userId: String(member.userId?._id || member.userId),
    name: user?.name || null,
    email: user?.email || null,
    role: member.role,
    isOwner: false,
    addedAt: member.createdAt || null,
  };
}

function ownerResponse(calendar, owner) {
  return {
    id: null,
    userId: String(calendar.ownerUserId),
    name: owner?.name || null,
    email: owner?.email || null,
    role: 'owner',
    isOwner: true,
    addedAt: calendar.createdAt || null,
  };
}

async function listCalendarMembers(actorUserId, calendarId) {
  const { calendar } = await getUserCalendarAccess(actorUserId, calendarId, 'admin');
  const [owner, members] = await Promise.all([
    User.findById(calendar.ownerUserId).select('name email'),
    CalendarMember.find({ calendarId }).populate('userId', 'name email').sort({ createdAt: 1, _id: 1 }),
  ]);
  return [
    ownerResponse(calendar, owner),
    ...members.map((member) => memberResponse(member, member.userId)),
  ];
}

async function createCalendarMember(actorUserId, calendarId, { email, role }) {
  const { calendar, role: actorRole } = await getUserCalendarAccess(actorUserId, calendarId, 'admin');
  if (role === 'admin') assertCanManageAdminRole(actorRole);
  const user = await User.findOne({ email, emailVerifiedAt: { $ne: null } }).select('name email');
  if (!user) {
    throw new AppError('A verified Chronos account is required. Send an email invitation instead.', 404, 'CALENDAR_MEMBER_USER_NOT_FOUND');
  }
  if (String(calendar.ownerUserId) === String(user._id)) {
    throw new AppError('The calendar owner is already a member', 409, 'CALENDAR_MEMBER_IS_OWNER');
  }
  const existing = await CalendarMember.findOne({ calendarId, userId: user._id });
  if (existing) throw new AppError('User is already a calendar member', 409, 'CALENDAR_MEMBER_EXISTS');
  if (!canManageCalendarAdminRole(actorRole) && await CalendarInvitation.exists({
    calendarId, email, status: 'pending', role: 'admin',
  })) {
    assertCanManageAdminRole(actorRole);
  }

  try {
    const member = await CalendarMember.create({
      calendarId,
      userId: user._id,
      role,
      addedByUserId: actorUserId,
    });
    await CalendarInvitation.updateMany({
      calendarId,
      email,
      status: 'pending',
      ...(canManageCalendarAdminRole(actorRole) ? {} : { role: { $ne: 'admin' } }),
    }, {
      $set: { status: 'revoked', respondedAt: new Date() },
    });
    return memberResponse(member, user);
  } catch (error) {
    if (error?.code === 11000) throw new AppError('User is already a calendar member', 409, 'CALENDAR_MEMBER_EXISTS');
    throw error;
  }
}

async function updateCalendarMember(actorUserId, calendarId, memberId, { role }) {
  const { calendar, role: actorRole } = await getUserCalendarAccess(actorUserId, calendarId, 'admin');
  const member = await CalendarMember.findOne({ _id: memberId, calendarId });
  if (!member) throw new AppError('Calendar member not found', 404, 'CALENDAR_MEMBER_NOT_FOUND');
  if (String(member.userId) === String(calendar.ownerUserId)) {
    throw new AppError('The calendar owner role cannot be changed', 403, 'CALENDAR_OWNER_ROLE_FORBIDDEN');
  }
  if (member.role === 'admin' || role === 'admin') assertCanManageAdminRole(actorRole);
  const updated = await CalendarMember.findOneAndUpdate(
    {
      _id: memberId,
      calendarId,
      ...(canManageCalendarAdminRole(actorRole) ? {} : { role: { $ne: 'admin' } }),
    },
    { $set: { role } },
    { new: true, runValidators: true },
  );
  if (!updated) {
    const current = await CalendarMember.findOne({ _id: memberId, calendarId });
    if (!current) throw new AppError('Calendar member not found', 404, 'CALENDAR_MEMBER_NOT_FOUND');
    if (current.role === 'admin') assertCanManageAdminRole(actorRole);
    throw new AppError('Calendar member changed while it was being updated', 409, 'CALENDAR_MEMBER_UPDATE_CONFLICT');
  }
  const user = await User.findById(updated.userId).select('name email');
  return memberResponse(updated, user);
}

async function removeCalendarMember(actorUserId, calendarId, memberId) {
  const { calendar, role: actorRole } = await getUserCalendarAccess(actorUserId, calendarId, 'admin');
  const member = await CalendarMember.findOne({ _id: memberId, calendarId });
  if (!member) throw new AppError('Calendar member not found', 404, 'CALENDAR_MEMBER_NOT_FOUND');
  if (String(member.userId) === String(calendar.ownerUserId)) {
    throw new AppError('The calendar owner cannot be removed', 403, 'CALENDAR_OWNER_REMOVE_FORBIDDEN');
  }
  if (member.role === 'admin') assertCanManageAdminRole(actorRole);
  const result = await CalendarMember.deleteOne({
    _id: member._id,
    calendarId,
    ...(canManageCalendarAdminRole(actorRole) ? {} : { role: { $ne: 'admin' } }),
  });
  if (!result.deletedCount) {
    const current = await CalendarMember.findOne({ _id: memberId, calendarId });
    if (!current) throw new AppError('Calendar member not found', 404, 'CALENDAR_MEMBER_NOT_FOUND');
    if (current.role === 'admin') assertCanManageAdminRole(actorRole);
    throw new AppError('Calendar member changed while it was being removed', 409, 'CALENDAR_MEMBER_REMOVE_CONFLICT');
  }
}

async function leaveCalendar(actorUserId, calendarId) {
  const { calendar, role } = await getUserCalendarAccess(actorUserId, calendarId);
  if (calendar.isHolidayCalendar) {
    throw new AppError('National holidays are read-only', 403, 'HOLIDAY_CALENDAR_READ_ONLY');
  }
  // Preserve the documented owner-departure rule and its main-calendar protection.
  if (role === 'owner') return deleteCalendarForUser(actorUserId, calendarId);

  // The authenticated user's membership is the only record removed, regardless of role.
  const result = await CalendarMember.deleteOne({ calendarId, userId: actorUserId });
  if (!result.deletedCount) {
    throw new AppError('Calendar member not found', 404, 'CALENDAR_MEMBER_NOT_FOUND');
  }
}

module.exports = {
  leaveCalendar,
  createCalendarMember,
  listCalendarMembers,
  removeCalendarMember,
  updateCalendarMember,
};
