'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatMoney, formatShowTiming, postCommand, statusMeta } from './format';

export type CommercialDealSummary = {
  id: string;
  teamId: string;
  teamName: string;
  commercialOrigin: 'NINE' | 'EXTERNAL_TEAM';
  ownerPersonId: string;
  ownerName: string;
  createdByName: string;
  clientName: string;
  priceMode: 'PACKAGE' | 'INDIVIDUAL';
  totalCents: string | null;
  knownSubtotalCents: string | null;
  statusKey: string;
  confirmedCount: number;
  totalShows: number;
  hasSignal: boolean;
  hasContract: boolean;
  primaryDate: string | null;
  primaryTime: string | null;
  primaryOvernight: boolean;
  primaryEffectiveDate: string | null;
  primaryCity: string | null;
  primaryRegion: string | null;
  title: string;
  shows: Array<{
    id: string;
    artistId: string;
    artistName: string;
    title: string;
    commercialDate: string | null;
    clockTime: string | null;
    overnight: boolean;
    phase: string;
    confirmed: boolean;
  }>;
};

type Props = {
  summary: {
    negotiating: number;
    confirmed: number;
    expired: number;
    confirmedValueCents: string | null;
  };
  items: CommercialDealSummary[];
  context: string | null;
  canSell: boolean;
};

export function CommercialList({ summary, items, context, canSell }: Props) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [artistId, setArtistId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [month, setMonth] = useState('');
  const [expiring, setExpiring] = useState(false);
  const [notice, setNotice] = useState('');

  const artistOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of items) {
      for (const s of d.shows) map.set(s.artistId, s.artistName);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [items]);

  const ownerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of items) map.set(d.ownerPersonId, d.ownerName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [items]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(deal => {
      if (status && deal.statusKey !== status) return false;
      if (artistId && !deal.shows.some(s => s.artistId === artistId)) return false;
      if (ownerId && deal.ownerPersonId !== ownerId) return false;
      if (month && !deal.shows.some(s => s.commercialDate?.startsWith(month))) return false;
      if (needle) {
        const hay = [
          deal.title,
          deal.clientName,
          deal.ownerName,
          deal.primaryCity,
          ...deal.shows.map(s => `${s.artistName} ${s.title}`),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [items, q, status, artistId, ownerId, month]);

  const hasFilters = Boolean(q || status || artistId || ownerId || month);

  async function expirePast() {
    setExpiring(true);
    setNotice('');
    try {
      const res = await postCommand<{ expiredCount: number }>({
        action: 'negotiations.expire',
        context,
      });
      setNotice(
        res.expiredCount > 0
          ? `${res.expiredCount} apresentação(ões) em aberto com data passada encerrada(s).`
          : 'Nenhuma negociação aberta com data passada para encerrar.',
      );
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível encerrar negociações passadas.');
    } finally {
      setExpiring(false);
    }
  }

  return (
    <>
      <section className="summary-metrics" aria-label="Indicadores comerciais">
        <div className="metric">
          <small>Em negociação</small>
          <strong>{summary.negotiating}</strong>
        </div>
        <div className="metric">
          <small>Acordos confirmados</small>
          <strong>{summary.confirmed}</strong>
        </div>
        <div className="metric">
          <small>Volume confirmado</small>
          <strong>{formatMoney(summary.confirmedValueCents)}</strong>
        </div>
      </section>

      {notice && <p className="notice success" role="status">{notice}</p>}

      <search className="filter-panel" aria-label="Filtrar negociações">
        <div className="filter-grid">
          <label>
            Buscar
            <input
              type="search"
              value={q}
              placeholder="Evento, artista, cliente ou cidade"
              onChange={e => setQ(e.target.value)}
            />
          </label>
          <label>
            Situação
            <select value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">Todas</option>
              <option value="NEGOTIATION">Em negociação</option>
              <option value="PARTIAL">Parcialmente confirmado</option>
              <option value="CONFIRMED">Confirmado</option>
              <option value="POSTPONED">Adiado</option>
              <option value="CANCELED">Cancelado</option>
              <option value="EXPIRED">Encerrada</option>
            </select>
          </label>
          <label>
            Artista
            <select value={artistId} onChange={e => setArtistId(e.target.value)}>
              <option value="">Todos</option>
              {artistOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label>
            Vendedor
            <select value={ownerId} onChange={e => setOwnerId(e.target.value)}>
              <option value="">Todos</option>
              {ownerOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label>
            Mês
            <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
          </label>
        </div>
        <div className="actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
          <div className="actions">
            {hasFilters && (
              <button
                type="button"
                className="button small"
                onClick={() => { setQ(''); setStatus(''); setArtistId(''); setOwnerId(''); setMonth(''); }}
              >
                Limpar filtros
              </button>
            )}
            <small className="muted">
              {filtered.length} {filtered.length === 1 ? 'negociação exibida' : 'negociações exibidas'}
            </small>
          </div>
          {canSell && (
            <button type="button" className="button small" disabled={expiring} onClick={expirePast}>
              {expiring ? 'Verificando…' : 'Encerrar negociações passadas'}
            </button>
          )}
        </div>
      </search>

      <section className="panel" aria-label="Lista de negociações comerciais">
        {filtered.length > 0 ? (
          filtered.map(deal => {
            const meta = statusMeta(deal.statusKey);
            return (
              <Link key={deal.id} href={`/comercial/${deal.id}`} prefetch={false} className="deal-row">
                <div className="deal-row-main">
                  <div className="deal-row-top">
                    <strong>{deal.title}</strong>
                    <span className={`pill ${meta.tone}`}>{meta.label}</span>
                    {deal.totalShows > 1 && <span className="pill">{deal.totalShows} artistas</span>}
                    {deal.commercialOrigin === 'EXTERNAL_TEAM' && <span className="pill">Equipe externa</span>}
                    {deal.primaryOvernight && <span className="pill night">D+1</span>}
                  </div>
                  <div className="deal-row-meta">
                    <span>{deal.shows.map(s => s.artistName).join(' + ')}</span>
                    <span>Cliente: {deal.clientName}</span>
                    <span>{formatShowTiming(deal.primaryDate, deal.primaryTime, deal.primaryOvernight, deal.primaryEffectiveDate)}</span>
                    {deal.primaryCity && (
                      <span>{deal.primaryCity}{deal.primaryRegion ? '/' + deal.primaryRegion : ''}</span>
                    )}
                    <span>Vendedor: {deal.ownerName}</span>
                  </div>
                </div>
                <div className="deal-row-side">
                  <span className="deal-row-value">{formatMoney(deal.totalCents)}</span>
                  <small className="muted">
                    {deal.hasContract ? 'Contrato assinado' : deal.hasSignal ? 'Sinal informado' : 'Sem confirmação'}
                  </small>
                </div>
              </Link>
            );
          })
        ) : (
          <p className="empty">
            {hasFilters ? 'Nenhuma negociação encontrada com os filtros atuais.' : 'Nenhuma negociação registrada neste ambiente.'}
          </p>
        )}
      </section>
    </>
  );
}
