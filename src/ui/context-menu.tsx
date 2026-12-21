'use client';

import { useEffect, useRef, type ReactNode } from 'react';

// Menu contextual acessível (mesmo padrão H01 de AccountMenu): fecha ao clicar fora,
// fecha com Escape devolvendo foco ao gatilho e fecha ao acionar um item interno.
export function ContextMenu({
  label = 'Mais ações',
  ariaLabel,
  compact = false,
  children,
}: {
  label?: string;
  ariaLabel?: string;
  compact?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const doc = menu.ownerDocument;
    const summary = menu.querySelector('summary');

    function closeOutside(event: PointerEvent) {
      if (menu && menu.open && !event.composedPath().includes(menu)) {
        menu.open = false;
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (!menu || !menu.open || event.key !== 'Escape' || event.defaultPrevented) return;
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
  }, []);

  function closeOnItemClick(event: React.MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a') && ref.current) {
      ref.current.open = false;
    }
  }

  return (
    <details className={compact ? 'row-menu row-menu-dots' : 'row-menu'} ref={ref}>
      <summary className={compact ? 'row-dots-btn' : 'button small'} aria-label={ariaLabel ?? label}>
        {compact ? '•••' : label}
      </summary>
      <div className="row-menu-panel" role="group" aria-label={ariaLabel ?? label} onClick={closeOnItemClick}>
        {children}
      </div>
    </details>
  );
}
