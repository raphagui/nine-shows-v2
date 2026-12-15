import { formatDate } from './domain.mjs';
import {
  SCOPE_OPTIONS_ADMIN,
  VIEW_MODE_LABELS,
  allowedTabsForViewMode,
  buildCsvContent,
  buildFilterOptions,
  buildMetricCompositionCsv,
  buildReportProjection,
  buildShortInsight,
  buildTimeSeries,
  canAccessReports,
  computeComparisonDelta,
  evaluateReportModel,
  formatMetricValue,
  formatMoneyBig,
  formatMonthLabel,
  formatPercentTenths,
  formatRangeLabel,
  groupMetricSpec,
  isCommercialRankingShared,
  resolveActiveMetricKey,
  resolveComparisonRange,
  resolvePeriodRange,
  setCommercialRankingSharing,
  tabMetricKeys,
} from './reports.mjs';
import { openOverlay } from './overlays.mjs';
import { esc } from './views.mjs';

const CHART_COLORS = [
  '#44775c', '#91ad73', '#a79dc4', '#c5a477',
  '#6b9da3', '#b2b87c', '#8692b0', '#b3b9ac',
];

const GROUP_NAMES = {
  artist: 'Artista',
  city: 'Cidade',
  uf: 'Estado',
  venue: 'Estabelecimento',
  seller: 'Vendedor',
  team: 'Equipe',
};

const ORDER_OPTIONS = [
  ['desc', 'Maior valor'],
  ['asc', 'Menor valor'],
  ['recent', 'Mais recente'],
  ['old', 'Mais antigo'],
  ['artist', 'Artista A–Z'],
  ['city', 'Cidade A–Z'],
  ['venue', 'Estabelecimento A–Z'],
  ['alpha', 'Nome A–Z'],
];

const norm = (x) =>
  String(x ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');

export function defaultReportUi() {
  return {
    tab: 'overview',
    viewMode: '',
    period: 'all',
    scope: 'full',
    artist: 'all',
    compare: 'none',
    graph: 'line',
    chartKey: '',
    group: 'artist',
    distribution: 'bars',
    rank: 'value',
    uf: 'all',
    city: 'all',
    venue: 'all',
    seller: 'all',
    q: '',
    extra: false,
    order: 'desc',
    page: 0,
    from: '2026-01-01',
    to: '2026-12-31',
  };
}

// Per-render registry of drill-down sources and table export data (read-only memory cache for active view)
let activeRegistry = {
  sources: [],
  tableTitle: '',
  tableHeaders: [],
  tableRows: [],
  scopeText: '',
  viewMode: '',
  allowAgreementIds: true,
};

export function getReportSource(index) {
  return activeRegistry.sources[Number(index)] || null;
}

export function getReportTableExport() {
  return {
    title: activeRegistry.tableTitle,
    headers: activeRegistry.tableHeaders,
    rows: activeRegistry.tableRows,
  };
}

function addSource(spec) {
  activeRegistry.sources.push(spec);
  return activeRegistry.sources.length - 1;
}

function optsHtml(entries, current) {
  return entries
    .map(([v, l]) => '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(l) + '</option>')
    .join('');
}

function selectCtrl(label, name, entries, current, attrs = '') {
  return (
    '<div class="ux04-control"><label>' +
    esc(label) +
    '<select data-report-filter="' +
    esc(name) +
    '" name="' +
    esc(name) +
    '" ' +
    attrs +
    '>' +
    optsHtml(entries, current) +
    '</select></label></div>'
  );
}

function availablePeriodOptions(projection) {
  const ymSet = new Set();
  for (const s of projection.shows) {
    if (s.saleDate) ymSet.add(s.saleDate.slice(0, 7));
    if (s.showDate) ymSet.add(s.showDate.slice(0, 7));
  }
  for (const pl of projection.plans) {
    if (pl.date) ymSet.add(pl.date.slice(0, 7));
  }
  const months = [...ymSet].sort().reverse().slice(0, 18);
  const yr = projection.cutoff.slice(0, 4);
  const prevYr = String(Number(yr) - 1);
  return [
    ['all', 'Todo o histórico e futuro'],
    ['y' + yr, yr + ' · até ' + formatDate(projection.cutoff)],
    ['y' + yr + '_full', yr + ' · ano inteiro (incl. futuro)'],
    ['y' + prevYr, prevYr + ' · ano completo'],
    ['last30', 'Últimos 30 dias'],
    ['last90', 'Últimos 90 dias'],
    ['last365', 'Últimos 365 dias'],
    ['next30', 'Próximos 30 dias (previsão)'],
    ['next90', 'Próximos 90 dias (previsão)'],
    ['next365', 'Próximos 12 meses (previsão)'],
    ...months.map((m) => [m, formatMonthLabel(m)]),
    ['custom', 'Personalizado'],
  ];
}

function buildScopeSummaryText(repUi, projection, range) {
  const vm = projection.viewMode;
  const scopeLabel =
    vm === 'institutional'
      ? (SCOPE_OPTIONS_ADMIN.find(([k]) => k === (repUi.scope || 'full'))?.[1] || 'Artistas full · Nine')
      : (VIEW_MODE_LABELS[vm] || vm);
  const parts = [
    formatRangeLabel(range),
    scopeLabel,
    repUi.artist && repUi.artist !== 'all' ? repUi.artist : 'Todos os artistas',
  ];
  for (const k of ['uf', 'city', 'venue', 'seller']) {
    if (repUi[k] && repUi[k] !== 'all') parts.push(repUi[k]);
  }
  if (repUi.q) parts.push('Busca: ' + repUi.q);
  return parts.join(' · ');
}

function deltaBadgeHtml(currentSpec, priorSpec) {
  const d = computeComparisonDelta(currentSpec, priorSpec);
  return '<span class="ux04-delta ' + d.cls + '">' + esc(d.text) + '</span>';
}

function formatAxisLabel(valBig, type) {
  const v = Number(valBig ?? 0n);
  if (type === 'count' || type === 'distinct') return String(Math.round(v));
  if (type === 'pct') return (v / 10).toFixed(0) + '%';
  if (Math.abs(v) >= 100000000) return (v / 100000000).toFixed(1) + ' mi';
  if (Math.abs(v) >= 100000) return (v / 100000).toFixed(0) + ' mil';
  return String(Math.round(v / 100));
}

function sortRecords(items, order) {
  return [...items].sort((a, b) => {
    if (order === 'desc' || order === 'asc') {
      if (a.v == null) return b.v == null ? 0 : 1;
      if (b.v == null) return -1;
      const diff = a.v > b.v ? 1 : a.v < b.v ? -1 : 0;
      return order === 'desc' ? -diff : diff;
    }
    if (order === 'recent' || order === 'old') {
      const cmp = String(a.d || '').localeCompare(String(b.d || ''));
      return order === 'recent' ? -cmp : cmp;
    }
    if (order === 'alpha') {
      return String(a.name || a.s?.title || '').localeCompare(String(b.name || b.s?.title || ''), 'pt-BR');
    }
    return String(a.s?.[order] || a.name || '').localeCompare(String(b.s?.[order] || b.name || ''), 'pt-BR');
  });
}

function renderPanel(title, subtitle, body, headExtra = '') {
  return (
    '<section class="ux04-panel"><div class="ux04-panel-head"><div><h2>' +
    esc(title) +
    '</h2><p>' +
    esc(subtitle) +
    '</p></div>' +
    headExtra +
    '</div>' +
    body +
    '</section>'
  );
}

function renderKpiCard(spec, sub, activeKey, priorSpec, compareRange, allowSelect) {
  const applicable = Boolean(spec.applicable);
  const selected = applicable && spec.key === activeKey;
  const srcId = addSource(spec);
  const valStr = formatMetricValue(spec);
  const selectable = applicable && allowSelect;
  return (
    '<div class="ux04-kpi' +
    (selected ? ' is-selected' : '') +
    (!applicable ? ' is-na' : '') +
    '" data-report-kpi="' +
    esc(spec.key) +
    '" data-kpi-status="' +
    esc(spec.status) +
    '">' +
    '<button type="button" class="ux04-kpi-main" ' +
    (selectable
      ? 'data-action="report-select-metric" data-key="' + esc(spec.key) + '" aria-pressed="' + selected + '"'
      : 'disabled aria-disabled="true"') +
    ' aria-label="' +
    esc((selectable ? 'Analisar ' : '') + spec.title + ': ' + valStr) +
    '">' +
    '<small>' +
    esc(spec.title) +
    '</small>' +
    '<strong title="' +
    esc(valStr) +
    '">' +
    esc(valStr) +
    '</strong>' +
    (applicable
      ? priorSpec && compareRange
        ? deltaBadgeHtml(spec, priorSpec) + '<small>vs. ' + esc(formatRangeLabel(compareRange)) + '</small>'
        : '<small>' + esc(sub || spec.coverage || 'No recorte') + '</small>'
      : '<small>' + esc(spec.naReason || 'Fora deste recorte') + '</small>') +
    (applicable && spec.coverage && priorSpec && compareRange ? '<small>' + esc(spec.coverage) + '</small>' : '') +
    '<span class="ux04-sourcehint">' +
    (!applicable ? 'Indisponível neste recorte' : selected ? '● Em análise' : selectable ? 'Analisar evolução ›' : 'Ver registros ›') +
    '</span>' +
    '</button>' +
    '<button type="button" class="ux04-kpi-detail" ' +
    (!applicable ? 'disabled ' : '') +
    'data-action="report-open-source" data-source="' +
    srcId +
    '" aria-label="' +
    esc('Ver registros: ' + spec.title) +
    '">Ver registros <span aria-hidden="true">›</span></button></div>'
  );
}

function renderBreakdown(specs) {
  return (
    '<div class="ux04-breakdown">' +
    specs
      .map((sp) => {
        const srcId = addSource(sp);
        return (
          '<button type="button" class="ux04-amountrow" ' +
          (!sp.applicable ? 'disabled ' : '') +
          'data-action="report-open-source" data-source="' +
          srcId +
          '"><span>' +
          esc(sp.title) +
          (sp.coverage
            ? '<small>' + esc(sp.coverage) + '</small>'
            : !sp.applicable && sp.naReason
              ? '<small>' + esc(sp.naReason) + '</small>'
              : '') +
          '</span><b>' +
          esc(formatMetricValue(sp)) +
          '</b><span class="ux04-arrow" aria-hidden="true">›</span></button>'
        );
      })
      .join('') +
    '</div>'
  );
}

function renderEvolutionChart(projection, repUi, model, priorModel, activeKey, compareRange) {
  const spec = model.metrics[activeKey];
  if (!spec || !spec.applicable) {
    return renderPanel(
      'Evolução no período',
      'Nenhum indicador aplicável para gerar série temporal neste recorte.',
      '<p class="empty">Altere o escopo ou período para consultar a evolução.</p>',
    );
  }
  const priorSpec = priorModel?.metrics[activeKey] || null;
  const series = buildTimeSeries(
    projection,
    repUi,
    activeKey,
    model.range,
    compareRange,
    repUi.compare,
  );
  const availKeys = tabMetricKeys(repUi.tab, model);
  const W = 880, H = 248, L = 66, R = 22, T = 16, B = 38;
  const ih = H - T - B;
  const step = (W - L - R) / Math.max(1, series.length);
  const nums = series.flatMap((pt) => [Number(pt.v ?? 0n), Number(pt.pv ?? 0n)]);
  const maxVal = Math.max(1, ...nums);
  const x = (i) => L + step * (i + 0.5);
  const y = (n) => T + ih - (Math.max(0, Number(n ?? 0)) / maxVal) * ih;
  const cols = ['#3b7756', '#a399c4'];

  let svg = '';
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const yy = y(maxVal * t);
    svg +=
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="#e2e8df"/>' +
      '<text x="' + (L - 8) + '" y="' + (yy + 4) + '" text-anchor="end" fill="#637365" font-size="11">' +
      esc(formatAxisLabel(BigInt(Math.round(maxVal * t)), spec.type)) +
      '</text>';
  }

  if (repUi.graph === 'line' && series.length) {
    for (const isOld of [true, false]) {
      if (isOld && !priorSpec) continue;
      let path = '';
      let fresh = true;
      series.forEach((pt, i) => {
        const val = isOld ? pt.pv : pt.v;
        if (val == null) {
          fresh = true;
          return;
        }
        path += (fresh ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(Number(val)).toFixed(1) + ' ';
        fresh = false;
      });
      if (path) {
        svg +=
          '<path d="' + path + '" fill="none" stroke="' + cols[isOld ? 1 : 0] + '" stroke-width="2.5" ' +
          (isOld ? 'stroke-dasharray="5 4"' : '') + '/>';
      }
    }
  }

  const labelEvery = Math.max(1, Math.ceil(series.length / 12));
  series.forEach((pt, i) => {
    if (i % labelEvery === 0) {
      svg +=
        '<text x="' + x(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" fill="#637365" font-size="11">' +
        esc(pt.label) +
        '</text>';
    }
    for (const isOld of [true, false]) {
      const val = isOld ? pt.pv : pt.v;
      const bucketSpec = isOld ? pt.prior : pt.current;
      if (val == null || !bucketSpec) continue;
      const srcId = addSource(bucketSpec);
      const tip = formatRangeLabel(bucketSpec.period ? bucketSpec.period.split('|') : [pt.a, pt.b]) + ' · ' + formatMetricValue(bucketSpec);
      const bw = Math.min(32, step * (priorSpec ? 0.30 : 0.55));
      const px = x(i) + (isOld ? bw * 0.55 : priorSpec ? -bw * 0.55 : 0);
      const col = cols[isOld ? 1 : 0];
      const py = y(Number(val));
      svg +=
        '<g class="ux04-point" tabindex="0" role="button" aria-label="' +
        esc(tip) +
        '" data-action="report-open-source" data-source="' +
        srcId +
        '" data-report-tip="' +
        esc(tip) +
        '"><title>' +
        esc(tip) +
        '</title>' +
        (repUi.graph === 'bars'
          ? '<rect x="' + (px - bw / 2).toFixed(1) + '" y="' + py.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(2, T + ih - py).toFixed(1) + '" fill="' + col + '" rx="3"/>'
          : '<circle cx="' + x(i).toFixed(1) + '" cy="' + py.toFixed(1) + '" r="5" fill="' + col + '" stroke="#fff" stroke-width="1.5"/><circle cx="' + x(i).toFixed(1) + '" cy="' + py.toFixed(1) + '" r="12" fill="transparent"/>') +
        '</g>';
    }
  });

  const mainSrcId = addSource(spec);
  const priorSrcId = priorSpec ? addSource(priorSpec) : null;
  const body =
    '<div class="ux04-chart" data-report-chart="' + esc(activeKey) + '">' +
    '<div class="ux04-charttop"><div class="ux04-insight"><small class="eyebrow" style="margin:0">LEITURA DO PERÍODO</small>' +
    '<div class="ux04-insight-text">' + esc(buildShortInsight(spec, priorSpec)) + '</div>' +
    (priorSpec && compareRange
      ? deltaBadgeHtml(spec, priorSpec) + ' <small>vs. ' + esc(formatRangeLabel(compareRange)) + ' · ' + esc(formatMetricValue(priorSpec)) + '</small>'
      : repUi.compare !== 'none'
        ? '<small>Comparação indisponível para "Todo o histórico".</small>'
        : '') +
    '</div><div class="ux04-chartcontrols">' +
    selectCtrl('Indicador', 'chartKey', availKeys.map((k) => [k, model.metrics[k].title]), activeKey) +
    '<div class="ux04-switch" role="group" aria-label="Tipo de gráfico">' +
    '<button type="button" data-action="report-set" data-key="graph" data-value="line" aria-pressed="' + (repUi.graph === 'line') + '" class="' + (repUi.graph === 'line' ? 'active' : '') + '">Linhas</button>' +
    '<button type="button" data-action="report-set" data-key="graph" data-value="bars" aria-pressed="' + (repUi.graph === 'bars') + '" class="' + (repUi.graph === 'bars' ? 'active' : '') + '">Barras</button>' +
    '</div></div></div>' +
    '<div class="ux04-legend"><span><i style="background:#3b7756"></i>Selecionado</span>' +
    (priorSpec ? '<span><i style="background:#a399c4"></i>Comparação</span>' : '') +
    '<span class="ux04-tip" data-report-tip-live role="status">Passe ou foque um ponto para conferir o valor.</span></div>' +
    (series.length
      ? '<div class="ux04-graphscroll"><svg viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Evolução de ' + esc(spec.title) + '">' + svg + '</svg></div>'
      : '<p class="empty">Nenhum dado datado para traçar evolução neste recorte.</p>') +
    '<div class="ux04-chartactions">' +
    '<button type="button" class="small" data-action="report-open-source" data-source="' + mainSrcId + '">Ver registros do indicador ›</button>' +
    (priorSrcId != null
      ? '<button type="button" class="small" data-action="report-open-source" data-source="' + priorSrcId + '">Ver registros da comparação ›</button>'
      : '') +
    '</div></div>';

  return renderPanel(
    'Evolução · ' + spec.title,
    'O indicador selecionado atualiza os gráficos. Clique em um ponto para consultar os registros.',
    body,
  );
}

function renderDistribution(projection, repUi, model, activeKey) {
  const spec = model.metrics[activeKey];
  if (!spec || !spec.applicable) {
    return renderPanel('Distribuição', 'Indicador não aplicável neste recorte.', '<p class="empty">Sem distribuição aplicável.</p>');
  }
  const allowedGroups = Object.entries(GROUP_NAMES).filter(([k]) => {
    if (k === 'seller' && projection.viewMode !== 'institutional') return false;
    if (k === 'team' && projection.viewMode === 'team') return false;
    return true;
  });
  const groupKey = allowedGroups.some(([k]) => k === repUi.group) ? repUi.group : allowedGroups[0][0];
  const allGroups = groupMetricSpec(spec, groupKey);
  const top = allGroups.slice(0, 7);
  const rest = allGroups.slice(7);
  if (rest.length) {
    const restEntries = rest.flatMap((g) => g.spec.entries);
    const restSpec = {
      ...spec,
      title: 'Outros (' + rest.length + ') · ' + spec.title,
      entries: restEntries,
      value: ['sum', 'count'].includes(spec.type)
        ? rest.reduce((acc, g) => acc + BigInt(g.spec.value ?? 0n), 0n)
        : null,
    };
    top.push({ name: 'Outros (' + rest.length + ')', spec: restSpec });
  }

  const additive = ['sum', 'count'].includes(spec.type);
  const donut = additive && repUi.distribution === 'donut';
  const totalNum = Number(spec.value ?? 0n);
  const maxNum = Math.max(1, ...top.map((g) => Math.max(0, Number(g.spec.value ?? 0n))));

  let cursor = 0;
  const grad = top
    .map((g, i) => {
      const v = Math.max(0, Number(g.spec.value ?? 0n));
      const start = cursor;
      cursor += totalNum > 0 ? (100 * v) / totalNum : 0;
      return CHART_COLORS[i % CHART_COLORS.length] + ' ' + start.toFixed(1) + '% ' + cursor.toFixed(1) + '%';
    })
    .join(',');

  const rowsHtml = top.length
    ? top
        .map((g, i) => {
          const val = g.spec.value;
          const pct = additive && totalNum > 0 && val != null ? (100 * Number(val)) / totalNum : null;
          const srcId = addSource(g.spec);
          const color = CHART_COLORS[i % CHART_COLORS.length];
          return (
            '<button type="button" class="ux04-distrow" data-action="report-open-source" data-source="' +
            srcId +
            '"><span><i class="ux04-dot" style="background:' +
            color +
            '"></i>' +
            esc(g.name) +
            '</span><b>' +
            esc(formatMetricValue(g.spec)) +
            '</b><small>' +
            (pct == null ? '' : pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%') +
            '</small><span class="ux04-arrow" aria-hidden="true">›</span>' +
            (!donut
              ? '<span class="ux04-track"><i style="background:' +
                color +
                ';width:' +
                Math.min(100, (Math.max(0, Number(val ?? 0n)) * 100) / maxNum).toFixed(1) +
                '%"></i></span>'
              : '') +
            '</button>'
          );
        })
        .join('')
    : '<p class="empty">Nenhum registro neste recorte.</p>';

  const body =
    '<div class="ux04-chart" data-report-dist>' +
    '<div class="ux04-distcontrols">' +
    selectCtrl('Agrupar por', 'group', allowedGroups, groupKey) +
    '<div class="ux04-switch" role="group" aria-label="Formato de distribuição">' +
    '<button type="button" data-action="report-set" data-key="distribution" data-value="bars" aria-pressed="' + (!donut) + '" class="' + (!donut ? 'active' : '') + '">Barras</button>' +
    '<button type="button" data-action="report-set" data-key="distribution" data-value="donut" ' + (!additive ? 'disabled ' : '') + 'aria-pressed="' + donut + '" class="' + (donut ? 'active' : '') + '">Rosca</button>' +
    '</div></div>' +
    '<div class="ux04-distbody' + (donut && totalNum > 0 ? ' withdonut' : '') + '">' +
    (donut && totalNum > 0
      ? '<div class="ux04-donut" style="background:conic-gradient(' + grad + ')"><div><small>Total</small><b>' + esc(formatMetricValue(spec)) + '</b></div></div>'
      : '') +
    '<div>' +
    rowsHtml +
    '</div></div>' +
    '<small class="muted" style="display:block;margin-top:8px">' +
    (additive
      ? 'Percentuais calculados sobre o total do recorte.'
      : 'Médias, taxas percentuais e contagens distintas não são fatias de um total (rosca desativada).') +
    '</small></div>';

  return renderPanel(
    'Distribuição · ' + spec.title,
    'Agrupe o mesmo indicador; clique em uma categoria para conferir os registros.',
    body,
  );
}

function renderPaginatedTable(repUi, title, headers, rowItems, isMainExport = true) {
  const sorted = sortRecords(rowItems, repUi.order || 'desc');
  const total = sorted.length;
  const pageSize = 15;
  const maxPage = Math.max(0, Math.ceil(total / pageSize) - 1);
  const page = Math.min(Math.max(0, Number(repUi.page || 0)), maxPage);
  const visible = sorted.slice(page * pageSize, (page + 1) * pageSize);

  if (isMainExport) {
    activeRegistry.tableTitle = title;
    activeRegistry.tableHeaders = headers;
    activeRegistry.tableRows = sorted.map((r) => r.cells);
  }

  const tools =
    '<div class="ux04-tabletools"><small>' +
    total +
    ' registros no recorte</small>' +
    selectCtrl('Ordenar', 'order', ORDER_OPTIONS, repUi.order || 'desc') +
    (isMainExport
      ? '<button type="button" class="small" data-action="report-export-table">Exportar CSV</button>'
      : '') +
    '</div>';

  const listHtml = visible.length
    ? '<div class="ux04-tablehead" style="--n:' +
      headers.length +
      '">' +
      headers.map((h) => '<span>' + esc(h) + '</span>').join('') +
      '</div>' +
      visible
        .map((r) => {
          const srcId = addSource(r.source);
          return (
            '<button type="button" class="ux04-tablerow" style="--n:' +
            headers.length +
            '" data-action="report-open-source" data-source="' +
            srcId +
            '">' +
            r.cells
              .map(
                (v, idx) =>
                  '<span data-label="' +
                  esc(headers[idx]) +
                  '">' +
                  esc(v) +
                  (idx === 0 && r.sub ? '<small class="ux04-loc">' + esc(r.sub) + '</small>' : '') +
                  '</span>',
              )
              .join('') +
            '<span class="ux04-arrow" aria-hidden="true">›</span></button>'
          );
        })
        .join('')
    : '<p class="empty">Nenhum registro neste recorte.</p>';

  const pager =
    '<div class="ux04-pages"><small>' +
    (total ? page * pageSize + 1 : 0) +
    '–' +
    Math.min(total, (page + 1) * pageSize) +
    ' de ' +
    total +
    '</small><div>' +
    '<button type="button" class="small" ' +
    (page === 0 ? 'disabled ' : '') +
    'data-action="report-page" data-page="' +
    (page - 1) +
    '" aria-label="Página anterior">‹</button> ' +
    '<small>Página ' +
    (page + 1) +
    ' de ' +
    Math.max(1, Math.ceil(total / pageSize)) +
    '</small> ' +
    '<button type="button" class="small" ' +
    ((page + 1) * pageSize >= total ? 'disabled ' : '') +
    'data-action="report-page" data-page="' +
    (page + 1) +
    '" aria-label="Próxima página">›</button></div></div>';

  return renderPanel(title, 'Ordene os registros e clique para consultar a composição e abrir a ficha autorizada.', tools + listHtml + pager);
}

function renderActiveMetricTable(repUi, model, activeKey) {
  const spec = model.metrics[activeKey];
  if (!spec || !spec.applicable) return '';
  const isCount = spec.type === 'count' || spec.type === 'distinct';
  const rows = spec.entries.map((e) => ({
    v: e.v,
    d: e.d,
    s: e.s,
    name: (e.s?.artist || '') + ' · ' + (e.s?.title || ''),
    sub: [e.s?.city, e.s?.venue].filter(Boolean).join(' · '),
    cells: [
      (e.s?.artist || '') + ' · ' + (e.s?.title || ''),
      e.d ? formatDate(e.d) : 'Sem data',
      e.kind,
      isCount
        ? '1 registro'
        : spec.type === 'pct'
          ? e.v === 1n
            ? 'Confirmada'
            : 'Não confirmada'
          : formatMoneyBig(e.v),
    ],
    source: {
      ...spec,
      title: (e.s?.artist || '') + ' · ' + (e.s?.title || ''),
      entries: [e],
    },
  }));
  return renderPaginatedTable(repUi, 'Registros · ' + spec.title, ['Show / artista', 'Data pertinente', 'Natureza', 'Contribuição'], rows, true);
}

function renderRankingPanel(state, projection, repUi, model) {
  if (!model.canSeeRanking) return '';
  const byValue = repUi.rank !== 'count';
  const list = byValue ? model.rankingByValue : model.rankingByCount;
  const maxVal = byValue
    ? Math.max(1, ...list.map((r) => Number(r.volume)))
    : Math.max(1, ...list.map((r) => r.count));
  const shared = isCommercialRankingShared(state);
  const isAdminView = projection.viewMode === 'institutional';

  const headExtra =
    '<select aria-label="Ordenar ranking" data-report-filter="rank">' +
    optsHtml(
      [
        ['value', 'Volume vigente'],
        ['count', 'Quantidade confirmada'],
      ],
      byValue ? 'value' : 'count',
    ) +
    '</select>';

  const rowsHtml = list.length
    ? '<div class="ux04-ranklist">' +
      list
        .map((r, i) => {
          const widthPct = byValue
            ? (Number(r.volume) * 100) / maxVal
            : (r.count * 100) / maxVal;
          const detailLine =
            (r.fullVolume > 0n ? 'Full: ' + formatMoneyBig(r.fullVolume) : '') +
            (r.fullVolume > 0n && r.extVolume > 0n ? ' · ' : '') +
            (r.extVolume > 0n ? 'Interm. externa: ' + formatMoneyBig(r.extVolume) : '');
          if (model.rankingIsAggregatedOnly) {
            return (
              '<div class="ux04-rankline" data-rank-row="' + esc(r.sellerId) + '"><b>' +
              String(i + 1).padStart(2, '0') +
              '</b><div><strong>' +
              esc(r.seller) +
              '</strong>' +
              (detailLine ? '<small class="muted" style="display:block">' + esc(detailLine) + '</small>' : '') +
              '<div class="ux04-ranktrack"><i style="width:' +
              widthPct.toFixed(1) +
              '%"></i></div></div><div class="ux04-rankright"><b>' +
              esc(byValue ? formatMoneyBig(r.volume) : r.count + ' apres.') +
              '</b><small>' +
              esc(byValue ? r.count + ' apresentações' : formatMoneyBig(r.volume)) +
              '</small></div></div>'
            );
          }
          const sellerShows = model.soldOwn.filter((s) => s.sellerId === r.sellerId);
          const sellerSpec = {
            ...model.metrics.sold,
            title: r.seller + ' · ' + (byValue ? 'Volume vigente' : 'Apresentações confirmadas'),
            type: byValue ? 'sum' : 'count',
            value: byValue ? r.volume : BigInt(r.count),
            entries: sellerShows.map((s) => ({
              s,
              v: byValue ? s.gross : 1n,
              d: s.saleDate,
              kind: 'Venda confirmada vigente',
              extra: s.seller,
            })),
          };
          const srcId = addSource(sellerSpec);
          return (
            '<button type="button" class="ux04-rankline is-clickable" data-action="report-open-source" data-source="' +
            srcId +
            '"><b>' +
            String(i + 1).padStart(2, '0') +
            '</b><div><strong>' +
            esc(r.seller) +
            '</strong>' +
            (detailLine ? '<small class="muted" style="display:block">' + esc(detailLine) + '</small>' : '') +
            '<div class="ux04-ranktrack"><i style="width:' +
            widthPct.toFixed(1) +
            '%"></i></div></div><div class="ux04-rankright"><b>' +
            esc(byValue ? formatMoneyBig(r.volume) : r.count + ' apres.') +
            '</b><small>' +
            esc(byValue ? r.count + ' apresentações ›' : formatMoneyBig(r.volume) + ' ›') +
            '</small></div></button>'
          );
        })
        .join('') +
      '</div>'
    : '<p class="empty">Nenhuma venda confirmada para ranking neste recorte.</p>';

  const shareToggle = isAdminView
    ? '<label class="ux04-rank-share"><input type="checkbox" data-action-change="report-toggle-ranking-share"' +
      (shared ? ' checked' : '') +
      '><span>Compartilhar ranking estritamente agregado com vendedores (experimental · privado por padrão; nunca expõe carteira, comissões ou fichas alheias)</span></label>'
    : '<p class="note" style="margin:10px 20px 14px">Ranking agregado compartilhado por autorização do ADMIN Nine. Carteiras, clientes, comissões e fichas de colegas permanecem privados.</p>';

  return renderPanel(
    'Ranking comercial',
    model.rankingIsAggregatedOnly
      ? 'Posição agregada por autoria real · sem acesso a fichas ou carteira de colegas.'
      : 'ADMIN Nine · autoria real de venda (volume vigente e quantidade separados).',
    rowsHtml + shareToggle,
    headExtra,
  );
}

/**
 * Main Reports Route View (#relatorios) — faithful to UX-04 R3 + UX4-Q01–05 + D07.6!
 */
export function reportsView(state, ui, actor) {
  if (!canAccessReports(state, actor)) {
    return (
      '<div class="panel pad"><h1>Relatórios indisponíveis</h1>' +
      '<p class="subtitle">Este cadastro não possui acesso ativo autorizado para consultar relatórios.</p></div>'
    );
  }
  ui.report ??= defaultReportUi();
  const repUi = ui.report;

  const projection = buildReportProjection(state, actor, { viewMode: repUi.viewMode || undefined });
  if (!projection.authorized) {
    return (
      '<div class="panel pad"><h1>Relatórios indisponíveis</h1>' +
      '<p class="subtitle">Sem escopo autorizado no ambiente atual.</p></div>'
    );
  }
  repUi.viewMode = projection.viewMode;
  const vm = projection.viewMode;
  const tabs = allowedTabsForViewMode(vm);
  if (!tabs.some((t) => t.id === repUi.tab)) repUi.tab = tabs[0].id;
  if (vm !== 'institutional') repUi.scope = 'all';
  else if (!SCOPE_OPTIONS_ADMIN.some(([k]) => k === repUi.scope)) repUi.scope = 'full';

  // Reset dependent filter values if no longer in authorized scope (D07.6 anti-leak!)
  const filterOpts = buildFilterOptions(projection, repUi);
  if (repUi.artist !== 'all' && !filterOpts.artists.includes(repUi.artist)) repUi.artist = 'all';
  if (repUi.uf !== 'all' && !filterOpts.ufs.includes(repUi.uf)) {
    repUi.uf = 'all';
    repUi.city = 'all';
    repUi.venue = 'all';
  }
  if (repUi.city !== 'all' && !filterOpts.cities.includes(repUi.city)) {
    repUi.city = 'all';
    repUi.venue = 'all';
  }
  if (repUi.venue !== 'all' && !filterOpts.venues.includes(repUi.venue)) repUi.venue = 'all';
  if (repUi.seller !== 'all' && !filterOpts.sellers.includes(repUi.seller)) repUi.seller = 'all';

  const range = resolvePeriodRange(repUi.period, projection.cutoff, { from: repUi.from, to: repUi.to });
  const compareRange = resolveComparisonRange(repUi.period, repUi.compare, projection.cutoff, {
    from: repUi.from,
    to: repUi.to,
  });

  // Reset per-render drill-down registry
  activeRegistry = {
    sources: [],
    tableTitle: '',
    tableHeaders: [],
    tableRows: [],
    scopeText: buildScopeSummaryText(repUi, projection, range),
    viewMode: vm,
    allowAgreementIds: vm !== 'artist',
  };

  const model = evaluateReportModel(projection, repUi, range);
  const priorModel = compareRange ? evaluateReportModel(projection, repUi, compareRange) : null;

  // UX4-Q01: NEVER keep a non-applicable metric active!
  const activeKey = resolveActiveMetricKey(repUi.tab, model, repUi.chartKey);
  repUi.chartKey = activeKey;
  const availKeys = tabMetricKeys(repUi.tab, model);

  // Header + multi-role persona switcher (D07.6)
  const modeSwitchHtml =
    projection.availableModes.length > 1
      ? '<label>Visão<select data-report-filter="viewMode" aria-label="Alternar visão de relatórios">' +
        optsHtml(
          projection.availableModes.map((m) => [m, VIEW_MODE_LABELS[m] || m]),
          vm,
        ) +
        '</select></label>'
      : '';

  const headHtml =
    '<div class="ux04-head"><div><div class="eyebrow">GESTÃO E DESEMPENHO</div><h1>Relatórios</h1>' +
    '<p class="subtitle">Selecione um indicador para acompanhar sua operação sem misturar vendas, caixa e receita própria.</p></div>' +
    '<div class="ux04-head-right">' +
    modeSwitchHtml +
    '<span class="ux04-range-pill">' +
    esc(formatRangeLabel(range)) +
    '</span></div></div>';

  const tabsHtml =
    '<nav class="ux04-tabs" role="tablist" aria-label="Seções de Relatórios">' +
    tabs
      .map(
        (t) =>
          '<button type="button" role="tab" aria-selected="' +
          (t.id === repUi.tab) +
          '" class="' +
          (t.id === repUi.tab ? 'active' : '') +
          '" data-action="report-tab" data-tab="' +
          t.id +
          '">' +
          esc(t.label) +
          '</button>',
      )
      .join('') +
    '</nav>';

  // Filters panel (faithful to R3)
  const periodOpts = availablePeriodOptions(projection);
  const scopeCtrl =
    vm === 'institutional'
      ? selectCtrl('Operação', 'scope', SCOPE_OPTIONS_ADMIN, repUi.scope)
      : '<div class="ux04-control"><label>Escopo autorizado<select disabled aria-label="Escopo autorizado"><option>' +
        esc(VIEW_MODE_LABELS[vm] || vm) +
        '</option></select></label></div>';

  const filtersHtml =
    '<div class="ux04-filters" data-report-filters><div class="ux04-filtergrid">' +
    selectCtrl('Período', 'period', periodOpts, repUi.period) +
    scopeCtrl +
    selectCtrl(
      'Artista',
      'artist',
      [['all', 'Todos os artistas'], ...filterOpts.artists.map((a) => [a, a])],
      repUi.artist,
    ) +
    selectCtrl(
      'Comparação',
      'compare',
      [
        ['none', 'Sem comparação'],
        ['year', 'Mesmo período do ano anterior'],
        ['prev', 'Período anterior equivalente'],
      ],
      repUi.compare,
    ) +
    '</div>' +
    (repUi.period === 'custom'
      ? '<div class="ux04-filtergrid ux04-extragrid">' +
        '<label>De<input type="date" name="reportFrom" value="' + esc(repUi.from) + '"></label>' +
        '<label>Até<input type="date" name="reportTo" value="' + esc(repUi.to) + '"></label>' +
        '<button type="button" class="primary small" data-action="report-apply-custom">Aplicar datas</button>' +
        '<small data-report-date-msg role="status"></small></div>'
      : '') +
    '<div class="ux04-filterfoot"><small>' +
    esc(activeRegistry.scopeText + ' · observação ' + formatDate(projection.cutoff)) +
    '</small><button type="button" class="small" data-action="report-toggle-extra" aria-expanded="' +
    Boolean(repUi.extra) +
    '">Mais filtros ' +
    (repUi.extra ? '−' : '+') +
    '</button></div>' +
    (repUi.extra
      ? '<div class="ux04-filtergrid ux04-extragrid">' +
        selectCtrl('Estado', 'uf', [['all', 'Todos os estados'], ...filterOpts.ufs.map((u) => [u, u])], repUi.uf) +
        selectCtrl('Cidade', 'city', [['all', 'Todas as cidades'], ...filterOpts.cities.map((c) => [c, c])], repUi.city) +
        selectCtrl('Estabelecimento', 'venue', [['all', 'Todos os estabelecimentos'], ...filterOpts.venues.map((v) => [v, v])], repUi.venue) +
        (vm === 'institutional'
          ? selectCtrl('Vendedor', 'seller', [['all', 'Todos os vendedores'], ...filterOpts.sellers.map((s) => [s, s])], repUi.seller)
          : '') +
        '<label class="ux04-wide">Buscar Show ou local<input type="search" data-report-search name="reportQuery" value="' +
        esc(repUi.q || '') +
        '" placeholder="Show, artista, cidade…"></label>' +
        '<button type="button" class="small" data-action="report-clear-extra">Limpar adicionais</button></div>'
      : '') +
    '</div>';

  // Build Tab Body
  const m = model.metrics;
  const pm = priorModel?.metrics || {};
  const kpiList = (items) =>
    '<div class="ux04-summary">' +
    items
      .map(([spec, sub]) =>
        renderKpiCard(spec, sub, activeKey, pm[spec.key] || null, compareRange, availKeys.includes(spec.key)),
      )
      .join('') +
    '</div>';

  let bodyHtml = '';
  if (repUi.tab === 'overview') {
    const topKpis =
      vm === 'institutional'
        ? [
            [m.sold, 'Vendas vigentes'],
            [m.count, 'Por data da venda'],
            [m.cache, m.cache.coverage],
            [m.feePaid, 'Acertos internos'],
            [m.taxPaid, 'Confirmadas pela Nine'],
            [m.clientReceipts, 'Todos os titulares'],
          ]
        : vm === 'team'
          ? [
              [m.sold, 'Vendas da equipe'],
              [m.count, 'Por data da venda'],
              [m.cache, m.cache.coverage],
              [m.taxPaid, 'Confirmada pela Nine'],
              [m.clientReceipts, 'Recebimentos da equipe'],
            ]
          : vm === 'seller'
            ? [
                [m.sold, 'Minha autoria vigente'],
                [m.count, 'Apresentações vendidas'],
                [m.conversion, m.conversion.coverage],
                [m.commEstimated, 'Comissões da coorte'],
                [m.commPaid, 'Comissões recebidas'],
              ]
            : vm === 'artist'
              ? [
                  [m.count, 'Meus Shows confirmados'],
                  [m.scheduled, 'Shows na data'],
                  [m.cache, m.cache.coverage],
                  [m.sharesClosed, 'Fechamentos definitivos'],
                  [m.sharesPaid, 'Repasses recebidos'],
                ]
              : vm === 'producer'
                ? [
                    [m.scheduled, 'Shows sob minha produção'],
                    [m.count, 'Confirmados na coorte'],
                    [m.expensesPaid, 'Custos pagos conhecidos'],
                    [m.expensesDue, 'Custos a pagar'],
                  ]
              : Boolean(projection.ctx?.isExternalCtx)
                ? [
                    [m.extReceipts, 'Entradas na equipe'],
                    [m.transitPending, 'Terceiros em trânsito'],
                    [m.planFuture, 'Horizonte futuro'],
                    [m.taxPaid, 'Taxa confirmada Nine'],
                    [m.expensesPaid, 'Despesas pagas'],
                  ]
                : [
                    [m.clientReceipts, 'Entradas de clientes'],
                    [m.planFuture, 'Horizonte futuro'],
                    [m.feePaid, 'Fee acertado'],
                    [m.taxPaid, 'Taxas confirmadas'],
                    [m.expensesPaid, 'Despesas pagas'],
                  ];

    const others =
      vm === 'institutional'
        ? [m.volume, m.external, m.nineReceipts, m.extReceipts, m.rep, m.transitPending, m.feeDue, m.feeOpen, m.taxDue, m.taxDeclared, m.taxOpen, m.commPaid, m.cancelEvents]
        : vm === 'team' || Boolean(projection.ctx?.isExternalCtx && vm === 'finance')
          ? [m.extReceipts, m.rep, m.transitPending, m.taxDue, m.taxDeclared, m.taxOpen, m.expensesPaid, m.sharesClosed, ...(vm === 'team' ? [m.cancel] : [m.sharesProvisional])]
          : vm === 'seller'
            ? [m.soldOriginal, m.bruto, m.openNegotiations, m.commDue, m.cancel, m.cancelEvents]
            : vm === 'artist'
              ? [m.sold, m.bruto, m.closedShows, m.sharesProvisional]
              : vm === 'producer'
                ? [m.artists, m.expensesPaid, m.expensesDue]
                : [m.nineReceipts, m.extReceipts, m.rep, m.plan, m.unknownPlan, m.feeDue, m.taxDue, m.commDue, m.sharesClosed, m.sharesProvisional];

    const nineOwnPanel =
      vm === 'institutional' && model.nineOwnSummary
        ? '<div class="ux04-own-summary" data-nine-own-summary>' +
          '<div><small>Fee Nine acertado (Full)</small><b>' + esc(formatMoneyBig(model.nineOwnSummary.feePaidFull)) + '</b></div>' +
          '<div><small>Taxas de equipes confirmadas (Externas)</small><b>' + esc(formatMoneyBig(model.nineOwnSummary.taxPaidExternal)) + '</b></div>' +
          '<div><small>Remuneração própria Nine (separada de caixa)</small><b>' + esc(formatMoneyBig(model.nineOwnSummary.totalOwnRealized)) + '</b></div>' +
          '</div>'
        : '';

    bodyHtml =
      kpiList(topKpis) +
      renderEvolutionChart(projection, repUi, model, priorModel, activeKey, compareRange) +
      '<div class="ux04-grid">' +
      renderDistribution(projection, repUi, model, activeKey) +
      renderPanel(
        'Outros indicadores',
        'Valores complementares com escopo explícito · clique para conferir a origem.',
        nineOwnPanel + renderBreakdown(others),
      ) +
      '</div>' +
      renderActiveMetricTable(repUi, model, activeKey);
  } else if (repUi.tab === 'commercial') {
    const topKpis =
      vm === 'institutional'
        ? [
            [m.sold, 'Vendas vigentes Nine'],
            [m.external, 'Externas acompanhadas'],
            [m.conversion, m.conversion.coverage],
            [m.cancel, 'Da coorte de venda'],
          ]
        : [
            [m.sold, 'Vendas vigentes'],
            [m.count, 'Apresentações'],
            [m.conversion, m.conversion.coverage],
            [m.cancel, 'Cancelamentos'],
          ];

    const convMeta = m.conversion.extraMeta || { confirmed: 0, lost: 0, open: 0 };
    const convPanel = renderPanel(
      'Conversão de negociações (D07.5)',
      'Baseada somente em negociações cadastradas com desfecho — sem exigir sondagens ou CRM.',
      '<div class="ux04-conv-box" data-conversion-summary>' +
        '<div><small>Taxa de conversão</small><strong>' + esc(formatMetricValue(m.conversion)) + '</strong></div>' +
        '<div><small>Confirmadas (numerador)</small><strong>' + convMeta.confirmed + '</strong></div>' +
        '<div><small>Expiradas / perdidas</small><strong>' + convMeta.lost + '</strong></div>' +
        '<div><small>Em aberto (à parte)</small><strong>' + convMeta.open + '</strong></div>' +
        '</div>' +
        renderBreakdown([m.conversion, m.openNegotiations]),
    );

    const recItems = [
      ...(model.clientRecurrence.items.length
        ? [
            {
              title: 'Clientes recorrentes (≥ 2 Shows)',
              val: model.clientRecurrence.recurringCount + ' de ' + model.clientRecurrence.totalDistinct + ' clientes',
              sub: 'Concentração Top 3: ' + formatPercentTenths(model.clientRecurrence.top3Pct),
            },
          ]
        : []),
      {
        title: 'Locais recorrentes (≥ 2 Shows)',
        val: model.venueRecurrence.recurringCount + ' de ' + model.venueRecurrence.totalDistinct + ' locais',
        sub: 'Concentração Top 3: ' + formatPercentTenths(model.venueRecurrence.top3Pct),
      },
    ];
    const recPanel = renderPanel(
      'Recorrência e concentração (no recorte autorizado)',
      'Clientes visíveis apenas na carteira autorizada; nunca expõe carteira de colegas.',
      '<div class="ux04-breakdown">' +
        recItems
          .map(
            (it) =>
              '<div class="ux04-amountrow" style="cursor:default"><span>' +
              esc(it.title) +
              '<small>' +
              esc(it.sub) +
              '</small></span><b>' +
              esc(it.val) +
              '</b><span></span></div>',
          )
          .join('') +
        '</div>',
    );

    const salesRows = model.soldActive.map((s) => ({
      v: s.gross,
      d: s.saleDate,
      s,
      name: s.artist + ' · ' + s.title,
      sub: [s.city, s.venue].filter(Boolean).join(' · '),
      cells: [
        s.artist + ' · ' + s.title,
        s.saleDate ? formatDate(s.saleDate) : 'Sem data',
        s.seller,
        formatMoneyBig(s.gross),
        formatMoneyBig(s.cache),
      ],
      source: {
        ...m.sold,
        title: s.artist + ' · ' + s.title,
        entries: [{ s, v: s.gross, d: s.saleDate, kind: 'Venda vigente', extra: s.seller }],
      },
    }));

    bodyHtml =
      kpiList(topKpis) +
      renderEvolutionChart(projection, repUi, model, priorModel, activeKey, compareRange) +
      renderDistribution(projection, repUi, model, activeKey) +
      renderRankingPanel(state, projection, repUi, model) +
      '<div class="ux04-grid">' +
      convPanel +
      renderPanel(
        'Cancelamentos e volume original (D07.3)',
        'Mês da venda original e mês do evento de cancelamento permanecem separados.',
        renderBreakdown([m.soldOriginal, m.sold, m.cancel, m.cancelEvents]),
      ) +
      '</div>' +
      recPanel +
      renderPaginatedTable(repUi, 'Vendas vigentes', ['Show', 'Venda', 'Vendedor', 'Bruto', 'Cachê'], salesRows, true);
  } else if (repUi.tab === 'artists') {
    const topKpis = [
      [m.artists, 'Com venda no recorte'],
      [m.scheduled, 'Pela data do Show'],
      [m.cache, m.cache.coverage],
      [m.bruto, m.bruto.coverage],
    ];
    const byArtist = new Map();
    for (const s of model.soldActive) {
      if (!byArtist.has(s.artist)) byArtist.set(s.artist, []);
      byArtist.get(s.artist).push(s);
    }
    const artistRows = [...byArtist.entries()].map(([artist, ss]) => {
      const kCache = ss.filter((s) => s.cache != null);
      const kGross = ss.filter((s) => s.gross != null);
      const vol = kGross.reduce((acc, s) => acc + s.gross, 0n);
      const avgCache = kCache.length ? kCache.reduce((a, s) => a + s.cache, 0n) / BigInt(kCache.length) : null;
      const avgGross = kGross.length ? vol / BigInt(kGross.length) : null;
      const closedN = ss.filter((s) => s.closed).length;
      return {
        v: vol,
        d: ss[0]?.saleDate,
        s: ss[0],
        name: artist,
        cells: [
          artist,
          String(ss.length) + ' (' + closedN + ' fech.)',
          formatMoneyBig(kGross.length ? vol : null),
          formatMoneyBig(avgCache) + ' · ' + kCache.length + '/' + ss.length,
          formatMoneyBig(avgGross) + ' · ' + kGross.length + '/' + ss.length,
        ],
        source: {
          ...m.sold,
          title: artist + ' · Apresentações vigentes',
          entries: ss.map((s) => ({ s, v: s.gross, d: s.saleDate, kind: 'Apresentação vigente', extra: s.team })),
        },
      };
    });

    bodyHtml =
      kpiList(topKpis) +
      renderEvolutionChart(projection, repUi, model, priorModel, activeKey, compareRange) +
      renderDistribution(projection, repUi, model, activeKey) +
      renderPaginatedTable(
        repUi,
        'Desempenho por artista',
        ['Artista', 'Shows (fechados)', 'Volume atribuído', 'Ticket cachê', 'Ticket bruto'],
        artistRows,
        true,
      ) +
      renderPanel(
        'Bases de cálculo e cobertura',
        'Médias nunca somam médias nem imputam zero para valores desconhecidos.',
        renderBreakdown([m.cache, m.bruto, m.scheduled, m.closedShows]),
      );
  } else if (repUi.tab === 'finance') {
    const topKpis =
      vm === 'artist'
        ? [
            [m.sharesClosed, 'Demonstrativos fechados'],
            [m.sharesPaid, 'Repasses recebidos'],
            [m.sharesProvisional, 'Shows em andamento (provisório)'],
            [m.closedShows, 'Shows fechados'],
          ]
        : vm === 'team' || Boolean(projection.ctx?.isExternalCtx)
          ? [
              [m.extReceipts, 'Entradas na equipe'],
              [m.rep, 'Repasses entre equipes'],
              [m.planFuture, 'Horizonte futuro'],
              [m.taxPaid, 'Taxa confirmada Nine'],
            ]
          : [
              [m.nineReceipts, 'Custódia Nine (não é receita própria)'],
              [m.rep, 'Repasses realizados'],
              [m.feePaid, 'Fee acertado'],
              [m.taxPaid, 'Taxas recebidas'],
              [m.planFuture, 'Previsão futura total'],
            ];

    const receiptRows = m.clientReceipts.entries.map((e) => ({
      v: e.v,
      d: e.d,
      s: e.s,
      name: (e.s?.artist || '') + ' · ' + (e.s?.title || ''),
      sub: e.extra,
      cells: [
        (e.s?.artist || '') + ' · ' + (e.s?.title || ''),
        e.d ? formatDate(e.d) : 'Sem data',
        e.extra,
        formatMoneyBig(e.v),
      ],
      source: { ...m.clientReceipts, title: 'Recebimento · ' + (e.s?.title || ''), entries: [e] },
    }));

    bodyHtml =
      kpiList(topKpis) +
      renderEvolutionChart(projection, repUi, model, priorModel, activeKey, compareRange) +
      renderDistribution(projection, repUi, model, activeKey) +
      (vm === 'artist'
        ? renderPanel(
            'Resultado da carreira (definitivo vs provisório)',
            'Shows em andamento exibem prévia provisória — somente Shows fechados possuem demonstrativo definitivo.',
            renderBreakdown([m.sharesClosed, m.sharesPaid, m.sharesProvisional]),
          )
        : '<div class="ux04-grid">' +
          renderPanel(
            'Fee Nine Shows e Taxas de equipes',
            'Posição vigente hoje para a coorte comercial e fatos efetivos no período.',
            renderBreakdown([
              ...(vm !== 'team' && !projection.ctx?.isExternalCtx ? [m.feePaid, m.feeDue, m.feeOpen] : []),
              m.taxPaid,
              m.taxDue,
              m.taxDeclared,
              m.taxNotLocated,
              m.taxExcess,
              m.taxOpen,
            ]),
          ) +
          renderPanel(
            'Previsão futura, recebimentos, comissões e repasses',
            'Horizonte futuro preservado (UX4-Q04) sem misturar previsão, caixa e repasse.',
            renderBreakdown([
              m.plan,
              m.planFuture,
              m.unknownPlan,
              m.clientReceipts,
              ...(vm !== 'team' && !projection.ctx?.isExternalCtx ? [m.nineReceipts] : []),
              m.extReceipts,
              ...(vm !== 'team' && !projection.ctx?.isExternalCtx && (m.unknownHolderReceipts?.entries?.length ?? 0) > 0 ? [m.unknownHolderReceipts] : []),
              m.rep,
              m.transitPending,
              m.commEstimated,
              m.commDue,
              m.commPaid,
              m.refunds,
              m.sharesClosed,
              m.sharesProvisional,
            ]),
          ) +
          '</div>' +
          renderPaginatedTable(repUi, 'Recebimentos dos contratantes', ['Show', 'Data', 'Titular / custódia', 'Valor'], receiptRows, true)) +
      '<p class="note">Saldos pendentes refletem a <strong>posição vigente hoje para a coorte selecionada</strong> — não representam saldo bancário histórico nem lucro empresarial.</p>';
  } else {
    // Tab: Custos e distribuição
    const topKpis = [
      [m.expensesPaid, 'Pagamentos reais'],
      [m.expensesDue, 'Saldo a pagar vigente'],
      [m.sharesPaid, 'Carreira paga'],
      [m.beneficiaries, 'Identidades distintas'],
    ];
    const benRows = model.beneficiaryRows.map((b) => {
      const hasPaid = b.paidEntries?.length > 0;
      return {
        v: b.totalPaid,
        d: b.entries[0]?.d || '',
        s: b.entries[0]?.s,
        name: b.name,
        cells: [
          b.name,
          formatMoneyBig(b.expensesPaid),
          formatMoneyBig(b.commissionsPaid),
          formatMoneyBig(b.sharesPaid),
          formatMoneyBig(b.totalPaid),
          formatMoneyBig(b.totalDue),
        ],
        source: {
          ...m.expensesPaid,
          status: 'ok',
          coverage:
            hasPaid && b.totalDue > 0n
              ? 'Saldo contratual em aberto separado (não somado aos pagamentos): ' + formatMoneyBig(b.totalDue)
              : !hasPaid && b.totalDue > 0n
                ? 'R$ 0,00 pagos até o momento · saldo em aberto exibido abaixo'
                : '',
          title: hasPaid
            ? b.name + ' · Pagamentos efetivos'
            : b.name + ' · Obrigações em aberto (sem pagamento efetivo)',
          entries: hasPaid ? b.paidEntries : b.dueEntries,
          value: hasPaid ? b.totalPaid : b.totalDue,
        },
      };
    });

    // Group expenses by existing free-text description (exclude synthetic unobserved-external placeholders!)
    const byDesc = new Map();
    for (const e of m.expensesPaid.entries) {
      if (e.v == null) continue;
      const k = e.description || 'Sem descrição';
      if (!byDesc.has(k)) byDesc.set(k, []);
      byDesc.get(k).push(e);
    }
    const descSpecs = [...byDesc.entries()]
      .map(([desc, entries]) => ({
        ...m.expensesPaid,
        title: desc,
        entries,
        value: entries.reduce((acc, e) => acc + BigInt(e.v ?? 0n), 0n),
        coverage: entries.length + ' lançamento(s)',
      }))
      .sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0));

    bodyHtml =
      kpiList(topKpis) +
      renderEvolutionChart(projection, repUi, model, priorModel, activeKey, compareRange) +
      renderDistribution(projection, repUi, model, activeKey) +
      renderPaginatedTable(
        repUi,
        'Pagamentos por beneficiário (prestação anual / recorte)',
        ['Beneficiário', 'Despesas', 'Comissões', 'Carreira', 'Total pago', 'Total devido'],
        benRows,
        true,
      ) +
      renderPanel(
        'Despesas por descrição existente',
        'Agrupamento das descrições já registradas, sem exigir nova classificação obrigatória (D06.5).',
        descSpecs.length ? renderBreakdown(descSpecs) : '<p class="empty">Nenhuma despesa paga neste recorte.</p>',
      ) +
      '<p class="note">Cobertura externa parcial: despesas de equipes externas sem gestão Nine podem não constar neste ambiente e nunca são presumidas como zero.</p>';
  }

  return '<div class="ux04-wrap" data-reports-root>' + headHtml + tabsHtml + filtersHtml + bodyHtml + '</div>';
}

/**
 * Interactive Composition & Origin Modal (faithful to UX-04 R3 + drill-down to canonical record!).
 */
export function openReportSourceModal(trigger, sourceSpec, state, actor, ui, onNavigateToRecord) {
  if (!sourceSpec) return;
  let openedSpec = sourceSpec;
  const trail = [];
  let local = { q: '', city: 'all', venue: 'all', artist: 'all', order: 'desc', group: 'none', page: 0 };
  let originEntry = null;

  const dialog = openOverlay(
    trigger,
    'r1-modal ux04-modal',
    'ux04-modal-title',
    '<div data-ux04-modal-body></div>',
  );
  const container = dialog.querySelector('[data-ux04-modal-body]');

  const filterEntries = (sp) => {
    const entries = (sp.entries ?? []).filter((e) => {
      if (local.city !== 'all' && e.s?.city !== local.city) return false;
      if (local.venue !== 'all' && e.s?.venue !== local.venue) return false;
      if (local.artist !== 'all' && e.s?.artist !== local.artist) return false;
      if (local.q) {
        const q = norm(local.q);
        const hay = norm([e.s?.title, e.s?.artist, e.s?.city, e.s?.venue, e.kind, e.extra].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const known = entries.filter((e) => e.v != null);
    let val = null;
    if (sp.type === 'count') val = BigInt(entries.length);
    else if (sp.type === 'distinct') val = BigInt(new Set(entries.map((e) => e.distinctKey ?? e.extra)).size);
    else if (sp.type === 'pct') {
      const conf = entries.filter((e) => e.v === 1n).length;
      val = entries.length ? BigInt(Math.round((conf * 1000) / entries.length)) : null;
    } else if (sp.type === 'avg') {
      val = known.length ? known.reduce((a, e) => a + BigInt(e.v), 0n) / BigInt(known.length) : null;
    } else {
      val = entries.length && !known.length ? null : known.reduce((a, e) => a + BigInt(e.v), 0n);
    }
    return {
      ...sp,
      entries,
      value: val,
      status: !sp.applicable ? 'na' : val == null ? 'unknown' : known.length < entries.length ? 'partial' : 'ok',
    };
  };

  const triggerDownload = (filename, content) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderModal = () => {
    if (originEntry) {
      const s = originEntry.s;
      const isCount = openedSpec.type === 'count' || openedSpec.type === 'distinct';
      container.innerHTML =
        '<div class="row" style="margin-bottom:10px">' +
        '<button type="button" class="small" data-modal-action="back-list">‹ Voltar à composição</button>' +
        '<button type="button" class="small" data-action="close-overlay">Fechar</button></div>' +
        '<div class="eyebrow">FICHA DE ORIGEM</div>' +
        '<h2 id="ux04-modal-title">' + esc((s?.artist || '') + ' · ' + (s?.title || '')) + '</h2>' +
        '<p class="subtitle">' + esc([s?.team, s?.city, s?.venue].filter(Boolean).join(' · ')) + '</p>' +
        '<div class="ux04-origin-detail">' +
        '<div class="row"><span>Data da confirmação</span><b>' + esc(s?.saleDate ? formatDate(s.saleDate) : 'Sem data') + '</b></div>' +
        '<div class="row"><span>Data do Show</span><b>' + esc(s?.showDate ? formatDate(s.showDate) : 'Sem data') + '</b></div>' +
        '<div class="row"><span>Bruto atribuído</span><b>' + esc(formatMoneyBig(s?.gross)) + '</b></div>' +
        '<div class="row"><span>Cachê original</span><b>' + esc(formatMoneyBig(s?.cache)) + '</b></div>' +
        '</div>' +
        '<div class="ux04-source-total"><div><small>' +
        esc(originEntry.kind + ' · ' + (originEntry.d ? formatDate(originEntry.d) : 'Sem data')) +
        '</small><strong>' +
        esc(isCount ? '1 registro' : openedSpec.type === 'pct' ? (originEntry.v === 1n ? 'Confirmada' : 'Não confirmada') : formatMoneyBig(originEntry.v)) +
        '</strong><small>' +
        esc(originEntry.extra || '') +
        '</small></div>' +
        (s?.routeHash
          ? '<button type="button" class="primary small" data-modal-action="go-origin" data-hash="' + esc(s.routeHash) + '">Abrir ficha canônica ›</button>'
          : '') +
        '</div>' +
        '<p class="note">Ao abrir a ficha canônica e voltar para Relatórios, seus filtros e indicador selecionado permanecem preservados.</p>';
      return;
    }

    const a = openedSpec;
    const f = filterEntries(a);
    const isCount = a.type === 'count' || a.type === 'distinct';
    const isAvgOrPct = a.type === 'avg' || a.type === 'pct';
    const allShows = (a.entries ?? []).map((e) => e.s).filter(Boolean);
    const uniq = (k) => [...new Set(allShows.map((s) => s[k]).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    const cities = uniq('city');
    const venues = [...new Set(allShows.filter((s) => local.city === 'all' || s.city === local.city).map((s) => s.venue).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    const artists = uniq('artist');

    const grouped = local.group === 'none' ? null : groupMetricSpec(f, local.group);
    const sorted = grouped
      ? sortRecords(
          grouped.map((g) => ({
            v: g.spec.value,
            d: g.spec.entries[0]?.d || '',
            s: g.spec.entries[0]?.s,
            name: g.name,
            groupObj: g,
          })),
          local.order,
        )
      : sortRecords(f.entries, local.order);

    const n = sorted.length;
    const pageSize = 12;
    local.page = Math.min(local.page, Math.max(0, Math.ceil(n / pageSize) - 1));
    const slice = sorted.slice(local.page * pageSize, (local.page + 1) * pageSize);

    const avgOrPctMeta =
      a.type === 'avg'
        ? '<small>Numerador: ' + esc(formatMoneyBig(a.numerator)) + ' ÷ Denominador: ' + esc(String(a.denominator ?? 0)) + ' apresentações com base conhecida (média não aditiva).</small>'
        : a.type === 'pct'
          ? '<small>Numerador: ' + esc(String(a.numerator ?? 0)) + ' confirmadas ÷ Denominador: ' + esc(String(a.denominator ?? 0)) + ' negociações encerradas.</small>'
          : '';

    const rowsHtml = slice.length
      ? slice
          .map((item, idx) => {
            if (grouped) {
              const g = item.groupObj;
              return (
                '<button type="button" class="ux04-sourcerow" data-modal-action="drill-group" data-idx="' +
                (local.page * pageSize + idx) +
                '"><span><b>' +
                esc(g.name) +
                '</b><small>' +
                g.spec.entries.length +
                ' registros</small></span><b>' +
                esc(formatMetricValue(g.spec)) +
                '</b><span class="ux04-arrow" aria-hidden="true">›</span></button>'
              );
            }
            const origIdx = a.entries.indexOf(item);
            return (
              '<button type="button" class="ux04-sourcerow" data-modal-action="open-origin" data-idx="' +
              origIdx +
              '"><span><b>' +
              esc((item.s?.artist || '') + ' · ' + (item.s?.title || '')) +
              '</b><small>' +
              esc([item.s?.city, item.s?.venue].filter(Boolean).join(' · ')) +
              '</small><small>' +
              esc((item.d ? formatDate(item.d) : 'Sem data') + ' · ' + item.kind + (item.extra ? ' · ' + item.extra : '')) +
              '</small></span><b>' +
              esc(
                isCount
                  ? '1 registro'
                  : a.type === 'pct'
                    ? item.v === 1n
                      ? 'Confirmada'
                      : 'Não confirmada'
                    : formatMoneyBig(item.v),
              ) +
              '</b><span class="ux04-arrow" aria-hidden="true">›</span></button>'
            );
          })
          .join('')
      : '<p class="empty">Nenhum registro com estes filtros locais.</p>';

    const groupOpts = [
      ['none', 'Por registro'],
      ...Object.entries(GROUP_NAMES).filter(([k]) => activeRegistry.viewMode === 'institutional' || k !== 'seller'),
    ];

    container.innerHTML =
      '<div class="row"><div><div class="eyebrow">ORIGEM DO INDICADOR</div><h2 id="ux04-modal-title">' +
      esc(a.title) +
      '</h2></div><button type="button" class="small" data-action="close-overlay">Fechar</button></div>' +
      (trail.length
        ? '<button type="button" class="small" style="margin-top:8px" data-modal-action="back-group">‹ Voltar ao agrupamento</button>'
        : '') +
      '<p class="subtitle">' +
      esc(activeRegistry.scopeText) +
      '</p>' +
      '<div class="ux04-source-total"><div><small>' +
      (isAvgOrPct ? 'Valor calculado do indicador' : 'Total original do indicador') +
      '</small><strong>' +
      esc(formatMetricValue(a)) +
      '</strong><small>' +
      a.entries.length +
      ' registros · ' +
      a.entries.filter((e) => e.v == null).length +
      ' sem base</small>' +
      avgOrPctMeta +
      '</div><button type="button" class="small" data-modal-action="export-all">Exportar composição CSV</button></div>' +
      '<p class="note">' +
      esc(a.rule + (a.coverage ? ' · ' + a.coverage : '')) +
      '</p>' +
      '<div class="ux04-sourcefilters">' +
      '<label class="ux04-wide">Buscar na composição<input data-local-filter="q" value="' + esc(local.q) + '" placeholder="Show, artista, cidade, local…"></label>' +
      '<label>Ordenar<select data-local-filter="order">' + optsHtml(ORDER_OPTIONS, local.order) + '</select></label>' +
      '<label>Agrupar<select data-local-filter="group">' + optsHtml(groupOpts, local.group) + '</select></label>' +
      '<label>Cidade<select data-local-filter="city">' + optsHtml([['all', 'Todas'], ...cities.map((c) => [c, c])], local.city) + '</select></label>' +
      '<label>Estabelecimento<select data-local-filter="venue">' + optsHtml([['all', 'Todos'], ...venues.map((v) => [v, v])], local.venue) + '</select></label>' +
      '<label>Artista<select data-local-filter="artist">' + optsHtml([['all', 'Todos'], ...artists.map((ar) => [ar, ar])], local.artist) + '</select></label>' +
      '</div>' +
      '<div class="ux04-subtotal"><div><small>Resultado dos filtros locais</small><b>' +
      esc(formatMetricValue(f)) +
      '</b> · ' +
      f.entries.length +
      ' registros</div><button type="button" class="small" data-modal-action="export-filtered">Exportar filtrados</button></div>' +
      '<div class="ux04-sourcerows">' +
      rowsHtml +
      '</div>' +
      '<div class="ux04-pages"><small>' +
      (n ? local.page * pageSize + 1 : 0) +
      '–' +
      Math.min(n, (local.page + 1) * pageSize) +
      ' de ' +
      n +
      '</small><div><button type="button" class="small" ' +
      (local.page === 0 ? 'disabled ' : '') +
      'data-modal-action="page" data-page="' +
      (local.page - 1) +
      '">‹</button> <small>Página ' +
      (local.page + 1) +
      ' de ' +
      Math.max(1, Math.ceil(n / pageSize)) +
      '</small> <button type="button" class="small" ' +
      ((local.page + 1) * pageSize >= n ? 'disabled ' : '') +
      'data-modal-action="page" data-page="' +
      (local.page + 1) +
      '">›</button></div></div>';

    // Store current grouped list for drill-down clicks
    container._sortedGroups = grouped ? sorted : null;
  };

  container.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-local-filter]');
    if (!el) return;
    const key = el.dataset.localFilter;
    local[key] = el.value;
    local.page = 0;
    if (key === 'city') local.venue = 'all';
    renderModal();
  });

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-modal-action]');
    if (!btn) return;
    const act = btn.dataset.modalAction;
    if (act === 'open-origin') {
      originEntry = openedSpec.entries[Number(btn.dataset.idx)] || null;
      renderModal();
    } else if (act === 'back-list') {
      originEntry = null;
      renderModal();
    } else if (act === 'drill-group') {
      const g = container._sortedGroups?.[Number(btn.dataset.idx)]?.groupObj;
      if (g) {
        trail.push({ openedSpec, local: { ...local } });
        openedSpec = g.spec;
        local = { q: '', city: 'all', venue: 'all', artist: 'all', order: local.order, group: 'none', page: 0 };
        renderModal();
      }
    } else if (act === 'back-group') {
      const prev = trail.pop();
      if (prev) {
        openedSpec = prev.openedSpec;
        local = prev.local;
        renderModal();
      }
    } else if (act === 'page') {
      local.page = Math.max(0, Number(btn.dataset.page || 0));
      renderModal();
    } else if (act === 'export-all') {
      triggerDownload(
        'nine-relatorios-composicao.csv',
        buildMetricCompositionCsv(openedSpec, activeRegistry.scopeText, activeRegistry.allowAgreementIds),
      );
    } else if (act === 'export-filtered') {
      triggerDownload(
        'nine-relatorios-filtrados.csv',
        buildMetricCompositionCsv(filterEntries(openedSpec), activeRegistry.scopeText, activeRegistry.allowAgreementIds),
      );
    } else if (act === 'go-origin') {
      const targetHash = btn.dataset.hash;
      dialog.close();
      if (targetHash && typeof onNavigateToRecord === 'function') {
        onNavigateToRecord(targetHash);
      }
    }
  });

  renderModal();
}

export function exportActiveReportTableCsv() {
  const { headers, rows } = getReportTableExport();
  if (!headers.length) return;
  const csv = buildCsvContent(headers, rows);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'nine-relatorios-tabela.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { setCommercialRankingSharing };
