'use client';

import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  editable?: boolean;
  dirty?: boolean;
  wide?: boolean;
  footer?: ReactNode;
  children: ReactNode;
};

// Modern Web Guidance: native <dialog> via showModal() with overscroll-behavior containment.
// Editable dialogs lock backdrop dismiss (PF-H07) and confirm before discarding dirty edits.
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  editable = false,
  dirty = false,
  wide = false,
  footer,
  children,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.setAttribute('closedby', editable ? 'none' : 'any');
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      returnFocusRef.current?.focus();
    }
  }, [open, editable]);

  function requestClose() {
    if (editable && dirty) {
      if (!window.confirm('Descartar as alterações desta janela?')) return;
    }
    onClose();
  }

  function handleCancel(event: React.SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    requestClose();
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (editable) return;
    if (event.target === ref.current) {
      onClose();
    }
  }

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      className={wide ? 'n-dialog wide' : 'n-dialog'}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <div className="h-dialog-shell">
        <header className="h-modalhead">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p className="muted"><small>{subtitle}</small></p>}
          </div>
          <button
            type="button"
            className="h-close"
            aria-label="Fechar janela"
            onClick={requestClose}
          >
            ×
          </button>
        </header>
        <div className="h-modalbody">{children}</div>
        {footer && <footer className="h-modalfoot">{footer}</footer>}
      </div>
    </dialog>
  );
}
