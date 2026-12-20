'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';

type Suggestion = { id: string; name: string; city?: string | null; reference?: string | null };
export function Search({ href, endpoint, label, value }: { href: string; endpoint: string; label: string; value: string }) {
  const [query, setQuery] = useState(value);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const labelId = useId();

  useEffect(() => {
    if (!open || query.trim().length < 2) return;
    const controller = new AbortController();
    const handle = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/foundation/' + endpoint + '?q=' + encodeURIComponent(query), {
          cache: 'no-store', signal: controller.signal,
        });
        if (response.ok && !controller.signal.aborted) {
          setSuggestions(((await response.json()) as Suggestion[]).slice(0, 6));
        }
      } catch {
        // The submitted search remains available if suggestions cannot be fetched.
      }
    }, 180);
    return () => { controller.abort(); window.clearTimeout(handle); };
  }, [endpoint, open, query]);

  return <form className="search" action={href} role="search" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <label className="sr-only" htmlFor={labelId}>{label}</label>
    <input id={labelId} name="q" type="search" placeholder={label} autoComplete="off" maxLength={160} value={query}
      onChange={e => { setQuery(e.target.value); setSuggestions([]); setOpen(true); }} onFocus={() => setOpen(true)} />
    <button type="submit" className="button">Buscar</button>
    {open && query.trim().length >= 2 && suggestions.length > 0 &&
      <ul className="suggestions" aria-label="Sugestões de busca">
        {suggestions.map(item => <li key={item.id}><Link href={href + '/' + item.id} prefetch={false}>
          {item.name}{(item.city || item.reference) && <small>{item.city || item.reference}</small>}
        </Link></li>)}
      </ul>}
  </form>;
}

export function CatalogPages({ href, query, page, more }: { href: string; query: string; page: number; more: boolean }) {
  if (!more && page === 1) return null;
  const url = (n: number) => href + '?' + new URLSearchParams({ q: query, pagina: String(n) });
  return <nav className="row-actions" aria-label="Páginas de cadastros">
    {page > 1 && <Link className="button quiet" prefetch={false} href={url(page - 1)}>Anterior</Link>}
    <span>Página {page}</span>
    {more && <Link className="button quiet" prefetch={false} href={url(page + 1)}>Próxima</Link>}
  </nav>;
}
