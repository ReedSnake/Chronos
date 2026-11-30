import { DateField } from '../../components/forms/DateField';
import { ClockField } from './ClockField';
import { useState } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { toCalendarInput } from './eventForm';
import { canMoveEvent,eventTimeField } from './eventQuickModel';
import { EventDialog } from './EventDialog';

export function EventQuickMenu({event,zone,timeFormat,busy,onClose,onOpen,onPatch,onCopy,onDuplicate,onDelete,canDelete=false}) {
  const {locale,t}=useLocale();
  const [title,setTitle]=useState(event.title);
  const [time,setTime]=useState(canMoveEvent(event)?toCalendarInput(event[eventTimeField(event)],zone):'');
  const [duration,setDuration]=useState(event.type==='arrangement'?Math.round((Date.parse(event.endsAt)-Date.parse(event.startsAt))/60000):60);
  const [quick,setQuick]=useState(false);
  const [status,setStatus]=useState(event.status||'todo');
  return <EventDialog label={event.title} onClose={onClose} busy={busy}>
    <div className="ux-quick-menu">
      <header><strong>{event.title}</strong><button type="button" aria-label={t('ui.inline.features.events.eventQuickMenu.close-58a3d3')} onClick={onClose} disabled={busy}><Icon name="x" size={17}/></button></header>
      {quick?<form onSubmit={e=>{e.preventDefault();onPatch({title:title.trim(),time,duration:Number(duration),status});}}>
        <label>{t('ui.inline.features.events.eventQuickMenu.title-350010')}<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={200}/></label>
        {event.type==='task'&&<label>{t('calendarView.event.status')}<select value={status} onChange={e=>setStatus(e.target.value)}>{['todo','in_progress','done'].map(s=><option key={s} value={s}>{t('statuses.'+s)}</option>)}</select></label>}
        {canMoveEvent(event)&&<label>{t('ui.inline.features.events.eventQuickMenu.date-and-time-a608f5')}<DateField aria-label={t('ui.inline.features.events.eventQuickMenu.date-4d64e3')} value={time.slice(0,10)} onChange={e=>setTime(e.target.value+'T'+time.slice(11,16))} required/><ClockField value={time.slice(11,16)} timeFormat={timeFormat} label={t('ui.inline.features.events.eventQuickMenu.time-b39586')} disabled={busy} onChange={value=>setTime(time.slice(0,10)+'T'+value)}/></label>}
        {canMoveEvent(event)&&event.type==='arrangement'&&<label>{t('ui.inline.features.events.eventQuickMenu.duration-min-493627')}<input type="number" min="15" max="10080" value={duration} onChange={e=>setDuration(e.target.value)} required/></label>}
        <button className="ux-primary" type="submit" disabled={busy||!title.trim()}>{t('ui.inline.features.events.eventQuickMenu.save-957488')}</button>
      </form>:<div className="ux-menu-actions">
        <button type="button" onClick={()=>setQuick(true)} disabled={busy||event.isRecurring}>{t('ui.inline.features.events.eventQuickMenu.quick-edit-64f0f1')}</button>
        <button type="button" onClick={onOpen} disabled={busy}>{t('ui.inline.features.events.eventQuickMenu.open-details-7a3e23')}</button>
        <button type="button" onClick={onCopy} disabled={busy}>{t('ui.inline.features.events.eventQuickMenu.copy-event-29d1aa')}</button>
        <button type="button" onClick={onDuplicate} disabled={busy}>{t('ui.inline.features.events.eventQuickMenu.duplicate-event-d94379')}</button>
        {canDelete && <button type="button" className="ux-danger" onClick={onDelete} disabled={busy}>{t('calendarView.event.delete')}</button>}
      </div>}
    </div>
  </EventDialog>;
}
