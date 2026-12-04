import { DateField } from '../../components/forms/DateField';
import { ClockField } from './ClockField';
import { useAuth } from '../auth/AuthContext';
import { seedEventTime } from './calendarInteractions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TablerIcon } from '../../components/layout/TablerIcon';
import './event-surface.css';
import { useLocale } from '../../i18n/LocaleProvider';
import { buildEventPayload, defaultEventDraft, draftFromEvent, eventColorForType, EVENT_TYPES, RECURRENCE_INTERVALS } from './eventForm';
import { getUserTimeZone } from '../../utils/timeZone';

export function EventEditor({ event = null, calendar, saving, onSave, onCancel, initialType = 'arrangement', initialDay = null, initialMinute = null, initialDuration = null, initialStatus = 'todo', displayZone, timeFormat, calendarSelector = null }) {
  const { t, locale } = useLocale();

  const [tab, setTab] = useState('info');
  const [advancedOpen,setAdvancedOpen]=useState(Boolean(event?.isRecurring));
  const {user}=useAuth();
  const timeZone = displayZone || getUserTimeZone(user);
  const format = timeFormat || user?.settings?.timeFormat || '24h';
  function makeDraft(type) {
    const value=defaultEventDraft(type,timeZone,calendar.defaultEventDurationMinutes);
    if(type==='task'&&['todo','in_progress','done'].includes(initialStatus))value.status=initialStatus;
    if(initialDay){
      const delta=Math.round((Date.parse(initialDay+'T00:00:00Z')-Date.parse(value.date+'T00:00:00Z'))/86400000);
      for(const field of ['startsAt','endsAt','deadline','remindAt']){
        const date=new Date(value[field].slice(0,10)+'T00:00:00Z');
        date.setUTCDate(date.getUTCDate()+delta);
        value[field]=date.toISOString().slice(0,10)+value[field].slice(10);
      }
      value.date=initialDay;
    }
    return seedEventTime(value, initialDay, initialMinute, initialDuration || calendar.defaultEventDurationMinutes);
  }
  const [draft, setDraft] = useState(() => event ? draftFromEvent(event, timeZone) : makeDraft(initialType));
  const [formError, setFormError] = useState('');
  const submitting=useRef(false);
  const initial=useRef(JSON.stringify(draft));
  const dirty=JSON.stringify(draft)!==initial.current;
  useEffect(()=>{if(!dirty)return;const before=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[dirty]);
  function cancel(){if(!dirty||window.confirm(t('ui.inline.features.events.eventEditor.discard-unsaved-changes-3060b5')))onCancel();}

  const isEditing = Boolean(event);
  const copy = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const typeOptions = useMemo(() => EVENT_TYPES.map((type) => ({ type, label: t(`calendarView.type.${type}`) })), [t]);

  function changeType(type) {
    setDraft((current) => ({ ...makeDraft(type),
      title: current.title, description: current.description,
      color: current.color === eventColorForType(current.type) ? eventColorForType(type) : current.color,
      attendeesText: current.attendeesText, categoriesText: current.categoriesText,
    }));
  }

  async function submit(action) {
    action.preventDefault();
    if(saving||submitting.current)return;
    submitting.current=true;setFormError('');
    try {
      const payload = buildEventPayload(draft, timeZone);
      if (isEditing) delete payload.type;
      if (event?.isOccurrence) {
        delete payload.isRecurring;
        delete payload.recurrenceInterval;
        delete payload.recurrenceEndDate;
      }
      await onSave(payload);
    } catch (error) {
      const key = `calendarView.event.${error.message}`;
      setTab('info');
      if (['invalidAttendees','invalidCategories','recurrenceEndTooEarly'].includes(error.message)) setAdvancedOpen(true);
      setFormError(error.message==='titleRequired'&&draft.type==='task'?t('chronosUx.taskTitleRequired'):t(key) === key ? (error.message || t('calendarView.event.saveError')) : t(key));
    } finally { submitting.current=false; }
  }

  const task=draft.type==='task';
  const title=task?(isEditing?(t('ui.inline.features.events.eventEditor.edit-task-7e8cf4')):(t('ui.inline.features.events.eventEditor.new-task-4ef11e'))):t(isEditing?'calendarView.event.edit':'calendarView.event.create');
  const emails=[...new Set(draft.attendeesText.split(/[\s,;]+/).filter(Boolean))];
  function datePart(field,part,value){
    const [date='',time='']=draft[field].split('T');
    copy(field,part==='date'?value+'T'+time:date+'T'+value);
  }
  function dateTimeField(field,label){
    const [date='',time='']=draft[field].split('T');
    return <div className="event-date-group"><span className="event-field-label">{label}</span><div className="event-date-controls"><label className="event-icon-field"><TablerIcon name="calendar" size={19}/><DateField aria-label={label+' '+(t('ui.inline.features.events.eventEditor.date-afd6c6'))} value={date} onChange={e=>datePart(field,'date',e.target.value)} required/></label><label className="event-icon-field"><TablerIcon name="clock" size={19}/><ClockField label={label} value={time} timeFormat={format} disabled={saving} onChange={value=>datePart(field,'time',value)}/></label></div></div>;
  }
  return <form className={"account-card account-form event-editor event-editor-refined"+(task?" event-task-editor":"")} data-unsaved={dirty?'true':'false'} onSubmit={submit} noValidate={task} onInvalidCapture={()=>setTab('info')} aria-label={t('calendarView.event.editorTitle')}>
    <header className="event-surface-header"><h2>{title}</h2><button type="button" className="event-close" onClick={cancel} disabled={saving} aria-label={t('calendarView.event.close')}><TablerIcon name="x" size={18}/></button></header>
    {task?<div className="task-composer-intro">
      <input className="task-composer-title" aria-label={t('ui.inline.features.events.eventEditor.task-name-2f1592')} placeholder={t('ui.inline.features.events.eventEditor.task-name-2f1592')} value={draft.title} onChange={e=>copy('title',e.target.value)} maxLength={200} required autoFocus disabled={saving}/>
      <textarea className="task-composer-description" aria-label={t('calendarView.event.description')} placeholder={t('chronosUx.taskDescription')} value={draft.description} onChange={e=>copy('description',e.target.value)} maxLength={4000} rows={2} disabled={saving}/>
    </div>:<div className="event-identity" style={{'--event-color':draft.color}}>
      <span className="event-surface-symbol"><TablerIcon name={draft.type==='task'?'checkbox':draft.type==='reminder'?'bell':'calendar-event'} size={27}/></span>
      <div className="event-identity-fields"><input className="event-title-input" aria-label={t('calendarView.event.title')} value={draft.title} onChange={e=>copy('title',e.target.value)} placeholder={task?(t('ui.inline.features.events.eventEditor.task-name-2f1592')):(t('ui.inline.features.events.eventEditor.event-name-70a413'))} maxLength={200} required/><div className="event-calendar-inline">{calendarSelector||<span>{calendar.name}</span>}{!task&&<small>{timeZone}</small>}</div></div>
    </div>}
    {!task&&<div className="event-surface-tabs" role="group" aria-label={t('ui.inline.features.events.eventEditor.event-sections-f10027')}>{[['info',t('ui.inline.features.events.eventEditor.info-e1da4a')],['notes',t('ui.inline.features.events.eventEditor.notes-ed63a1')]].map(([key,label])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</div>}
    {event?.isOccurrence && <p>{t('calendarView.event.editOccurrenceOnly')}</p>}
    {formError && <p className="event-editor-error" role="alert">{formError}</p>}
    <div className="event-surface-body" hidden={!task&&tab!=='info'}>{!isEditing&&initialType!=='task'&&<label className="event-property"><span>{t('calendarView.event.type')}</span>
      <select value={draft.type} disabled={isEditing || saving || initialType==='task'} onChange={(e) => changeType(e.target.value)}>
        {typeOptions.map(({ type, label }) => <option value={type} key={type}>{label}</option>)}
      </select>
    </label>}
    {draft.type === 'arrangement' && <>
      {dateTimeField('startsAt',t('calendarView.event.startsAt'))}
      {dateTimeField('endsAt',t('calendarView.event.endsAt'))}
      <label className="event-property"><span>{t('calendarView.event.locationUrl')}</span><input type="url" value={draft.locationUrl} onChange={(e) => copy('locationUrl', e.target.value)} maxLength={2000} placeholder="https://" /></label>
      <label className="event-property"><span>{t('calendarView.event.status')}</span><select value={draft.status} onChange={(e) => copy('status', e.target.value)}><option value="scheduled">{t('statuses.scheduled')}</option><option value="canceled">{t('statuses.canceled')}</option></select></label>
    </>}
    {draft.type === 'task' && <>
      <div className="task-composer-properties">
        <div className="task-property-row"><span className="task-property-label"><TablerIcon name="calendar" size={17}/>{t('ui.dashboard.selectCalendar')}</span><div className="task-property-value">{calendarSelector||<span>{calendar.name}</span>}</div></div>
        <div className="task-property-row task-deadline-row"><span className="task-property-label"><TablerIcon name="clock" size={17}/>{t('calendarView.event.deadline')}</span><div className="task-property-value task-deadline-fields"><DateField aria-label={t('calendarView.event.deadline')} value={draft.deadline.split('T')[0]} disabled={saving} onChange={e=>datePart('deadline','date',e.target.value)} required/><ClockField label={t('calendarView.event.deadline')} value={draft.deadline.split('T')[1]} timeFormat={format} disabled={saving} onChange={value=>datePart('deadline','time',value)}/></div></div>
        <label className="task-property-row"><span className="task-property-label"><TablerIcon name="checkbox" size={17}/>{t('calendarView.event.status')}</span><div className={'task-property-value task-status-value status-'+draft.status}><i aria-hidden="true"/><select value={draft.status} disabled={saving} onChange={e=>copy('status',e.target.value)}><option value="todo">{t('statuses.todo')}</option><option value="in_progress">{t('statuses.in_progress')}</option><option value="done">{t('statuses.done')}</option></select></div></label>
      </div>
    </>}
    {draft.type === 'reminder' && dateTimeField('remindAt',t('calendarView.event.remindAt'))}
    {draft.type === 'holiday' && <>
      <label className="event-property"><span>{t('calendarView.event.date')}</span><DateField value={draft.date} onChange={(e) => copy('date', e.target.value)} required /></label>
      <label className="event-property"><span>{t('calendarView.event.internationalName')}</span><input value={draft.internationalName} onChange={(e) => copy('internationalName', e.target.value)} maxLength={200} required /></label>
    </>}
    <details className="event-advanced" open={advancedOpen} onToggle={e=>setAdvancedOpen(e.currentTarget.open)}><summary>{task?<><TablerIcon name="settings" size={16}/>{t('chronosUx.moreTaskOptions')}<TablerIcon name="chevron-down" size={15}/></>:t('ui.inline.features.events.eventEditor.more-options-73a3f4')}</summary>
        <div className="event-color-field"><span>{t('calendarView.event.color')}</span><span className="event-color-options">{['#F5BC5A','#303030','#8EB1D7','#65A982','#D68B85','#A69BC8'].map(color=><button key={color} type="button" style={{background:color}} aria-label={color} aria-pressed={draft.color?.toUpperCase()===color} onClick={()=>copy('color',color)}>{draft.color?.toUpperCase()===color&&<TablerIcon name="check" size={13}/>}</button>)}<input type="color" aria-label={t('calendarView.event.color')} value={draft.color} onChange={e=>copy('color',e.target.value.toUpperCase())}/></span></div>
    <div className="event-attendee-group"><label className="event-field-label" htmlFor="event-attendee-input">{t('calendarView.event.attendees')}</label><div className="event-attendee-box"><div className="event-attendee-input"><TablerIcon name="users" size={19}/><textarea id="event-attendee-input" value={draft.attendeesText} onChange={e=>copy('attendeesText',e.target.value)} rows={2} placeholder={t('calendarView.event.attendeesHint')}/></div>{emails.length>0&&<div className="event-attendee-chips">{emails.map(email=><span className="event-email-chip" key={email}><i>{email.slice(0,1).toUpperCase()}</i><span>{email}</span><button type="button" aria-label={(t('ui.inline.features.events.eventEditor.remove-10c95f'))+email} onClick={()=>copy('attendeesText',emails.filter(item=>item!==email).join(', '))}><TablerIcon name="x" size={13}/></button></span>)}</div>}</div></div>
    <p className="field-note">{t('calendarView.event.attendeesNote')}</p>
    <label className="event-property"><span>{t('calendarView.categories')}</span><input value={draft.categoriesText} onChange={(e) => copy('categoriesText', e.target.value)} placeholder={t('calendarView.categoriesPlaceholder')} /></label>
    <label className="event-checkbox"><input type="checkbox" checked={draft.isRecurring} onChange={(e) => copy('isRecurring', e.target.checked)} />{task?t('chronosUx.repeatTask'):t('calendarView.event.isRecurring')}</label>
    {draft.isRecurring && <>
      <label className="event-property"><span>{t('calendarView.event.recurrenceInterval')}</span><select value={draft.recurrenceInterval} onChange={(e) => copy('recurrenceInterval', e.target.value)}>{RECURRENCE_INTERVALS.map((interval) => <option key={interval} value={interval}>{t(`calendarView.event.repeat.${interval}`)}</option>)}</select></label>
      <label className="event-property"><span>{t('calendarView.event.recurrenceEndDate')}</span><DateField value={draft.recurrenceEndDate} onChange={(e) => copy('recurrenceEndDate', e.target.value)} /></label>
      <p className="field-note">{t('calendarView.event.seriesNote')}</p>
    </>}
    </details></div>
    {!task&&<div className="event-surface-body" hidden={tab!=='notes'}><label>{t('calendarView.event.description')}<textarea value={draft.description} onChange={(e) => copy('description', e.target.value)} maxLength={4000} rows={7} placeholder={t('ui.inline.features.events.eventEditor.add-details-04e8cd')}/></label></div>}
    <div className="button-row event-surface-footer"><button type="submit" disabled={saving||(task&&!draft.title.trim())}>{saving?t('common.loading'):isEditing?(task?t('chronosUx.saveTask'):t('calendarView.event.save')):task?(t('ui.inline.features.events.eventEditor.create-task-a42d32')):(t('ui.inline.features.events.eventEditor.create-event-bf5ffa'))}</button></div>
  </form>;
}
