import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TablerIcon } from '../../components/layout/TablerIcon';
import { useLocale } from '../../i18n/LocaleProvider';
import './sign-out-confirmation.css';

export function SignOutConfirmation({ anchor, dirty, busy, blocked, error, onCancel, onConfirm }) {
  const { t } = useLocale();
  const panelRef = useRef(null);
  const cancelRef = useRef(null);
  const [position, setPosition] = useState(null);

  // A portal keeps the panel outside the sidebar's scroll clipping, even when collapsed.
  useLayoutEffect(() => {
    function place() {
      const panel = panelRef.current;
      if (!panel || !anchor.isConnected) return;
      const rect = anchor.getBoundingClientRect();
      if (!rect.width || !rect.height) {
        if (!busy) onCancel();
        return;
      }
      const margin = 12;
      const gap = 8;
      const { width, height } = panel.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      const above = rect.top - height - gap;
      const below = rect.bottom + gap;
      const preferredTop = above >= margin || below + height > viewportHeight - margin ? above : below;
      const left = Math.max(margin, Math.min(rect.right - width, viewportWidth - width - margin));
      const top = Math.max(margin, Math.min(preferredTop, viewportHeight - height - margin));
      setPosition(old => old?.left === left && old?.top === top ? old : { left, top });
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    if (panelRef.current) observer?.observe(panelRef.current);
    observer?.observe(anchor);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      observer?.disconnect();
    };
  }, [anchor, busy, onCancel, dirty, error]);

  useEffect(() => { cancelRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    function onPointerDown(event) {
      if (!busy && !panelRef.current?.contains(event.target) && !anchor.contains(event.target)) onCancel(false);
    }
    function onKeyDown(event) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [anchor, busy, onCancel]);

  return createPortal(<section ref={panelRef} id="account-sign-out-confirmation" className="account-sign-out-confirmation" role="dialog" aria-labelledby="account-sign-out-title" aria-describedby="account-sign-out-description" aria-busy={busy} style={position || { visibility: 'hidden', top: 0, left: 0 }}>
    <div className="account-sign-out-icon" aria-hidden="true"><TablerIcon name="logout" size={17}/></div>
    <div>
      <h3 id="account-sign-out-title">{t('account.actions.confirmSignOut')}</h3>
      <p id="account-sign-out-description">{t(dirty ? 'account.actions.signOutUnsaved' : 'account.actions.signOutDescription')}</p>
    </div>
    {error && <p className="account-sign-out-error" role="alert">{error}</p>}
    <div className="account-sign-out-actions">
      <button ref={cancelRef} type="button" disabled={busy} onClick={() => onCancel()}>{t('calendarView.event.cancel')}</button>
      <button type="button" className="account-sign-out-confirm" disabled={busy || blocked} onClick={onConfirm}>{t(busy ? 'common.loading' : 'account.actions.signOut')}</button>
    </div>
  </section>, document.body);
}
