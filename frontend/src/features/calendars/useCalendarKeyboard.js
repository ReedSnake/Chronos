import { useEffect } from 'react';
import { eventDayKey } from '../events/eventForm';
import { CALENDAR_VIEWS } from '../events/calendarViewPreference';

export function useCalendarKeyboard({accessReady,calendar,loading,day,eventView,canEdit,startsOn,busy,zone,allEvents,clipboard,duplicate,openCreate,setMonthSelectionActive,setPlannerDate,switchView}) {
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
}
