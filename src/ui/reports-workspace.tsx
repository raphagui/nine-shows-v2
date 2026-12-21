'use client';

import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  ReportCompareMode,
  ReportPeriodPreset,
  ReportRankMetric,
  ReportScopeFilter,
  ReportTab,
  ReportViewMode,
} from '@/domain/reports';
import type { SerializedReportPayload } from '@/server/reports';
import { DatePickerInput } from './date-picker';
import { ModalDialog } from './modal-dialog';

type MetricDto = SerializedReportPayload['metrics'][string];
type EntryDto = MetricDto['entries'][number];

const VIEW_LABELS: Record<ReportViewMode, string> = {
  admin: 'Institucional Nine',
  team: 'Equipe / Gestão',
  seller: 'Vendedor',
  artist: 'Artista',
  producer: 'Produção',
};

const TAB_LABELS: Record<ReportTab, string> = {
  overview: 'Visão geral',
  commercial: 'Comercial',
  artists: 'Artistas',
  finance: 'Financeiro',
  costs: 'Custos e distribuição',
  commissions: 'Minhas comissões',
};

const SCOPE_LABELS: Record<ReportScopeFilter, string> = {
  full: 'Artistas full · Nine',
  all: 'Todas as operações',
  external_intermediated: 'Intermediação Nine',
  external_accompanied: 'Acompanhamento externo',
  own: 'Escopo próprio',
};

const PERIOD_LABELS: Record<ReportPeriodPreset, string> = {
  this_month: 'Este mês',
  last_month: 'Mês passado',
  quarter: 'Trimestre',
  year: 'Ano atual',
  all: 'Todo o período',
  custom: 'Personalizado',
};

const GROUP_LABELS: Record<'artist' | 'seller' | 'city' | 'uf' | 'venue' | 'team' | 'beneficiary', string> = {
  artist: 'Artista',
  seller: 'Vendedor',
  city: 'Cidade',
  uf: 'UF',
  venue: 'Local',
  team: 'Equipe',
  beneficiary: 'Beneficiário',
};

const DIST_COLORS = ['#315c40', '#6c9163', '#96b47e', '#b7ca93', '#7f9ba6', '#a89bc1', '#c7a96d', '#c7cfc2'];

function formatDateBr(date: string | null | undefined): string {
  if (!date) return 'Sem data';
  const [y, m, d] = date.split('-');
  if (!y || !m || !d) return date;
  return `${d}/${m}/${y}`;
}

function formatCentsBig(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return 'Sem base';
  try {
    const val = BigInt(raw);
    const neg = val < 0n;
    const abs = neg ? -val : val;
    const reais = abs / 100n;
    const cents = abs % 100n;
    return `${neg ? '-' : ''}R$ ${reais.toLocaleString('pt-BR')},${String(cents).padStart(2, '0')}`;
  } catch {
    return 'Sem base';
  }
}

function toChartHeightRatio(val: string | null, count: number, unit: MetricDto['unit'], maxNum: number): number {
  if (maxNum <= 0) return 0;
  if (unit === 'COUNT') return count / maxNum;
  if (!val) return 0;
  try {
    const v = BigInt(val);
    const abs = v < 0n ? -v : v;
    return Number((abs * 1000n) / BigInt(Math.max(1, Math.round(maxNum)))) / 1000;
  } catch {
    return 0;
  }
}

function maxBigOrCount(values: Array<{ cents: string | null; count: number }>, unit: MetricDto['unit']): number {
  if (unit === 'COUNT') return Math.max(1, ...values.map(v => v.count));
  let max = 1n;
  for (const v of values) {
    if (!v.cents) continue;
    try {
      const b = BigInt(v.cents);
      const abs = b < 0n ? -b : b;
      if (abs > max) max = abs;
    } catch {
      continue;
    }
  }
  return Number(max);
}

function buildQueryString(params: Record<string, string | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') sp.set(k, v);
  }
  return sp.toString();
}

export function ReportsWorkspace({ initialPayload }: { initialPayload: SerializedReportPayload }) {
  const [data, setData] = useState<SerializedReportPayload>(initialPayload);
  const pending = useRef<SerializedReportPayload['filters'] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');
  const [distType, setDistType] = useState<'bar' | 'donut'>('bar');
  const [tip, setTip] = useState<string | null>(null);

  const [tablePage, setTablePage] = useState(1);
  const [tableSearch, setTableSearch] = useState('');
  const [tableSort, setTableSort] = useState<'date_desc' | 'date_asc' | 'value_desc' | 'value_asc' | 'alpha'>('date_desc');

  const [modal, setModal] = useState<{
    open: boolean;
    metricKey: string;
    monthFilter: string | null;
    groupFilter: string | null;
    title: string;
  }>({ open: false, metricKey: initialPayload.activeMetricKey, monthFilter: null, groupFilter: null, title: '' });
  const [modalSearch, setModalSearch] = useState('');
  const [modalSort, setModalSort] = useState<'date_desc' | 'value_desc' | 'alpha'>('date_desc');
  const [modalPage, setModalPage] = useState(1);

  const fetchReports = useCallback(async (next: Partial<SerializedReportPayload['filters']>) => {
    setLoading(true);
    setError(null);
    // Uma segunda escolha rápida deve conservar os filtros ainda em trânsito.
    const merged = { ...(pending.current ?? data.filters), ...next };
    pending.current = merged;
    const qs = buildQueryString({
      view: merged.view,
      scope: merged.scope,
      period: merged.period,
      from: merged.from,
      to: merged.to,
      compare: merged.compare,
      tab: merged.tab,
      metric: merged.metric,
      artistId: merged.artistId,
      sellerId: merged.sellerId,
      teamId: merged.teamId,
      uf: merged.uf,
      city: merged.city,
      venueId: merged.venueId,
      q: merged.q,
      groupBy: merged.groupBy,
      rankMetric: merged.rankMetric,
    });
    try {
      const res = await fetch(`/api/foundation/reports?${qs}`, { cache: 'no-store' });
      const body = await res.json();
      if (pending.current !== merged) return;
      if (!res.ok) {
        setError(body?.message ?? 'Não foi possível carregar os relatórios.');
      } else {
        setData(body);
        setTablePage(1);
        setTip(null);
      }
    } catch {
      if (pending.current === merged) setError('Falha de conexão ao atualizar os relatórios.');
    } finally {
      if (pending.current === merged) {
        pending.current = null;
        setLoading(false);
      }
    }
  }, [data.filters]);

  const activeTab = data.allowedTabs.includes(data.filters.tab) ? data.filters.tab : data.allowedTabs[0];
  const activeMetric = data.metrics[data.activeMetricKey] ?? null;
  const primaryKeys = data.primaryMetricKeys[activeTab] ?? [];
  const allTabKeys = data.tabMetricKeys[activeTab] ?? [];
  const isAdditiveMetric = activeMetric ? (activeMetric.type === 'sum' || activeMetric.type === 'count') : false;
  const effectiveDistType = isAdditiveMetric ? distType : 'bar';

  const currentCsvHref = (drillMetric?: string | null, drillMonth?: string | null, drillGroup?: string | null) => {
    const qs = buildQueryString({
      view: data.filters.view,
      scope: data.filters.scope,
      period: data.filters.period,
      from: data.filters.from,
      to: data.filters.to,
      compare: data.filters.compare,
      tab: activeTab,
      metric: data.activeMetricKey,
      artistId: data.filters.artistId,
      sellerId: data.filters.sellerId,
      teamId: data.filters.teamId,
      uf: data.filters.uf,
      city: data.filters.city,
      venueId: data.filters.venueId,
      q: data.filters.q,
      groupBy: data.filters.groupBy,
      drillMetric: drillMetric ?? data.activeMetricKey,
      drillMonth: drillMonth ?? null,
      drillGroup: drillGroup ?? null,
    });
    return `/api/foundation/reports/export?${qs}`;
  };

  function openDrillModal(metricKey: string, opts?: { month?: string | null; group?: string | null; title?: string }) {
    const spec = data.metrics[metricKey];
    if (!spec || spec.status === 'na') return;
    setModal({
      open: true,
      metricKey,
      monthFilter: opts?.month ?? null,
      groupFilter: opts?.group ?? null,
      title: opts?.title ?? spec.label,
    });
    setModalSearch('');
    setModalSort('date_desc');
    setModalPage(1);
  }

  const filterAndSortEntries = useCallback((entries: EntryDto[], search: string, sort: string): EntryDto[] => {
    const norm = search.trim().toLowerCase();
    const list = norm
      ? entries.filter(e =>
          [e.label, e.sublabel, e.artistName, e.city, e.uf, e.venueName, e.teamName, e.kind]
            .join(' ')
            .toLowerCase()
            .includes(norm),
        )
      : [...entries];
    list.sort((a, b) => {
      if (sort === 'alpha') return a.label.localeCompare(b.label, 'pt-BR');
      if (sort === 'date_asc') return (a.date ?? '').localeCompare(b.date ?? '') || a.id.localeCompare(b.id);
      if (sort === 'value_desc' || sort === 'value_asc') {
        const av = a.amountCents !== null ? BigInt(a.amountCents) : -1n;
        const bv = b.amountCents !== null ? BigInt(b.amountCents) : -1n;
        return sort === 'value_desc'
          ? (bv > av ? 1 : bv < av ? -1 : a.label.localeCompare(b.label, 'pt-BR'))
          : (av > bv ? 1 : av < bv ? -1 : a.label.localeCompare(b.label, 'pt-BR'));
      }
      return (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id);
    });
    return list;
  }, []);

  const tableEntries = useMemo(() => {
    if (!activeMetric) return [];
    return filterAndSortEntries(activeMetric.entries, tableSearch, tableSort);
  }, [activeMetric, filterAndSortEntries, tableSearch, tableSort]);

  const pageSize = 15;
  const totalTablePages = Math.max(1, Math.ceil(tableEntries.length / pageSize));
  const safeTablePage = Math.min(tablePage, totalTablePages);
  const pageRows = tableEntries.slice((safeTablePage - 1) * pageSize, safeTablePage * pageSize);

  const modalSpec = data.metrics[modal.metricKey] ?? null;
  const modalBaseEntries = useMemo(() => {
    if (!modalSpec) return [];
    let list = modalSpec.entries;
    if (modal.monthFilter) list = list.filter(e => e.date?.startsWith(modal.monthFilter!));
    if (modal.groupFilter) {
      list = list.filter(
        e =>
          e.groupKey === modal.groupFilter ||
          e.artistName === modal.groupFilter ||
          e.city === modal.groupFilter ||
          e.uf === modal.groupFilter ||
          e.venueName === modal.groupFilter ||
          e.teamName === modal.groupFilter,
      );
    }
    return list;
  }, [modalSpec, modal.monthFilter, modal.groupFilter]);

  const modalFiltered = useMemo(
    () => filterAndSortEntries(modalBaseEntries, modalSearch, modalSort),
    [modalBaseEntries, filterAndSortEntries, modalSearch, modalSort],
  );
  const modalSubtotalCents = useMemo(() => {
    if (!modalSpec || modalSpec.unit !== 'BRL' || modalSpec.type === 'avg') return null;
    const known = modalFiltered.filter(e => e.amountCents !== null);
    if (!known.length) return null;
    return known.reduce((a, e) => a + BigInt(e.amountCents!), 0n).toString();
  }, [modalFiltered, modalSpec]);
  const modalTotalPages = Math.max(1, Math.ceil(modalFiltered.length / pageSize));
  const safeModalPage = Math.min(modalPage, modalTotalPages);
  const modalPageRows = modalFiltered.slice((safeModalPage - 1) * pageSize, safeModalPage * pageSize);

  // Geometria SVG acessível do gráfico temporal
  const seriesChart = useMemo(() => {
    const pts = data.series;
    if (!pts.length || !activeMetric) return null;
    const w = 640;
    const h = 210;
    const padL = 18;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxVal = maxBigOrCount(
      pts.flatMap(p => [
        { cents: p.valueCents, count: p.valueCount },
        ...(p.prevValueCents !== null || p.prevValueCount !== null
          ? [{ cents: p.prevValueCents, count: p.prevValueCount ?? 0 }]
          : []),
      ]),
      activeMetric.unit,
    );
    const coords = pts.map((p, i) => {
      const x = pts.length === 1 ? padL + plotW / 2 : padL + (i / (pts.length - 1)) * plotW;
      const ratio = toChartHeightRatio(p.valueCents, p.valueCount, activeMetric.unit, maxVal);
      const y = padT + plotH * (1 - ratio);
      const prevRatio =
        p.prevValueCents !== null || p.prevValueCount !== null
          ? toChartHeightRatio(p.prevValueCents, p.prevValueCount ?? 0, activeMetric.unit, maxVal)
          : null;
      const prevY = prevRatio !== null ? padT + plotH * (1 - prevRatio) : null;
      const valText = activeMetric.unit === 'COUNT' ? String(p.valueCount) : formatCentsBig(p.valueCents);
      return { p, x, y, prevY, ratio, valText };
    });
    const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaD = `${pathD} L${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
    const prevCoords = coords.filter(c => c.prevY !== null);
    const prevPathD = prevCoords.length > 1
      ? prevCoords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.prevY!.toFixed(1)}`).join(' ')
      : '';
    return { w, h, padT, plotH, plotW, padL, coords, pathD, areaD, prevPathD };
  }, [data.series, activeMetric]);

  const donutGradient = useMemo(() => {
    if (effectiveDistType !== 'donut' || !data.distribution.length || !activeMetric) return null;
    let total = 0;
    const parts = data.distribution.map((d, i) => {
      const n = activeMetric.unit === 'COUNT' ? d.valueCount : Number(BigInt(d.valueCents ?? '0'));
      total += Math.max(0, n);
      return { n: Math.max(0, n), color: DIST_COLORS[i % DIST_COLORS.length] };
    });
    if (total <= 0) return null;
    let acc = 0;
    const stops = parts.map(p => {
      const start = (acc / total) * 100;
      acc += p.n;
      const end = (acc / total) * 100;
      return `${p.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  }, [data.distribution, effectiveDistType, activeMetric]);

  const canChooseGroupSeller = data.filters.view === 'admin' || data.filters.view === 'team';
  const availableGroups: Array<'artist' | 'seller' | 'city' | 'uf' | 'venue' | 'team' | 'beneficiary'> =
    data.filters.view === 'artist'
      ? ['artist', 'city', 'uf', 'venue']
      : data.filters.view === 'producer'
        ? ['artist', 'city', 'uf', 'venue', 'beneficiary']
        : data.filters.view === 'seller'
          ? ['artist', 'city', 'uf', 'venue']
          : ['artist', ...(canChooseGroupSeller ? (['seller'] as const) : []), 'city', 'uf', 'venue', 'team', 'beneficiary'];

  return (
    <div className="rep-root">
      <div className="rep-head">
        <div>
          <p className="eyebrow">ANÁLISE E ACOMPANHAMENTO</p>
          <h1>Relatórios</h1>
          <p className="muted">
            Período: {data.range.label}
            {data.compareRange?.from && data.compareRange?.to ? ` (comparado a ${formatDateBr(data.compareRange.from)}–${formatDateBr(data.compareRange.to)})` : ''}
          </p>
        </div>
        <div className="rep-head-actions">
          {data.allowedViews.length > 1 && (
            <label className="rep-inline-field">
              <span className="sr-only">Visão</span>
              <select
                aria-label="Visão dos relatórios"
                value={data.filters.view}
                onChange={e => fetchReports({ view: e.target.value as ReportViewMode, tab: 'overview', metric: null })}
              >
                {data.allowedViews.map(v => (
                  <option key={v} value={v}>{VIEW_LABELS[v]}</option>
                ))}
              </select>
            </label>
          )}
          <a
            className="rep-btn"
            href={currentCsvHref()}
            download
          >
            Exportar CSV
          </a>
        </div>
      </div>

      {error && <p className="notice bad" role="alert">{error}</p>}

      {data.pendingUnattributed.hasAny && (data.filters.view === 'admin' || data.filters.view === 'team') && (
        <p className="notice warn" role="status">
          Há movimentos de pacote com atribuição pendente entre apresentações neste período:
          {BigInt(data.pendingUnattributed.receiptsCents) > 0n ? ` recebimentos ${formatCentsBig(data.pendingUnattributed.receiptsCents)}` : ''}
          {BigInt(data.pendingUnattributed.refundsCents) > 0n ? ` · devoluções ${formatCentsBig(data.pendingUnattributed.refundsCents)}` : ''}
          {BigInt(data.pendingUnattributed.finesReceivedCents) > 0n ? ` · multas recebidas ${formatCentsBig(data.pendingUnattributed.finesReceivedCents)}` : ''}
          {BigInt(data.pendingUnattributed.finesPaidCents) > 0n ? ` · multas pagas ${formatCentsBig(data.pendingUnattributed.finesPaidCents)}` : ''}.
          Eles são contados uma única vez no acordo, sem duplicar entre irmãos.
        </p>
      )}

      {/* Abas UX-04 R3 + Minhas comissões */}
      <div className="rep-tabs" role="tablist" aria-label="Famílias de relatórios">
        {data.allowedTabs.map(t => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={activeTab === t}
            className={activeTab === t ? 'active' : undefined}
            onClick={() => fetchReports({ tab: t, metric: null })}
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </div>

      {/* Barra de filtros UX-04 R3 */}
      <section className="rep-filters" aria-label="Filtros dos relatórios">
        <div className="rep-filtergrid">
          <label>
            Período
            <select
              value={data.filters.period}
              onChange={e => fetchReports({ period: e.target.value as ReportPeriodPreset })}
            >
              {Object.entries(PERIOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          {data.filters.view === 'admin' && (
            <label>
              Escopo
              <select
                value={data.filters.scope}
                onChange={e => fetchReports({ scope: e.target.value as ReportScopeFilter })}
              >
                {(['full', 'all', 'external_intermediated', 'external_accompanied'] as const).map(s => (
                  <option key={s} value={s}>{SCOPE_LABELS[s]}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Comparação
            <select
              value={data.filters.compare}
              onChange={e => fetchReports({ compare: e.target.value as ReportCompareMode })}
            >
              <option value="none">Sem comparação</option>
              <option value="prev">Período anterior equivalente</option>
              <option value="yoy">Mesmo período ano anterior</option>
            </select>
          </label>
          <label>
            Busca
            <input
              type="search"
              placeholder="Show, artista, cidade ou local"
              defaultValue={data.filters.q}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  fetchReports({ q: (e.currentTarget as HTMLInputElement).value });
                }
              }}
              onBlur={e => {
                if (e.target.value !== data.filters.q) fetchReports({ q: e.target.value });
              }}
            />
          </label>
        </div>

        {data.filters.period === 'custom' && (
          <div className="rep-filtergrid rep-extragrid">
            <DatePickerInput
              label="De"
              value={data.filters.from ?? ''}
              onChange={nextIso => fetchReports({ period: 'custom', from: nextIso || null })}
            />
            <DatePickerInput
              label="Até"
              value={data.filters.to ?? ''}
              onChange={nextIso => fetchReports({ period: 'custom', to: nextIso || null })}
            />
          </div>
        )}

        {showMoreFilters && (
          <div className="rep-filtergrid rep-extragrid">
            <label>
              Artista
              <select
                value={data.filters.artistId ?? ''}
                onChange={e => fetchReports({ artistId: e.target.value || null })}
              >
                <option value="">Todos os artistas</option>
                {data.filterOptions.artists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            {canChooseGroupSeller && (
              <label>
                Vendedor
                <select
                  value={data.filters.sellerId ?? ''}
                  onChange={e => fetchReports({ sellerId: e.target.value || null })}
                >
                  <option value="">Todos os vendedores</option>
                  {data.filterOptions.sellers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label>
              UF
              <select
                value={data.filters.uf ?? ''}
                onChange={e => fetchReports({ uf: e.target.value || null })}
              >
                <option value="">Todas as UFs</option>
                {data.filterOptions.ufs.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label>
              Cidade
              <select
                value={data.filters.city ?? ''}
                onChange={e => fetchReports({ city: e.target.value || null })}
              >
                <option value="">Todas as cidades</option>
                {data.filterOptions.cities.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label>
              Local
              <select
                value={data.filters.venueId ?? ''}
                onChange={e => fetchReports({ venueId: e.target.value || null })}
              >
                <option value="">Todos os locais</option>
                {data.filterOptions.venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            {data.filterOptions.teams.length > 1 && (
              <label>
                Equipe
                <select
                  value={data.filters.teamId ?? ''}
                  onChange={e => fetchReports({ teamId: e.target.value || null })}
                >
                  <option value="">Todas as equipes</option>
                  {data.filterOptions.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        <div className="rep-filterfoot">
          <button
            type="button"
            className="rep-link"
            onClick={() => setShowMoreFilters(prev => !prev)}
          >
            {showMoreFilters ? 'Ocultar filtros avançados' : 'Mais filtros'}
          </button>
          <div className="rep-filterstatus">
            {loading && <small className="muted">Atualizando…</small>}
            {(data.filters.artistId || data.filters.sellerId || data.filters.teamId || data.filters.uf || data.filters.city || data.filters.venueId || data.filters.q) && (
              <button
                type="button"
                className="rep-link"
                onClick={() => fetchReports({ artistId: null, sellerId: null, teamId: null, uf: null, city: null, venueId: null, q: '' })}
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Aba Minhas Comissões (UX4-COM-01 + G08) */}
      {activeTab === 'commissions' ? (
        <section className="rep-stack" aria-label="Minhas comissões">
          <div className="rep-kpis">
            <div className="rep-kpi">
              <div className="rep-kpi-body">
                <small>Previstas</small>
                <strong>{data.ownCommissions.displayEstimated}</strong>
                <small className="muted">Shows no período · não somar com pagas</small>
              </div>
            </div>
            <div className="rep-kpi">
              <div className="rep-kpi-body">
                <small>Devidas</small>
                <strong>{data.ownCommissions.displayDue}</strong>
                <small className="muted">Obrigação calculada</small>
              </div>
            </div>
            <div className="rep-kpi">
              <div className="rep-kpi-body">
                <small>Pagas</small>
                <strong>{data.ownCommissions.displayPaid}</strong>
                <small className="muted">Data efetiva do pagamento</small>
              </div>
            </div>
            <div className="rep-kpi">
              <div className="rep-kpi-body">
                <small>Saldo em aberto</small>
                <strong>{data.ownCommissions.displayOpen}</strong>
                <small className="muted">Posição vigente</small>
              </div>
            </div>
          </div>

          <section className="panel">
            <div className="rep-sectionhead">
              <div>
                <h2>Extrato pessoal de comissões</h2>
                <p className="muted">Previstas, devidas, pagas e saldo em aberto separados (G08 preservado mesmo após troca ou revogação de equipe).</p>
              </div>
              <a className="rep-btn small" href={currentCsvHref('commPaid')} download>Exportar pagas (CSV)</a>
            </div>
            {data.ownCommissions.rows.length === 0 ? (
              <p className="empty">Nenhuma comissão própria neste recorte.</p>
            ) : (
              <div className="rep-table-wrap">
                <table className="rep-table">
                  <thead>
                    <tr>
                      <th>Apresentação</th>
                      <th>Equipe responsável</th>
                      <th>Venda</th>
                      <th className="num">Prevista</th>
                      <th className="num">Devida</th>
                      <th className="num">Paga</th>
                      <th className="num">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ownCommissions.rows.map(row => (
                      <tr key={`${row.showId}:${row.teamId}`}>
                        <td>
                          <strong>{row.artistName} · {row.showTitle}</strong>
                          <small className="muted block">{row.roleKind === 'PAYEE' ? 'Destinatário efetivo' : 'Credor'}{row.revokedTeam ? ' · vínculo histórico' : ''}</small>
                        </td>
                        <td>{row.teamName}</td>
                        <td>{formatDateBr(row.saleDate)}</td>
                        <td className="num">{row.displayEstimated}</td>
                        <td className="num">{row.displayDue}</td>
                        <td className="num">{row.displayPaid}</td>
                        <td className="num">
                          {row.displayOpen}
                          {row.canOpenFinance && (
                            <small className="block"><Link href={`/financeiro/${row.showId}`} prefetch={false}>Abrir ›</Link></small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </section>
      ) : (
        <div className="rep-stack">
          {/* Cartões selecionáveis UX-04 R3 (clique seleciona gráfico, botão independente abre modal!) */}
          <section className="rep-kpis" aria-label="Indicadores principais">
            {primaryKeys.map(key => {
              const m = data.metrics[key];
              if (!m) return null;
              const isSelected = data.activeMetricKey === key;
              const isNa = m.status === 'na';
              return (
                <div className={`rep-kpi${isSelected ? ' selected' : ''}${isNa ? ' is-na' : ''}`} key={key}>
                  <button
                    type="button"
                    className="rep-kpi-btn"
                    aria-pressed={isSelected}
                    disabled={isNa}
                    onClick={() => fetchReports({ metric: key })}
                  >
                    <small>{m.shortLabel}</small>
                    <strong>{m.displayValue}</strong>
                    <small className="muted">{m.coverageLabel}</small>
                    {m.delta && (
                      <span className={`rep-delta ${m.delta.tone}`}>
                        {m.delta.diffDisplay}{m.delta.percentDisplay ? ` (${m.delta.percentDisplay})` : ''}
                      </span>
                    )}
                    <span className="rep-hint">
                      {isNa ? 'Fora do escopo' : isSelected ? 'Exibindo nos gráficos' : 'Selecionar no gráfico'}
                    </span>
                  </button>
                  {!isNa && (
                    <button
                      type="button"
                      className="rep-kpi-detail"
                      onClick={() => openDrillModal(key)}
                    >
                      Ver registros ({m.entries.length}) <span>›</span>
                    </button>
                  )}
                </div>
              );
            })}
          </section>

          {/* Síntese própria Nine (M32): Fee Full + Taxas externas lado a lado */}
          {data.nineOwnSummary.status === 'ok' && activeTab === 'overview' && (
            <section className="rep-own-strip" aria-label="Síntese de remuneração própria Nine">
              <div>
                <small>Fee Nine (Full) acertado</small>
                <strong>{data.nineOwnSummary.displayFeeFullPaid}</strong>
              </div>
              <div>
                <small>Taxas externas confirmadas</small>
                <strong>{data.nineOwnSummary.displayTaxExternalConfirmed}</strong>
              </div>
              <small className="muted">Separadas do caixa de contratantes e repasses de terceiros. Não representa lucro empresarial.</small>
            </section>
          )}

          {/* Seletor de métrica extra + Gráfico Temporal + Distribuição sincronizados */}
          {activeMetric && (
            <div className="rep-grid">
              <section className="panel rep-chart-card">
                <div className="rep-sectionhead">
                  <div className="rep-insight">
                    <small className="muted">{activeMetric.dateBasis === 'cohort_position' ? 'Posição atual dos shows do período' : 'Fluxo pela data do movimento'}</small>
                    <h2>{activeMetric.label}</h2>
                    <p className="rep-big">{activeMetric.displayValue}</p>
                    <p className="muted">{activeMetric.description}</p>
                  </div>
                  <div className="rep-chart-controls">
                    <label className="rep-control">
                      Indicador
                      <select
                        value={data.activeMetricKey}
                        onChange={e => fetchReports({ metric: e.target.value })}
                      >
                        {allTabKeys.map(k => {
                          const spec = data.metrics[k];
                          if (!spec || spec.status === 'na') return null;
                          return <option key={k} value={k}>{spec.shortLabel}</option>;
                        })}
                      </select>
                    </label>
                    {seriesChart && (
                      <div className="rep-switch" role="group" aria-label="Formato do gráfico temporal">
                        <button type="button" className={chartType === 'line' ? 'active' : undefined} onClick={() => setChartType('line')}>Linha</button>
                        <button type="button" className={chartType === 'bar' ? 'active' : undefined} onClick={() => setChartType('bar')}>Barras</button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rep-chart-body">
                  {activeMetric.type === 'rate' ? (
                    <div className="rep-rate-box">
                      <strong>{activeMetric.displayValue}</strong>
                      <p className="muted">
                        Numerador: {activeMetric.numerator ?? 0} · Denominador: {activeMetric.denominator ?? 0}
                      </p>
                      <p className="muted">{activeMetric.coverageLabel}</p>
                    </div>
                  ) : !seriesChart ? (
                    <p className="empty">
                      {activeMetric.dateBasis === 'cohort_position'
                        ? 'Este indicador mostra a posição atual dos shows do período selecionado.'
                        : 'Sem pontos temporais para este recorte.'}
                    </p>
                  ) : (
                    <>
                      <div className="rep-legend">
                        <span><i style={{ background: '#315c40' }} /> Período atual</span>
                        {seriesChart.prevPathD && <span><i style={{ background: '#9ba992' }} /> Comparação</span>}
                        <span className="rep-tip" role="status">{tip ?? 'Clique em um mês para ver os registros.'}</span>
                      </div>
                      <div className="rep-svg-scroll">
                        <svg
                          viewBox={`0 0 ${seriesChart.w} ${seriesChart.h}`}
                          role="group"
                          aria-label={`Evolução mensal de ${activeMetric.label}`}
                        >
                          {[0, 0.5, 1].map(f => {
                            const y = seriesChart.padT + seriesChart.plotH * (1 - f);
                            return <line key={f} x1={seriesChart.padL} x2={seriesChart.w - 18} y1={y} y2={y} stroke="#e6ebe1" strokeWidth="1" />;
                          })}
                          {chartType === 'line' ? (
                            <>
                              <path d={seriesChart.areaD} fill="#dcead3" opacity="0.55" />
                              {seriesChart.prevPathD && (
                                <path d={seriesChart.prevPathD} fill="none" stroke="#9ba992" strokeWidth="2" strokeDasharray="4 4" />
                              )}
                              <path d={seriesChart.pathD} fill="none" stroke="#315c40" strokeWidth="2.5" strokeLinejoin="round" />
                              {seriesChart.coords.map(({ p, x, y, valText }) => (
                                <g key={p.month}>
                                  <circle
                                    cx={x}
                                    cy={y}
                                    r="6"
                                    fill={p.status === 'unknown' ? '#a0793c' : '#315c40'}
                                    stroke="#fff"
                                    strokeWidth="2"
                                    className="rep-point"
                                    tabIndex={0}
                                    role="button"
                                    aria-label={`${p.label}: ${valText}`}
                                    onMouseEnter={() => setTip(`${p.label}: ${valText}`)}
                                    onFocus={() => setTip(`${p.label}: ${valText}`)}
                                    onClick={() => openDrillModal(activeMetric.id, { month: p.month, title: `${activeMetric.label} · ${p.label}` })}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        openDrillModal(activeMetric.id, { month: p.month, title: `${activeMetric.label} · ${p.label}` });
                                      }
                                    }}
                                  />
                                  <text x={x} y={seriesChart.h - 10} textAnchor="middle" fontSize="11" fill="#536052">{p.label}</text>
                                </g>
                              ))}
                            </>
                          ) : (
                            seriesChart.coords.map(({ p, x, y, valText }) => {
                              const barW = Math.max(10, Math.min(44, seriesChart.plotW / Math.max(1, seriesChart.coords.length) * 0.55));
                              const barH = Math.max(2, seriesChart.padT + seriesChart.plotH - y);
                              return (
                                <g key={p.month}>
                                  <rect
                                    x={x - barW / 2}
                                    y={y}
                                    width={barW}
                                    height={barH}
                                    rx="4"
                                    fill="#315c40"
                                    className="rep-point"
                                    tabIndex={0}
                                    role="button"
                                    aria-label={`${p.label}: ${valText}`}
                                    onMouseEnter={() => setTip(`${p.label}: ${valText}`)}
                                    onFocus={() => setTip(`${p.label}: ${valText}`)}
                                    onClick={() => openDrillModal(activeMetric.id, { month: p.month, title: `${activeMetric.label} · ${p.label}` })}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        openDrillModal(activeMetric.id, { month: p.month, title: `${activeMetric.label} · ${p.label}` });
                                      }
                                    }}
                                  />
                                  <text x={x} y={seriesChart.h - 10} textAnchor="middle" fontSize="11" fill="#536052">{p.label}</text>
                                </g>
                              );
                            })
                          )}
                        </svg>
                      </div>
                    </>
                  )}
                  <div className="rep-chart-actions">
                    <button type="button" className="rep-btn small" onClick={() => openDrillModal(activeMetric.id)}>
                      Ver registros ({activeMetric.entries.length})
                    </button>
                    <a className="rep-btn small" href={currentCsvHref(activeMetric.id)} download>
                      CSV do indicador
                    </a>
                  </div>
                </div>
              </section>

              <section className="panel rep-chart-card">
                <div className="rep-sectionhead">
                  <div>
                    <h2>Distribuição</h2>
                    <p className="muted">Agrupado por {GROUP_LABELS[data.filters.groupBy].toLowerCase()}</p>
                  </div>
                  <div className="rep-dist-controls">
                    <select
                      aria-label="Agrupar distribuição por"
                      value={data.filters.groupBy}
                      onChange={e => fetchReports({ groupBy: e.target.value as SerializedReportPayload['filters']['groupBy'] })}
                    >
                      {availableGroups.map(g => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
                    </select>
                    <div className="rep-switch" role="group" aria-label="Formato da distribuição">
                      <button type="button" className={effectiveDistType === 'bar' ? 'active' : undefined} onClick={() => setDistType('bar')}>Barras</button>
                      <button
                        type="button"
                        className={effectiveDistType === 'donut' ? 'active' : undefined}
                        disabled={!isAdditiveMetric}
                        title={isAdditiveMetric ? 'Exibir rosca' : 'Rosca disponível apenas para indicadores aditivos'}
                        onClick={() => setDistType('donut')}
                      >
                        Rosca
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rep-chart-body">
                  {data.distribution.length === 0 ? (
                    <p className="empty">Sem grupos disponíveis para este indicador.</p>
                  ) : (
                    <div className={effectiveDistType === 'donut' && donutGradient ? 'rep-dist-donut-grid' : ''}>
                      {effectiveDistType === 'donut' && donutGradient && (
                        <div className="rep-donut" style={{ background: donutGradient }} aria-hidden="true">
                          <div>
                            <b>{activeMetric.displayValue}</b>
                          </div>
                        </div>
                      )}
                      <div>
                        {data.distribution.map((item, idx) => {
                          const disp = activeMetric.unit === 'COUNT' ? String(item.valueCount) : formatCentsBig(item.valueCents);
                          const barPct =
                            item.shareDisplay
                              ? parseFloat(item.shareDisplay.replace(',', '.'))
                              : idx === 0 ? 100 : 40;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              className="rep-dist-row"
                              onClick={() => openDrillModal(activeMetric.id, { group: item.key === '__other__' ? null : item.label, title: `${activeMetric.label} · ${item.label}` })}
                            >
                              <span className="rep-dist-label">
                                <i style={{ background: DIST_COLORS[idx % DIST_COLORS.length] }} />
                                {item.label}
                              </span>
                              <b>{disp}</b>
                              <small className="muted">{item.shareDisplay ?? (item.status === 'partial' ? `${item.knownCount}/${item.totalCount}` : '')}</small>
                              <span className="rep-track">
                                <i style={{ width: `${Math.max(2, Math.min(100, Number.isFinite(barPct) ? barPct : 2))}%`, background: DIST_COLORS[idx % DIST_COLORS.length] }} />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* V55 Ranking comercial & Ranking de artistas */}
          {(activeTab === 'commercial' || activeTab === 'artists') && (data.rankingSellers.length > 0 || data.rankingArtists.length > 0) && (
            <div className="rep-grid">
              {activeTab === 'commercial' && data.rankingSellers.length > 0 && (
                <section className="panel">
                  <div className="rep-sectionhead">
                    <div>
                      <h2>Ranking comercial</h2>
                      <p className="muted">
                        V55: ordenado por {data.filters.rankMetric === 'count' ? 'quantidade confirmada' : data.filters.rankMetric === 'gross' ? 'bruto atribuído' : 'cachê atribuído'} (sem expor clientes ou comissões).
                      </p>
                    </div>
                    <select
                      aria-label="Critério do ranking comercial"
                      value={data.filters.rankMetric}
                      onChange={e => fetchReports({ rankMetric: e.target.value as ReportRankMetric })}
                    >
                      <option value="cache">Cachê (padrão V55)</option>
                      <option value="count">Quantidade</option>
                      <option value="gross">Bruto</option>
                    </select>
                  </div>
                  <div className="rep-rank-list">
                    {data.rankingSellers.map((row, idx) => (
                      <div className="rep-rank-row" key={`${row.sellerName}-${idx}`}>
                        <b>{String(idx + 1).padStart(2, '0')}</b>
                        <div>
                          <strong>{row.sellerName}</strong>
                          <small className="muted block">
                            {row.count} {row.count === 1 ? 'apresentação confirmada vigente' : 'apresentações confirmadas vigentes'}
                          </small>
                        </div>
                        <div className="num">
                          <strong>{data.filters.rankMetric === 'gross' ? row.displayGross : row.displayCache}</strong>
                          <small className="muted block">
                            {data.filters.rankMetric === 'gross' ? `Cachê: ${row.displayCache}` : `Bruto: ${row.displayGross}`}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {data.rankingArtists.length > 0 && (
                <section className="panel">
                  <div className="rep-sectionhead">
                    <div>
                      <h2>Ranking de artistas</h2>
                      <p className="muted">Quantidade confirmada vigente com ticket médio contextual (sem rateio de pacote global).</p>
                    </div>
                  </div>
                  <div className="rep-rank-list">
                    {data.rankingArtists.map((row, idx) => (
                      <div className="rep-rank-row" key={`${row.artistName}-${idx}`}>
                        <b>{String(idx + 1).padStart(2, '0')}</b>
                        <div>
                          <strong>{row.artistName}</strong>
                          <small className="muted block">Ticket cachê: {row.displayAvgCache} ({row.cacheKnownCount}/{row.count})</small>
                        </div>
                        <div className="num">
                          <strong>{row.count} {row.count === 1 ? 'show' : 'shows'}</strong>
                          <small className="muted block">Ticket bruto: {row.displayAvgGross}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* M30 Recorrência e concentração */}
          {activeTab === 'commercial' && (data.filters.view === 'admin' || data.filters.view === 'seller' || data.filters.view === 'team') && (
            <section className="rep-own-strip" aria-label="Recorrência e concentração">
              <div>
                <small>Clientes recorrentes (≥ 2 shows)</small>
                <strong>{data.recurrence.clientsWithRepeat} / {data.recurrence.clientsTotal}</strong>
              </div>
              <div>
                <small>Locais recorrentes (≥ 2 shows)</small>
                <strong>{data.recurrence.venuesWithRepeat} / {data.recurrence.venuesTotal}</strong>
              </div>
              <div>
                <small>Concentração Top 3 clientes</small>
                <strong>{data.recurrence.top3ShareDisplay}</strong>
              </div>
              <small className="muted">Indicadores restritos à sua carteira autorizada.</small>
            </section>
          )}

          {/* M29 Beneficiários (Pago vs A pagar separados!) */}
          {activeTab === 'costs' && data.beneficiaries.length > 0 && (
            <section className="panel">
              <div className="rep-sectionhead">
                <div>
                  <h2>Pagamentos e saldos por beneficiário</h2>
                  <p className="muted">Cada pessoa é mantida separadamente, mesmo com nomes iguais. Pago e em aberto ficam sempre separados.</p>
                </div>
              </div>
              <div className="rep-table-wrap">
                <table className="rep-table">
                  <thead>
                    <tr>
                      <th>Beneficiário</th>
                      <th>Naturezas</th>
                      <th className="num">Pago no período</th>
                      <th className="num">Em aberto hoje</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.beneficiaries.map(b => (
                      <tr key={b.payeeKey}>
                        <td>
                          <strong>{b.payeeName}</strong>
                          {b.divergentCount > 0 && (
                            <small className="muted block">
                              {b.divergentCount} {b.divergentCount === 1 ? 'pagamento divergente' : 'pagamentos divergentes'}
                            </small>
                          )}
                        </td>
                        <td>{b.natures.join(' · ')}</td>
                        <td className="num">{b.displayPaid} <small className="muted">({b.paidCount})</small></td>
                        <td className="num">{b.displayDueOpen} <small className="muted">({b.dueCount})</small></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Tabela sincronizada com o indicador selecionado */}
          {activeMetric && (
            <section className="panel">
              <div className="rep-sectionhead">
                <div>
                  <h2>Registros · {activeMetric.shortLabel}</h2>
                  <p className="muted">
                    {tableEntries.length} {tableEntries.length === 1 ? 'linha sincronizada' : 'linhas sincronizadas'} com o indicador selecionado.
                  </p>
                </div>
                <div className="rep-table-tools">
                  <input
                    type="search"
                    placeholder="Filtrar tabela…"
                    value={tableSearch}
                    onChange={e => { setTableSearch(e.target.value); setTablePage(1); }}
                    aria-label="Filtrar tabela de registros"
                  />
                  <select
                    aria-label="Ordenar registros"
                    value={tableSort}
                    onChange={e => setTableSort(e.target.value as typeof tableSort)}
                  >
                    <option value="date_desc">Data (recente)</option>
                    <option value="date_asc">Data (antiga)</option>
                    <option value="value_desc">Valor (maior)</option>
                    <option value="value_asc">Valor (menor)</option>
                    <option value="alpha">Alfabética</option>
                  </select>
                </div>
              </div>
              {pageRows.length === 0 ? (
                <p className="empty">Nenhum registro neste recorte.</p>
              ) : (
                <div className="rep-table-wrap">
                  <table className="rep-table">
                    <thead>
                      <tr>
                        <th>Registro</th>
                        <th>Data</th>
                        <th>Natureza</th>
                        <th>Local</th>
                        <th className="num">Valor / Qtde</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map(row => (
                        <tr key={row.id}>
                          <td>
                            {row.href ? (
                              <Link href={row.href} prefetch={false} className="rep-row-link">
                                <strong>{row.label}</strong>
                              </Link>
                            ) : (
                              <strong>{row.label}</strong>
                            )}
                            <small className="muted block">{row.sublabel}</small>
                          </td>
                          <td>{formatDateBr(row.date)}</td>
                          <td>{row.kind}</td>
                          <td>{row.city && row.uf ? `${row.city}/${row.uf}` : row.venueName || '—'}</td>
                          <td className="num"><strong>{row.displayAmount}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {totalTablePages > 1 && (
                <div className="rep-pages">
                  <small className="muted">Página {safeTablePage} de {totalTablePages}</small>
                  <div className="rep-page-btns">
                    <button type="button" className="rep-btn small" disabled={safeTablePage <= 1} onClick={() => setTablePage(p => Math.max(1, p - 1))}>Anterior</button>
                    <button type="button" className="rep-btn small" disabled={safeTablePage >= totalTablePages} onClick={() => setTablePage(p => Math.min(totalTablePages, p + 1))}>Próxima</button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Modal contextual de composição UX-04 R1/R2/R3 */}
      <ModalDialog
        open={modal.open}
        onClose={() => setModal(m => ({ ...m, open: false }))}
        title={modal.title || modalSpec?.label || 'Composição'}
        subtitle={modalSpec ? modalSpec.description : undefined}
        wide
        footer={
          <>
            <a className="rep-btn" href={currentCsvHref(modal.metricKey, modal.monthFilter, modal.groupFilter)} download>
              Exportar este recorte (CSV)
            </a>
            <button type="button" className="rep-btn" onClick={() => setModal(m => ({ ...m, open: false }))}>
              Voltar aos filtros
            </button>
          </>
        }
      >
        {modalSpec && (
          <div className="stack">
            <div className="rep-modal-total">
              <div>
                <small className="muted">{modal.monthFilter ? `Mês ${modal.monthFilter}` : data.range.label}{modal.groupFilter ? ` · ${modal.groupFilter}` : ''}</small>
                <strong>{modalSpec.unit === 'BRL' && modalSpec.type !== 'avg' && modalSubtotalCents !== null ? formatCentsBig(modalSubtotalCents) : modalSpec.displayValue}</strong>
                <small className="muted">
                  {modalFiltered.length} de {modalSpec.entries.length} {modalSpec.entries.length === 1 ? 'registro exibido' : 'registros exibidos'} · {modalSpec.coverageLabel}
                </small>
              </div>
              {modalSpec.type === 'avg' && (
                <div className="num">
                  <small className="muted">Numerador / Denominador</small>
                  <strong>{formatCentsBig(modalSpec.numerator)} / {modalSpec.denominator}</strong>
                </div>
              )}
            </div>

            <div className="rep-modal-tools">
              <input
                type="search"
                placeholder="Buscar nesta composição…"
                value={modalSearch}
                onChange={e => { setModalSearch(e.target.value); setModalPage(1); }}
              />
              <select
                aria-label="Ordenar composição"
                value={modalSort}
                onChange={e => setModalSort(e.target.value as typeof modalSort)}
              >
                <option value="date_desc">Data</option>
                <option value="value_desc">Maior valor</option>
                <option value="alpha">Alfabética</option>
              </select>
            </div>

            {modalPageRows.length === 0 ? (
              <p className="empty">Nenhum registro encontrado nesta composição.</p>
            ) : (
              <div className="rep-modal-rows">
                {modalPageRows.map(row => (
                  <div className="rep-modal-row" key={row.id}>
                    <div>
                      {row.href ? (
                        <Link href={row.href} prefetch={false} className="rep-row-link">
                          <strong>{row.label}</strong>
                        </Link>
                      ) : (
                        <strong>{row.label}</strong>
                      )}
                      <small className="muted block">{row.kind} · {formatDateBr(row.date)} · {row.sublabel}</small>
                    </div>
                    <strong className="num">{row.displayAmount}</strong>
                  </div>
                ))}
              </div>
            )}

            {modalTotalPages > 1 && (
              <div className="rep-pages">
                <small className="muted">Página {safeModalPage} de {modalTotalPages}</small>
                <div className="rep-page-btns">
                  <button type="button" className="rep-btn small" disabled={safeModalPage <= 1} onClick={() => setModalPage(p => Math.max(1, p - 1))}>Anterior</button>
                  <button type="button" className="rep-btn small" disabled={safeModalPage >= modalTotalPages} onClick={() => setModalPage(p => Math.min(modalTotalPages, p + 1))}>Próxima</button>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
