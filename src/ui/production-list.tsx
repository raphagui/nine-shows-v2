'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDateBr, formatMoney, formatShowTiming, postCommand } from './format';

export type ProductionListItem = {
  id: string;
  dealId: string;
  artistId: string;
  artistName: string;
  title: string;
  commercialDate: string | null;
  clockTime: string | null;
  overnight: boolean;
  effectiveDate: string | null;
  durationMinutes: number | null;
  venueName: string | null;
  city: string | null;
  region: string | null;
  phase: string;
  confirmed: boolean;
  productionMode: string;
  productionResponsibleName: string;
  statusKey: string;
  statusLabel: string;
  statusTone: string;
  deliveredAt: string | null;
  isArtistOnly: boolean;
  teamCount: number;
  expenseCount: number;
  knownCostCents: string | null;
  unknownCount: number;
};

type Availability = {
  id: string;
  revision: number;
  title: string;
  artistName: string;
  date: string | null;
  clockTime: string | null;
  overnight: boolean;
  effectiveDate: string | null;
  city: string | null;
  region: string | null;
};

type Props = {
  filters: { q: string; artistId?: string; status?: string };
  next?: string;
  previous?: string;
  context: string | null;
  available: Availability[];
  summary: { total: number; inProduction: number; delivered: number };
  artists: Array<{ id: string; name: string }>;
  hasEmptyRoleScope?: boolean;
  pendingAssignmentCount?: number;
  items: ProductionListItem[];
};

function AvailableShow({ show, context }: { show: Availability; context: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function claim() {
    setPending(true);
    setError('');
    try {
      await postCommand({ action: 'production.claim', context, showId: show.id, showRevision: show.revision });
      router.push('/producao/' + show.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível assumir a produção.');
      setPending(false);
    }
  }
  return (
    <article className="panel inset" id={'disponivel-' + show.id}>
      <div className="section-head">
        <div>
          <strong>{show.artistName} · {show.title}</strong>
          <div className="muted">
            {[formatShowTiming(show.date, show.clockTime, show.overnight, show.effectiveDate),
              show.city, show.region].filter(Boolean).join(' · ')}
          </div>
        </div>
        <button type="button" className="button primary" disabled={pending} onClick={claim}>
          {pending ? 'Assumindo…' : 'Assumir produção'}
        </button>
      </div>
      {error && <p role="alert">{error} <button type="button" className="link" onClick={() => window.location.reload()}>Atualizar lista</button></p>}
    </article>
  );
}

export function ProductionList({ summary, artists, items, available, filters, next, previous, context, hasEmptyRoleScope = false, pendingAssignmentCount = 0 }: Props) {
  function href(after: string) {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.artistId) params.set('artistId', filters.artistId);
    if (filters.status) params.set('filter', filters.status);
    if (after) params.set('after', after);
    return '/producao?' + params;
  }
  return (
    <div className="stack">
        <form method="get" action="/producao" className="filters-row">
          <label>
            Buscar show
            <input
              type="search"
              name="q" defaultValue={filters.q}
              maxLength={160}
              placeholder="Artista, evento, cidade ou responsável"
            />
          </label>
          <label>
            Artista
            <select name="artistId" defaultValue={filters.artistId} onChange={e => e.target.form?.requestSubmit()}>
              <option value="">Todos os artistas</option>
              {artists.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Situação
            <select name="filter" defaultValue={filters.status} onChange={e => e.target.form?.requestSubmit()}>
              <option value="">Todas as situações</option>
              <option value="AVAILABLE">Em aberto para assumir</option>
              <option value="OPEN">Em produção</option>
              <option value="DELIVERED">Entregue</option>
              <option value="EXTERNAL">Produção externa</option>
              <option value="UNASSIGNED">A definir</option>
              <option value="NONE">Não aplicável</option>
            </select>
          </label>
          <button type="submit" className="button">Buscar</button>
        </form>

      {pendingAssignmentCount > 0 && (
        <p className="notice warn" role="status">
          <strong>{pendingAssignmentCount} {pendingAssignmentCount === 1 ? 'show confirmado aguarda' : 'shows confirmados aguardam'} definição de Produção.</strong>{' '}
          Abra a ficha correspondente para definir a equipe ou o produtor responsável.
        </p>
      )}
      {available.length > 0 && (
        <section className="stack" aria-label="Produção em aberto">
          <div>
            <h2>Produção em aberto</h2>
            <p className="muted">Assuma o show para o qual você foi designado. A ficha abrirá em seguida.</p>
          </div>
          {available.map(show => <AvailableShow key={show.id} show={show} context={context} />)}
        </section>
      )}
      {(items.length > 0 || !available.length) && <>
      <section className="summary-metrics" aria-label="Resumo de Produção">
        <div className="metric">
          <small>Shows no seu escopo</small>
          <strong>{summary.total}</strong>
        </div>
        <div className="metric">
          <small>Em produção</small>
          <strong>{summary.inProduction}</strong>
        </div>
        <div className="metric">
          <small>Entregues</small>
          <strong>{summary.delivered}</strong>
        </div>
      </section>

      <section className="panel inset stack" aria-label="Filtros e lista de shows em Produção">
        {items.length > 0 ? (
          <div className="panel" style={{ overflow: 'hidden' }}>
            {items.map(item => (
              <Link key={item.id} href={`/producao/${item.id}`} prefetch={false} className="prod-row">
                <div>
                  <strong>
                    {item.artistName} · {item.title}
                  </strong>
                  {!item.confirmed && (
                    <span className="pill negotiation" style={{ marginInlineStart: 6 }}>
                      Pré-produção · Em negociação
                    </span>
                  )}
                  <small className="muted" style={{ display: 'block' }}>
                    {[item.venueName, item.city, item.region].filter(Boolean).join(' · ') || 'Local a definir'}
                    {item.phase === 'CANCELED' ? ' · Cancelado' : ''}
                  </small>
                </div>
                <div>
                  <span>
                    {formatShowTiming(item.commercialDate, item.clockTime, item.overnight, item.effectiveDate)}
                  </span>
                  {item.overnight && (
                    <span className="pill night" style={{ marginInlineStart: 6 }}>
                      D+1 · {formatDateBr(item.effectiveDate)}
                    </span>
                  )}
                </div>
                <div>
                  <span style={{ display: 'block', fontWeight: 600 }}>{item.productionResponsibleName}</span>
                  {!item.isArtistOnly ? (
                    <small className="muted">
                      Custo conhecido: {formatMoney(item.knownCostCents)} · {item.teamCount} equipe · {item.expenseCount} desp.
                    </small>
                  ) : (
                    <small className="muted">
                      Equipe confirmada: {item.teamCount} {item.teamCount === 1 ? 'integrante' : 'integrantes'}
                    </small>
                  )}
                </div>
                <div>
                  <span className={`pill ${item.statusTone}`}>{item.statusLabel}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : hasEmptyRoleScope ? (
          <div className="empty">
            <p><strong>Nenhum artista vinculado à sua função de Produção neste ambiente.</strong></p>
            <p className="muted">Sua conta possui o papel de Produção ativo, mas a exibição de shows depende da vinculação dos artistas correspondentes. Peça ao administrador ou gestor para ajustar seu escopo em Pessoas e vínculos.</p>
          </div>
        ) : (
          <p className="empty">
            Nenhuma ficha encontrada com estes filtros.
          </p>
        )}
      </section>
      </>}
      <div className="actions">
        {previous !== undefined && <Link className="button" href={href(previous)}>Anterior</Link>}
        {next && <Link className="button" href={href(next)}>Próxima página</Link>}
      </div>
    </div>
  );
}
