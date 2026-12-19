'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function DraftLink({
  href,
  className,
  children,
  'aria-current': ariaCurrent,
  'aria-label': ariaLabel,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  'aria-current'?: 'page' | undefined;
  'aria-label'?: string | undefined;
}) {
  return <Link href={href} className={className} aria-current={ariaCurrent} aria-label={ariaLabel} prefetch={false} onNavigate={event => {
    if (document.querySelector('[data-draft="true"]') && !window.confirm('Descartar as alterações deste cadastro?')) event.preventDefault();
  }}>{children}</Link>;
}

// Muda somente a posição horizontal do menu. A ficha e o foco continuam no lugar.
export function MainNavigation({ current, children }: { current: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector('a[aria-current="page"]');
    if (!nav || !active) return;
    function reveal() {
      if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
      const bounds = nav.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      if (item.left < bounds.left || item.right > bounds.right) {
        nav.scrollLeft += (item.left + item.right - bounds.left - bounds.right) / 2;
      }
    }
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    observer.observe(active);
    return () => observer.disconnect();
  }, [current]);
  return <nav ref={ref} aria-label="Navegação principal">{children}</nav>;
}
