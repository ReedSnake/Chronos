import { CalendarEventButton, EventStatus } from './CalendarEventActions';
import { EventPreviewButton } from './EventPreviewButton';
import { useLocale } from '../../i18n/LocaleProvider';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { eventDayKey } from './eventForm';
import { dayBlocks } from './PlannerGrid';
import './calendar-overview.css';

const keyOf=e=>e.calendarId+':'+(e.occurrenceId||e.id);
const timeOf=e=>e.type==='task'?e.deadline:e.type==='reminder'?e.remindAt:e.startsAt;
const sortEvents=(a,b)=>String(timeOf(a)||a.date||'').localeCompare(String(timeOf(b)||b.date||''));

export function overviewModel(events,days,day,zone){
 const active=events.filter(e=>e.status!=='canceled');
 const week=active.filter(e=>days.includes(eventDayKey(e,zone))||e.type==='arrangement'&&days.some(d=>dayBlocks([e],d,zone).blocks.length));
 const tasks=week.filter(e=>e.type==='task').sort(sortEvents);
 const meetings=week.filter(e=>e.type==='arrangement').sort(sortEvents);
 const reminders=week.filter(e=>e.type==='reminder').sort(sortEvents);
 const done=tasks.filter(e=>e.status==='done').length;
 const daily=days.map(d=>{
  const blocks=dayBlocks(week,d,zone).blocks;
  return {day:d,count:blocks.length+week.filter(e=>e.type==='holiday'&&eventDayKey(e,zone)===d).length};
 });
 const schedule=dayBlocks(week,day,zone).blocks.map(b=>({...b.event,displayMinute:b.start,displayEnd:b.end,point:b.point}));
 const holidays=week.filter(e=>e.type==='holiday'&&eventDayKey(e,zone)===day);
 return {tasks,meetings,reminders,done,daily,schedule:[...holidays,...schedule]};
}


function useOverviewLabels(zone, timeFormat) {
  const {locale,t}=useLocale();
  const timeLabel=n=>{
    if(timeFormat!=='12h')return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    return new Date(Date.UTC(2000,0,1,Math.floor(n/60),n%60)).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'UTC'});
  };
  const dateTime=e=>timeOf(e)?new Date(timeOf(e)).toLocaleString(locale,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:zone,...(timeFormat?{hour12:timeFormat==='12h'}:{})}):e.date;
  const typeName=e=>e.type==='arrangement'?(t('ui.inline.features.events.calendarOverview.meeting-6beab3')):t('calendarView.type.'+e.type);
  return {locale,t,timeLabel,dateTime,typeName};
}

export function OverviewWeek({days,day,today,onDaySelect}) {
  const {locale, t}=useLocale();
  return <div className="overview-week">{days.map(d=><button key={d} type="button" aria-current={d===today?'date':undefined} aria-pressed={day===d} onClick={()=>onDaySelect(d)}><small>{new Date(d+'T12:00:00Z').toLocaleDateString(locale,{weekday:'short',timeZone:'UTC'})}</small><strong>{Number(d.slice(-2))}</strong></button>)}</div>;
}

export function OverviewScheduleList({schedule,onSelect,loading,error,timeFormat}) {
  const {t,timeLabel,typeName}=useOverviewLabels('UTC',timeFormat);
  const empty=label=><p className="overview-empty">{loading?t('common.loading'):error||label}</p>;
  return <div className="overview-schedule-list">{loading||error?empty(''):schedule.length?schedule.map(e=><div className="overview-slot" key={keyOf(e)}><span>{e.displayMinute==null?(t('ui.inline.features.events.calendarOverview.all-day-764727')):timeLabel(e.displayMinute)}</span><CalendarEventButton event={e} onClick={()=>onSelect(e)} className={e.type==='arrangement'?'meeting':''}><strong>{e.title}</strong><small>{e.point||e.displayEnd==null?typeName(e):timeLabel(e.displayMinute)+' – '+timeLabel(e.displayEnd)}</small></CalendarEventButton></div>):empty(t('ui.inline.features.events.calendarOverview.nothing-planned-for-this-day-9b2588'))}</div>;
}

export function OverviewTasksTable({tasks,zone,onSelect,loading,error,timeFormat,emptyLabel}) {
  const {t,dateTime}=useOverviewLabels(zone,timeFormat);
  const empty=label=><p className="overview-empty">{loading?t('common.loading'):error||label}</p>;
  return <>{loading||error?empty(''):tasks.length?<div className="overview-table"><div className="overview-table-head"><span>{t('ui.inline.features.events.calendarOverview.task-d191db')}</span><span>{t('ui.inline.features.events.calendarOverview.deadline-127756')}</span><span>{t('ui.inline.features.events.calendarOverview.status-f94deb')}</span></div>{tasks.map(e=><CalendarEventButton event={e} key={keyOf(e)} onClick={()=>onSelect(e)}><span><strong>{e.title}</strong><small>{e.calendarName}</small></span><small>{dateTime(e)}</small><EventStatus event={e}/></CalendarEventButton>)}</div>:empty(emptyLabel||(t('ui.inline.features.events.calendarOverview.no-tasks-this-week-be11f3')))}</>;
}

export function OverviewUpcomingList({events,zone,onSelect,loading,error,timeFormat,emptyLabel,light=false}) {
  const {t,dateTime,typeName}=useOverviewLabels(zone,timeFormat);
  const empty=label=><p className="overview-empty">{loading?t('common.loading'):error||emptyLabel||label}</p>;
  return <>{loading||error?empty(''):events.length?<div className={light?"overview-meeting-list overview-week-plan-list":"overview-meeting-list"}>{events.map(e=>light?<CalendarEventButton event={e} key={keyOf(e)} onClick={()=>onSelect(e)}><span className="weekly-event-symbol"><Icon name={e.type==='task'?'checkbox':e.type==='reminder'?'bell':'calendar-event'} size={17}/></span><span><strong>{e.title}</strong><small>{dateTime(e)} · {typeName(e)}</small></span></CalendarEventButton>:<EventPreviewButton event={e} zone={zone} key={keyOf(e)} onClick={()=>onSelect(e)}><Icon name={e.type==='reminder'?'bell':e.type==='task'?'checkbox':'calendar-event'} size={15}/><span><strong>{e.title}</strong><small>{dateTime(e)} · {typeName(e)}</small></span></EventPreviewButton>)}</div>:empty(t('ui.inline.features.events.calendarOverview.no-events-this-week-db4989'))}</>;
}

export function OverviewCompletion({tasks,unknown}) {
  const {locale, t}=useLocale();
  const done=tasks.filter(e=>e.status==='done').length;
  const val=n=>unknown?'—':n;
  const percent=tasks.length?Math.round(done/tasks.length*100):0;
  return <><div className="overview-ring" style={{'--done':unknown?'0%':percent+'%'}}><div><strong>{unknown?'—':percent+'%'}</strong><small>{t('ui.inline.features.events.calendarOverview.completed-47c1c2')}</small></div></div><div className="overview-ring-labels"><span>{val(done)} {t('ui.inline.features.events.calendarOverview.done-c96d81')}</span><span>{val(tasks.length-done)} {t('ui.inline.features.events.calendarOverview.left-80a3dc')}</span></div></>;
}

export function CalendarOverview({events,days,day,today,zone,timeFormat,loading,error,partial,onSelect,onDaySelect,onView,onCreate,canEdit}){
 const {locale,t}=useLocale();
 const model=overviewModel(events,days,day,zone);
 const {tasks,meetings,reminders,done,daily,schedule}=model;
 const unknown=loading||error||partial;
 const val=n=>unknown?'—':n;
 const percent=tasks.length?Math.round(done/tasks.length*100):0;
 const dateLabel=d=>new Date(d+'T12:00:00Z').toLocaleDateString(locale,{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 const arrow=(view,label)=><button type="button" className="overview-arrow" title={label} aria-label={label} onClick={()=>onView(view)}><Icon name="arrow-up-right" size={18}/></button>;
 return <div className="calendar-overview" aria-busy={loading}>
  <div className="overview-top">
   <section className="overview-progress"><div><span>{t('ui.inline.features.events.calendarOverview.weekly-task-progress-3c1ffe')}</span><strong>{val(done)} / {val(tasks.length)}</strong></div><div className="overview-progress-track" role="img" aria-label={unknown?'—':percent+'%'}><i style={{width:unknown?0:percent+'%'}}/></div></section>
   <div className="overview-counts">{[[t('ui.inline.features.events.calendarOverview.meetings-8a60cc'),meetings.length],[t('ui.inline.features.events.calendarOverview.tasks-cbae4f'),tasks.length],[t('ui.inline.features.events.calendarOverview.reminders-c5ceca'),reminders.length]].map(([label,n])=><div key={label}><strong>{val(n)}</strong><span>{label}</span></div>)}</div>
  </div>
  <div className="overview-grid">
   <section className="overview-card overview-schedule">
    <header><h3>{t('ui.inline.features.events.calendarOverview.schedule-116140')}</h3>{arrow('day',t('ui.inline.features.events.calendarOverview.open-day-bb61fc'))}</header>
    <OverviewWeek days={days} day={day} today={today} onDaySelect={onDaySelect}/>
    <p className="overview-date">{dateLabel(day)}</p>
    <OverviewScheduleList schedule={schedule} onSelect={onSelect} loading={loading} error={error} timeFormat={timeFormat}/>
    {canEdit&&<button className="overview-add" type="button" onClick={onCreate}><Icon name="plus" size={16}/>{t('calendarView.event.create')}</button>}
   </section>
   <section className="overview-card overview-tasks"><header><h3>{t('ui.inline.features.events.calendarOverview.tasks-this-week-3e5622')}</h3>{arrow('agenda',t('ui.inline.features.events.calendarOverview.open-agenda-41feb6'))}</header>
    <OverviewTasksTable tasks={tasks} zone={zone} onSelect={onSelect} loading={loading} error={error} timeFormat={timeFormat}/>
   </section>
   <section className="overview-card overview-meetings"><header><h3>{t('ui.inline.features.events.calendarOverview.meetings-reminders-34a8f4')}</h3>{arrow('day',t('ui.inline.features.events.calendarOverview.open-day-bb61fc'))}</header>
    <OverviewUpcomingList events={[...meetings,...reminders].sort(sortEvents)} zone={zone} onSelect={onSelect} loading={loading} error={error} timeFormat={timeFormat}/>
   </section>
   <section className="overview-card overview-activity"><header><h3>{t('ui.inline.features.events.calendarOverview.weekly-activity-69c4c0')}</h3>{arrow('week',t('ui.inline.features.events.calendarOverview.open-week-6ccf47'))}</header><div className="overview-bars">{daily.map(d=><button type="button" key={d.day} onClick={()=>onDaySelect(d.day)} aria-pressed={d.day===day}><strong>{val(d.count)}</strong><span><i style={{height:unknown?'0%':d.count/Math.max(1,...daily.map(x=>x.count))*100+'%'}}/></span><small>{new Date(d.day+'T12:00:00Z').toLocaleDateString(locale,{weekday:'short',timeZone:'UTC'})}</small></button>)}</div></section>
   <section className="overview-card overview-completion"><header><h3>{t('ui.inline.features.events.calendarOverview.task-completion-babfd8')}</h3></header><OverviewCompletion tasks={tasks} unknown={unknown}/></section>
  </div>
 </div>;
}
