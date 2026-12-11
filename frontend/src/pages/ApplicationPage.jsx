import { confirmAction } from '../features/ui/confirmAction';
import { WorkspaceErrorBoundary } from '../components/layout/WorkspaceErrorBoundary';
import { IconTooltips } from '../features/ui/IconTooltips';
import '../styles/ux-final.css';
import { CommandMenu } from '../features/ui/CommandMenu';
import { LanguagePicker } from '../components/layout/LanguagePicker';
import { ActivityCenter } from '../features/ui/ActivityCenter';
import { useNotifications } from '../features/ui/useNotifications';
import { NotificationToast } from '../features/ui/NotificationToast';
import '../styles/notifications.css';
import { useLocalPreference } from '../features/ui/useLocalPreference';
import { useMediaQuery } from '../features/ui/useMediaQuery';
import '../styles/ux-polish.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { TablerIcon } from '../components/layout/TablerIcon';
import { GuestAccountPrompt } from '../features/auth/GuestAccountPrompt';
import { SignOutConfirmation } from '../features/auth/SignOutConfirmation';
import { applicationContainer } from '../app/applicationContainer';
import '../styles/workspace.css';
import '../styles/secondary-surfaces.css';
import '../styles/workspace-refine.css';
import { useAuth } from '../features/auth/AuthContext';
import { useLocale } from '../i18n/LocaleProvider';
import { getLocalizedApiError } from '../i18n/apiErrors';
import { getUserTimeZone } from '../utils/timeZone';

function getNavigationClass({ isActive }) {
  return isActive ? 'navigation-link active' : 'navigation-link';
}

export function ApplicationPage() {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const isAuthScreen = /\/(login|register)\/?$/.test(pathname);
  const { status, user, setAnonymous } = useAuth();
  const { locale, t, localizedPath } = useLocale();
  const [signOutPending, setSignOutPending] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const [signOutAnchor, setSignOutAnchor] = useState(null);
  const [signOutDirty, setSignOutDirty] = useState(false);
  const signOutAnchorRef = useRef(null);
  const [accountExitState, setAccountExitState] = useState({ dirty: false, busy: false });
  const signOutLock = useRef(false);
  const [collapsed,setCollapsed]=useLocalPreference(user?.id?'sidebar:'+user.id:null,false);
  const compactSidebar = useMediaQuery('(max-width: 850px)');
  const shortLanguageLabels = collapsed || compactSidebar;
  const [activity,setActivity]=useState(false);
  useEffect(()=>setActivity(false),[pathname]);
  const [guestPrompt,setGuestPrompt]=useState(false);
  useEffect(()=>{if(status!=='authenticated')setActivity(false);},[status]);
  const signedIn = status === 'authenticated';
  const notifications = useNotifications(signedIn ? user?.id : null);
  const isPublicHome = status === 'anonymous' && pathname.replace(/\/$/, '') === localizedPath('/').replace(/\/$/, '');
  const authResolved = status !== 'loading';
  const workspaceRoute = pathname.replace(/^\/[^/]+/, '').replace(/\/$/, '');
  const isSharedScreen = workspaceRoute === '/calendar-share';
  useEffect(()=>{if(!isSharedScreen||signedIn)setGuestPrompt(false);},[isSharedScreen,signedIn]);
  const openGuestPrompt=()=>setGuestPrompt(true);
  const inWorkspace = isSharedScreen || (signedIn && (workspaceRoute === '' || /^\/(account|calendars|integrations|users|tasks)(\/|$)/.test(workspaceRoute)) && workspaceRoute !== '/integrations/approve');
  const showTopbar=inWorkspace&&!/^\/account(?:\/|$)/.test(workspaceRoute);
  const canSearch=signedIn&&showTopbar&&!isSharedScreen;
  const mainRef=useRef(null);
  useLayoutEffect(()=>{
    if(!inWorkspace||!mainRef.current||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const element=Array.from(mainRef.current.children).find(node=>!node.matches('.workspace-topbar,.workspace-mobile-actions,.workspace-sign-out-error'));
    if(!element||typeof element.animate!=='function')return;
    const rootStyle = getComputedStyle(document.documentElement);
    const duration = parseFloat(rootStyle.getPropertyValue('--chronos-motion-page')) || 320;
    const easing = rootStyle.getPropertyValue('--chronos-motion-ease').trim() || 'ease-out';
    const animation = element.animate([{ opacity: .65 }, { opacity: 1 }], { duration, easing });
    return()=>animation.cancel();
  },[pathname,inWorkspace]);
  const isSupportScreen = isSharedScreen || ['/verify-email','/calendar-invite','/event-invite','/integrations/approve'].includes(workspaceRoute) || (!inWorkspace && !isAuthScreen && !isPublicHome && workspaceRoute !== '');
  const closeSignOut = useCallback((restoreFocus = true) => {
    if (signOutLock.current) return;
    const anchor = signOutAnchorRef.current;
    signOutAnchorRef.current = null;
    setSignOutAnchor(null);
    setSignOutError('');
    if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true });
  }, []);
  useEffect(() => { closeSignOut(false); }, [pathname, status, closeSignOut]);
  function hasUnsavedChanges() {
    return accountExitState.dirty || !!document.querySelector('[data-unsaved="true"]');
  }
  function openSignOut(event) {
    if (signOutLock.current || accountExitState.busy) return;
    if (signOutAnchorRef.current === event.currentTarget) { closeSignOut(); return; }
    signOutAnchorRef.current = event.currentTarget;
    setSignOutDirty(hasUnsavedChanges());
    setSignOutError('');
    setSignOutAnchor(event.currentTarget);
  }
  async function signOut() {
    if (!signOutAnchorRef.current || signOutLock.current || accountExitState.busy) return;
    // If a draft changed while the panel was open, show the warning before proceeding.
    if (hasUnsavedChanges() && !signOutDirty && !accountExitState.dirty) {
      setSignOutDirty(true);
      return;
    }
    signOutLock.current = true;
    setSignOutPending(true);
    setSignOutError('');
    try {
      await applicationContainer.authService.logout();
      signOutAnchorRef.current = null;
      setSignOutAnchor(null);
      setAnonymous();
      navigate(localizedPath('/login'), { replace: true });
    } catch (error) {
      setSignOutError(getLocalizedApiError(error, t, 'account.signOutError'));
    } finally {
      signOutLock.current = false;
      setSignOutPending(false);
    }
  }

  if (inWorkspace) {
    const signOutLabel = t('account.actions.signOut');
    const signInLabel = t('common.signIn');
    const signInState = { returnTo: `${pathname}${search}${hash}` };
    const signOutButton = (placement) => (
      <button type="button" className="workspace-sign-out" onClick={openSignOut}
        data-sign-out-placement={placement} aria-haspopup="dialog"
        aria-expanded={!!signOutAnchor && signOutAnchor.dataset.signOutPlacement === placement}
        aria-controls={signOutAnchor?.dataset.signOutPlacement === placement ? "account-sign-out-confirmation" : undefined}
        disabled={signOutPending || accountExitState.busy}
        aria-label={signOutLabel} title={signOutLabel} aria-busy={signOutPending}>
        <TablerIcon name="logout" size={20}/><span>{signOutLabel}</span>
      </button>
    );
    const profileLabel = t('ui.inline.pages.applicationPage.profile-136916');
    const items = [
      ['/', 'layout-dashboard', t('workspace.dashboard')],
      ['/calendars/view', 'calendar-week', t('workspace.schedule')],
      ['/tasks', 'checkbox', t('workspace.tasks')],
      ['/calendars', 'calendar', t('navigation.calendars')],
      ['/integrations', 'plug', t('navigation.integrations')],
    ];
    const avatar = applicationContainer.userService.imageUrl(user?.avatarUrl);
    return <main className={"workspace"+(collapsed?" ux-sidebar-collapsed":"")}>
      <aside className="workspace-sidebar" onClickCapture={async e=>{const link=e.target.closest('a');if(!link||!document.querySelector('[data-unsaved="true"]'))return;const url=new URL(link.href);if(url.origin!==window.location.origin)return;e.preventDefault();e.stopPropagation();if(await confirmAction(t('workspace.discard')))navigate(url.pathname+url.search+url.hash);}}>
        <Link className="workspace-logo" to={localizedPath('/')}><span className="workspace-logo-icon chronos-logo-mark"><img src="/chronos-logo.png" alt="" width="44" height="44"/></span><span>chronos<span>.</span></span></Link>
        <div className="workspace-collapse-row"><button className="workspace-collapse" type="button" onClick={()=>setCollapsed(v=>!v)} aria-pressed={collapsed} title={t(collapsed?'workspace.expand':'workspace.collapse')} aria-label={t(collapsed?'workspace.expand':'workspace.collapse')}><TablerIcon name={collapsed?'chevron-right':'chevron-left'} size={18}/></button></div>
        <nav className="workspace-nav" aria-label={t('navigation.label')}>
          {items.map(([path, icon, label]) => signedIn
            ? <NavLink key={path} aria-label={label} title={label} end={path==='/'||path==='/calendars'} to={localizedPath(path)} className={({isActive})=>'workspace-nav-link'+(isActive?' active':'')}><TablerIcon name={icon} size={21}/><span>{label}</span></NavLink>
            : <button key={path} type="button" className="workspace-nav-link workspace-guest-action" aria-label={label} title={label} aria-haspopup="dialog" onClick={openGuestPrompt}><TablerIcon name={icon} size={21}/><span>{label}</span></button>)}
          {signedIn ? <NavLink aria-label={profileLabel} title={profileLabel} to={localizedPath('/account')} className={({isActive})=>'workspace-nav-link workspace-mobile-profile'+(isActive?' active':'')}><TablerIcon name="user" size={21}/><span>{profileLabel}</span></NavLink> : <button type="button" className="workspace-nav-link workspace-mobile-profile workspace-guest-action" aria-label={signInLabel} title={signInLabel} aria-haspopup="dialog" onClick={openGuestPrompt}><TablerIcon name="user" size={21}/><span>{signInLabel}</span></button>}
        </nav>
        <div className="workspace-side-bottom">
          <LanguagePicker className="workspace-language" compact={shortLanguageLabels}/>
          {signedIn ? <Link className="workspace-user" aria-label={profileLabel} title={profileLabel} to={localizedPath('/account')}><span className="workspace-avatar">{avatar?<img src={avatar} alt=""/>:String(user?.name||'?').trim().slice(0,1).toUpperCase()}</span><span className="workspace-user-name"><strong>{user?.name}</strong><small>{profileLabel}</small></span><TablerIcon name="chevron-right" size={16}/></Link> : <button type="button" className="workspace-user workspace-guest-action" aria-label={signInLabel} title={signInLabel} aria-haspopup="dialog" onClick={openGuestPrompt}><span className="workspace-avatar"><TablerIcon name="user" size={20}/></span><span className="workspace-user-name"><strong>{signInLabel}</strong><small>{t('calendarShare.guestTitle')}</small></span><TablerIcon name="chevron-right" size={16}/></button>}
          {signedIn && signOutButton('sidebar')}
        </div>
      </aside>
      <div ref={mainRef} className={'workspace-main'+(showTopbar?' has-topbar':'')+(workspaceRoute===''?' is-dashboard-route':'')}>
        {showTopbar&&<header className="workspace-topbar"><div className="workspace-topbar-actions">{canSearch&&<CommandMenu key={pathname+search+user.id} user={user}/>}{signedIn ? <div className="notification-anchor"><button className="workspace-notifications" aria-expanded={activity} aria-haspopup="dialog" type="button" onClick={()=>{notifications.dismissToast();setActivity(v=>!v);}} title={t('workspace.activity')} aria-label={`${t('workspace.activity')}${notifications.unreadCount ? ` (${notifications.unreadCount})` : ''}`}><TablerIcon name="bell" size={21}/>{notifications.unreadCount>0&&<span className="notification-count" aria-hidden="true">{notifications.unreadCount>99?'99+':notifications.unreadCount}</span>}</button>{activity&&<ActivityCenter user={user} notifications={notifications} onClose={()=>setActivity(false)}/>}</div> : <button type="button" className="workspace-sign-out" aria-haspopup="dialog" onClick={openGuestPrompt}><TablerIcon name="login" size={20}/><span>{signInLabel}</span></button>}</div></header>}
        <div className="workspace-mobile-actions"><LanguagePicker className="workspace-language workspace-mobile-language"/>{signedIn ? signOutButton('mobile') : <button type="button" className="workspace-sign-out" aria-haspopup="dialog" onClick={openGuestPrompt}><TablerIcon name="login" size={20}/><span>{signInLabel}</span></button>}</div>

        <WorkspaceErrorBoundary key={pathname} title={t('workspace.pageError')} description={t('workspace.pageErrorDescription')} retry={t('common.retry')}>
          <Outlet context={{ setAccountExitState, signOutPending }}/>
        </WorkspaceErrorBoundary>
      </div>
      {activity&&!showTopbar&&<div className="notification-anchor notification-anchor-fallback"><ActivityCenter user={user} notifications={notifications} onClose={()=>setActivity(false)}/></div>}
      {!activity&&<NotificationToast timeZone={getUserTimeZone(user)} timeFormat={user?.settings?.timeFormat} notification={notifications.toast} onOpen={()=>{notifications.dismissToast();setActivity(true);}} onDismiss={notifications.dismissToast}/>}
      {guestPrompt&&isSharedScreen&&!signedIn&&<GuestAccountPrompt returnTo={signInState.returnTo} onClose={()=>setGuestPrompt(false)}/>}
      {signedIn && signOutAnchor && <SignOutConfirmation anchor={signOutAnchor} dirty={signOutDirty || accountExitState.dirty} busy={signOutPending} blocked={accountExitState.busy} error={signOutError} onCancel={closeSignOut} onConfirm={signOut}/>}
      <IconTooltips/>
    </main>;
  }
  return (
    <main className={isPublicHome ? "page public-home" : isAuthScreen ? "page auth-screen" : isSupportScreen ? (isSharedScreen ? "page support-screen shared-screen" : "page support-screen") : "page"}>
      <section className="application-shell">
        {!isPublicHome && <header className="application-header">
          <Link className="brand" to={localizedPath('/')}><span className="brand-mark chronos-logo-mark"><img src="/chronos-logo.png" alt="" width="38" height="38"/></span><span>chronos.</span></Link>
          {!isAuthScreen && !isSupportScreen && <nav aria-label={t('navigation.label')} className="navigation">
            <NavLink className={getNavigationClass} to={localizedPath('/')} end>{t('navigation.home')}</NavLink>
            {signedIn && <NavLink className={getNavigationClass} to={localizedPath('/calendars')}>{t('navigation.calendars')}</NavLink>}
            {signedIn && <NavLink className={getNavigationClass} to={localizedPath('/integrations')}>{t('navigation.integrations')}</NavLink>}
            {authResolved && !signedIn && <NavLink className={getNavigationClass} to={localizedPath('/register')}>{t('navigation.register')}</NavLink>}
            {authResolved && !signedIn && <NavLink className={getNavigationClass} to={localizedPath('/login')}>{t('navigation.login')}</NavLink>}
            <NavLink className={getNavigationClass} to={localizedPath('/account')}>{t('navigation.account')}</NavLink>
          </nav>}
          <LanguagePicker className="locale-switcher"/>
        </header>}
        <Outlet />
      </section>
    </main>
  );
}
