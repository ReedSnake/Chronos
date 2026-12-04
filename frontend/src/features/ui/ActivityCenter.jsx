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
    if(!n.readAt && !(await notifications.markRead(n.id)))return;
    if(n.calendarId){
      const path=localizedPath('/calendars/view/'+encodeURIComponent(n.calendarId));
      if(n.eventId){
        const day=eventDayKey({startsAt:n.eventAt||n.dueAt},zone);
        go(path+'?date='+encodeURIComponent(day)+'&event='+encodeURIComponent(n.occurrenceId||n.eventId));
      }else go(path);
    }
  }
  const sorted=upcomingReminders(data.events,notifications.notifications,now);
  const groups=groupNotifications(notifications.notifications,filter,now,zone);
  const groupLabels=t('ui.inline.features.ui.activityCenter.groupLabels');
  const filters=t('ui.inline.features.ui.activityCenter.filters');
  const emptyLabel=filter==='unread'?(t('ui.inline.features.ui.activityCenter.no-unread-notifications-cb22a0')):filter==='read'?(t('ui.inline.features.ui.activityCenter.no-read-notifications-8cfb98')):(t('ui.inline.features.ui.activityCenter.no-notifications-yet-a0864b'));
  return <section ref={panel} className="ux-activity ux-activity-popover" role="dialog" aria-label={t('ui.inline.features.ui.activityCenter.notifications-209a92')}><header><div><h2>{t('ui.inline.features.ui.activityCenter.notifications-209a92')}</h2></div><button type="button" onClick={onClose} aria-label={t('ui.inline.features.ui.activityCenter.close-58a3d3')}><Icon name="x" size={18}/></button></header>
      <div className="notification-inbox-heading"><h3>{t('ui.inline.features.ui.activityCenter.inbox-1d43dd')} {notifications.unreadCount>0&&`· ${notifications.unreadCount}`}</h3>{notifications.unreadCount>0&&<button type="button" onClick={()=>void notifications.markRead()}>{t('ui.inline.features.ui.activityCenter.mark-all-read-682184')}</button>}</div>
      {notifications.error&&<p role="alert">{t('ui.inline.features.ui.activityCenter.could-not-update-notifications-d5b613')} <button type="button" onClick={notifications.refresh}>{t('common.retry')}</button></p>}
      <div className="notification-filters" role="group" aria-label={t('ui.inline.features.ui.activityCenter.read-status-b36529')}>{Object.entries(filters).map(([key,label])=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}{key==='unread'&&notifications.unreadCount>0&&<span> {notifications.unreadCount}</span>}</button>)}</div>
      {notifications.loading?<div className="ux-skeleton" role="status" aria-label={t('common.loading')}><i/><i/></div>:!groups.length?(notifications.error?null:<p role="status">{emptyLabel}</p>):<div className="notification-inbox-list">{groups.map(group=><section key={group.key} className="notification-date-group" aria-label={groupLabels[group.key]}><h4>{groupLabels[group.key]}</h4>{group.items.map(n=>{
        const text=notificationText(n,locale,zone,t,user.settings?.timeFormat);
        return <button key={n.id} type="button" className={'ux-activity-row notification-inbox-item'+(!n.readAt?' is-unread':'')} onClick={()=>void openNotification(n)}><Icon name={n.kind==='welcome'?'clock':'bell'} size={19}/><span><strong>{text.title}</strong><small>{text.body}</small><small>{formatNotificationDate(n.dueAt,locale,zone,user.settings?.timeFormat)}</small></span>{!n.readAt&&<i className="notification-unread-dot" aria-label={t('ui.inline.features.ui.activityCenter.unread-86f772')}/>}</button>;
      })}</section>)}</div>}


      {loading?<div role="status" aria-label={t('common.loading')} className="ux-skeleton"><i/><i/><i/></div>:<>
        {errors.length>0&&<p role="alert">{t('ui.inline.features.ui.activityCenter.some-data-could-not-be-loaded-0e4562')} <button type="button" onClick={()=>setRefresh(n=>n+1)}>{t('common.retry')}</button></p>}
        <h3>{t('ui.inline.features.ui.activityCenter.integration-requests-29891c')}</h3>
        {!requests.length?<p>{errors.includes('requests')?'—':t('ui.inline.features.ui.activityCenter.no-pending-requests-a74090')}</p>:requests.map(r=><button type="button" className="ux-activity-row" key={r.id} onClick={()=>go(localizedPath('/integrations'))}><Icon name="plug" size={18}/><span><strong>{r.integration?.name||t('integrations.unknown')}</strong><small>{t('ui.inline.features.ui.activityCenter.access-request-4ebdef')}</small></span><Icon name="chevron-right" size={15}/></button>)}
        <h3>{t('ui.inline.features.ui.activityCenter.upcoming-reminders-next-7-days-e5cd2d')}</h3>
        {!sorted.length?<p>{errors.includes('reminders')?'—':t('ui.inline.features.ui.activityCenter.no-reminders-scheduled-20c6af')}</p>:sorted.map(e=>{
          const eventZone=zone,day=eventDayKey(e,eventZone);
          return <button type="button" className="ux-activity-row" key={e.calendarId+':'+(e.occurrenceId||e.id)} onClick={()=>go(localizedPath('/calendars/view/'+encodeURIComponent(e.calendarId))+'?date='+encodeURIComponent(day)+'&event='+encodeURIComponent(e.occurrenceId||e.id))}><Icon name="bell" size={18}/><span><strong>{e.title}</strong><small>{formatNotificationDate(e.remindAt||e.startsAt,locale,eventZone,user.settings?.timeFormat)} · {e.calendarName}</small></span><Icon name="chevron-right" size={15}/></button>;
        })}
      </>}
      <footer><button type="button" onClick={()=>{setRefresh(n=>n+1);void notifications.refresh();}} disabled={loading}><Icon name="refresh" size={15}/>{t('ui.inline.features.ui.activityCenter.refresh-74c25c')}</button></footer>
    </section>;
}
