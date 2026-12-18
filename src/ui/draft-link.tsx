'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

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
