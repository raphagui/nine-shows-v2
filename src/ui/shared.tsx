import Link from 'next/link';
import type { ReactNode } from 'react';
import { DraftLink } from './draft-link';

export function Brand() {
  return <span className="brand" aria-label="Nine Shows">nine<b>.</b><small>SHOWS</small></span>;
}

export function Heading({ title, detail, category, children }: {
  title: string; detail?: string; category?: string; children?: ReactNode;
}) {
  return <header className="heading">
    <div>
      {category && <p className="eyebrow">{category}</p>}
      <h1>{title}</h1>
      {detail && <p className="subtitle">{detail}</p>}
    </div>
    {children}
  </header>;
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="panel inset stack"><h2>{title}</h2>{children}</section>;
}

export function AddLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link className="button primary" href={href} prefetch={false}>{children}</Link>;
}

export function Monogram({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = (words.length > 1 ? [words[0], words.at(-1)] : words)
    .map(word => word?.[0]).join('').toUpperCase();
  return <span className="monogram" aria-hidden="true">{initials}</span>;
}

export function Row({ href, name, sub, badge, teams }: { href: string; name: string; sub?: string | null; badge?: string; teams?: string[] }) {
  return <Link className="row-link" href={href} prefetch={false}>
    <span className="row-main"><Monogram name={name} /><span><strong>{name}</strong>{sub && <small>{sub}</small>}</span></span>
    {!!teams?.length && <span className="row-teams">{teams.map(team => <span className="badge" key={team}>{team}</span>)}</span>}
    {badge && <span className="badge">{badge}</span>}
    <span aria-hidden="true" className="chevron">›</span>
  </Link>;
}

export function TextField({ name, label, value, limit = 160, required, type = 'text' }: {
  name: string; label: string; value?: string | null; limit?: number; required?: boolean; type?: 'text' | 'email' | 'tel';
}) {
  return <label>{label}<input name={name} type={type} defaultValue={value ?? ''} maxLength={limit} required={required} /></label>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Back({ href, children }: { href: string; children: ReactNode }) {
  return <DraftLink className="back" href={href}>‹ {children}</DraftLink>;
}
