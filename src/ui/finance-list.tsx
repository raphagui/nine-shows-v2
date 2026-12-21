'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatDateBr, formatMoney, sendCommand } from './format';

export type FinanceListShowItem = {
  id: string;
  dealId: string;
  isPackage: boolean;
  packageSize: number;
  artistId: string;
  artistName: string;
  title: string;
  clientName: string;
  commercialDate: string | null;
  city: string | null;
  region: string | null;
  phase: string;
  scope: string;
  grossCents: string | null;
  receivedCents: string;
  custodyCents?: string;
  transfersInCents?: string;
  transfersOutCents?: string;
  toPayCents: string | null;
  resultCents: string | null;
  negativeResult: boolean;
  statusKey: 'CLOSED' | 'REVIEW' | 'EXTERNAL' | 'CANCELED' | 'OPEN';
  statusLabel: string;
  statusTone: 'confirmed' | 'negotiation' | 'canceled';
  closureVersion: number | null;
  reviewOpen: boolean;
  closeable: boolean;
  pendingSignals: number;
  teamFeeStatus: string | null;
  teamFeeDueCents: string | null;
};

export type TeamFeeRowItem = {
  showId: string;
  title: string;
  artistId: string;
  artistName: string;
  commercialDate: string | null;
  phase: string;
  debtorTeamId: string | null;
  canOpenBook: boolean;
  debtorTeamName: string;
  applicable: boolean;
  mode: 'EXEMPT' | 'FIXED' | 'PERCENT';
  ruleLabel: string;
  dueCents: string | null;
  declaredPaidCents: string;
  confirmedPaidCents: string;
  notLocatedPendingCents: string;
  divergentConfirmedCents: string;
  remainingToConfirmCents: string | null;
  status: string;
  entries: Array<{
    id: string;
    amountCents: string;
    paidAt: string;
    status: 'DECLARED' | 'CONFIRMED';
    conferenceStatus: 'PENDING' | 'CONFIRMED' | 'NOT_LOCATED';
    holderName: string;
    holderDivergent: boolean;
    note: string | null;
    conferenceNote: string | null;
  }>;
};

export type FinanceListProps = {
  context: string | null;
  metrics: {
    contractedCents: string;
    contractedIncomplete: boolean;
    receivedCents: string;
    transfersInCents?: string;
    transfersOutCents?: string;
    custodyCents?: string;
    remainingToReceiveCents: string;
    toPayCents: string;
  };
  canAccessTeamFees: boolean;
  hasEmptyRoleScope?: boolean;
  pendingResponsibility?: Array<{
    id: string;
    dealId: string;
    artistName: string;
    title: string;
    commercialDate: string | null;
    city: string | null;
    region: string | null;
    productionPending: boolean;
  }>;
  pendingResponsibilityTotal?: number;
  pendingResponsibilityPage?: number;
  pendingResponsibilityPages?: number;
  artists: Array<{ id: string; name: string }>;
  items: FinanceListShowItem[];
  teamFees: {
    summary: {
      totalShows: number;
      applicableShows: number;
      dueCents: string;
      declaredCents: string;
      confirmedCents: string;
      pendingToConfirmCents: string;
    };
    canManageRule: boolean;
    items: TeamFeeRowItem[];
  } | null;
};

const TEAM_FEE_STATUS_META: Record<string, { label: string; tone: 'confirmed' | 'negotiation' | 'canceled' }> = {
  EXEMPT: { label: 'Isenta', tone: 'canceled' },
  PENDING: { label: 'Pendente', tone: 'negotiation' },
  PARTIAL: { label: 'Parcial', tone: 'negotiation' },
  DECLARED: { label: 'Informado · conferir', tone: 'negotiation' },
  NOT_LOCATED: { label: 'Não localizado', tone: 'canceled' },
  DIVERGENT: { label: 'Divergência', tone: 'canceled' },
  CONFIRMED: { label: 'Confirmada', tone: 'confirmed' },
  UNKNOWN_BASE: { label: 'Base a definir', tone: 'negotiation' },
};

export function FinanceList({
  context,
  metrics,
  canAccessTeamFees,
  hasEmptyRoleScope = false,
  pendingResponsibility = [],
  pendingResponsibilityTotal,
  pendingResponsibilityPage = 1,
  pendingResponsibilityPages = 1,
  artists,
  items,
  teamFees,
}: FinanceListProps) {
  const router = useRouter();
  const baseId = useId();
  const params = useSearchParams();
  const [tab, setTab] = useState<'shows' | 'teamFees'>(canAccessTeamFees && params.get('aba') === 'taxas' ? 'teamFees' : 'shows');
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState(() => params.get('status') ?? '');
  const [artistFilter, setArtistFilter] = useState(() => params.get('artista') ?? '');
  const [feeSearch, setFeeSearch] = useState(() => params.get('taxaQ') ?? '');

  useEffect(() => {
    const sp = new URLSearchParams();
    if (tab === 'teamFees') sp.set('aba', 'taxas');
    if (q.trim()) sp.set('q', q.trim());
    if (statusFilter) sp.set('status', statusFilter);
    if (artistFilter) sp.set('artista', artistFilter);
      if (feeSearch.trim()) sp.set('taxaQ', feeSearch.trim());
    const pendParam = params.get('pendPage');
    if (pendParam && Number(pendParam) > 1) sp.set('pendPage', pendParam);
    const nextUrl = sp.toString() ? `${window.location.pathname}?${sp.toString()}` : window.location.pathname;
    if (nextUrl !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [tab, q, statusFilter, artistFilter, feeSearch, params]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const showsTabRef = useRef<HTMLButtonElement>(null);
  const feesTabRef = useRef<HTMLButtonElement>(null);

  const filteredShows = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('pt-BR');
    return items.filter(item => {
      if (statusFilter && item.statusKey !== statusFilter) return false;
      if (artistFilter && item.artistId !== artistFilter) return false;
      if (needle) {
        const hay = [item.title, item.artistName, item.clientName, item.city]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('pt-BR');
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [items, q, statusFilter, artistFilter]);

  const filteredFees = useMemo(() => {
    if (!teamFees) return [];
    const needle = feeSearch.trim().toLocaleLowerCase('pt-BR');
    return teamFees.items.filter(item => {
      if (!needle) return true;
      const hay = [item.title, item.artistName, item.debtorTeamName].join(' ').toLocaleLowerCase('pt-BR');
      return hay.includes(needle);
    });
  }, [teamFees, feeSearch]);

  const pendingTeamFeeCount = useMemo(() => {
    if (!teamFees) return 0;
    return teamFees.items.filter(i => i.applicable && i.status !== 'CONFIRMED' && i.status !== 'EXEMPT').length;
  }, [teamFees]);

  async function reviewTeamFee(showId: string, entryId: string, decision: 'CONFIRMED' | 'NOT_LOCATED') {
    setBusyId(entryId);
    setFeedback(null);
    const res = await sendCommand('finance.teamFee.entry.review', {
      context,
      showId,
      entryId,
      decision,
      holderIsNineOrg: true,
      note: decision === 'CONFIRMED' ? 'Recebimento conferido na aba Taxas de equipes' : 'Pagamento ainda não localizado no extrato Nine',
    });
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.message });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: decision === 'CONFIRMED' ? 'Recebimento da Taxa Nine Shows confirmado.' : 'Lançamento sinalizado como não localizado.',
    });
    router.refresh();
  }

  function onTabKeyDown(e: React.KeyboardEvent) {
    if (!canAccessTeamFees) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = tab === 'shows' ? 'teamFees' : 'shows';
      setTab(next);
      (next === 'shows' ? showsTabRef.current : feesTabRef.current)?.focus();
    }
  }

  return (
    <div className="stack">
      <header className="fin-head">
        <div>
          <p className="eyebrow">Operação financeira</p>
          <h1>Financeiro</h1>
          <p className="muted">Recebimentos, pagamentos e fechamento por Show.</p>
        </div>
      </header>

      <section className="fin-metrics" aria-label="Resumo financeiro do ambiente">
        <div className="fin-metric">
          <small>Valor contratado</small>
          <strong>{formatMoney(metrics.contractedCents)}</strong>
          <span className="fin-metric-sub">
            {metrics.contractedIncomplete ? 'Parcial (há valores a definir)' : 'Shows confirmados no escopo'}
          </span>
        </div>
        <div className="fin-metric">
          <small>
            {(metrics.transfersInCents && metrics.transfersInCents !== '0') || (metrics.transfersOutCents && metrics.transfersOutCents !== '0')
              ? 'Recebido de contratantes'
              : 'Recebido'}
          </small>
          <strong>{formatMoney(metrics.receivedCents)}</strong>
          {(metrics.transfersInCents && metrics.transfersInCents !== '0') || (metrics.transfersOutCents && metrics.transfersOutCents !== '0') ? (
            <span className="fin-metric-sub">
              {metrics.transfersInCents && metrics.transfersInCents !== '0' ? `Repasses recebidos: ${formatMoney(metrics.transfersInCents)} · ` : ''}
              {metrics.transfersOutCents && metrics.transfersOutCents !== '0' ? `Repasses enviados: ${formatMoney(metrics.transfersOutCents)} · ` : ''}
              Custódia líquida: <strong>{formatMoney(metrics.custodyCents ?? metrics.receivedCents)}</strong>
            </span>
          ) : (
            <span className="fin-metric-sub">Depósitos conferidos</span>
          )}
        </div>
        <div className="fin-metric">
          <small>Falta receber</small>
          <strong>{formatMoney(metrics.remainingToReceiveCents)}</strong>
          <span className="fin-metric-sub">Saldo do acordo</span>
        </div>
        <div className="fin-metric fin-metric-accent">
          <small>Falta pagar</small>
          <strong>{formatMoney(metrics.toPayCents)}</strong>
          <span className="fin-metric-sub">Custos, taxas e carreira</span>
        </div>
      </section>

      {(pendingResponsibilityTotal ?? pendingResponsibility.length) > 0 && (
        <section className="panel inset stack" aria-label="Shows confirmados aguardando responsabilidade financeira">
          <div className="section-head">
            <div>
              <h2>Aguardando definição financeira ({pendingResponsibilityTotal ?? pendingResponsibility.length})</h2>
              <p className="muted">
                Estes shows já foram confirmados no Comercial, mas o responsável financeiro está &ldquo;A definir&rdquo;. Defina a equipe responsável para liberar conferência de sinal e fechamento.
              </p>
            </div>
            {pendingResponsibilityPages > 1 && (
              <div className="actions" aria-label="Paginação de shows aguardando definição financeira">
                {pendingResponsibilityPage > 1 && (
                  <Link href={`/financeiro?pendPage=${pendingResponsibilityPage - 1}`} prefetch={false} className="button small quiet">
                    Anterior
                  </Link>
                )}
                <small className="muted">
                  Página {pendingResponsibilityPage} de {pendingResponsibilityPages}
                </small>
                {pendingResponsibilityPage < pendingResponsibilityPages && (
                  <Link href={`/financeiro?pendPage=${pendingResponsibilityPage + 1}`} prefetch={false} className="button small quiet">
                    Próxima
                  </Link>
                )}
              </div>
            )}
          </div>
          <div className="stack">
            {pendingResponsibility.map(row => (
              <div key={row.id} className="sub-card setting-row">
                <div>
                  <strong>{row.artistName} · {row.title}</strong>
                  <small className="muted">
                    {formatDateBr(row.commercialDate)}
                    {row.city ? ` · ${row.city}${row.region ? '/' + row.region : ''}` : ''}
                    {row.productionPending ? ' · Produção e Financeiro a definir' : ' · Financeiro a definir'}
                  </small>
                </div>
                <Link href={`/producao/${row.id}`} prefetch={false} className="button primary small">
                  Definir responsabilidade ›
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {feedback && (
        <p className={`notice ${feedback.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {feedback.text}
        </p>
      )}

      {canAccessTeamFees && teamFees && (
        <div
          className="fin-tablist"
          role="tablist"
          aria-label="Seções do Financeiro"
          onKeyDown={onTabKeyDown}
        >
          <button
            ref={showsTabRef}
            type="button"
            role="tab"
            id={`${baseId}-tab-shows`}
            aria-selected={tab === 'shows'}
            tabIndex={tab === 'shows' ? 0 : -1}
            className="fin-tab"
            onClick={() => setTab('shows')}
          >
            Shows ({items.length})
          </button>
          <button
            ref={feesTabRef}
            type="button"
            role="tab"
            id={`${baseId}-tab-fees`}
            aria-selected={tab === 'teamFees'}
            tabIndex={tab === 'teamFees' ? 0 : -1}
            className="fin-tab"
            onClick={() => setTab('teamFees')}
          >
            Taxas de equipes{pendingTeamFeeCount > 0 ? ` (${pendingTeamFeeCount} ${pendingTeamFeeCount === 1 ? 'pendente' : 'pendentes'})` : ` (${teamFees.items.length})`}
          </button>
        </div>
      )}

      <div
        role="tabpanel"
        aria-labelledby={canAccessTeamFees ? `${baseId}-tab-shows` : undefined}
        hidden={tab !== 'shows'}
      >
        <div className="stack">
          <div className="panel inset fin-filters">
            <label className="fin-filter-grow">
              <span className="sr-only">Buscar Show ou artista</span>
              <input
                type="search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Buscar Show ou artista"
              />
            </label>
            <label>
              <span className="sr-only">Filtrar por situação</span>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">Todas as situações</option>
                <option value="OPEN">Em andamento</option>
                <option value="CLOSED">Fechado</option>
                <option value="REVIEW">Revisão aberta</option>
                <option value="EXTERNAL">Gestão externa</option>
                <option value="CANCELED">Cancelado</option>
              </select>
            </label>
            {artists.length > 1 && (
              <label>
                <span className="sr-only">Filtrar por artista</span>
                <select value={artistFilter} onChange={e => setArtistFilter(e.target.value)}>
                  <option value="">Todos os artistas</option>
                  {artists.map(a => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <section className="panel fin-list" aria-label="Shows no Financeiro">
            {filteredShows.length > 0 ? (
              filteredShows.map(item => (
                <Link
                  key={item.id}
                  href={`/financeiro/${item.id}`}
                  prefetch={false}
                  className="fin-row"
                >
                  <div className="fin-row-main">
                    <div className="fin-row-title-line">
                      <strong>{item.title}</strong>
                      {item.isPackage && <span className="fin-chip">Pacote ({item.packageSize})</span>}
                      {item.pendingSignals > 0 && (
                        <span className="fin-chip fin-chip-warn">
                          {item.pendingSignals} {item.pendingSignals === 1 ? 'sinal a conferir' : 'sinais a conferir'}
                        </span>
                      )}
                    </div>
                    <small className="muted">
                      {item.artistName}
                      {item.city ? ` · ${item.city}${item.region ? '/' + item.region : ''}` : ''}
                      {` · ${item.clientName}`}
                    </small>
                  </div>
                  <div className="fin-row-date">
                    <span>{formatDateBr(item.commercialDate)}</span>
                  </div>
                  <div className="fin-row-due">
                    <small>Falta pagar</small>
                    <strong>{item.toPayCents === null ? 'Não aplicável' : formatMoney(item.toPayCents)}</strong>
                  </div>
                  <div className="fin-row-status">
                    <span className={`pill ${item.statusTone}`}>{item.statusLabel}</span>
                    <span className="fin-row-chevron" aria-hidden="true">›</span>
                  </div>
                </Link>
              ))
            ) : hasEmptyRoleScope ? (
              <div className="empty">
                <p><strong>Nenhum artista vinculado à sua função Financeiro neste ambiente.</strong></p>
                <p className="muted">Sua conta possui o papel Financeiro ativo, mas o acesso operacional depende da vinculação dos artistas correspondentes. Peça ao administrador para configurar os artistas em Pessoas e vínculos.</p>
              </div>
            ) : (
              <p className="empty">Nenhuma apresentação confirmada encontrada para os filtros atuais.</p>
            )}
          </section>
        </div>
      </div>

      {canAccessTeamFees && teamFees && (
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-fees`}
          hidden={tab !== 'teamFees'}
        >
          <div className="stack">
            <section className="fin-metrics" aria-label="Resumo de Taxas de equipes externas">
              <div className="fin-metric">
                <small>Previsto</small>
                <strong>{formatMoney(teamFees.summary.dueCents)}</strong>
                <span className="fin-metric-sub">
                  {teamFees.summary.applicableShows} {teamFees.summary.applicableShows === 1 ? 'Show com taxa' : 'Shows com taxa'}
                </span>
              </div>
              <div className="fin-metric">
                <small>Informado pelas equipes</small>
                <strong>{formatMoney(teamFees.summary.declaredCents)}</strong>
              </div>
              <div className="fin-metric">
                <small>Confirmado pela Nine</small>
                <strong>{formatMoney(teamFees.summary.confirmedCents)}</strong>
              </div>
              <div className="fin-metric fin-metric-accent">
                <small>Pendente de conferência</small>
                <strong>{formatMoney(teamFees.summary.pendingToConfirmCents)}</strong>
              </div>
            </section>

            <div className="panel inset fin-filters">
              <label className="fin-filter-grow">
                <span className="sr-only">Buscar show ou equipe externa</span>
                <input
                  type="search"
                  value={feeSearch}
                  onChange={e => setFeeSearch(e.target.value)}
                  placeholder="Buscar Show, artista ou equipe externa"
                />
              </label>
            </div>

            <div
              className="panel table-wrapper"
              tabIndex={0}
              role="region"
              aria-label="Conferência consolidada de Taxas de equipes"
            >
              {filteredFees.length > 0 ? (
                <table className="fin-table">
                  <thead>
                    <tr>
                      <th scope="col">Show / Artista</th>
                      <th scope="col">Equipe</th>
                      <th scope="col">Regra</th>
                      <th scope="col">Previsto</th>
                      <th scope="col">Informado</th>
                      <th scope="col">Confirmado</th>
                      <th scope="col">Situação</th>
                      <th scope="col">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFees.map(row => {
                      const meta = TEAM_FEE_STATUS_META[row.status] ?? { label: row.status, tone: 'negotiation' as const };
                      const pendingEntries = row.entries.filter(e => e.status === 'DECLARED');
                      return (
                        <tr key={row.showId}>
                          <th scope="row">
                            {row.canOpenBook ? <Link href={`/financeiro/${row.showId}`} prefetch={false} className="link">
                              {row.title}
                            </Link> : row.title}
                            <div className="muted" style={{ fontSize: 12 }}>
                              {row.artistName} · {formatDateBr(row.commercialDate)}
                            </div>
                          </th>
                          <td data-label="Equipe">{row.debtorTeamName}</td>
                          <td data-label="Regra">{row.ruleLabel}</td>
                          <td data-label="Previsto">{row.applicable ? formatMoney(row.dueCents) : 'Isenta'}</td>
                          <td data-label="Informado">{formatMoney(row.declaredPaidCents)}</td>
                          <td data-label="Confirmado">{formatMoney(row.confirmedPaidCents)}</td>
                          <td data-label="Situação">
                            <span className={`pill ${meta.tone}`}>{meta.label}</span>
                          </td>
                          <td data-label="Ações">
                            <div className="row-actions">
                              {pendingEntries.map(pe => (
                                <span key={pe.id} className="row-actions">
                                  <button
                                    type="button"
                                    className="button small"
                                    disabled={busyId === pe.id}
                                    onClick={() => reviewTeamFee(row.showId, pe.id, 'CONFIRMED')}
                                  >
                                    Confirmar {formatMoney(pe.amountCents)}
                                  </button>
                                  {pe.conferenceStatus !== 'NOT_LOCATED' && (
                                    <button
                                      type="button"
                                      className="button quiet small"
                                      disabled={busyId === pe.id}
                                      onClick={() => reviewTeamFee(row.showId, pe.id, 'NOT_LOCATED')}
                                    >
                                      Não localizado
                                    </button>
                                  )}
                                </span>
                              ))}
                              {row.canOpenBook ? <Link href={`/financeiro/${row.showId}`} prefetch={false} className="button quiet small">
                                Abrir Show ›
                              </Link> : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="empty">Nenhuma apresentação de gestão externa encontrada para conferência de taxa.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
