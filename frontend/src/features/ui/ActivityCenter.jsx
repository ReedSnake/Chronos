import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useLocale} from '../../i18n/LocaleProvider';
import {applicationContainer} from '../../app/applicationContainer';
import {TablerIcon as Icon} from '../../components/layout/TablerIcon';
import {loadDashboard} from '../dashboard/dashboardData';
import {eventDayKey,fromCalendarInput} from '../events/eventForm';
import {shiftDate} from '../tasks/taskBoardModel';
import {formatNotificationDate,notificationText} from './notificationText';
import {groupNotifications,upcomingReminders} from './notificationInbox';
import { getUserTimeZone } from '../../utils/timeZone';

export function ActivityCenter({user,onClose,notifications}){
  const {locale,t,localizedPath}=useLocale(),navigate=useNavigate();
  const zone=getUserTimeZone(user),now=new Date(),today=eventDayKey({startsAt:now},zone);
  const panel=useRef(null);
  useEffect(()=>{
    const anchor=panel.current?.closest('.notification-anchor');
    function outside(e){if(!anchor?.contains(e.target))onClose();}
    function key(e){if(e.key==='Escape'){e.preventDefault();onClose();anchor?.querySelector('.workspace-notifications')?.focus();}}
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[onClose]);
  const [filter,setFilter]=useState('all');
  const [refreshing,setRefreshing]=useState(false);
  const [marking,setMarking]=useState(false);
  const [targetMessage,setTargetMessage]=useState('');
  const refreshingLock=useRef(false);
  async function refreshAll(){
    if(refreshingLock.current)return;
    refreshingLock.current=true;setRefreshing(true);setRefresh(n=>n+1);
    try { await notifications.refresh(); }
    finally { refreshingLock.current=false;setRefreshing(false); }
  }
  function closePanel(){onClose();panel.current?.closest('.notification-anchor')?.querySelector('.workspace-notifications')?.focus();}
  function occurrenceFromId(id){
    const match=String(id).match(/^[^:]+:[^:]+:[^:]+:(.*):\d+$/);
    return match?.[1]?.includes('@')?match[1]:null;
  }
  async function markAll(){
    if(marking)return;
    setMarking(true);
    try { await notifications.markRead(); } finally { setMarking(false); }
  }
  const [data,setData]=useState({events:[],calendars:[],failed:0});
  const [requests,setRequests]=useState([]);
  const [loading,setLoading]=useState(true),[errors,setErrors]=useState([]),[refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let alive=true;setLoading(true);setErrors([]);
    Promise.allSettled([
      loadDashboard(applicationContainer.calendarService,{from:fromCalendarInput(today+'T00:00',zone),to:new Date(Date.parse(fromCalendarInput(shiftDate(today,8)+'T00:00',zone))-1).toISOString(),types:['reminder']}),
      applicationContainer.integrationService.listRequests()
    ]).then(([events,access])=>{
      if(!alive)return;
      const failed=[];
      if(events.status==='fulfilled'){setData(events.value);if(events.value.failed)failed.push('reminders');}
      else {setData({events:[],calendars:[],failed:0});failed.push('reminders');}
      if(access.status==='fulfilled')setRequests((access.value.requests||[]).filter(r=>!r.status||r.status==='pending'));
      else {setRequests([]);failed.push('requests');}
      setErrors(failed);setLoading(false);
    });return()=>{alive=false;};
  },[today,zone,refresh]);
  function go(path){onClose();navigate(path);}
  async function openNotification(n){
    setTargetMessage('');
    if(!n.read && !(await notifications.markRead(n.id)))return;
    if(n.targetType&&!n.targetId){
      setTargetMessage(t('chronosUx.notificationTargetUnavailable'));
      return;
    }
    if(!n.targetType)return;
    try{
      let calendarId=n.targetId;
      if(n.targetType!=='calendar'){
        const {calendars=[]}=await applicationContainer.calendarService.list();
        const ordered=[...calendars].sort((a,b)=>Number(b.name===n.message)-Number(a.name===n.message));
        calendarId=null;
        const occurrenceId=occurrenceFromId(n.id);
        for(const calendar of ordered){
          try{
            await applicationContainer.calendarService.getEvent(calendar.id,n.targetId,occurrenceId);
            calendarId=calendar.id;
            break;
          }catch(error){
            if(error.statusCode!==404)throw error;
          }
        }
        if(!calendarId){
          setTargetMessage(t('chronosUx.notificationTargetUnavailable'));
          return;
        }
      }else{
        await applicationContainer.calendarService.get(calendarId);
      }
      const path=localizedPath('/calendars/view/'+encodeURIComponent(calendarId));
      if(n.targetType==='calendar')go(path);
      else{
        const day=eventDayKey({startsAt:n.eventAt||n.dueAt},zone);
        go(path+'?date='+encodeURIComponent(day)+'&event='+encodeURIComponent(occurrenceFromId(n.id)||n.targetId));
      }
    }catch(error){
      setTargetMessage(error.statusCode===404
        ?t('chronosUx.notificationTargetUnavailable')
        :l('could-not-update-notifications-d5b613'));
    }
  }
  const sorted=upcomingReminders(data.events,notifications.notifications,now);
  const groups=groupNotifications(notifications.notifications,filter,now,zone);
  const groupLabels=t('ui.inline.features.ui.activityCenter.groupLabels');
  const filters=t('ui.inline.features.ui.activityCenter.filters');
  const emptyLabel=filter==='unread'?(t('ui.inline.features.ui.activityCenter.no-unread-notifications-cb22a0')):filter==='read'?(t('ui.inline.features.ui.activityCenter.no-read-notifications-8cfb98')):(t('ui.inline.features.ui.activityCenter.no-notifications-yet-a0864b'));
  const l=key=>t('ui.inline.features.ui.activityCenter.'+key);
  const hasInbox=notifications.notifications.length>0;
  const inboxFailed=notifications.error&&!hasInbox;
  const errorMessage=notifications.errorStatus===404?t('chronosUx.notificationsUnavailable'):l('could-not-update-notifications-d5b613');
  return <section ref={panel} className="activity-inbox" role="dialog" aria-label={l('notifications-209a92')}>
    <header className="activity-header">
      <h2>{l('notifications-209a92')}{notifications.unreadCount>0&&<span className="activity-unread-count">{notifications.unreadCount}</span>}</h2>
      <div className="activity-header-actions">
        {notifications.unreadCount>0&&<button className="activity-icon-button" type="button" disabled={marking} onClick={()=>void markAll()} aria-label={l('mark-all-read-682184')} title={l('mark-all-read-682184')}><Icon name="list-check" size={18}/></button>}
        <button className="activity-icon-button" type="button" disabled={refreshing} onClick={()=>void refreshAll()} aria-label={l('refresh-74c25c')} title={l('refresh-74c25c')}><Icon name="refresh" size={17}/></button>
        <button className="activity-icon-button" type="button" onClick={closePanel} aria-label={l('close-58a3d3')} title={l('close-58a3d3')}><Icon name="x" size={18}/></button>
      </div>
    </header>
    {!inboxFailed&&!notifications.loading&&hasInbox&&<div className="activity-filters" role="group" aria-label={l('read-status-b36529')}>
      {Object.entries(filters).map(([key,label])=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}
    </div>}
    <div className="activity-body">
      {notifications.loading||refreshing?<div className="ux-skeleton activity-loading" role="status" aria-label={t('common.loading')}><i/><i/></div>:inboxFailed?
        <div className="activity-empty activity-error" role="alert"><Icon name="bell" size={26}/><strong>{errorMessage}</strong><button type="button" onClick={()=>void refreshAll()}>{t('common.retry')}</button></div>:
        <>
          {notifications.error&&<p className="activity-inline-error" role="alert">{errorMessage}</p>}
          {targetMessage&&<p className="activity-inline-error" role="alert">{targetMessage}</p>}
          {!groups.length?<div className="activity-empty" role="status"><Icon name="bell" size={28}/><strong>{emptyLabel}</strong>{filter==='all'&&<small>{t('chronosUx.inboxEmptyHint')}</small>}</div>:
          groups.map(group=><section key={group.key} className="activity-group" aria-label={groupLabels[group.key]}>
            <h3>{groupLabels[group.key]}</h3>
            {group.items.map(n=>{
              const message=notificationText(n,locale,zone,t,user.settings?.timeFormat);
              const time=message.date||formatNotificationDate(n.dueAt,locale,zone,user.settings?.timeFormat);
              return <button key={n.id} type="button" className={'activity-row'+(!n.read?' is-unread':'')} onClick={()=>void openNotification(n)}>
                <span className="activity-row-icon"><Icon name={n.kind==='system'?'clock':n.kind==='timeCome'?'checkbox':'bell'} size={18}/></span>
                <span className="activity-row-copy"><strong>{message.title}</strong><span>{message.body}</span>{message.subtitle&&<small>{message.subtitle}</small>}{time&&<small>{time}</small>}</span>
                {!n.read&&<i className="notification-unread-dot" aria-label={l('unread-86f772')}/>}
              </button>;
            })}
          </section>)}
        </>}
      {errors.length>0&&<p className="activity-inline-error" role="alert">{l('some-data-could-not-be-loaded-0e4562')}</p>}
      {requests.length>0&&<section className="activity-group activity-secondary"><h3>{l('integration-requests-29891c')}</h3>
        {requests.map(r=><button type="button" className="activity-row" key={r.id} onClick={()=>go(localizedPath('/integrations'))}><span className="activity-row-icon"><Icon name="plug" size={18}/></span><span className="activity-row-copy"><strong>{r.integration?.name||t('integrations.unknown')}</strong><small>{l('access-request-4ebdef')}</small></span><Icon name="chevron-right" size={15}/></button>)}
      </section>}
      {sorted.length>0&&<section className="activity-group activity-secondary"><h3>{t('chronosUx.upcomingReminders')}</h3>
        {sorted.map(e=>{
          const day=eventDayKey(e,zone);
          return <button type="button" className="activity-row" key={e.calendarId+':'+(e.occurrenceId||e.id)} onClick={()=>go(localizedPath('/calendars/view/'+encodeURIComponent(e.calendarId))+'?date='+encodeURIComponent(day)+'&event='+encodeURIComponent(e.occurrenceId||e.id))}><span className="activity-row-icon"><Icon name="clock" size={18}/></span><span className="activity-row-copy"><strong>{e.title}</strong><small>{formatNotificationDate(e.remindAt||e.startsAt,locale,zone,user.settings?.timeFormat)} · {e.calendarName}</small></span><Icon name="chevron-right" size={15}/></button>;
        })}
      </section>}
      {loading&&!notifications.loading&&!requests.length&&!sorted.length&&<p className="activity-secondary-loading" role="status">{t('common.loading')}</p>}
    </div>
  </section>;
}
