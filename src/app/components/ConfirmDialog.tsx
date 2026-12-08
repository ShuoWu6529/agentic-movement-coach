// A small confirmation dialog, used before the recorded video is deleted (R-V6): when the patient
// deletes it, or leaves the summary or review for the exercise list. Focus starts on the safe choice.

import { useEffect, useId, useRef, type ReactNode } from 'react';
import ui from './ui.module.css';
import styles from './ConfirmDialog.module.css';

interface Props {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, children, confirmLabel, cancelLabel, onConfirm, onCancel }: Props) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => opener?.focus?.();
  }, []);
  return (
    <div className={styles.backdrop}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className={`${ui.card} ${styles.dialog}`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
      >
        <h2 id={`${id}-title`} className={styles.title}>{title}</h2>
        <div id={`${id}-body`} className={styles.body}>{children}</div>
        <div className={ui.actions}>
          <button ref={cancelRef} type="button" className={ui.primary} onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className={ui.secondary} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
