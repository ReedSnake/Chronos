import { useEffect, useRef, useState } from 'react';
import { CalendarEventButton, EventSymbol, EventStatus } from '../events/CalendarEventActions';
import { formatEventTime } from '../events/timeDisplay';
import { SkeletonRows, EmptyState } from '../ui/Feedback';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';

export function FittedAgenda({eventsByDay,locale,t,zone,timeFormat,onSelect,typeName,loading}) {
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

