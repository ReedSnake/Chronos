import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { useLocale } from '../../i18n/LocaleProvider';

const palette = ['#F5BC5A', '#303030', '#8EB1D7', '#65A982', '#D68B85', '#A69BC8'];

function canManage(calendar) {
  return !calendar.isHolidayCalendar && ['owner', 'admin'].includes(calendar.role);
}

export function CalendarForm({ draft, setDraft, calendar, busy, onSave, onClose, onDelete, deleteTriggerRef, deleteConfirmation }) {
  const { t, locale } = useLocale();
  
  const set = (field, value) => setDraft(old => ({ ...old, [field]: value }));
  const row = (icon, label, control) => <label className="cm-property"><span><Icon name={icon} size={17}/>{label}</span>{control}</label>;

  return <form className="cm-form cm-inspector" onSubmit={onSave}>
    <div className="cm-form-body">
      <div className="cm-identity cm-structured-intro" style={{ '--calendar-color': draft.color }}>
        <div className="cm-identity-fields">
          <input className="cm-name" aria-label={t('calendars.name')} autoFocus value={draft.name} onChange={e => set('name', e.target.value)} maxLength={120} required placeholder={t('ui.inline.features.calendars.calendarForm.calendar-name-d15119')}/>
          <textarea className="cm-description-input" aria-label={t('calendars.description')} value={draft.description} onChange={e => set('description', e.target.value)} maxLength={2000} rows={2} placeholder={t('ui.inline.features.calendars.calendarForm.add-a-description-a2784d')}/>
        </div>
      </div>
      <div className="cm-color-row"><span><Icon name="edit" size={17}/>{t('calendars.color')}</span><div className="cm-color-options" role="group" aria-label={t('calendars.color')}>{palette.map(color => <button type="button" key={color} style={{ background: color, color: color==='#303030'?'#fff':'#202124' }} aria-label={color} aria-pressed={draft.color.toUpperCase() === color} onClick={() => set('color', color)}>{draft.color.toUpperCase() === color && <Icon name="check" size={14}/>}</button>)}<label className={'cm-custom-color'+(!palette.includes(draft.color.toUpperCase())?' is-selected':'')} style={{'--custom-color':draft.color}} title={t('calendars.color')}><Icon name={!palette.includes(draft.color.toUpperCase())?'check':'plus'} size={14}/><input type="color" aria-label={t('calendars.color')} value={draft.color} onChange={e => set('color', e.target.value.toUpperCase())}/></label></div></div>
      <div className="cm-properties">
        {row('layout-dashboard', t('chronosUx.calendarViewShort'), <select value={draft.defaultView} onChange={e => set('defaultView', e.target.value)}><option value="month">{t('calendars.viewMonth')}</option><option value="agenda">{t('calendars.viewAgenda')}</option></select>)}
        {row('clock', t('chronosUx.calendarDurationShort'), <span className="cm-duration"><input type="number" min="5" max="1440" required value={draft.defaultEventDurationMinutes} onChange={e => set('defaultEventDurationMinutes', Number(e.target.value))}/><span>{t('ui.inline.features.calendars.calendarForm.min-aca00d')}</span></span>)}
        {calendar && canManage(calendar) && !calendar.isMain && <label className="cm-archive-check"><input type="checkbox" checked={!!draft.isArchived} onChange={e => set('isArchived', e.target.checked)}/>{t('calendars.archived')}</label>}
      </div>
      {!calendar && <div className="cm-private-note"><Icon name="lock" size={17}/><div><strong>{t('ui.inline.features.calendars.calendarForm.private-calendar-0877d6')}</strong><p>{t('chronosUx.privateCalendarHint')}</p></div></div>}
    </div>
    {deleteConfirmation && <div className="cm-form-confirmation">{deleteConfirmation}</div>}
    <footer className="cm-modal-footer">{onDelete && <button type="button" className="cm-delete-trigger" ref={deleteTriggerRef} disabled={busy} aria-expanded={!!deleteConfirmation} aria-controls={deleteConfirmation ? 'calendar-delete-confirmation' : undefined} onClick={onDelete}><Icon name="trash" size={15}/>{t('calendars.delete')}</button>}<button className="cm-primary" type="submit" disabled={busy || !!deleteConfirmation || !draft.name.trim()}>{busy ? t('common.loading') : t(calendar ? 'calendars.save' : 'calendars.create')}</button></footer>
  </form>;
}
