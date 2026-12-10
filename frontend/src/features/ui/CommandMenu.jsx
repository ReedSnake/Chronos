import { confirmAction } from './confirmAction';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLocale } from '../../i18n/LocaleProvider';
import { applicationContainer } from '../../app/applicationContainer';
import { TablerIcon as Icon } from '../../components/layout/TablerIcon';
import { eventDayKey, eventDateLabel } from '../events/eventForm';
import { getUserTimeZone } from '../../utils/timeZone';
import { searchEventsByTitle } from './eventSearch';
import './command-menu.css';

export function CommandMenu({ user }) {
  const { locale, localizedPath, t } = useLocale();
  const navigate = useNavigate();
  const zone = getUserTimeZone(user);
  const root = useRef(null), input = useRef(null), list = useRef(null);
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState({ query: '', events: [], failed: 0, error: false });
  const term = query.trim();
  const expanded = open && Boolean(term);
  const loading = expanded && result.query !== term;
  const options = useMemo(() => result.query === term ? result.events.filter(event => eventDayKey(event, zone)) : [], [result, term, zone]);

  useEffect(() => {
    if (!term || !open) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const data = await searchEventsByTitle(applicationContainer.calendarService, term);
        if (alive) { setResult({ query: term, ...data, error: false }); setActive(0); }
      } catch {
        if (alive) { setResult({ query: term, events: [], failed: 0, error: true }); setActive(0); }
      }
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [term, open]);

  useEffect(() => {
    function outside(event) { if (!root.current?.contains(event.target)) setOpen(false); }
    function shortcut(event) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || document.querySelector('dialog[open]')) return;
      event.preventDefault(); input.current?.focus(); setOpen(true);
    }
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', shortcut);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', shortcut); };
  }, []);

  useEffect(() => { if (expanded) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [active, expanded]);

  async function choose(event) {
    if (!event) return;
    if (document.querySelector('[data-unsaved="true"]') && !await confirmAction(t('workspace.discard'))) return;
    const date = eventDayKey(event, zone);
    if (!date) return;
    setOpen(false); setQuery(''); setResult({ query: '', events: [], failed: 0, error: false });
    const params = new URLSearchParams({ date, event: event.occurrenceId || event.id, searchResult: '1' });
    navigate(localizedPath('/calendars/view/' + encodeURIComponent(event.calendarId)) + '?' + params.toString());
  }

  function handleKey(event) {
    if (event.key === 'Escape') { setOpen(false); return; }
    if (!term) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive(old => Math.max(0, Math.min(options.length - 1, old + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && expanded && !loading) {
      event.preventDefault(); choose(options[active]);
    }
  }

  return <div ref={root} className="workspace-event-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <div className="workspace-search">
      <Icon name="search" size={18}/>
      <input ref={input} type="search" role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? id : undefined} aria-activedescendant={expanded && options[active] ? id + '-' + active : undefined} aria-keyshortcuts="Control+K Meta+K" autoComplete="off" maxLength={200} placeholder={t('workspace.searchEvents')} aria-label={t('workspace.searchEvents')} value={query} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); setActive(0); setResult({ query: '', events: [], failed: 0, error: false }); }} onKeyDown={handleKey}/>
    </div>
    {expanded && <div className="workspace-search-dropdown">
      {loading ? <p role="status">{t('common.loading')}</p> : result.error ? <p role="alert">{t('ui.inline.features.ui.commandMenu.could-not-load-data-check-the-date-e8912c')}</p> : <>
        {result.failed > 0 && <p role="status">{t('ui.inline.features.ui.commandMenu.some-calendars-could-not-be-search-250dc8')}</p>}
        {!options.length && <p role="status">{t('ui.inline.features.ui.commandMenu.no-results-d7c5f8')}</p>}
      </>}
      <div id={id} role="listbox" ref={list} aria-label={t('ui.inline.features.ui.commandMenu.results-d397a3')}>
        {!loading && options.map((event, index) => <button type="button" tabIndex={-1} role="option" id={id + '-' + index} aria-selected={index === active} key={event.calendarId + ':' + (event.occurrenceId || event.id)} onPointerMove={() => setActive(index)} onPointerDown={e => e.preventDefault()} onClick={() => choose(event)}>
          <Icon name={event.type === 'task' ? 'checkbox' : event.type === 'reminder' ? 'bell' : event.type === 'holiday' ? 'calendar' : 'calendar-event'} size={18}/>
          <span><strong>{event.title}</strong><small>{event.type === 'holiday' && event.internationalName && event.internationalName.trim().toLowerCase() !== event.title?.trim().toLowerCase() && <>{event.internationalName} · </>}{t(`calendarView.type.${event.type}`)} · {event.calendarName} · {eventDateLabel(event, locale, zone, user.settings?.timeFormat || '24h')}</small></span>
        </button>)}
      </div>
    </div>}
  </div>;
}
