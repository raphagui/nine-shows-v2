'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { normalizeSearchText } from '@/domain/production';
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
  context: string | null;
  available: Availability[];
  summary: { total: number; inProduction: number; delivered: number };
  artists: Array<{ id: string; name: string }>;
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

export function ProductionList({ summary, artists, items, available, context }: Props) {
  const [query, setQuery] = useState('');
  const [artistId, setArtistId] = useState('');
  const [status, setStatus] = useState('');

  const filtered = useMemo(() => {
    const needle = normalizeSearchText(query);
    return items.filter(item => {
      if (artistId && item.artistId !== artistId) return false;
      if (status && item.statusKey !== status) return false;
      if (needle) {
        const hay = normalizeSearchText(
          [item.artistName, item.title, item.city, item.venueName, item.productionResponsibleName]
            .filter(Boolean)
            .join(' '),
        );
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [items, query, artistId, status]);

  return (
    <div className="stack">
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
        <div className="filters-row">
          <label>
            Buscar show
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Artista, evento, cidade ou responsável"
            />
          </label>
          <label>
            Artista
            <select value={artistId} onChange={e => setArtistId(e.target.value)}>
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
            <select value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">Todas as situações</option>
              <option value="OPEN">Em produção</option>
              <option value="DELIVERED">Entregue</option>
              <option value="EXTERNAL">Produção externa</option>
              <option value="UNASSIGNED">A definir</option>
              <option value="NONE">Não aplicável</option>
            </select>
          </label>
        </div>

        {filtered.length > 0 ? (
          <div className="panel" style={{ overflow: 'hidden' }}>
            {filtered.map(item => (
              <Link key={item.id} href={`/producao/${item.id}`} prefetch={false} className="prod-row">
                <div>
                  <strong>
                    {item.artistName} · {item.title}
                  </strong>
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
                    <small className="muted">Equipe confirmada: {item.teamCount} integrante(s)</small>
                  )}
                </div>
                <div>
                  <span className={`pill ${item.statusTone}`}>{item.statusLabel}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p className="empty">
            Nenhuma ficha encontrada com estes filtros.
          </p>
        )}
      </section>
      </>}
    </div>
  );
}
