import { confirmAction } from '../ui/confirmAction';
import { useEffect, useState } from 'react';
import { applicationContainer } from '../../app/applicationContainer';
import { getLocalizedApiError } from '../../i18n/apiErrors';

const DEFAULT_LINK_SETTINGS = Object.freeze({ expiresInMinutes: null });
const DEFAULT_INVITATION_SETTINGS = Object.freeze({ role: 'viewer', emails: '', expiresInMinutes: 43200 });
const DEFAULT_MEMBER_SETTINGS = Object.freeze({ email: '', role: 'viewer' });

function parseInvitationEmails(value) {
  return value.split(/[\s,;]+/).map((email) => email.trim()).filter(Boolean);
}

export function useCalendarCollaboration(calendar, t) {
  const canManageAdminRole = calendar.role === 'owner';
  const [shareSettings, setShareSettings] = useState({});
  const [inviteSettings, setInviteSettings] = useState({});
  const [shareLinks, setShareLinks] = useState({});
  const [invitations, setInvitations] = useState({});
  const [invitationResults, setInvitationResults] = useState({});
  const [invitingCalendars, setInvitingCalendars] = useState({});
  const [members, setMembers] = useState({});
  const [memberSettings, setMemberSettings] = useState({});
  const [memberRoles, setMemberRoles] = useState({});
  const [shareUrl, setShareUrl] = useState('');
  const [invitationUrl, setInvitationUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const pendingCalendarIds = Object.entries(invitationResults)
      .filter(([, items]) => items.some((item) => item.status === 'queued'))
      .map(([calendarId]) => calendarId);
    if (!pendingCalendarIds.length) return undefined;

    const timer = window.setInterval(() => {
      for (const calendarId of pendingCalendarIds) {
        void applicationContainer.calendarService.listInvitations(calendarId)
          .then(({ invitations: latest }) => {
            const byId = new Map(latest.map((item) => [item.id, item]));
            setInvitations((current) => ({ ...current, [calendarId]: latest }));
            setInvitationResults((current) => {
              const previous = current[calendarId] || [];
              let changed = false;
              const updated = previous.map((item) => {
                if (item.status !== 'queued' || !item.invitation?.id) return item;
                const invitation = byId.get(item.invitation.id);
                let nextStatus = 'queued';
                if (!invitation || invitation.deliveryStatus === 'failed') {
                  nextStatus = 'failed';
                } else if (invitation.status === 'revoked') {
                  nextStatus = 'cancelled';
                } else if (invitation.deliveryStatus === 'sent' || invitation.status === 'accepted') {
                  nextStatus = 'sent';
                }
                if (nextStatus === item.status) return item;
                changed = true;
                return { ...item, status: nextStatus };
              });
              return changed ? { ...current, [calendarId]: updated } : current;
            });
          })
          .catch(() => { /* Keep polling; a transient network failure is not a delivery failure. */ });
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [invitationResults]);

  async function createShareLink(calendarId) {
    const settings = shareSettings[calendarId] || DEFAULT_LINK_SETTINGS;
    setError('');
    setShareUrl('');
    try {
      const result = await applicationContainer.calendarService.createShareLink(calendarId, settings);
      setShareUrl(result.shareUrl);
      setShareLinks((current) => ({ ...current, [calendarId]: [result.link, ...(current[calendarId] || [])] }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.shareError'));
    }
  }

  async function loadShareLinks(calendarId) {
    try {
      const result = await applicationContainer.calendarService.listShareLinks(calendarId);
      setShareLinks((current) => ({ ...current, [calendarId]: result.links }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.shareError'));
    }
  }

  async function revokeShareLink(calendarId, linkId) {
    if (!await confirmAction(t('calendars.confirmRevokeShare'))) return;
    try {
      await applicationContainer.calendarService.revokeShareLink(calendarId, linkId);
      setShareLinks((current) => ({
        ...current,
        [calendarId]: (current[calendarId] || []).map((link) =>
          link.id === linkId
            ? { ...link, status: 'revoked', revokedAt: new Date().toISOString() }
            : link
        ),
      }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.shareError'));
    }
  }

  async function createInvitations(calendarId) {
    const settings = inviteSettings[calendarId] || DEFAULT_INVITATION_SETTINGS;
    const role = canManageAdminRole || settings.role !== 'admin' ? settings.role : 'viewer';
    const emails = parseInvitationEmails(settings.emails);
    if (!emails.length) return;
    if (invitingCalendars[calendarId]) return;
    setInvitingCalendars((current) => ({ ...current, [calendarId]: true }));
    setInvitationUrl('');
    setInvitationResults((current) => ({ ...current, [calendarId]: [] }));
    try {
      if (emails.length === 1) {
        const result = await applicationContainer.calendarService.createInvitation(calendarId, {
          email: emails[0], role, expiresInMinutes: settings.expiresInMinutes,
        });
        setInvitations((current) => ({ ...current, [calendarId]: [result.invitation, ...(current[calendarId] || [])] }));
        setInvitationUrl(result.invitationUrl);
        setInvitationResults((current) => ({ ...current, [calendarId]: [{ email: emails[0], status: 'sent' }] }));
      } else {
        const result = await applicationContainer.calendarService.createBulkInvitations(calendarId, {
          emails, role, expiresInMinutes: settings.expiresInMinutes,
        });
        const sentInvitations = result.results.flatMap((item) => (item.invitation ? [item.invitation] : []));
        setInvitations((current) => ({ ...current, [calendarId]: [...sentInvitations, ...(current[calendarId] || [])] }));
        setInvitationResults((current) => ({ ...current, [calendarId]: result.results }));
      }
      setInviteSettings((current) => ({ ...current, [calendarId]: { ...settings, emails: '' } }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.inviteError'));
    } finally {
      setInvitingCalendars((current) => ({ ...current, [calendarId]: false }));
    }
  }

  async function loadInvitations(calendarId) {
    try {
      const result = await applicationContainer.calendarService.listInvitations(calendarId);
      setInvitations((current) => ({ ...current, [calendarId]: result.invitations }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.inviteError'));
    }
  }

  async function revokeInvitation(calendarId, invitationId) {
    try {
      await applicationContainer.calendarService.revokeInvitation(calendarId, invitationId);
      setInvitations((current) => ({ ...current, [calendarId]: (current[calendarId] || []).filter((invite) => invite.id !== invitationId) }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.inviteError'));
    }
  }

  async function loadMembers(calendarId) {
    try {
      const result = await applicationContainer.calendarService.listMembers(calendarId);
      setMembers((current) => ({ ...current, [calendarId]: result.members }));
      setMemberRoles((current) => ({
        ...current,
        ...Object.fromEntries(result.members.filter((member) => !member.isOwner).map((member) => [member.id, member.role])),
      }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.membersError'));
    }
  }

  async function createMember(calendarId) {
    const settings = memberSettings[calendarId] || DEFAULT_MEMBER_SETTINGS;
    try {
      const role = canManageAdminRole || settings.role !== 'admin' ? settings.role : 'viewer';
      const result = await applicationContainer.calendarService.createMember(calendarId, { ...settings, role });
      setMembers((current) => ({ ...current, [calendarId]: [...(current[calendarId] || []), result.member] }));
      setMemberSettings((current) => ({ ...current, [calendarId]: { ...DEFAULT_MEMBER_SETTINGS } }));
      setMemberRoles((current) => ({ ...current, [result.member.id]: result.member.role }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.membersError'));
    }
  }

  async function updateMember(calendarId, member) {
    const requestedRole = memberRoles[member.id] || member.role;
    const role = canManageAdminRole || requestedRole !== 'admin' ? requestedRole : member.role;
    try {
      const result = await applicationContainer.calendarService.updateMember(calendarId, member.id, { role });
      setMembers((current) => ({
        ...current,
        [calendarId]: (current[calendarId] || []).map((item) => (item.id === member.id ? result.member : item)),
      }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.membersError'));
    }
  }

  async function removeMember(calendarId, member) {
    if (!await confirmAction(t('calendars.confirmRemoveMember', { email: member.email }))) return;
    try {
      await applicationContainer.calendarService.removeMember(calendarId, member.id);
      setMembers((current) => ({
        ...current,
        [calendarId]: (current[calendarId] || []).filter((item) => item.id !== member.id),
      }));
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'calendars.membersError'));
    }
  }

  const share = shareSettings[calendar.id] || DEFAULT_LINK_SETTINGS;
  const invite = inviteSettings[calendar.id] || DEFAULT_INVITATION_SETTINGS;
  const inviteRole = canManageAdminRole || invite.role !== 'admin' ? invite.role : 'viewer';
  const memberSettingsForCalendar = memberSettings[calendar.id] || DEFAULT_MEMBER_SETTINGS;
  const memberCreationRole = canManageAdminRole || memberSettingsForCalendar.role !== 'admin'
    ? memberSettingsForCalendar.role
    : 'viewer';

  return { canManageAdminRole, share, invite, inviteRole, memberSettingsForCalendar, memberCreationRole, shareUrl, invitationUrl, error, shareLinks, invitations, invitationResults, invitingCalendars, members, memberRoles, setShareSettings, setInviteSettings, setMemberSettings, setMemberRoles, createShareLink, loadShareLinks, revokeShareLink, createInvitations, loadInvitations, revokeInvitation, loadMembers, createMember, updateMember, removeMember };
}
