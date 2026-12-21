'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { DraftLink } from './draft-link';

export type AdminNavItem = {
  slug: string;
  href: string;
  name: string;
  detail: string;
};

export function AdminDropdown({
  items,
  current,
}: {
  items: AdminNavItem[];
  current: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const active = items.some(i => i.slug === current);

  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const doc = menu.ownerDocument;
    const summary = menu.querySelector('summary');
    function closeOutside(event: PointerEvent) {
      if (menu && menu.open && !event.composedPath().includes(menu)) menu.open = false;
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

  if (items.length === 0) return null;

  return (
    <details className="nav-group" ref={ref} data-active={active ? 'true' : undefined}>
      <summary aria-current={active ? 'page' : undefined}>
        Gestão
      </summary>
      <div className="nav-group-menu" aria-label="Funções administrativas">
        {items.map(item => (
          <div
            key={item.slug}
            onClick={() => {
              if (ref.current) ref.current.open = false;
            }}
          >
            <DraftLink
              href={item.href}
              className="nav-group-item"
              aria-current={current === item.slug ? 'page' : undefined}
            >
              <strong>{item.name}</strong>
              <small className="muted">{item.detail}</small>
            </DraftLink>
          </div>
        ))}
      </div>
    </details>
  );
}

export function ContextSwitcher({
  currentTeamId,
  currentLabel,
  isAdmin,
  teams,
}: {
  currentTeamId: string | null;
  currentLabel: string;
  isAdmin: boolean;
  teams: Array<{ id: string; name: string }>;
}) {
  const pathname = usePathname();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');

  const canSwitch = teams.length > 1 || (isAdmin && teams.length > 0);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !e.composedPath().includes(wrapRef.current)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  async function switchContext(nextTeamId: string | null) {
    setOpen(false);
    if (nextTeamId === currentTeamId || switching) return;
    if (
      document.querySelector('[data-draft="true"]') &&
      !window.confirm('Descartar as alterações deste cadastro para trocar de ambiente?')
    ) {
      return;
    }
    setSwitching(true);
    setError('');
    try {
      const res = await fetch('/api/foundation/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'context', teamId: nextTeamId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(typeof body?.message === 'string' ? body.message : 'Não foi possível trocar de ambiente.');
        setSwitching(false);
        return;
      }
      document.dispatchEvent(new Event('nine:draft-discarded'));

      // UX90-11 + V97 R07: sonda primeiro a rota atual (inclusive detalhes), depois a listagem do módulo pai, e por fim /inicio com aviso claro.
      const navigateTo = (target: string) => {
        const dest = new URL(target, window.location.origin);
        window.location.assign(dest.href);
      };
      const isAccessible = async (candidatePath: string): Promise<boolean> => {
        const probe = await fetch(candidatePath, { cache: 'no-store' }).catch(() => null);
        if (!probe || !probe.ok) return false;
        const html = await probe.text();
        return (
          !html.includes('Acesso indisponível') &&
          !html.includes('Cadastro indisponível') &&
          !html.includes('Show indisponível')
        );
      };
      if (pathname && pathname !== '/' && pathname !== '/inicio') {
        if (await isAccessible(pathname)) {
          navigateTo(pathname);
          return;
        }
        const segments = pathname.split('/').filter(Boolean);
        if (segments.length > 1) {
          const parentPath = `/${segments[0]}`;
          if (await isAccessible(parentPath)) {
            navigateTo(`${parentPath}?contexto=ajustado`);
            return;
          }
        }
        navigateTo('/inicio?contexto=ajustado');
        return;
      }
      navigateTo('/inicio');
    } catch {
      setError('Não foi possível trocar de ambiente.');
      setSwitching(false);
    }
  }

  return (
    <div className="context-strip">
      <span>Ambiente de teste</span>
      <div className="context-strip-right" ref={wrapRef}>
        <strong>{currentLabel}</strong>
        {canSwitch && (
          <div className="context-quick">
            <button
              type="button"
              className="context-quick-btn"
              aria-expanded={open}
              aria-label="Trocar ambiente rapidamente"
              disabled={switching}
              onClick={() => setOpen(prev => !prev)}
            >
              {switching ? 'Trocando…' : 'Trocar ▾'}
            </button>
            {open && (
              <div className="context-quick-menu" role="dialog" aria-label="Escolher ambiente de trabalho">
                {isAdmin && (
                  <button
                    type="button"
                    className={`context-quick-opt${currentTeamId === null ? ' active' : ''}`}
                    onClick={() => switchContext(null)}
                  >
                    <span>Nine Shows · todas as equipes</span>
                    {currentTeamId === null && <span aria-hidden="true">✓</span>}
                  </button>
                )}
                {teams.map(team => (
                  <button
                    key={team.id}
                    type="button"
                    className={`context-quick-opt${currentTeamId === team.id ? ' active' : ''}`}
                    onClick={() => switchContext(team.id)}
                  >
                    <span>{team.name}</span>
                    {currentTeamId === team.id && <span aria-hidden="true">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {error && <small className="error-text" role="alert">{error}</small>}
      </div>
    </div>
  );
}
