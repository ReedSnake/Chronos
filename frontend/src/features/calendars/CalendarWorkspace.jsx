import { DateField } from '../../components/forms/DateField';
import { DEFAULT_WORK_HOURS, normalizeWorkHours, isPastEvent } from '../events/planningPreferences';
import { useRefreshOnFocus } from '../ui/useRefreshOnFocus';
import { formatEventTime } from '../events/timeDisplay';
import { MobileAgenda } from '../events/MobileAgenda';
import { useMediaQuery } from '../ui/useMediaQuery';
import { SkeletonRows, EmptyState } from '../ui/Feedback';
import '../../styles/ux-final.css';
import { EventQuickMenu } from '../events/EventQuickMenu';
import { eventIdentity } from '../events/eventQuickModel';
import { useLocalPreference } from '../ui/useLocalPreference';
import { Notice, useNotice } from '../ui/useNotice';
import { Fragment } from 'react';
import { isCalendarDay, weekRowNumber, updateAgendaRange } from '../events/calendarInteractions';
import { BlobMascot } from '../../components/auth/BlobMascot';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { applicationContainer } from '../../app/applicationContainer';
import { PageTemplate } from '../../components/layout/PageTemplate';
import { useAuth } from '../auth/AuthContext';
import { useLocale } from '../../i18n/LocaleProvider';
import { EventEditor } from '../events/EventEditor';
import { EventDetails } from '../events/EventDetails';
import { EventDialog } from '../events/EventDialog';
import { DayPlanner } from '../events/DayPlanner';
import { MonthPlanner } from '../events/MonthPlanner';
import { YearPlanner } from '../events/YearPlanner';
import { yearRange, shiftYear } from '../events/yearModel';
import { CALENDAR_VIEWS, readCalendarView, saveCalendarView } from '../events/calendarViewPreference';
import { CalendarEventActionsProvider, CalendarEventButton, EventSymbol, EventStatus } from '../events/CalendarEventActions';
import { CalendarOverview } from '../events/CalendarOverview';
import { PlannerGrid, shiftDay, weekDays } from '../events/PlannerGrid';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { canDeleteCalendarEvent, canEditCalendarEvent, canWriteCalendar } from './calendarPermissions';
import { useCalendarSources } from './useCalendarSources';
import { calendarAccentStyle } from './calendarAccentStyle';
import { useCalendarEvents } from './useCalendarEvents';
import { createCalendarEventActions } from './calendarWorkspaceActions';
import { useOptimisticTaskStatus } from '../tasks/useOptimisticTaskStatus';
import '../../styles/calendar-workspace.css';
import '../../styles/calendar-fit.css';
import '../../styles/calendar-polish.css';
import { EVENT_TYPES, eventDayKey, eventDateLabel } from '../events/eventForm';
import { getUserTimeZone } from '../../utils/timeZone';

function calendarRoleLabel(t, role) {
  const key = `calendarRoles.${role}`;
  return t(key) === key ? role : t(key);
}

const pad = (value) => String(value).padStart(2, '0');
function monthRange(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  return {
    from: `${year}-${pad(month + 1)}-01`,
    to: `${year}-${pad(month + 1)}-${pad(new Date(year, month + 1, 0).getDate())}`,
  };
}

function viewRange(day, view, startsOn) {
  if (view === 'year') return yearRange(day);
  if (['month', 'agenda'].includes(view)) {
    return monthRange(new Date(Number(day.slice(0,4)), Number(day.slice(5,7))-1, 1));
  }
  const days = ['week', 'overview'].includes(view) ? weekDays(day, startsOn) : [day];
  return { from: days[0], to: days[days.length - 1] };
}

function daysForMonth(month, startsOn = 'monday') {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + (startsOn === 'sunday' ? 0 : 6)) % 7;
  const days = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= new Date(year, monthIndex + 1, 0).getDate(); day += 1) {
    days.push({ day, key: `${year}-${pad(monthIndex + 1)}-${pad(day)}` });
  }
  while (days.length % 7) days.push(null);
  return days;
}

function FittedAgenda({eventsByDay,locale,t,zone,timeFormat,onSelect,typeName,loading}) {
  const listRef=useRef(null);
  const [capacity,setCapacity]=useState(8);
  const [page,setPage]=useState(0);
  useEffect(()=>{
    const el=listRef.current;
    if(!el)return;
    const measure=()=>setCapacity(Math.max(1,Math.floor(el.clientHeight/56)));
    measure();
    if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return()=>observer.disconnect();
  },[]);
  const entries=Object.entries(eventsByDay).sort(([a],[b])=>a.localeCompare(b)).flatMap(([date,items])=>items.slice().sort((a,b)=>String(a.startsAt||a.deadline||a.remindAt||a.date).localeCompare(String(b.startsAt||b.deadline||b.remindAt||b.date))).map(event=>({date,event})));
  const pages=Math.max(1,Math.ceil(entries.length/capacity));
  const current=Math.min(page,pages-1);
  useEffect(()=>setPage(0),[eventsByDay]);
  return <div className="fitted-agenda">
    <div className="fitted-agenda-list" ref={listRef}>
      {loading?<SkeletonRows count={3} label={t('common.loading')}/>:!entries.length&&<EmptyState title={t('calendarView.noEvents')}/>}
      {!loading&&entries.slice(current*capacity,(current+1)*capacity).map(({date,event:e})=><CalendarEventButton event={e} key={date+':'+e.calendarId+':'+(e.occurrenceId||e.id)} className="chrono-agenda-event" onClick={()=>onSelect(e)}><span className="agenda-clock"><strong>{e.type==='holiday'?(t('ui.calendarWorkspace.allDay')):formatEventTime(e.deadline||e.remindAt||e.startsAt,locale,zone,timeFormat)}</strong><small>{new Date(date+'T12:00:00Z').toLocaleDateString(locale,{day:'numeric',month:'short',timeZone:'UTC'})}</small></span><span className={'agenda-track '+e.type+(e.status==='done'?' done':'')}><i/></span><EventSymbol event={e}/><span className="agenda-description"><strong>{e.title}</strong><small>{e.calendarName} · {typeName(e.type)}</small></span><EventStatus event={e}/></CalendarEventButton>)}
    </div>
    <div className="fitted-agenda-pages"><button type="button" disabled={current===0} aria-label={t('ui.calendarWorkspace.previousPage')} onClick={()=>setPage(current-1)}><Icon name="chevron-left" size={16}/></button><span>{current+1} / {pages}</span><button type="button" disabled={current+1>=pages} aria-label={t('ui.calendarWorkspace.nextPage')} onClick={()=>setPage(current+1)}><Icon name="chevron-right" size={16}/></button></div>
  </div>;
}

export function CalendarWorkspace({
  calendarId: suppliedCalendarId,
  calendarService = applicationContainer.calendarService,
  initialCalendar = null,
  initialCalendars = null,
  publicView = false,
}) {
  const { calendarId: routedCalendarId } = useParams();
  const calendarId = suppliedCalendarId || routedCalendarId;
  const navigate = useNavigate();
  const { status, user } = useAuth();
  const accessReady = publicView || status === 'authenticated';
  const preferenceScope = publicView ? `shared-calendar:${calendarId || 'unknown'}` : user?.id;
  const zone=getUserTimeZone(user);
  const timeFormat=user?.settings?.timeFormat||'24h';
  const { localizedPath, locale, t } = useLocale();
  const narrow=useMediaQuery('(max-width: 700px)');
  const [mobileLayout,setMobileLayout]=useLocalPreference(preferenceScope?`mobile-calendar:${preferenceScope}`:null,'list');
  const [hidePast,setHidePast]=useLocalPreference(preferenceScope?`calendar-hide-past:${preferenceScope}`:null,false);
  const [hideCompleted,setHideCompleted]=useLocalPreference(preferenceScope?`calendar-hide-completed:${preferenceScope}`:null,false);
  const [workHours,setWorkHours]=useLocalPreference(preferenceScope?`calendar-work-hours:${preferenceScope}`:null,DEFAULT_WORK_HOURS);
  const hours=normalizeWorkHours(workHours);
  const [clock,setClock]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),60000);return()=>clearInterval(timer);},[]);
  const [infoOpen, setInfoOpen] = useState(false);
  const { search: locationSearch, key: locationKey } = useLocation();
  const [day, setDay] = useState(()=>{const requested=new URLSearchParams(locationSearch).get('date');return isCalendarDay(requested)?requested:eventDayKey({startsAt:new Date()},getUserTimeZone(user));});
  const [eventView, setEventView] = useState(() => new URLSearchParams(locationSearch).has('event')?'day':readCalendarView(preferenceScope));
  const [month, setMonth] = useState(() => new Date(Number(day.slice(0,4)), Number(day.slice(5,7))-1, 1));
  const [monthSelectionActive, setMonthSelectionActive] = useState(false);
  const [savedFilters,setSavedFilters]=useLocalPreference(preferenceScope?`calendar-filters:${preferenceScope}`:null,{types:[],categories:[]});
  const [filters, setFilters] = useState(() => ({ ...viewRange(day,eventView,user?.settings?.weekStartsOn), types:Array.isArray(savedFilters?.types)?savedFilters.types:[], categories:Array.isArray(savedFilters?.categories)?savedFilters.categories:[] }));
  const [categoryInput,setCategoryInput]=useState(()=>filters.categories.join(', '));
  const consumedSearch=useRef(null);
  const [fullDay,setFullDay]=useLocalPreference(preferenceScope?`full-day:${preferenceScope}`:null,false);
  const [weekGrid,setWeekGrid]=useLocalPreference(preferenceScope?`week-grid:${preferenceScope}`:null,false);
  const [additionalCalendars,setAdditionalCalendars]=useLocalPreference(!publicView&&user?.id&&calendarId?`calendar-layers:${user.id}:${calendarId}`:null,[]);
  const [selection, setSelection] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [createSlot, setCreateSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [quickMenu,setQuickMenu]=useState(null);
  const [dragging,setDragging]=useState(null);
  const dragRef=useRef(null), clipboard=useRef(null), quickLock=useRef(false), taskMutation=useRef(false), swipe=useRef(null);
  const [hasCopy,setHasCopy]=useState(false);
  const [notice,notify,dismissNotice]=useNotice();
  const {
    calendars,
    calendar,
    loading,
    calendarLoading,
    retryCalendar,
    error,
    setError,
  } = useCalendarSources({
    accessReady,
    status,
    calendarId,
    calendarService,
    initialCalendar,
    initialCalendars,
    t,
  });
  const {
    timelineCalendars,
    eventsLoading,
    eventsError,
    setEventsError,
    events: allEvents,
    setEvents,
    partial,
  } = useCalendarEvents({
    accessReady,
    status,
    calendarId,
    calendarService,
    calendar,
    calendars,
    filters,
    zone,
    additionalCalendars,
    refresh,
    t,
  });
  const applyTaskStatus = useCallback((item, status, sourceId) => {
    const update = (event) => event.id === item.id && (event.calendarId || calendarId) === sourceId
      ? { ...event, status }
      : event;
    setEvents((current) => current.map(update));
    setSelection((current) => current ? update(current) : null);
  }, [calendarId]);
  const updateTaskStatus = useOptimisticTaskStatus(calendarService, applyTaskStatus);
  const events = useMemo(() => allEvents.filter(e => (!hidePast||!isPastEvent(e,clock))&&(!hideCompleted||e.type!=='task'||e.status!=='done')), [allEvents,hidePast,hideCompleted,clock]);
  useRefreshOnFocus(()=>setRefresh(n=>n+1),accessReady&&!busy&&!editorOpen&&!selection&&!quickMenu);
  useEffect(()=>{const timer=setTimeout(()=>{const categories=categoryInput.split(',').map(item=>item.trim().toLowerCase()).filter(Boolean);setFilters(old=>JSON.stringify(old.categories)===JSON.stringify(categories)?old:{...old,categories});},350);return()=>clearTimeout(timer);},[categoryInput]);
  useEffect(()=>{setSavedFilters({types:filters.types,categories:filters.categories});},[filters.types,filters.categories]);
  useEffect(()=>{
    setSelection(null);
    setEditorOpen(false);
    setQuickMenu(null);
    dragRef.current=null;
    setDragging(null);
  },[calendarId]);

  const eventsByDay = useMemo(() => events.reduce((grouped, item) => {
    const day = eventDayKey(item, zone);
    if (day) (grouped[day] ||= []).push(item);
    return grouped;
  }, {}), [zone, events]);
  const startsOn=user?.settings?.weekStartsOn||'monday';
  useEffect(()=>{
    const params=new URLSearchParams(locationSearch),date=params.get('date'),id=params.get('event');
    if(!calendar||calendar.id!==calendarId||!isCalendarDay(date))return;
    const key=calendarId+locationKey+locationSearch;if(consumedSearch.current===key)return;
    if(date!==day||(id&&eventView!=='day')){
      if(id){setCategoryInput('');setFilters(old=>({...old,types:[],categories:[]}));switchView('day',date);}
      else setPlannerDate(date);
      return;
    }
    if(id){
      const item=allEvents.find(e=>e.calendarId===calendarId&&((e.occurrenceId||e.id)===id||e.id===id));
      if(item){consumedSearch.current=key;selectEvent(item);}
      else if(filters.types.length||filters.categories.length){setCategoryInput('');setFilters(old=>({...old,types:[],categories:[]}));}
      else if(!eventsLoading && params.has('searchResult') && !publicView && !id.includes('@')) {
        let active=true;
        calendarService.getEvent(calendarId,id).then(({event})=>{
          if(active){consumedSearch.current=key;selectEvent({...event,calendarId,calendarName:calendar.name});}
        }).catch(()=>{if(active){consumedSearch.current=key;setEventsError(t('calendarView.eventsError'));}});
        return ()=>{active=false;};
      }
    }else consumedSearch.current=key;
  },[calendar,calendarId,locationSearch,locationKey,day,eventView,allEvents,additionalCalendars,filters.types,filters.categories,eventsLoading,publicView,calendarService,t]);
  const days = useMemo(() => daysForMonth(month,startsOn), [month,startsOn]);
  const weekdayKeys=startsOn==='sunday'?['sun','mon','tue','wed','thu','fri','sat']:['mon','tue','wed','thu','fri','sat','sun'];
  const canEdit = !publicView && canWriteCalendar(calendar);
  const eventCalendar=selection&&selection.calendarId&&selection.calendarId!==calendarId?calendars.find(c=>c.id===selection.calendarId):calendar;
  const eventCanEdit=!publicView&&canEditCalendarEvent(eventCalendar,selection,user?.id);
  const eventCanDelete=!publicView&&canDeleteCalendarEvent(eventCalendar);
  const visibleCalendars = calendars.filter((item) => !item.isArchived || item.id === calendarId);
  const calendarSelector=<label className="chrono-current-calendar"><span>{t('ui.calendarWorkspace.selectedCalendar')}</span><select value={calendarId||''} onChange={e=>chooseCalendar(e.target.value)}>{visibleCalendars.map(item=><option key={item.id} value={item.id}>{item.isHolidayCalendar?t('calendarBasics.holidays'):item.name}</option>)}</select></label>;
  useEffect(() => {
    if (!publicView && !calendarId && !loading && visibleCalendars.length) {
      const item = visibleCalendars.find((entry) => entry.isMain && entry.isOwner) || visibleCalendars[0];
      navigate(localizedPath(`/calendars/view/${item.id}`), { replace: true });
    }
  }, [calendarId, loading, calendars, navigate, localizedPath, publicView]);

  function chooseCalendar(id) { if(publicView||id===calendarId)return; navigate(localizedPath(`/calendars/view/${encodeURIComponent(id)}`)+'?date='+encodeURIComponent(day)); }
  function moveMonth(offset) {
    const next = new Date(Number(day.slice(0,4)), Number(day.slice(5,7))-1+offset, 1);
    setMonthSelectionActive(false);
    setPlannerDate(monthRange(next).from);
  }
  function toggleType(type) {
    setFilters((current) => ({ ...current, types: current.types.includes(type)
      ? current.types.filter((item) => item !== type) : [...current.types, type] }));
  }
  function updateCategories(value) {
    setCategoryInput(value);

  }

  const {
    startEdit,
    startEditSeries,
    saveEvent,
    deleteEvent,
    deleteEventSeries,
    sendInvitation,
    canEditEvent,
    canDeleteEvent,
    startDrag,
    endDrag,
    dropEvent,
    quickEdit,
    duplicate,
    quickDelete,
    canChangeTask,
    toggleTask,
  } = createCalendarEventActions({
    calendarService,
    calendarId,
    calendars,
    allEvents,
    zone,
    userId: user?.id,
    publicView,
    canEdit,
    eventCalendar,
    selection,
    editing,
    eventCanEdit,
    eventCanDelete,
    busy,
    eventsLoading,
    quickLock,
    taskMutation,
    dragRef,
    setBusy,
    setEventsError,
    setEvents,
    setSelection,
    setEditing,
    setEditorOpen,
    setRefresh,
    setQuickMenu,
    setDragging,
    setPlannerDate,
    updateTaskStatus,
    notify,
    t,
  });
  function cancelEdit() { setEditorOpen(false); setEditing(null); }
  function openCreate() { createOn(day); }
  function openCreatePage() { if(canEdit) navigate(localizedPath(`/calendars/view/${calendarId}/new`) + '?date=' + encodeURIComponent(day)); }
  function selectEvent(item) { setSelection(item); setEventsError(''); setEditorOpen(false); setEditing(null); }
  function setPlannerDate(key,view=eventView) {
    setDay(key);
    const date=new Date(Number(key.slice(0,4)),Number(key.slice(5,7))-1,1);
    setMonth(date);
    setFilters(current=>{
      const range=viewRange(key,view,startsOn);
      return current.from===range.from&&current.to===range.to?current:{...current,...range};
    });
  }
  function selectMonthDay(key) {
    setMonthSelectionActive(true);
    setPlannerDate(key,'month');
  }
  function switchView(view, selectedDate = day) {
    setEventView(view);
    setMonthSelectionActive(false);
    saveCalendarView(preferenceScope, view);
    setPlannerDate(selectedDate, view);
  }
  const plannerDays=['week','overview'].includes(eventView)?weekDays(day,startsOn):[day];
  useEffect(()=>{if(calendar?.id && eventView!=='agenda')setPlannerDate(day,eventView);},[calendar?.id,startsOn]);
  const plannerLabel=plannerDays.map(d=>new Date(d+'T12:00:00Z').toLocaleDateString(locale,{month:'short',day:'numeric',timeZone:'UTC'}));
  const viewLabels={overview:t('ui.calendarWorkspace.overview'),day:t('ui.calendarWorkspace.day'),week:t('ui.calendarWorkspace.week'),month:t('calendarView.view.month'),year:t('calendarView.view.year'),agenda:t('calendarView.view.agenda')};

  useEffect(()=>{
    if(!calendar||loading||!accessReady)return;
    const key=e=>{
      if(e.defaultPrevented||e.altKey||e.repeat||busy||e.target.closest?.('input,textarea,select,[contenteditable=true]')||document.querySelector('dialog[open]'))return;
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='v'&&clipboard.current&&canEdit){e.preventDefault();void duplicate(clipboard.current,day);return;}
      if(e.metaKey||e.ctrlKey)return;
      if(e.key.toLowerCase()==='n'&&canEdit){e.preventDefault();openCreate();}
      else if(e.key.toLowerCase()==='t'){e.preventDefault();setMonthSelectionActive(false);setPlannerDate(eventDayKey({startsAt:new Date()},zone));}
      else if(['1','2','3','4','5','6'].includes(e.key)){e.preventDefault();switchView(CALENDAR_VIEWS[Number(e.key)-1]);}
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[accessReady,calendar,loading,day,eventView,canEdit,startsOn,busy,zone,allEvents]);
  if (status === 'loading' || loading) return <PageTemplate><BlobMascot mood="loading" compact /><p role="status">{t('common.loading')}</p></PageTemplate>;
  if (!publicView && status !== 'authenticated') return <PageTemplate><p>{t('calendarView.signInBefore')}<Link to={localizedPath('/login')}>{t('common.signIn')}</Link>{t('calendarView.signInAfter')}</p></PageTemplate>;

  const today=eventDayKey({startsAt:new Date()},zone);
  const todayRange=viewRange(today,eventView,startsOn);
  const atToday=day===today&&(eventView!=='agenda'||(filters.from===todayRange.from&&filters.to===todayRange.to));
  const agendaDateLabel=value=>new Date(value+'T12:00:00Z').toLocaleDateString(locale,{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const title=eventView==='agenda'?`${agendaDateLabel(filters.from)} – ${agendaDateLabel(filters.to)}`:eventView==='year'?day.slice(0,4):['week','overview'].includes(eventView)?plannerLabel[0]+' – '+plannerLabel[6]:eventView==='day'?new Date(day+'T12:00:00Z').toLocaleDateString(locale,{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}):new Date(day+'T12:00:00Z').toLocaleDateString(locale,{month:'long',year:'numeric',timeZone:'UTC'});
  const miniMonth=month.toLocaleDateString(locale,{month:'long',year:'numeric'});
  const eventKey=e=>(e.calendarId||calendarId)+':'+(e.occurrenceId||e.id);
  const typeName=type=>type==='arrangement'?t('ui.calendarWorkspace.meetings'):t('calendarView.type.'+type);
  const selectedEvents=(eventsByDay[day]||[]).slice().sort((a,b)=>String(a.startsAt||a.deadline||a.remindAt||a.date).localeCompare(String(b.startsAt||b.deadline||b.remindAt||b.date)));
  function navigatePeriod(direction){
    if(eventView==='year')setPlannerDate(shiftYear(day,direction));
    else if(eventView==='month'||eventView==='agenda')moveMonth(direction);
    else setPlannerDate(shiftDay(day,direction*(['week','overview'].includes(eventView)?7:1)));
  }
  function createOn(key, minute = null, duration = null){if(!isCalendarDay(key))return;setPlannerDate(key);if(!canEdit||busy||quickLock.current)return;setSelection(null);setEditing(null);setEventsError('');setCreateSlot({day:key,minute,duration});setEditorOpen(true);}
  const mobileList=narrow&&mobileLayout==='list'&&['overview','day','week'].includes(eventView);
  const horizontal=eventView==='day'||eventView==='week'&&!weekGrid;
  const rangeLabel = eventView==='week'||eventView==='overview' ? (t('ui.calendarWorkspace.week')+' ')+weekRowNumber(plannerDays[0],startsOn) : null;
  return <CalendarEventActionsProvider value={{canChange:canChangeTask,toggle:toggleTask,busy:busy||eventsLoading,zone:zone,timeFormat,canEditEvent,context:setQuickMenu,dragging,startDrag,endDrag,drop:dropEvent,resizeEnabled:horizontal||eventView==='week'}}><section style={calendarAccentStyle(calendar?.color)} className={'chrono-calendar chrono-mode-'+eventView+(horizontal?' chrono-mode-horizontal':'')+(dragging?' ux-dragging':'')+(narrow?' ux-narrow-calendar':'')}>
    <header className="chrono-heading">
      <div><h1>{t('ui.calendarWorkspace.calendar')}</h1><p>{calendar?.name?calendar.name+' · ':''}{zone}</p></div>
      <div className="chrono-heading-actions">
        <div className="chrono-segments" role="group" aria-label={t('calendarView.event.viewSwitch')}>
          {CALENDAR_VIEWS.map(view=><button key={view} type="button" aria-pressed={eventView===view} onClick={()=>switchView(view)}>{viewLabels[view]}</button>)}
        </div>
        {narrow&&["overview","day","week"].includes(eventView)&&<button type="button" className="ux-mobile-layout-toggle" onClick={()=>setMobileLayout(v=>v==="list"?"grid":"list")} aria-label={mobileList?(t('ui.calendarWorkspace.showGrid')):(t('ui.calendarWorkspace.showList'))}>{mobileList?(t('ui.calendarWorkspace.grid')):(t('ui.calendarWorkspace.list'))}</button>}
        {hasCopy&&canEdit&&<button type="button" className="ux-paste" disabled={busy} onClick={()=>clipboard.current&&void duplicate(clipboard.current,day)}>{t('ui.calendarWorkspace.pasteEvent')}</button>}
        {canEdit&&<button className="chrono-primary" type="button" onClick={openCreatePage}><Icon name="plus" size={18}/>{t('calendarView.event.create')}</button>}
      </div>
    </header>
    {error&&(calendar||!calendarId)&&<p className="chrono-notice" role="alert">{error}</p>}
    {calendarId&&!calendar&&!calendarLoading&&!loading?<div className="chrono-empty" role="alert">
      <p>{error||t('calendarView.unavailable')}</p>
      <button type="button" onClick={()=>{setError('');retryCalendar();}}>{t('common.retry')}</button>
      {!publicView&&<Link to={localizedPath('/calendars')}>{t('calendarView.manageCalendars')}</Link>}
    </div>:!calendarId&&!calendars.length?<div className="chrono-empty">{t('calendarView.empty')} {!publicView&&<Link to={localizedPath('/calendars')}>{t('calendarView.manageCalendars')}</Link>}</div>:calendar&&<div className="chrono-layout">
      <aside className="chrono-rail">
        <section className="chrono-mini">
          <div className="chrono-mini-head"><strong>{miniMonth}</strong><div><button type="button" aria-label={t('calendarView.previousMonth')} onClick={()=>setMonth(old=>new Date(old.getFullYear(),old.getMonth()-1,1))}><Icon name="chevron-left" size={16}/></button><button type="button" aria-label={t('calendarView.nextMonth')} onClick={()=>setMonth(old=>new Date(old.getFullYear(),old.getMonth()+1,1))}><Icon name="chevron-right" size={16}/></button></div></div>
          <div className="chrono-mini-grid"><span className="chrono-week-number" title="ISO 8601">#</span>{weekdayKeys.map(k=><span key={k}>{t('calendarView.weekday.'+k).slice(0,2)}</span>)}{days.map((d,index)=><Fragment key={d?.key||'blank'+index}>{index%7===0&&<span className="chrono-week-number">{weekRowNumber(shiftDay(days.slice(index,index+7).find(Boolean).key,-days.slice(index,index+7).findIndex(Boolean)),startsOn)}</span>}{d?<button type="button" key={d.key} className={(d.key===day?'selected ':'')+(d.key===today?'today':'')} aria-pressed={d.key===day} onClick={()=>setPlannerDate(d.key)}>{d.day}</button>:<span/>}</Fragment>)}</div>
        </section>
        <section className="chrono-sources">
          <div className="chrono-rail-head"><h2>{publicView?(t('ui.calendarWorkspace.calendar')):(t('ui.calendarWorkspace.myCalendars'))}</h2>{!publicView&&<Link title={t('calendarView.manageCalendars')} aria-label={t('calendarView.manageCalendars')} to={localizedPath('/calendars')}><Icon name="settings" size={17}/></Link>}</div>
          {calendarSelector}
          {visibleCalendars.map(item=><div className="chrono-source" key={item.id}><input type="checkbox" aria-label={item.name} checked={item.id===calendarId||additionalCalendars.includes(item.id)} disabled={item.id===calendarId} onChange={()=>setAdditionalCalendars(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id])}/><i style={{background:item.color||'var(--chronos-accent)'}}/><button type="button" aria-pressed={item.id===calendarId} onClick={()=>chooseCalendar(item.id)}>{item.isHolidayCalendar?t('calendarBasics.holidays'):item.name}</button></div>)}
          <details className="chrono-info" open={infoOpen} onToggle={e=>setInfoOpen(e.currentTarget.open)}><summary>{t('calendarView.infoTab')}</summary><p>{calendar.name} · {calendarRoleLabel(t,calendar.role)}</p><p>{calendar.description||t('calendarShare.noDescription')}</p><p>{calendar.countryCode||t('calendarView.notSet')}</p><p>{t('calendarView.defaultDuration')}: {calendar.defaultEventDurationMinutes} min</p><p>{t('calendarView.defaultView')}: {t('calendarView.view.'+calendar.defaultView)}</p><p>{t('calendarView.createdAt')}: {calendar.createdAt?new Date(calendar.createdAt).toLocaleDateString(locale):t('calendarView.notSet')}</p></details>
        </section>
        <section className="chrono-day-preview">
          <div className="chrono-rail-head"><h2>{new Date(day+'T12:00:00Z').toLocaleDateString(locale,{month:'short',day:'numeric',timeZone:'UTC'})}</h2><span>{eventsLoading?'—':selectedEvents.length}</span></div>
          {eventsLoading?<p>{t('common.loading')}</p>:selectedEvents.length?selectedEvents.slice(0,6).map(e=><CalendarEventButton event={e} className="chrono-preview-event" key={eventKey(e)} onClick={()=>selectEvent(e)}><EventSymbol event={e} size={13}/><span><strong>{e.title}</strong><small>{eventDateLabel(e,locale,zone,timeFormat)}</small></span></CalendarEventButton>):<p>{t('calendarView.noEvents')}</p>}
        </section>
      </aside>
      <div className="chrono-board">
        <div className="chrono-toolbar">
          {(narrow||['overview','month','year'].includes(eventView)||horizontal)&&<div className="chrono-selected-inline"><span>{t('ui.calendarWorkspace.calendars')}</span><details className="chrono-filter chrono-overview-sources"><summary aria-label={t('calendarView.chooseCalendar')}><b>{calendar.isHolidayCalendar?t('calendarBasics.holidays'):calendar.name}</b><Icon name="chevron-down" size={15}/></summary><div className="chrono-filter-pop"><label>{t('ui.calendarWorkspace.date')}<DateField value={day} onChange={e=>{if(e.target.value)setPlannerDate(e.target.value)}}/></label>{calendarSelector}{!publicView&&<><strong>{t('ui.calendarWorkspace.additionalCalendars')}</strong>{visibleCalendars.map(item=><div className="chrono-source" key={item.id}><input type="checkbox" aria-label={item.name} checked={item.id===calendarId||additionalCalendars.includes(item.id)} disabled={item.id===calendarId} onChange={()=>setAdditionalCalendars(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id])}/><i style={{background:item.color||'var(--chronos-accent)'}}/><span>{item.name}</span></div>)}<Link to={localizedPath('/calendars')}>{t('calendarView.manageCalendars')}</Link></>}</div></details></div>}<div className="chrono-period"><button type="button" aria-label={t('ui.calendarWorkspace.previous')} onClick={()=>navigatePeriod(-1)}><Icon name="chevron-left" size={19}/></button><h2>{title}</h2>{rangeLabel&&<span className="chrono-week-label">{rangeLabel}</span>}<button type="button" aria-label={t('ui.calendarWorkspace.next')} onClick={()=>navigatePeriod(1)}><Icon name="chevron-right" size={19}/></button><button className="chrono-today" type="button" disabled={atToday} onClick={()=>{setMonthSelectionActive(false);setPlannerDate(today);}}>{t('calendarView.goToToday')}</button></div>
          <div className="chrono-tools">{eventView==='week'&&<button type="button" className="chrono-hours" aria-pressed={weekGrid} onClick={()=>setWeekGrid(v=>!v)}>{weekGrid?(t('ui.calendarWorkspace.grid')):(t('ui.calendarWorkspace.horizontal'))}</button>}{['week','day'].includes(eventView)&&<button type="button" className="chrono-hours" aria-pressed={fullDay} onClick={()=>setFullDay(v=>!v)}>{t('ui.calendarWorkspace.twentyFourHours')}</button>}{['week','day'].includes(eventView)&&<details className="chrono-filter chrono-work-hours"><summary>{t('ui.calendarWorkspace.workingHours')}<Icon name="chevron-down" size={15}/></summary><div className="chrono-filter-pop"><label>{t('ui.calendarWorkspace.start')}<select value={hours.start} onChange={e=>setWorkHours({start:Number(e.target.value),end:hours.end})}>{Array.from({length:hours.end},(_,h)=><option key={h} value={h}>{formatEventTime(new Date(Date.UTC(2000,0,1,h%24)),locale,'UTC',timeFormat)}</option>)}</select></label><label>{t('ui.calendarWorkspace.end')}<select value={hours.end} onChange={e=>setWorkHours({start:hours.start,end:Number(e.target.value)})}>{Array.from({length:24-hours.start},(_,i)=>hours.start+i+1).map(h=><option key={h} value={h}>{formatEventTime(new Date(Date.UTC(2000,0,1,h%24)),locale,'UTC',timeFormat)}</option>)}</select></label><small>{t('ui.calendarWorkspace.outsideWorkingHours')}</small><button type="button" onClick={()=>setWorkHours(DEFAULT_WORK_HOURS)}>{t('ui.calendarWorkspace.reset')}</button></div></details>}<details className="chrono-filter"><summary>{t('ui.calendarWorkspace.filters')}{filters.types.length+filters.categories.length>0&&<span>{filters.types.length+filters.categories.length}</span>}<Icon name="chevron-down" size={15}/></summary><div className="chrono-filter-pop"><strong>{t('ui.calendarWorkspace.display')}</strong><label><input type="checkbox" checked={hidePast} onChange={e=>setHidePast(e.target.checked)}/>{t('ui.calendarWorkspace.hidePast')}</label><label><input type="checkbox" checked={hideCompleted} onChange={e=>setHideCompleted(e.target.checked)}/>{t('ui.calendarWorkspace.hideCompleted')}</label><strong>{t('calendarView.types')}</strong>{EVENT_TYPES.map(type=><label key={type}><input type="checkbox" checked={filters.types.includes(type)} onChange={()=>toggleType(type)}/>{typeName(type)}</label>)}<label className="chrono-filter-categories">{t('calendarView.categories')}<input value={categoryInput} onChange={e=>updateCategories(e.target.value)} placeholder={t('calendarView.categoriesPlaceholder')}/></label><button type="button" onClick={()=>{setCategoryInput('');setHidePast(false);setHideCompleted(false);setFilters(old=>({...old,types:[],categories:[]}));}}>{t('ui.calendarWorkspace.reset')}</button></div></details></div>
        </div>
        {horizontal&&<div className="chrono-day-strip">{weekDays(day,startsOn).map(key=><button type="button" key={key} aria-pressed={key===day} onClick={()=>setPlannerDate(key)}><small>{new Date(key+'T12:00:00Z').toLocaleDateString(locale,{weekday:'short',timeZone:'UTC'})}</small><strong>{Number(key.slice(-2))}</strong>{key===today&&<i/>}</button>)}</div>}
        {eventView==='agenda'&&<div className="chrono-range"><label>{t('calendarView.from')}<DateField required value={filters.from} onValueChange={value=>setFilters(old=>updateAgendaRange(old,'from',value))}/></label><label>{t('calendarView.to')}<DateField required value={filters.to} onValueChange={value=>setFilters(old=>updateAgendaRange(old,'to',value))}/></label></div>}
        {eventsError&&<p role="alert" className="chrono-notice">{eventsError}<button type="button" onClick={()=>setRefresh(n=>n+1)}>{t('common.retry')}</button></p>}
        {partial&&<p role="status" className="chrono-notice">{t('ui.calendarWorkspace.partialCalendars')}</p>}
        <div className="chrono-view" aria-busy={eventsLoading} onTouchStart={e=>{if(e.touches.length===1&&!e.target.closest("button,input,select,textarea"))swipe.current={x:e.touches[0].clientX,y:e.touches[0].clientY};else swipe.current=null;}} onTouchEnd={e=>{const start=swipe.current;swipe.current=null;if(!start||!["day","week","overview"].includes(eventView))return;const p=e.changedTouches[0];const dx=p.clientX-start.x,dy=p.clientY-start.y;if(Math.abs(dx)>85&&Math.abs(dx)>Math.abs(dy)*1.8)navigatePeriod(dx<0?1:-1);}}>
          {eventsLoading&&!mobileList&&<div className="chrono-loading" role="status">{t('common.loading')}</div>}
          {mobileList&&<MobileAgenda events={events} days={plannerDays} day={day} zone={zone} timeFormat={timeFormat} loading={eventsLoading} error={eventsError} partial={partial} canEdit={canEdit} onSelect={selectEvent} onCreate={createOn} onDaySelect={setPlannerDate}/> }
          {!mobileList&&eventView==='overview'&&<CalendarOverview events={events} days={plannerDays} day={day} today={today} zone={zone} timeFormat={timeFormat} loading={eventsLoading} error={eventsError} partial={partial} onSelect={selectEvent} onDaySelect={setPlannerDate} onView={switchView} onCreate={openCreate} canEdit={canEdit}/>}
          {!mobileList&&horizontal&&<DayPlanner view={eventView} days={plannerDays} events={events} calendars={timelineCalendars} day={day} zone={zone} timeFormat={timeFormat} workHours={hours} fullDay={fullDay} loading={eventsLoading} error={eventsError} partial={partial} onSelect={selectEvent} onCreate={openCreate} onCreateAt={createOn} canEdit={canEdit&&!busy} onDaySelect={setPlannerDate}/>}
          {!mobileList&&eventView==='week'&&weekGrid&&<PlannerGrid key={eventView} view={eventView} days={plannerDays} events={events} calendars={timelineCalendars} zone={zone} timeFormat={timeFormat} onSelect={selectEvent} selectedDay={day} onDaySelect={setPlannerDate} fullDay={fullDay} workHours={hours} canEdit={canEdit&&!eventsLoading&&!busy} onCreateAt={createOn}/>}
          {eventView==='month'&&<MonthPlanner day={day} selectedDay={monthSelectionActive?day:null} today={today} startsOn={startsOn} events={events} zone={zone} timeFormat={timeFormat} calendarName={calendar.name} loading={eventsLoading} error={eventsError} partial={partial} canEdit={canEdit} onDaySelect={selectMonthDay} onSelect={selectEvent} onCreate={createOn}/>}
          {eventView==='year'&&<YearPlanner day={day} today={today} startsOn={startsOn} events={events} zone={zone} timeFormat={timeFormat} onDaySelect={key=>switchView('day',key)} onMonthSelect={key=>switchView('month',key)}/>}
          {eventView==='agenda'&&<FittedAgenda eventsByDay={eventsByDay} locale={locale} t={t} zone={zone} timeFormat={timeFormat} onSelect={selectEvent} typeName={typeName} loading={eventsLoading}/>} 
        </div>
        <footer className="chrono-footer"><span>{eventsLoading?'—':events.length} {t('ui.calendarWorkspace.events')}{partial?' · '+(t('ui.calendarWorkspace.partialData')):''}</span><span>{t('ui.calendarWorkspace.creatingIn')} <strong>{calendar.name}</strong></span></footer>
      </div>
    </div>}
    {(selection||editorOpen)&&calendar&&<EventDialog busy={busy} label={t('calendarView.event.details')} onClose={()=>{setSelection(null);cancelEdit()}}>
      {eventsError&&<p role="alert" className="event-dialog-error">{eventsError}</p>}
      {selection&&!editorOpen&&eventCalendar&&<EventDetails key={eventKey(selection)} onInvite={sendInvitation} event={selection} calendar={eventCalendar} displayZone={zone} timeFormat={timeFormat} onClose={()=>setSelection(null)} onEdit={startEdit} onEditSeries={startEditSeries} onDelete={deleteEvent} onDeleteSeries={deleteEventSeries} onQuickActions={()=>{const item=selection;setSelection(null);setQuickMenu(item);}} canEdit={eventCanEdit} canDelete={eventCanDelete} canInvite={eventCanEdit} busy={busy}/>}
      {editorOpen&&<div className="calendar-editor-shell"><EventEditor key={editing?.occurrenceId||editing?.id||'new'} event={editing} initialDay={editing?day:createSlot?.day||day} initialMinute={editing?null:createSlot?.minute} initialDuration={editing?null:createSlot?.duration} calendar={editing?eventCalendar:calendar} displayZone={zone} timeFormat={timeFormat} saving={busy} onSave={saveEvent} onCancel={cancelEdit}/></div>}
    </EventDialog>}
    {quickMenu&&<EventQuickMenu key={eventIdentity(quickMenu)} event={quickMenu} zone={zone} timeFormat={timeFormat} busy={busy} canDelete={canDeleteEvent(quickMenu)} onClose={()=>setQuickMenu(null)} onOpen={()=>{const item=quickMenu;setQuickMenu(null);selectEvent(item);}} onPatch={values=>quickEdit(quickMenu,values)} onCopy={()=>{clipboard.current=quickMenu;setHasCopy(true);setQuickMenu(null);notify(t('ui.calendarWorkspace.copiedSelectDate'));}} onDuplicate={()=>void duplicate(quickMenu)} onDelete={()=>void quickDelete(quickMenu)}/>}
    <Notice notice={notice} onDismiss={dismissNotice} undoLabel={t('ui.calendarWorkspace.undo')} closeLabel={t('ui.calendarWorkspace.dismiss')}/>
  </section></CalendarEventActionsProvider>;
}
