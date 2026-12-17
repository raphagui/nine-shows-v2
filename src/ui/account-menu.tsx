'use client';

import { useEffect, useRef, type ReactNode } from 'react';

function bindAccountMenu(menu: HTMLDetailsElement) {
  const doc = menu.ownerDocument;
  const summary = menu.querySelector('summary');
  function closeOutside(event: PointerEvent) {
    if (menu.open && !event.composedPath().includes(menu)) menu.open = false;
  }
  function closeOnEscape(event: KeyboardEvent) {
    if (!menu.open || event.key !== 'Escape' || event.defaultPrevented) return;
    const focusInside = menu.contains(doc.activeElement);
    event.preventDefault();
    menu.open = false;
    if (focusInside) summary?.focus();
  }
  doc.addEventListener('pointerdown', closeOutside, true);
  doc.addEventListener('keydown', closeOnEscape);
  return () => {
    doc.removeEventListener('pointerdown', closeOutside, true);
    doc.removeEventListener('keydown', closeOnEscape);
  };
}

export function AccountMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current) return bindAccountMenu(ref.current);
  }, []);
  return <details className="account" ref={ref}>{children}</details>;
}
