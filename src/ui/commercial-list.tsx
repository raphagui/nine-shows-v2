'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MonthPickerInput } from './date-picker';
import { formatMoney, formatShowTiming, statusMeta } from './format';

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
  fullDealVisible: boolean;
  scopedTotalCents: string | null;
  scopedKnownSubtotalCents: string | null;
  statusKey: string;
  confirmedCount: number;
  confirmedVolumeCents: string | null;
  confirmedVolumeIncomplete: boolean;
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
    confirmedValueIncomplete: boolean;
  };
  items: CommercialDealSummary[];
};

const INACTIVE_STATUSES = new Set(['CANCELED', 'EXPIRED', 'HISTORICAL']);

export function CommercialList({ summary, items }: Props) {
  const searchParams = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [status, setStatus] = useState(() => searchParams.get('status') || 'ACTIVE_DEFAULT');
  const [artistId, setArtistId] = useState(() => searchParams.get('artista') ?? '');
  const [ownerId, setOwnerId] = useState(() => searchParams.get('vendedor') ?? '');
  const [month, setMonth] = useState(() => {
    const raw = searchParams.get('mes') ?? '';
    return /^\d{4}-\d{2}$/.test(raw) ? raw : '';
  });

  useEffect(() => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (status && status !== 'ACTIVE_DEFAULT') sp.set('status', status);
    if (artistId) sp.set('artista', artistId);
    if (ownerId) sp.set('vendedor', ownerId);
    if (month) sp.set('mes', month);
    const nextUrl = sp.toString() ? `${window.location.pathname}?${sp.toString()}` : window.location.pathname;
    if (nextUrl !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [q, status, artistId, ownerId, month]);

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
      if (status === 'ACTIVE_DEFAULT') {
        if (INACTIVE_STATUSES.has(deal.statusKey)) return false;
      } else if (status !== 'ALL' && deal.statusKey !== status) {
        return false;
      }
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

  const hasFilters = Boolean(q || status !== 'ACTIVE_DEFAULT' || artistId || ownerId || month);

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
          <small>Volume confirmado ativo</small>
          <strong>{formatMoney(summary.confirmedValueCents)}</strong>
          {summary.confirmedValueIncomplete && <small>Parcial: há valores a definir ou restritos.</small>}
        </div>
      </section>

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
              <option value="ACTIVE_DEFAULT">Ativas (padrão)</option>
              <option value="ALL">Todas (inclui encerradas/canceladas)</option>
              <option value="NEGOTIATION">Em negociação</option>
              <option value="PARTIAL">Parcialmente confirmado</option>
              <option value="CONFIRMED">Confirmado</option>
              <option value="POSTPONED">Adiado</option>
              <option value="CANCELED">Cancelado</option>
              <option value="EXPIRED">Encerrada</option>
              <option value="HISTORICAL">Histórico tardio</option>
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
          <MonthPickerInput label="Mês" value={month} onChange={setMonth} />
        </div>
        <div className="actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
          <div className="actions">
            {hasFilters && (
              <button
                type="button"
                className="button small"
                onClick={() => { setQ(''); setStatus('ACTIVE_DEFAULT'); setArtistId(''); setOwnerId(''); setMonth(''); }}
              >
                Limpar filtros
              </button>
            )}
            <small className="muted">
              {filtered.length} {filtered.length === 1 ? 'negociação exibida' : 'negociações exibidas'}
              {summary.expired > 0 && status === 'ACTIVE_DEFAULT'
                ? ` · ${summary.expired} ${summary.expired === 1 ? 'encerrada' : 'encerradas'} fora das ativas (após 7 dias sem confirmação)`
                : ''}
            </small>
          </div>
          {summary.expired > 0 && status !== 'EXPIRED' && (
            <button type="button" className="button small ghost" onClick={() => setStatus('EXPIRED')}>
              Ver encerradas ({summary.expired})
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
                  <span className="deal-row-value">{formatMoney(deal.fullDealVisible ? deal.totalCents : deal.scopedTotalCents ?? deal.scopedKnownSubtotalCents)}</span>
                  {!deal.fullDealVisible && <small className="muted">{deal.scopedTotalCents === null && deal.scopedKnownSubtotalCents !== null ? 'Subtotal conhecido no seu escopo' : 'Valor no seu escopo'}</small>}
                  <small className="muted">
                    {deal.hasContract ? 'Contrato assinado' : deal.hasSignal ? 'Sinal informado' : 'Sem confirmação'}
                  </small>
                </div>
              </Link>
            );
          })
        ) : (
          <p className="empty">
            {hasFilters ? 'Nenhuma negociação encontrada com os filtros atuais.' : 'Nenhuma negociação ativa neste ambiente.'}
          </p>
        )}
      </section>
    </>
  );
}
