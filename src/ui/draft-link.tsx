'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

export function DraftLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return <Link href={href} className={className} prefetch={false} onNavigate={event => {
    if (document.querySelector('[data-draft="true"]') && !window.confirm('Descartar as alterações deste cadastro?')) event.preventDefault();
  }}>{children}</Link>;
}
