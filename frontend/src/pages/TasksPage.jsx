import { DateField } from '../components/forms/DateField';
import { useRefreshOnFocus } from '../features/ui/useRefreshOnFocus';
import { overdueTasks } from '../features/events/planningPreferences';
import { SkeletonRows, EmptyState } from '../features/ui/Feedback';
import { useLocalPreference } from '../features/ui/useLocalPreference';
import { Notice,useNotice } from '../features/ui/useNotice';
import { moveEventPatch } from '../features/events/eventQuickModel';
import { TaskCard } from '../features/tasks/TaskCard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { useLocale } from '../i18n/LocaleProvider';
import { applicationContainer } from '../app/applicationContainer';
import { loadDashboard } from '../features/dashboard/dashboardData';
import { EventDialog } from '../features/events/EventDialog';
import { EventEditor } from '../features/events/EventEditor';
import { EventDetails } from '../features/events/EventDetails';
import { CalendarEventActionsProvider } from '../features/events/CalendarEventActions';
import { eventDayKey, fromCalendarInput } from '../features/events/eventForm';
import { getLocalizedApiError } from '../i18n/apiErrors';
import { TablerIcon as Icon } from '../components/layout/TablerIcon';
import { TASK_STATES, taskKey, shiftDate, apiRange, filterTasks, canWriteTask } from '../features/tasks/taskBoardModel';
import { canDeleteCalendarEvent, canEditCalendarEvent } from '../features/calendars/calendarPermissions';
import { useOptimisticTaskStatus } from '../features/tasks/useOptimisticTaskStatus';
import {
  deleteEventRecord,
  inviteEventAttendee,
  loadEventForEditing,
  markInvitationSent,
  persistEvent,
} from '../features/events/eventOperations';
import '../features/tasks/task-board.css';
import { getUserTimeZone } from '../utils/timeZone';

const service = applicationContainer.calendarService;
const emptyData = { calendars: [], events: [], failed: 0 };
const safeColor = color => /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#F5BC5A';

export function TasksPage() {
  const { status, user } = useAuth();
  const { locale, t, localizedPath } = useLocale();
  const zone = getUserTimeZone(user);
  const today = eventDayKey({ startsAt: new Date().toISOString() }, zone);
  const [boardRange, setBoardRange] = useState(() => ({ from: shiftDate(today, -30), to: shiftDate(today, 60) }));
  const [data, setData] = useState(emptyData), [loading, setLoading] = useState(true), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [hidden,setHidden]=useLocalPreference(user?.id?'task-calendars:'+user.id:null,[]);
  const [category,setCategory]=useLocalPreference(user?.id?'task-category:'+user.id:null,'');
  const [statusFilter,setStatusFilter]=useLocalPreference(user?.id?'task-status:'+user.id:null,'');
  const [sort,setSort]=useLocalPreference(user?.id?'task-sort:'+user.id:null,'due');
  const [overdue,setOverdue]=useState(false),[hideDone,setHideDone]=useLocalPreference(user?.id?'task-hide-done:'+user.id:null,false);
  const [bulk,setBulk]=useState(false),[picked,setPicked]=useState([]),[bulkStatus,setBulkStatus]=useState('done'),[bulkDate,setBulkDate]=useState('');
  const [quickTitle,setQuickTitle]=useState('');
  const [notice,notify,dismissNotice]=useNotice();
  const [mode, setMode] = useState(null), [selected, setSelected] = useState(null), [edit, setEdit] = useState(null), [calId, setCalId] = useState(''), [createStatus, setCreateStatus] = useState('todo');
  const [busy, setBusy] = useState(false), [drag, setDrag] = useState(null);
  const lock = useRef(false);
  const applyTaskStatus = useCallback((item, status, calendarId) => {
    const update = event => event.id === item.id && event.calendarId === calendarId
      ? { ...event, status }
      : event;
    setData(old => ({ ...old, events: old.events.map(update) }));
    setSelected(old => old ? update(old) : null);
  }, []);
  const updateTaskStatus = useOptimisticTaskStatus(service, applyTaskStatus);
  const { from, to } = boardRange;
  useRefreshOnFocus(()=>setReload(n=>n+1),status==='authenticated'&&!busy&&!mode);
  useEffect(() => {
    if (status !== 'authenticated') return;
    let alive = true;
    setLoading(true); setError(''); setData(old => ({ ...old, events: [], failed: 0 }));
    Promise.resolve().then(() => loadDashboard(service, apiRange({ from, to }, zone))).then(result => {
      if (alive) setData(result);
    }).catch(err => {
      if (alive) { setData(emptyData); setError(getLocalizedApiError(err, t, 'calendarView.eventsError')); }
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [status, zone, from, to, reload, t]);
  const tasks = useMemo(() => {
    const items=filterTasks(data.events,{hidden,category,status:statusFilter}).filter(e=>(!overdue||(e.status!=='done'&&Date.parse(e.deadline)<Date.now()))&&(!hideDone||e.status!=='done'));
    return sort==='latest'?items.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))||String(a.title).localeCompare(String(b.title))):sort==='title'?items.sort((a,b)=>a.title.localeCompare(b.title,locale)):items;
  },[data.events,hidden,category,statusFilter,overdue,hideDone,sort,locale]);
  const categories = [...new Set(data.events.flatMap(e => e.categories || []))].sort();
  const editable = data.calendars.filter(canWriteTask);
  const calendar = data.calendars.find(c => c.id === (mode === 'create' ? calId : selected?.calendarId));
  const canChange = e => canEditCalendarEvent(data.calendars.find(c => c.id === e.calendarId), e, user?.id);
  const done = tasks.filter(e => e.status === 'done').length;
  const unknown = loading || !!data.failed || !!error;
  const format = (d, options) => new Date(d + 'T12:00:00Z').toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
  const displayCount = n => unknown ? '—' : n;
  function close() { if (!lock.current) { setMode(null); setSelected(null); setEdit(null); } }
  function create(state = 'todo') {
    if (busy || loading) return;
    const visible = editable.filter(c => !hidden.includes(c.id));
    const c = visible.find(c => c.isMain) || visible[0] || editable.find(c => c.isMain) || editable[0];
    if (!c) return;
    setError(''); setCalId(c.id); setCreateStatus(state); setSelected(null); setEdit(null); setMode('create');
  }
  function open(e) { if (!lock.current) { setError(''); setSelected(e); setEdit(null); setMode('details'); } }
  async function mutate(action) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { return await action(); } finally { lock.current = false; setBusy(false); }
  }
  async function change(e, state) {
    if (!e || loading || lock.current || e.status === state || !TASK_STATES.includes(state) || !canChange(e)) return;
    if (e.isRecurring && !window.confirm(t('calendarView.event.confirmEditSeries'))) return;
    try {
      await mutate(async () => {
        await updateTaskStatus(e, state, e.calendarId);
        notify(t('ui.inline.pages.tasksPage.status-updated-62300a'));
      });
    } catch (err) { setError(getLocalizedApiError(err, t, 'calendarView.event.saveError')); }
  }
  async function startEdit(occurrenceOnly = true) {
    if (!selected || !canChange(selected)) return;
    try { await mutate(async () => { const event = await loadEventForEditing(service, selected.calendarId, selected.id, occurrenceOnly ? selected.occurrenceId : null); setEdit(event); setMode('edit'); }); }
    catch (err) { setError(getLocalizedApiError(err, t, 'calendarView.event.loadError')); }
  }
  async function save(values) {
    if ((mode === 'edit' ? !canChange(selected) : !canWriteTask(calendar)) || lock.current) throw Error(t('calendarView.event.saveError'));
    try {
      await mutate(async () => {
        await persistEvent(service, {
          calendarId: calendar.id,
          eventId: mode === 'edit' ? selected.id : undefined,
          values,
          applyTo: edit?.isRecurring ? (edit.isOccurrence ? 'occurrence' : 'series') : null,
          occurrenceId: edit?.occurrenceId,
        });
        const savedDay = eventDayKey({ type: 'task', deadline: values.deadline }, zone);
        if (savedDay && (savedDay < from || savedDay > to)) setBoardRange({ from: shiftDate(savedDay,-30), to: shiftDate(savedDay,60) });
        if (mode === 'create') { setHidden(old => old.filter(id => id !== calendar.id));  setCategory(''); setStatusFilter(''); }
        setOverdue(false); if (mode === 'create') setHideDone(false);
        setMode(null); setSelected(null); setEdit(null); setReload(n => n + 1);notify(t('ui.inline.pages.tasksPage.task-saved-38c908'));
      });
    } catch (err) { throw Error(getLocalizedApiError(err, t, 'calendarView.event.saveError')); }
  }
  async function remove(occurrenceOnly = true) {
    const occurrenceId = occurrenceOnly ? selected?.occurrenceId : null;
    if (!selected || !canDeleteCalendarEvent(calendar) || lock.current || !window.confirm(t(occurrenceId ? 'calendarView.event.confirmDeleteOccurrence' : selected.isRecurring ? 'calendarView.event.confirmDeleteSeries' : 'calendarView.event.confirmDelete'))) return;
    try { await mutate(async () => { await deleteEventRecord(service, selected.calendarId, selected.id, selected.isRecurring ? (occurrenceId ? 'occurrence' : 'series') : null, occurrenceId); setMode(null); setSelected(null); setReload(n => n + 1); }); }
    catch (err) { setError(getLocalizedApiError(err, t, 'calendarView.event.deleteError')); }
  }
  async function invite(email) {
    if (!selected || !canChange(selected) || lock.current) throw Error(t('eventInvitations.sendError'));
    await mutate(async () => {
      const attendees = await inviteEventAttendee(service, selected.calendarId, selected.id, email);
      setSelected(current => current?.id === selected.id
        ? { ...current, attendees: attendees || markInvitationSent(current.attendees, email) }
        : current);
    });
  }
  function toggleOverdue(){
    if(!overdue){setBoardRange({from:shiftDate(today,-365),to:today});setStatusFilter('');}
    else setBoardRange({from:shiftDate(today,-30),to:shiftDate(today,60)});
    setOverdue(v=>!v);
  }
  const quickCalendar=editable.find(c=>c.isMain&&!hidden.includes(c.id))||editable.find(c=>!hidden.includes(c.id));
  async function quickAdd(e){
    e.preventDefault();if(!quickTitle.trim()||!quickCalendar||lock.current||loading)return;
    try{await mutate(async()=>{await service.createEvent(quickCalendar.id,{type:'task',title:quickTitle.trim(),description:'',color:safeColor(quickCalendar.color),deadline:fromCalendarInput(today+'T23:59',zone),status:'todo',categories:[],attendees:[],isRecurring:false});setQuickTitle('');setOverdue(false);setStatusFilter('');setCategory('');setBoardRange({from:shiftDate(today,-30),to:shiftDate(today,60)});setReload(n=>n+1);notify(t('ui.inline.pages.tasksPage.task-added-5df1a0'));});}
    catch(err){setError(getLocalizedApiError(err,t,'calendarView.event.saveError'));}
  }
  const selectedTasks=tasks.filter(e=>picked.includes(taskKey(e))&&canChange(e)&&!e.isRecurring);
  async function moveOverdueToToday(){
    const items=overdueTasks(tasks,Date.now()).filter(e=>canChange(e)&&!e.isRecurring);
    if(lock.current||loading||data.failed||!items.length||!window.confirm(t('ui.inline.pages.tasksPage.moveOverduePrompt',{count:items.length})))return;
    await mutate(async()=>{
      let updated=0,failed=0;
      for(const task of items){try{await service.updateEvent(task.calendarId,task.id,{deadline:fromCalendarInput(today+'T23:59',zone)});updated++;}catch{failed++;}}
      setReload(n=>n+1);notify((t('ui.inline.pages.tasksPage.moved-bcc9cd'))+updated+(failed?(t('ui.inline.pages.tasksPage.failed-128e81'))+failed:''));
    });
  }
  async function applyBulk(kind){
    if(lock.current||loading||!selectedTasks.length||(kind==='date'&&!bulkDate))return;
    await mutate(async()=>{
      let count=0,failed=0;
      for(const task of selectedTasks){
        try{const patch=kind==='date'?moveEventPatch(task,bulkDate,null,zone):{status:bulkStatus};await service.updateEvent(task.calendarId,task.id,patch);count++;setData(old=>({...old,events:old.events.map(e=>taskKey(e)===taskKey(task)?{...e,...patch}:e)}));}
        catch{failed++;}
      }
      setPicked([]);setBulk(false);setReload(n=>n+1);
      notify((t('ui.inline.pages.tasksPage.updated-c6cd50'))+count+(failed?(t('ui.inline.pages.tasksPage.failed-128e81'))+failed:''));
    });
  }
  if (status !== 'authenticated') return <p>{status === 'loading' ? t('common.loading') : <Link to={localizedPath('/login')}>{t('common.signIn')}</Link>}</p>;
  const card = e => <TaskCard bulk={bulk} picked={picked.includes(taskKey(e))} onPick={()=>setPicked(old=>old.includes(taskKey(e))?old.filter(k=>k!==taskKey(e)):[...old,taskKey(e)])} key={taskKey(e)} task={e} calendar={data.calendars.find(c => c.id === e.calendarId)} zone={zone} busy={busy || loading} onOpen={open} onChange={change} onDragStart={ev => { setDrag(e); ev.dataTransfer.setData('text/plain', taskKey(e)); ev.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDrag(null)}/>;
  const stateIcon = { todo: 'checkbox', in_progress: 'clock', done: 'check' };
  return <CalendarEventActionsProvider value={{ canChange, busy: busy || loading, toggle: e => change(e, e.status === 'done' ? 'todo' : 'done') }}>
    <section className="tb-page">
      <header className="tb-heading"><div><h1>{t('ui.inline.pages.tasksPage.tasks-cbae4f')}</h1><p>{displayCount(tasks.length)} {t('ui.inline.pages.tasksPage.tasks-206218')} · {displayCount(done)} {t('ui.inline.pages.tasksPage.done-c6312e')}</p></div><button type="button" className="tb-primary" disabled={!editable.length || loading || busy} onClick={() => create()}><Icon name="plus" size={17}/>{t('ui.inline.pages.tasksPage.new-task-4ef11e')}</button></header>
      <div className="tb-main" aria-busy={loading}>
        <div className="tb-toolbar">
          <details className="tb-filter"><summary>{t('ui.inline.pages.tasksPage.calendars-e5ecf1')}<Icon name="chevron-down" size={15}/></summary><div className="tb-filter-pop">{data.calendars.map(c => <label className="tb-source" key={c.id}><input type="checkbox" checked={!hidden.includes(c.id)} onChange={() => setHidden(old => old.includes(c.id) ? old.filter(id => id !== c.id) : [...old, c.id])}/><i style={{ background: safeColor(c.color) }}/><span>{c.name}</span></label>)}<button type="button" onClick={() => setHidden([])}>{t('ui.inline.pages.tasksPage.all-calendars-0fae4d')}</button></div></details>
          <details className="tb-filter"><summary>{t('ui.inline.pages.tasksPage.filters-d084b9')}<Icon name="chevron-down" size={15}/></summary><div className="tb-filter-pop">
            <label>{t('ui.inline.pages.tasksPage.category-d5f97f')}<select value={category} onChange={e => setCategory(e.target.value)}><option value="">{t('ui.inline.pages.tasksPage.all-484217')}</option>{[...new Set([...categories, ...(category ? [category] : [])])].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>{t('calendarView.event.status')}<select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">{t('ui.inline.pages.tasksPage.all-484217')}</option>{TASK_STATES.map(s => <option key={s} value={s}>{t('statuses.' + s)}</option>)}</select></label>
            <label>{t('ui.inline.pages.tasksPage.from-1a1695')}<DateField value={from} max={to} onChange={e => { if (e.target.value && e.target.value <= to) setBoardRange(r => ({ ...r, from: e.target.value, to: r.to>shiftDate(e.target.value,365)?shiftDate(e.target.value,365):r.to })); }}/></label>
            <label>{t('ui.inline.pages.tasksPage.to-bb70fa')}<DateField value={to} min={from} onChange={e => { if (e.target.value && e.target.value >= from) setBoardRange(r => ({ ...r, to: e.target.value, from: r.from<shiftDate(e.target.value,-365)?shiftDate(e.target.value,-365):r.from })); }}/></label>
            <button type="button" onClick={() => {  setCategory(''); setHidden([]); setStatusFilter(''); setOverdue(false); setHideDone(false); setBoardRange({ from: shiftDate(today, -30), to: shiftDate(today, 60) }); }}>{t('ui.inline.pages.tasksPage.reset-filters-23b4fc')}</button>
          </div></details>
          <div className="ux-task-tools"><button type="button" aria-pressed={overdue} onClick={toggleOverdue}>{t('ui.inline.pages.tasksPage.overdue-133ee6')}</button>{overdue&&<button type="button" disabled={busy||loading||!!data.failed||!overdueTasks(tasks,Date.now()).some(e=>canChange(e)&&!e.isRecurring)} onClick={()=>void moveOverdueToToday()}>{t('ui.inline.pages.tasksPage.move-visible-to-today-f1a351')}</button>}<button type="button" aria-pressed={hideDone} onClick={()=>setHideDone(v=>!v)}>{t('ui.inline.pages.tasksPage.hide-completed-6a372e')}</button><select aria-label={t('ui.inline.pages.tasksPage.sort-0637e2')} value={sort} onChange={e=>setSort(e.target.value)}><option value="due">{t('ui.inline.pages.tasksPage.due-date-a42ba8')}</option><option value="latest">{t('ui.inline.pages.tasksPage.newest-a4d188')}</option><option value="title">{t('ui.inline.pages.tasksPage.name-478045')}</option></select><button type="button" aria-pressed={bulk} onClick={()=>{setBulk(v=>!v);setPicked([]);}}>{t('ui.inline.pages.tasksPage.select-0c5ab6')}</button></div>
          <span className="tb-period-label">{format(from, { day: 'numeric', month: 'short' })} – {format(to, { day: 'numeric', month: 'short' })}</span>
        </div>
        {bulk&&<div className="ux-bulk"><strong>{selectedTasks.length} {t('ui.inline.pages.tasksPage.selected-1d4ffb')}</strong><button type="button" onClick={()=>setPicked(tasks.filter(e=>canChange(e)&&!e.isRecurring).map(taskKey))}>{t('ui.inline.pages.tasksPage.select-all-7394c3')}</button><select value={bulkStatus} aria-label={t('ui.inline.pages.tasksPage.new-status-d610c1')} onChange={e=>setBulkStatus(e.target.value)}>{TASK_STATES.map(s=><option key={s} value={s}>{t('statuses.'+s)}</option>)}</select><button type="button" disabled={busy||!selectedTasks.length} onClick={()=>void applyBulk('status')}>{t('ui.inline.pages.tasksPage.apply-status-5be784')}</button><DateField aria-label={t('ui.inline.pages.tasksPage.new-date-ee17d7')} value={bulkDate} onChange={e=>setBulkDate(e.target.value)}/><button type="button" disabled={busy||!bulkDate||!selectedTasks.length} onClick={()=>void applyBulk('date')}>{t('ui.inline.pages.tasksPage.move-b380b4')}</button></div>}
        {(error || data.failed > 0) && <p className="tb-error" role="alert">{error || (t('ui.inline.pages.tasksPage.some-calendars-could-not-be-loaded-3139e8'))} <button type="button" onClick={() => setReload(n => n + 1)}>{t('common.retry')}</button></p>}
        <div className="tb-board">{TASK_STATES.map(s => {
          const items = tasks.filter(e => e.status === s);
          return <section key={s} className={'tb-column ' + s + (drag && drag.status !== s ? ' drop-ready' : '')} onDragOver={e => { if (drag && !busy && !loading) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }} onDrop={e => { e.preventDefault(); if (drag) void change(drag, s); setDrag(null); }}>
            <header><span className="tb-column-icon"><Icon name={stateIcon[s]} size={18}/></span><h2>{t('statuses.' + s)}</h2><span className="tb-column-count">{displayCount(items.length)}</span></header>
            <div className="tb-column-body">{loading?<SkeletonRows label={t('common.loading')} count={2}/>:items.length?items.map(card):<EmptyState icon={stateIcon[s]} title={t('ui.inline.pages.tasksPage.no-tasks-9f043c')}/>}
              {s==='todo'&&quickCalendar&&!loading&&!overdue&&<form className="ux-quick-add" onSubmit={quickAdd}><input aria-label={t('ui.inline.pages.tasksPage.quick-task-66db50')} placeholder={t('ui.inline.pages.tasksPage.task-name-2e414a')} maxLength={200} value={quickTitle} onChange={e=>setQuickTitle(e.target.value)} disabled={busy}/><small>{quickCalendar.name} · {t('ui.inline.pages.tasksPage.today-23-59-58d65c')}</small>{quickTitle.trim()&&<button className="ux-primary" type="submit" disabled={busy}>{t('ui.inline.pages.tasksPage.add-56b548')}</button>}</form>}
              <button type="button" className="tb-add-task" disabled={!editable.length || loading || busy} onClick={() => create(s)}><Icon name="plus" size={16}/>{t('ui.inline.pages.tasksPage.add-task-725e36')}</button>
            </div>
          </section>;
        })}</div>
      </div>
      <Notice notice={notice} onDismiss={dismissNotice} closeLabel={t('ui.inline.pages.tasksPage.dismiss-78d1fb')}/>
      {mode && calendar && <EventDialog label={t('calendarView.event.details')} onClose={close} busy={busy}><div className="tb-dialog">{error && <p className="event-dialog-error" role="alert">{error}</p>}{mode === 'details' ? <EventDetails event={selected} calendar={calendar} onClose={close} onEdit={startEdit} onEditSeries={()=>startEdit(false)} onDelete={remove} onDeleteSeries={()=>remove(false)} canEdit={canChange(selected)} canDelete={canDeleteCalendarEvent(calendar)} canInvite={canChange(selected)} busy={busy} onInvite={invite}/> : <>{mode === 'create' && <label className="tb-calendar-choice"><Icon name="calendar" size={17}/><span>{t('ui.inline.pages.tasksPage.calendar-625b8d')}</span><select value={calId} disabled={busy} onChange={e => setCalId(e.target.value)}>{editable.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}<EventEditor key={edit?.occurrenceId||edit?.id||mode} initialType="task" initialDay={today} initialStatus={createStatus} event={edit} calendar={calendar} saving={busy} onSave={save} onCancel={close}/></>}</div></EventDialog>}
    </section>
  </CalendarEventActionsProvider>;
}
