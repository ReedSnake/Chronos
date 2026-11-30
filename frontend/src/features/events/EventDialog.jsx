import { useEffect, useRef } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import './event-surface.css';

export function EventDialog({ children, onClose, label, busy, className = 'event-dialog' }) {
  const ref = useRef(null);
  const { locale, t} = useLocale();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  function requestClose() {
    if (busy) return;
    const dirty = ref.current?.querySelector('[data-unsaved="true"]');
    if (dirty && !window.confirm(t('ui.inline.features.events.eventDialog.discard-unsaved-changes-3060b5'))) return;
    onClose();
  }

  function cancel(event) {
    event.preventDefault();
    requestClose();
  }

  return (
    <dialog ref={ref} className={className} aria-label={label} onCancel={cancel}>
      {typeof children === 'function' ? children({ requestClose }) : children}
    </dialog>
  );
}
