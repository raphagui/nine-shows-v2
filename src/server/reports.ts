import 'server-only';
import {
  amountFromPercent,
  formatCents,
  isCivilDate,
  resolveDealTotal,
  resolveEffectiveShowPhase,
  resolveShowValue,
  todaySaoPaulo,
} from '@/domain/commercial';
import {
  computeDealReceiptAccount,
  computeShowFinancePosition,
  computeTeamFeeSummary,
  resolveActiveCareerRule,
  resolveShowEconomicRuleDate,
  resolveShowFinanceTeamId, economicScope, historicalBooks, commissionBooks, teamFeeDebtor,
  resolveShowReceiptAndTransferInputs,
  type CareerRuleSnapshot,
  type CareerShareRuleItem,
  type ReceiptInput,
} from '@/domain/finance';
import {
  artistsForAction,
  canOpenShowProduction,
  canReadShowCommercial,
  membershipsAt,
} from '@/domain/policy';
import { computeEntryBalance } from '@/domain/production';
import {
  reportCache,
  buildCsvDocument,
  buildReportsModel,
  formatMetricValue,
  formatTenthsPercent,
  REPORT_METRIC_CATALOG,
  type ReportCompareMode,
  type ReportCostOpenFact,
  type ReportCostPaymentFact,
  type ReportDataset,
  type ReportDealInput,
  type ReportFiltersInput,
  type ReportInstallmentFact,
  type ReportMetricSpec,
  type ReportObligationPaymentFact,
  type ReportOwnCommissionRow,
  type ReportPeriodPreset,
  type ReportRankingSellerFact,
  type ReportRankMetric,
  type ReportReceiptFact,
  type ReportScopeFilter,
  type ReportShowInput,
  type ReportTab,
  type ReportTeamFeeEntryFact,
  type ReportTransferFact,
  type ReportViewMode,
} from '@/domain/reports';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from './access';
import { resolveNineTeamId } from './finance';
import { forbidden } from './problems';
import { toProductionAuthShow } from './production';

type Tx = Prisma.TransactionClient;

const participant = { organization: { participates: true } } as const;

function parseMoneyMapJson(raw: Prisma.JsonValue | null | undefined): Record<string, bigint> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, bigint> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    try {
      out[k] = BigInt(String(v));
    } catch {
      continue;
    }
  }
  return out;
}

function parseCareerSharesJson(raw: Prisma.JsonValue): CareerShareRuleItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CareerShareRuleItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const personId = typeof obj.personId === 'string' ? obj.personId : '';
    const name = typeof obj.name === 'string' ? obj.name : 'Participante';
    if (!personId) continue;
    try {
      out.push({ personId, name, units: BigInt(String(obj.units ?? '0')) });
    } catch {
      continue;
    }
  }
  return out;
}

function parseClosureCareerRows(raw: Prisma.JsonValue): Array<{ personId: string; name: string; amountCents: bigint }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const obj = raw as Record<string, unknown>;
  const lines = Array.isArray(obj.lines) ? obj.lines : [];
  const out: Array<{ personId: string; name: string; amountCents: bigint }> = [];
  for (const l of lines) {
    if (!l || typeof l !== 'object') continue;
    const rec = l as Record<string, unknown>;
    if (rec.kind !== 'CAREER_SHARE') continue;
    const personId = typeof rec.creditorPersonId === 'string' ? rec.creditorPersonId : '';
    const name = typeof rec.creditorName === 'string' ? rec.creditorName : 'Beneficiário';
    try {
      out.push({ personId, name, amountCents: BigInt(String(rec.dueCents ?? '0')) });
    } catch {
      continue;
    }
  }
  return out;
}

function parseClosureSharesTotal(raw: Prisma.JsonValue, fallback: bigint): bigint {
  const rows = parseClosureCareerRows(raw);
  if (rows.length) return rows.reduce((acc, r) => acc + r.amountCents, 0n);
  return fallback;
}

function toCivilSaoPaulo(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find(p => p.type === 'year')?.value ?? '1970';
  const m = parts.find(p => p.type === 'month')?.value ?? '01';
  const d = parts.find(p => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function extractCanceledDate(
  revisions: ReadonlyArray<{ kind: string; snapshot: Prisma.JsonValue; at: Date }>,
): string | null {
  let latest: Date | null = null;
  for (const rev of revisions) {
    if (rev.kind !== 'show.phase.changed' && rev.kind !== 'show.canceled') continue;
    const snap = rev.snapshot && typeof rev.snapshot === 'object' && !Array.isArray(rev.snapshot)
      ? (rev.snapshot as Record<string, unknown>)
      : null;
    const after = snap?.after && typeof snap.after === 'object' && !Array.isArray(snap.after)
      ? (snap.after as Record<string, unknown>)
      : snap;
    if (after?.phase === 'CANCELED' || rev.kind === 'show.canceled') {
      if (!latest || rev.at > latest) latest = rev.at;
    }
  }
  return latest ? toCivilSaoPaulo(latest) : null;
}

function extractOutcomeDate(
  show: {
    phase: string;
    commercialDate: string | null;
    updatedAt: Date;
    termRevisions: ReadonlyArray<{ kind: string; snapshot: Prisma.JsonValue; at: Date }>;
  },
  effectivePhase: string,
  saleDate: string | null,
): string | null {
  if (saleDate) return saleDate;
  if (effectivePhase === 'CANCELED') return extractCanceledDate(show.termRevisions) ?? toCivilSaoPaulo(show.updatedAt);
  if (effectivePhase === 'EXPIRED') return show.commercialDate ?? toCivilSaoPaulo(show.updatedAt);
  return null;
}

export function allowedReportViewModes(session: Session): ReportViewMode[] {
  if (!session.identity.active) return [];
  const modes: ReportViewMode[] = [];
  if (session.identity.nineAdmin && session.teamId === null) {
    modes.push('admin');
  }
  if (session.identity.nineAdmin && session.teamId !== null) {
    modes.push('team');
  }
  const activeMemberships = membershipsAt(session.identity, session.teamId);
  const hasManager = activeMemberships.some(m => m.role === 'MANAGER');
  const hasFinance = activeMemberships.some(m => m.role === 'FINANCE');
  const hasSeller = activeMemberships.some(m => m.role === 'SELLER');
  const hasProducer = activeMemberships.some(m => m.role === 'PRODUCER');
  const hasArtist = activeMemberships.some(m => m.role === 'ARTIST');

  if ((hasManager || hasFinance) && !modes.includes('team')) modes.push('team');
  if (hasSeller && !modes.includes('seller')) modes.push('seller');
  if (hasProducer && !modes.includes('producer')) modes.push('producer');
  if (hasArtist && !modes.includes('artist')) modes.push('artist');
  if (session.identity.nineAdmin && !modes.includes('admin')) modes.push('admin');
  return modes;
}

async function hasOwnHistoricalFacts(tx: Tx, personId: string): Promise<boolean> {
  const ownDeal = await tx.deal.findFirst({
    where: {
      team: participant,
      OR: [
        { ownerPersonId: personId },
        { shows: { some: { economicTerms: { some: { commissionPersonId: personId } } } } },
        {
          shows: {
            some: {
              obligationPayments: {
                some: {
                  voidedAt: null,
                  obligationKind: 'COMMISSION',
                  OR: [
                    { creditorPersonId: personId },
                    { recipientPersonId: personId },
                  ],
                },
              },
            },
          },
        },
      ],
    },
    select: { id: true },
  });
  return Boolean(ownDeal);
}

export async function canAccessReports(tx: Tx, session: Session): Promise<boolean> {
  if (!session.identity.active) return false;
  if (allowedReportViewModes(session).length > 0) return true;
  // G08: conta ativa com autoria de venda ou comissão histórica pode abrir Minhas comissões / Minhas vendas!
  return hasOwnHistoricalFacts(tx, session.identity.personId);
}

export type ReportQueryParams = {
  view?: string;
  scope?: string;
  period?: string;
  from?: string;
  to?: string;
  compare?: string;
  tab?: string;
  metric?: string;
  artistId?: string;
  sellerId?: string;
  teamId?: string;
  uf?: string;
  city?: string;
  venueId?: string;
  q?: string;
  groupBy?: string;
  rankMetric?: string;
  drillMetric?: string;
  drillMonth?: string;
  drillGroup?: string;
};

const validViews: readonly ReportViewMode[] = ['admin', 'team', 'seller', 'artist', 'producer'];
const validScopes: readonly ReportScopeFilter[] = ['full', 'all', 'external_intermediated', 'external_accompanied', 'own'];
const validTabs: readonly ReportTab[] = ['overview', 'commercial', 'artists', 'finance', 'costs', 'commissions'];
const validPeriods: readonly ReportPeriodPreset[] = ['this_month', 'last_month', 'quarter', 'year', 'all', 'custom'];
const validCompares: readonly ReportCompareMode[] = ['none', 'prev', 'yoy'];
const validGroups = ['artist', 'seller', 'city', 'uf', 'venue', 'team', 'beneficiary'] as const;
const validRanks: readonly ReportRankMetric[] = ['cache', 'count', 'gross'];

function normalizeFilters(
  params: ReportQueryParams,
  allowedViews: ReportViewMode[],
  today: string,
): ReportFiltersInput {
  const rawView = params.view as ReportViewMode | undefined;
  const view: ReportViewMode =
    rawView && validViews.includes(rawView) && allowedViews.includes(rawView)
      ? rawView
      : (allowedViews[0] ?? 'seller');

  const rawScope = params.scope as ReportScopeFilter | undefined;
  const scope: ReportScopeFilter =
    view === 'admin'
      ? (rawScope && validScopes.includes(rawScope) && rawScope !== 'own' ? rawScope : 'full')
      : 'own';

  const rawPeriod = params.period as ReportPeriodPreset | undefined;
  const period: ReportPeriodPreset =
    rawPeriod && validPeriods.includes(rawPeriod) ? rawPeriod : 'year';

  const rawCompare = params.compare as ReportCompareMode | undefined;
  const compare: ReportCompareMode =
    rawCompare && validCompares.includes(rawCompare) ? rawCompare : 'none';

  const rawTab = params.tab as ReportTab | undefined;
  const tab: ReportTab = rawTab && validTabs.includes(rawTab) ? rawTab : 'overview';

  const rawGroup = params.groupBy as typeof validGroups[number] | undefined;
  const groupBy = rawGroup && (validGroups as readonly string[]).includes(rawGroup) ? rawGroup : 'artist';

  const rawRank = params.rankMetric as ReportRankMetric | undefined;
  const rankMetric: ReportRankMetric = rawRank && validRanks.includes(rawRank) ? rawRank : 'cache';

  return {
    view,
    scope,
    period,
    from: params.from && isCivilDate(params.from) ? params.from : null,
    to: params.to && isCivilDate(params.to) ? params.to : null,
    compare,
    tab,
    metric: params.metric?.trim() || null,
    artistId: params.artistId?.trim() || null,
    sellerId: params.sellerId?.trim() || null,
    teamId: params.teamId?.trim() || null,
    uf: params.uf?.trim() || null,
    city: params.city?.trim() || null,
    venueId: params.venueId?.trim() || null,
    q: (params.q ?? '').trim().slice(0, 160),
    groupBy,
    rankMetric,
    today,
  };
}

function serializeMetric(spec: ReportMetricSpec) {
  return {
    id: spec.id,
    catalogId: spec.catalogId,
    label: spec.label,
    shortLabel: spec.shortLabel,
    description: spec.description,
    unit: spec.unit,
    type: spec.type,
    dateBasis: spec.dateBasis,
    status: spec.status,
    valueCents: spec.valueCents !== null ? spec.valueCents.toString() : null,
    valueCount: spec.valueCount,
    valuePercentUnits: spec.valuePercentUnits !== null ? spec.valuePercentUnits.toString() : null,
    displayValue: formatMetricValue(spec),
    numerator: spec.numerator !== null ? String(spec.numerator) : null,
    denominator: spec.denominator !== null ? String(spec.denominator) : null,
    knownCount: spec.knownCount,
    totalCount: spec.totalCount,
    coverageLabel: spec.coverageLabel,
    neutralDelta: spec.neutralDelta,
    delta: spec.delta,
    entries: spec.entries.map(e => ({
      id: e.id,
      showId: e.showId,
      dealId: e.dealId,
      label: e.label,
      sublabel: e.sublabel,
      date: e.date,
      kind: e.kind,
      amountCents: e.amountCents !== null ? e.amountCents.toString() : null,
      displayAmount:
        spec.unit === 'BRL'
          ? formatCents(e.amountCents, 'Sem base')
          : e.unitCount !== null
            ? String(e.unitCount)
            : 'Sem base',
      unitCount: e.unitCount,
      groupKey: e.groupKey,
      artistId: e.artistId,
      artistName: e.artistName,
      sellerName: e.sellerName,
      teamName: e.teamName,
      uf: e.uf,
      city: e.city,
      venueName: e.venueName,
      href: e.href,
    })),
  };
}

export type SerializedReportPayload = Awaited<ReturnType<typeof getReportsPayload>>;

export async function getReportsPayload(
  tx: Tx,
  session: Session,
  params: ReportQueryParams = {},
) {
  if (!session.identity.active) throw forbidden();
  const baseViews = allowedReportViewModes(session);
  const needsG08Seller = !baseViews.includes('seller') && await hasOwnHistoricalFacts(tx, session.identity.personId);
  const allowedViews: ReportViewMode[] = needsG08Seller ? [...baseViews, 'seller'] : baseViews;
  if (allowedViews.length === 0) throw forbidden();
  const today = todaySaoPaulo();
  const filters = normalizeFilters(params, allowedViews, today);

  const nineTeamId = await resolveNineTeamId(tx);
  const personId = session.identity.personId;
  const isAdmin = filters.view === 'admin' && session.identity.nineAdmin;
  const isTeam = filters.view === 'team';
  const isSeller = filters.view === 'seller';
  const isArtist = filters.view === 'artist';
  const isProducer = filters.view === 'producer';
  const activeTeamId = session.teamId;

  const canViewAllCommissions =
    isAdmin || (session.identity.nineAdmin && (activeTeamId === null || activeTeamId === nineTeamId));
  const canViewNineOwnSummary = isAdmin || (isTeam && activeTeamId === nineTeamId);

  // Batch único de dados canônicos (zero N+1 e zero Pix/paymentDestination selecionado!)
  const [dealsRaw, teamsRaw, careerRulesRaw, peopleNamesRaw] = await Promise.all([
    tx.deal.findMany({
      where: { team: participant },
      include: {
        team: { select: { id: true, name: true, organization: { select: { name: true } } } },
        owner: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
        installments: { orderBy: [{ position: 'asc' }] },
        priceAttributions: { orderBy: [{ version: 'desc' }], take: 1 },
        evidences: {
          include: { scopes: { select: { showId: true } } },
          orderBy: [{ recordedAt: 'asc' }],
        },
        receipts: {
          where: { voidedAt: null },
          select: {
            id: true,
            kind: true,
            amountCents: true,
            receivedAt: true,
            book: true,
            holderIsNineOrg: true,
            holderPersonId: true,
            holderTeamId: true,
            signalEvidenceId: true,
            installmentId: true,
            originShowId: true,
            splitGroupId: true,
            attributions: { orderBy: [{ version: 'desc' }], take: 1, select: { values: true } },
          },
          orderBy: [{ receivedAt: 'asc' }],
        },
        teamTransfers: {
          where: { voidedAt: null },
          select: {
            id: true,
            showId: true,
            fromTeamId: true,
            toTeamId: true,
            amountCents: true,
            transferredAt: true,
            holderDivergent: true,
            fromTeam: { select: { id: true, name: true } },
            toTeam: { select: { id: true, name: true } },
          },
          orderBy: [{ transferredAt: 'asc' }],
        },
        shows: {
          include: {
            artist: { select: { id: true, name: true, personId: true } },
            artistTeam: { select: { id: true, name: true } },
            financeTeam: { select: { id: true, name: true } },
            productionTeam: { select: { id: true, name: true } },
            venue: { select: { id: true, name: true, city: true, region: true, country: true } },
            confirmedEvidence: { select: { id: true, type: true, paidAt: true, recordedAt: true } },
            termRevisions: {
              where: { kind: { in: ['show.phase.changed', 'show.canceled'] } },
              select: { kind: true, snapshot: true, at: true },
              orderBy: [{ at: 'desc' }],
            },
            economicTerms: {
              orderBy: [{ version: 'desc' }],
              select: {
                createdAt: true,
                teamId: true,
                scope: true,
                soldDate: true,
                explicitRule: true,
                careerRuleId: true,
                payerIsNineOrg: true,
                payerPersonId: true,
                holderIsNineOrg: true,
                holderPersonId: true,
                feeUnits: true,
                feeIsNineOrg: true,
                feePersonId: true,
                feeSpecific: true,
                commissionUnits: true,
                commissionPersonId: true,
                commissionSpecific: true,
                compositionMode: true,
                baseFeeCents: true,
                logisticsBudgetCents: true,
                canceledTermsConfirmed: true,
                canceledFeeCents: true,
                canceledCommissionCents: true,
                team: { select: { id: true, name: true } },
              },
            },
            obligationPayments: {
              where: { voidedAt: null },
              select: {
                id: true,
                teamId: true,
                recordedAt: true,
                obligationKind: true,
                obligationKey: true,
                settlementType: true,
                amountCents: true,
                coverageKind: true,
                coverageCents: true,
                paidAt: true,
                recipientPersonId: true,
                recipientName: true,
                creditorPersonId: true,
                creditorIsNineOrg: true,
                divergence: true,
                team: { select: { id: true, name: true } },
                creditorPerson: { select: { id: true, name: true } },
              },
              orderBy: [{ paidAt: 'asc' }],
            },
            productionEntries: {
              where: { removedAt: null },
              select: {
                id: true,
                ownerTeamId: true,
                description: true,
                kind: true,
                amountCents: true,
                funding: true,
                costCategory: true,
                payeeIsNineOrg: true,
                receiverPersonId: true,
                payeeNameFree: true,
                personId: true,
                payeeNameSnapshot: true,
                person: { select: { id: true, name: true } },
                receiverPerson: { select: { id: true, name: true } },
                payments: {
                  where: { voidedAt: null },
                  select: {
                    id: true,
                    amountCents: true,
                    divergence: true,
                    alreadyPaid: true,
                    paidAt: true,
                    recipientPersonId: true,
                    recipientName: true,
                  },
                  orderBy: [{ paidAt: 'asc' }],
                },
              },
            },
            teamFeeRules: {
              orderBy: [{ version: 'desc' }],
              take: 1,
              select: {
                mode: true,
                fixedAmountCents: true,
                percentUnits: true,
                debtorTeamId: true,
              },
            },
            teamFeeEntries: {
              where: { voidedAt: null },
              select: {
                id: true,
                debtorTeamId: true,
                amountCents: true,
                status: true,
                conferenceStatus: true,
                holderIsNineOrg: true,
                holderPersonId: true,
                holderDivergent: true,
                paidAt: true,
                debtorTeam: { select: { id: true, name: true } },
              },
              orderBy: [{ paidAt: 'asc' }],
            },
            financialClosures: {
              orderBy: [{ version: 'desc' }],
              select: {
                teamId: true,
                version: true,
                closedAt: true,
                reviewOpen: true,
                resultCents: true,
                snapshot: true,
                artistDocumentId: true,
              },
            },
          },
          orderBy: [{ id: 'asc' }],
        },
      },
      orderBy: [{ createdAt: 'asc' }],
    }),
    tx.team.findMany({
      where: participant,
      select: { id: true, name: true },
    }),
    tx.artistCareerRule.findMany({
      orderBy: [{ effectiveDate: 'desc' }, { version: 'desc' }],
    }),
    tx.person.findMany({
      select: { id: true, name: true },
    }),
  ]);

  const teamNameMap = new Map(teamsRaw.map(t => [t.id, t.name]));
  const personNameMap = new Map(peopleNamesRaw.map(p => [p.id, p.name]));

  const rulesByArtist = new Map<string, CareerRuleSnapshot[]>();
  for (const r of careerRulesRaw) {
    const arr = rulesByArtist.get(r.artistId) ?? [];
    arr.push({
      id: r.id,
      version: r.version,
      effectiveDate: r.effectiveDate,
      artistPayeePersonId: r.artistPayeePersonId,
      defaultFeeUnits: r.defaultFeeUnits,
      defaultFeePersonId: r.defaultFeePersonId,
      defaultCommissionUnits: r.defaultCommissionUnits,
      defaultPayerPersonId: r.defaultPayerPersonId,
      defaultHolderPersonId: r.defaultHolderPersonId,
      defaultExternalFeeMode: r.defaultExternalFeeMode,
      defaultExternalFeeAmountCents: r.defaultExternalFeeAmountCents,
      defaultExternalFeePercentUnits: r.defaultExternalFeePercentUnits,
      shares: parseCareerSharesJson(r.shares),
    });
    rulesByArtist.set(r.artistId, arr);
  }

  // Conjuntos de escopo por papel (autorização ANTES de construir dataset!)
  const teamFinanceArtists = activeTeamId ? new Set(artistsForAction(session.identity, activeTeamId, 'finance.read')) : new Set<string>();
  const teamProductionArtists = activeTeamId ? new Set(artistsForAction(session.identity, activeTeamId, 'production.read')) : new Set<string>();
  const artistOwnArtists = activeTeamId ? new Set(artistsForAction(session.identity, activeTeamId, 'agenda.read')) : new Set<string>();
  const hasFinanceRole = Boolean(activeTeamId && membershipsAt(session.identity, activeTeamId).some(m => m.role === 'FINANCE'));
  const hasSellerRole = Boolean(activeTeamId && membershipsAt(session.identity, activeTeamId).some(m => m.role === 'SELLER'));

  const hasShowFinanceScope = (deal: typeof dealsRaw[number], show: typeof dealsRaw[number]['shows'][number]): boolean => {
    if (isAdmin) return true;
    if (!isTeam || !activeTeamId) return false;
    const finTeamId = resolveShowFinanceTeamId(show);
    return (session.identity.nineAdmin || teamFinanceArtists.has(show.artistId)) && (finTeamId === activeTeamId || historicalBooks(show, deal).has(activeTeamId));
  };

  const hasShowCommercialScope = (deal: typeof dealsRaw[number], show: typeof dealsRaw[number]['shows'][number]): boolean => {
    if (isAdmin) return true;
    if (!isTeam || !activeTeamId) return false;
    if (session.identity.nineAdmin && activeTeamId === nineTeamId) {
      return deal.teamId === nineTeamId || show.artistTeamId === nineTeamId;
    }
    return canReadShowCommercial(session.identity, activeTeamId, deal, show);
  };

  const hasShowProductionScope = (deal: typeof dealsRaw[number], show: typeof dealsRaw[number]['shows'][number]): boolean => {
    if (isAdmin) return true;
    if (!isTeam || !activeTeamId) return false;
    const finTeamId = resolveShowFinanceTeamId(show);
    if (session.identity.nineAdmin && activeTeamId === nineTeamId) {
      return show.productionTeamId === nineTeamId || finTeamId === nineTeamId || show.artistTeamId === nineTeamId;
    }
    return (show.productionTeamId === activeTeamId || show.artistTeamId === activeTeamId) && teamProductionArtists.has(show.artistId);
  };

  const hasFullDealFinanceScope = (deal: typeof dealsRaw[number]): boolean =>
    deal.shows.length > 0 && deal.shows.every(s => hasShowFinanceScope(deal, s));

  const hasFullDealReadScope = (deal: typeof dealsRaw[number]): boolean =>
    deal.shows.length > 0 && deal.shows.every(s => hasShowFinanceScope(deal, s) || hasShowCommercialScope(deal, s));

  const canSeeShowInView = (deal: typeof dealsRaw[number], show: typeof dealsRaw[number]['shows'][number]): boolean => {
    if (isAdmin) return true;
    if (isTeam && activeTeamId) {
      return (
        hasShowFinanceScope(deal, show) ||
        hasShowCommercialScope(deal, show) ||
        hasShowProductionScope(deal, show)
      );
    }
    if (isSeller) {
      return deal.ownerPersonId === personId;
    }
    if (isProducer && activeTeamId) {
      return show.confirmedEvidenceId !== null && show.productionTeamId === activeTeamId &&
        show.productionResponsiblePersonId === personId &&
        artistsForAction(session.identity, activeTeamId, 'production.operate').includes(show.artistId);
    }
    if (isArtist && activeTeamId) {
      return show.artist.personId === personId && artistOwnArtists.has(show.artistId);
    }
    return false;
  };

  // Ranking V55: calculado somente de apresentações confirmadas vigentes no escopo autorizado (sem vazar clientes/comissões!)
  const rankingSellerFacts: ReportRankingSellerFact[] = [];
  const datasetDeals: ReportDealInput[] = [];
  const datasetShows: ReportShowInput[] = [];
  const bookPositions: ReportShowInput[] = [];
  const datasetReceipts: ReportReceiptFact[] = [];
  const datasetInstallments: ReportInstallmentFact[] = [];
  const datasetTransfers: ReportTransferFact[] = [];
  const datasetOblPayments: ReportObligationPaymentFact[] = [];
  const datasetTeamFeeEntries: ReportTeamFeeEntryFact[] = [];
  const datasetCostPayments: ReportCostPaymentFact[] = [];
  const datasetCostOpen: ReportCostOpenFact[] = [];
  const ownCommissions: ReportOwnCommissionRow[] = [];

  for (const deal of dealsRaw) {
    const dealTotal = resolveDealTotal(deal).total;
    const priceAttrMap = parseMoneyMapJson(deal.priceAttributions[0]?.values);
    const dealSaleDate = (() => {
      const firstConf = deal.shows.map(s => s.confirmedEvidence).filter(Boolean).sort((a, b) => a!.recordedAt.getTime() - b!.recordedAt.getTime())[0];
      if (!firstConf) return null;
      return firstConf.paidAt && isCivilDate(firstConf.paidAt) ? firstConf.paidAt : toCivilSaoPaulo(firstConf.recordedAt);
    })();
    const showPhases = deal.shows.map(s => resolveEffectiveShowPhase(s, today));
    const allCanceled = deal.shows.length > 0 && showPhases.every(p => p === 'CANCELED');
    const hasAnyConfirmed = deal.shows.some(s => s.confirmedEvidenceId !== null);

    // Ranking facts (V55: somente ADMIN Nine OU SELLER com equipe ativa para o próprio escopo/equipe!)
    const canContributeToRanking =
      isAdmin ||
      (isSeller && activeTeamId !== null && hasSellerRole && (deal.teamId === activeTeamId || (activeTeamId === nineTeamId && deal.commercialOrigin === 'NINE')));

    const dealDatedInstallmentsTotal = deal.installments.reduce((acc, inst) => {
      if (!inst.dueDate) return acc;
      if (inst.amountCents !== null) return acc + inst.amountCents;
      if (inst.percentUnits !== null && dealTotal !== null) {
        return acc + (amountFromPercent(dealTotal, inst.percentUnits) ?? 0n);
      }
      return acc;
    }, 0n);

    const receiptInputs: ReceiptInput[] = deal.receipts.map(r => ({
      id: r.id,
      kind: r.kind,
      amountCents: r.amountCents,
      receivedAt: r.receivedAt,
      book: r.book,
      holderIsNineOrg: r.holderIsNineOrg,
      holderPersonId: r.holderPersonId,
      holderTeamId: r.holderTeamId,
      holderName:
        r.book === 'INTERNAL'
          ? (r.holderIsNineOrg ? 'Nine Shows' : (personNameMap.get(r.holderPersonId ?? '') ?? 'Pessoa'))
          : r.book === 'EXTERNAL'
            ? (teamNameMap.get(r.holderTeamId ?? '') ?? 'Equipe')
            : 'Não identificado',
      signalEvidenceId: r.signalEvidenceId,
      installmentId: r.installmentId,
      originShowId: r.originShowId,
      splitGroupId: r.splitGroupId,
      note: null,
      voided: false,
      attributions: parseMoneyMapJson(r.attributions[0]?.values),
    }));

    const receiptAccount = computeDealReceiptAccount({
      dealTotalCents: dealTotal,
      showIds: deal.shows.map(s => s.id),
      allCanceled,
      installments: deal.installments.map(i => ({
        id: i.id,
        position: i.position,
        amountCents: i.amountCents,
        percentUnits: i.percentUnits,
        dueDate: i.dueDate,
      })),
      signals: deal.evidences
        .filter(ev => ev.type === 'SIGNAL' && ev.amountCents !== null && ev.paidAt !== null)
        .map(ev => ({
          id: ev.id,
          amountCents: ev.amountCents!,
          paidAt: ev.paidAt!,
          scopeShowIds: ev.scopes.map(sc => sc.showId),
          latestConferenceStatus: ev.checkStatus,
          latestConferenceNote: null,
        })),
      receipts: receiptInputs,
    });

    const showFinanceTeamMap = new Map(deal.shows.map(s => [s.id, resolveShowFinanceTeamId(s)]));
    const dealShowIds = deal.shows.map(s => s.id);
    const showById = new Map(deal.shows.map(s => [s.id, s]));

    const visibleShowsForDeal = deal.shows.filter(s => canSeeShowInView(deal, s));

    // Processa ranking V55 mesmo quando o deal não pertence ao vendedor (somente agregados sem cliente/IDs/comissão!)
    if (canContributeToRanking) {
      for (const s of deal.shows) {
        const effPhase = resolveEffectiveShowPhase(s, today);
        if (!s.confirmedEvidenceId || effPhase === 'CANCELED') continue;
        const saleDate =
          s.confirmedEvidence?.paidAt && isCivilDate(s.confirmedEvidence.paidAt)
            ? s.confirmedEvidence.paidAt
            : s.confirmedEvidence
              ? toCivilSaoPaulo(s.confirmedEvidence.recordedAt)
              : null;
        if (!saleDate) continue;
        const isFullNineArtist = s.artistTeamId === nineTeamId;
        const isNineSold = deal.commercialOrigin === 'NINE' || deal.teamId === nineTeamId;
        const scopeKind: ReportRankingSellerFact['scopeKind'] = isFullNineArtist
          ? 'full'
          : isNineSold
            ? 'external_intermediated'
            : 'external_accompanied';
        if (!isAdmin && activeTeamId === nineTeamId && !isFullNineArtist && !isNineSold) continue;

        const gross =
          deal.shows.length === 1
            ? (resolveShowValue(s) ?? dealTotal)
            : deal.priceMode === 'INDIVIDUAL'
              ? resolveShowValue(s)
              : (priceAttrMap?.[s.id] ?? resolveShowValue(s));
        const book = isAdmin ? resolveShowFinanceTeamId(s) : activeTeamId;
        const cache = reportCache(s, gross, s.economicTerms.find(t => t.teamId === book));
        rankingSellerFacts.push({
          sellerPersonId: deal.ownerPersonId,
          sellerName: deal.owner.name,
          scopeKind,
          teamId: deal.teamId,
          saleDate,
          uf: s.region ?? s.venue?.region ?? '',
          city: s.city ?? s.venue?.city ?? '',
          country: s.country ?? s.venue?.country ?? '',
          venueId: s.venueId,
          artistId: s.artistId,
          artistName: s.artist.name,
          cacheCents: cache,
          grossCents: gross,
        });
      }
    }

    // Coleta Minhas Comissões (UX4-COM-01 + G08 + E74-R01 paridade canônica por livro!)
    for (const s of deal.shows) {
      if (!s.confirmedEvidenceId) continue;
      const finTeamId = resolveShowFinanceTeamId(s);
      const effPhase = resolveEffectiveShowPhase(s, today);
      const saleDate =
        s.confirmedEvidence?.paidAt && isCivilDate(s.confirmedEvidence.paidAt)
          ? s.confirmedEvidence.paidAt
          : s.confirmedEvidence
            ? toCivilSaoPaulo(s.confirmedEvidence.recordedAt)
            : null;
      const matchingPayments = s.obligationPayments.filter(
        p => p.obligationKind === 'COMMISSION' && (p.creditorPersonId === personId || p.recipientPersonId === personId),
      );
      const owner = economicScope(s, finTeamId, null).economicTeamId;
      const teams = commissionBooks(s.economicTerms.filter(t => t.teamId === owner), matchingPayments, personId, deal.ownerPersonId, owner);
      for (const operatingTeamId of teams) {
        const isOperatingNine = operatingTeamId === nineTeamId;
        const termsForTeam = s.economicTerms.find(t => t.teamId === operatingTeamId) ?? null;
        const firstSignal = receiptAccount.signals.find(sig => sig.scopeShowIds.includes(s.id));
        const ruleDate = resolveShowEconomicRuleDate({
          latestTermsSoldDate: termsForTeam?.soldDate,
          confirmedAt: s.confirmedAt,
          confirmedCivilDate: s.confirmedCivilDate,
          closureSnapshot: s.financialClosures.find(c => c.teamId === operatingTeamId)?.snapshot,
          firstSignalPaidAt: firstSignal?.paidAt,
          createdAt: s.createdAt,
        });
        const artistRules = rulesByArtist.get(s.artistId) ?? [];
        const activeRule = resolveActiveCareerRule(
          artistRules,
          ruleDate,
          termsForTeam?.explicitRule ? termsForTeam.careerRuleId : null,
        );
        const defaultScope = s.financeMode;
        const effectiveScope = termsForTeam?.scope ?? defaultScope;
        const payerIsNineOrg = termsForTeam ? termsForTeam.payerIsNineOrg : isOperatingNine && !activeRule?.defaultPayerPersonId;
        const payerPersonId = termsForTeam
          ? termsForTeam.payerPersonId
          : (!payerIsNineOrg ? (activeRule?.defaultPayerPersonId ?? null) : null);
        const holderIsNineOrg = termsForTeam ? termsForTeam.holderIsNineOrg : isOperatingNine && !activeRule?.defaultHolderPersonId;
        const holderPersonId = termsForTeam
          ? termsForTeam.holderPersonId
          : (!holderIsNineOrg ? (activeRule?.defaultHolderPersonId ?? null) : null);

        const canonicalFacts = resolveShowReceiptAndTransferInputs({
          showId: s.id,
          dealShowIds,
          showFinanceTeams: showFinanceTeamMap,
          receiptInputs,
          signals: receiptAccount.signals,
          activeTransfers: deal.teamTransfers,
          operatingTeamId,
          nineTeamId,
          effectiveScope,
          payerIsNineOrg,
          payerPersonId,
        });

        const gross =
          deal.shows.length === 1
            ? (resolveShowValue(s) ?? dealTotal)
            : deal.priceMode === 'INDIVIDUAL'
              ? resolveShowValue(s)
              : (priceAttrMap?.[s.id] ?? resolveShowValue(s));
        const commCosts = s.productionEntries
          .filter(e => e.ownerTeamId === operatingTeamId)
          .map(e => ({
            id: e.id,
            name: e.description,
            kind: e.kind,
            amountCents: e.amountCents,
            funding: e.funding,
            costCategory: e.costCategory,
            hasPayee: Boolean(e.payeeIsNineOrg || e.receiverPersonId || e.payeeNameFree || e.personId || e.payeeNameSnapshot),
            removed: false,
            payments: e.payments.map(p => ({ amountCents: p.amountCents, divergence: p.divergence, voided: false, alreadyPaid: p.alreadyPaid })),
          }));
        const isExtManaged = (s.financeMode === 'EXTERNAL' && !!finTeamId) || s.teamFeeEntries.length > 0 || !!s.teamFeeRules[0]?.debtorTeamId;
        const calcBaseOwn =
          termsForTeam?.compositionMode === 'FEE' || termsForTeam?.compositionMode === 'CLIENT_LOGISTICS'
            ? gross
            : termsForTeam?.compositionMode === 'BREAKDOWN'
              ? termsForTeam.baseFeeCents
              : s.pricingComposition === 'FEE' || s.pricingComposition === 'CLIENT_LOGISTICS'
                ? gross
                : s.pricingComposition === 'BREAKDOWN'
                  ? s.feeCents
                  : s.feeCents;
        const effTeamFeeRule = s.teamFeeRules[0]
          ? {
              mode: s.teamFeeRules[0].mode,
              fixedAmountCents: s.teamFeeRules[0].fixedAmountCents,
              percentUnits: s.teamFeeRules[0].percentUnits,
              debtorTeamId: teamFeeDebtor(s),
              source: 'SHOW_OVERRIDE' as const,
            }
          : activeRule && activeRule.defaultExternalFeeMode !== 'EXEMPT'
            ? {
                mode: activeRule.defaultExternalFeeMode,
                fixedAmountCents: activeRule.defaultExternalFeeAmountCents,
                percentUnits: activeRule.defaultExternalFeePercentUnits,
                debtorTeamId: teamFeeDebtor(s),
                source: 'ARTIST_DEFAULT' as const,
              }
            : null;
        const ownTeamFeeSummary = !isOperatingNine
          ? computeTeamFeeSummary(
              effTeamFeeRule,
              calcBaseOwn,
              s.teamFeeEntries.filter(e => e.debtorTeamId === teamFeeDebtor(s)).map(e => ({
                id: e.id,
                amountCents: e.amountCents,
                status: e.status,
                conferenceStatus: e.conferenceStatus,
                holderIsNineOrg: e.holderIsNineOrg,
                holderPersonId: e.holderPersonId,
                holderDivergent: e.holderDivergent,
                voided: false,
              })),
              isExtManaged,
            )
          : computeTeamFeeSummary(null, null, [], false);

        const pos = computeShowFinancePosition({
          scope: economicScope(s, finTeamId, operatingTeamId), settlement: canonicalFacts.settlement,
          showId: s.id,
          phase: effPhase,
          confirmed: true,
          grossCents: gross,
          commercialComposition: s.pricingComposition,
          commercialFeeCents: s.feeCents,
          commercialLogisticsCents: s.logisticsCents,
          terms: {
            scope: effectiveScope,
            payerIsNineOrg,
            payerPersonId,
            payerName: 'Pagador',
            holderIsNineOrg,
            holderPersonId,
            holderName: 'Titular',
            feeUnits: termsForTeam ? termsForTeam.feeUnits : (activeRule?.defaultFeeUnits ?? null),
            feeIsNineOrg: termsForTeam ? termsForTeam.feeIsNineOrg : !activeRule?.defaultFeePersonId,
            feePersonId: termsForTeam ? termsForTeam.feePersonId : (activeRule?.defaultFeePersonId ?? null),
            feeCreditorName: 'Fee',
            feeCreditorDestination: null,
            feeCreditorDestinationType: null,
            feeSpecific: termsForTeam?.feeSpecific ?? false,
            commissionUnits: termsForTeam ? termsForTeam.commissionUnits : (activeRule?.defaultCommissionUnits ?? null),
            commissionPersonId: termsForTeam?.commissionPersonId ?? deal.ownerPersonId,
            commissionCreditorName: personNameMap.get(termsForTeam?.commissionPersonId ?? deal.ownerPersonId) ?? deal.owner.name,
            commissionCreditorDestination: null,
            commissionCreditorDestinationType: null,
            commissionSpecific: termsForTeam?.commissionSpecific ?? false,
            compositionMode: termsForTeam?.compositionMode ?? null,
            baseFeeCents: termsForTeam?.baseFeeCents ?? null,
            logisticsBudgetCents: termsForTeam?.logisticsBudgetCents ?? null,
            canceledTermsConfirmed: termsForTeam?.canceledTermsConfirmed ?? false,
            canceledFeeCents: termsForTeam?.canceledFeeCents ?? null,
            canceledCommissionCents: termsForTeam?.canceledCommissionCents ?? null,
          },
          careerRule: activeRule,
          careerPayeeMeta: new Map(),
          costs: commCosts,
          obligationPayments: s.obligationPayments
            .filter(p => p.teamId === operatingTeamId)
            .map(p => ({
              id: p.id,
              obligationKind: p.obligationKind,
              obligationKey: p.obligationKey,
              settlementType: p.settlementType,
              amountCents: p.amountCents,
              coverageKind: p.coverageKind,
              coverageCents: p.coverageCents,
              paidAt: p.paidAt,
              recipientPersonId: p.recipientPersonId,
              recipientName: p.recipientName,
              destinationSnapshot: null,
              destinationTypeSnapshot: null,
              divergence: p.divergence,
              note: null,
              voided: false,
            })),
          attributedReceipts: canonicalFacts.attributedReceipts,
          refundedForShowCents: canonicalFacts.refundedForShowCents,
          finesReceivedForShowCents: canonicalFacts.finesReceivedForShowCents,
          finesPaidForShowCents: canonicalFacts.finesPaidForShowCents,
          receiptIssues: canonicalFacts.receiptIssues,
          inboundTransferToShowCents: canonicalFacts.inboundTransferToShowCents,
          pendingInboundTransferCents: canonicalFacts.pendingInboundTransferCents,
          divergentInboundTransferCents: canonicalFacts.divergentInboundTransferCents,
          teamFeeSummary: ownTeamFeeSummary,
          operatingTeamId,
          isNineContext: isOperatingNine,
        });
        const commLine = pos.lines.find(l => l.kind === 'COMMISSION' && l.creditorPersonId === personId);
        const bookMatchingPayments = matchingPayments.filter(p => p.teamId === operatingTeamId);
        const paidForMe = bookMatchingPayments.reduce((acc, p) => acc + p.amountCents, 0n);
        const lastPaidDate = bookMatchingPayments.length ? bookMatchingPayments[bookMatchingPayments.length - 1].paidAt : null;
        const isRevoked = !membershipsAt(session.identity, operatingTeamId).some(m => m.active);
        ownCommissions.push({
          showId: s.id,
          showTitle: s.title,
          artistName: s.artist.name,
          teamId: operatingTeamId,
          teamName: teamNameMap.get(operatingTeamId) ?? 'Equipe',
          saleDate,
          showDate: s.commercialDate,
          phase: effPhase,
          roleKind: commLine || (deal.ownerPersonId === personId && paidForMe === 0n) ? 'CREDITOR' : 'PAYEE',
          estimatedCents: pos.canceledNeedsResolution ? null : (commLine ? commLine.dueCents : null),
          dueCents: pos.canceledNeedsResolution ? null : (commLine ? commLine.dueCents : null),
          paidCents: paidForMe,
          openCents: pos.canceledNeedsResolution ? null : (commLine ? commLine.remainingCents : null),
          lastPaidDate,
          canOpenFinance: activeTeamId === operatingTeamId && hasShowFinanceScope(deal, s),
          revokedTeam: isRevoked && !session.identity.nineAdmin,
        });
      }
    }

    if (visibleShowsForDeal.length === 0) continue;

    const dealShowsInput: ReportShowInput[] = [];
    for (const s of visibleShowsForDeal) {
      const finTeamId = resolveShowFinanceTeamId(s);
      const effPhase = resolveEffectiveShowPhase(s, today);
      const saleDate =
        s.confirmedEvidence?.paidAt && isCivilDate(s.confirmedEvidence.paidAt)
          ? s.confirmedEvidence.paidAt
          : s.confirmedEvidence
            ? toCivilSaoPaulo(s.confirmedEvidence.recordedAt)
            : null;
      const canceledDate = effPhase === 'CANCELED' ? extractCanceledDate(s.termRevisions) : null;
      const outcomeDate = extractOutcomeDate(s, effPhase, saleDate);
      const isFullNineArtist = s.artistTeamId === nineTeamId;
      const isNineSold = deal.commercialOrigin === 'NINE' || deal.teamId === nineTeamId;
      // A venda tem uma linha. Posições econômicas e fechamentos têm uma por livro.
      const primary = isAdmin ? finTeamId : activeTeamId;
      const economicBooks = new Set([...s.economicTerms, ...s.financialClosures, ...s.obligationPayments].map(row => row.teamId));
      const positions = new Set([primary]);
      if (isAdmin) for (const team of economicBooks) positions.add(team);
      for (const operatingTeamId of positions) {
        const isNineManagedFinance = operatingTeamId === nineTeamId;
        const isOperatingNine = operatingTeamId === nineTeamId;
        const showFinCap = hasShowFinanceScope(deal, s);
        const showCommCap = hasShowCommercialScope(deal, s);
        const showProdCap = hasShowProductionScope(deal, s);
        const hasBookAccess = !!operatingTeamId && (isAdmin || (isTeam && showFinCap));

        const gross =
          deal.shows.length === 1
            ? (resolveShowValue(s) ?? dealTotal)
            : deal.priceMode === 'INDIVIDUAL'
              ? resolveShowValue(s)
              : (priceAttrMap?.[s.id] ?? resolveShowValue(s));
        // E74-R01: nunca recorrer a economicTerms[0] de outro livro!
        const latestTerms = s.economicTerms.find(t => t.teamId === operatingTeamId) ?? null;
        const firstSignal = receiptAccount.signals.find(sig => sig.scopeShowIds.includes(s.id));
        const ruleDate = resolveShowEconomicRuleDate({
          latestTermsSoldDate: latestTerms?.soldDate,
          confirmedAt: s.confirmedAt,
          confirmedCivilDate: s.confirmedCivilDate,
          closureSnapshot: s.financialClosures.find(c => c.teamId === operatingTeamId)?.snapshot,
          firstSignalPaidAt: firstSignal?.paidAt,
          createdAt: s.createdAt,
        });
        const artistRules = rulesByArtist.get(s.artistId) ?? [];
        const activeRule = resolveActiveCareerRule(
          artistRules,
          ruleDate,
          latestTerms?.explicitRule ? latestTerms.careerRuleId : null,
        );

        // E74-R01: nunca misturar custos/pagamentos de outra equipe dentro da mesma posição financeira!
        const rawCosts = s.productionEntries.filter(e => (isAdmin && operatingTeamId === primary) || e.ownerTeamId === operatingTeamId);
        const costsKnown = isAdmin || hasBookAccess || (isProducer && rawCosts.length > 0);
        const costInputs = rawCosts.map(e => ({
          id: e.id,
          name: e.description,
          kind: e.kind,
          amountCents: e.amountCents,
          funding: e.funding,
          costCategory: e.costCategory,
          hasPayee: Boolean(e.payeeIsNineOrg || e.receiverPersonId || e.payeeNameFree || e.personId || e.payeeNameSnapshot),
          removed: false,
          payments: e.payments.map(p => ({ amountCents: p.amountCents, divergence: p.divergence, voided: false, alreadyPaid: p.alreadyPaid })),
        }));

        const latestClosure = s.financialClosures.find(c => c.teamId === operatingTeamId) ?? null;

        const calcBaseForTeamFee = (() => {
          if (latestTerms?.compositionMode === 'FEE' || latestTerms?.compositionMode === 'CLIENT_LOGISTICS') return gross;
          if (latestTerms?.compositionMode === 'BREAKDOWN') return latestTerms.baseFeeCents;
          if (s.pricingComposition === 'FEE' || s.pricingComposition === 'CLIENT_LOGISTICS') return gross;
          if (s.pricingComposition === 'BREAKDOWN') return s.feeCents;
          if (s.feeCents !== null) return s.feeCents;
          return null;
        })();

        const isExternalManagedShow =
          (s.financeMode === 'EXTERNAL' && !!finTeamId) || s.teamFeeEntries.length > 0 || !!s.teamFeeRules[0]?.debtorTeamId;

        // Taxa externa (T03 — paridade com src/server/finance.ts L690-742)
        const teamFeeSummary = isExternalManagedShow
          ? computeTeamFeeSummary(
              s.teamFeeRules[0]
                ? {
                    mode: s.teamFeeRules[0].mode,
                    fixedAmountCents: s.teamFeeRules[0].fixedAmountCents,
                    percentUnits: s.teamFeeRules[0].percentUnits,
                    debtorTeamId: teamFeeDebtor(s),
                    source: 'SHOW_OVERRIDE',
                  }
                : activeRule && activeRule.defaultExternalFeeMode !== 'EXEMPT'
                  ? {
                      mode: activeRule.defaultExternalFeeMode,
                      fixedAmountCents: activeRule.defaultExternalFeeAmountCents,
                      percentUnits: activeRule.defaultExternalFeePercentUnits,
                      debtorTeamId: teamFeeDebtor(s),
                      source: 'ARTIST_DEFAULT',
                    }
                  : null,
              calcBaseForTeamFee,
              s.teamFeeEntries.filter(e => e.debtorTeamId === teamFeeDebtor(s)).map(e => ({
                id: e.id,
                amountCents: e.amountCents,
                status: e.status,
                conferenceStatus: e.conferenceStatus,
                holderIsNineOrg: e.holderIsNineOrg,
                holderPersonId: e.holderPersonId,
                holderDivergent: e.holderDivergent,
                voided: false,
              })),
              isExternalManagedShow,
            )
          : computeTeamFeeSummary(null, null, [], false);

        const defaultScope = s.financeMode;
        const effectiveScope = latestTerms?.scope ?? defaultScope;
        const payerIsNineOrg = latestTerms ? latestTerms.payerIsNineOrg : isOperatingNine && !activeRule?.defaultPayerPersonId;
        const payerPersonId = latestTerms
          ? latestTerms.payerPersonId
          : (!payerIsNineOrg ? (activeRule?.defaultPayerPersonId ?? null) : null);
        const holderIsNineOrg = latestTerms ? latestTerms.holderIsNineOrg : isOperatingNine && !activeRule?.defaultHolderPersonId;
        const holderPersonId = latestTerms
          ? latestTerms.holderPersonId
          : (!holderIsNineOrg ? (activeRule?.defaultHolderPersonId ?? null) : null);

        const canonicalFacts = resolveShowReceiptAndTransferInputs({
          showId: s.id,
          dealShowIds,
          showFinanceTeams: showFinanceTeamMap,
          receiptInputs,
          signals: receiptAccount.signals,
          activeTransfers: deal.teamTransfers,
          operatingTeamId,
          nineTeamId,
          effectiveScope,
          payerIsNineOrg,
          payerPersonId,
        });

        // Cálculo canônico completo via computeShowFinancePosition (mesma função e mesmos fatos do Financeiro!)
        const scopedOblPays = s.obligationPayments.filter(p => p.teamId === operatingTeamId);
        const pos = computeShowFinancePosition({
          scope: economicScope(s, finTeamId, operatingTeamId), settlement: canonicalFacts.settlement,
          showId: s.id,
          phase: effPhase,
          confirmed: s.confirmedEvidenceId !== null,
          grossCents: gross,
          commercialComposition: s.pricingComposition,
          commercialFeeCents: s.feeCents,
          commercialLogisticsCents: s.logisticsCents,
          terms: {
            scope: effectiveScope,
            payerIsNineOrg,
            payerPersonId,
            payerName: 'Pagador',
            holderIsNineOrg,
            holderPersonId,
            holderName: 'Titular',
            feeUnits: latestTerms ? latestTerms.feeUnits : (activeRule?.defaultFeeUnits ?? null),
            feeIsNineOrg: latestTerms ? latestTerms.feeIsNineOrg : !activeRule?.defaultFeePersonId,
            feePersonId: latestTerms ? latestTerms.feePersonId : (activeRule?.defaultFeePersonId ?? null),
            feeCreditorName: 'Fee Nine Shows',
            feeCreditorDestination: null,
            feeCreditorDestinationType: null,
            feeSpecific: latestTerms?.feeSpecific ?? false,
            commissionUnits: latestTerms ? latestTerms.commissionUnits : (activeRule?.defaultCommissionUnits ?? null),
            commissionPersonId: latestTerms?.commissionPersonId ?? deal.ownerPersonId,
            commissionCreditorName: personNameMap.get(latestTerms?.commissionPersonId ?? deal.ownerPersonId) ?? deal.owner.name,
            commissionCreditorDestination: null,
            commissionCreditorDestinationType: null,
            commissionSpecific: latestTerms?.commissionSpecific ?? false,
            compositionMode: latestTerms?.compositionMode ?? null,
            baseFeeCents: latestTerms?.baseFeeCents ?? null,
            logisticsBudgetCents: latestTerms?.logisticsBudgetCents ?? null,
            canceledTermsConfirmed: latestTerms?.canceledTermsConfirmed ?? false,
            canceledFeeCents: latestTerms?.canceledFeeCents ?? null,
            canceledCommissionCents: latestTerms?.canceledCommissionCents ?? null,
          },
          careerRule: activeRule,
          careerPayeeMeta: new Map(),
          costs: costInputs.filter((_, i) => rawCosts[i].ownerTeamId === operatingTeamId),
          obligationPayments: scopedOblPays.map(p => ({
            id: p.id,
            obligationKind: p.obligationKind,
            obligationKey: p.obligationKey,
            settlementType: p.settlementType,
            amountCents: p.amountCents,
            coverageKind: p.coverageKind,
            coverageCents: p.coverageCents,
            paidAt: p.paidAt,
            recipientPersonId: p.recipientPersonId,
            recipientName: p.recipientName,
            destinationSnapshot: null,
            destinationTypeSnapshot: null,
            divergence: p.divergence,
            note: null,
            voided: false,
          })),
          attributedReceipts: canonicalFacts.attributedReceipts,
          refundedForShowCents: canonicalFacts.refundedForShowCents,
          finesReceivedForShowCents: canonicalFacts.finesReceivedForShowCents,
          finesPaidForShowCents: canonicalFacts.finesPaidForShowCents,
          receiptIssues: canonicalFacts.receiptIssues,
          inboundTransferToShowCents: canonicalFacts.inboundTransferToShowCents,
          pendingInboundTransferCents: canonicalFacts.pendingInboundTransferCents,
          divergentInboundTransferCents: canonicalFacts.divergentInboundTransferCents,
          teamFeeSummary,
          operatingTeamId,
          isNineContext: isOperatingNine,
        });

        const feeLine = pos.lines.find(l => l.kind === 'FEE') ?? null;
        const commLine = pos.lines.find(l => l.kind === 'COMMISSION') ?? null;
        const expensesDue = costInputs.reduce((acc, c) => acc + (computeEntryBalance(c) ?? 0n), 0n);

        const closedCareerRows = latestClosure ? parseClosureCareerRows(latestClosure.snapshot) : [];
        const closedSharesTotal = latestClosure
          ? parseClosureSharesTotal(latestClosure.snapshot, latestClosure.resultCents)
          : null;
        const artistOwnClosedShare =
          isArtist && latestClosure
            ? closedCareerRows
                .filter(r => r.personId === personId)
                .reduce((acc, r) => acc + r.amountCents, 0n)
            : null;

        // Emissão de trânsito pendente por Show (fonte única via canonicalFacts!)
        const outboundForShow = deal.teamTransfers
          .filter(t => t.showId === s.id && t.fromTeamId === operatingTeamId)
          .reduce((acc, t) => acc + t.amountCents, 0n);
        const pendingInbound = canonicalFacts.pendingInboundTransferCents;
        const canSeeShowDealTotal =
          !isProducer && (isAdmin || (isTeam && hasFullDealReadScope(deal)) || (isSeller && deal.ownerPersonId === personId));
        const canSeeShowGross = !isProducer && (isAdmin || isSeller || isArtist || (isTeam && (showFinCap || showCommCap)));
        const canSeeShowFinanceData = hasBookAccess;
        const canSeeTaxData = isAdmin || (isTeam && ((activeTeamId === nineTeamId && session.identity.nineAdmin) || (showFinCap && activeTeamId === teamFeeDebtor(s))));
        const canSeeShowCostsData = isAdmin || (isProducer && showProdCap) || (isTeam && (showFinCap || showProdCap));

        const uf = s.region ?? s.venue?.region ?? '';
        const city = s.city ?? s.venue?.city ?? '';
        const country = s.country ?? s.venue?.country ?? '';
        const venueName = s.venue?.name ?? 'Local a definir';
        const showInput: ReportShowInput = {
          id: s.id,
          dealId: deal.id,
          dealTeamId: deal.teamId,
          dealTeamName: deal.team.name,
          artistId: s.artistId,
          artistName: s.artist.name,
          artistTeamId: s.artistTeamId,
          artistTeamName: s.artistTeam?.name ?? 'Gestão a definir',
          financeTeamId: finTeamId,
          financeTeamName: (finTeamId && teamNameMap.get(finTeamId)) || (s.financeMode === 'NONE' ? 'Não se aplica' : 'A definir'),
          productionTeamId: s.productionTeamId,
          isFullNineArtist,
          isNineSold,
          isNineManagedFinance,
          ownerPersonId: deal.ownerPersonId,
          ownerName: isArtist || isProducer ? '' : deal.owner.name,
          clientId: canSeeShowDealTotal ? deal.clientId : '',
          clientName: canSeeShowDealTotal ? deal.client.name : '',
          venueId: s.venueId,
          venueName,
          city,
          uf,
          country,
          title: s.title,
          priceMode: deal.priceMode,
          showCountInDeal: deal.shows.length,
          dealTotalCents: canSeeShowDealTotal ? dealTotal : null,
          effectivePhase: effPhase,
          confirmed: s.confirmedEvidenceId !== null,
          confirmedEver: s.confirmedEvidenceId !== null,
          saleDate,
          showDate: s.commercialDate,
          canceledDate,
          outcomeDate,
          grossCents: canSeeShowGross ? gross : null,
          baseCacheCents: canSeeShowGross ? reportCache(s, gross, latestTerms) : null,
          logisticsBudgetCents: canSeeShowGross ? pos.logisticsBudgetCents : null,
          feeDueCents:
            canSeeShowFinanceData && isNineManagedFinance && hasBookAccess
              ? (pos.canceledNeedsResolution ? null : (feeLine?.dueCents ?? pos.feeCents ?? null))
              : null,
          feeOpenCents:
            canSeeShowFinanceData && isNineManagedFinance && hasBookAccess
              ? (pos.canceledNeedsResolution ? null : (feeLine?.remainingCents ?? null))
              : null,
          feeKnown:
            canSeeShowFinanceData &&
            isNineManagedFinance &&
            hasBookAccess &&
            !pos.canceledNeedsResolution &&
            (pos.baseFeeCents !== null || feeLine !== null),
          taxDueCents: canSeeTaxData ? (teamFeeSummary.dueCents ?? null) : null,
          taxOpenCents: canSeeTaxData ? (teamFeeSummary.remainingToInformCents ?? null) : null,
          taxDeclaredCents: canSeeTaxData ? teamFeeSummary.declaredPaidCents : 0n,
          taxConfirmedCents: canSeeTaxData ? teamFeeSummary.confirmedPaidCents : 0n,
          taxNotLocatedCents: canSeeTaxData ? teamFeeSummary.notLocatedPendingCents : 0n,
          taxExcessCents: canSeeTaxData ? (teamFeeSummary.excessConfirmedCents > 0n ? teamFeeSummary.excessConfirmedCents : teamFeeSummary.excessDeclaredCents) : 0n,
          commissionEstimatedCents: canViewAllCommissions && !pos.canceledNeedsResolution ? (commLine?.dueCents ?? null) : null,
          commissionDueCents: canViewAllCommissions && !pos.canceledNeedsResolution ? (commLine?.dueCents ?? null) : null,
          commissionOpenCents: canViewAllCommissions && !pos.canceledNeedsResolution ? (commLine?.remainingCents ?? null) : null,
          commissionCreditorPersonId: canViewAllCommissions ? (commLine?.creditorPersonId ?? deal.ownerPersonId) : null,
          commissionCreditorName: canViewAllCommissions ? (commLine?.creditorName ?? deal.owner.name) : null,
          costsKnown: canSeeShowCostsData ? costsKnown : false,
          expensesDueCents: canSeeShowCostsData && (isAdmin || hasBookAccess || isProducer || showProdCap) ? expensesDue : null,
          careerKnown: !isProducer && !isSeller && (isAdmin || (isTeam && showFinCap) || isArtist) && pos.baseFeeCents !== null && !pos.canceledNeedsResolution,
          sharesProvisionalCents: canSeeShowFinanceData && pos.ownsEconomics ? pos.resultCents : null,
          closedDate: (canSeeShowFinanceData || isArtist) && latestClosure ? toCivilSaoPaulo(latestClosure.closedAt) : null,
          closedVersion: (canSeeShowFinanceData || isArtist) ? (latestClosure?.version ?? null) : null,
          closedReviewOpen: (canSeeShowFinanceData || isArtist) ? (latestClosure?.reviewOpen ?? false) : false,
          closedSharesCents: isArtist ? artistOwnClosedShare : canSeeShowFinanceData ? closedSharesTotal : null,
          closedCareerRows: isArtist ? closedCareerRows.filter(r => r.personId === personId) : canSeeShowFinanceData ? closedCareerRows : [],
          closedDocumentId: (canSeeShowFinanceData || isArtist) ? (latestClosure?.artistDocumentId ?? null) : null,
          resultCents: canSeeShowFinanceData ? pos.resultCents : null,
          coveredTotalCents: canSeeShowFinanceData ? pos.coveredTotalCents : 0n,
          pendingInboundTransferCents: canSeeShowFinanceData ? pendingInbound : 0n,
          pendingOutboundTransferCents: canSeeShowFinanceData ? outboundForShow : 0n,
          canOpenCommercial: canReadShowCommercial(session.identity, activeTeamId, deal, s),
          canOpenProduction: (isAdmin || isProducer || isTeam) && canOpenShowProduction(session.identity, activeTeamId, toProductionAuthShow({ ...s, deal }, today)),
          canOpenFinance: isAdmin || (hasFinanceRole && teamFinanceArtists.has(s.artistId) && showFinCap),
        };
        if (operatingTeamId && (economicBooks.has(operatingTeamId) || operatingTeamId === finTeamId)) {
          bookPositions.push({
            ...showInput,
            financeTeamId: operatingTeamId,
            financeTeamName: teamNameMap.get(operatingTeamId) ?? 'Equipe',
          });
        }
        if (operatingTeamId !== primary) continue;
        dealShowsInput.push({ ...showInput, isNineManagedFinance: finTeamId === nineTeamId });
        datasetShows.push({ ...showInput, isNineManagedFinance: finTeamId === nineTeamId });

        // Fatos de obrigações (Fee, Comissão, Carreira) — somente com escopo financeiro do Show!
        if (isAdmin || canSeeShowFinanceData) {
          for (const p of isAdmin ? s.obligationPayments : scopedOblPays) {
            if (p.obligationKind === 'COMMISSION' && !canViewAllCommissions) continue;
            const isOwnFee = p.settlementType === 'OWN_FEE_SETTLEMENT';
            const payeeKey = p.recipientPersonId
              ? `person:${p.recipientPersonId}`
              : isOwnFee || p.creditorIsNineOrg
                ? 'org:nine'
                : `ext:${p.recipientName.toLowerCase().trim()}:${p.id}`;
            datasetOblPayments.push({
              id: p.id,
              showId: s.id,
              showTitle: s.title,
              artistId: s.artistId,
              artistName: s.artist.name,
              ownerPersonId: deal.ownerPersonId,
              ownerName: deal.owner.name,
              uf,
              city,
              venueId: s.venueId,
              venueName,
              teamId: p.teamId,
              teamName: p.team.name,
              isFullNineArtist,
              isNineSold,
              kind: p.obligationKind,
              date: p.paidAt,
              amountCents: p.amountCents,
              coverageKind: p.coverageKind,
              coverageCents: p.coverageCents,
              payeeKey,
              payeeName: p.recipientName,
              payeePersonId: p.recipientPersonId,
              creditorPersonId: p.creditorPersonId,
              creditorName: p.creditorPerson?.name ?? null,
              isOwnFeeSettlement: isOwnFee,
            });
          }
        }

        // Taxas de equipes externas (entradas reais — escopo financeiro estrito!)
        if (canSeeTaxData) {
          for (const te of s.teamFeeEntries) {
            if (!isAdmin && activeTeamId !== nineTeamId && te.debtorTeamId !== activeTeamId) continue;
            const kind: ReportTeamFeeEntryFact['kind'] =
              te.status === 'CONFIRMED'
                ? 'RECEIPT'
                : 'DECLARATION';
            const status: ReportTeamFeeEntryFact['status'] =
              te.conferenceStatus === 'CONFIRMED' || te.status === 'CONFIRMED'
                ? 'CONFIRMED'
                : te.conferenceStatus === 'NOT_LOCATED'
                  ? 'NOT_LOCATED'
                  : 'PENDING';
            datasetTeamFeeEntries.push({
              id: te.id,
              showId: s.id,
              showTitle: s.title,
              artistId: s.artistId,
              artistName: s.artist.name,
              ownerPersonId: deal.ownerPersonId,
              ownerName: deal.owner.name,
              uf,
              city,
              venueId: s.venueId,
              venueName,
              debtorTeamId: te.debtorTeamId,
              debtorTeamName: te.debtorTeam?.name ?? 'Equipe externa',
              kind,
              status,
              amountCents: te.amountCents,
              date: te.paidAt,
            });
          }
          const excessAmt = teamFeeSummary.excessConfirmedCents > 0n
            ? teamFeeSummary.excessConfirmedCents
            : teamFeeSummary.excessDeclaredCents;
          if (excessAmt > 0n) {
            const lastEntry = s.teamFeeEntries[s.teamFeeEntries.length - 1];
            if (lastEntry) {
              datasetTeamFeeEntries.push({
                id: `excess:${s.id}`,
                showId: s.id,
                showTitle: s.title,
                artistId: s.artistId,
                artistName: s.artist.name,
                ownerPersonId: deal.ownerPersonId,
                ownerName: deal.owner.name,
                uf,
                city,
                venueId: s.venueId,
                venueName,
                debtorTeamId: lastEntry.debtorTeamId,
                debtorTeamName: lastEntry.debtorTeam?.name ?? 'Equipe externa',
                kind: 'EXCESS',
                status: 'CONFIRMED',
                amountCents: excessAmt,
                date: lastEntry.paidAt,
              });
            }
          }
        }

        // Custos / pagamentos da Produção (M27 + M29 sem merge por nome textual e somente no escopo autorizado!)
        if (canSeeShowCostsData) {
          for (const e of rawCosts) {
            const bal = computeEntryBalance({
              kind: e.kind,
              amountCents: e.amountCents,
              funding: e.funding,
              costCategory: e.costCategory,
              hasPayee: Boolean(e.payeeIsNineOrg || e.receiverPersonId || e.payeeNameFree || e.personId || e.payeeNameSnapshot),
              removed: false,
              payments: e.payments.map(p => ({ amountCents: p.amountCents, divergence: p.divergence, voided: false, alreadyPaid: p.alreadyPaid })),
            });
            const nature = e.kind === 'TEAM' ? 'Equipe / Produção' : 'Despesa';
            const creditorKey = e.payeeIsNineOrg
              ? 'org:nine'
              : e.receiverPersonId
                ? `person:${e.receiverPersonId}`
                : e.personId
                  ? `person:${e.personId}`
                  : `free:${e.id}`;
            const creditorName = e.payeeIsNineOrg
              ? 'Nine Shows'
              : e.receiverPerson?.name ?? e.person?.name ?? e.payeeNameSnapshot ?? e.payeeNameFree ?? 'Destinatário não definido';
            if (bal !== null && bal > 0n) {
              datasetCostOpen.push({
                entryId: e.id,
                showId: s.id,
                showTitle: s.title,
                artistId: s.artistId,
                artistName: s.artist.name,
                ownerPersonId: deal.ownerPersonId,
                ownerName: isProducer ? '' : deal.owner.name,
                uf,
                city,
                venueId: s.venueId,
                venueName,
                teamId: e.ownerTeamId,
                teamName: teamNameMap.get(e.ownerTeamId) ?? 'Equipe',
                isFullNineArtist,
                isNineSold,
                description: e.description,
                nature,
                balanceCents: bal,
                payeeKey: creditorKey,
                payeeName: creditorName,
                payeePersonId: e.receiverPersonId ?? e.personId,
              });
            }
            for (const p of e.payments) {
              const pKey = p.recipientPersonId
                ? `person:${p.recipientPersonId}`
                : p.recipientName.trim().toLowerCase() === 'nine shows'
                  ? 'org:nine'
                  : `pay:${p.id}`;
              datasetCostPayments.push({
                id: p.id,
                showId: s.id,
                showTitle: s.title,
                artistId: s.artistId,
                artistName: s.artist.name,
                ownerPersonId: deal.ownerPersonId,
                ownerName: isProducer ? '' : deal.owner.name,
                uf,
                city,
                venueId: s.venueId,
                venueName,
                teamId: e.ownerTeamId,
                teamName: teamNameMap.get(e.ownerTeamId) ?? 'Equipe',
                isFullNineArtist,
                isNineSold,
                description: e.description,
                nature,
                date: p.paidAt,
                amountCents: p.amountCents,
                payeeKey: pKey,
                payeeName: p.recipientName,
                payeePersonId: p.recipientPersonId,
                divergent: p.divergence,
              });
            }
          }
        }
      }
    }

    // Fatos compartilhados de Deal: Recebimentos / Devoluções / Multas (E74-R02 + E74-R03)
    // Emite fatias atribuídas individualmente (ordem independente) e mantém residual pendente sem imputar ao 1º Show!
    if (isAdmin || isTeam) {
      const fullDealFin = isAdmin || hasFullDealFinanceScope(deal);
      const isSingle = deal.shows.length === 1;
      for (const r of deal.receipts) {
        if (!isAdmin && activeTeamId && r.book === 'INTERNAL' && activeTeamId !== nineTeamId) {
          continue;
        }
        const isMyCustody = Boolean(
          isAdmin ||
          (activeTeamId &&
            ((r.book === 'INTERNAL' && activeTeamId === nineTeamId) ||
              (r.book === 'EXTERNAL' && r.holderTeamId === activeTeamId))),
        );
        const holderLabel =
          r.book === 'INTERNAL'
            ? (r.holderIsNineOrg ? 'Caixa Nine (Nine Shows)' : `Caixa Nine (${personNameMap.get(r.holderPersonId ?? '') ?? 'Pessoa'})`)
            : r.book === 'EXTERNAL'
              ? `Caixa externo (${teamNameMap.get(r.holderTeamId ?? '') ?? 'Equipe'})`
              : 'Titular não identificado';
        const teamIdForFact = r.holderTeamId ?? (r.book === 'INTERNAL' ? nineTeamId : deal.teamId);
        const teamNameForFact = r.holderTeamId ? (teamNameMap.get(r.holderTeamId) ?? deal.team.name) : deal.team.name;
        const isNineSold = deal.commercialOrigin === 'NINE' || deal.teamId === nineTeamId;

        const pushShowSlice = (targetShow: typeof deal.shows[number], sliceAmt: bigint, suffix: string) => {
          if (sliceAmt <= 0n) return;
          if (!isAdmin && (!isMyCustody || !hasShowFinanceScope(deal, targetShow))) return;
          datasetReceipts.push({
            id: `${r.id}${suffix}`,
            dealId: deal.id,
            showId: targetShow.id,
            showTitle: targetShow.title,
            artistId: targetShow.artistId,
            artistName: targetShow.artist.name,
            ownerPersonId: deal.ownerPersonId,
            ownerName: deal.owner.name,
            uf: targetShow.region ?? targetShow.venue?.region ?? '',
            city: targetShow.city ?? targetShow.venue?.city ?? '',
            country: targetShow.country ?? targetShow.venue?.country ?? '',
            venueId: targetShow.venueId,
            venueName: targetShow.venue?.name ?? 'Local a definir',
            teamId: teamIdForFact,
            teamName: teamNameForFact,
            isFullNineArtist: targetShow.artistTeamId === nineTeamId,
            isNineSold,
            kind: r.kind,
            amountCents: sliceAmt,
            date: r.receivedAt,
            book: r.book,
            holderTeamId: r.holderTeamId,
            holderLabel,
            unattributed: false,
            unattributedAmountCents: 0n,
          });
        };

        const pushUnattributedSlice = (sliceAmt: bigint, suffix: string, labelNote: string) => {
          if (sliceAmt <= 0n) return;
          // E74-R03: residual/pacote sem atribuição só aparece para quem detém custódia ou escopo financeiro integral do acordo!
          if (!isAdmin && (!isMyCustody || !fullDealFin)) return;
          datasetReceipts.push({
            id: `${r.id}${suffix}`,
            dealId: deal.id,
            showId: null,
            showTitle: `Pacote (${deal.shows.length} apresentações)`,
            artistId: null,
            artistName: labelNote,
            ownerPersonId: deal.ownerPersonId,
            ownerName: deal.owner.name,
            uf: '',
            city: '',
            venueId: null,
            venueName: 'Pacote sem atribuição',
            teamId: teamIdForFact,
            teamName: teamNameForFact,
            isFullNineArtist: deal.shows.some(s => s.artistTeamId === nineTeamId),
            isNineSold,
            kind: r.kind,
            amountCents: sliceAmt,
            date: r.receivedAt,
            book: r.book,
            holderTeamId: r.holderTeamId,
            holderLabel,
            unattributed: true,
            unattributedAmountCents: sliceAmt,
          });
        };

        if (isSingle) {
          pushShowSlice(deal.shows[0], r.amountCents, '');
          continue;
        }

        const attr = parseMoneyMapJson(r.attributions[0]?.values) ?? {};
        const attrKeys = Object.keys(attr).filter(k => attr[k] > 0n).sort();
        if (attrKeys.length > 0) {
          const sumAttr = attrKeys.reduce((acc, k) => acc + attr[k], 0n);
          if (sumAttr > r.amountCents) {
            pushUnattributedSlice(r.amountCents, ':inconsistent', 'Pacote (atribuição divergente)');
            continue;
          }
          let attributedKnown = 0n;
          for (const sid of attrKeys) {
            const target = showById.get(sid);
            if (!target) continue;
            pushShowSlice(target, attr[sid], `:s:${sid}`);
            attributedKnown += attr[sid];
          }
          const residual = r.amountCents - attributedKnown;
          if (residual > 0n) {
            pushUnattributedSlice(residual, ':pending', 'Pacote (atribuição pendente)');
          }
          continue;
        }

        if (r.kind === 'RECEIPT' && r.signalEvidenceId) {
          const linkedSig = receiptAccount.signals.find(sig => sig.evidenceId === r.signalEvidenceId) ?? null;
          if (linkedSig && linkedSig.scopeShowIds.length === 1) {
            const scopedShow = showById.get(linkedSig.scopeShowIds[0]);
            if (scopedShow) {
              pushShowSlice(scopedShow, r.amountCents, `:sig:${scopedShow.id}`);
              continue;
            }
          }
        }

        if (r.originShowId) {
          const originShow = showById.get(r.originShowId);
          if (originShow) {
            pushShowSlice(originShow, r.amountCents, `:orig:${originShow.id}`);
            continue;
          }
        }

        pushUnattributedSlice(r.amountCents, ':pending', 'Pacote (atribuição pendente)');
      }

      // Parcelas (M20 — previsão futura! E74-R02: não imputar pacote global ao 1º Show; E74-R03: só com escopo integral!)
      if (isAdmin || hasFullDealReadScope(deal)) {
        const singleShow = isSingle ? deal.shows[0] : null;
        for (const inst of receiptAccount.installments) {
          datasetInstallments.push({
            id: inst.id,
            dealId: deal.id,
            showId: singleShow?.id ?? null,
            showTitle: singleShow ? singleShow.title : deal.client.name,
            artistId: singleShow?.artistId ?? null,
            artistName: singleShow ? singleShow.artist.name : `Pacote (${deal.shows.length} apresentações)`,
            ownerPersonId: deal.ownerPersonId,
            ownerName: deal.owner.name,
            uf: singleShow ? (singleShow.region ?? singleShow.venue?.region ?? '') : '',
            city: singleShow ? (singleShow.city ?? singleShow.venue?.city ?? '') : '',
            venueId: singleShow?.venueId ?? null,
            venueName: singleShow ? (singleShow.venue?.name ?? 'Local a definir') : 'Pacote (previsão global)',
            teamId: deal.teamId,
            teamName: deal.team.name,
            isFullNineArtist: singleShow ? singleShow.artistTeamId === nineTeamId : deal.shows.some(s => s.artistTeamId === nineTeamId),
            isNineSold: deal.commercialOrigin === 'NINE' || deal.teamId === nineTeamId,
            dueDate: inst.dueDate,
            amountCents: inst.scheduledCents,
            allCanceled,
          });
        }
      }

      // Repasses reais (M22 — sem fallback a visibleShowsForDeal[0]!)
      for (const t of deal.teamTransfers) {
        if (!isAdmin && activeTeamId && t.fromTeamId !== activeTeamId && t.toTeamId !== activeTeamId) continue;
        const tShow = t.showId ? showById.get(t.showId) ?? null : (isSingle ? deal.shows[0] : null);
        if (!tShow || (!isAdmin && !hasShowFinanceScope(deal, tShow))) continue;
        datasetTransfers.push({
          id: t.id,
          dealId: deal.id,
          showId: tShow.id,
          showTitle: tShow.title,
          artistId: tShow.artistId,
          artistName: tShow.artist.name,
          ownerPersonId: deal.ownerPersonId,
          ownerName: deal.owner.name,
          uf: tShow.region ?? tShow.venue?.region ?? '',
          city: tShow.city ?? tShow.venue?.city ?? '',
          venueId: tShow.venueId,
          venueName: tShow.venue?.name ?? 'Local a definir',
          fromTeamId: t.fromTeamId,
          fromTeamName: t.fromTeam.name,
          toTeamId: t.toTeamId,
          toTeamName: t.toTeam.name,
          isFullNineArtist: tShow.artistTeamId === nineTeamId,
          isNineSold: deal.commercialOrigin === 'NINE' || deal.teamId === nineTeamId,
          amountCents: t.amountCents,
          date: t.transferredAt,
        });
      }
    }

    const canExposeDealTotal =
      !isProducer && (isAdmin || (isTeam && hasFullDealReadScope(deal)) || (isSeller && deal.ownerPersonId === personId));
    datasetDeals.push({
      id: deal.id,
      teamId: deal.teamId,
      teamName: deal.team.name,
      commercialOrigin: deal.commercialOrigin,
      ownerPersonId: deal.ownerPersonId,
      ownerName: isArtist || isProducer ? '' : deal.owner.name,
      createdByPersonId: deal.createdByPersonId,
      clientId: canExposeDealTotal ? deal.clientId : '',
      clientName: canExposeDealTotal ? deal.client.name : '',
      priceMode: deal.priceMode,
      dealTotalCents: canExposeDealTotal ? dealTotal : null,
      datedInstallmentsTotalCents: canExposeDealTotal ? dealDatedInstallmentsTotal : 0n,
      allCanceled,
      hasAnyConfirmed,
      saleDate: dealSaleDate,
      shows: dealShowsInput,
    });
  }

  const dataset: ReportDataset = {
    deals: datasetDeals,
    shows: datasetShows,
    bookPositions,
    receipts: datasetReceipts,
    installments: datasetInstallments,
    transfers: datasetTransfers,
    obligationPayments: datasetOblPayments,
    teamFeeEntries: datasetTeamFeeEntries,
    costPayments: datasetCostPayments,
    costOpen: datasetCostOpen,
    rankingSellerFacts,
    ownCommissions,
    canViewAllCommissions,
    canViewNineOwnSummary,
  };

  const model = buildReportsModel(dataset, filters);
  const metricsSerialized = Object.fromEntries(
    Object.entries(model.metrics).map(([k, spec]) => [k, serializeMetric(spec)]),
  );

  const canRankSeeSellerNames = isAdmin || (isSeller && hasSellerRole);
  const rankSellersOut = model.rankingSellers.map(r => ({
    sellerPersonId: isAdmin ? r.sellerPersonId : '',
    sellerName: canRankSeeSellerNames ? r.sellerName : '',
    count: r.count,
    cacheCents: r.cacheCents !== null ? r.cacheCents.toString() : null,
    displayCache: r.cacheCents !== null ? formatCents(r.cacheCents) : 'Sem base',
    cacheKnownCount: r.cacheKnownCount,
    grossCents: r.grossCents !== null ? r.grossCents.toString() : null,
    displayGross: r.grossCents !== null ? formatCents(r.grossCents) : 'Sem base',
    grossKnownCount: r.grossKnownCount,
  }));

  const rankArtistsOut = model.rankingArtists.map(a => ({
    artistId: isAdmin ? a.artistId : '',
    artistName: a.artistName,
    count: a.count,
    volumeCents: isAdmin && a.volumeCents !== null ? a.volumeCents.toString() : null,
    displayVolume: isAdmin ? formatCents(a.volumeCents, 'Sem base') : null,
    avgCacheCents: a.avgCacheCents !== null ? a.avgCacheCents.toString() : null,
    displayAvgCache: formatCents(a.avgCacheCents, 'Sem base'),
    cacheKnownCount: a.cacheKnownCount,
    avgGrossCents: a.avgGrossCents !== null ? a.avgGrossCents.toString() : null,
    displayAvgGross: formatCents(a.avgGrossCents, 'Sem base'),
    grossKnownCount: a.grossKnownCount,
  }));

  return {
    filters,
    allowedViews,
    range: model.range,
    compareRange: model.compareRange,
    allowedTabs: model.allowedTabs,
    tabMetricKeys: model.tabMetricKeys,
    primaryMetricKeys: model.primaryMetricKeys,
    activeMetricKey: model.activeMetricKey,
    metrics: metricsSerialized,
    series: model.series.map(pt => ({
      ...pt,
      valueCents: pt.valueCents !== null ? pt.valueCents.toString() : null,
      prevValueCents: pt.prevValueCents !== null ? pt.prevValueCents.toString() : null,
    })),
    distribution: model.distribution.map(d => ({
      ...d,
      valueCents: d.valueCents !== null ? d.valueCents.toString() : null,
      sharePercentUnits: d.sharePercentUnits !== null ? d.sharePercentUnits.toString() : null,
      shareDisplay: d.sharePercentUnits !== null ? formatTenthsPercent(d.sharePercentUnits) : null,
    })),
    rankingSellers: isAdmin || isSeller ? rankSellersOut : [],
    rankingArtists: isAdmin || isSeller || isTeam ? rankArtistsOut : [],
    beneficiaries: model.beneficiaries.map(b => ({
      payeeKey: b.payeeKey,
      payeeName: b.payeeName,
      natures: b.natures,
      paidCents: b.paidCents.toString(),
      displayPaid: formatCents(b.paidCents),
      dueOpenCents: b.dueOpenCents.toString(),
      displayDueOpen: formatCents(b.dueOpenCents),
      paidCount: b.paidCount,
      dueCount: b.dueCount,
      divergentCount: b.divergentCount,
    })),
    recurrence: {
      ...model.recurrence,
      top3ShareTenths: model.recurrence.top3ShareTenths !== null ? model.recurrence.top3ShareTenths.toString() : null,
      top3ShareDisplay: formatTenthsPercent(model.recurrence.top3ShareTenths),
    },
    pendingUnattributed: {
      refundsCents: model.pendingUnattributed.refundsCents.toString(),
      finesReceivedCents: model.pendingUnattributed.finesReceivedCents.toString(),
      finesPaidCents: model.pendingUnattributed.finesPaidCents.toString(),
      receiptsCents: model.pendingUnattributed.receiptsCents.toString(),
      hasAny:
        model.pendingUnattributed.refundsCents > 0n ||
        model.pendingUnattributed.finesReceivedCents > 0n ||
        model.pendingUnattributed.finesPaidCents > 0n ||
        model.pendingUnattributed.receiptsCents > 0n,
    },
    nineOwnSummary: {
      status: model.nineOwnSummary.status,
      feeFullPaidCents: model.nineOwnSummary.feeFullPaidCents?.toString() ?? null,
      displayFeeFullPaid: formatCents(model.nineOwnSummary.feeFullPaidCents, 'Não aplicável'),
      taxExternalConfirmedCents: model.nineOwnSummary.taxExternalConfirmedCents?.toString() ?? null,
      displayTaxExternalConfirmed: formatCents(model.nineOwnSummary.taxExternalConfirmedCents, 'Não aplicável'),
    },
    ownCommissions: {
      rows: model.ownCommissions.rows.map(c => ({
        ...c,
        estimatedCents: c.estimatedCents?.toString() ?? null,
        displayEstimated: formatCents(c.estimatedCents, 'Sem base'),
        dueCents: c.dueCents?.toString() ?? null,
        displayDue: formatCents(c.dueCents, 'Sem base'),
        paidCents: c.paidCents.toString(),
        displayPaid: formatCents(c.paidCents),
        openCents: c.openCents?.toString() ?? null,
        displayOpen: formatCents(c.openCents, 'Sem base'),
      })),
      displayEstimated: formatCents(model.ownCommissions.estimatedCents, 'Sem base'),
      displayDue: formatCents(model.ownCommissions.dueCents, 'Sem base'),
      displayPaid: formatCents(model.ownCommissions.paidCents),
      displayOpen: formatCents(model.ownCommissions.openCents, 'Sem base'),
      hasPartialBase: model.ownCommissions.hasPartialBase,
    },
    filterOptions: model.filterOptions,
    catalog: REPORT_METRIC_CATALOG,
  };
}

export async function buildReportsCsv(
  tx: Tx,
  session: Session,
  params: ReportQueryParams = {},
): Promise<{ filename: string; csv: string }> {
  const payload = await getReportsPayload(tx, session, params);
  const metricKey = params.drillMetric && payload.metrics[params.drillMetric]
    ? params.drillMetric
    : payload.activeMetricKey;
  const spec = payload.metrics[metricKey];
  if (!spec || spec.status === 'na') {
    return {
      filename: `relatorio-nine-${payload.filters.today}.csv`,
      csv: buildCsvDocument(['Indicador', 'Situação'], [[spec?.label ?? 'Indisponível', 'Não aplicável neste recorte']]),
    };
  }
  let rows = spec.entries;
  if (params.drillMonth) {
    rows = rows.filter(e => e.date?.startsWith(params.drillMonth!));
  }
  if (params.drillGroup) {
    rows = rows.filter(
      e =>
        e.groupKey === params.drillGroup ||
        e.artistName === params.drillGroup ||
        e.city === params.drillGroup ||
        e.uf === params.drillGroup ||
        e.venueName === params.drillGroup ||
        e.teamName === params.drillGroup,
    );
  }
  const headers = ['Indicador', 'Catálogo', 'Registro', 'Detalhe', 'Data pertinente', 'Natureza', 'Artista', 'Cidade', 'UF', 'Local', 'Equipe', 'Valor / Qtde'];
  const csvRows = rows.map(e => [
    spec.label,
    spec.catalogId,
    e.label,
    e.sublabel,
    e.date ?? 'Sem data',
    e.kind,
    e.artistName,
    e.city,
    e.uf,
    e.venueName,
    e.teamName,
    e.displayAmount,
  ]);
  const safeMetric = metricKey.replace(/[^a-z0-9_-]/gi, '');
  return {
    filename: `relatorio-${safeMetric}-${payload.filters.today}.csv`,
    csv: buildCsvDocument(headers, csvRows),
  };
}
