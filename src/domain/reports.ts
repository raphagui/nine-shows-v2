import { addCivilDays, formatCents, isCivilDate } from './commercial';
import { canonicalCityKey, formatCityLabel, matchesCityFilter, matchesRegionFilter } from './geo';

// D07.4 · uma mesma base para o ticket e o ranking, sem importar termos de outro livro.
export function reportCache(
  show: { pricingComposition: string | null; feeCents: bigint | null },
  gross: bigint | null,
  terms?: { compositionMode: string | null; baseFeeCents: bigint | null } | null,
): bigint | null {
  const composition = terms?.compositionMode ?? show.pricingComposition;
  if (composition === 'FEE' || composition === 'CLIENT_LOGISTICS') return gross;
  if (terms?.compositionMode) return terms.baseFeeCents;
  return composition === 'BREAKDOWN' || gross !== null ? show.feeCents : null;
}

export type ReportViewMode = 'admin' | 'team' | 'seller' | 'artist' | 'producer';
export type ReportScopeFilter = 'full' | 'all' | 'external_intermediated' | 'external_accompanied' | 'own';
export type ReportTab = 'overview' | 'commercial' | 'artists' | 'finance' | 'costs' | 'commissions';
export type ReportPeriodPreset = 'this_month' | 'last_month' | 'quarter' | 'year' | 'all' | 'custom';
export type ReportCompareMode = 'none' | 'prev' | 'yoy';
export type ReportRankMetric = 'cache' | 'count' | 'gross';
export type MetricStatus = 'ok' | 'partial' | 'unknown' | 'na';
export type MetricValueType = 'sum' | 'count' | 'distinct' | 'avg' | 'rate';
export type MetricDateBasis = 'flow' | 'cohort_position';
export type DeltaTone = 'up' | 'down' | 'neutral';

export type ReportDealInput = {
  id: string;
  teamId: string;
  teamName: string;
  commercialOrigin: 'NINE' | 'EXTERNAL_TEAM';
  ownerPersonId: string;
  ownerName: string;
  createdByPersonId: string;
  clientId: string;
  clientName: string;
  priceMode: 'PACKAGE' | 'INDIVIDUAL';
  dealTotalCents: bigint | null;
  datedInstallmentsTotalCents: bigint;
  allCanceled: boolean;
  hasAnyConfirmed: boolean;
  saleDate: string | null;
  shows: ReportShowInput[];
};

export type ReportShowInput = {
  id: string;
  dealId: string;
  dealTeamId: string;
  dealTeamName: string;
  artistId: string;
  artistName: string;
  artistTeamId: string | null;
  artistTeamName: string;
  financeTeamId: string | null;
  financeTeamName: string;
  productionTeamId: string | null;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  isNineManagedFinance: boolean;
  ownerPersonId: string;
  ownerName: string;
  clientId: string;
  clientName: string;
  venueId: string | null;
  venueName: string;
  city: string;
  uf: string;
  country?: string;
  title: string;
  priceMode: 'PACKAGE' | 'INDIVIDUAL';
  showCountInDeal: number;
  dealTotalCents: bigint | null;
  effectivePhase: 'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';
  confirmed: boolean;
  confirmedEver: boolean;
  saleDate: string | null;
  showDate: string | null;
  canceledDate: string | null;
  outcomeDate: string | null;
  grossCents: bigint | null;
  baseCacheCents: bigint | null;
  logisticsBudgetCents: bigint | null;
  /** Fee Nine Shows (só quando Nine gere ou existe lançamento histórico real) */
  feeDueCents: bigint | null;
  feeOpenCents: bigint | null;
  feeKnown: boolean;
  /** Taxa de equipe externa (summary) */
  taxDueCents: bigint | null;
  taxOpenCents: bigint | null;
  taxDeclaredCents: bigint;
  taxConfirmedCents: bigint;
  taxNotLocatedCents: bigint;
  taxExcessCents: bigint;
  /** Comissões: linhas canônicas por credor/destinatário */
  commissionEstimatedCents: bigint | null;
  commissionDueCents: bigint | null;
  commissionOpenCents: bigint | null;
  commissionCreditorPersonId: string | null;
  commissionCreditorName: string | null;
  /** Custos e carreira (escopo já filtrado pelo servidor!) */
  costsKnown: boolean;
  expensesDueCents: bigint | null;
  careerKnown: boolean;
  sharesProvisionalCents: bigint | null;
  /** Fechamento vigente (v1/v2 congelado) */
  closedDate: string | null;
  closedVersion: number | null;
  closedReviewOpen: boolean;
  closedSharesCents: bigint | null;
  closedCareerRows: Array<{ personId: string; name: string; amountCents: bigint }>;
  closedDocumentId: string | null;
  /** RF-04 negativo legítimo + cobertura */
  resultCents: bigint | null;
  coveredTotalCents: bigint;
  /** Trânsito pendente de repasse */
  pendingInboundTransferCents: bigint;
  pendingOutboundTransferCents: bigint;
  /** Visibilidade controlada pelo servidor */
  canOpenCommercial: boolean;
  canOpenProduction: boolean;
  canOpenFinance: boolean;
};

export type ReportReceiptFact = {
  id: string;
  dealId: string;
  showId: string | null;
  showTitle: string;
  artistId: string | null;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  country?: string;
  venueId: string | null;
  venueName: string;
  teamId: string;
  teamName: string;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  kind: 'RECEIPT' | 'REFUND' | 'FINE_RECEIVED' | 'FINE_PAID';
  amountCents: bigint;
  date: string;
  book: 'INTERNAL' | 'EXTERNAL' | 'UNKNOWN';
  holderTeamId: string | null;
  holderLabel: string;
  unattributed: boolean;
  unattributedAmountCents: bigint;
};

export type ReportInstallmentFact = {
  id: string;
  dealId: string;
  showId: string | null;
  showTitle: string;
  artistId: string | null;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  venueId: string | null;
  venueName: string;
  teamId: string;
  teamName: string;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  dueDate: string | null;
  amountCents: bigint | null;
  allCanceled: boolean;
};

export type ReportTransferFact = {
  id: string;
  dealId: string;
  showId: string;
  showTitle: string;
  artistId: string;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  venueId: string | null;
  venueName: string;
  fromTeamId: string;
  fromTeamName: string;
  toTeamId: string;
  toTeamName: string;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  amountCents: bigint;
  date: string;
};

export type ReportObligationPaymentFact = {
  id: string;
  showId: string;
  showTitle: string;
  artistId: string;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  venueId: string | null;
  venueName: string;
  teamId: string;
  teamName: string;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  kind: 'FEE' | 'COMMISSION' | 'CAREER_SHARE';
  date: string;
  amountCents: bigint;
  coverageKind: 'NONE' | 'COMPANY_ABSORPTION' | 'THIRD_PARTY_ADVANCE';
  coverageCents: bigint;
  payeeKey: string;
  payeeName: string;
  payeePersonId: string | null;
  creditorPersonId: string | null;
  creditorName: string | null;
  isOwnFeeSettlement: boolean;
};

export type ReportTeamFeeEntryFact = {
  id: string;
  showId: string;
  showTitle: string;
  artistId: string;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  venueId: string | null;
  venueName: string;
  debtorTeamId: string | null;
  debtorTeamName: string;
  kind: 'DECLARATION' | 'RECEIPT' | 'EXCESS';
  status: 'PENDING' | 'CONFIRMED' | 'NOT_LOCATED';
  amountCents: bigint;
  date: string;
};

export type ReportCostPaymentFact = {
  id: string;
  showId: string;
  showTitle: string;
  artistId: string;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  venueId: string | null;
  venueName: string;
  teamId: string;
  teamName: string;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  description: string;
  nature: string;
  date: string;
  amountCents: bigint;
  payeeKey: string;
  payeeName: string;
  payeePersonId: string | null;
  divergent: boolean;
};

export type ReportCostOpenFact = {
  entryId: string;
  showId: string;
  showTitle: string;
  artistId: string;
  artistName: string;
  ownerPersonId: string;
  ownerName: string;
  uf: string;
  city: string;
  venueId: string | null;
  venueName: string;
  teamId: string;
  teamName: string;
  isFullNineArtist: boolean;
  isNineSold: boolean;
  description: string;
  nature: string;
  balanceCents: bigint;
  payeeKey: string;
  payeeName: string;
  payeePersonId: string | null;
};

export type ReportRankingSellerFact = {
  sellerPersonId: string;
  sellerName: string;
  scopeKind: 'full' | 'external_intermediated' | 'external_accompanied';
  teamId: string;
  saleDate: string;
  uf: string;
  city: string;
  country?: string;
  venueId: string | null;
  artistId: string;
  artistName: string;
  cacheCents: bigint | null;
  grossCents: bigint | null;
};

export type ReportOwnCommissionRow = {
  showId: string;
  showTitle: string;
  artistName: string;
  teamId: string;
  teamName: string;
  saleDate: string | null;
  showDate: string | null;
  phase: string;
  roleKind: 'CREDITOR' | 'PAYEE';
  estimatedCents: bigint | null;
  dueCents: bigint | null;
  paidCents: bigint;
  openCents: bigint | null;
  lastPaidDate: string | null;
  canOpenFinance: boolean;
  revokedTeam: boolean;
};

export type ReportEntry = {
  id: string;
  showId: string | null;
  dealId: string | null;
  label: string;
  sublabel: string;
  date: string | null;
  kind: string;
  amountCents: bigint | null;
  unitCount: number | null;
  groupKey: string;
  artistId: string | null;
  artistName: string;
  sellerName: string | null;
  teamName: string;
  uf: string;
  city: string;
  country?: string;
  venueName: string;
  href: string | null;
};

export type ReportSeriesPoint = {
  month: string;
  label: string;
  valueCents: bigint | null;
  valueCount: number;
  knownCount: number;
  totalCount: number;
  status: MetricStatus;
  prevValueCents: bigint | null;
  prevValueCount: number | null;
};

export type ReportDistItem = {
  key: string;
  label: string;
  valueCents: bigint | null;
  valueCount: number;
  sharePercentUnits: bigint | null;
  knownCount: number;
  totalCount: number;
  status: MetricStatus;
};

export type ReportMetricDelta = {
  prevDisplay: string;
  diffDisplay: string;
  percentDisplay: string | null;
  tone: DeltaTone;
};

export type ReportMetricSpec = {
  id: string;
  catalogId: string;
  label: string;
  shortLabel: string;
  description: string;
  unit: 'BRL' | 'COUNT' | 'PERCENT';
  type: MetricValueType;
  dateBasis: MetricDateBasis;
  status: MetricStatus;
  valueCents: bigint | null;
  valueCount: number | null;
  valuePercentUnits: bigint | null;
  numerator: bigint | number | null;
  denominator: bigint | number | null;
  knownCount: number;
  totalCount: number;
  coverageLabel: string;
  neutralDelta: boolean;
  entries: ReportEntry[];
  delta: ReportMetricDelta | null;
};

export type ReportFiltersInput = {
  view: ReportViewMode;
  scope: ReportScopeFilter;
  period: ReportPeriodPreset;
  from: string | null;
  to: string | null;
  compare: ReportCompareMode;
  tab: ReportTab;
  metric: string | null;
  artistId: string | null;
  sellerId: string | null;
  teamId: string | null;
  uf: string | null;
  city: string | null;
  venueId: string | null;
  q: string;
  groupBy: 'artist' | 'seller' | 'city' | 'uf' | 'venue' | 'team' | 'beneficiary';
  rankMetric: ReportRankMetric;
  today: string;
};

export type ReportCatalogEntry = {
  id: string;
  key: string;
  label: string;
  unit: string;
  dateBasis: MetricDateBasis;
  source: string;
  proposal: boolean;
};

export const REPORT_METRIC_CATALOG: readonly ReportCatalogEntry[] = [
  { id: 'M01', key: 'sold', label: 'Vendido vigente', unit: 'BRL', dateBasis: 'flow', source: 'Deal/Show/CommercialEvidence', proposal: false },
  { id: 'M02', key: 'soldOriginal', label: 'Volume originalmente vendido', unit: 'BRL', dateBasis: 'flow', source: 'Deal/Show/CommercialEvidence', proposal: false },
  { id: 'M03', key: 'volume', label: 'Volume acompanhado', unit: 'BRL', dateBasis: 'flow', source: 'Deal/Show/CommercialEvidence', proposal: false },
  { id: 'M04', key: 'external', label: 'Vendas externas acompanhadas', unit: 'BRL', dateBasis: 'flow', source: 'Deal/Show/CommercialEvidence', proposal: false },
  { id: 'M05', key: 'count', label: 'Apresentações confirmadas', unit: 'COUNT', dateBasis: 'flow', source: 'Show/CommercialEvidence', proposal: false },
  { id: 'M06', key: 'countOwn', label: 'Apresentações vendidas pela Nine', unit: 'COUNT', dateBasis: 'flow', source: 'Show/CommercialEvidence', proposal: false },
  { id: 'M07', key: 'artists', label: 'Artistas com vendas', unit: 'COUNT', dateBasis: 'flow', source: 'Show/Artist', proposal: false },
  { id: 'M08', key: 'scheduled', label: 'Shows programados no período', unit: 'COUNT', dateBasis: 'flow', source: 'Show.commercialDate', proposal: false },
  { id: 'M09', key: 'closedShows', label: 'Shows fechados no período', unit: 'COUNT', dateBasis: 'flow', source: 'ShowFinancialClosure', proposal: false },
  { id: 'M10', key: 'cache', label: 'Ticket médio de cachê', unit: 'BRL', dateBasis: 'flow', source: 'ShowEconomicTerms/Show', proposal: false },
  { id: 'M11', key: 'bruto', label: 'Ticket médio bruto', unit: 'BRL', dateBasis: 'flow', source: 'DealShowPriceAttribution/Show', proposal: false },
  { id: 'M12', key: 'cancel', label: 'Cancelamentos da coorte de venda', unit: 'BRL', dateBasis: 'flow', source: 'Show/DealTermRevision', proposal: false },
  { id: 'M13', key: 'cancelEvents', label: 'Cancelamentos ocorridos no período', unit: 'BRL', dateBasis: 'flow', source: 'DealTermRevision(show.phase.changed)', proposal: false },
  { id: 'M14', key: 'conversion', label: 'Conversão de negociações cadastradas', unit: 'PERCENT', dateBasis: 'flow', source: 'Show/CommercialEvidence', proposal: true },
  { id: 'M15', key: 'openNegotiations', label: 'Negociações em aberto', unit: 'COUNT', dateBasis: 'cohort_position', source: 'Show(ACTIVE,!confirmed)', proposal: false },
  { id: 'M16', key: 'nineReceipts', label: 'Recebido do contratante · Nine', unit: 'BRL', dateBasis: 'flow', source: 'DealReceipt(INTERNAL)', proposal: false },
  { id: 'M17', key: 'extReceipts', label: 'Recebido · Equipe externa', unit: 'BRL', dateBasis: 'flow', source: 'DealReceipt(EXTERNAL)', proposal: false },
  { id: 'M18', key: 'clientReceipts', label: 'Recebido dos contratantes (todos titulares)', unit: 'BRL', dateBasis: 'flow', source: 'DealReceipt(RECEIPT)', proposal: false },
  { id: 'M19', key: 'refunds', label: 'Devoluções registradas', unit: 'BRL', dateBasis: 'flow', source: 'DealReceipt(REFUND)', proposal: false },
  { id: 'M20', key: 'plan', label: 'Previsão negociada', unit: 'BRL', dateBasis: 'flow', source: 'DealInstallment', proposal: false },
  { id: 'M21', key: 'unknownPlan', label: 'Saldo contratado sem previsão datada', unit: 'BRL', dateBasis: 'cohort_position', source: 'Deal/DealInstallment', proposal: false },
  { id: 'M22', key: 'rep', label: 'Repasses realizados entre equipes', unit: 'BRL', dateBasis: 'flow', source: 'DealTeamTransfer', proposal: false },
  { id: 'M23', key: 'transitPending', label: 'Saldo de terceiros em trânsito', unit: 'BRL', dateBasis: 'cohort_position', source: 'DealReceipt/DealTeamTransfer', proposal: false },
  { id: 'M24', key: 'feePaid', label: 'Fee Nine Shows (devido / acertado / pendente)', unit: 'BRL', dateBasis: 'flow', source: 'ShowObligationPayment(FEE)', proposal: false },
  { id: 'M25', key: 'taxPaid', label: 'Taxas de equipes (devida / declarada / confirmada)', unit: 'BRL', dateBasis: 'flow', source: 'ShowTeamFeeRule/Entry', proposal: false },
  { id: 'M26', key: 'commPaid', label: 'Comissões (prevista / devida / paga)', unit: 'BRL', dateBasis: 'flow', source: 'ShowObligationPayment(COMMISSION)', proposal: false },
  { id: 'M27', key: 'expensesPaid', label: 'Despesas e custos (pagos / a pagar)', unit: 'BRL', dateBasis: 'flow', source: 'ProductionEntry/Payment', proposal: false },
  { id: 'M28', key: 'sharesPaid', label: 'Resultado da carreira (pago / provisório / fechado)', unit: 'BRL', dateBasis: 'flow', source: 'ShowFinancialClosure/ObligationPayment', proposal: false },
  { id: 'M29', key: 'beneficiaries', label: 'Pagamentos por beneficiário', unit: 'COUNT', dateBasis: 'flow', source: 'ProductionPayment/ObligationPayment', proposal: false },
  { id: 'M30', key: 'recurrence', label: 'Recorrência e concentração Top 3', unit: 'PERCENT', dateBasis: 'cohort_position', source: 'Deal/Client/Venue', proposal: true },
  { id: 'M31', key: 'ranking', label: 'Ranking comercial (cachê atribuído / qtde)', unit: 'BRL', dateBasis: 'flow', source: 'Show/Deal.ownerPersonId', proposal: true },
  { id: 'M32', key: 'nineOwnSummary', label: 'Síntese remuneração própria Nine', unit: 'BRL', dateBasis: 'flow', source: 'M24 + M25', proposal: false },
];

export function roundDivHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError('Denominador inválido para divisão.');
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  const q = (abs + denominator / 2n) / denominator;
  return neg && q > 0n ? -q : q;
}

/** Retorna percentual em décimos de % (ex.: 667 = 66,7%) com arredondamento half-up exato em BigInt. */
export function percentTenthsHalfUp(numerator: bigint, denominator: bigint): bigint | null {
  if (denominator <= 0n) return null;
  return roundDivHalfUp(numerator * 1000n, denominator);
}

export function formatTenthsPercent(tenths: bigint | null): string {
  if (tenths === null) return 'Sem base';
  const neg = tenths < 0n;
  const abs = neg ? -tenths : tenths;
  const whole = abs / 10n;
  const frac = abs % 10n;
  return `${neg ? '-' : ''}${whole.toLocaleString('pt-BR')},${frac}%`;
}

export function formatMetricValue(spec: Pick<ReportMetricSpec, 'status' | 'unit' | 'valueCents' | 'valueCount' | 'valuePercentUnits'>): string {
  if (spec.status === 'na') return 'Não se aplica';
  if (spec.status === 'unknown') return 'Sem base';
  if (spec.unit === 'COUNT') return String(spec.valueCount ?? 0);
  if (spec.unit === 'PERCENT') return formatTenthsPercent(spec.valuePercentUnits);
  return formatCents(spec.valueCents, 'Sem base');
}

export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^[ \t]+/, '');
  const needsFormulaGuard =
    /^[=+\-@\t\r]/.test(raw) || /^[=+\-@]/.test(trimmedStart);
  const safe = needsFormulaGuard ? `'${raw}` : raw;
  if (/[;"\r\n,]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map(row => row.map(escapeCsvCell).join(';')),
  ];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function resolvePeriodRange(
  preset: ReportPeriodPreset,
  customFrom: string | null,
  customTo: string | null,
  today: string,
): { from: string | null; to: string | null; label: string } {
  const [yStr, mStr] = today.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (preset === 'all') return { from: null, to: null, label: 'Todo o período' };
  if (preset === 'this_month') {
    const end = formatYmd(y, m, lastDayOfMonth(y, m));
    return { from: formatYmd(y, m, 1), to: end, label: `${String(m).padStart(2, '0')}/${y}` };
  }
  if (preset === 'last_month') {
    const pm = m === 1 ? 12 : m - 1;
    const py = m === 1 ? y - 1 : y;
    return { from: formatYmd(py, pm, 1), to: formatYmd(py, pm, lastDayOfMonth(py, pm)), label: `${String(pm).padStart(2, '0')}/${py}` };
  }
  if (preset === 'quarter') {
    const qStart = Math.floor((m - 1) / 3) * 3 + 1;
    const qEnd = qStart + 2;
    return { from: formatYmd(y, qStart, 1), to: formatYmd(y, qEnd, lastDayOfMonth(y, qEnd)), label: `T${Math.floor((m - 1) / 3) + 1}/${y}` };
  }
  if (preset === 'year') {
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
  }
  const f = customFrom && isCivilDate(customFrom) ? customFrom : null;
  const t = customTo && isCivilDate(customTo) ? customTo : null;
  if (f && t && f > t) return { from: t, to: f, label: `${t} a ${f}` };
  return { from: f, to: t, label: f || t ? `${f ?? '...'} a ${t ?? '...'}` : 'Todo o período' };
}

export function resolveCompareRange(
  mode: ReportCompareMode,
  range: { from: string | null; to: string | null },
): { from: string | null; to: string | null } | null {
  if (mode === 'none' || !range.from || !range.to) return null;
  if (mode === 'yoy') {
    const shiftYear = (d: string) => {
      const [yy, mm, dd] = d.split('-').map(Number);
      const ny = yy - 1;
      const maxD = lastDayOfMonth(ny, mm);
      return formatYmd(ny, mm, Math.min(dd, maxD));
    };
    return { from: shiftYear(range.from), to: shiftYear(range.to) };
  }
  const dFrom = new Date(`${range.from}T12:00:00Z`);
  const dTo = new Date(`${range.to}T12:00:00Z`);
  const days = Math.max(1, Math.round((dTo.getTime() - dFrom.getTime()) / 86400000) + 1);
  return {
    from: addCivilDays(range.from, -days),
    to: addCivilDays(range.from, -1),
  };
}

function inRange(date: string | null, range: { from: string | null; to: string | null }): boolean {
  if (!date) return false;
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

function scopeMatches(
  scope: ReportScopeFilter,
  view: ReportViewMode,
  item: { isFullNineArtist: boolean; isNineSold: boolean },
): boolean {
  if (view !== 'admin' || scope === 'all' || scope === 'own') return true;
  if (scope === 'full') return item.isFullNineArtist;
  if (scope === 'external_intermediated') return !item.isFullNineArtist && item.isNineSold;
  if (scope === 'external_accompanied') return !item.isFullNineArtist && !item.isNineSold;
  return true;
}

function showMatchesFilters(show: ReportShowInput, f: ReportFiltersInput): boolean {
  if (!scopeMatches(f.scope, f.view, show)) return false;
  if (f.artistId && show.artistId !== f.artistId) return false;
  if (f.sellerId && show.ownerPersonId !== f.sellerId) return false;
  if (f.teamId && show.financeTeamId !== f.teamId && show.dealTeamId !== f.teamId && show.artistTeamId !== f.teamId) return false;
  if (f.uf && !matchesRegionFilter(show.uf, f.uf, show.country)) return false;
  if (f.city && !matchesCityFilter({ city: show.city, region: show.uf, country: show.country }, f.city)) return false;
  if (f.venueId && show.venueId !== f.venueId) return false;
  if (f.q) {
    const qNorm = normalizeText(f.q);
    const hay = normalizeText([show.title, show.artistName, show.clientName, show.venueName, show.city, show.uf, show.country, show.ownerName].join(' '));
    if (!hay.includes(qNorm)) return false;
  }
  return true;
}

function factMatchesFilters(
  item: {
    artistId: string | null;
    artistName: string;
    ownerPersonId: string;
    ownerName: string;
    uf: string;
    city: string;
    country?: string;
    venueId: string | null;
    venueName: string;
    teamId: string;
    showTitle: string;
    isFullNineArtist: boolean;
    isNineSold: boolean;
  },
  f: ReportFiltersInput,
): boolean {
  if (!scopeMatches(f.scope, f.view, item)) return false;
  if (f.artistId && item.artistId !== f.artistId) return false;
  if (f.sellerId && item.ownerPersonId !== f.sellerId) return false;
  if (f.teamId && item.teamId !== f.teamId) return false;
  if (f.uf && !matchesRegionFilter(item.uf, f.uf, item.country)) return false;
  if (f.city && !matchesCityFilter({ city: item.city, region: item.uf, country: item.country }, f.city)) return false;
  if (f.venueId && item.venueId !== f.venueId) return false;
  if (f.q) {
    const qNorm = normalizeText(f.q);
    const hay = normalizeText([item.showTitle, item.artistName, item.venueName, item.city, item.uf, item.country, item.ownerName].join(' '));
    if (!hay.includes(qNorm)) return false;
  }
  return true;
}

/**
 * Soma comercial exata para um conjunto de apresentações sem duplicar pacote global
 * e sem ratear pacote global parcialmente filtrado!
 */
function sumSalesWithoutDoubleCount(
  shows: readonly ReportShowInput[],
  dealById: Map<string, ReportDealInput>,
): { totalCents: bigint | null; knownCount: number; totalCount: number; status: MetricStatus; partialPackages: number } {
  if (!shows.length) {
    return { totalCents: 0n, knownCount: 0, totalCount: 0, status: 'ok', partialPackages: 0 };
  }
  const byDeal = new Map<string, ReportShowInput[]>();
  for (const s of [...shows].sort((a, b) => a.id.localeCompare(b.id))) {
    const arr = byDeal.get(s.dealId) ?? [];
    arr.push(s);
    byDeal.set(s.dealId, arr);
  }
  let total = 0n;
  let knownCount = 0;
  let partialPackages = 0;
  let hasUnknown = false;

  for (const [dealId, list] of byDeal.entries()) {
    const deal = dealById.get(dealId);
    const everyHasExplicitGross = list.every(s => s.grossCents !== null);
    if (everyHasExplicitGross) {
      for (const s of list) {
        total += s.grossCents!;
        knownCount += 1;
      }
      continue;
    }
    const isFullDeal =
      Boolean(deal) &&
      deal!.priceMode === 'PACKAGE' &&
      deal!.dealTotalCents !== null &&
      list.length === deal!.shows.length &&
      list.every(s => s.effectivePhase !== 'CANCELED');
    if (isFullDeal) {
      total += deal!.dealTotalCents!;
      knownCount += list.length;
      continue;
    }
    // Se parte do pacote tem valor individual conhecido, soma os conhecidos; demais ficam sem base
    let someKnown = false;
    for (const s of list) {
      if (s.grossCents !== null) {
        total += s.grossCents;
        knownCount += 1;
        someKnown = true;
      } else {
        hasUnknown = true;
      }
    }
    if (!someKnown && deal && deal.shows.length > 1) partialPackages += 1;
  }

  const status: MetricStatus =
    knownCount === 0 && shows.length > 0
      ? 'unknown'
      : hasUnknown || knownCount < shows.length
        ? 'partial'
        : 'ok';
  return {
    totalCents: knownCount === 0 ? null : total,
    knownCount,
    totalCount: shows.length,
    status,
    partialPackages,
  };
}

function makeSumMetric(
  id: string,
  catalogId: string,
  label: string,
  shortLabel: string,
  description: string,
  entries: ReportEntry[],
  opts?: { dateBasis?: MetricDateBasis; forceStatus?: MetricStatus; neutralDelta?: boolean; totalExpected?: number },
): ReportMetricSpec {
  const ordered = [...entries].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));
  const known = ordered.filter(e => e.amountCents !== null);
  const totalCount = opts?.totalExpected ?? ordered.length;
  const knownCount = known.length;
  let status: MetricStatus = opts?.forceStatus ?? 'ok';
  let valueCents: bigint | null = null;

  if (status === 'na') {
    valueCents = null;
  } else if (totalCount === 0) {
    status = opts?.forceStatus ?? 'ok';
    valueCents = status === 'unknown' ? null : 0n;
  } else if (knownCount === 0) {
    status = 'unknown';
    valueCents = null;
  } else {
    valueCents = known.reduce((acc, e) => acc + (e.amountCents ?? 0n), 0n);
    if (knownCount < totalCount) status = 'partial';
    else status = 'ok';
  }

  const coverageLabel =
    status === 'na'
      ? 'Não aplicável neste recorte'
      : status === 'unknown'
        ? totalCount > 0
          ? `0 de ${totalCount} com base conhecida`
          : 'Sem base neste recorte'
        : totalCount > 0 && knownCount < totalCount
          ? `${knownCount} de ${totalCount} com base conhecida`
          : `${totalCount} ${totalCount === 1 ? 'registro' : 'registros'}`;

  return {
    id,
    catalogId,
    label,
    shortLabel,
    description,
    unit: 'BRL',
    type: 'sum',
    dateBasis: opts?.dateBasis ?? 'flow',
    status,
    valueCents,
    valueCount: null,
    valuePercentUnits: null,
    numerator: valueCents,
    denominator: null,
    knownCount,
    totalCount,
    coverageLabel,
    neutralDelta: opts?.neutralDelta ?? false,
    entries: ordered,
    delta: null,
  };
}

function makeCountMetric(
  id: string,
  catalogId: string,
  label: string,
  shortLabel: string,
  description: string,
  entries: ReportEntry[],
  opts?: { distinct?: boolean; dateBasis?: MetricDateBasis; forceStatus?: MetricStatus; neutralDelta?: boolean },
): ReportMetricSpec {
  const ordered = [...entries].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));
  const status = opts?.forceStatus ?? 'ok';
  const count = status === 'na' ? null : opts?.distinct ? new Set(ordered.map(e => e.groupKey)).size : ordered.length;
  return {
    id,
    catalogId,
    label,
    shortLabel,
    description,
    unit: 'COUNT',
    type: opts?.distinct ? 'distinct' : 'count',
    dateBasis: opts?.dateBasis ?? 'flow',
    status,
    valueCents: null,
    valueCount: count,
    valuePercentUnits: null,
    numerator: count,
    denominator: null,
    knownCount: count ?? 0,
    totalCount: count ?? 0,
    coverageLabel: status === 'na' ? 'Não aplicável neste recorte' : `${ordered.length} ${ordered.length === 1 ? 'registro' : 'registros'}`,
    neutralDelta: opts?.neutralDelta ?? false,
    entries: ordered,
    delta: null,
  };
}

function makeAvgMetric(
  id: string,
  catalogId: string,
  label: string,
  shortLabel: string,
  description: string,
  entries: ReportEntry[],
  opts?: { forceStatus?: MetricStatus },
): ReportMetricSpec {
  const ordered = [...entries].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));
  if (opts?.forceStatus === 'na') {
    return {
      id, catalogId, label, shortLabel, description, unit: 'BRL', type: 'avg', dateBasis: 'flow',
      status: 'na', valueCents: null, valueCount: null, valuePercentUnits: null, numerator: null, denominator: null,
      knownCount: 0, totalCount: 0, coverageLabel: 'Não aplicável neste recorte', neutralDelta: false, entries: [], delta: null,
    };
  }
  const known = ordered.filter(e => e.amountCents !== null);
  const totalCount = ordered.length;
  const knownCount = known.length;
  if (!knownCount) {
    return {
      id, catalogId, label, shortLabel, description, unit: 'BRL', type: 'avg', dateBasis: 'flow',
      status: 'unknown', valueCents: null, valueCount: null, valuePercentUnits: null,
      numerator: 0n, denominator: 0n, knownCount: 0, totalCount,
      coverageLabel: totalCount ? `0 de ${totalCount} com base conhecida` : 'Sem base neste recorte',
      neutralDelta: false, entries: ordered, delta: null,
    };
  }
  const sum = known.reduce((acc, e) => acc + (e.amountCents ?? 0n), 0n);
  const avg = roundDivHalfUp(sum, BigInt(knownCount));
  const status: MetricStatus = knownCount < totalCount ? 'partial' : 'ok';
  return {
    id, catalogId, label, shortLabel, description, unit: 'BRL', type: 'avg', dateBasis: 'flow',
    status, valueCents: avg, valueCount: null, valuePercentUnits: null,
    numerator: sum, denominator: BigInt(knownCount), knownCount, totalCount,
    coverageLabel: `${knownCount} de ${totalCount} com base conhecida`,
    neutralDelta: false, entries: ordered, delta: null,
  };
}

function makeRateMetric(
  id: string,
  catalogId: string,
  label: string,
  shortLabel: string,
  description: string,
  numerator: number,
  denominator: number,
  entries: ReportEntry[],
  coverageLabel: string,
  forceStatus?: MetricStatus,
): ReportMetricSpec {
  if (forceStatus === 'na') {
    return {
      id, catalogId, label, shortLabel, description, unit: 'PERCENT', type: 'rate', dateBasis: 'flow',
      status: 'na', valueCents: null, valueCount: null, valuePercentUnits: null, numerator: null, denominator: null,
      knownCount: 0, totalCount: 0, coverageLabel: 'Não aplicável neste recorte', neutralDelta: false, entries: [], delta: null,
    };
  }
  const tenths = denominator > 0 ? percentTenthsHalfUp(BigInt(numerator), BigInt(denominator)) : null;
  const status: MetricStatus = denominator > 0 ? 'ok' : 'unknown';
  return {
    id, catalogId, label, shortLabel, description, unit: 'PERCENT', type: 'rate', dateBasis: 'flow',
    status, valueCents: null, valueCount: null, valuePercentUnits: tenths,
    numerator, denominator, knownCount: denominator, totalCount: denominator,
    coverageLabel: denominator > 0 ? coverageLabel : 'Sem base (denominador zero)',
    neutralDelta: false, entries, delta: null,
  };
}

function computeDelta(cur: ReportMetricSpec, prev: ReportMetricSpec | undefined): ReportMetricDelta | null {
  if (!prev || cur.status === 'na' || prev.status === 'na' || cur.status === 'unknown' || prev.status === 'unknown') {
    return null;
  }
  if (cur.unit === 'COUNT') {
    const c = cur.valueCount ?? 0;
    const p = prev.valueCount ?? 0;
    const diff = c - p;
    const pct = p > 0 ? formatTenthsPercent(percentTenthsHalfUp(BigInt(diff), BigInt(p))) : null;
    const tone: DeltaTone = cur.neutralDelta || diff === 0 ? 'neutral' : diff > 0 ? 'up' : 'down';
    return {
      prevDisplay: String(p),
      diffDisplay: `${diff >= 0 ? '+' : ''}${diff}`,
      percentDisplay: pct && diff > 0 ? `+${pct}` : pct,
      tone,
    };
  }
  if (cur.unit === 'PERCENT') {
    const c = cur.valuePercentUnits ?? 0n;
    const p = prev.valuePercentUnits ?? 0n;
    const diff = c - p;
    return {
      prevDisplay: formatTenthsPercent(p),
      diffDisplay: `${diff >= 0n ? '+' : ''}${formatTenthsPercent(diff)}`,
      percentDisplay: null,
      tone: cur.neutralDelta || diff === 0n ? 'neutral' : diff > 0n ? 'up' : 'down',
    };
  }
  const c = cur.valueCents ?? 0n;
  const p = prev.valueCents ?? 0n;
  const diff = c - p;
  const pct = p !== 0n ? formatTenthsPercent(percentTenthsHalfUp(diff, p < 0n ? -p : p)) : null;
  const tone: DeltaTone = cur.neutralDelta || diff === 0n ? 'neutral' : diff > 0n ? 'up' : 'down';
  return {
    prevDisplay: formatCents(p),
    diffDisplay: `${diff >= 0n ? '+' : '-'}${formatCents(diff < 0n ? -diff : diff)}`,
    percentDisplay: pct && diff > 0n ? `+${pct}` : pct,
    tone,
  };
}

function showHref(s: ReportShowInput, prefer: 'commercial' | 'production' | 'finance'): string | null {
  if (prefer === 'finance' && s.canOpenFinance) return `/financeiro/${s.id}`;
  if (prefer === 'production' && s.canOpenProduction) return `/producao/${s.id}`;
  if (s.canOpenCommercial) return `/comercial/${s.dealId}`;
  if (s.canOpenFinance) return `/financeiro/${s.id}`;
  if (s.canOpenProduction) return `/producao/${s.id}`;
  return null;
}

export type ReportDataset = {
  bookPositions?: ReportShowInput[];
  deals: ReportDealInput[];
  shows: ReportShowInput[];
  receipts: ReportReceiptFact[];
  installments: ReportInstallmentFact[];
  transfers: ReportTransferFact[];
  obligationPayments: ReportObligationPaymentFact[];
  teamFeeEntries: ReportTeamFeeEntryFact[];
  costPayments: ReportCostPaymentFact[];
  costOpen: ReportCostOpenFact[];
  rankingSellerFacts: ReportRankingSellerFact[];
  ownCommissions: ReportOwnCommissionRow[];
  canViewAllCommissions: boolean;
  canViewNineOwnSummary: boolean;
};

export type ReportSellerRankRow = {
  sellerPersonId: string;
  sellerName: string;
  count: number;
  cacheCents: bigint | null;
  cacheKnownCount: number;
  grossCents: bigint | null;
  grossKnownCount: number;
  entries?: ReportEntry[];
};

export type ReportArtistRankRow = {
  artistId: string;
  artistName: string;
  count: number;
  volumeCents: bigint | null;
  avgCacheCents: bigint | null;
  cacheKnownCount: number;
  avgGrossCents: bigint | null;
  grossKnownCount: number;
  entries?: ReportEntry[];
};

export type ReportBeneficiaryRow = {
  payeeKey: string;
  payeeName: string;
  natures: string[];
  paidCents: bigint;
  dueOpenCents: bigint;
  paidCount: number;
  dueCount: number;
  divergentCount: number;
};

export type ReportModel = {
  range: { from: string | null; to: string | null; label: string };
  compareRange: { from: string | null; to: string | null } | null;
  metrics: Record<string, ReportMetricSpec>;
  activeMetricKey: string;
  allowedTabs: ReportTab[];
  tabMetricKeys: Record<ReportTab, string[]>;
  primaryMetricKeys: Record<ReportTab, string[]>;
  series: ReportSeriesPoint[];
  distribution: ReportDistItem[];
  rankingSellers: ReportSellerRankRow[];
  rankingArtists: ReportArtistRankRow[];
  beneficiaries: ReportBeneficiaryRow[];
  recurrence: {
    clientsWithRepeat: number;
    clientsTotal: number;
    venuesWithRepeat: number;
    venuesTotal: number;
    top3ShareTenths: bigint | null;
  };
  pendingUnattributed: {
    refundsCents: bigint;
    finesReceivedCents: bigint;
    finesPaidCents: bigint;
    receiptsCents: bigint;
  };
  nineOwnSummary: {
    feeFullPaidCents: bigint | null;
    taxExternalConfirmedCents: bigint | null;
    status: MetricStatus;
  };
  ownCommissions: {
    rows: ReportOwnCommissionRow[];
    estimatedCents: bigint | null;
    dueCents: bigint | null;
    paidCents: bigint;
    openCents: bigint | null;
    hasPartialBase: boolean;
  };
  filterOptions: {
    artists: Array<{ id: string; name: string }>;
    sellers: Array<{ id: string; name: string }>;
    teams: Array<{ id: string; name: string }>;
    ufs: string[];
    cities: string[];
    venues: Array<{ id: string; name: string }>;
  };
};

export function allowedTabsForView(view: ReportViewMode, hasOwnCommissions: boolean): ReportTab[] {
  if (view === 'artist') return ['overview', 'artists'];
  if (view === 'producer') return ['overview', 'costs'];
  if (view === 'seller') return hasOwnCommissions ? ['overview', 'commercial', 'artists', 'commissions'] : ['overview', 'commercial', 'artists', 'commissions'];
  return ['overview', 'commercial', 'artists', 'finance', 'costs', ...(hasOwnCommissions || view === 'admin' ? (['commissions'] as const) : [])];
}

function tabMetricsForView(view: ReportViewMode): {
  all: Record<ReportTab, string[]>;
  primary: Record<ReportTab, string[]>;
} {
  if (view === 'artist') {
    return {
      all: {
        overview: ['count', 'scheduled', 'cache', 'bruto', 'closedShows', 'sharesClosed'],
        commercial: [],
        artists: ['count', 'scheduled', 'cache', 'bruto', 'closedShows', 'sharesClosed'],
        finance: [],
        costs: [],
        commissions: [],
      },
      primary: {
        overview: ['count', 'cache', 'bruto', 'closedShows'],
        commercial: [],
        artists: ['count', 'scheduled', 'cache', 'bruto'],
        finance: [],
        costs: [],
        commissions: [],
      },
    };
  }
  if (view === 'producer') {
    return {
      all: {
        overview: ['scheduled', 'count', 'expensesPaid', 'expensesDue'],
        commercial: [],
        artists: [],
        finance: [],
        costs: ['expensesPaid', 'expensesDue', 'beneficiaries'],
        commissions: [],
      },
      primary: {
        overview: ['scheduled', 'count', 'expensesPaid', 'expensesDue'],
        commercial: [],
        artists: [],
        finance: [],
        costs: ['expensesPaid', 'expensesDue', 'beneficiaries'],
        commissions: [],
      },
    };
  }
  if (view === 'seller') {
    return {
      all: {
        overview: ['sold', 'count', 'cache', 'commPaid'],
        commercial: ['sold', 'soldOriginal', 'count', 'cancel', 'cancelEvents', 'conversion', 'openNegotiations'],
        artists: ['artists', 'scheduled', 'cache', 'bruto'],
        finance: [],
        costs: [],
        commissions: ['commEstimated', 'commDue', 'commPaid'],
      },
      primary: {
        overview: ['sold', 'count', 'cache', 'commPaid'],
        commercial: ['sold', 'count', 'cancel', 'conversion'],
        artists: ['artists', 'scheduled', 'cache', 'bruto'],
        finance: [],
        costs: [],
        commissions: ['commEstimated', 'commDue', 'commPaid'],
      },
    };
  }
  if (view === 'team') {
    return {
      all: {
        overview: ['sold', 'count', 'cache', 'clientReceipts', 'feePaid', 'taxPaid', 'expensesPaid'],
        commercial: ['sold', 'soldOriginal', 'count', 'cancel', 'cancelEvents', 'conversion', 'openNegotiations'],
        artists: ['artists', 'scheduled', 'cache', 'bruto', 'closedShows'],
        finance: ['clientReceipts', 'extReceipts', 'nineReceipts', 'plan', 'unknownPlan', 'rep', 'transitPending', 'refunds', 'feePaid', 'feeDue', 'feeOpen', 'taxPaid', 'taxDue', 'taxDeclared', 'taxNotLocated', 'taxOpen'],
        costs: ['expensesPaid', 'expensesDue', 'sharesPaid', 'sharesProvisional', 'sharesClosed', 'beneficiaries'],
        commissions: ['commPaid'],
      },
      primary: {
        overview: ['sold', 'count', 'cache', 'clientReceipts'],
        commercial: ['sold', 'count', 'cancel', 'conversion'],
        artists: ['artists', 'scheduled', 'cache', 'bruto'],
        finance: ['clientReceipts', 'plan', 'rep', 'taxPaid'],
        costs: ['expensesPaid', 'expensesDue', 'sharesPaid', 'sharesClosed'],
        commissions: ['commPaid'],
      },
    };
  }
  return {
    all: {
      overview: ['sold', 'count', 'cache', 'feePaid', 'taxPaid', 'clientReceipts'],
      commercial: ['sold', 'soldOriginal', 'volume', 'external', 'count', 'countOwn', 'cancel', 'cancelEvents', 'conversion', 'openNegotiations'],
      artists: ['artists', 'scheduled', 'cache', 'bruto', 'closedShows'],
      finance: ['nineReceipts', 'extReceipts', 'clientReceipts', 'refunds', 'plan', 'unknownPlan', 'rep', 'transitPending', 'feePaid', 'feeDue', 'feeOpen', 'taxPaid', 'taxDue', 'taxDeclared', 'taxNotLocated', 'taxExcess', 'taxOpen', 'commEstimated', 'commDue', 'commPaid'],
      costs: ['expensesPaid', 'expensesDue', 'sharesPaid', 'sharesProvisional', 'sharesClosed', 'beneficiaries'],
      commissions: ['commEstimated', 'commDue', 'commPaid'],
    },
    primary: {
      overview: ['sold', 'count', 'cache', 'feePaid', 'taxPaid', 'clientReceipts'],
      commercial: ['sold', 'volume', 'countOwn', 'cancel'],
      artists: ['artists', 'scheduled', 'cache', 'bruto'],
      finance: ['nineReceipts', 'rep', 'feePaid', 'taxPaid'],
      costs: ['expensesPaid', 'expensesDue', 'sharesPaid', 'sharesClosed'],
      commissions: ['commEstimated', 'commDue', 'commPaid'],
    },
  };
}

function buildCoreMetrics(
  dataset: ReportDataset,
  f: ReportFiltersInput,
  range: { from: string | null; to: string | null },
): {
  metrics: Record<string, ReportMetricSpec>;
  filteredActiveSold: ReportShowInput[];
  filteredReceipts: ReportReceiptFact[];
  pendingUnattributed: ReportModel['pendingUnattributed'];
  rankingSellers: ReportSellerRankRow[];
  rankingArtists: ReportArtistRankRow[];
  beneficiaries: ReportBeneficiaryRow[];
  recurrence: ReportModel['recurrence'];
  nineOwnSummary: ReportModel['nineOwnSummary'];
} {
  const dealById = new Map(dataset.deals.map(d => [d.id, d]));
  const shows = dataset.shows.filter(s => showMatchesFilters(s, f));

  const isAdmin = f.view === 'admin';
  const isSeller = f.view === 'seller';
  const isArtist = f.view === 'artist';
  const isProducer = f.view === 'producer';
  const isExternalScope = isAdmin && (f.scope === 'external_intermediated' || f.scope === 'external_accompanied');
  const isFullScope = isAdmin && f.scope === 'full';

  const confirmedInSale = shows.filter(s => s.confirmedEver && inRange(s.saleDate, range));
  const soldActive = confirmedInSale.filter(s => s.effectivePhase !== 'CANCELED');
  const soldOwn = soldActive.filter(s => s.isNineSold);
  const soldExtAccomp = soldActive.filter(s => !s.isNineSold);
  const canceledCohort = confirmedInSale.filter(s => s.effectivePhase === 'CANCELED');
  const canceledEvents = shows.filter(s => s.effectivePhase === 'CANCELED' && inRange(s.canceledDate, range));
  const scheduled = shows.filter(s => s.effectivePhase !== 'CANCELED' && s.confirmed && inRange(s.showDate, range));
  const positions = dataset.bookPositions?.filter(s => showMatchesFilters(s, f)) ?? shows;
  const confirmedBooks = positions.filter(s => s.confirmedEver && inRange(s.saleDate, range));
  const closedBooks = positions.filter(s => s.closedDate !== null && inRange(s.closedDate, range));
  const closedInPeriod = [...new Map(closedBooks.map(s => [s.id, s])).values()];

  // D07.5 conversão (limitada às negociações cadastradas com desfecho)
  const confirmedEverOutcome = shows.filter(s => s.confirmedEver && inRange(s.saleDate ?? s.outcomeDate, range));
  const lostNeverConfirmed = shows.filter(
    s =>
      !s.confirmedEver &&
      (s.effectivePhase === 'EXPIRED' || s.effectivePhase === 'CANCELED') &&
      inRange(s.outcomeDate, range),
  );
  const openNegotiations = shows.filter(s => s.effectivePhase === 'ACTIVE' && !s.confirmed);

  const saleEntries = (
    list: ReportShowInput[],
    field: 'grossCents' | 'baseCacheCents',
    kindLabel: string,
    collapseGlobalPackages = true,
  ): ReportEntry[] => {
    const dealGroups = new Map<string, ReportShowInput[]>();
    for (const s of [...list].sort((a, b) => a.id.localeCompare(b.id))) {
      const arr = dealGroups.get(s.dealId) ?? [];
      arr.push(s);
      dealGroups.set(s.dealId, arr);
    }
    const out: ReportEntry[] = [];
    for (const [dealId, group] of dealGroups.entries()) {
      const deal = dealById.get(dealId);
      const isGlobalFull =
        collapseGlobalPackages &&
        field === 'grossCents' &&
        group.some(s => s.grossCents === null) &&
        Boolean(deal) &&
        deal!.priceMode === 'PACKAGE' &&
        deal!.dealTotalCents !== null &&
        group.length === deal!.shows.length &&
        group.every(s => s.effectivePhase !== 'CANCELED');
      if (isGlobalFull && deal) {
        const rep = group[0];
        out.push({
          id: `pkg:${deal.id}`,
          showId: rep.id,
          dealId: deal.id,
          label: `Pacote global (${group.length} apresentações)`,
          sublabel: group.map(x => `${x.artistName} · ${x.title}`).join(' / '),
          date: rep.saleDate,
          kind: `${kindLabel} · pacote sem divisão`,
          amountCents: deal.dealTotalCents,
          unitCount: group.length,
          groupKey: `pkg:${deal.id}`,
          artistId: null,
          artistName: 'Pacote global (sem divisão por artista)',
          sellerName: isArtist || isProducer ? null : rep.ownerName,
          teamName: rep.dealTeamName,
          uf: rep.uf,
          city: rep.city,
          country: rep.country,
          venueName: rep.venueName,
          href: showHref(rep, 'commercial'),
        });
        continue;
      }
      for (const s of group) {
        out.push({
          id: `${field}:${s.id}`,
          showId: s.id,
          dealId: s.dealId,
          label: `${s.artistName} · ${s.title}`,
          sublabel: s.city ? `${formatCityLabel(s.city, s.uf, s.country)} · ${s.venueName}` : s.venueName,
          date: s.saleDate,
          kind: kindLabel,
          amountCents: s[field],
          unitCount: 1,
          groupKey: s.artistId,
          artistId: s.artistId,
          artistName: s.artistName,
          sellerName: isArtist || isProducer ? null : s.ownerName,
          teamName: s.dealTeamName,
          uf: s.uf,
          city: s.city,
          country: s.country,
          venueName: s.venueName,
          href: showHref(s, 'commercial'),
        });
      }
    }
    return out;
  };

  const countEntries = (list: ReportShowInput[], dateField: 'saleDate' | 'showDate' | 'closedDate' | 'outcomeDate', kind: string, groupByArtist = true): ReportEntry[] =>
    list.map(s => ({
      id: `${kind}:${s.id}`,
      showId: s.id,
      dealId: s.dealId,
      label: `${s.artistName} · ${s.title}`,
      sublabel: s.city ? `${formatCityLabel(s.city, s.uf, s.country)} · ${s.venueName}` : s.venueName,
      date: s[dateField],
      kind,
      amountCents: null,
      unitCount: 1,
      groupKey: groupByArtist ? s.artistId : s.id,
      artistId: s.artistId,
      artistName: s.artistName,
      sellerName: isArtist || isProducer ? null : s.ownerName,
      teamName: s.financeTeamName,
      uf: s.uf,
      city: s.city,
      country: s.country,
      venueName: s.venueName,
      href: showHref(s, dateField === 'closedDate' ? 'finance' : 'commercial'),
    }));

  const soldActiveSum = sumSalesWithoutDoubleCount(soldActive, dealById);
  const soldOwnSum = sumSalesWithoutDoubleCount(soldOwn, dealById);
  const soldOriginalSum = sumSalesWithoutDoubleCount(confirmedInSale, dealById);
  const soldExtSum = sumSalesWithoutDoubleCount(soldExtAccomp, dealById);

  const soldEntriesActive = saleEntries(soldActive, 'grossCents', 'Venda vigente');
  const soldEntriesOwn = saleEntries(soldOwn, 'grossCents', 'Venda Nine');
  const soldEntriesOriginal = saleEntries(confirmedInSale, 'grossCents', 'Venda original');
  const soldEntriesExt = saleEntries(soldExtAccomp, 'grossCents', 'Venda externa acompanhada');

  const soldMetric = makeSumMetric(
    'sold',
    'M01',
    isAdmin ? 'Vendido pela Nine' : 'Volume vendido no escopo',
    isAdmin ? 'Vendido Nine' : 'Vendido',
    'Valor vigente pela data de confirmação comercial (cancelamentos excluídos; pacotes sem duplicidade).',
    isAdmin ? soldEntriesOwn : soldEntriesActive,
    {
      forceStatus:
        isProducer || (isExternalScope && f.scope === 'external_accompanied')
          ? 'na'
          : (isAdmin ? soldOwnSum.status : soldActiveSum.status),
      totalExpected: isAdmin ? soldEntriesOwn.length : soldEntriesActive.length,
    },
  );
  if (soldMetric.status !== 'na') {
    const s = isAdmin ? soldOwnSum : soldActiveSum;
    soldMetric.valueCents = s.totalCents;
    soldMetric.knownCount = s.knownCount;
    soldMetric.totalCount = s.totalCount;
    soldMetric.status = s.status;
    soldMetric.coverageLabel =
      s.totalCount === 0
        ? '0 apresentações'
        : s.knownCount < s.totalCount
          ? `${s.knownCount} de ${s.totalCount} com base conhecida`
          : `${s.totalCount} ${s.totalCount === 1 ? 'apresentação' : 'apresentações'}`;
  }

  const soldOriginalMetric = makeSumMetric(
    'soldOriginal',
    'M02',
    'Volume originalmente vendido',
    'Venda original',
    'Inclui apresentações posteriormente canceladas, mantendo a coorte da data de confirmação.',
    soldEntriesOriginal,
    { forceStatus: isProducer ? 'na' : soldOriginalSum.status },
  );
  if (!isProducer) {
    soldOriginalMetric.valueCents = soldOriginalSum.totalCents;
    soldOriginalMetric.knownCount = soldOriginalSum.knownCount;
    soldOriginalMetric.totalCount = soldOriginalSum.totalCount;
    soldOriginalMetric.status = soldOriginalSum.status;
  }

  const volumeMetric = makeSumMetric(
    'volume',
    'M03',
    'Volume acompanhado',
    'Acompanhado',
    'Todas as apresentações vigentes no escopo autorizado (Full + Intermediação + Acompanhamento).',
    soldEntriesActive,
    { forceStatus: isAdmin ? soldActiveSum.status : 'na' },
  );
  if (isAdmin) {
    volumeMetric.valueCents = soldActiveSum.totalCents;
    volumeMetric.knownCount = soldActiveSum.knownCount;
    volumeMetric.totalCount = soldActiveSum.totalCount;
    volumeMetric.status = soldActiveSum.status;
  }

  const externalMetric = makeSumMetric(
    'external',
    'M04',
    'Vendas externas acompanhadas',
    'Externas acomp.',
    'Apresentações vigentes sem autoria comercial Nine.',
    soldEntriesExt,
    { forceStatus: !isAdmin || isFullScope || f.scope === 'external_intermediated' ? 'na' : soldExtSum.status },
  );

  // Recebimentos, devoluções e multas (reconciliação CF02/D0!)
  const receiptsInRange = dataset.receipts.filter(r => inRange(r.date, range) && factMatchesFilters(r, f));
  const pendingUnattributed = {
    refundsCents: 0n,
    finesReceivedCents: 0n,
    finesPaidCents: 0n,
    receiptsCents: 0n,
  };
  for (const r of receiptsInRange) {
    if (r.unattributedAmountCents > 0n) {
      if (r.kind === 'REFUND') pendingUnattributed.refundsCents += r.unattributedAmountCents;
      else if (r.kind === 'FINE_RECEIVED') pendingUnattributed.finesReceivedCents += r.unattributedAmountCents;
      else if (r.kind === 'FINE_PAID') pendingUnattributed.finesPaidCents += r.unattributedAmountCents;
      else pendingUnattributed.receiptsCents += r.unattributedAmountCents;
    }
  }

  const toReceiptEntry = (r: ReportReceiptFact): ReportEntry => ({
    id: `rec:${r.id}`,
    showId: r.showId,
    dealId: r.dealId,
    label: `${r.artistName} · ${r.showTitle}`,
    sublabel: `${r.holderLabel}${r.unattributed ? ' · atribuição pendente' : ''}`,
    date: r.date,
    kind:
      r.kind === 'RECEIPT'
        ? 'Recebimento'
        : r.kind === 'REFUND'
          ? 'Devolução'
          : r.kind === 'FINE_RECEIVED'
            ? 'Multa recebida'
            : 'Multa paga',
    amountCents: r.amountCents,
    unitCount: 1,
    groupKey: r.artistId ?? (r.unattributed ? 'pacote:pendente' : r.dealId),
    artistId: r.artistId,
    artistName: r.artistName,
    sellerName: isArtist || isProducer ? null : r.ownerName,
    teamName: r.teamName,
    uf: r.uf,
    city: r.city,
    venueName: r.venueName,
    href: r.showId && !isArtist && !isProducer ? `/financeiro/${r.showId}` : null,
  });

  const cashReceipts = receiptsInRange.filter(r => r.kind === 'RECEIPT');
  const nineReceiptsList = cashReceipts.filter(r => r.book === 'INTERNAL');
  const extReceiptsList = cashReceipts.filter(r => r.book === 'EXTERNAL');
  const refundsList = receiptsInRange.filter(r => r.kind === 'REFUND');

  const canSeeFinance = isAdmin || f.view === 'team';

  // Previsão futura (D07.2 / UX4-Q04): NÃO cortada em today!
  const instInRange = dataset.installments.filter(i => !i.allCanceled && i.dueDate !== null && inRange(i.dueDate, range) && factMatchesFilters(i, f));
  const planEntries: ReportEntry[] = instInRange.map(i => ({
    id: `inst:${i.id}`,
    showId: i.showId,
    dealId: i.dealId,
    label: `${i.artistName} · ${i.showTitle}`,
    sublabel: 'Parcela prevista',
    date: i.dueDate,
    kind: 'Previsão negociada',
    amountCents: i.amountCents,
    unitCount: 1,
    groupKey: i.artistId ?? 'pacote:global',
    artistId: i.artistId,
    artistName: i.artistName,
    sellerName: isArtist || isProducer ? null : i.ownerName,
    teamName: i.teamName,
    uf: i.uf,
    city: i.city,
    venueName: i.venueName,
    href: i.showId && canSeeFinance ? `/financeiro/${i.showId}` : null,
  }));

  // Saldo contratado sem previsão datada (M21 — posição vigente da coorte, sem imputar pacote global ao primeiro Show!)
  const cohortDealIds = new Set(soldActive.map(s => s.dealId));
  const unknownPlanEntries: ReportEntry[] = [];
  for (const dealId of [...cohortDealIds].sort()) {
    const deal = dealById.get(dealId);
    if (!deal || deal.allCanceled || deal.dealTotalCents === null) continue;
    const gap = deal.dealTotalCents > deal.datedInstallmentsTotalCents ? deal.dealTotalCents - deal.datedInstallmentsTotalCents : 0n;
    if (gap <= 0n) continue;
    const isSingle = deal.shows.length === 1;
    const rep = isSingle ? deal.shows[0] : null;
    if (
      !factMatchesFilters(
        {
          artistId: rep?.artistId ?? null,
          artistName: rep ? rep.artistName : `Pacote (${deal.shows.length} apresentações)`,
          ownerPersonId: deal.ownerPersonId,
          ownerName: deal.ownerName,
          uf: rep?.uf ?? '',
          city: rep?.city ?? '',
          venueId: rep?.venueId ?? null,
          venueName: rep ? rep.venueName : 'Pacote (previsão global)',
          teamId: deal.teamId,
          showTitle: rep ? rep.title : deal.clientName,
          isFullNineArtist: rep ? rep.isFullNineArtist : deal.shows.some(s => s.isFullNineArtist),
          isNineSold: rep ? rep.isNineSold : deal.commercialOrigin === 'NINE' || deal.shows.some(s => s.isNineSold),
        },
        f,
      )
    ) {
      continue;
    }
    unknownPlanEntries.push({
      id: `unplan:${deal.id}`,
      showId: rep?.id ?? null,
      dealId: deal.id,
      label: rep ? `${rep.artistName} · ${rep.title}` : `Pacote (${deal.shows.length} apresentações) · ${deal.clientName || 'Acordo'}`,
      sublabel: 'Saldo sem data definida',
      date: deal.saleDate,
      kind: 'Saldo sem previsão datada',
      amountCents: gap,
      unitCount: 1,
      groupKey: rep ? rep.artistId : 'pacote:global',
      artistId: rep?.artistId ?? null,
      artistName: rep ? rep.artistName : `Pacote (${deal.shows.length} apresentações)`,
      sellerName: isArtist || isProducer ? null : deal.ownerName,
      teamName: deal.teamName,
      uf: rep?.uf ?? '',
      city: rep?.city ?? '',
      venueName: rep ? rep.venueName : 'Pacote (previsão global)',
      href: rep && canSeeFinance ? `/financeiro/${rep.id}` : null,
    });
  }

  // Repasses e trânsito
  const transfersInRange = dataset.transfers.filter(
    t => inRange(t.date, range) && factMatchesFilters({ ...t, teamId: t.toTeamId }, f),
  );
  const repEntries: ReportEntry[] = transfersInRange.map(t => ({
    id: `trf:${t.id}`,
    showId: t.showId,
    dealId: t.dealId,
    label: `${t.artistName} · ${t.showTitle}`,
    sublabel: `${t.fromTeamName} → ${t.toTeamName}`,
    date: t.date,
    kind: 'Repasse realizado',
    amountCents: t.amountCents,
    unitCount: 1,
    groupKey: t.artistId,
    artistId: t.artistId,
    artistName: t.artistName,
    sellerName: isArtist || isProducer ? null : t.ownerName,
    teamName: t.toTeamName,
    uf: t.uf,
    city: t.city,
    venueName: t.venueName,
    href: canSeeFinance ? `/financeiro/${t.showId}` : null,
  }));

  const transitEntries: ReportEntry[] = shows
    .filter(s => s.pendingInboundTransferCents > 0n)
    .map(s => ({
      id: `trp:${s.id}`,
      showId: s.id,
      dealId: s.dealId,
      label: `${s.artistName} · ${s.title}`,
      sublabel: 'Trânsito pendente de repasse',
      date: s.saleDate,
      kind: 'Trânsito pendente',
      amountCents: s.pendingInboundTransferCents,
      unitCount: 1,
      groupKey: s.artistId,
      artistId: s.artistId,
      artistName: s.artistName,
      sellerName: s.ownerName,
      teamName: s.financeTeamName,
      uf: s.uf,
      city: s.city,
      venueName: s.venueName,
      href: canSeeFinance ? `/financeiro/${s.id}` : null,
    }));

  // Fee, Comissão, Carreira pagos (fluxo real)
  const oblInRange = dataset.obligationPayments.filter(p => inRange(p.date, range) && factMatchesFilters(p, f));
  const feePaidEntries: ReportEntry[] = oblInRange
    .filter(p => p.kind === 'FEE')
    .map(p => ({
      id: `fee:${p.id}`,
      showId: p.showId,
      dealId: null,
      label: `${p.artistName} · ${p.showTitle}`,
      sublabel: p.isOwnFeeSettlement ? 'Acerto interno de Fee próprio' : `Pago a ${p.payeeName}`,
      date: p.date,
      kind: 'Fee acertado',
      amountCents: p.amountCents,
      unitCount: 1,
      groupKey: p.artistId,
      artistId: p.artistId,
      artistName: p.artistName,
      sellerName: p.ownerName,
      teamName: p.teamName,
      uf: p.uf,
      city: p.city,
      venueName: p.venueName,
      href: canSeeFinance ? `/financeiro/${p.showId}` : null,
    }));
  const feeDueEntries: ReportEntry[] = confirmedBooks
    .filter(s => (s.isNineManagedFinance || s.feeDueCents !== null) && (s.effectivePhase !== 'CANCELED' || (s.feeDueCents ?? 0n) > 0n))
    .map(s => ({
      id: `feedue:${s.id}:${s.financeTeamId}`,
      showId: s.id,
      dealId: s.dealId,
      label: `${s.artistName} · ${s.title}`,
      sublabel: s.effectivePhase === 'CANCELED' ? 'Fee confirmado em cancelamento com retenção' : 'Fee devido na coorte',
      date: s.saleDate,
      kind: 'Fee devido',
      amountCents: s.feeDueCents,
      unitCount: 1,
      groupKey: s.artistId,
      artistId: s.artistId,
      artistName: s.artistName,
      sellerName: s.ownerName,
      teamName: s.financeTeamName,
      uf: s.uf,
      city: s.city,
      venueName: s.venueName,
      href: canSeeFinance ? `/financeiro/${s.id}` : null,
    }));
  const feeOpenEntries: ReportEntry[] = confirmedBooks
    .filter(
      s =>
        (s.isNineManagedFinance || s.feeOpenCents !== null) &&
        (s.effectivePhase !== 'CANCELED' ? (s.feeOpenCents === null || s.feeOpenCents > 0n) : (s.feeOpenCents ?? 0n) > 0n),
    )
    .map(s => ({
      id: `feeopen:${s.id}:${s.financeTeamId}`,
      showId: s.id,
      dealId: s.dealId,
      label: `${s.artistName} · ${s.title}`,
      sublabel: s.effectivePhase === 'CANCELED' ? 'Fee pendente em cancelamento com retenção' : 'Posição vigente da coorte',
      date: s.saleDate,
      kind: 'Fee pendente',
      amountCents: s.feeOpenCents,
      unitCount: 1,
      groupKey: s.artistId,
      artistId: s.artistId,
      artistName: s.artistName,
      sellerName: s.ownerName,
      teamName: s.financeTeamName,
      uf: s.uf,
      city: s.city,
      venueName: s.venueName,
      href: canSeeFinance ? `/financeiro/${s.id}` : null,
    }));

  // Taxas de equipes externas (M25)
  const tfEntriesInRange = dataset.teamFeeEntries.filter(t =>
    inRange(t.date, range) &&
    factMatchesFilters(
      {
        artistId: t.artistId,
        artistName: t.artistName,
        ownerPersonId: t.ownerPersonId,
        ownerName: t.ownerName,
        uf: t.uf,
        city: t.city,
        venueId: t.venueId,
        venueName: t.venueName,
        teamId: t.debtorTeamId ?? '',
        showTitle: t.showTitle,
        isFullNineArtist: false,
        isNineSold: false,
      },
      { ...f, scope: isFullScope ? 'all' : f.scope },
    ),
  );
  const taxNa = !canSeeFinance || isFullScope;
  const toTaxEntry = (t: ReportTeamFeeEntryFact, labelKind: string): ReportEntry => ({
    id: `tax:${t.id}`,
    showId: t.showId,
    dealId: null,
    label: `${t.artistName} · ${t.showTitle}`,
    sublabel: t.debtorTeamName,
    date: t.date,
    kind: labelKind,
    amountCents: t.amountCents,
    unitCount: 1,
    groupKey: t.debtorTeamId ?? 'sem-equipe',
    artistId: t.artistId,
    artistName: t.artistName,
    sellerName: t.ownerName,
    teamName: t.debtorTeamName,
    uf: t.uf,
    city: t.city,
    venueName: t.venueName,
    href: `/financeiro/${t.showId}`,
  });

  // Comissões (V55: extrato geral privado ao ADMIN Nine; vendedor vê somente próprias!)
  const commPaidEntries: ReportEntry[] = (dataset.canViewAllCommissions || isSeller
    ? oblInRange.filter(p => p.kind === 'COMMISSION')
    : []
  ).map(p => ({
    id: `comm:${p.id}`,
    showId: p.showId,
    dealId: null,
    label: `${p.artistName} · ${p.showTitle}`,
    sublabel: `Beneficiário efetivo: ${p.payeeName}`,
    date: p.date,
    kind: 'Comissão paga',
    amountCents: p.amountCents,
    unitCount: 1,
    groupKey: p.payeeKey,
    artistId: p.artistId,
    artistName: p.artistName,
    sellerName: p.payeeName,
    teamName: p.teamName,
    uf: p.uf,
    city: p.city,
    venueName: p.venueName,
    href: isAdmin ? `/financeiro/${p.showId}` : null,
  }));

  const commDueEntries: ReportEntry[] = (dataset.canViewAllCommissions
    ? confirmedBooks.filter(s => s.commissionDueCents !== null && (s.effectivePhase !== 'CANCELED' || s.commissionDueCents > 0n))
    : []
  ).map(s => ({
    id: `commdue:${s.id}:${s.financeTeamId}`,
    showId: s.id,
    dealId: s.dealId,
    label: `${s.artistName} · ${s.title}`,
    sublabel: s.effectivePhase === 'CANCELED' ? `${s.commissionCreditorName ?? 'Credor comercial'} · retenção` : (s.commissionCreditorName ?? 'Credor comercial'),
    date: s.saleDate,
    kind: 'Comissão devida',
    amountCents: s.commissionDueCents,
    unitCount: 1,
    groupKey: s.commissionCreditorPersonId ?? s.ownerPersonId,
    artistId: s.artistId,
    artistName: s.artistName,
    sellerName: s.commissionCreditorName ?? s.ownerName,
    teamName: s.financeTeamName,
    uf: s.uf,
    city: s.city,
    venueName: s.venueName,
    href: `/financeiro/${s.id}`,
  }));

  const commEstEntries: ReportEntry[] = (dataset.canViewAllCommissions
    ? confirmedBooks.filter(s => s.commissionEstimatedCents !== null && (s.effectivePhase !== 'CANCELED' || s.commissionEstimatedCents > 0n))
    : []
  ).map(s => ({
    id: `commest:${s.id}:${s.financeTeamId}`,
    showId: s.id,
    dealId: s.dealId,
    label: `${s.artistName} · ${s.title}`,
    sublabel: s.commissionCreditorName ?? 'Previsão contratual',
    date: s.saleDate,
    kind: 'Comissão prevista',
    amountCents: s.commissionEstimatedCents,
    unitCount: 1,
    groupKey: s.commissionCreditorPersonId ?? s.ownerPersonId,
    artistId: s.artistId,
    artistName: s.artistName,
    sellerName: s.commissionCreditorName ?? s.ownerName,
    teamName: s.financeTeamName,
    uf: s.uf,
    city: s.city,
    venueName: s.venueName,
    href: `/financeiro/${s.id}`,
  }));

  // Despesas pagas / a pagar (M27)
  const costPaidInRange = dataset.costPayments.filter(c => inRange(c.date, range) && factMatchesFilters(c, f));
  const costOpenFiltered = dataset.costOpen.filter(c => factMatchesFilters(c, f));
  const canSeeCosts = isAdmin || f.view === 'team' || isProducer;
  const externalUnknownCosts = shows.some(s => !s.costsKnown);

  const costPaidEntries: ReportEntry[] = costPaidInRange.map(c => ({
    id: `costp:${c.id}`,
    showId: c.showId,
    dealId: null,
    label: `${c.artistName} · ${c.description}`,
    sublabel: `Pago a ${c.payeeName}${c.divergent ? ' · divergente' : ''}`,
    date: c.date,
    kind: c.nature,
    amountCents: c.amountCents,
    unitCount: 1,
    groupKey: c.payeeKey,
    artistId: c.artistId,
    artistName: c.artistName,
    sellerName: isProducer ? null : c.ownerName,
    teamName: c.teamName,
    uf: c.uf,
    city: c.city,
    venueName: c.venueName,
    href: isProducer ? `/producao/${c.showId}` : `/financeiro/${c.showId}`,
  }));
  const costDueEntries: ReportEntry[] = costOpenFiltered.map(c => ({
    id: `costd:${c.entryId}`,
    showId: c.showId,
    dealId: null,
    label: `${c.artistName} · ${c.description}`,
    sublabel: `A pagar a ${c.payeeName}`,
    date: null,
    kind: c.nature,
    amountCents: c.balanceCents,
    unitCount: 1,
    groupKey: c.payeeKey,
    artistId: c.artistId,
    artistName: c.artistName,
    sellerName: isProducer ? null : c.ownerName,
    teamName: c.teamName,
    uf: c.uf,
    city: c.city,
    venueName: c.venueName,
    href: isProducer ? `/producao/${c.showId}` : `/financeiro/${c.showId}`,
  }));

  // Carreira (M28): fechado usa exclusivamente snapshot congelado!
  const sharesPaidEntries: ReportEntry[] = oblInRange
    .filter(p => p.kind === 'CAREER_SHARE')
    .map(p => ({
      id: `sharep:${p.id}`,
      showId: p.showId,
      dealId: null,
      label: `${p.artistName} · ${p.showTitle}`,
      sublabel: `Pago a ${p.payeeName}`,
      date: p.date,
      kind: 'Carreira paga',
      amountCents: p.amountCents,
      unitCount: 1,
      groupKey: p.payeeKey,
      artistId: p.artistId,
      artistName: p.artistName,
      sellerName: isArtist ? null : p.ownerName,
      teamName: p.teamName,
      uf: p.uf,
      city: p.city,
      venueName: p.venueName,
      href: isArtist ? null : `/financeiro/${p.showId}`,
    }));
  const sharesClosedEntries: ReportEntry[] = closedBooks.map(s => ({
    id: `sharec:${s.id}:${s.financeTeamId}`,
    showId: s.id,
    dealId: s.dealId,
    label: `${s.artistName} · ${s.title}`,
    sublabel: `Fechamento v${s.closedVersion ?? 1}${s.closedReviewOpen ? ' (revisão aberta preservando snapshot)' : ''}`,
    date: s.closedDate,
    kind: 'Resultado fechado',
    amountCents: s.closedSharesCents,
    unitCount: 1,
    groupKey: s.artistId,
    artistId: s.artistId,
    artistName: s.artistName,
    sellerName: isArtist ? null : s.ownerName,
    teamName: s.financeTeamName,
    uf: s.uf,
    city: s.city,
    venueName: s.venueName,
    href: s.closedDocumentId ? `/api/foundation/documents/${s.closedDocumentId}` : showHref(s, 'finance'),
  }));
  const sharesProvEntries: ReportEntry[] = confirmedBooks
    .filter(s => s.effectivePhase !== 'CANCELED' && (s.closedDate === null || s.closedReviewOpen) && s.sharesProvisionalCents !== null)
    .map(s => ({
      id: `sharepr:${s.id}:${s.financeTeamId}`,
      showId: s.id,
      dealId: s.dealId,
      label: `${s.artistName} · ${s.title}`,
      sublabel: s.closedReviewOpen ? 'Revisão em aberto' : 'Apuração provisória',
      date: s.saleDate,
      kind: 'Carreira provisória',
      amountCents: s.sharesProvisionalCents,
      unitCount: 1,
      groupKey: s.artistId,
      artistId: s.artistId,
      artistName: s.artistName,
      sellerName: isArtist ? null : s.ownerName,
      teamName: s.financeTeamName,
      uf: s.uf,
      city: s.city,
      venueName: s.venueName,
      href: showHref(s, 'finance'),
    }));

  // Beneficiários (M29): identidade canônica (nunca merge por nome textual!), pago e devido separados!
  const beneMap = new Map<string, { payeeName: string; natures: Set<string>; paid: bigint; due: bigint; paidCount: number; dueCount: number; divergentCount: number }>();
  const touchBene = (key: string, name: string, nature: string) => {
    const cur = beneMap.get(key) ?? { payeeName: name, natures: new Set(), paid: 0n, due: 0n, paidCount: 0, dueCount: 0, divergentCount: 0 };
    cur.natures.add(nature);
    beneMap.set(key, cur);
    return cur;
  };
  for (const cp of costPaidInRange) {
    const b = touchBene(cp.payeeKey, cp.payeeName, cp.nature);
    b.paid += cp.amountCents;
    b.paidCount += 1;
    if (cp.divergent) b.divergentCount += 1;
  }
  for (const co of costOpenFiltered) {
    const b = touchBene(co.payeeKey, co.payeeName, co.nature);
    b.due += co.balanceCents;
    b.dueCount += 1;
  }
  for (const op of oblInRange) {
    if (op.kind === 'FEE' && op.isOwnFeeSettlement) continue;
    const nat = op.kind === 'FEE' ? 'Fee' : op.kind === 'COMMISSION' ? 'Comissão' : 'Carreira';
    const b = touchBene(op.payeeKey, op.payeeName, nat);
    b.paid += op.amountCents;
    b.paidCount += 1;
  }
  const beneficiaries: ReportBeneficiaryRow[] = [...beneMap.entries()]
    .map(([payeeKey, v]) => ({
      payeeKey,
      payeeName: v.payeeName,
      natures: [...v.natures].sort(),
      paidCents: v.paid,
      dueOpenCents: v.due,
      paidCount: v.paidCount,
      dueCount: v.dueCount,
      divergentCount: v.divergentCount,
    }))
    .sort((a, b) => (b.paidCents > a.paidCents ? 1 : b.paidCents < a.paidCents ? -1 : a.payeeName.localeCompare(b.payeeName, 'pt-BR')));

  // Recorrência e concentração Top 3 (M30 — apenas para quem tem carteira/visão comercial autorizada!)
  const clientShowCounts = new Map<string, { count: number; vol: bigint }>();
  const venueShowCounts = new Map<string, number>();
  for (const s of soldActive) {
    if (s.clientId) {
      const cur = clientShowCounts.get(s.clientId) ?? { count: 0, vol: 0n };
      cur.count += 1;
      if (s.grossCents !== null) cur.vol += s.grossCents;
      clientShowCounts.set(s.clientId, cur);
    }
    if (s.venueId) {
      venueShowCounts.set(s.venueId, (venueShowCounts.get(s.venueId) ?? 0) + 1);
    }
  }
  const top3Vol = [...clientShowCounts.values()]
    .map(c => c.vol)
    .sort((a, b) => (b > a ? 1 : b < a ? -1 : 0))
    .slice(0, 3)
    .reduce((a, b) => a + b, 0n);
  const totalClientVol = [...clientShowCounts.values()].reduce((a, c) => a + c.vol, 0n);
  const recurrence: ReportModel['recurrence'] = {
    clientsWithRepeat: [...clientShowCounts.values()].filter(c => c.count >= 2).length,
    clientsTotal: clientShowCounts.size,
    venuesWithRepeat: [...venueShowCounts.values()].filter(c => c >= 2).length,
    venuesTotal: venueShowCounts.size,
    top3ShareTenths: totalClientVol > 0n ? percentTenthsHalfUp(top3Vol, totalClientVol) : null,
  };

  // Ranking comercial (V55: cachê atribuído principal, quantidade complementar, bruto opcional!)
  const rankSellerMap = new Map<string, ReportSellerRankRow>();
  const rankFactsFiltered = dataset.rankingSellerFacts.filter(rf => {
    if (!inRange(rf.saleDate, range)) return false;
    if (isAdmin && f.scope === 'full' && rf.scopeKind !== 'full') return false;
    if (isAdmin && f.scope === 'external_intermediated' && rf.scopeKind !== 'external_intermediated') return false;
    if (isAdmin && f.scope === 'external_accompanied' && rf.scopeKind !== 'external_accompanied') return false;
    if (f.artistId && rf.artistId !== f.artistId) return false;
    if (f.teamId && rf.teamId !== f.teamId) return false;
    if (f.uf && !matchesRegionFilter(rf.uf, f.uf, rf.country)) return false;
    if (f.city && !matchesCityFilter({ city: rf.city, region: rf.uf, country: rf.country }, f.city)) return false;
    if (f.venueId && rf.venueId !== f.venueId) return false;
    if (f.sellerId && isAdmin && rf.sellerPersonId !== f.sellerId) return false;
    return true;
  });
  for (const rf of rankFactsFiltered) {
    const cur = rankSellerMap.get(rf.sellerPersonId) ?? {
      sellerPersonId: rf.sellerPersonId,
      sellerName: rf.sellerName,
      count: 0,
      cacheCents: null,
      cacheKnownCount: 0,
      grossCents: null,
      grossKnownCount: 0,
      entries: isAdmin ? [] : undefined,
    };
    cur.count += 1;
    if (rf.cacheCents !== null) {
      cur.cacheCents = (cur.cacheCents ?? 0n) + rf.cacheCents;
      cur.cacheKnownCount += 1;
    }
    if (rf.grossCents !== null) {
      cur.grossCents = (cur.grossCents ?? 0n) + rf.grossCents;
      cur.grossKnownCount += 1;
    }
    rankSellerMap.set(rf.sellerPersonId, cur);
  }
  const rankingSellers = [...rankSellerMap.values()].sort((a, b) => {
    if (f.rankMetric === 'count') return b.count - a.count || a.sellerName.localeCompare(b.sellerName, 'pt-BR');
    const av = (f.rankMetric === 'gross' ? a.grossCents : a.cacheCents) ?? -1n;
    const bv = (f.rankMetric === 'gross' ? b.grossCents : b.cacheCents) ?? -1n;
    return bv > av ? 1 : bv < av ? -1 : b.count - a.count || a.sellerName.localeCompare(b.sellerName, 'pt-BR');
  });

  // Ranking de artistas (V55: quantidade confirmada vigente + ticket médio contextual!)
  const rankArtistMap = new Map<string, { artistId: string; artistName: string; count: number; vol: bigint; volKnown: number; cacheSum: bigint; cacheKnown: number; grossSum: bigint; grossKnown: number }>();
  for (const rf of rankFactsFiltered) {
    const cur = rankArtistMap.get(rf.artistId) ?? { artistId: rf.artistId, artistName: rf.artistName, count: 0, vol: 0n, volKnown: 0, cacheSum: 0n, cacheKnown: 0, grossSum: 0n, grossKnown: 0 };
    cur.count += 1;
    if (rf.grossCents !== null) {
      cur.vol += rf.grossCents;
      cur.volKnown += 1;
      cur.grossSum += rf.grossCents;
      cur.grossKnown += 1;
    }
    if (rf.cacheCents !== null) {
      cur.cacheSum += rf.cacheCents;
      cur.cacheKnown += 1;
    }
    rankArtistMap.set(rf.artistId, cur);
  }
  const rankingArtists: ReportArtistRankRow[] = [...rankArtistMap.values()]
    .map(a => ({
      artistId: a.artistId,
      artistName: a.artistName,
      count: a.count,
      volumeCents: a.volKnown > 0 ? a.vol : null,
      avgCacheCents: a.cacheKnown > 0 ? roundDivHalfUp(a.cacheSum, BigInt(a.cacheKnown)) : null,
      cacheKnownCount: a.cacheKnown,
      avgGrossCents: a.grossKnown > 0 ? roundDivHalfUp(a.grossSum, BigInt(a.grossKnown)) : null,
      grossKnownCount: a.grossKnown,
    }))
    .sort((a, b) => b.count - a.count || a.artistName.localeCompare(b.artistName, 'pt-BR'));

  // Síntese própria Nine (M32): Fee Full + Taxas externas confirmadas lado a lado!
  const feeFullPaid = oblInRange
    .filter(p => p.kind === 'FEE' && p.isFullNineArtist)
    .reduce((acc, p) => acc + p.amountCents, 0n);
  const allTaxConfirmed = dataset.teamFeeEntries
    .filter(t => t.kind !== 'DECLARATION' && t.status === 'CONFIRMED' && inRange(t.date, range))
    .filter(t => (!f.artistId || t.artistId === f.artistId) && (!f.uf || t.uf === f.uf) && (!f.city || t.city === f.city) && (!f.venueId || t.venueId === f.venueId))
    .reduce((acc, t) => acc + t.amountCents, 0n);

  const taxDeclaredList = tfEntriesInRange.filter(t => t.kind === 'DECLARATION' && t.status === 'PENDING');
  const taxConfirmedList = tfEntriesInRange.filter(t => t.kind !== 'DECLARATION' && t.status === 'CONFIRMED');
  const taxNotLocatedList = tfEntriesInRange.filter(t => t.status === 'NOT_LOCATED');
  const taxExcessList = tfEntriesInRange.filter(t => t.kind === 'EXCESS');
  const taxDueCohort = shows.filter(s => inRange(s.saleDate, range) && s.taxDueCents !== null && s.taxDueCents > 0n);
  const taxOpenCohort = shows.filter(s => inRange(s.saleDate, range) && s.taxOpenCents !== null && s.taxOpenCents > 0n);

  // Own Commissions (UX4-COM-01 + G08)
  const ownCommInRange = dataset.ownCommissions.filter(c => {
    if (!range.from && !range.to) return true;
    return inRange(c.lastPaidDate, range) || inRange(c.saleDate, range);
  });
  const ownCommEstRows = ownCommInRange.filter(c => c.estimatedCents !== null);
  const ownCommDueRows = ownCommInRange.filter(c => c.dueCents !== null);

  const metrics: Record<string, ReportMetricSpec> = {
    sold: soldMetric,
    soldOriginal: soldOriginalMetric,
    volume: volumeMetric,
    external: externalMetric,
    count: makeCountMetric('count', 'M05', 'Apresentações confirmadas', 'Apresentações', 'Contagem vigente pela data de confirmação comercial.', countEntries(soldActive, 'saleDate', 'Apresentação confirmada', true)),
    countOwn: makeCountMetric('countOwn', 'M06', 'Apresentações vendidas pela Nine', 'Vendas Nine', 'Apresentações vigentes com autoria comercial Nine.', countEntries(soldOwn, 'saleDate', 'Apresentação vendida Nine', true), { forceStatus: isAdmin && f.scope !== 'external_accompanied' ? 'ok' : 'na' }),
    artists: makeCountMetric('artists', 'M07', 'Artistas com vendas', 'Artistas', 'Artistas distintos com apresentação confirmada vigente no período (não aditivo).', countEntries(soldActive, 'saleDate', 'Artista', true), { distinct: true }),
    scheduled: makeCountMetric('scheduled', 'M08', 'Shows programados no período', 'Programados', 'Contagem pela data prevista do Show (não afirma realização factual).', countEntries(scheduled, 'showDate', 'Show programado', true)),
    closedShows: makeCountMetric('closedShows', 'M09', 'Shows fechados no período', 'Fechados', 'Apresentações com fechamento financeiro concluído na data do fechamento.', countEntries(closedInPeriod, 'closedDate', 'Show fechado', true), { forceStatus: isSeller || isProducer ? 'na' : 'ok' }),
    cache: makeAvgMetric('cache', 'M10', 'Ticket médio de cachê', 'Ticket cachê', 'Média do cachê original conhecido por apresentação vigente (sem rateio de pacote).', saleEntries(soldActive, 'baseCacheCents', 'Cachê original', false), { forceStatus: isProducer ? 'na' : 'ok' }),
    bruto: makeAvgMetric('bruto', 'M11', 'Ticket médio bruto', 'Ticket bruto', 'Média do bruto individual conhecido por apresentação vigente (sem rateio de pacote).', saleEntries(soldActive, 'grossCents', 'Bruto individual', false), { forceStatus: isProducer ? 'na' : 'ok' }),
    cancel: makeSumMetric('cancel', 'M12', 'Cancelamentos da coorte de venda', 'Cancel. coorte', 'Vendas confirmadas no período e posteriormente canceladas.', saleEntries(canceledCohort, 'grossCents', 'Cancelamento da coorte'), { forceStatus: isProducer ? 'na' : undefined, neutralDelta: true }),
    cancelEvents: makeSumMetric('cancelEvents', 'M13', 'Cancelamentos ocorridos no período', 'Cancel. período', 'Apresentações canceladas efetivamente no período (via histórico de fase).', canceledEvents.map(s => ({
      id: `ce:${s.id}`,
      showId: s.id,
      dealId: s.dealId,
      label: `${s.artistName} · ${s.title}`,
      sublabel: s.saleDate ? `Venda original ${s.saleDate}` : 'Sem data de venda',
      date: s.canceledDate,
      kind: 'Cancelamento ocorrido',
      amountCents: s.grossCents,
      unitCount: 1,
      groupKey: s.artistId,
      artistId: s.artistId,
      artistName: s.artistName,
      sellerName: isArtist || isProducer ? null : s.ownerName,
      teamName: s.dealTeamName,
      uf: s.uf,
      city: s.city,
      venueName: s.venueName,
      href: showHref(s, 'commercial'),
    })), { forceStatus: isProducer ? 'na' : undefined, neutralDelta: true }),
    conversion: makeRateMetric(
      'conversion',
      'M14',
      'Conversão de negociações cadastradas',
      'Conversão',
      'Proposta D07.5: confirmadas alguma vez / (confirmadas + perdidas nunca confirmadas). Abertas ficam à parte.',
      confirmedEverOutcome.length,
      confirmedEverOutcome.length + lostNeverConfirmed.length,
      [
        ...countEntries(confirmedEverOutcome, 'saleDate', 'Confirmada alguma vez', false),
        ...countEntries(lostNeverConfirmed, 'outcomeDate', 'Não concretizada (nunca confirmada)', false),
      ],
      `${confirmedEverOutcome.length} de ${confirmedEverOutcome.length + lostNeverConfirmed.length} encerradas (${openNegotiations.length} em aberto)`,
      isArtist || isProducer ? 'na' : undefined,
    ),
    openNegotiations: makeCountMetric('openNegotiations', 'M15', 'Negociações em aberto', 'Em aberto', 'Apresentações cadastradas ativas sem confirmação (fora do denominador da conversão).', countEntries(openNegotiations, 'showDate', 'Negociação em aberto', true), { dateBasis: 'cohort_position', forceStatus: isArtist || isProducer ? 'na' : 'ok', neutralDelta: true }),
    nineReceipts: makeSumMetric('nineReceipts', 'M16', 'Recebido do contratante · Nine', 'Recebido Nine', 'Entradas efetivas sob custódia Nine (não é receita própria).', nineReceiptsList.map(toReceiptEntry), { forceStatus: canSeeFinance && !isExternalScope ? 'ok' : 'na' }),
    extReceipts: makeSumMetric('extReceipts', 'M17', 'Recebido · Equipe externa', 'Recebido ext.', 'Entradas efetivas sob custódia de equipe externa identificada.', extReceiptsList.map(toReceiptEntry), { forceStatus: canSeeFinance && !isFullScope ? 'ok' : 'na' }),
    clientReceipts: makeSumMetric('clientReceipts', 'M18', 'Recebido dos contratantes', 'Recebimentos', 'Movimentos efetivos de contratantes no escopo autorizado (sem duplicar repasses).', cashReceipts.map(toReceiptEntry), { forceStatus: canSeeFinance ? 'ok' : 'na' }),
    refunds: makeSumMetric('refunds', 'M19', 'Devoluções registradas', 'Devoluções', 'Saídas reais de devolução na data efetiva.', refundsList.map(toReceiptEntry), { forceStatus: canSeeFinance ? 'ok' : 'na', neutralDelta: true }),
    plan: makeSumMetric('plan', 'M20', 'Previsão negociada', 'Previsão', 'Parcelas pactuadas datadas (horizonte futuro próprio, não cortado hoje).', planEntries, { forceStatus: canSeeFinance ? 'ok' : 'na' }),
    unknownPlan: makeSumMetric('unknownPlan', 'M21', 'Saldo sem previsão datada', 'Sem previsão', 'Valor contratado vigente sem parcela datada definida (posição vigente da coorte).', unknownPlanEntries, { dateBasis: 'cohort_position', forceStatus: canSeeFinance ? 'ok' : 'na', neutralDelta: true }),
    rep: makeSumMetric('rep', 'M22', 'Repasses realizados entre equipes', 'Repasses', 'Transferências reais entre equipes (não são novas vendas nem novos recebimentos).', repEntries, { forceStatus: canSeeFinance ? 'ok' : 'na' }),
    transitPending: makeSumMetric('transitPending', 'M23', 'Saldo em trânsito pendente', 'Em trânsito', 'Posição vigente de repasses pendentes entre equipes.', transitEntries, { dateBasis: 'cohort_position', forceStatus: canSeeFinance ? 'ok' : 'na', neutralDelta: true }),
    feePaid: makeSumMetric('feePaid', 'M24', 'Fee Nine Shows acertado', 'Fee acertado', 'Acertos efetivos de Fee na data real do acerto.', feePaidEntries, { forceStatus: canSeeFinance && !isExternalScope ? 'ok' : 'na' }),
    feeDue: makeSumMetric('feeDue', 'M24', 'Fee devido na coorte', 'Fee devido', 'Condições vigentes das vendas do período (não é fluxo de caixa).', feeDueEntries, { dateBasis: 'cohort_position', forceStatus: canSeeFinance && !isExternalScope ? 'ok' : 'na' }),
    feeOpen: makeSumMetric('feeOpen', 'M24', 'Fee pendente na coorte', 'Fee pendente', 'Saldo vigente ainda não acertado da coorte.', feeOpenEntries, { dateBasis: 'cohort_position', forceStatus: canSeeFinance && !isExternalScope ? 'ok' : 'na', neutralDelta: true }),
    taxPaid: makeSumMetric('taxPaid', 'M25', 'Taxas de equipes confirmadas', 'Taxas conf.', 'Recebimentos de taxa externa efetivamente confirmados pela Nine.', taxConfirmedList.map(t => toTaxEntry(t, 'Taxa confirmada')), { forceStatus: taxNa ? 'na' : 'ok' }),
    taxDue: makeSumMetric('taxDue', 'M25', 'Taxas de equipes devidas (coorte)', 'Taxas devidas', 'Obrigações pactuadas para Shows externos no período.', taxDueCohort.map(s => ({
      id: `taxd:${s.id}`, showId: s.id, dealId: s.dealId, label: `${s.artistName} · ${s.title}`, sublabel: s.financeTeamName, date: s.saleDate, kind: 'Taxa devida', amountCents: s.taxDueCents, unitCount: 1, groupKey: s.financeTeamId ?? 'sem-equipe', artistId: s.artistId, artistName: s.artistName, sellerName: s.ownerName, teamName: s.financeTeamName, uf: s.uf, city: s.city, venueName: s.venueName, href: `/financeiro/${s.id}`,
    })), { dateBasis: 'cohort_position', forceStatus: taxNa ? 'na' : 'ok' }),
    taxDeclared: makeSumMetric('taxDeclared', 'M25', 'Taxas declaradas (a conferir)', 'Declaradas', 'Declarações informadas pela equipe externa ainda pendentes de conferência Nine.', taxDeclaredList.map(t => toTaxEntry(t, 'Taxa declarada')), { forceStatus: taxNa ? 'na' : 'ok', neutralDelta: true }),
    taxNotLocated: makeSumMetric('taxNotLocated', 'M25', 'Taxas não localizadas', 'Não localiz.', 'Declarações marcadas como não localizadas pela Nine (sem gerar dívida duplicada).', taxNotLocatedList.map(t => toTaxEntry(t, 'Não localizada')), { forceStatus: taxNa ? 'na' : 'ok', neutralDelta: true }),
    taxExcess: makeSumMetric('taxExcess', 'M25', 'Excedente de taxa externa', 'Excedente taxa', 'Pagamentos acima da taxa pactuada.', taxExcessList.map(t => toTaxEntry(t, 'Excedente')), { forceStatus: taxNa ? 'na' : 'ok', neutralDelta: true }),
    taxOpen: makeSumMetric('taxOpen', 'M25', 'Taxas a receber (coorte)', 'Taxas a rec.', 'Saldo em aberto da coorte comercial.', taxOpenCohort.map(s => ({
      id: `taxo:${s.id}`, showId: s.id, dealId: s.dealId, label: `${s.artistName} · ${s.title}`, sublabel: s.financeTeamName, date: s.saleDate, kind: 'Taxa a receber', amountCents: s.taxOpenCents, unitCount: 1, groupKey: s.financeTeamId ?? 'sem-equipe', artistId: s.artistId, artistName: s.artistName, sellerName: s.ownerName, teamName: s.financeTeamName, uf: s.uf, city: s.city, venueName: s.venueName, href: `/financeiro/${s.id}`,
    })), { dateBasis: 'cohort_position', forceStatus: taxNa ? 'na' : 'ok', neutralDelta: true }),
    commEstimated: makeSumMetric(
      'commEstimated', 'M26',
      isSeller ? 'Minhas comissões previstas' : 'Comissões previstas',
      'Com. previstas',
      'Previsão sobre apresentações vigentes (não somar com pagas ou saldos).',
      isSeller
        ? ownCommEstRows.map(c => ({ id: `oc-est:${c.teamId}:${c.showId}`, showId: c.showId, dealId: null, label: `${c.artistName} · ${c.showTitle}`, sublabel: c.teamName, date: c.saleDate, kind: 'Prevista', amountCents: c.estimatedCents, unitCount: 1, groupKey: c.teamId, artistId: null, artistName: c.artistName, sellerName: null, teamName: c.teamName, uf: '', city: '', venueName: '', href: c.canOpenFinance ? `/financeiro/${c.showId}` : null }))
        : commEstEntries,
      { dateBasis: 'cohort_position', forceStatus: dataset.canViewAllCommissions || isSeller ? 'ok' : 'na' },
    ),
    commDue: makeSumMetric(
      'commDue', 'M26',
      isSeller ? 'Minhas comissões devidas' : 'Comissões devidas',
      'Com. devidas',
      'Obrigações devidas ao beneficiário canônico.',
      isSeller
        ? ownCommDueRows.map(c => ({ id: `oc-due:${c.teamId}:${c.showId}`, showId: c.showId, dealId: null, label: `${c.artistName} · ${c.showTitle}`, sublabel: c.teamName, date: c.saleDate, kind: 'Devida', amountCents: c.dueCents, unitCount: 1, groupKey: c.teamId, artistId: null, artistName: c.artistName, sellerName: null, teamName: c.teamName, uf: '', city: '', venueName: '', href: c.canOpenFinance ? `/financeiro/${c.showId}` : null }))
        : commDueEntries,
      { dateBasis: 'cohort_position', forceStatus: dataset.canViewAllCommissions || isSeller ? 'ok' : 'na' },
    ),
    commPaid: makeSumMetric(
      'commPaid', 'M26',
      isSeller ? 'Minhas comissões pagas' : 'Comissões pagas',
      'Com. pagas',
      'Pagamentos efetivamente ocorridos ao beneficiário real na data do pagamento.',
      isSeller
        ? dataset.ownCommissions.filter(c => c.paidCents > 0n && inRange(c.lastPaidDate, range)).map(c => ({ id: `oc-paid:${c.teamId}:${c.showId}`, showId: c.showId, dealId: null, label: `${c.artistName} · ${c.showTitle}`, sublabel: c.teamName, date: c.lastPaidDate, kind: 'Paga', amountCents: c.paidCents, unitCount: 1, groupKey: c.teamId, artistId: null, artistName: c.artistName, sellerName: null, teamName: c.teamName, uf: '', city: '', venueName: '', href: c.canOpenFinance ? `/financeiro/${c.showId}` : null }))
        : commPaidEntries,
      { forceStatus: dataset.canViewAllCommissions || isSeller ? 'ok' : 'na' },
    ),
    expensesPaid: makeSumMetric(
      'expensesPaid', 'M27', 'Despesas e custos pagos', 'Despesas pagas',
      'Pagamentos reais da própria equipe na data efetiva. Ausência externa não equivale a zero.',
      costPaidEntries,
      { forceStatus: !canSeeCosts ? 'na' : (externalUnknownCosts && costPaidEntries.length === 0 ? 'unknown' : 'ok'), neutralDelta: true },
    ),
    expensesDue: makeSumMetric(
      'expensesDue', 'M27', 'Despesas a pagar', 'Despesas a pagar',
      'Saldo pendente dos lançamentos ativos da própria equipe (posição vigente).',
      costDueEntries,
      { dateBasis: 'cohort_position', forceStatus: !canSeeCosts ? 'na' : (externalUnknownCosts && costDueEntries.length === 0 ? 'unknown' : 'ok'), neutralDelta: true },
    ),
    sharesPaid: makeSumMetric(
      'sharesPaid', 'M28', 'Carreira paga', 'Carreira paga',
      'Participações efetivamente pagas por data real.',
      sharesPaidEntries,
      { forceStatus: isSeller || isProducer ? 'na' : 'ok' },
    ),
    sharesClosed: makeSumMetric(
      'sharesClosed', 'M28', 'Resultado fechado da carreira', 'Fechado',
      'Lê exclusivamente o snapshot congelado do fechamento vigente (não soma revisão aberta).',
      sharesClosedEntries,
      { forceStatus: isSeller || isProducer ? 'na' : 'ok' },
    ),
    sharesProvisional: makeSumMetric(
      'sharesProvisional', 'M28', 'Carreira provisória / em revisão', 'Provisório',
      'Shows abertos ou com revisão pós-fechamento em andamento (separados do snapshot v1/v2).',
      sharesProvEntries,
      { dateBasis: 'cohort_position', forceStatus: isSeller || isProducer || isArtist ? 'na' : 'ok' },
    ),
    beneficiaries: makeCountMetric(
      'beneficiaries', 'M29', 'Beneficiários com pagamentos ou saldo', 'Beneficiários',
      'Identidades canônicas distintas (não mescla homônimos por nome textual).',
      beneficiaries.map(b => ({
        id: `bene:${b.payeeKey}`, showId: null, dealId: null, label: b.payeeName,
        sublabel: b.natures.join(' · '), date: null, kind: 'Beneficiário',
        amountCents: b.paidCents, unitCount: 1, groupKey: b.payeeKey,
        artistId: null, artistName: b.payeeName, sellerName: null, teamName: '', uf: '', city: '', venueName: '', href: null,
      })),
      { distinct: true, forceStatus: canSeeCosts ? 'ok' : 'na' },
    ),
  };

  if (metrics.expensesPaid.status === 'ok' && externalUnknownCosts && costPaidEntries.length > 0) {
    metrics.expensesPaid.status = 'partial';
    metrics.expensesPaid.coverageLabel = 'Cobertura parcial (há Shows sem livro interno Nine)';
  }
  if (metrics.expensesDue.status === 'ok' && externalUnknownCosts && costDueEntries.length > 0) {
    metrics.expensesDue.status = 'partial';
    metrics.expensesDue.coverageLabel = 'Cobertura parcial (há Shows sem livro interno Nine)';
  }

  return {
    metrics,
    filteredActiveSold: soldActive,
    filteredReceipts: receiptsInRange,
    pendingUnattributed,
    rankingSellers,
    rankingArtists,
    beneficiaries,
    recurrence,
    nineOwnSummary: {
      feeFullPaidCents: dataset.canViewNineOwnSummary ? feeFullPaid : null,
      taxExternalConfirmedCents: dataset.canViewNineOwnSummary ? allTaxConfirmed : null,
      status: dataset.canViewNineOwnSummary ? 'ok' : 'na',
    },
  };
}

function buildSeries(
  metric: ReportMetricSpec,
  prevMetric: ReportMetricSpec | undefined,
  range: { from: string | null; to: string | null },
  today: string,
): ReportSeriesPoint[] {
  const bucket = (spec: ReportMetricSpec | undefined) => {
    const map = new Map<string, ReportEntry[]>();
    if (!spec) return map;
    for (const e of spec.entries) {
      const m = e.date && isCivilDate(e.date) ? e.date.slice(0, 7) : null;
      if (!m) continue;
      const arr = map.get(m) ?? [];
      arr.push(e);
      map.set(m, arr);
    }
    return map;
  };
  const curMap = bucket(metric);
  const prevMap = bucket(prevMetric);
  const monthsSet = new Set<string>(curMap.keys());
  if (range.from && range.to && range.from <= range.to) {
    let [yy, mm] = range.from.slice(0, 7).split('-').map(Number);
    const endYm = range.to.slice(0, 7);
    let safety = 0;
    while (safety++ < 60) {
      const ym = `${String(yy).padStart(4, '0')}-${String(mm).padStart(2, '0')}`;
      monthsSet.add(ym);
      if (ym >= endYm) break;
      mm += 1;
      if (mm > 12) { mm = 1; yy += 1; }
    }
  } else if (monthsSet.size === 0) {
    monthsSet.add(today.slice(0, 7));
  }
  const months = [...monthsSet].sort();
  const prevMonths = [...prevMap.keys()].sort();
  const monthLabel = (ym: string) => {
    const [yy, mm] = ym.split('-');
    const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    return `${names[Number(mm) - 1] ?? mm}/${yy.slice(2)}`;
  };
  return months.map((month, idx) => {
    const list = curMap.get(month) ?? [];
    const known = list.filter(e => e.amountCents !== null);
    let valueCents: bigint | null = null;
    let valueCount = 0;
    let status: MetricStatus = 'ok';
    if (metric.type === 'count') {
      valueCount = list.length;
    } else if (metric.type === 'distinct') {
      valueCount = new Set(list.map(e => e.groupKey)).size;
    } else if (metric.type === 'avg') {
      valueCount = known.length;
      if (known.length === 0) {
        status = list.length ? 'unknown' : 'ok';
        valueCents = list.length ? null : 0n;
      } else {
        valueCents = roundDivHalfUp(known.reduce((a, e) => a + (e.amountCents ?? 0n), 0n), BigInt(known.length));
        if (known.length < list.length) status = 'partial';
      }
    } else if (metric.type === 'sum') {
      valueCount = known.length;
      if (list.length === 0) {
        valueCents = 0n;
      } else if (known.length === 0) {
        status = 'unknown';
      } else {
        valueCents = known.reduce((a, e) => a + (e.amountCents ?? 0n), 0n);
        if (known.length < list.length) status = 'partial';
      }
    }
    const pm = prevMonths[idx];
    const pList = pm ? (prevMap.get(pm) ?? []) : [];
    const pKnown = pList.filter(e => e.amountCents !== null);
    const prevValueCents =
      prevMetric && (metric.type === 'sum' || metric.type === 'avg') && pKnown.length > 0
        ? metric.type === 'avg'
          ? roundDivHalfUp(pKnown.reduce((a, e) => a + (e.amountCents ?? 0n), 0n), BigInt(pKnown.length))
          : pKnown.reduce((a, e) => a + (e.amountCents ?? 0n), 0n)
        : null;
    const prevValueCount = prevMetric ? pList.length : null;
    return {
      month,
      label: monthLabel(month),
      valueCents,
      valueCount,
      knownCount: known.length,
      totalCount: list.length,
      status,
      prevValueCents,
      prevValueCount,
    };
  });
}

function buildDistribution(
  metric: ReportMetricSpec,
  groupBy: ReportFiltersInput['groupBy'],
): ReportDistItem[] {
  if (metric.status === 'na') return [];
  const buckets = new Map<string, { label: string; entries: ReportEntry[] }>();
  const keyOf = (e: ReportEntry): { key: string; label: string } => {
    switch (groupBy) {
      case 'city': {
        const key = canonicalCityKey(e.city, e.uf, e.country) || 'sem-cidade';
        const label = e.city ? formatCityLabel(e.city, e.uf, e.country) : 'Sem cidade';
        return { key, label };
      }
      case 'uf': return { key: e.uf ? normalizeText(e.uf) : 'sem-uf', label: e.uf || 'Sem UF' };
      case 'venue': return { key: e.venueName || 'Sem local', label: e.venueName || 'Sem local' };
      case 'seller': return { key: e.sellerName || 'Sem vendedor', label: e.sellerName || 'Sem vendedor' };
      case 'team': return { key: e.teamName || 'Sem equipe', label: e.teamName || 'Sem equipe' };
      case 'beneficiary': return { key: e.groupKey || e.label, label: e.sublabel || e.label };
      default: return { key: e.artistId ?? e.artistName, label: e.artistName || 'Sem artista' };
    }
  };
  for (const e of metric.entries) {
    const { key, label } = keyOf(e);
    const cur = buckets.get(key) ?? { label, entries: [] };
    // Prefere rótulo com acentuação/capitalização canônica ao unificar variantes (ex.: sao paulo -> São Paulo/SP)
    if (cur.label !== label && /[^\x00-\x7f]/.test(label) && !/[^\x00-\x7f]/.test(cur.label)) {
      cur.label = label;
    }
    cur.entries.push(e);
    buckets.set(key, cur);
  }
  const items: ReportDistItem[] = [...buckets.entries()].map(([key, b]) => {
    const known = b.entries.filter(e => e.amountCents !== null);
    let valueCents: bigint | null = null;
    let valueCount = b.entries.length;
    let status: MetricStatus = 'ok';
    if (metric.type === 'distinct') {
      valueCount = new Set(b.entries.map(e => e.groupKey)).size;
    } else if (metric.type === 'avg') {
      if (known.length === 0) {
        status = 'unknown';
      } else {
        valueCents = roundDivHalfUp(known.reduce((a, e) => a + (e.amountCents ?? 0n), 0n), BigInt(known.length));
        if (known.length < b.entries.length) status = 'partial';
      }
    } else if (metric.type === 'sum') {
      if (known.length === 0 && b.entries.length > 0) status = 'unknown';
      else {
        valueCents = known.reduce((a, e) => a + (e.amountCents ?? 0n), 0n);
        if (known.length < b.entries.length) status = 'partial';
      }
    }
    return {
      key,
      label: b.label,
      valueCents,
      valueCount,
      sharePercentUnits: null,
      knownCount: known.length,
      totalCount: b.entries.length,
      status,
    };
  });
  items.sort((a, b) => {
    if (metric.unit === 'COUNT') return b.valueCount - a.valueCount || a.label.localeCompare(b.label, 'pt-BR');
    const av = a.valueCents ?? -1n;
    const bv = b.valueCents ?? -1n;
    return bv > av ? 1 : bv < av ? -1 : a.label.localeCompare(b.label, 'pt-BR');
  });
  // Top 7 + Outros (somente em métricas aditivas!)
  const isAdditive = metric.type === 'sum' || metric.type === 'count';
  const totalBase = isAdditive
    ? metric.unit === 'COUNT'
      ? BigInt(items.reduce((a, i) => a + i.valueCount, 0))
      : items.reduce((a, i) => a + (i.valueCents ?? 0n), 0n)
    : 0n;
  const trimmed =
    isAdditive && items.length > 8
      ? [
          ...items.slice(0, 7),
          {
            key: '__other__',
            label: 'Outros',
            valueCents: metric.unit === 'COUNT' ? null : items.slice(7).reduce((a, i) => a + (i.valueCents ?? 0n), 0n),
            valueCount: items.slice(7).reduce((a, i) => a + i.valueCount, 0),
            sharePercentUnits: null,
            knownCount: items.slice(7).reduce((a, i) => a + i.knownCount, 0),
            totalCount: items.slice(7).reduce((a, i) => a + i.totalCount, 0),
            status: items.slice(7).some(i => i.status !== 'ok') ? ('partial' as const) : ('ok' as const),
          },
        ]
      : items;
  if (isAdditive && totalBase > 0n) {
    for (const item of trimmed) {
      const part = metric.unit === 'COUNT' ? BigInt(item.valueCount) : (item.valueCents ?? 0n);
      item.sharePercentUnits = percentTenthsHalfUp(part, totalBase);
    }
  }
  return trimmed;
}

export function pickActiveMetricKey(
  tab: ReportTab,
  requested: string | null,
  tabMetricKeys: Record<ReportTab, string[]>,
  metrics: Record<string, ReportMetricSpec>,
): string {
  const candidates = tabMetricKeys[tab] ?? [];
  if (requested && candidates.includes(requested) && metrics[requested] && metrics[requested].status !== 'na') {
    return requested;
  }
  const firstApplicable = candidates.find(k => metrics[k] && metrics[k].status !== 'na');
  return firstApplicable ?? candidates[0] ?? 'sold';
}

export function buildReportsModel(dataset: ReportDataset, f: ReportFiltersInput): ReportModel {
  const range = resolvePeriodRange(f.period, f.from, f.to, f.today);
  const compareRange = resolveCompareRange(f.compare, range);

  const cur = buildCoreMetrics(dataset, f, range);
  const prev = compareRange ? buildCoreMetrics(dataset, f, compareRange) : null;

  if (prev) {
    for (const key of Object.keys(cur.metrics)) {
      cur.metrics[key].delta = computeDelta(cur.metrics[key], prev.metrics[key]);
    }
  }

  const allowedTabs = allowedTabsForView(f.view, dataset.ownCommissions.length > 0);
  const tab = allowedTabs.includes(f.tab) ? f.tab : allowedTabs[0];
  const tabDefs = tabMetricsForView(f.view);
  const activeMetricKey = pickActiveMetricKey(tab, f.metric, tabDefs.all, cur.metrics);
  const activeMetric = cur.metrics[activeMetricKey];

  const series = activeMetric && activeMetric.status !== 'na' && activeMetric.dateBasis === 'flow' && activeMetric.type !== 'rate'
    ? buildSeries(activeMetric, prev?.metrics[activeMetricKey], range, f.today)
    : [];
  const distribution = activeMetric && activeMetric.status !== 'na' && activeMetric.type !== 'rate'
    ? buildDistribution(activeMetric, f.groupBy)
    : [];

  // Filter options exclusivamente dos registros autorizados presentes no dataset!
  const artistOpts = new Map<string, string>();
  const sellerOpts = new Map<string, string>();
  const teamOpts = new Map<string, string>();
  const ufs = new Set<string>();
  const cityMap = new Map<string, string>();
  const venueOpts = new Map<string, string>();
  for (const s of dataset.shows) {
    artistOpts.set(s.artistId, s.artistName);
    if (f.view === 'admin' || f.view === 'team') sellerOpts.set(s.ownerPersonId, s.ownerName);
    if (s.financeTeamId) teamOpts.set(s.financeTeamId, s.financeTeamName);
    if (s.uf) ufs.add(s.uf);
    if (s.city) {
      const ck = canonicalCityKey(s.city, s.uf, s.country);
      const label = formatCityLabel(s.city, s.uf, s.country);
      const prev = cityMap.get(ck);
      if (!prev || (/[^\x00-\x7f]/.test(label) && !/[^\x00-\x7f]/.test(prev))) {
        cityMap.set(ck, label);
      }
    }
    if (s.venueId && s.venueName) venueOpts.set(s.venueId, s.venueName);
  }

  const ownCommFiltered = dataset.ownCommissions.filter(c => {
    if (!range.from && !range.to) return true;
    return inRange(c.lastPaidDate, range) || inRange(c.saleDate, range);
  });
  const ownCommPaid = dataset.ownCommissions
    .filter(c => inRange(c.lastPaidDate, range))
    .reduce((acc, c) => acc + c.paidCents, 0n);
  const estKnown = ownCommFiltered.filter(c => c.estimatedCents !== null);
  const dueKnown = ownCommFiltered.filter(c => c.dueCents !== null);
  const openKnown = ownCommFiltered.filter(c => c.openCents !== null);

  return {
    range,
    compareRange,
    metrics: cur.metrics,
    activeMetricKey,
    allowedTabs,
    tabMetricKeys: tabDefs.all,
    primaryMetricKeys: tabDefs.primary,
    series,
    distribution,
    rankingSellers: cur.rankingSellers,
    rankingArtists: cur.rankingArtists,
    beneficiaries: cur.beneficiaries,
    recurrence: cur.recurrence,
    pendingUnattributed: cur.pendingUnattributed,
    nineOwnSummary: cur.nineOwnSummary,
    ownCommissions: {
      rows: ownCommFiltered,
      estimatedCents: estKnown.length ? estKnown.reduce((a, c) => a + (c.estimatedCents ?? 0n), 0n) : (ownCommFiltered.length ? null : 0n),
      dueCents: dueKnown.length ? dueKnown.reduce((a, c) => a + (c.dueCents ?? 0n), 0n) : (ownCommFiltered.length ? null : 0n),
      paidCents: ownCommPaid,
      openCents: openKnown.length ? openKnown.reduce((a, c) => a + (c.openCents ?? 0n), 0n) : (ownCommFiltered.length ? null : 0n),
      hasPartialBase: estKnown.length < ownCommFiltered.length || dueKnown.length < ownCommFiltered.length,
    },
    filterOptions: {
      artists: [...artistOpts.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      sellers: [...sellerOpts.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      teams: [...teamOpts.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      ufs: [...ufs].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cities: [...cityMap.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      venues: [...venueOpts.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    },
  };
}
