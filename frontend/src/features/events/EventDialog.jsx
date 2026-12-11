import { confirmAction } from '../ui/confirmAction';
import { useEffect, useRef } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import './event-surface.css';

export function EventDialog({ children, onClose, label, busy, className = 'event-dialog' }) {
  const ref = useRef(null);
  const backdropPress = useRef(false);
  const { locale, t} = useLocale();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  async function requestClose() {
    if (busy) return;
    const dirty = ref.current?.querySelector('[data-unsaved="true"]');
    if (dirty && !await confirmAction(t('ui.inline.features.events.eventDialog.discard-unsaved-changes-3060b5'))) return;
    onClose();
  }

  function cancel(event) {
    event.preventDefault();
    requestClose();
  }

  return (
    <dialog ref={ref} className={className} aria-label={label} onCancel={cancel} onPointerDown={event=>{const r=event.currentTarget.getBoundingClientRect();backdropPress.current=event.target===event.currentTarget&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom);}} onClick={event=>{const r=event.currentTarget.getBoundingClientRect();if(backdropPress.current&&event.target===event.currentTarget&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))requestClose();backdropPress.current=false;}}>
      {typeof children === 'function' ? children({ requestClose }) : children}
    </dialog>
  );
}
