import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { applicationContainer } from '../app/applicationContainer';
import { PageTemplate } from '../components/layout/PageTemplate';
import { TablerIcon as Icon } from '../components/layout/TablerIcon';
import { useAuth } from '../features/auth/AuthContext';
import { useLocale } from '../i18n/LocaleProvider';
import { getLocalizedApiError } from '../i18n/apiErrors';
import { CalendarCollaborationPanel } from '../features/calendars/CalendarCollaborationPanel';
import { CalendarForm } from '../features/calendars/CalendarForm';
import { EventDialog } from '../features/events/EventDialog';
import { canDeleteCalendar, canLeaveCalendar } from '../features/calendars/calendarPermissions';
import '../features/calendars/calendar-management.css';

const service = applicationContainer.calendarService;
const safeColor = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#F5BC5A';
const canManage = calendar => !calendar.isHolidayCalendar && ['owner', 'admin'].includes(calendar.role);
const canEdit = calendar => !calendar.isHolidayCalendar && ['owner', 'admin', 'editor'].includes(calendar.role);
const defaultDraft = () => ({ name: '', description: '', color: '#F5BC5A', defaultView: 'month', defaultEventDurationMinutes: 60 });
const editDraft = calendar => ({ name: calendar.name, description: calendar.description || '', color: safeColor(calendar.color), defaultView: calendar.defaultView || 'month', defaultEventDurationMinutes: calendar.defaultEventDurationMinutes || 60, isArchived: !!calendar.isArchived });

function calendarRoleLabel(t, role) {
  const key = 'calendarRoles.' + role;
  const translated = t(key);
  return translated === key ? role : translated;
}

export function CalendarsPage() {
  const { status } = useAuth();
  const { localizedPath, t, locale } = useLocale();

  const [calendars, setCalendars] = useState([]);
  const [filter, setFilter] = useState('all');
  const [modal, setModal] = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [leavingId, setLeavingId] = useState(null);
  const [leaveError, setLeaveError] = useState('');
  const [draft, setDraft] = useState(defaultDraft);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const selected = calendars.find(c => c.id === modal?.id);
  const leavingCalendar = calendars.find(c => c.id === leavingId);
  const createMode = modal?.section === 'create';

  async function loadCalendars() {
    setLoading(true); setError('');
    try { const result = await service.list(); setCalendars(result.calendars); }
    catch (err) { setError(getLocalizedApiError(err, t, 'calendars.loadError')); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    if (status === 'authenticated') void loadCalendars();
    else if (status !== 'loading') setLoading(false);
  }, [status]);

  function openCreate() {
    setModalError(''); setConfirmingDelete(false); setDraft(defaultDraft()); setModal({ section: 'create' });
  }
  function openManage(calendar, section) {
    if (lock.current || (section === 'settings' ? !canEdit(calendar) : !canManage(calendar))) return;
    setModalError(''); setConfirmingDelete(false); setDraft(editDraft(calendar)); setModal({ id: calendar.id, section });
  }
  function close() { if (!lock.current) { setModal(null); setModalError(''); setConfirmingDelete(false); } }
  function switchSection(section) {
    if (lock.current || !selected || (section === 'settings' ? !canEdit(selected) : !canManage(selected))) return;
    setModalError(''); setConfirmingDelete(false); setModal(old => ({ ...old, section }));
  }
  async function save(event) {
    event.preventDefault();
    if (lock.current || confirmingDelete || (!createMode && (!selected || !canEdit(selected)))) return;
    lock.current = true; setBusy(true); setModalError('');
    const values = { ...draft, name: draft.name.trim() };
    if (!values.name) { lock.current = false; setBusy(false); return; }
    if (createMode || selected.isMain) delete values.isArchived;
    if (!createMode && !canManage(selected)) delete values.isArchived;
    try {
      if (createMode) {
        const result = await service.create(values);
        setCalendars(old => [result.calendar, ...old]);
         setFilter('all');
      } else {
        const result = await service.update(selected.id, values);
        setCalendars(old => old.map(c => c.id === selected.id ? result.calendar : c));
      }
      setModal(null);
    } catch (err) { setModalError(getLocalizedApiError(err, t, createMode ? 'calendars.createError' : 'calendars.updateError')); }
    finally { lock.current = false; setBusy(false); }
  }
  async function toggleHolidayCalendar(calendar) {
    if (lock.current || !calendar.isHolidayCalendar) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const result = await service.update(calendar.id, { isArchived: !calendar.isArchived });
      setCalendars(old => old.map(c => c.id === calendar.id ? result.calendar : c));
    } catch (err) { setError(getLocalizedApiError(err, t, 'calendars.updateError')); }
    finally { lock.current = false; setBusy(false); }
  }
  function cancelDelete() {
    if (lock.current) return;
    setConfirmingDelete(false); setModalError('');
  }
  async function removeCalendar(calendar) {
    if (lock.current || !confirmingDelete || !canDeleteCalendar(calendar)) return;
    lock.current = true; setBusy(true); setModalError('');
    try { await service.remove(calendar.id); setCalendars(old => old.filter(c => c.id !== calendar.id)); setConfirmingDelete(false); setModal(null); }
    catch (err) { setModalError(getLocalizedApiError(err, t, 'calendars.deleteError')); }
    finally { lock.current = false; setBusy(false); }
  }

  function openLeave(calendar) {
    if (lock.current || !canLeaveCalendar(calendar)) return;
    setLeaveError(''); setLeavingId(calendar.id);
  }
  function cancelLeave() {
    if (lock.current) return;
    setLeavingId(null); setLeaveError('');
  }
  async function leaveCalendar(calendar) {
    if (lock.current || leavingId !== calendar.id || !canLeaveCalendar(calendar)) return;
    lock.current = true; setBusy(true); setLeaveError('');
    try {
      await service.leave(calendar.id);
      setCalendars(old => old.filter(c => c.id !== calendar.id));
      setLeavingId(null);
    } catch (err) { setLeaveError(getLocalizedApiError(err, t, 'calendars.leaveError')); }
    finally { lock.current = false; setBusy(false); }
  }

  if (status === 'loading') return <PageTemplate><p role="status">{t('common.loading')}</p></PageTemplate>;
  if (status !== 'authenticated') return <PageTemplate><p>{t('calendars.signInBefore')}<Link to={localizedPath('/login')}>{t('common.signIn')}</Link>{t('calendars.signInAfter')}</p></PageTemplate>;

  const nameOf = c => c.isHolidayCalendar ? t('calendarBasics.holidays') : c.name;
  const sorted = [...calendars].sort((a,b) => Number(!!b.isMain) - Number(!!a.isMain) || Number(!!a.isArchived) - Number(!!b.isArchived) || nameOf(a).localeCompare(nameOf(b), locale));
  const visible = sorted.filter(c => (filter === 'all' || (filter === 'archived' ? c.isArchived : !c.isArchived)));
  const tabs = selected ? [
    ...(canEdit(selected) ? [['settings', 'settings', t('ui.inline.pages.calendarsPage.settings-87f8dc')]] : []),
    ...(canManage(selected) ? [['share', 'arrow-up-right', t('ui.inline.pages.calendarsPage.share-links-5314b5')], ['invite', 'user', t('ui.inline.pages.calendarsPage.invitations-059073')], ['members', 'users', t('ui.inline.pages.calendarsPage.members-e5bbfa')]] : []),
  ] : [];

  return <section className="cm-page" aria-busy={loading}>
    <header className="cm-heading"><div><h1>{t('calendars.title')}</h1><p>{t('ui.inline.pages.calendarsPage.manage-your-calendars-and-access-2d4ceb')}</p></div><button type="button" className="cm-primary" disabled={busy} onClick={openCreate}><Icon name="plus" size={19}/>{t('calendars.createTitle')}</button></header>
    <div className="cm-toolbar">
      <div className="cm-filters" role="group" aria-label={t('ui.inline.pages.calendarsPage.calendar-filter-cefc70')}>{[['all', t('ui.inline.pages.calendarsPage.all-484217'), calendars.length], ['active', t('ui.inline.pages.calendarsPage.active-741ec2'), calendars.filter(c => !c.isArchived).length], ['archived', t('ui.inline.pages.calendarsPage.archived-d46676'), calendars.filter(c => c.isArchived).length]].map(([id,label,count]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<small>{loading ? '—' : count}</small></button>)}</div>
    </div>
    {error && <p className="cm-error" role="alert">{error} <button type="button" onClick={loadCalendars}>{t('ui.inline.pages.calendarsPage.retry-21560b')}</button></p>}
    {loading ? <div className="cm-grid" role="status" aria-label={t('common.loading')}>{[0,1,2].map(i => <div className="cm-card cm-skeleton" key={i}><span/><i/><i/></div>)}</div> : <div className="cm-grid">
      {visible.map(calendar => <article className="cm-card" key={calendar.id} style={{ '--calendar-color': safeColor(calendar.color) }}>
        <div className="cm-card-head"><span className="cm-calendar-icon"><Icon name="calendar" size={21}/></span><div className="cm-card-title"><h2>{nameOf(calendar)}</h2><p>{calendarRoleLabel(t, calendar.role)}</p></div>{canEdit(calendar) && <button type="button" className="cm-icon-button" onClick={() => openManage(calendar, 'settings')} aria-label={t('calendars.editTitle') + ': ' + nameOf(calendar)}><Icon name="settings" size={18}/></button>}</div>
        {(calendar.isMain||calendar.isArchived)&&<div className="cm-badges">{calendar.isMain&&<span className="cm-main-badge">{t('calendarBasics.main')}</span>}{calendar.isArchived&&<span>{t('calendars.archived')}</span>}</div>}
        {calendar.description && <p className="cm-description">{calendar.description}</p>}
        {calendar.isHolidayCalendar && <p className="cm-description">{t('calendarBasics.holidayNote')} · {calendar.countryCode}</p>}
        {calendar.countryCode&&<div className="cm-card-meta"><span>{calendar.countryCode}</span></div>}
        <div className="cm-card-actions">{!(calendar.isHolidayCalendar && calendar.isArchived) && <Link className="cm-open" to={localizedPath('/calendars/view/' + calendar.id)}>{t('chronosUx.openCalendar')}<Icon name="arrow-up-right" size={16}/></Link>}
          {calendar.isHolidayCalendar && <button type="button" className={calendar.isArchived ? 'cm-secondary cm-holiday-activate' : 'cm-secondary'} disabled={busy} onClick={() => toggleHolidayCalendar(calendar)}><Icon name={calendar.isArchived ? 'eye' : 'eye-off'} size={16}/>{t(calendar.isArchived ? 'calendarBasics.activateHolidays' : 'calendarBasics.hideHolidays')}</button>}
          {canManage(calendar) && <button type="button" className="cm-secondary" onClick={() => openManage(calendar, 'members')}><Icon name="users" size={16}/>{t('ui.inline.pages.calendarsPage.access-aa7d67')}</button>}
          {canLeaveCalendar(calendar) && <button type="button" className="cm-secondary cm-leave-button" disabled={busy} onClick={() => openLeave(calendar)}><Icon name="logout" size={16}/>{t('calendars.leave')}</button>}
        </div>
      </article>)}
      {!visible.length && <div className="cm-empty"><span className="cm-calendar-icon"><Icon name="calendar" size={26}/></span><p>{calendars.length ? (t('ui.inline.pages.calendarsPage.no-calendars-match-these-filters-e551c2')) : t('calendars.empty')}</p><button type="button" className="cm-secondary" onClick={calendars.length ? () => {  setFilter('all'); } : openCreate}>{calendars.length ? (t('ui.inline.pages.calendarsPage.reset-filters-23b4fc')) : t('calendars.createTitle')}</button></div>}
    </div>}
    {modal && (createMode || selected) && <EventDialog label={createMode ? t('calendars.createTitle') : nameOf(selected)} onClose={close} busy={busy}>
      <div className={'cm-dialog'+(createMode?' cm-create-dialog':'')} style={{ '--calendar-color': safeColor(createMode ? draft.color : selected.color) }}>
        <header className="cm-modal-header"><div><h2>{createMode ? (t('ui.inline.pages.calendarsPage.new-calendar-be64b9')) : (t('ui.inline.pages.calendarsPage.manage-calendar-174a92'))}</h2>{!createMode && <p>{calendarRoleLabel(t, selected.role)}</p>}</div><button type="button" className="cm-icon-button" disabled={busy} onClick={close} aria-label={t('calendarView.event.cancel')}><Icon name="x" size={20}/></button></header>
        {!createMode && <nav className="cm-tabs" aria-label={t('ui.inline.pages.calendarsPage.calendar-management-618ce8')}>{tabs.map(([id,icon,label]) => <button key={id} type="button" aria-pressed={modal.section === id} disabled={busy} onClick={() => switchSection(id)}><Icon name={icon} size={15}/>{label}</button>)}</nav>}
        {modalError && !confirmingDelete && <p className="cm-error" role="alert">{modalError}</p>}
        {(createMode || modal.section === 'settings' && !selected.isHolidayCalendar) && <CalendarForm draft={draft} setDraft={setDraft} calendar={selected} busy={busy} onSave={save} onClose={close} onDelete={!createMode && canDeleteCalendar(selected) ? () => { setModalError(''); setConfirmingDelete(true); } : undefined}/>}
        {!createMode && canManage(selected) && <div className="cm-collaboration" hidden={modal.section === 'settings'}><CalendarCollaborationPanel key={selected.id} calendar={selected} section={modal.section}/></div>}
      </div>
    </EventDialog>}
    {leavingCalendar && canLeaveCalendar(leavingCalendar) && <EventDialog className="event-dialog cm-delete-dialog" label={t('calendars.confirmLeave', { name: nameOf(leavingCalendar) })} onClose={cancelLeave} busy={busy}>
      <section className="cm-delete-confirm" aria-labelledby="calendar-leave-title">
        <span className="cm-delete-icon" aria-hidden="true"><Icon name="logout" size={20}/></span>
        <div><h3 id="calendar-leave-title">{t('calendars.confirmLeave', { name: nameOf(leavingCalendar) })}</h3><p>{t('calendars.leaveWarning')}</p></div>
        {leaveError && <p className="cm-error" role="alert">{leaveError}</p>}
        <div className="cm-delete-actions"><button type="button" autoFocus disabled={busy} onClick={cancelLeave}>{t('calendarView.event.cancel')}</button><button type="button" className="cm-delete-confirm-button" disabled={busy} onClick={() => void leaveCalendar(leavingCalendar)}>{busy ? t('common.loading') : t('calendars.leave')}</button></div>
      </section>
    </EventDialog>}
    {modal && selected && confirmingDelete && canDeleteCalendar(selected) && <EventDialog className="event-dialog cm-delete-dialog" label={t('calendars.confirmDelete', { name: nameOf(selected) })} onClose={cancelDelete} busy={busy}>
      <section className="cm-delete-confirm" aria-labelledby="calendar-delete-title">
        <span className="cm-delete-icon" aria-hidden="true"><Icon name="trash" size={20}/></span>
        <div><h3 id="calendar-delete-title">{t('calendars.confirmDelete', { name: nameOf(selected) })}</h3><p>{t('calendars.deleteWarning')}</p></div>
        {modalError && <p className="cm-error" role="alert">{modalError}</p>}
        <div className="cm-delete-actions"><button type="button" autoFocus disabled={busy} onClick={cancelDelete}>{t('calendarView.event.cancel')}</button><button type="button" className="cm-delete-confirm-button" disabled={busy} onClick={() => void removeCalendar(selected)}>{t('calendarView.event.delete')}</button></div>
      </section>
    </EventDialog>}
  </section>;
}
