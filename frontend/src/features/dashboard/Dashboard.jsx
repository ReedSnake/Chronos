import { overdueTasks, overdueWindow, nextMeeting, countdownMinutes } from '../events/planningPreferences';
import { useRefreshOnFocus } from '../ui/useRefreshOnFocus';
import { SkeletonRows } from '../ui/Feedback';
import { useLocalPreference } from '../ui/useLocalPreference';
import { Notice,useNotice } from '../ui/useNotice';
import { CalendarEventActionsProvider } from '../events/CalendarEventActions';
import { overviewModel, OverviewWeek, OverviewScheduleList, OverviewTasksTable, OverviewUpcomingList, OverviewCompletion } from '../events/CalendarOverview';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { applicationContainer } from '../../app/applicationContainer';
import { useLocale } from '../../i18n/LocaleProvider';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { EventEditor } from '../events/EventEditor';
import { EventDetails } from '../events/EventDetails';
import { EventDialog } from '../events/EventDialog';
import { getLocalizedApiError } from '../../i18n/apiErrors';
import { weekWindow, loadDashboard, summarizeDashboard } from './dashboardData';
import { fromCalendarInput, eventDayKey } from '../events/eventForm';
import { canDeleteCalendarEvent, canEditCalendarEvent, canWriteCalendar } from '../calendars/calendarPermissions';
import { useOptimisticTaskStatus } from '../tasks/useOptimisticTaskStatus';
import { getUserTimeZone } from '../../utils/timeZone';
import {
  deleteEventRecord,
  inviteEventAttendee,
  loadEventForEditing,
  markInvitationSent,
  persistEvent,
} from '../events/eventOperations';

const service = applicationContainer.calendarService;
const eventKey = e => e.calendarId+':'+(e.occurrenceId||e.id);
const dateOf = e => e.type==='task'?e.deadline:e.type==='reminder'?e.remindAt:e.startsAt;
const byTime = (a,b) => String(dateOf(a)||'').localeCompare(String(dateOf(b)||''));

export function Dashboard({ user }) {
  const { locale,localizedPath,t } = useLocale();
  const c=t('ui.dashboard');
  const navigate=useNavigate();
  const zone=getUserTimeZone(user);
  const starts=user.settings?.weekStartsOn||'monday';
  const [now,setNow]=useState(()=>new Date());
  const [offset,setOffset]=useState(0);
  const [taskScope,setTaskScope]=useState('day');
  const [overdueData,setOverdueData]=useState({events:[],loading:false,error:false,partial:false});
  const mutationLock=useRef(false);
  const [showCompleted,setShowCompleted]=useState(false);
  const [createType,setCreateType]=useState('arrangement');
  const [reload,setReload]=useState(0);
  const [data,setData]=useState({calendars:[],events:[],failed:0});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const [actionError,setActionError]=useState('');
  const [selected,setSelected]=useState(null);
  const [mode,setMode]=useState(null);
  const [selection,setSelection]=useState(null);
  const [editing,setEditing]=useState(null);
  const [calendarId,setCalendarId]=useState('');
  const [busy,setBusy]=useState(false);
  const [hidden,setHidden]=useLocalPreference(user.id?'dashboard-hidden:'+user.id:null,[]);
  const [upcoming,setUpcoming]=useState({events:[],loading:true,error:false,partial:false});
  const [quickError,setQuickError]=useState('');
  const [taskBusy,setTaskBusy]=useState(false);
  const [notice,notify,dismissNotice]=useNotice();
  const applyTaskStatus = useCallback((item, status, calendarId) => {
    const update = event => event.id === item.id && event.calendarId === calendarId
      ? { ...event, status }
      : event;
    setData(old => ({ ...old, events: old.events.map(update) }));
    setSelection(old => old ? update(old) : null);
    setUpcoming(old => ({ ...old, events: old.events.map(update) }));
    setOverdueData(old => ({ ...old, events: old.events.map(update) }));
  }, []);
  const updateTaskStatus = useOptimisticTaskStatus(service, applyTaskStatus);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(new Date()),60000);return()=>window.clearInterval(timer);},[]);
  const currentRange=weekWindow(now,zone,starts);
  const range=weekWindow(now,zone,starts,offset);
  const weekKey=range.days[0];
  const actualToday=currentRange.today;
  useRefreshOnFocus(()=>setReload(n=>n+1),!busy&&!taskBusy&&!mode);
  useEffect(()=>{
    if(taskScope!=='overdue')return;
    let alive=true;
    setOverdueData({events:[],loading:true,error:false,partial:false});
    Promise.resolve().then(()=>loadDashboard(service,overdueWindow(actualToday,zone))).then(result=>{
      if(alive)setOverdueData({events:result.events,loading:false,error:false,partial:!!result.failed});
    }).catch(()=>{if(alive)setOverdueData({events:[],loading:false,error:true,partial:false});});
    return()=>{alive=false};
  },[taskScope,actualToday,zone,reload,user.id]);
  useEffect(()=>{
    let alive=true;
    setLoading(true);setError(false);
    loadDashboard(service,{from:range.from,to:range.to})
      .then(result=>{if(alive)setData(result);})
      .catch(()=>{if(alive){setData({calendars:[],events:[],failed:0});setError(true);}})
      .finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[weekKey,zone,reload,user.id]);
  useEffect(()=>{let alive=true;setUpcoming({events:[],loading:true,error:false,partial:false});const end=new Date(actualToday+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+7);loadDashboard(service,{from:fromCalendarInput(actualToday+'T00:00',zone),to:new Date(Date.parse(fromCalendarInput(end.toISOString().slice(0,10)+'T00:00',zone))-1).toISOString(),types:['arrangement','reminder','task']}).then(d=>{if(alive)setUpcoming({events:d.events,loading:false,error:false,partial:!!d.failed})}).catch(()=>{if(alive)setUpcoming({events:[],loading:false,error:true,partial:false})});return()=>{alive=false}},[actualToday,zone,reload,user.id]);
  const model=useMemo(()=>summarizeDashboard(data.events.filter(e=>!hidden.includes(e.calendarId)),{...range,today:actualToday},zone),[data.events,weekKey,actualToday,zone,hidden]);
  const activeDay=range.days.includes(selected)?selected:range.days.includes(actualToday)?actualToday:range.days[0];
  const {schedule}=useMemo(()=>overviewModel(data.events.filter(e=>!hidden.includes(e.calendarId)),range.days,activeDay,zone),[data.events,hidden,weekKey,activeDay,zone]);
  const scopedTasks=taskScope==='overdue'?overdueTasks(overdueData.events.filter(e=>!hidden.includes(e.calendarId)),now):taskScope==='week'?model.tasks:model.tasks.filter(e=>eventDayKey(e,zone)===activeDay);
  const taskLoading=taskScope==='overdue'?overdueData.loading:loading;
  const taskError=taskScope==='overdue'?overdueData.error:error;
  const taskIncomplete=taskLoading||taskError||(taskScope==='overdue'?overdueData.partial:data.failed>0);
  const scopedDone=scopedTasks.filter(e=>e.status==='done').length;
  const visibleTasks=scopedTasks.filter(e=>showCompleted||e.status!=='done');
  const editable=data.calendars.filter(canWriteCalendar);
  const activeCalendar=mode==='create'?(editable.find(cal=>cal.id===calendarId)||editable.find(cal=>cal.isMain)||editable[0]):data.calendars.find(cal=>cal.id===selection?.calendarId);
  const eventCanEdit=canEditCalendarEvent(activeCalendar,selection,user.id);
  const eventCanDelete=canDeleteCalendarEvent(activeCalendar);
  const incomplete=loading||error||data.failed>0;
  const fullDay=key=>new Date(key+'T12:00:00Z').toLocaleDateString(locale,{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
  const dateFormat=new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',timeZone:'UTC'});
  const firstDate=new Date(range.days[0]+'T12:00:00Z'),lastDate=new Date(range.days[6]+'T12:00:00Z');
  const dateLabel=typeof dateFormat.formatRange==='function'?dateFormat.formatRange(firstDate,lastDate):dateFormat.format(firstDate)+' – '+dateFormat.format(lastDate);
  function close(){if(!busy){setMode(null);setSelection(null);setEditing(null);setActionError('');}}
  function openCreate(type='arrangement'){setCreateType(type==='task'?'task':'arrangement');setSelection(null);setEditing(null);setActionError('');setCalendarId((editable.find(cal=>cal.isMain)||editable[0])?.id||'');setMode('create');}
  function openEvent(event){setSelection(event);setEditing(null);setActionError('');setMode('details');}
  async function startEdit(occurrenceOnly=true){
    if(!eventCanEdit||busy)return;
    setBusy(true);setActionError('');
    try{const event=await loadEventForEditing(service,selection.calendarId,selection.id,occurrenceOnly?selection.occurrenceId:null);setEditing(event);setMode('edit');}
    catch(err){setActionError(getLocalizedApiError(err,t,'calendarView.event.loadError'));}
    finally{setBusy(false);}
  }
  async function save(values){
    if((mode==='edit'?!canEditCalendarEvent(activeCalendar,selection,user.id):!canWriteCalendar(activeCalendar))||mutationLock.current)throw Error(t('calendarView.event.saveError'));
    mutationLock.current=true;setBusy(true);setActionError('');
    try{
      await persistEvent(service,{calendarId:activeCalendar.id,eventId:mode==='edit'?selection.id:undefined,values,applyTo:editing?.isRecurring?(editing.isOccurrence?'occurrence':'series'):null,occurrenceId:editing?.occurrenceId});
      if(mode==='create')setHidden(old=>old.filter(id=>id!==activeCalendar.id));
      setMode(null);setEditing(null);setSelection(null);setReload(n=>n+1);notify(t('ui.inline.features.dashboard.dashboard.event-saved-3dcbd0'));
    }catch(err){throw new Error(getLocalizedApiError(err,t,'calendarView.event.saveError'));}
    finally{mutationLock.current=false;setBusy(false);}
  }
  async function remove(occurrenceOnly=true){
    const occurrenceId=occurrenceOnly?selection?.occurrenceId:null;
    if(!selection||!eventCanDelete||busy||!window.confirm(t(occurrenceId?'calendarView.event.confirmDeleteOccurrence':selection.isRecurring?'calendarView.event.confirmDeleteSeries':'calendarView.event.confirmDelete')))return;
    setBusy(true);setActionError('');
    try{await deleteEventRecord(service,selection.calendarId,selection.id,selection.isRecurring?(occurrenceId?'occurrence':'series'):null,occurrenceId);setMode(null);setSelection(null);setReload(n=>n+1);}
    catch(err){setActionError(getLocalizedApiError(err,t,'calendarView.event.deleteError'));}
    finally{setBusy(false);}
  }
  async function invite(email){
    if(!selection||!eventCanEdit)return;
    const {calendarId,id}=selection;
    const attendees=await inviteEventAttendee(service,calendarId,id,email);
    setSelection(previous=>previous?.id===id?{...previous,attendees:attendees||markInvitationSent(previous.attendees,email)}:previous);
    setReload(n=>n+1);
  }
  async function toggleTask(e) {
    if (taskBusy || busy || mutationLock.current ||
      !canEditCalendarEvent(data.calendars.find(c => c.id === e.calendarId), e, user.id)) return;
    if (e.isRecurring && !window.confirm(t('calendarView.event.confirmEditSeries'))) return;
    mutationLock.current = true;
    setTaskBusy(true);
    setQuickError('');
    const next = e.status === 'done' ? 'todo' : 'done';
    try {
      await updateTaskStatus(e, next, e.calendarId);
      setReload(n => n + 1);
      notify(t('ui.inline.features.dashboard.dashboard.status-updated-62300a'));
    } catch (err) {
      setQuickError(getLocalizedApiError(err, t, 'calendarView.event.saveError'));
    } finally {
      mutationLock.current = false;
      setTaskBusy(false);
    }
  }

  const timeFormat=user.settings?.timeFormat||'24h';
  const mainCalendar=data.calendars.find(c=>c.isMain&&!c.isArchived)||data.calendars[0];
  const schedulePath=mainCalendar?localizedPath('/calendars/view/'+encodeURIComponent(mainCalendar.id))+'?date='+encodeURIComponent(activeDay):localizedPath('/calendars/view');
  const upcomingItems=upcoming.events.filter(e=>!hidden.includes(e.calendarId)&&e.status!=='canceled'&&['arrangement','task','reminder'].includes(e.type)&&(e.type==='task'?e.status!=='done':Date.parse(dateOf(e))>=now.getTime())).sort(byTime);
  const upcomingMeeting=nextMeeting(upcomingItems,now);
  const minutesLeft=upcomingMeeting?countdownMinutes(upcomingMeeting,now):0;
  const countdown=minutesLeft>=1440?Math.floor(minutesLeft/1440)+(t('ui.inline.features.dashboard.dashboard.d-5c6d0f'))+Math.floor(minutesLeft%1440/60)+(t('ui.inline.features.dashboard.dashboard.h-22c59b')):minutesLeft>=60?Math.floor(minutesLeft/60)+(t('ui.inline.features.dashboard.dashboard.h-b9eed1'))+minutesLeft%60+(t('ui.inline.features.dashboard.dashboard.m-f05cf6')):minutesLeft+(t('ui.inline.features.dashboard.dashboard.min-bdc51d'));
  const openSchedule=()=>navigate(schedulePath);
  const arrow=(label,action)=><button type="button" className="overview-arrow" title={label} aria-label={label} onClick={action}><Icon name="arrow-up-right" size={18}/></button>;
  return <CalendarEventActionsProvider value={{canChange:e=>canEditCalendarEvent(data.calendars.find(c=>c.id===e.calendarId),e,user.id),toggle:toggleTask,busy:busy||taskBusy||loading||taskLoading,zone}}>
  <section className="dashboard dashboard-home">
    <header className="dash-header">
      <div><span className="dash-kicker">{activeDay===actualToday?c.today:(t('ui.inline.features.dashboard.dashboard.selected-day-31d17c'))}</span><h1>{fullDay(activeDay)}</h1></div>
    </header>
    {(error||data.failed>0)&&<div className="dash-error" role="alert">{error?c.error:c.partial}<button type="button" onClick={()=>setReload(n=>n+1)}>{t('common.retry')}</button></div>}
    {!loading&&!error&&!editable.length&&<p className="dash-muted">{c.noEditable} <Link to={localizedPath('/calendars')}>{c.manage}</Link></p>}
    <Notice notice={notice} onDismiss={dismissNotice} closeLabel={t('ui.inline.features.dashboard.dashboard.dismiss-78d1fb')}/>
    {quickError&&<p role="alert" className="dash-error">{quickError}</p>}
    <div className="dashboard-overview">
      <section className="overview-card overview-schedule home-schedule" aria-busy={loading}>
        <header><h3>{t('ui.inline.features.dashboard.dashboard.daily-schedule-b60425')}</h3>{arrow(t('ui.inline.features.dashboard.dashboard.open-schedule-9a4275'),openSchedule)}</header>
        <p className="overview-date">{fullDay(activeDay)} · {incomplete?'—':schedule.length} {t('ui.inline.features.dashboard.dashboard.events-00d6ba')}</p>
        <OverviewScheduleList schedule={schedule} onSelect={openEvent} loading={loading} error={error?c.error:''} timeFormat={timeFormat}/>
        {editable.length>0&&<button className="overview-add" type="button" disabled={busy||loading} onClick={()=>openCreate()}><Icon name="plus" size={16}/>{c.add}</button>}
      </section>
      <section className="overview-card overview-tasks home-tasks" aria-busy={taskLoading}>
        <header><h3>{taskScope==='overdue'?(t('ui.inline.features.dashboard.dashboard.overdue-tasks-106bfc')):taskScope==='week'?c.weekTasks:(t('ui.inline.features.dashboard.dashboard.tasks-for-the-day-3e0514'))}</h3>{arrow(t('ui.inline.features.dashboard.dashboard.all-tasks-aadf5d'),()=>navigate(localizedPath('/tasks')))}</header>
        <div className="dash-task-controls"><div className="dash-filters" role="group" aria-label={t('ui.inline.features.dashboard.dashboard.task-period-05d4b2')}><button type="button" aria-pressed={taskScope==='day'} className={taskScope==='day'?'active':''} onClick={()=>setTaskScope('day')}>{t('ui.inline.features.dashboard.dashboard.day-1db578')}</button><button type="button" aria-pressed={taskScope==='week'} className={taskScope==='week'?'active':''} onClick={()=>setTaskScope('week')}>{t('ui.inline.features.dashboard.dashboard.week-0783dd')}</button><button type="button" aria-pressed={taskScope==='overdue'} className={taskScope==='overdue'?'active':''} onClick={()=>setTaskScope('overdue')}>{t('ui.inline.features.dashboard.dashboard.overdue-133ee6')}</button></div><small className="dash-muted">{taskIncomplete?'—':taskScope==='overdue'?scopedTasks.length:scopedDone+' / '+scopedTasks.length}</small></div>
        {taskScope==='overdue'&&<p className="overview-date">{t('ui.inline.features.dashboard.dashboard.past-365-days-ec4db7')}{overdueData.partial?' · '+c.partial:''}</p>}
        <OverviewTasksTable tasks={visibleTasks} zone={zone} onSelect={openEvent} loading={taskLoading} error={taskError?c.error:''} timeFormat={timeFormat} emptyLabel={scopedTasks.length&&!visibleTasks.length?(t('ui.inline.features.dashboard.dashboard.all-tasks-completed-7141c5')):(t('ui.inline.features.dashboard.dashboard.no-tasks-in-the-selected-period-7ff624'))}/>
        {scopedDone>0&&<button className="home-completed" type="button" aria-pressed={showCompleted} onClick={()=>setShowCompleted(v=>!v)}>{showCompleted?(t('ui.inline.features.dashboard.dashboard.hide-completed-6a372e')):(t('ui.inline.features.dashboard.dashboard.show-completed-5c7f68'))} · {scopedDone}</button>}
      </section>
      <section className="overview-card home-week">
        <header><h3>{new Date(activeDay+'T12:00:00Z').toLocaleDateString(locale,{month:'long',year:'numeric',timeZone:'UTC'})}</h3><div className="home-week-arrows"><button className="overview-arrow" type="button" aria-label={c.previous} onClick={()=>setOffset(n=>n-1)}><Icon name="chevron-left" size={17}/></button><button className="overview-arrow" type="button" aria-label={c.next} onClick={()=>setOffset(n=>n+1)}><Icon name="chevron-right" size={17}/></button></div></header>
        <OverviewWeek days={range.days} day={activeDay} today={actualToday} onDaySelect={setSelected}/>
        <div className="home-week-footer"><small className="overview-date">{dateLabel}</small>{(offset!==0||activeDay!==actualToday)&&<button type="button" className="home-completed" onClick={()=>{setOffset(0);setSelected(null)}}>{c.today}</button>}</div>
      </section>
      <section className="overview-card home-actions">
        <header><h3>{t('ui.inline.features.dashboard.dashboard.quick-actions-06d006')}</h3></header>
        <div className="home-action-buttons"><button type="button" className="overview-add" disabled={loading||busy||!editable.length} onClick={()=>openCreate()}><Icon name="calendar-event" size={16}/>{c.add}</button><button type="button" className="overview-add home-task-add" disabled={loading||busy||!editable.length} onClick={()=>openCreate('task')}><Icon name="checkbox" size={16}/>{t('ui.inline.features.dashboard.dashboard.new-task-4ef11e')}</button></div>
      </section>
      <section className="overview-card overview-meetings home-upcoming" aria-busy={upcoming.loading}>
        <header><h3>{t('ui.inline.features.dashboard.dashboard.upcoming-fc1310')}</h3>{arrow(t('ui.inline.features.dashboard.dashboard.open-schedule-9a4275'),openSchedule)}</header>
        <p className="overview-date">{t('ui.inline.features.dashboard.dashboard.next-7-days-5680b8')}</p>
        {!upcoming.loading&&!upcoming.error&&upcomingMeeting&&<button type="button" className="home-next-countdown" onClick={()=>openEvent(upcomingMeeting)}><small>{t('ui.inline.features.dashboard.dashboard.next-meeting-in-e2bc10')}</small><strong>{countdown}</strong><span>{upcomingMeeting.title}</span></button>}
        {upcoming.partial&&<p className="overview-empty" role="status">{c.partial}</p>}
        <OverviewUpcomingList events={upcomingItems} zone={zone} onSelect={openEvent} loading={upcoming.loading} error={upcoming.error?c.error:''} timeFormat={timeFormat} emptyLabel={t('ui.inline.features.dashboard.dashboard.nothing-upcoming-b3bddb')}/>
      </section>
      <section className="overview-card overview-completion home-completion">
        <header><h3>{offset===0?(t('ui.inline.features.dashboard.dashboard.this-week-55f3fc')):(t('ui.inline.features.dashboard.dashboard.selected-week-6c5a2f'))}</h3></header>
        <OverviewCompletion tasks={model.tasks} unknown={incomplete}/>
        <p className="overview-date home-completion-meta">{incomplete?'—':model.meetings.length} {t('ui.inline.features.dashboard.dashboard.meetings-ed34f0')} · {incomplete?'—':model.reminders.length} {t('ui.inline.features.dashboard.dashboard.reminders-484624')}</p>
      </section>
    </div>
    {mode&&activeCalendar&&<EventDialog className="dash-modal dashboard-event-modal" label={mode==='create'?c.add:t('calendarView.event.details')} onClose={close} busy={busy}>
      {({requestClose})=><>
      {actionError&&<p role="alert" className="dash-error">{actionError}</p>}
      {mode==='details'&&selection?<EventDetails key={eventKey(selection)} event={selection} calendar={activeCalendar} displayZone={zone} timeFormat={timeFormat} busy={busy} canEdit={eventCanEdit} canDelete={eventCanDelete} canInvite={eventCanEdit} onClose={close} onEdit={startEdit} onEditSeries={()=>startEdit(false)} onDelete={remove} onDeleteSeries={()=>remove(false)} onInvite={invite}/>:<>
        <div className="dash-modal-top">{mode==='create'?<label>{c.selectCalendar}<select value={activeCalendar.id} disabled={busy} onChange={e=>setCalendarId(e.target.value)}>{editable.map(cal=><option value={cal.id} key={cal.id}>{cal.name}</option>)}</select></label>:<strong>{activeCalendar.name}</strong>}<button type="button" disabled={busy} onClick={requestClose}>{c.close}</button></div>
        <EventEditor key={mode+':'+activeCalendar.id} calendar={activeCalendar} displayZone={zone} timeFormat={timeFormat} event={editing} initialType={createType} initialDay={activeDay} saving={busy} onSave={save} onCancel={close}/>
      </>}
      </>}
    </EventDialog>}
  </section></CalendarEventActionsProvider>;
}
