import 'server-only';
import { randomUUID } from 'node:crypto';
import { Prisma, type PricingComposition } from '../generated/prisma/client';
import type { Command } from '@/domain/input';
import {
  formatCents,
  formatCentsInput,
  parseCents,
  parseCivilDate,
  resolveDealTotal,
  resolveEffectiveShowPhase,
  resolveShowValue,
  serializeBigInt,
  todaySaoPaulo,
} from '@/domain/commercial';
import {
  computeDealReceiptAccount,
  computeShowFinancePosition,
  computeTeamFeeSummary,
  formatRateUnits,
  parseRateUnits,
  RATE_SCALE,
  resolveActiveCareerRule,
  resolveShowEconomicRuleDate,
  resolveShowFinanceTeamId, economicScope, historicalBooks, commissionBooks, teamFeeDebtor,
  resolveShowReceiptAndTransferInputs,
  type CareerRuleSnapshot,
  type CareerShareRuleItem,
  type ExternalTeamFeeMode,
  type ObligationCoverageKind,
  type ReceiptInput,
} from '@/domain/finance';
import {
  artistsForAction,
  canAccessTeamFeesTab,
  canDownloadArtistStatement,
  canEditShowFinance,
  canManageArtistCareerRule,
  canOpenShowFinance,
} from '@/domain/policy';
import {
  computeEntryBalance,
  directPaymentQuoteForEntry,
  hasPaymentDivergence,
  isExternalDue,
  isNineOrgName,
  normalizeSearchText,
  resolveEntryPaymentDetails,
  sumActivePayments,
  summarizePostDeliveryChanges,
  type EntryCalculationInput,
  type ProductionMode,
} from '@/domain/production';
import type { Session } from './access';
import { buildArtistStatementPdf } from './artist-pdf';
import { participant } from './catalog';
import { changed, forbidden, missing, Problem } from './problems';
import { resolveOperatingTeamId, toProductionAuthShow } from './production';
import { removePrivateFile, savePrivateFile } from './storage';

type Tx = Prisma.TransactionClient;

function domainError(error: unknown): never {
  if (error instanceof Problem) throw error;
  if (error instanceof RangeError) throw new Problem(422, error.message);
  throw error;
}

async function auditLog(
  tx: Tx,
  session: Session,
  event: {
    teamId?: string | null;
    action: string;
    entity: string;
    entityId: string;
    before?: Prisma.InputJsonObject;
    after?: Prisma.InputJsonObject;
    reason?: string | null;
    label?: string;
  },
) {
  const { label, after, ...fields } = event;
  await tx.auditEvent.create({
    data: {
      teamId: session.teamId,
      actorId: session.accountId,
      ...fields,
      after: label ? { ...after, label } : after,
    },
  });
}

export async function resolveNineTeamId(tx: Tx): Promise<string> {
  // V98 R01: identidade institucional Nine baseada exclusivamente em systemKey === 'NINE',
  // totalmente imune à renomeação da organização Nine ou criação de externas homônimas/similares.
  const team = await tx.team.findFirst({
    where: { organization: { systemKey: 'NINE', participates: true } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  return team?.id ?? '';
}

function parseCareerSharesJson(raw: Prisma.JsonValue): CareerShareRuleItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CareerShareRuleItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const obj = row as Record<string, unknown>;
    const personId = typeof obj.personId === 'string' ? obj.personId : '';
    const name = typeof obj.name === 'string' ? obj.name : 'Participante';
    const unitsRaw = obj.units;
    if (!personId) continue;
    try {
      const units = BigInt(String(unitsRaw ?? '0'));
      items.push({ personId, name, units });
    } catch {
      continue;
    }
  }
  return items;
}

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

function toCareerRuleSnapshot(rule: {
  id: string;
  version: number;
  effectiveDate: string;
  artistPayeePersonId: string | null;
  defaultFeeUnits: bigint | null;
  defaultFeePersonId: string | null;
  defaultCommissionUnits: bigint | null;
  defaultPayerPersonId: string | null;
  defaultHolderPersonId: string | null;
  defaultExternalFeeMode: ExternalTeamFeeMode;
  defaultExternalFeeAmountCents: bigint | null;
  defaultExternalFeePercentUnits: bigint | null;
  shares: Prisma.JsonValue;
}): CareerRuleSnapshot {
  return {
    id: rule.id,
    version: rule.version,
    effectiveDate: rule.effectiveDate,
    artistPayeePersonId: rule.artistPayeePersonId,
    defaultFeeUnits: rule.defaultFeeUnits,
    defaultFeePersonId: rule.defaultFeePersonId,
    defaultCommissionUnits: rule.defaultCommissionUnits,
    defaultPayerPersonId: rule.defaultPayerPersonId,
    defaultHolderPersonId: rule.defaultHolderPersonId,
    defaultExternalFeeMode: rule.defaultExternalFeeMode,
    defaultExternalFeeAmountCents: rule.defaultExternalFeeAmountCents,
    defaultExternalFeePercentUnits: rule.defaultExternalFeePercentUnits,
    shares: parseCareerSharesJson(rule.shares),
  };
}

function slugifyFile(text: string): string {
  const norm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (norm || 'demonstrativo').slice(0, 48);
}

async function loadFinanceBatch(tx: Tx, ids: string[]) {
  return tx.show.findMany({
    where: { id: { in: ids }, deal: { team: participant } },
    include: {
      artist: {
        include: {
          person: { select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true } },
          careerRules: { orderBy: [{ effectiveDate: 'asc' }, { version: 'asc' }] },
        },
      },
      artistTeam: { select: { id: true, name: true, organizationId: true } },
      venue: { select: { id: true, name: true, city: true, region: true } },
      productionTeam: { select: { id: true, name: true } },
      financeTeam: { select: { id: true, name: true } },
      productionDeliveries: {
        include: { deliveredByPerson: { select: { name: true } } },
      },
      productionEntries: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          person: { select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true } },
          receiverPerson: { select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true } },
          proofDocument: { select: { id: true, ownerTeamId: true, originalName: true, mimeType: true, byteSize: true, sha256: true } },
          payments: {
            orderBy: [{ recordedAt: 'asc' }, { id: 'asc' }],
            include: { recordedByPerson: { select: { name: true } } },
          },
        },
      },
      productionResources: {
        orderBy: [{ providedAt: 'desc' }, { recordedAt: 'desc' }],
        include: { recordedByPerson: { select: { name: true } } },
      },
      economicTerms: {
        orderBy: [{ version: 'desc' }],
        include: {
          payerPerson: { select: { id: true, name: true } },
          holderPerson: { select: { id: true, name: true } },
          feePerson: { select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true } },
          commissionPerson: { select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true } },
        },
      },
      obligationPayments: {
        orderBy: [{ recordedAt: 'asc' }, { id: 'asc' }],
        include: {
          recordedByPerson: { select: { name: true } },
          creditorPerson: { select: { id: true, name: true } },
        },
      },
      teamFeeRules: {
        orderBy: [{ version: 'desc' }],
        include: { debtorTeam: { select: { id: true, name: true } } },
      },
      teamFeeEntries: {
        orderBy: [{ declaredAt: 'asc' }, { id: 'asc' }],
        include: {
          debtorTeam: { select: { id: true, name: true } },
          holderPerson: { select: { id: true, name: true } },
          declaredByPerson: { select: { name: true } },
          confirmedByPerson: { select: { name: true } },
        },
      },
      financialClosures: {
        orderBy: [{ version: 'desc' }],
        include: {
          artistDocument: { select: { id: true, originalName: true, byteSize: true, sha256: true } },
          closedByPerson: { select: { name: true } },
          reviewOpenedByPerson: { select: { name: true } },
        },
      },
      deal: {
        include: {
          team: { select: { id: true, name: true } },
          client: { select: { id: true, name: true } },
          owner: { select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true } },
          shows: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            include: {
              artist: { select: { id: true, name: true, personId: true } },
              artistTeam: { select: { id: true, name: true } },
              financeTeam: { select: { id: true, name: true } },
              productionTeam: { select: { id: true, name: true } },
            },
          },
          installments: { orderBy: [{ position: 'asc' }] },
          evidences: {
            orderBy: [{ recordedAt: 'asc' }],
            include: {
              scopes: { select: { showId: true } },
              conferenceEvents: { orderBy: [{ at: 'desc' }], take: 1 },
            },
          },
          priceAttributions: { orderBy: [{ version: 'desc' }], take: 1 },
          receipts: {
            orderBy: [{ receivedAt: 'asc' }, { recordedAt: 'asc' }],
            include: {
              holderPerson: { select: { id: true, name: true } },
              holderTeam: { select: { id: true, name: true } },
              recordedByPerson: { select: { name: true } },
              attributions: { orderBy: [{ version: 'desc' }], take: 1 },
            },
          },
          teamTransfers: {
            orderBy: [{ transferredAt: 'asc' }, { recordedAt: 'asc' }],
            include: {
              fromTeam: { select: { id: true, name: true } },
              toTeam: { select: { id: true, name: true } },
              holderPerson: { select: { id: true, name: true } },
              recordedByPerson: { select: { name: true } },
            },
          },
        },
      },
    },
  });
}

type FullFinanceShow = Awaited<ReturnType<typeof loadFinanceBatch>>[number];

async function loadShowFullFinance(tx: Tx, showId: string) {
  return (await loadFinanceBatch(tx, [showId]))[0] ?? null;
}

// Carregar as relações em lotes após a autorização. IN não garante a ordem do calendário.
async function* financeShowsInOrder(tx: Tx, ids: string[]) {
  const size = 256;
  for (let start = 0; start < ids.length; start += size) {
    const batch = ids.slice(start, start + size);
    const rows = await loadFinanceBatch(tx, batch);
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const id of batch) {
      const show = byId.get(id);
      if (show) yield show;
    }
  }
}

function dealShowAuthSubject(deal: FullFinanceShow['deal'], s: FullFinanceShow['deal']['shows'][number], today: string) {
  return toProductionAuthShow({ ...s, deal: { teamId: deal.teamId } }, today);
}

function canViewAllDealShowsFinance(session: Session, full: FullFinanceShow, today: string): boolean {
  if (session.identity.nineAdmin && session.teamId === null) return true;
  return full.deal.shows.every(s => canOpenShowFinance(session.identity, session.teamId, dealShowAuthSubject(full.deal, s, today)));
}

function canEditAllDealShowsFinance(session: Session, full: FullFinanceShow, today: string): boolean {
  if (session.identity.nineAdmin && session.teamId === null) return true;
  return full.deal.shows.every(s => canEditShowFinance(session.identity, session.teamId, dealShowAuthSubject(full.deal, s, today)));
}

function assertShowFinanceEditScope(session: Session, full: FullFinanceShow, showId: string, today: string) {
  // D0: validar pertencimento ao acordo ANTES de qualquer curto-circuito ADMIN (integridade nunca é contornada)
  const s = full.deal.shows.find(item => item.id === showId);
  if (!s) throw new Problem(404, 'Apresentação informada não pertence a este acordo.');
  if (session.identity.nineAdmin && session.teamId === null) return;
  if (!canEditShowFinance(session.identity, session.teamId, dealShowAuthSubject(full.deal, s, today))) {
    throw new Problem(403, 'Apresentação fora do seu escopo financeiro.');
  }
}

function resolveEffectiveReceiptAttribution(
  deal: FullFinanceShow['deal'],
  receipt: FullFinanceShow['deal']['receipts'][number],
  linkedSignalScopeIds: readonly string[],
): Record<string, bigint> {
  if (deal.shows.length <= 1) {
    return deal.shows[0] ? { [deal.shows[0].id]: receipt.amountCents } : {};
  }
  const explicit = parseMoneyMapJson(receipt.attributions[0]?.values);
  if (explicit && Object.keys(explicit).length > 0) {
    const cleaned: Record<string, bigint> = {};
    for (const [sid, amt] of Object.entries(explicit)) {
      if (amt > 0n) cleaned[sid] = amt;
    }
    return cleaned;
  }
  if (receipt.kind === 'RECEIPT' && linkedSignalScopeIds.length === 1) {
    return { [linkedSignalScopeIds[0]]: receipt.amountCents };
  }
  if (receipt.originShowId) {
    return { [receipt.originShowId]: receipt.amountCents };
  }
  return {};
}

function assertReceiptAuthority(
  session: Session,
  full: FullFinanceShow,
  receipt: FullFinanceShow['deal']['receipts'][number],
  operatingTeamId: string,
  nineTeamId: string,
  today: string,
) {
  if (session.identity.nineAdmin && session.teamId === null) return;
  const hasFull = canEditAllDealShowsFinance(session, full, today);
  const isNineContext = operatingTeamId === nineTeamId;
  // Não permitir que outra equipe altere/anule movimento do livro de terceiro!
  if (receipt.holderTeamId && receipt.holderTeamId !== operatingTeamId) throw forbidden();
  if (receipt.book === 'INTERNAL' && !isNineContext) {
    throw new Problem(403, 'Movimento pertence ao caixa interno da Nine Shows.');
  }
  if (receipt.book === 'EXTERNAL' && receipt.holderTeamId !== operatingTeamId) {
    throw new Problem(403, 'Movimento pertence ao caixa de outra equipe.');
  }
  if (receipt.originShowId && receipt.originShowId !== full.id) {
    assertShowFinanceEditScope(session, full, receipt.originShowId, today);
  }
  const attr = parseMoneyMapJson(receipt.attributions[0]?.values);
  if (attr && !hasFull) {
    for (const [sid, amt] of Object.entries(attr)) {
      if (amt > 0n && sid !== full.id) assertShowFinanceEditScope(session, full, sid, today);
    }
  }
  const isMixed = full.deal.shows.length > 1 && new Set(full.deal.shows.map(resolveShowFinanceTeamId)).size > 1;
  if (isMixed && receipt.book === 'UNKNOWN' && !receipt.originShowId && !hasFull) {
    if (receipt.recordedByPersonId !== session.identity.personId && session.teamId !== full.deal.teamId) {
      throw new Problem(403, 'Apenas o responsável pelo registro ou ADMIN Nine pode editar este movimento pendente do pacote.');
    }
  }
}

// No institucional, a ficha acompanha o responsável financeiro explícito.
// O seletor de ambiente conserva o acesso ADMIN aos outros livros.
function financeBook(session: Session, show: FullFinanceShow) {
  return session.teamId ?? resolveShowFinanceTeamId(show) ?? resolveOperatingTeamId(session, show);
}

function obligationBooks(full: FullFinanceShow) {
  return new Set([...full.economicTerms, ...full.financialClosures, ...full.obligationPayments].map(row => row.teamId));
}

function dealTeamIdsOf(full: FullFinanceShow): string[] {
  const ids = new Set<string>([full.deal.teamId]);
  for (const s of full.deal.shows) {
    const team = resolveShowFinanceTeamId(s);
    if (team) ids.add(team);
  }
  for (const r of full.deal.receipts) if (r.holderTeamId) ids.add(r.holderTeamId);
  for (const t of full.deal.teamTransfers) {
    ids.add(t.fromTeamId);
    ids.add(t.toTeamId);
  }
  return [...ids];
}

function resolveShowIndividualGross(
  deal: FullFinanceShow['deal'],
  targetShow: FullFinanceShow['deal']['shows'][number],
): bigint | null {
  if (deal.shows.length === 1) {
    return resolveShowValue(targetShow) ?? resolveDealTotal(deal).total;
  }
  if (deal.priceMode === 'INDIVIDUAL') {
    return resolveShowValue(targetShow);
  }
  const latestAttr = deal.priceAttributions[0];
  const attrMap = parseMoneyMapJson(latestAttr?.values);
  if (attrMap && attrMap[targetShow.id] !== undefined) {
    return attrMap[targetShow.id];
  }
  return resolveShowValue(targetShow);
}

type PaymentPerson = { id: string; name: string; paymentDestination: string | null; paymentDestinationType: string | null };

// Escopo de uma única leitura. Nem mesmo o ADMIN reutiliza os
// dados de destino de pagamento de uma equipe em outra.
function paymentPeopleByTeam() {
  const cache = new Map<string, Map<string, PaymentPerson>>();
  return (teamId: string) => {
    let people = cache.get(teamId);
    if (!people) {
      people = new Map<string, PaymentPerson>();
      cache.set(teamId, people);
    }
    return people;
  };
}

async function computeShowContextState(
  tx: Tx,
  show: FullFinanceShow,
  operatingTeamId: string,
  nineTeamId: string,
  personMap = new Map<string, PaymentPerson>(),
) {
  const today = todaySaoPaulo();
  const effectivePhase = resolveEffectiveShowPhase(show, today);
  const isNineContext = operatingTeamId === nineTeamId;
  const deal = show.deal;
  const dealTotal = resolveDealTotal(deal).total;
  const showGrossCents = resolveShowIndividualGross(
    deal,
    deal.shows.find(s => s.id === show.id) ?? deal.shows[0],
  );

  // Sinais do acordo
  const signals = deal.evidences
    .filter(ev => ev.type === 'SIGNAL' && ev.amountCents !== null && ev.paidAt !== null)
    .map(ev => ({
      id: ev.id,
      amountCents: ev.amountCents!,
      paidAt: ev.paidAt!,
      scopeShowIds: ev.scopes.map(s => s.showId),
      latestConferenceStatus: ev.conferenceEvents[0]?.status ?? null,
      latestConferenceNote: ev.conferenceEvents[0]?.note ?? null,
    }));

  // Recebimentos do acordo
  const receiptInputs: ReceiptInput[] = deal.receipts.map(r => ({
    id: r.id,
    kind: r.kind,
    signalEvidenceId: r.signalEvidenceId,
    installmentId: r.installmentId,
    amountCents: r.amountCents,
    receivedAt: r.receivedAt,
    book: r.book,
    holderIsNineOrg: r.holderIsNineOrg,
    holderPersonId: r.holderPersonId,
    holderName: r.holderIsNineOrg ? 'Nine Shows' : (r.holderPerson?.name ?? r.holderTeam?.name ?? null),
    holderTeamId: r.holderTeamId,
    originShowId: r.originShowId,
    splitGroupId: r.splitGroupId,
    note: r.note,
    voided: r.voidedAt !== null,
    attributions: parseMoneyMapJson(r.attributions[0]?.values),
  }));

  const allCanceled =
    deal.shows.length > 0 && deal.shows.every(s => resolveEffectiveShowPhase(s, today) === 'CANCELED');

  const receiptAccount = computeDealReceiptAccount({
    dealTotalCents: dealTotal,
    showIds: deal.shows.map(s => s.id),
    installments: deal.installments,
    signals,
    receipts: receiptInputs,
    allCanceled,
  });

  // Termos econômicos vigentes na equipe operadora (PF-C09: inicialização natural sem saveTerms manual!)
  const scope = economicScope(show, resolveShowFinanceTeamId(show), operatingTeamId);
  const latestTerms = show.economicTerms.find(t => t.teamId === operatingTeamId) ?? null;
  const firstSignal = signals.find(s => s.scopeShowIds.includes(show.id));
  const soldDate = resolveShowEconomicRuleDate({
    latestTermsSoldDate: latestTerms?.soldDate,
    confirmedAt: show.confirmedAt,
    confirmedCivilDate: show.confirmedCivilDate,
    closureSnapshot: show.financialClosures.find(c => c.teamId === operatingTeamId)?.snapshot,
    firstSignalPaidAt: firstSignal?.paidAt,
    createdAt: show.createdAt,
  });

  const careerRules = show.artist.careerRules.map(toCareerRuleSnapshot);
  const careerRule = resolveActiveCareerRule(
    careerRules,
    soldDate,
    latestTerms?.explicitRule ? latestTerms.careerRuleId : null,
  );

  const defaultScope = resolveShowFinanceTeamId(show) !== operatingTeamId
    ? (isNineContext ? 'INTERNAL' : 'EXTERNAL') : show.financeMode;
  const effectiveScope: ProductionMode = latestTerms?.scope ?? defaultScope;
  const payerIsNineOrg = latestTerms ? latestTerms.payerIsNineOrg : isNineContext && !careerRule?.defaultPayerPersonId;
  const payerPersonId = latestTerms
    ? latestTerms.payerPersonId
    : (!payerIsNineOrg ? (careerRule?.defaultPayerPersonId ?? null) : null);
  const holderIsNineOrg = latestTerms ? latestTerms.holderIsNineOrg : isNineContext && !careerRule?.defaultHolderPersonId;
  const holderPersonId = latestTerms
    ? latestTerms.holderPersonId
    : (!holderIsNineOrg ? (careerRule?.defaultHolderPersonId ?? null) : null);

  const feeUnits = latestTerms ? latestTerms.feeUnits : (careerRule?.defaultFeeUnits ?? null);
  const feeIsNineOrg = latestTerms ? latestTerms.feeIsNineOrg : !careerRule?.defaultFeePersonId;
  const feePersonId = latestTerms ? latestTerms.feePersonId : (careerRule?.defaultFeePersonId ?? null);
  const commissionUnits = latestTerms ? latestTerms.commissionUnits : (careerRule?.defaultCommissionUnits ?? null);
  const commissionPersonId = latestTerms?.commissionPersonId ?? deal.ownerPersonId;

  // Carrega metadados de Pix para pagador, credor de fee, comissão e beneficiários da carreira
  const personIdsToFetch = new Set<string>();
  if (payerPersonId) personIdsToFetch.add(payerPersonId);
  if (holderPersonId) personIdsToFetch.add(holderPersonId);
  if (feePersonId) personIdsToFetch.add(feePersonId);
  if (commissionPersonId) personIdsToFetch.add(commissionPersonId);
  if (careerRule) {
    for (const s of careerRule.shares) personIdsToFetch.add(s.personId);
  }
  for (const id of personIdsToFetch) if (personMap.has(id)) personIdsToFetch.delete(id);
  const fetchedPeople = personIdsToFetch.size
    ? await tx.person.findMany({
        where: { id: { in: [...personIdsToFetch] }, OR: [{ ownerTeamId: null }, { ownerTeamId: operatingTeamId }] },
        select: { id: true, name: true, paymentDestination: true, paymentDestinationType: true },
      })
    : [];
  for (const person of fetchedPeople) personMap.set(person.id, person);

  const payerPerson = payerPersonId ? personMap.get(payerPersonId) ?? null : null;
  const holderPerson = holderPersonId ? personMap.get(holderPersonId) ?? null : null;
  const feePerson = feePersonId ? personMap.get(feePersonId) ?? null : null;
  const commPerson = commissionPersonId ? personMap.get(commissionPersonId) ?? null : null;

  const careerPayeeMeta = new Map<string, { name: string; destination: string | null; destinationType: string | null }>();
  if (careerRule) {
    for (const s of careerRule.shares) {
      const p = personMap.get(s.personId);
      careerPayeeMeta.set(s.personId, {
        name: p?.name ?? s.name,
        destination: p?.paymentDestination ?? null,
        destinationType: p?.paymentDestinationType ?? null,
      });
    }
  }

  // Custódia, atribuição de recebimentos e repasses para este Show (helper canônico E74-R01)
  const isSharedDeal = deal.shows.length > 1;
  const showFinanceTeamMap = new Map(deal.shows.map(s => [s.id, resolveShowFinanceTeamId(s)]));
  const distinctFinanceTeams = new Set(deal.shows.map(s => showFinanceTeamMap.get(s.id)));
  const isMixedMultiTeamDeal = isSharedDeal && distinctFinanceTeams.size > 1;
  const activeTransfers = deal.teamTransfers.filter(t => t.voidedAt === null);
  const {
    settlement, attributedReceipts,
    refundedForShowCents,
    finesReceivedForShowCents,
    finesPaidForShowCents,
    externalHeldForThisShowCents,
    inboundTransferToShowCents: inboundValidCents,
    pendingInboundTransferCents: pendingInboundCents,
    divergentInboundTransferCents: divergentInboundCents,
    receiptIssues,
  } = resolveShowReceiptAndTransferInputs({
    showId: show.id,
    dealShowIds: deal.shows.map(s => s.id),
    showFinanceTeams: showFinanceTeamMap,
    receiptInputs,
    signals: receiptAccount.signals,
    activeTransfers,
    operatingTeamId,
    nineTeamId,
    effectiveScope,
    payerIsNineOrg,
    payerPersonId,
  });

  // Taxa Nine Shows (somente se gerido por equipe externa)
  const isExternalManaged = (isNineContext || teamFeeDebtor(show) === operatingTeamId) && (
    (show.financeMode === 'EXTERNAL' && !!show.financeTeamId) || show.teamFeeEntries.length > 0 || !!show.teamFeeRules[0]?.debtorTeamId);
  const latestTeamFeeRule = show.teamFeeRules[0] ?? null;
  const debtorTeamId = teamFeeDebtor(show);
  const effectiveTeamFeeRule = latestTeamFeeRule
    ? {
        mode: latestTeamFeeRule.mode,
        fixedAmountCents: latestTeamFeeRule.fixedAmountCents,
        percentUnits: latestTeamFeeRule.percentUnits,
        debtorTeamId,
        source: 'SHOW_OVERRIDE' as const,
      }
    : careerRule && careerRule.defaultExternalFeeMode !== 'EXEMPT'
      ? {
          mode: careerRule.defaultExternalFeeMode,
          fixedAmountCents: careerRule.defaultExternalFeeAmountCents,
          percentUnits: careerRule.defaultExternalFeePercentUnits,
          debtorTeamId,
          source: 'ARTIST_DEFAULT' as const,
        }
      : {
          mode: 'EXEMPT' as const,
          fixedAmountCents: null,
          percentUnits: null,
          debtorTeamId,
          source: 'EXEMPT' as const,
        };

  // Para calcular a Taxa Nine Shows em %, precisamos do cachê original da apresentação (protegendo logística!)
  const calcBaseForTeamFee = (() => {
    if (latestTerms?.compositionMode === 'FEE' || latestTerms?.compositionMode === 'CLIENT_LOGISTICS') return showGrossCents;
    if (latestTerms?.compositionMode === 'BREAKDOWN') return latestTerms.baseFeeCents;
    if (show.pricingComposition === 'FEE' || show.pricingComposition === 'CLIENT_LOGISTICS') return showGrossCents;
    if (show.pricingComposition === 'BREAKDOWN') return show.feeCents;
    if (show.feeCents !== null) return show.feeCents;
    return null;
  })();

  const teamFeeSummary = computeTeamFeeSummary(
    isExternalManaged ? effectiveTeamFeeRule : null,
    calcBaseForTeamFee,
    show.teamFeeEntries.filter(e => e.debtorTeamId === debtorTeamId).map(e => ({
      id: e.id,
      amountCents: e.amountCents,
      status: e.status,
      conferenceStatus: e.conferenceStatus,
      holderIsNineOrg: e.holderIsNineOrg,
      holderPersonId: e.holderPersonId,
      holderDivergent: e.holderDivergent,
      voided: e.voidedAt !== null,
    })),
    isExternalManaged,
  );

  // Custos da equipe operadora (fonte única: ProductionEntry)
  const scopedEntries = show.productionEntries.filter(
    e => e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );
  const costInputs: Array<EntryCalculationInput & { id: string; name: string }> = scopedEntries.map(e => ({
    id: e.id,
    name: e.kind === 'TEAM' ? (e.person?.name ?? e.payeeNameFree ?? e.payeeNameSnapshot ?? 'Profissional') : e.description,
    kind: e.kind,
    amountCents: e.amountCents,
    funding: e.funding,
    costCategory: e.costCategory,
    hasPayee: Boolean(
      e.payeeIsNineOrg || e.receiverPersonId || e.payeeNameFree || e.personId || e.payeeNameSnapshot,
    ),
    removed: e.removedAt !== null,
    payments: e.payments.map(p => ({
      amountCents: p.amountCents,
      divergence: p.divergence,
      voided: p.voidedAt !== null,
      alreadyPaid: p.alreadyPaid,
    })),
  }));

  const scopedObligationPayments = show.obligationPayments.filter(p => p.teamId === operatingTeamId);

  const position = computeShowFinancePosition({
    scope, settlement,
    showId: show.id,
    phase: effectivePhase,
    confirmed: show.confirmedEvidenceId !== null,
    grossCents: showGrossCents,
    commercialComposition: show.pricingComposition,
    commercialFeeCents: show.feeCents,
    commercialLogisticsCents: show.logisticsCents,
    terms: {
      scope: effectiveScope,
      payerIsNineOrg,
      payerPersonId,
      payerName: payerIsNineOrg ? 'Nine Shows' : (payerPerson?.name ?? 'A definir'),
      holderIsNineOrg,
      holderPersonId,
      holderName: holderIsNineOrg ? 'Nine Shows' : (holderPerson?.name ?? 'A definir'),
      feeUnits,
      feeIsNineOrg,
      feePersonId,
      feeCreditorName: feeIsNineOrg ? 'Nine Shows' : (feePerson?.name ?? 'Nine Shows'),
      feeCreditorDestination: feeIsNineOrg ? null : (feePerson?.paymentDestination ?? null),
      feeCreditorDestinationType: feeIsNineOrg ? null : (feePerson?.paymentDestinationType ?? null),
      feeSpecific: latestTerms?.feeSpecific ?? false,
      commissionUnits,
      commissionPersonId,
      commissionCreditorName: commPerson?.name ?? deal.owner.name,
      commissionCreditorDestination: commPerson?.paymentDestination ?? null,
      commissionCreditorDestinationType: commPerson?.paymentDestinationType ?? null,
      commissionSpecific: latestTerms?.commissionSpecific ?? false,
      compositionMode: latestTerms?.compositionMode ?? null,
      baseFeeCents: latestTerms?.baseFeeCents ?? null,
      logisticsBudgetCents: latestTerms?.logisticsBudgetCents ?? null,
      canceledTermsConfirmed: latestTerms?.canceledTermsConfirmed ?? false,
      canceledFeeCents: latestTerms?.canceledFeeCents ?? null,
      canceledCommissionCents: latestTerms?.canceledCommissionCents ?? null,
    },
    careerRule,
    careerPayeeMeta,
    costs: costInputs,
    obligationPayments: scopedObligationPayments.map(p => ({
      id: p.id,
      obligationKind: p.obligationKind,
      obligationKey: p.obligationKey,
      settlementType: p.settlementType,
      amountCents: p.amountCents,
      coverageKind: p.coverageKind,
      coverageCents: p.coverageCents,
      coveragePayerName: p.coveragePayerName,
      paidAt: p.paidAt,
      recipientPersonId: p.recipientPersonId,
      recipientName: p.recipientName,
      destinationSnapshot: p.destinationSnapshot,
      destinationTypeSnapshot: p.destinationTypeSnapshot,
      divergence: p.divergence,
      voided: p.voidedAt !== null,
    })),
    attributedReceipts,
    refundedForShowCents,
    finesReceivedForShowCents,
    finesPaidForShowCents,
    receiptIssues,
    inboundTransferToShowCents: inboundValidCents,
    pendingInboundTransferCents: pendingInboundCents,
    divergentInboundTransferCents: divergentInboundCents,
    teamFeeSummary,
    operatingTeamId,
    isNineContext,
  });

  const scopedClosures = show.financialClosures.filter(c => c.teamId === operatingTeamId);
  const latestClosure = scopedClosures[0] ?? null;
  const isClosed = Boolean(latestClosure && !latestClosure.reviewOpen);

  return {
    today,
    effectivePhase,
    isNineContext,
    isExternalManaged,
    isSharedDeal,
    isMixedMultiTeamDeal,
    dealTotal,
    soldDate,
    careerRule,
    careerRules,
    latestTerms,
    effectiveScope,
    payerIsNineOrg,
    payerPersonId,
    payerName: payerIsNineOrg ? 'Nine Shows' : (payerPerson?.name ?? 'A definir'),
    holderIsNineOrg,
    holderPersonId,
    holderName: holderIsNineOrg ? 'Nine Shows' : (holderPerson?.name ?? 'A definir'),
    feeIsNineOrg,
    feePersonId,
    feeCreditorName: feeIsNineOrg ? 'Nine Shows' : (feePerson?.name ?? 'Nine Shows'),
    commissionPersonId,
    commissionCreditorName: commPerson?.name ?? deal.owner.name,
    receiptAccount, scope, settlement,
    attributedReceipts,
    refundedForShowCents,
    finesReceivedForShowCents,
    finesPaidForShowCents,
    externalHeldForThisShowCents,
    inboundValidCents,
    pendingInboundCents,
    divergentInboundCents,
    teamFeeSummary,
    scopedEntries,
    scopedObligationPayments,
    scopedClosures,
    latestClosure,
    isClosed,
    position,
  };
}

function assertNotClosed(state: { isClosed: boolean; latestClosure: { version: number } | null }) {
  if (state.isClosed && state.latestClosure) {
    throw new Problem(
      409,
      `Este Show está fechado na versão v${state.latestClosure.version}. Abra uma revisão contextual antes de alterar registros financeiros.`,
    );
  }
}

// ============================================================================
// COM-FIN-01 · Fronteira unificada de revisão contextual (última versão vigente por chave)
// ============================================================================

async function getLatestClosuresByKey(
  tx: Tx,
  showIds: readonly string[],
  teamIds?: readonly string[],
) {
  if (!showIds.length) return [];
  // CF04: NUNCA filtrar reviewOpen=false antes de selecionar a versão mais recente por (showId, teamId)!
  const all = await tx.showFinancialClosure.findMany({
    where: {
      showId: { in: [...new Set(showIds)] },
      ...(teamIds && teamIds.length ? { teamId: { in: [...new Set(teamIds)] } } : {}),
    },
    orderBy: [{ version: 'desc' }],
  });
  const latest = new Map<string, (typeof all)[number]>();
  for (const closure of all) {
    const key = `${closure.showId}:${closure.teamId}`;
    if (!latest.has(key)) latest.set(key, closure);
  }
  return [...latest.values()];
}

async function assertNoAffectedClosedShows(
  tx: Tx,
  showIds: readonly string[],
  teamIds?: readonly string[],
  customMessage?: string,
) {
  const latest = await getLatestClosuresByKey(tx, showIds, teamIds);
  const closed = latest.find(c => !c.reviewOpen);
  if (closed) {
    throw new Problem(
      409,
      customMessage ??
        `Uma apresentação afetada já está fechada (v${closed.version}). Abra a revisão contextual antes de alterar este fato.`,
    );
  }
}

export async function guardAndHandleClosureImpact(
  tx: Tx,
  session: Session,
  input: {
    showIds: readonly string[];
    teamIds?: readonly string[];
    reason: string;
    materialChanged: boolean;
    sourceLabel?: string;
  },
) {
  if (!input.materialChanged || !input.showIds.length) return { openedCount: 0 };
  const latest = await getLatestClosuresByKey(tx, input.showIds, input.teamIds);
  const closed = latest.filter(c => !c.reviewOpen);
  if (!closed.length) return { openedCount: 0 };

  const affectedShowIds = [...new Set(closed.map(c => c.showId))];
  const shows = await tx.show.findMany({
    where: { id: { in: affectedShowIds } },
    select: {
      id: true,
      title: true,
      artistId: true,
      artistTeamId: true,
      confirmedEvidenceId: true,
      phase: true,
      commercialDate: true,
      productionMode: true,
      productionTeamId: true,
      productionResponsiblePersonId: true,
      financeMode: true,
      financeTeamId: true,
      artist: { select: { personId: true } },
      deal: { select: { teamId: true } },
    },
  });
  const showMap = new Map(shows.map(s => [s.id, s]));
  const today = todaySaoPaulo();

  // Autoridade: SOMENTE ADMIN Nine em escopo ou Financeiro autorizado da equipe daquele fechamento pode abrir revisão!
  // Vendedor, Produtor, Gestor, Artista ou Financeiro de outra equipe recebem 409 ANTES de qualquer escrita.
  for (const closure of closed) {
    const s = showMap.get(closure.showId);
    if (!s) throw missing();
    const authShow = toProductionAuthShow(s, today);
    const isAdminAllowed =
      session.identity.nineAdmin && (session.teamId === null || session.teamId === closure.teamId);
    const isFinanceAllowed =
      session.teamId === closure.teamId &&
      canEditShowFinance(session.identity, session.teamId, authShow, new Set([closure.teamId]));
    if (!isAdminAllowed && !isFinanceAllowed) {
      throw new Problem(
        409,
        `A apresentação "${s.title}" já está fechada no Financeiro (v${closure.version}). Alterações materiais exigem revisão contextual aberta pelo Financeiro autorizado ou ADMIN Nine antes de salvar.`,
      );
    }
  }

  const now = new Date();
  const prefix = input.sourceLabel ?? 'Impacto material (COM-FIN-01)';
  for (const closure of closed) {
    const s = showMap.get(closure.showId)!;
    await tx.showFinancialClosure.update({
      where: { id: closure.id },
      data: {
        reviewOpen: true,
        reviewReason: `${prefix}: ${input.reason}`.slice(0, 300),
        reviewOpenedAt: now,
        reviewOpenedByAccountId: session.accountId,
        reviewOpenedByPersonId: session.identity.personId,
      },
    });
    await auditLog(tx, session, {
      teamId: closure.teamId,
      action: 'finance.show.review.open',
      entity: 'financial-closure',
      entityId: closure.id,
      label: `${s.title} · Revisão v${closure.version}`,
      reason: `${prefix}: ${input.reason}`.slice(0, 240),
      after: { version: closure.version, reviewOpen: true, automaticAuthorized: true },
    });
  }
  return { openedCount: closed.length };
}

// ============================================================================
// Leitores de Financeiro (UX-01-A, UX-03B R1, Artista PDF, G08 Comissões)
// ============================================================================

export async function listFinanceShows(
  tx: Tx,
  session: Session,
  filters: { q?: string; status?: string; artistId?: string; pendingPage?: number; pendingLimit?: number } = {},
) {
  const nineTeamId = await resolveNineTeamId(tx);
  const canAccess =
    session.identity.nineAdmin ||
    (session.teamId !== null &&
      session.identity.memberships.some(m => m.active && m.teamId === session.teamId && m.role === 'FINANCE'));
  if (!canAccess) throw forbidden();

  const today = todaySaoPaulo();
  const rawShows = await tx.show.findMany({
    where: {
      ...(!session.identity.nineAdmin ? { artistId: { in: artistsForAction(session.identity, session.teamId, 'finance.read') } } : {}),
      confirmedEvidenceId: { not: null },
      deal: { team: participant },
      // Não hidratar o livro de uma apresentação sem gestão e sem fatos.
      OR: [
        { financeMode: { in: ['INTERNAL', 'EXTERNAL'] }, financeTeamId: { not: null } },
        { economicTerms: { some: {} } }, { financialClosures: { some: {} } },
        { obligationPayments: { some: {} } }, { productionEntries: { some: {} } },
        { productionResources: { some: {} } }, { teamFeeRules: { some: {} } },
        { teamFeeEntries: { some: {} } },
        { deal: { receipts: { some: {} } } }, { deal: { teamTransfers: { some: {} } } },
      ],
      AND: filters.artistId ? { artistId: filters.artistId } : {},
    },
    select: { id: true },
    orderBy: [{ commercialDate: 'asc' }, { id: 'asc' }],
  });
  const authorizedIds = rawShows.map(s => s.id);

  let totalContractedCents = 0n;
  let totalReceivedCents = 0n;
  let totalTransfersInCents = 0n;
  let totalTransfersOutCents = 0n;
  let totalCustodyCents = 0n;
  let totalRemainingToReceiveCents = 0n;
  let totalToPayCents = 0n;
  let hasUnknownContracted = false;

  const seenDealsForMetrics = new Set<string>();
  const items = [];
  const artistMap = new Map<string, string>();

  const people = paymentPeopleByTeam();
  for await (const full of financeShowsInOrder(tx, authorizedIds)) {
    const operatingTeamId = financeBook(session, full);

    const managedTeam = resolveShowFinanceTeamId(full);
    const books = historicalBooks(full, full.deal);
    const hasOwnFacts = books.has(operatingTeamId);
    if (!canOpenShowFinance(session.identity, session.teamId, toProductionAuthShow(full, today), books)) continue;
    if (!managedTeam && !hasOwnFacts) continue;
    const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId, people(operatingTeamId));
    artistMap.set(full.artistId, full.artist.name);
    const isExternalOnlyInNine = st.isNineContext && st.isExternalManaged && st.effectiveScope === 'EXTERNAL';

    const current = managedTeam === operatingTeamId;
    const hasSettlement = current || obligationBooks(full).has(operatingTeamId);
    const due = hasSettlement ? st.position.totalToPayCents : st.position.costsDueCents;
    // UX90-03: separar recebimento comercial líquido do livro, repasses entrada/saída e saldo em custódia (centavo a centavo).
    const clientReceivedInBookCents = st.settlement.custody + st.settlement.outgoing - st.inboundValidCents;
    const transfersInCents = st.inboundValidCents;
    const transfersOutCents = st.settlement.outgoing;
    const custodyCents = st.settlement.custody;

    // Métricas UX-01-A (sem duplicar acordos de pacote nem misturar caixa externo no caixa Nine!)
    if (st.effectivePhase !== 'CANCELED' && (managedTeam === operatingTeamId || hasOwnFacts)) {
      if (!isExternalOnlyInNine) {
        totalToPayCents += due;
        if (current && st.position.grossCents !== null) totalContractedCents += st.position.grossCents;
        else if (current) hasUnknownContracted = true;
        totalReceivedCents += clientReceivedInBookCents;
        totalTransfersInCents += transfersInCents;
        totalTransfersOutCents += transfersOutCents;
        totalCustodyCents += custodyCents;
        if (current && st.position.grossCents !== null && st.position.grossCents > st.position.netAttributedReceived) {
          totalRemainingToReceiveCents += st.position.grossCents - st.position.netAttributedReceived;
        }
      } else if (!seenDealsForMetrics.has(full.dealId)) {
        seenDealsForMetrics.add(full.dealId);
      }
    }

    let statusKey: 'CLOSED' | 'REVIEW' | 'EXTERNAL' | 'CANCELED' | 'OPEN' = 'OPEN';
    let statusLabel = 'Em andamento';
    let statusTone: 'confirmed' | 'negotiation' | 'canceled' = 'negotiation';
    if (st.effectivePhase === 'CANCELED') {
      statusKey = 'CANCELED';
      statusLabel = 'Cancelado';
      statusTone = 'canceled';
    } else if (st.latestClosure && !st.latestClosure.reviewOpen) {
      statusKey = 'CLOSED';
      statusLabel = `Fechado v${st.latestClosure.version}`;
      statusTone = 'confirmed';
    } else if (st.latestClosure && st.latestClosure.reviewOpen) {
      statusKey = 'REVIEW';
      statusLabel = `Revisão aberta (v${st.latestClosure.version})`;
      statusTone = 'negotiation';
    } else if (isExternalOnlyInNine) {
      statusKey = 'EXTERNAL';
      statusLabel = 'Gestão externa';
      statusTone = 'canceled';
    }

    items.push({
      id: full.id,
      dealId: full.dealId,
      isPackage: st.isSharedDeal,
      packageSize: full.deal.shows.length,
      artistId: full.artistId,
      artistName: full.artist.name,
      title: full.title,
      clientName: canViewAllDealShowsFinance(session, full, today) ? full.deal.client.name : 'Contratante restrito ao acordo',
      commercialDate: full.commercialDate,
      city: full.city ?? full.venue?.city ?? null,
      region: full.region ?? full.venue?.region ?? null,
      phase: st.effectivePhase,
      scope: st.effectiveScope,
      grossCents: serializeBigInt(st.position.grossCents),
      receivedCents: clientReceivedInBookCents.toString(),
      custodyCents: custodyCents.toString(),
      transfersInCents: transfersInCents.toString(),
      transfersOutCents: transfersOutCents.toString(),
      toPayCents: isExternalOnlyInNine ? null : due.toString(),
      resultCents: hasSettlement ? serializeBigInt(st.position.resultCents) : null,
      negativeResult: hasSettlement && st.position.negativeResult,
      statusKey,
      statusLabel,
      statusTone,
      closureVersion: st.latestClosure?.version ?? null,
      reviewOpen: st.latestClosure?.reviewOpen ?? false,
      closeable: st.position.closeable,
      pendingSignals: st.receiptAccount.signals.filter(s => s.scopeShowIds.includes(full.id) && s.status === 'PENDING').length,
      teamFeeStatus: st.teamFeeSummary.applicable ? st.teamFeeSummary.status : null,
      teamFeeDueCents: st.teamFeeSummary.applicable ? serializeBigInt(st.teamFeeSummary.dueCents) : null,
    });
  }

  const needle = normalizeSearchText(filters.q);
  const filtered = items.filter(item => {
    if (filters.status && item.statusKey !== filters.status) return false;
    if (needle) {
      const hay = normalizeSearchText([item.title, item.artistName, item.clientName, item.city].filter(Boolean).join(' '));
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  // UX90-01 + V97 R07: contagem exata e paginação real para shows confirmados sem responsabilidade financeira (sem corte silencioso em 50).
  const pendingPageSize = Math.max(1, Math.min(50, Math.floor(Number(filters.pendingLimit)) || 50));
  const pendingWhere: Prisma.ShowWhereInput = {
    confirmedEvidenceId: { not: null },
    phase: 'ACTIVE',
    financeMode: 'UNASSIGNED',
    deal: { team: participant },
    ...(session.teamId ? { OR: [{ deal: { teamId: session.teamId } }, { artistTeamId: session.teamId }] } : {}),
  };
  let pendingResponsibilityTotal = 0;
  let pendingResponsibilityPage = 1;
  let pendingResponsibilityPages = 1;
  let pendingResponsibility: Array<{
    id: string;
    dealId: string;
    artistName: string;
    title: string;
    commercialDate: string | null;
    city: string | null;
    region: string | null;
    productionPending: boolean;
  }> = [];

  if (session.identity.nineAdmin) {
    pendingResponsibilityTotal = await tx.show.count({ where: pendingWhere });
    pendingResponsibilityPages = Math.max(1, Math.ceil(pendingResponsibilityTotal / pendingPageSize));
    pendingResponsibilityPage = Math.max(
      1,
      Math.min(pendingResponsibilityPages, Math.floor(Number(filters.pendingPage)) || 1),
    );
    if (pendingResponsibilityTotal > 0) {
      const pendingRows = await tx.show.findMany({
        where: pendingWhere,
        select: {
          id: true,
          dealId: true,
          title: true,
          commercialDate: true,
          city: true,
          region: true,
          productionMode: true,
          artist: { select: { name: true } },
          venue: { select: { city: true, region: true } },
        },
        orderBy: [{ commercialDate: 'asc' }, { id: 'asc' }],
        skip: (pendingResponsibilityPage - 1) * pendingPageSize,
        take: pendingPageSize,
      });
      pendingResponsibility = pendingRows.map(s => ({
        id: s.id,
        dealId: s.dealId,
        artistName: s.artist.name,
        title: s.title,
        commercialDate: s.commercialDate,
        city: s.city ?? s.venue?.city ?? null,
        region: s.region ?? s.venue?.region ?? null,
        productionPending: s.productionMode === 'UNASSIGNED',
      }));
    }
  }

  return {
    metrics: {
      contractedCents: totalContractedCents.toString(),
      contractedIncomplete: hasUnknownContracted,
      receivedCents: totalReceivedCents.toString(),
      transfersInCents: totalTransfersInCents.toString(),
      transfersOutCents: totalTransfersOutCents.toString(),
      custodyCents: totalCustodyCents.toString(),
      remainingToReceiveCents: totalRemainingToReceiveCents.toString(),
      toPayCents: totalToPayCents.toString(),
    },
    canAccessTeamFees: canAccessTeamFeesTab(session.identity, session.teamId, nineTeamId),
    hasEmptyRoleScope: !session.identity.nineAdmin && artistsForAction(session.identity, session.teamId, 'finance.read').length === 0,
    pendingResponsibility,
    pendingResponsibilityTotal,
    pendingResponsibilityPage,
    pendingResponsibilityPages,
    artists: [...artistMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    items: filtered,
  };
}

export async function getShowFinanceDetail(tx: Tx, session: Session, showId: string) {
  const full = await loadShowFullFinance(tx, showId);
  if (!full) return null;
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  const books = historicalBooks(full, full.deal);
  if (!canOpenShowFinance(session.identity, session.teamId, authShow, books)) return null;

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  const canEdit = !!resolveShowFinanceTeamId(full) && canEditShowFinance(session.identity, session.teamId, authShow);
  const canSettle = canEdit || canEditShowFinance(session.identity, session.teamId, authShow, obligationBooks(full));
  const canReconcile = canEditShowFinance(session.identity, session.teamId, authShow, books);

  // Isolamento ADV01 / CF01: em pacote misto, filtrar estritamente valores, atribuições, irmãos e totais de terceiros!
  const canViewAllShows = canViewAllDealShowsFinance(session, full, today);
  const authorizedShowIds = new Set(
    full.deal.shows
      .filter(s => canOpenShowFinance(session.identity, session.teamId, dealShowAuthSubject(full.deal, s, today)))
      .map(s => s.id),
  );
  // Para ADMIN institucional ou usuário com escopo completo, todos os shows do acordo são visíveis
  if (canViewAllShows) {
    for (const s of full.deal.shows) authorizedShowIds.add(s.id);
  }
  // Sempre incluir o show atual aberto
  authorizedShowIds.add(full.id);

  const supervisor = session.identity.nineAdmin && session.teamId === null;
  const visibleReceipts = full.deal.receipts
    .filter(r => {
      if (supervisor) return true;
      const holder = r.holderTeamId ?? (r.book === 'INTERNAL' ? nineTeamId : null);
      if (holder !== operatingTeamId && !(r.book === 'UNKNOWN' && canViewAllShows)) return false;
      const attr = parseMoneyMapJson(r.attributions[0]?.values);
      return canViewAllShows || !st.isSharedDeal || Boolean(r.originShowId && authorizedShowIds.has(r.originShowId)) ||
        !!attr && Object.entries(attr).some(([id, amount]) => amount > 0n && authorizedShowIds.has(id));
    })
    .map(r => {
      const attr = parseMoneyMapJson(r.attributions[0]?.values);
      const filteredAttr = attr
        ? Object.fromEntries(
            Object.entries(attr)
              .filter(([k]) => canViewAllShows || authorizedShowIds.has(k))
              .map(([k, v]) => [k, v.toString()]),
          )
        : null;
      const showSafeOrigin =
        r.originShowId && (canViewAllShows || authorizedShowIds.has(r.originShowId)) ? r.originShowId : null;
      return {
        id: r.id,
        revision: r.revision,
        kind: r.kind,
        signalEvidenceId: r.signalEvidenceId,
        installmentId: canViewAllShows ? r.installmentId : null,
        amountCents: r.amountCents.toString(),
        receivedAt: r.receivedAt,
        book: r.book,
        holderIsNineOrg: r.holderIsNineOrg,
        holderPersonId: r.holderPersonId,
        holderName: r.holderIsNineOrg ? 'Nine Shows' : (r.holderPerson?.name ?? r.holderTeam?.name ?? 'A conferir'),
        holderTeamId: r.holderTeamId,
        holderTeamName: r.holderTeam?.name ?? null,
        originShowId: showSafeOrigin,
        note: r.note,
        recordedByName: r.recordedByPerson.name,
        recordedAt: r.recordedAt.toISOString(),
        voided: r.voidedAt !== null,
        voidedReason: r.voidedReason,
        attributions: filteredAttr && Object.keys(filteredAttr).length > 0 ? filteredAttr : null,
      };
    });

  const visibleTransfers = full.deal.teamTransfers
    .filter(t => supervisor || ((!t.showId || authorizedShowIds.has(t.showId)) &&
      (t.fromTeamId === operatingTeamId || t.toTeamId === operatingTeamId)))
    .map(t => ({
      id: t.id,
      revision: t.revision,
      showId: t.showId && (canViewAllShows || authorizedShowIds.has(t.showId)) ? t.showId : null,
      fromTeamId: t.fromTeamId,
      fromTeamName: t.fromTeam.name,
      toTeamId: t.toTeamId,
      toTeamName: t.toTeam.name,
      amountCents: t.amountCents.toString(),
      transferredAt: t.transferredAt,
      holderName: t.holderIsNineOrg ? 'Nine Shows' : (t.holderPerson?.name ?? null),
      holderDivergent: t.holderDivergent,
      counterparty: t.counterparty,
      note: t.note,
      voided: t.voidedAt !== null,
      voidedReason: t.voidedReason,
      recordedByName: t.recordedByPerson.name,
    }));

  const delivery = full.productionDeliveries.find(d => d.teamId === operatingTeamId) ?? null;
  const scopedResources = full.productionResources.filter(r => r.teamId === operatingTeamId);

  // Catálogo de pessoas autorizadas para seleção de pagador/credor/destinatário
  const opTeam = await tx.team.findUnique({ where: { id: operatingTeamId }, select: { organizationId: true } });
  const peopleOptions = await tx.person.findMany({
    where: {
      inEnvironment: true,
      OR: [
        { ownerTeamId: operatingTeamId },
        {
          ownerTeamId: null,
          OR: [
            { memberships: { none: {} } },
            ...(opTeam ? [{ memberships: { some: { team: { organizationId: opTeam.organizationId }, active: true } } }] : []),
          ],
        },
      ],
    },
    select: { id: true, name: true, reference: true, paymentDestination: true, paymentDestinationType: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 300,
  });

  const custodianTeams = canEdit ? st.settlement.pendingTeams : [];
  const allowedTeamIdsForUi = new Set<string>([operatingTeamId, full.deal.teamId]);
  if (full.financeTeamId) allowedTeamIdsForUi.add(full.financeTeamId);
  for (const id of custodianTeams) allowedTeamIdsForUi.add(id);
  for (const receipt of visibleReceipts) if (receipt.holderTeamId) allowedTeamIdsForUi.add(receipt.holderTeamId);
  for (const t of visibleTransfers) {
    allowedTeamIdsForUi.add(t.fromTeamId);
    allowedTeamIdsForUi.add(t.toTeamId);
  }
  const participatingTeams = await tx.team.findMany({
    where: supervisor ? participant : { ...participant, id: { in: [...allowedTeamIdsForUi] } },
    select: { id: true, name: true, organization: { select: { name: true, systemKey: true } } },
    orderBy: [{ name: 'asc' }],
  });

  const siblingShows = full.deal.shows
    .filter(s => canViewAllShows || authorizedShowIds.has(s.id))
    .map(s => ({
      id: s.id,
      title: s.title,
      artistId: s.artistId,
      artistName: s.artist.name,
      commercialDate: s.commercialDate,
      phase: resolveEffectiveShowPhase(s, today),
      financeTeamId: resolveShowFinanceTeamId(s),
      individualPriceCents: serializeBigInt(resolveShowIndividualGross(full.deal, s)),
    }));

  const postDeliveryHistory = delivery
    ? await tx.productionHistoryEvent.findMany({
        where: {
          showId: full.id,
          entryId: { not: null },
          at: { gt: delivery.deliveredAt },
          OR: [{ teamId: null }, { teamId: operatingTeamId }],
        },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        select: {
          at: true,
          teamId: true,
          entryId: true,
          label: true,
          actorPerson: { select: { name: true } },
        },
      })
    : [];
  const postDeliverySummary = delivery
    ? summarizePostDeliveryChanges(
        delivery.deliveredAt,
        operatingTeamId,
        full.productionEntries.map(e => ({
          id: e.id,
          ownerTeamId: e.ownerTeamId,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
          removedAt: e.removedAt,
        })),
        postDeliveryHistory.map(h => ({
          at: h.at,
          teamId: h.teamId,
          entryId: h.entryId,
          label: h.label,
          actorName: h.actorPerson.name,
        })),
      )
    : null;

  return {
    id: full.id,
    dealId: full.dealId,
    revision: full.revision,
    artistId: full.artistId,
    artistName: full.artist.name,
    title: full.title,
    clientName: canViewAllShows ? full.deal.client.name : 'Contratante restrito ao acordo',
    commercialDate: full.commercialDate,
    clockTime: full.clockTime,
    overnight: full.overnight,
    effectiveDate: full.effectiveDate,
    city: full.city ?? full.venue?.city ?? null,
    region: full.region ?? full.venue?.region ?? null,
    venueName: full.venue?.name ?? null,
    phase: st.effectivePhase,
    confirmed: full.confirmedEvidenceId !== null,
    isSharedDeal: st.isSharedDeal,
    isMixedMultiTeamDeal: st.isMixedMultiTeamDeal,
    canViewAllDealShows: canViewAllShows,
    dealPriceMode: full.deal.priceMode,
    dealTotalCents: canViewAllShows ? serializeBigInt(st.dealTotal) : null,
    operatingTeamId,
    nineTeamId,
    isNineContext: st.isNineContext,
    isExternalManaged: st.isExternalManaged,
    canEdit, canReconcile, canSettle, custodianTeams,
    showOperatingTeam: supervisor || !canEdit,
    ownsEconomics: st.scope.ownsEconomics,
    canManageTeamFeeRule: session.identity.nineAdmin,
    canReviewTeamFeeEntry: canAccessTeamFeesTab(session.identity, session.teamId, nineTeamId),
    canManageCareerRule: canManageArtistCareerRule(session.identity, session.teamId, full.artistId),
    isClosed: st.isClosed,
    siblingShows,
    delivery: delivery
      ? {
          id: delivery.id,
          deliveredByName: delivery.deliveredByPerson.name,
          deliveredAt: delivery.deliveredAt.toISOString(),
          costCents: delivery.knownCostCents.toString(),
          entryCount: delivery.entryCount,
          lateAdjustmentsCount: postDeliverySummary?.totalCount ?? 0,
          lateAddedCount: postDeliverySummary?.addedCount ?? 0,
          lateEditedCount: postDeliverySummary?.editedCount ?? 0,
          lateRemovedCount: postDeliverySummary?.removedCount ?? 0,
          lateLatestActorName: postDeliverySummary?.latestActorName ?? null,
          lateLatestAt: postDeliverySummary?.latestAt?.toISOString() ?? null,
        }
      : null,
    resources: scopedResources.map(r => ({
      id: r.id,
      amountCents: r.amountCents.toString(),
      providedAt: r.providedAt,
      recipientName: r.recipientName,
      note: r.note,
      recordedByName: r.recordedByPerson.name,
    })),
    terms: {
      version: st.latestTerms?.version ?? 0,
      scope: st.effectiveScope,
      soldDate: st.soldDate,
      payerIsNineOrg: st.payerIsNineOrg,
      payerPersonId: st.payerPersonId,
      payerName: st.payerName,
      holderIsNineOrg: st.holderIsNineOrg,
      holderPersonId: st.holderPersonId,
      holderName: st.holderName,
      feeUnits: serializeBigInt(st.position.feeUnits),
      feePercentFormatted: formatRateUnits(st.position.feeUnits),
      feeIsNineOrg: st.feeIsNineOrg,
      feePersonId: st.feePersonId,
      feeCreditorName: st.feeCreditorName,
      feeSpecific: st.latestTerms?.feeSpecific ?? false,
      commissionUnits: serializeBigInt(st.position.commissionUnits),
      commissionPercentFormatted: formatRateUnits(st.position.commissionUnits),
      commissionPersonId: st.commissionPersonId,
      commissionCreditorName: st.commissionCreditorName,
      commissionSpecific: st.latestTerms?.commissionSpecific ?? false,
      compositionMode: st.position.effectiveComposition,
      baseFeeCents: serializeBigInt(st.position.baseFeeCents),
      logisticsBudgetCents: serializeBigInt(st.position.logisticsBudgetCents),
      canceledTermsConfirmed: st.latestTerms?.canceledTermsConfirmed ?? false,
      canceledFeeCents: serializeBigInt(st.latestTerms?.canceledFeeCents),
      canceledCommissionCents: serializeBigInt(st.latestTerms?.canceledCommissionCents),
      careerRuleId: st.careerRule?.id ?? null,
      careerRuleVersion: st.careerRule?.version ?? null,
      careerRuleEffectiveDate: st.careerRule?.effectiveDate ?? null,
      careerShares: canSettle && st.careerRule
        ? st.careerRule.shares.map(s => ({
            personId: s.personId,
            name: s.name,
            units: s.units.toString(),
            percentFormatted: formatRateUnits(s.units),
          }))
        : [],
    },
    availableCareerRules: (canSettle ? st.careerRules : []).map(r => ({
      id: r.id,
      version: r.version,
      effectiveDate: r.effectiveDate,
      sharesCount: r.shares.length,
    })),
    receiptsSummary: {
      clientReceivedInBookCents: (st.settlement.custody + st.settlement.outgoing - st.inboundValidCents).toString(),
      custodyCents: st.settlement.custody.toString(),
      outgoingCents: st.settlement.outgoing.toString(),
      grossReceivedCents: canViewAllShows ? st.receiptAccount.grossReceivedCents.toString() : null,
      refundedCents: canViewAllShows ? st.receiptAccount.refundedCents.toString() : null,
      unlinkedRefundedCents: canViewAllShows ? st.receiptAccount.unlinkedRefundedCents.toString() : null,
      netReceivedCents: canViewAllShows ? st.receiptAccount.netReceivedCents.toString() : null,
      finesReceivedCents: canViewAllShows ? st.receiptAccount.finesReceivedCents.toString() : null,
      finesPaidCents: canViewAllShows ? st.receiptAccount.finesPaidCents.toString() : null,
      dealRemainingCents: canViewAllShows ? serializeBigInt(st.receiptAccount.dealRemainingCents) : null,
      dealExcessCents: canViewAllShows ? st.receiptAccount.dealExcessCents.toString() : null,
      attributedToShowCents: st.position.netAttributedReceived.toString(),
      refundedForShowCents: st.refundedForShowCents.toString(),
      finesReceivedForShowCents: st.finesReceivedForShowCents.toString(),
      finesPaidForShowCents: st.finesPaidForShowCents.toString(),
      externalHeldForShowCents: st.externalHeldForThisShowCents.toString(),
      inboundTransferCents: st.inboundValidCents.toString(),
      pendingInboundTransferCents: st.pendingInboundCents.toString(),
      divergentInboundTransferCents: st.divergentInboundCents.toString(),
    },
    signals: st.receiptAccount.signals
      .filter(s => canViewAllShows || (canEdit && s.scopeShowIds.includes(full.id)))
      .map(s => ({
        evidenceId: s.evidenceId,
        amountCents: s.amountCents.toString(),
        paidAt: s.paidAt,
        scopeShowIds: canViewAllShows ? s.scopeShowIds : s.scopeShowIds.filter(sid => authorizedShowIds.has(sid)),
        status: s.status,
        linkedReceiptIds: supervisor
          ? s.linkedReceiptIds
          : s.linkedReceiptIds.filter(rid => visibleReceipts.some(r => r.id === rid)),
        incoherent: s.incoherent,
        incoherentReason: s.incoherentReason,
        note: supervisor || (canViewAllShows && s.linkedReceiptIds.every(id => visibleReceipts.some(r => r.id === id))) ? s.note : null,
      })),
    installments: canViewAllShows
      ? st.receiptAccount.installments.map(i => ({
          id: i.id,
          position: i.position,
          scheduledCents: serializeBigInt(i.scheduledCents),
          dueDate: i.dueDate,
          directPaidCents: i.directPaidCents.toString(),
          absorbedPaidCents: i.absorbedPaidCents.toString(),
          paidCents: i.paidCents.toString(),
          refundedCents: i.refundedCents.toString(),
          netPaidCents: i.netPaidCents.toString(),
          remainingCents: serializeBigInt(i.remainingCents),
          payableCents: serializeBigInt(i.payableCents),
          status: i.status,
          directQuote: i.directQuote,
        }))
      : [],
    receipts: visibleReceipts,
    transfers: visibleTransfers,
    costs: st.scopedEntries.map(e => {
      const calc: EntryCalculationInput = {
        kind: e.kind,
        amountCents: e.amountCents,
        funding: e.funding,
        costCategory: e.costCategory,
        hasPayee: Boolean(e.payeeIsNineOrg || e.receiverPersonId || e.payeeNameFree || e.personId || e.payeeNameSnapshot),
        removed: false,
        payments: e.payments.map(p => ({ amountCents: p.amountCents, divergence: p.divergence, voided: p.voidedAt !== null })),
      };
      const linked = e.receiverPerson ?? (!e.payeeNameFree ? e.person : null);
      const destSnapshot = {
        payeeIsNineOrg: e.payeeIsNineOrg,
        linkedPersonName: linked?.name ?? null,
        linkedPersonDestination: linked?.paymentDestination ?? null,
        linkedPersonDestinationType: linked?.paymentDestinationType ?? null,
        payeeNameFree: e.payeeNameFree,
        destinationOverride: e.destinationOverride,
        destinationValue: e.destinationValue,
        destinationType: e.destinationType,
        payeeNameSnapshot: e.payeeNameSnapshot,
        payeeDestinationSnapshot: e.payeeDestinationSnapshot,
        payeeDestinationTypeSnapshot: e.payeeDestinationTypeSnapshot,
      };
      const paymentDetails = resolveEntryPaymentDetails(destSnapshot);
      const bal = computeEntryBalance(calc);
      const paidCents = sumActivePayments(calc.payments);
      const activePays = e.payments.filter(p => p.voidedAt === null);
      const canRemove = activePays.length === 0 && isExternalDue(calc) && e.funding !== 'REFUND';
      const quote = directPaymentQuoteForEntry({ ...calc, ...destSnapshot });
      return {
        id: e.id,
        revision: e.revision,
        kind: e.kind,
        name: e.kind === 'TEAM' ? (e.person?.name ?? e.payeeNameFree ?? e.payeeNameSnapshot ?? 'Profissional') : e.description,
        description: e.description,
        personId: e.personId,
        receiverId: e.receiverPersonId,
        payeeIsNineOrg: e.payeeIsNineOrg,
        payeeNameFree: e.payeeNameFree,
        note: e.note,
        amountCents: serializeBigInt(e.amountCents),
        paidCents: paidCents.toString(),
        funding: e.funding,
        costCategory: e.costCategory,
        balanceCents: serializeBigInt(bal),
        hasDivergence: hasPaymentDivergence(calc),
        canRemove,
        directPaymentQuote: quote
          ? {
              amountCents: quote.amountCents.toString(),
              recipientName: quote.recipientName,
              destination: quote.destination,
              destinationType: quote.destinationType,
              serialized: JSON.stringify({
                amountCents: quote.amountCents.toString(),
                recipientName: quote.recipientName,
                destination: quote.destination,
                destinationType: quote.destinationType,
              }),
            }
          : null,
        paymentDetails,
        proofDocument:
          e.proofDocument && (supervisor || e.proofDocument.ownerTeamId === operatingTeamId)
            ? { id: e.proofDocument.id, originalName: e.proofDocument.originalName, byteSize: e.proofDocument.byteSize }
            : null,
        payments: e.payments.map(p => ({
          id: p.id,
          amountCents: p.amountCents.toString(),
          paidAt: p.paidAt,
          recipientName: p.recipientName,
          destination: p.destinationSnapshot,
          destinationType: p.destinationTypeSnapshot,
          alreadyPaid: p.alreadyPaid,
          divergence: p.divergence,
          note: p.note,
          voided: p.voidedAt !== null,
          voidedReason: p.voidedReason,
          recordedByName: p.recordedByPerson.name,
        })),
      };
    }),
    economics: {
      isCanceled: st.position.isCanceled,
      isCanceledFullyRefunded: st.position.isCanceledFullyRefunded,
      canceledNoMovement: st.position.canceledNoMovement,
      canceledNeedsResolution: st.position.canceledNeedsResolution,
      grossCents: serializeBigInt(st.position.grossCents),
      baseFeeCents: serializeBigInt(st.position.baseFeeCents),
      logisticsBudgetCents: serializeBigInt(st.position.logisticsBudgetCents),
      ordinaryCostCents: st.position.ordinaryCostCents.toString(),
      logisticsCostCents: st.position.logisticsCostCents.toString(),
      logisticsDeltaCents: serializeBigInt(st.position.logisticsDeltaCents),
      totalCostCents: st.position.totalCostCents.toString(),
      otherPaidCostsCents: st.position.otherPaidCostsCents.toString(),
      holderCashCostsCents: st.position.holderCashCostsCents.toString(),
      feeCents: st.position.feeCents.toString(),
      commissionCents: st.position.commissionCents.toString(),
      externalTeamFeeDeductedCents: st.position.externalTeamFeeDeducted.toString(),
      resultCents: serializeBigInt(st.position.resultCents),
      negativeResult: st.position.negativeResult,
      costsDueCents: st.position.costsDueCents.toString(),
      obligationsDueCents: canSettle ? st.position.obligationsDueCents.toString() : "0",
      totalToPayCents: (canSettle ? st.position.totalToPayCents : st.position.costsDueCents).toString(),
      externalPaidTotalCents: st.position.externalPaidTotalCents.toString(),
      ownSettledTotalCents: st.position.ownSettledTotalCents.toString(),
      coveredTotalCents: st.position.coveredTotalCents.toString(),
      ownCashSettledCents: st.position.ownCashSettledCents.toString(),
      availableCashBeforeOwnFeeCents: st.position.availableCashBeforeOwnFee.toString(),
      availableOwnFeeCashCents: st.position.availableOwnFeeCash.toString(),
      teamFeeAwaitingNineConfirmation: st.position.teamFeeAwaitingNineConfirmation,
      teamFeeNotLocatedNotice: st.position.teamFeeNotLocatedNotice,
      issues: st.position.issues,
      closeable: st.position.closeable,
    },
    obligations: (canSettle ? st.position.lines : []).map(l => ({
      key: l.key,
      kind: l.kind,
      label: l.label,
      creditorPersonId: l.creditorPersonId,
      creditorIsNineOrg: l.creditorIsNineOrg,
      creditorName: l.creditorName,
      destination: l.destination,
      destinationType: l.destinationType,
      units: serializeBigInt(l.units),
      dueCents: l.dueCents.toString(),
      paidCents: l.paidCents.toString(),
      externalPaidCents: l.externalPaidCents.toString(),
      ownSettledCents: l.ownSettledCents.toString(),
      coveredCents: l.coveredCents.toString(),
      remainingCents: l.remainingCents.toString(),
      ownFee: l.ownFee,
      ownFeeOverdrawn: l.ownFeeOverdrawn,
      hasDivergence: l.hasDivergence,
      directQuote: l.directQuote,
      payments: st.scopedObligationPayments
        .filter(p => p.obligationKey === l.key)
        .map(p => ({
          id: p.id,
          settlementType: p.settlementType,
          amountCents: p.amountCents.toString(),
          coverageKind: p.coverageKind,
          coverageCents: p.coverageCents.toString(),
          coveragePayerName: p.coveragePayerName,
          paidAt: p.paidAt,
          recipientName: p.recipientName,
          destination: p.destinationSnapshot,
          destinationType: p.destinationTypeSnapshot,
          divergence: p.divergence,
          note: p.note,
          voided: p.voidedAt !== null,
          voidedReason: p.voidedReason,
          recordedByName: p.recordedByPerson.name,
        })),
    })),
    teamFee: {
      applicable: st.teamFeeSummary.applicable,
      mode: st.teamFeeSummary.mode,
      source: st.teamFeeSummary.source,
      ruleLabel: st.teamFeeSummary.ruleLabel,
      debtorTeamId: st.teamFeeSummary.debtorTeamId,
      dueCents: serializeBigInt(st.teamFeeSummary.dueCents),
      declaredPaidCents: st.teamFeeSummary.declaredPaidCents.toString(),
      confirmedPaidCents: st.teamFeeSummary.confirmedPaidCents.toString(),
      declaredPendingCents: st.teamFeeSummary.declaredPendingCents.toString(),
      notLocatedPendingCents: st.teamFeeSummary.notLocatedPendingCents.toString(),
      divergentConfirmedCents: st.teamFeeSummary.divergentConfirmedCents.toString(),
      remainingToInformCents: serializeBigInt(st.teamFeeSummary.remainingToInformCents),
      remainingToConfirmCents: serializeBigInt(st.teamFeeSummary.remainingToConfirmCents),
      status: st.teamFeeSummary.status,
      entries: full.teamFeeEntries.filter(e => supervisor || st.isNineContext || e.debtorTeamId === operatingTeamId).map(e => ({
        id: e.id,
        amountCents: e.amountCents.toString(),
        paidAt: e.paidAt,
        status: e.status,
        conferenceStatus: e.conferenceStatus,
        holderName: e.holderIsNineOrg ? 'Nine Shows' : (e.holderPerson?.name ?? 'Titular não informado'),
        holderDivergent: e.holderDivergent,
        note: e.note,
        conferenceNote: e.conferenceNote,
        declaredByName: e.declaredByPerson.name,
        confirmedByName: e.confirmedByPerson?.name ?? null,
        voided: e.voidedAt !== null,
        voidedReason: e.voidedReason,
      })),
    },
    closures: st.scopedClosures.map(c => ({
      id: c.id,
      version: c.version,
      closedAt: c.closedAt.toISOString(),
      closedByName: c.closedByPerson.name,
      grossCents: c.grossCents.toString(),
      baseFeeCents: c.baseFeeCents.toString(),
      costCents: c.costCents.toString(),
      feeCents: c.feeCents.toString(),
      commissionCents: c.commissionCents.toString(),
      resultCents: c.resultCents.toString(),
      receivedCents: c.receivedCents.toString(),
      externalPaidCents: c.externalPaidCents.toString(),
      ownSettledCents: c.ownSettledCents.toString(),
      reviewOpen: c.reviewOpen,
      reviewReason: c.reviewReason,
      reviewOpenedAt: c.reviewOpenedAt?.toISOString() ?? null,
      reviewOpenedByName: c.reviewOpenedByPerson?.name ?? null,
      artistDocument: c.artistDocument
        ? {
            id: c.artistDocument.id,
            originalName: c.artistDocument.originalName,
            byteSize: c.artistDocument.byteSize,
            sha256: c.artistDocument.sha256,
          }
        : null,
    })),
    peopleOptions: (canEdit || canSettle) ? peopleOptions : [],
    participatingTeams: participatingTeams.map(t => ({
      id: t.id,
      name: t.name,
      organizationName: t.organization.name,
      isNineOrg: t.organization.systemKey === 'NINE',
    })),
  };
}

// Aba dedicada "Taxas de equipes" (estritamente ADMIN Nine / Financeiro Nine — UX-03B T03)
export async function listTeamFees(
  tx: Tx,
  session: Session,
  filters: { q?: string; status?: string } = {},
) {
  const nineTeamId = await resolveNineTeamId(tx);
  if (!canAccessTeamFeesTab(session.identity, session.teamId, nineTeamId)) {
    throw forbidden();
  }
  const shows = await tx.show.findMany({
    where: {
      confirmedEvidenceId: { not: null },
      deal: { team: participant },
      OR: [
        { financeMode: 'EXTERNAL', financeTeamId: { not: null } },
        { teamFeeRules: { some: {} } },
        { teamFeeEntries: { some: {} } },
      ],
    },
    select: { id: true },
    orderBy: [{ commercialDate: 'asc' }, { id: 'asc' }],
  });

  let totalDueCents = 0n;
  let totalDeclaredCents = 0n;
  let totalConfirmedCents = 0n;
  let totalPendingCents = 0n;
  const rows = [];

  for await (const full of financeShowsInOrder(tx, shows.map(s => s.id))) {
    const st = await computeShowContextState(tx, full, nineTeamId, nineTeamId);
    if (!st.isExternalManaged && !st.teamFeeSummary.applicable) continue;
    const tf = st.teamFeeSummary;
    if (tf.applicable && tf.dueCents !== null) totalDueCents += tf.dueCents;
    totalDeclaredCents += tf.declaredPaidCents;
    totalConfirmedCents += tf.confirmedPaidCents;
    if (tf.applicable && tf.remainingToConfirmCents !== null) totalPendingCents += tf.remainingToConfirmCents;

    const debtorTeam = [full.teamFeeRules[0]?.debtorTeam, full.financeTeam,
      ...full.teamFeeEntries.map(e => e.debtorTeam)].find(team => team?.id === tf.debtorTeamId);

    rows.push({
      showId: full.id,
      title: full.title,
      artistId: full.artistId,
      artistName: full.artist.name,
      commercialDate: full.commercialDate,
      phase: st.effectivePhase,
      debtorTeamId: tf.debtorTeamId ?? debtorTeam?.id ?? null,
      canOpenBook: canOpenShowFinance(session.identity, session.teamId, toProductionAuthShow(full, todaySaoPaulo()), historicalBooks(full, full.deal)),
      debtorTeamName: debtorTeam?.name ?? 'Equipe externa',
      applicable: tf.applicable,
      mode: tf.mode,
      ruleLabel: tf.ruleLabel,
      dueCents: serializeBigInt(tf.dueCents),
      declaredPaidCents: tf.declaredPaidCents.toString(),
      confirmedPaidCents: tf.confirmedPaidCents.toString(),
      notLocatedPendingCents: tf.notLocatedPendingCents.toString(),
      divergentConfirmedCents: tf.divergentConfirmedCents.toString(),
      remainingToConfirmCents: serializeBigInt(tf.remainingToConfirmCents),
      status: tf.status,
      entries: full.teamFeeEntries
        .filter(e => e.voidedAt === null && e.debtorTeamId === tf.debtorTeamId)
        .map(e => ({
          id: e.id,
          amountCents: e.amountCents.toString(),
          paidAt: e.paidAt,
          status: e.status,
          conferenceStatus: e.conferenceStatus,
          holderName: e.holderIsNineOrg ? 'Nine Shows' : (e.holderPerson?.name ?? 'Titular'),
          holderDivergent: e.holderDivergent,
          note: e.note,
          conferenceNote: e.conferenceNote,
        })),
    });
  }

  const needle = normalizeSearchText(filters.q);
  const filtered = rows.filter(r => {
    if (filters.status && r.status !== filters.status) return false;
    if (needle) {
      const hay = normalizeSearchText([r.title, r.artistName, r.debtorTeamName].filter(Boolean).join(' '));
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return {
    summary: {
      totalShows: rows.length,
      applicableShows: rows.filter(r => r.applicable).length,
      dueCents: totalDueCents.toString(),
      declaredCents: totalDeclaredCents.toString(),
      confirmedCents: totalConfirmedCents.toString(),
      pendingToConfirmCents: totalPendingCents.toString(),
    },
    canManageRule: session.identity.nineAdmin,
    items: filtered,
  };
}

// Demonstrativos fechados do próprio Artista (estritamente próprios; zero Pix de terceiros!)
export async function listArtistStatements(tx: Tx, session: Session) {
  if (!session.identity.active) throw missing();
  const personId = session.identity.personId;
  const artistMemberships = session.identity.memberships
    .filter(m => m.active && m.role === 'ARTIST')
    .flatMap(m => m.artists.map(a => a.artistId));

  const closures = await tx.showFinancialClosure.findMany({
    where: {
      artistDocumentId: { not: null },
      show: {
        deal: { team: participant },
        ...(session.identity.nineAdmin
          ? {}
          : {
              OR: [
                { artist: { personId } },
                { artistId: { in: artistMemberships.length ? artistMemberships : ['__none__'] } },
              ],
            }),
      },
    },
    include: {
      team: { select: { name: true } },
      show: {
        select: {
          id: true,
          title: true,
          commercialDate: true,
          artistId: true,
          artist: { select: { name: true, personId: true } },
        },
      },
      artistDocument: { select: { id: true, originalName: true, byteSize: true, sha256: true } },
    },
    orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
  });

  return closures
    .filter(c =>
      canDownloadArtistStatement(session.identity, session.teamId, {
        artistId: c.show.artistId,
        artistPersonId: c.show.artist.personId,
        closureTeamId: c.teamId,
        artistPayeePersonId: c.artistPayeePersonId,
      }),
    )
    .map(c => ({
      closureId: c.id,
      teamName: c.team.name,
      showId: c.showId,
      showTitle: c.show.title,
      artistName: c.show.artist.name,
      commercialDate: c.show.commercialDate,
      version: c.version,
      closedAt: c.closedAt.toISOString(),
      resultCents: c.resultCents.toString(),
      ownShareCents: c.artistShareCents.toString(),
      ownShareUnits: serializeBigInt(c.artistShareUnits),
      document: c.artistDocument
        ? {
            id: c.artistDocument.id,
            originalName: c.artistDocument.originalName,
            byteSize: c.artistDocument.byteSize,
            sha256: c.artistDocument.sha256,
          }
        : null,
    }));
}

// G08 · Histórico próprio de comissões do vendedor (mantido para conta ativa mesmo após revogação de equipe!)
export async function getOwnCommissionHistory(tx: Tx, session: Session) {
  if (!session.identity.active) throw missing();
  const personId = session.identity.personId;
  const today = todaySaoPaulo();

  const deals = await tx.deal.findMany({
    where: {
      team: participant,
      OR: [
        { ownerPersonId: personId },
        { shows: { some: { economicTerms: { some: { commissionPersonId: personId } } } } },
        { shows: { some: { obligationPayments: { some: { creditorPersonId: personId, obligationKind: 'COMMISSION' } } } } },
      ],
    },
    select: { shows: { select: { id: true, confirmedEvidenceId: true }, orderBy: { id: 'asc' } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

  const nineTeamId = await resolveNineTeamId(tx);
  const rows = [];
  const people = paymentPeopleByTeam();
  const ids = deals.flatMap(deal => deal.shows.filter(s => s.confirmedEvidenceId).map(s => s.id));
  for await (const full of financeShowsInOrder(tx, ids)) {
      const deal = full.deal;
      const s = full;
      const payments = full.obligationPayments.filter(p => p.obligationKind === 'COMMISSION' &&
        !p.voidedAt && (p.creditorPersonId === personId || p.recipientPersonId === personId));
      const owner = economicScope(full, resolveShowFinanceTeamId(full), null).economicTeamId;
      const candidateTeams = commissionBooks(full.economicTerms.filter(t => t.teamId === owner), payments, personId,
        deal.ownerPersonId, owner);

      for (const teamId of candidateTeams) {
        const st = await computeShowContextState(tx, full, teamId, nineTeamId, people(teamId));
        const commLine = st.position.lines.find(
          l => l.kind === 'COMMISSION' && l.creditorPersonId === personId,
        );
        const teamPayments = payments.filter(p => p.teamId === teamId);
        if (!commLine && teamPayments.length === 0) continue;
        rows.push({
          showId: s.id,
          teamId,
          dealId: deal.id,
          title: s.title,
          artistName: s.artist.name,
          commercialDate: s.commercialDate,
          phase: resolveEffectiveShowPhase(s, today),
          dueCents: (commLine?.dueCents ?? 0n).toString(),
          paidCents: (commLine?.paidCents ?? 0n).toString(),
          remainingCents: (commLine?.remainingCents ?? 0n).toString(),
          payments: teamPayments.map(p => ({
            id: p.id,
            amountCents: p.amountCents.toString(),
            paidAt: p.paidAt,
            recipientName: p.recipientName,
          })),
        });
      }
  }
  return rows;
}

export async function getArtistCareerRules(tx: Tx, session: Session, artistId: string) {
  if (!canManageArtistCareerRule(session.identity, session.teamId, artistId)) throw forbidden();
  const artist = await tx.artist.findFirst({
    where: { id: artistId, teams: { some: { team: participant } } },
    include: {
      careerRules: {
        orderBy: [{ version: 'desc' }],
        include: {
          artistPayeePerson: { select: { id: true, name: true } },
          createdByPerson: { select: { name: true } },
        },
      },
    },
  });
  if (!artist) return null;
  const sharePersonIds = [...new Set(artist.careerRules.flatMap(r => parseCareerSharesJson(r.shares).map(s => s.personId)))];
  const sharePeople = sharePersonIds.length
    ? await tx.person.findMany({
        where: {
          id: { in: sharePersonIds },
          inEnvironment: true,
          ...(session.teamId ? { OR: [{ ownerTeamId: null }, { ownerTeamId: session.teamId }] } : {}),
        },
        select: { id: true, name: true, reference: true, paymentDestination: true, paymentDestinationType: true },
      })
    : [];
  const sharePeopleMap = new Map(sharePeople.map(p => [p.id, p]));
  return {
    artistId: artist.id,
    artistName: artist.name,
    canManageExternalFeeDefault: session.identity.nineAdmin,
    rules: artist.careerRules.map(r => ({
      id: r.id,
      version: r.version,
      effectiveDate: r.effectiveDate,
      artistPayeePersonId: r.artistPayeePersonId,
      artistPayeeName: r.artistPayeePerson?.name ?? null,
      defaultFeeUnits: serializeBigInt(r.defaultFeeUnits),
      defaultFeePercent: formatRateUnits(r.defaultFeeUnits),
      defaultCommissionUnits: serializeBigInt(r.defaultCommissionUnits),
      defaultCommissionPercent: formatRateUnits(r.defaultCommissionUnits),
      defaultExternalFeeMode: r.defaultExternalFeeMode,
      defaultExternalFeeAmountCents: serializeBigInt(r.defaultExternalFeeAmountCents),
      defaultExternalFeePercentUnits: serializeBigInt(r.defaultExternalFeePercentUnits),
      shares: parseCareerSharesJson(r.shares).map(s => {
        const meta = sharePeopleMap.get(s.personId);
        return {
          personId: s.personId,
          name: meta?.name ?? s.name,
          reference: meta?.reference ?? null,
          paymentDestination: meta?.paymentDestination ?? null,
          paymentDestinationType: meta?.paymentDestinationType ?? null,
          units: s.units.toString(),
          percent: formatRateUnits(s.units),
        };
      }),
      reason: r.reason,
      createdByName: r.createdByPerson.name,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

// ============================================================================
// Mutações de Financeiro (todas executadas dentro de withAuthority)
// ============================================================================

export async function saveArtistCareerRule(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.careerRule.save' }>,
) {
  if (!canManageArtistCareerRule(session.identity, session.teamId, cmd.artistId)) throw forbidden();
  const artist = await tx.artist.findFirst({
    where: { id: cmd.artistId, teams: { some: { team: participant } } },
    include: { careerRules: { orderBy: [{ version: 'desc' }], take: 1 } },
  });
  if (!artist) throw missing();

  let effectiveDate: string | null = null;
  let defaultFeeUnits: bigint | null = null;
  let defaultCommissionUnits: bigint | null = null;
  let defaultExternalFeeAmountCents: bigint | null = null;
  let defaultExternalFeePercentUnits: bigint | null = null;
  const parsedShares: Array<{ personId: string; units: bigint }> = [];

  try {
    effectiveDate = parseCivilDate(cmd.effectiveDate, 'Vigência da regra de carreira');
    defaultFeeUnits = parseRateUnits(cmd.defaultFeePercent ?? null, 'Fee padrão');
    defaultCommissionUnits = parseRateUnits(cmd.defaultCommissionPercent ?? null, 'Comissão padrão');
    defaultExternalFeeAmountCents = parseCents(cmd.defaultExternalFeeAmount ?? null, 'Taxa externa fixa');
    defaultExternalFeePercentUnits = parseRateUnits(cmd.defaultExternalFeePercent ?? null, 'Taxa externa percentual');
    for (const s of cmd.shares) {
      const u = parseRateUnits(s.percent, 'Participação');
      if (u === null || u < 0n) throw new RangeError('Informe percentuais válidos para cada participante.');
      parsedShares.push({ personId: s.personId, units: u });
    }
  } catch (error) {
    domainError(error);
  }
  if (!effectiveDate) throw new Problem(422, 'Informe a data de vigência da regra.');

  const uniqueIds = new Set(parsedShares.map(s => s.personId));
  if (uniqueIds.size !== parsedShares.length) {
    throw new Problem(422, 'Não repita a mesma pessoa na regra de participação da carreira.');
  }
  const sumUnits = parsedShares.reduce((acc, s) => acc + s.units, 0n);
  if (sumUnits !== RATE_SCALE) {
    throw new Problem(422, 'As participações da carreira devem somar exatamente 100%.');
  }

  const externalMode: ExternalTeamFeeMode = cmd.defaultExternalFeeMode ?? 'EXEMPT';
  if (externalMode !== 'EXEMPT' && !session.identity.nineAdmin) {
    throw new Problem(403, 'Apenas ADMIN Nine pode configurar Taxa Nine Shows padrão para operações externas.');
  }
  if (externalMode === 'FIXED' && (!defaultExternalFeeAmountCents || defaultExternalFeeAmountCents <= 0n)) {
    throw new Problem(422, 'Informe o valor fixo da Taxa Nine Shows maior que zero.');
  }
  if (externalMode === 'PERCENT' && (!defaultExternalFeePercentUnits || defaultExternalFeePercentUnits <= 0n)) {
    throw new Problem(422, 'Informe o percentual da Taxa Nine Shows maior que zero.');
  }

  const peopleRows = await tx.person.findMany({
    where: { id: { in: [...uniqueIds] }, inEnvironment: true },
    select: { id: true, name: true },
  });
  if (peopleRows.length !== uniqueIds.size) {
    throw new Problem(404, 'Selecione apenas participantes válidos no ambiente.');
  }
  const nameMap = new Map(peopleRows.map(p => [p.id, p.name]));

  const artistPayeeId =
    cmd.artistPayeePersonId ??
    (artist.personId && uniqueIds.has(artist.personId) ? artist.personId : null);
  if (artistPayeeId && !uniqueIds.has(artistPayeeId)) {
    throw new Problem(422, 'A participação própria do artista deve constar na lista de beneficiários.');
  }

  const nextVersion = (artist.careerRules[0]?.version ?? 0) + 1;
  const created = await tx.artistCareerRule.create({
    data: {
      artistId: artist.id,
      version: nextVersion,
      effectiveDate,
      artistPayeePersonId: artistPayeeId,
      defaultFeeUnits,
      defaultFeePersonId: cmd.defaultFeePersonId ?? null,
      defaultCommissionUnits,
      defaultPayerPersonId: cmd.defaultPayerPersonId ?? null,
      defaultHolderPersonId: cmd.defaultHolderPersonId ?? null,
      defaultExternalFeeMode: externalMode,
      defaultExternalFeeAmountCents: externalMode === 'FIXED' ? defaultExternalFeeAmountCents : null,
      defaultExternalFeePercentUnits: externalMode === 'PERCENT' ? defaultExternalFeePercentUnits : null,
      shares: parsedShares.map(s => ({
        personId: s.personId,
        name: nameMap.get(s.personId) ?? 'Participante',
        units: s.units.toString(),
      })),
      reason: cmd.reason ?? null,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    action: 'finance.careerRule.save',
    entity: 'career-rule',
    entityId: created.id,
    label: `${artist.name} · v${created.version}`,
    after: { artistId: artist.id, version: created.version, effectiveDate, externalMode },
  });
  return created;
}

export async function saveDealShowPrices(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.prices.save' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow)) throw forbidden();
  if (full.deal.shows.length < 2) {
    throw new Problem(422, 'Atribuição econômica de preços individuais aplica-se a acordos com mais de um Show.');
  }

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  // CF01 + CF04: checar última versão vigente por (showId, teamId) sem filtrar reviewOpen=false antes!
  const latestClosures = await getLatestClosuresByKey(
    tx,
    full.deal.shows.map(s => s.id),
  );

  // D0: preservar entradas omitidas e origens da versão vigente (nunca apagar irmão omitido!)
  const latestAttr = full.deal.priceAttributions[0] ?? null;
  const priorAttrMap = parseMoneyMapJson(latestAttr?.values) ?? {};
  const priorSourcesRaw =
    latestAttr?.sources && typeof latestAttr.sources === 'object' && !Array.isArray(latestAttr.sources)
      ? (latestAttr.sources as Record<string, unknown>)
      : {};
  const nextValues: Record<string, bigint> = { ...priorAttrMap };
  const nextSources: Record<string, string> = {};
  for (const [k, v] of Object.entries(priorSourcesRaw)) {
    if (typeof v === 'string' && priorAttrMap[k] !== undefined) nextSources[k] = v;
  }
  const knownIds = new Set(full.deal.shows.map(s => s.id));
  const changedShowIds = new Set<string>();
  try {
    for (const [sid, raw] of Object.entries(cmd.values)) {
      if (!knownIds.has(sid)) throw new Problem(404, 'Apresentação informada não pertence a este acordo.');
      if (raw === undefined) continue;
      const c = parseCents(raw ?? null, 'Valor individual');
      if (c === null) {
        if (nextValues[sid] !== undefined) {
          changedShowIds.add(sid);
          delete nextValues[sid];
          delete nextSources[sid];
        }
        continue;
      }
      if (c < 0n) throw new RangeError('O valor individual não pode ser negativo.');
      const targetShow = full.deal.shows.find(s => s.id === sid)!;
      const priorEffective = priorAttrMap[sid] !== undefined ? priorAttrMap[sid] : resolveShowIndividualGross(full.deal, targetShow);
      if (priorAttrMap[sid] !== c) {
        if (priorEffective !== c) changedShowIds.add(sid);
        nextValues[sid] = c;
        nextSources[sid] = 'financial';
      }
    }
  } catch (error) {
    domainError(error);
  }

  if (Object.keys(nextValues).length === 0) {
    throw new Problem(422, 'Informe ao menos um valor individual para salvar a atribuição.');
  }

  // D0 + CF01: validar escopo e fechamento apenas nos Shows efetivamente alterados ou removidos!
  for (const sid of changedShowIds) {
    assertShowFinanceEditScope(session, full, sid, today);
    const closedForShow = latestClosures.find(c => c.showId === sid && !c.reviewOpen);
    if (closedForShow) {
      throw new Problem(
        409,
        'Uma apresentação deste pacote já está fechada. Abra a revisão desse Show antes de alterar seu valor individual.',
      );
    }
  }

  // D0: no-op exato não cria revisão histórica desnecessária
  const priorKeys = Object.keys(priorAttrMap).sort();
  const nextKeys = Object.keys(nextValues).sort();
  const isNoOp =
    latestAttr !== null &&
    priorKeys.length === nextKeys.length &&
    priorKeys.every((k, idx) => k === nextKeys[idx] && priorAttrMap[k] === nextValues[k]);
  if (isNoOp) {
    return { id: latestAttr.id, version: latestAttr.version };
  }

  // D0: validar soma sobre o MAPA EFETIVO COMPLETO (preservando irmãos omitidos!)
  const dealTotal = resolveDealTotal(full.deal).total;
  const activeShows = full.deal.shows.filter(s => resolveEffectiveShowPhase(s, today) !== 'CANCELED');
  const sumEffective = Object.values(nextValues).reduce((a, b) => a + b, 0n);
  if (dealTotal !== null) {
    if (sumEffective > dealTotal) {
      throw new Problem(
        422,
        `A soma dos valores individuais vigentes (${formatCents(sumEffective)}) excede o total do pacote (${formatCents(dealTotal)}). Ajuste os valores de forma autorizada sem remover apresentações já atribuídas.`,
      );
    }
    const allActiveCovered = activeShows.every(s => nextValues[s.id] !== undefined);
    if (allActiveCovered && sumEffective !== dealTotal) {
      throw new Problem(
        422,
        `Quando todos os Shows ativos do pacote possuem atribuição, a soma (${formatCents(sumEffective)}) deve coincidir exatamente com o total negociado (${formatCents(dealTotal)}). Ajuste os valores de forma autorizada.`,
      );
    }
  }

  const nextVersion = (latestAttr?.version ?? 0) + 1;
  const created = await tx.dealShowPriceAttribution.create({
    data: {
      dealId: full.dealId,
      version: nextVersion,
      values: Object.fromEntries(Object.entries(nextValues).map(([k, v]) => [k, v.toString()])),
      sources: nextSources,
      reason: cmd.reason ?? null,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.prices.save',
    entity: 'deal-prices',
    entityId: created.id,
    label: full.deal.client.name,
    after: { dealId: full.dealId, version: created.version, count: Object.keys(nextValues).length },
  });
  return created;
}

export async function saveShowEconomicTerms(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.terms.save' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, obligationBooks(full))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  if (!resolveShowFinanceTeamId(full) && !st.latestTerms) throw forbidden();
  let soldDate = st.soldDate;
  let feeUnits = st.position.feeUnits;
  let commissionUnits = st.position.commissionUnits;
  let baseFeeCents = st.latestTerms?.baseFeeCents ?? null;
  let logisticsBudgetCents = st.latestTerms?.logisticsBudgetCents ?? null;
  let canceledFeeCents = st.latestTerms?.canceledFeeCents ?? null;
  let canceledCommissionCents = st.latestTerms?.canceledCommissionCents ?? null;
  let canceledTermsConfirmed = st.latestTerms?.canceledTermsConfirmed ?? false;

  try {
    if (cmd.soldDate !== undefined) soldDate = parseCivilDate(cmd.soldDate, 'Data da venda') ?? soldDate;
    if (cmd.feePercent !== undefined) feeUnits = parseRateUnits(cmd.feePercent, 'Fee Nine') ?? 0n;
    if (cmd.commissionPercent !== undefined) commissionUnits = parseRateUnits(cmd.commissionPercent, 'Comissão') ?? 0n;
    if (cmd.baseFee !== undefined) baseFeeCents = parseCents(cmd.baseFee, 'Cachê original');
    if (cmd.logisticsBudget !== undefined) logisticsBudgetCents = parseCents(cmd.logisticsBudget, 'Verba logística');
    if (cmd.canceledFee !== undefined) canceledFeeCents = parseCents(cmd.canceledFee, 'Fee no cancelamento');
    if (cmd.canceledCommission !== undefined) canceledCommissionCents = parseCents(cmd.canceledCommission, 'Comissão no cancelamento');
  } catch (error) {
    domainError(error);
  }
  if (cmd.canceledTermsConfirmed !== undefined) {
    canceledTermsConfirmed = cmd.canceledTermsConfirmed;
    if (canceledTermsConfirmed) {
      if (st.effectivePhase !== 'CANCELED') {
        throw new Problem(422, 'A resolução de cancelamento aplica-se apenas a apresentações canceladas.');
      }
      if (st.position.isCanceledFullyRefunded && (canceledCommissionCents ?? 0n) > 0n) {
        throw new Problem(
          422,
          'Em cancelamento com devolução integral e sem retenção/multa, não há comissão pela venda cancelada (ADV17).',
        );
      }
      if (canceledFeeCents === null || canceledCommissionCents === null) {
        throw new Problem(
          422,
          'Informe explicitamente o Fee e a comissão definidos para o cancelamento (use 0,00 quando não aplicável).',
        );
      }
    }
  }

  const compositionMode: PricingComposition | null =
    cmd.compositionMode !== undefined ? cmd.compositionMode : (st.latestTerms?.compositionMode ?? null);

  if (compositionMode === 'BREAKDOWN') {
    if (baseFeeCents === null || baseFeeCents < 0n) {
      throw new Problem(422, 'Informe o cachê original para a composição detalhada.');
    }
    const logi = logisticsBudgetCents ?? 0n;
    if (logi < 0n) throw new Problem(422, 'A verba logística não pode ser negativa.');
    if (st.position.grossCents !== null && baseFeeCents + logi !== st.position.grossCents) {
      throw new Problem(
        422,
        `Cachê (${formatCents(baseFeeCents)}) + logística (${formatCents(logi)}) deve igualar o valor do Show (${formatCents(st.position.grossCents)}).`,
      );
    }
    logisticsBudgetCents = logi;
  } else if (compositionMode === 'FEE' || compositionMode === 'CLIENT_LOGISTICS') {
    baseFeeCents = st.position.grossCents;
    logisticsBudgetCents = 0n;
  }

  let explicitRule = st.latestTerms?.explicitRule ?? false;
  let careerRuleId = st.latestTerms?.careerRuleId ?? st.careerRule?.id ?? null;
  if (cmd.careerRuleId !== undefined) {
    if (cmd.careerRuleId) {
      const ruleExists = full.artist.careerRules.some(r => r.id === cmd.careerRuleId);
      if (!ruleExists) throw new Problem(404, 'Regra de carreira selecionada não pertence a este artista.');
      careerRuleId = cmd.careerRuleId;
      explicitRule = true;
    } else {
      careerRuleId = null;
      explicitRule = false;
    }
  }

  const nextVersion = (st.latestTerms?.version ?? 0) + 1;
  if (!st.scope.ownsEconomics && (feeUnits || commissionUnits || canceledCommissionCents || canceledFeeCents)) {
    throw new Problem(409, 'A remuneração desta venda pertence à equipe de origem. Confira as condições naquele ambiente.');
  }
  const created = await tx.showEconomicTerms.create({
    data: {
      showId: full.id,
      teamId: operatingTeamId,
      version: nextVersion,
      scope: cmd.scope ?? st.effectiveScope,
      soldDate,
      careerRuleId,
      explicitRule,
      payerIsNineOrg: cmd.payerIsNineOrg ?? st.payerIsNineOrg,
      payerPersonId:
        cmd.payerIsNineOrg === true
          ? null
          : cmd.payerPersonId !== undefined
            ? cmd.payerPersonId
            : st.payerPersonId,
      holderIsNineOrg: cmd.holderIsNineOrg ?? st.holderIsNineOrg,
      holderPersonId:
        cmd.holderIsNineOrg === true
          ? null
          : cmd.holderPersonId !== undefined
            ? cmd.holderPersonId
            : st.holderPersonId,
      feeUnits,
      feeIsNineOrg: cmd.feeIsNineOrg ?? st.feeIsNineOrg,
      feePersonId:
        cmd.feeIsNineOrg === true
          ? null
          : cmd.feePersonId !== undefined
            ? cmd.feePersonId
            : st.feePersonId,
      feeSpecific: cmd.feeSpecific ?? st.latestTerms?.feeSpecific ?? false,
      commissionUnits,
      commissionPersonId:
        cmd.commissionPersonId !== undefined ? cmd.commissionPersonId : st.commissionPersonId,
      commissionSpecific: cmd.commissionSpecific ?? st.latestTerms?.commissionSpecific ?? false,
      compositionMode,
      baseFeeCents,
      logisticsBudgetCents,
      canceledTermsConfirmed,
      canceledFeeCents,
      canceledCommissionCents,
      reason: cmd.reason ?? null,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.terms.save',
    entity: 'economic-terms',
    entityId: created.id,
    label: full.title,
    after: { showId: full.id, version: created.version, compositionMode, feeUnits: feeUnits?.toString() ?? null },
  });
  return created;
}

export async function saveDealReceipt(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.receipt.save' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, cmd.receiptId ? historicalBooks(full, full.deal) : undefined)) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  if (!cmd.receiptId && cmd.requestId) {
    const dup = await tx.dealReceipt.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, dealId: true, revision: true },
    });
    if (dup) {
      if (dup.dealId !== full.dealId) throw forbidden();
      return { id: dup.id, revision: dup.revision };
    }
  }

  let amountCents: bigint | null = null;
  let receivedAt: string | null = null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor');
    receivedAt = parseCivilDate(cmd.date, 'Data efetiva');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n) throw new Problem(422, 'Informe um valor maior que zero.');
  if (!receivedAt) throw new Problem(422, 'Informe a data efetiva do movimento.');

  if (cmd.installmentId && !canEditAllDealShowsFinance(session, full, today)) throw forbidden();
  if (cmd.installmentId && !full.deal.installments.some(i => i.id === cmd.installmentId)) {
    throw new Problem(404, 'Parcela selecionada indisponível neste acordo.');
  }
  if (cmd.originShowId && !(cmd.receiptId && cmd.originShowId === full.id)) {
    assertShowFinanceEditScope(session, full, cmd.originShowId, today);
  }

  const book = cmd.book;
  let holderIsNineOrg = book === 'INTERNAL' ? (cmd.holderIsNineOrg ?? !cmd.holderPersonId) : false;
  const holderPersonId = book === 'INTERNAL' && !holderIsNineOrg ? (cmd.holderPersonId ?? null) : null;
  const holderTeamId =
    book === 'INTERNAL'
      ? nineTeamId
      : book === 'EXTERNAL'
        ? (cmd.holderTeamId ?? (!st.isNineContext ? operatingTeamId : null))
        : null;

  if (book === 'INTERNAL' && !holderIsNineOrg && !holderPersonId) {
    holderIsNineOrg = true;
  }
  if (holderTeamId) {
    const tExists = await tx.team.findFirst({ where: { id: holderTeamId, ...participant }, select: { id: true } });
    if (!tExists) throw new Problem(404, 'Equipe recebedora indisponível.');
  }
  // CF01: impedir que equipe externa grave movimento no livro interno da Nine ou no caixa de outra equipe externa
  if (!session.identity.nineAdmin || session.teamId !== null) {
    if (book === 'INTERNAL' && !st.isNineContext) {
      throw new Problem(403, 'Apenas o Financeiro Nine ou ADMIN Nine pode lançar movimentos no caixa interno da Nine.');
    }
    if (book === 'EXTERNAL' && holderTeamId && holderTeamId !== operatingTeamId) {
      throw new Problem(403, 'Apenas a própria equipe recebedora ou ADMIN Nine pode lançar movimentos em seu caixa.');
    }
  }

  if (cmd.receiptId) {
    const prior = full.deal.receipts.find(r => r.id === cmd.receiptId && r.voidedAt === null);
    if (!prior) throw new Problem(404, 'Recebimento indisponível para correção.');
    assertReceiptAuthority(session, full, prior, operatingTeamId, nineTeamId, today);
    if (cmd.receiptRevision !== undefined && cmd.receiptRevision !== null && prior.revision !== cmd.receiptRevision) {
      throw changed();
    }
    const nextOriginShowId = cmd.originShowId !== undefined ? cmd.originShowId : prior.originShowId;
    const affectedShowIds = new Set<string>([full.id]);
    if (prior.originShowId) affectedShowIds.add(prior.originShowId);
    if (nextOriginShowId) affectedShowIds.add(nextOriginShowId);
    const priorAttr = parseMoneyMapJson(prior.attributions[0]?.values);
    if (priorAttr) {
      for (const [sid, amt] of Object.entries(priorAttr)) if (amt > 0n) affectedShowIds.add(sid);
    }
    await assertNoAffectedClosedShows(
      tx,
      [...affectedShowIds],
      undefined,
      'Este movimento afeta uma apresentação já fechada. Abra a revisão contextual antes de corrigi-lo.',
    );

    // CF02: validar limite líquido de devolução TAMBÉM na correção (desconsiderando o efeito do próprio registro anterior)!
    const priorNetContribution =
      prior.kind === 'RECEIPT' ? prior.amountCents : prior.kind === 'REFUND' ? -prior.amountCents : 0n;
    const nextNetContribution =
      cmd.kind === 'RECEIPT' ? amountCents : cmd.kind === 'REFUND' ? -amountCents : 0n;
    const projectedNetReceived = st.receiptAccount.netReceivedCents - priorNetContribution + nextNetContribution;
    if ((cmd.kind === 'REFUND' || prior.kind === 'RECEIPT') && projectedNetReceived < 0n) {
      throw new Problem(
        422,
        `A correção deixaria o saldo líquido recebido negativo (${formatCents(projectedNetReceived)}). Ajuste primeiro as devoluções vinculadas.`,
      );
    }

    // PF-C04a: complementar origem ausente (UNKNOWN -> INTERNAL/EXTERNAL) sem alterar valor/data não exige motivo;
    // qualquer alteração de valor, data ou origem já conhecida exige justificativa auditada!
    const onlyFillingMissingOrigin =
      prior.book === 'UNKNOWN' &&
      book !== 'UNKNOWN' &&
      prior.amountCents === amountCents &&
      prior.receivedAt === receivedAt &&
      prior.kind === cmd.kind;
    if (!onlyFillingMissingOrigin && !(cmd.reason && cmd.reason.trim())) {
      throw new Problem(422, 'Informe o motivo da correção do lançamento financeiro.');
    }

    const updated = await tx.dealReceipt.update({
      where: { id: prior.id },
      data: {
        kind: cmd.kind,
        amountCents,
        receivedAt,
        book,
        holderIsNineOrg,
        holderPersonId,
        holderTeamId,
        installmentId: cmd.installmentId !== undefined ? cmd.installmentId : prior.installmentId,
        originShowId: nextOriginShowId,
        note: cmd.note !== undefined ? cmd.note : prior.note,
        previousSnapshot: {
          kind: prior.kind,
          amountCents: prior.amountCents.toString(),
          receivedAt: prior.receivedAt,
          book: prior.book,
          holderIsNineOrg: prior.holderIsNineOrg,
          holderPersonId: prior.holderPersonId,
          holderTeamId: prior.holderTeamId,
          originShowId: prior.originShowId,
          note: prior.note,
        },
        revision: { increment: 1 },
      },
      select: { id: true, revision: true },
    });

    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'finance.receipt.save',
      entity: 'deal-receipt',
      entityId: updated.id,
      label: `${cmd.kind} · ${formatCents(amountCents)}`,
      reason: cmd.reason ?? 'Origem completada',
      after: { amountCents: amountCents.toString(), book, receivedAt },
    });
    return updated;
  }

  // CF01: criação com originShowId explícito protege irmão fechado afetado
  const targetOriginShowId =
    cmd.originShowId !== undefined ? cmd.originShowId : full.deal.shows.length === 1 ? full.id : null;
  if (targetOriginShowId) {
    await assertNoAffectedClosedShows(
      tx,
      [targetOriginShowId],
      undefined,
      'Esta apresentação já está fechada. Abra a revisão contextual antes de lançar um movimento vinculado a ela.',
    );
  }

  // ADV17: devolução não pode exceder recebimentos líquidos disponíveis no acordo
  if (cmd.kind === 'REFUND' && amountCents > st.receiptAccount.netReceivedCents) {
    throw new Problem(
      422,
      `A devolução (${formatCents(amountCents)}) excede o total líquido recebido (${formatCents(st.receiptAccount.netReceivedCents)}).`,
    );
  }

  const created = await tx.dealReceipt.create({
    data: {
      dealId: full.dealId,
      requestId: cmd.requestId ?? null,
      kind: cmd.kind,
      amountCents,
      receivedAt,
      book,
      holderIsNineOrg,
      holderPersonId,
      holderTeamId,
      installmentId: cmd.installmentId ?? null,
      originShowId: targetOriginShowId,
      note: cmd.note ?? null,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.receipt.save',
    entity: 'deal-receipt',
    entityId: created.id,
    label: `${cmd.kind} · ${formatCents(amountCents)}`,
    after: { dealId: full.dealId, kind: cmd.kind, amountCents: amountCents.toString(), book, receivedAt },
  });
  return created;
}

export async function markInstallmentReceived(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.receipt.markReceived' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow)) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  if (cmd.requestId) {
    const dup = await tx.dealReceipt.findUnique({ where: { requestId: cmd.requestId }, select: { id: true, dealId: true, revision: true } });
    if (dup) {
      if (dup.dealId !== full.dealId) throw forbidden();
      return { id: dup.id, revision: dup.revision };
    }
  }

  const inst = st.receiptAccount.installments.find(i => i.id === cmd.installmentId);
  if (!inst || !inst.directQuote || inst.directQuote !== cmd.quote || !inst.payableCents || inst.payableCents <= 0n) {
    throw new Problem(409, 'O saldo desta parcela mudou ou há sinal pendente. Atualize a tela antes de marcar como recebida.');
  }

  const amountStr = formatCentsInput(inst.payableCents);
  return saveDealReceipt(tx, session, {
    action: 'finance.receipt.save',
    context: cmd.context,
    showId: cmd.showId,
    requestId: cmd.requestId,
    kind: 'RECEIPT',
    amount: amountStr,
    date: cmd.date,
    book: cmd.book,
    holderIsNineOrg: cmd.holderIsNineOrg,
    holderPersonId: cmd.holderPersonId,
    holderTeamId: cmd.holderTeamId,
    installmentId: cmd.installmentId,
    note: cmd.note ?? `Parcela ${inst.position} recebida`,
  });
}

export async function voidDealReceipt(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.receipt.void' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, historicalBooks(full, full.deal))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  const receipt = full.deal.receipts.find(r => r.id === cmd.receiptId && r.voidedAt === null);
  if (!receipt) throw new Problem(404, 'Recebimento indisponível.');
  assertReceiptAuthority(session, full, receipt, operatingTeamId, nineTeamId, today);

  // CF01 + CF02: proteger irmãos fechados afetados e impedir deixar saldo líquido negativo ao desfazer RECEIPT!
  const affectedShowIds = new Set<string>([full.id]);
  if (receipt.originShowId) affectedShowIds.add(receipt.originShowId);
  const attr = parseMoneyMapJson(receipt.attributions[0]?.values);
  if (attr) {
    for (const [sid, amt] of Object.entries(attr)) if (amt > 0n) affectedShowIds.add(sid);
  }
  if (receipt.signalEvidenceId) {
    const sig = st.receiptAccount.signals.find(s => s.evidenceId === receipt.signalEvidenceId);
    if (sig) for (const sid of sig.scopeShowIds) affectedShowIds.add(sid);
  }
  await assertNoAffectedClosedShows(
    tx,
    [...affectedShowIds],
    undefined,
    'Este recebimento afeta uma apresentação já fechada. Abra a revisão contextual antes de desfazê-lo.',
  );
  if (receipt.kind === 'RECEIPT' && st.receiptAccount.netReceivedCents - receipt.amountCents < 0n) {
    throw new Problem(
      422,
      'Não é possível desfazer este recebimento enquanto houver devoluções que dependem dele.',
    );
  }

  await tx.dealReceipt.update({
    where: { id: receipt.id },
    data: {
      voidedAt: new Date(),
      voidedByAccountId: session.accountId,
      voidedReason: cmd.reason.slice(0, 240),
      revision: { increment: 1 },
    },
  });

  // Se o recebimento desfeito estava vinculado a um sinal, devolve o sinal para conferência PENDING!
  if (receipt.signalEvidenceId) {
    await tx.signalConferenceEvent.create({
      data: {
        evidenceId: receipt.signalEvidenceId,
        status: 'PENDING',
        receiptId: receipt.id,
        note: `Recebimento desfeito: ${cmd.reason}`.slice(0, 300),
        actorAccountId: session.accountId,
        actorPersonId: session.identity.personId,
      },
    });
    await tx.commercialEvidence.update({
      where: { id: receipt.signalEvidenceId },
      data: { checkStatus: 'PENDING' },
    });
  }

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.receipt.void',
    entity: 'deal-receipt',
    entityId: receipt.id,
    reason: cmd.reason,
  });
  return { id: receipt.id };
}

export async function attributeDealReceipt(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.receipt.attribute' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow)) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  // CF02: permitir atribuir RECEIPT, REFUND, FINE_RECEIVED e FINE_PAID em pacotes (nunca ratear por hipótese!)
  const receipt = full.deal.receipts.find(r => r.id === cmd.receiptId && r.voidedAt === null);
  if (!receipt) throw new Problem(404, 'Movimento indisponível para atribuição.');
  assertReceiptAuthority(session, full, receipt, operatingTeamId, nineTeamId, today);

  const linkedSignal = receipt.signalEvidenceId
    ? st.receiptAccount.signals.find(s => s.evidenceId === receipt.signalEvidenceId) ?? null
    : null;
  const dealShowIds = new Set(full.deal.shows.map(s => s.id));
  const allowedShowIds = new Set(linkedSignal ? linkedSignal.scopeShowIds : full.deal.shows.map(s => s.id));

  // D0: calcular atribuição efetiva ANTERIOR (incluindo origem/sinal implícito!) e preservar entradas omitidas
  const priorEffective = resolveEffectiveReceiptAttribution(
    full.deal,
    receipt,
    linkedSignal ? linkedSignal.scopeShowIds : [],
  );
  const nextValues: Record<string, bigint> = { ...priorEffective };
  try {
    for (const [sid, raw] of Object.entries(cmd.values)) {
      if (!dealShowIds.has(sid)) {
        throw new Problem(404, 'Apresentação informada não pertence a este acordo.');
      }
      if (raw === undefined) continue;
      const amt = parseCents(raw ?? null, 'Valor atribuído');
      if (amt === null || amt === 0n) {
        delete nextValues[sid];
        continue;
      }
      if (amt < 0n) throw new RangeError('O valor atribuído não pode ser negativo.');
      if (!allowedShowIds.has(sid)) {
        throw new Problem(422, 'Atribuição fora do escopo confirmado deste movimento/sinal.');
      }
      nextValues[sid] = amt;
    }
  } catch (error) {
    domainError(error);
  }

  const totalAttr = Object.values(nextValues).reduce((a, b) => a + b, 0n);
  if (totalAttr > receipt.amountCents) {
    throw new Problem(
      422,
      `A soma atribuída (${formatCents(totalAttr)}) excede o valor do movimento (${formatCents(receipt.amountCents)}). Se quiser redistribuir, ajuste explicitamente as apresentações já atribuídas.`,
    );
  }

  // D0 + CF01 + CF04: comparar posição efetivamente atribuída (anterior implícita/explícita -> nova)!
  const changedShowIds = full.deal.shows
    .map(s => s.id)
    .filter(sid => (priorEffective[sid] ?? 0n) !== (nextValues[sid] ?? 0n));
  for (const sid of changedShowIds) {
    assertShowFinanceEditScope(session, full, sid, today);
  }
  await assertNoAffectedClosedShows(
    tx,
    changedShowIds,
    undefined,
    'Uma apresentação afetada por esta atribuição já está fechada. Abra a revisão contextual antes de alterá-la.',
  );

  // No-op quando já existe versão explícita idêntica (permite gravar v1 explícita pela primeira vez)
  if (receipt.attributions.length > 0 && changedShowIds.length === 0) {
    return { id: receipt.attributions[0].id, version: receipt.attributions[0].version };
  }

  const nextVersion = (receipt.attributions[0]?.version ?? 0) + 1;
  const created = await tx.dealReceiptAttribution.create({
    data: {
      receiptId: receipt.id,
      version: nextVersion,
      values: Object.fromEntries(Object.entries(nextValues).map(([k, v]) => [k, v.toString()])),
      auto: false,
      reason: cmd.reason ?? null,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.receipt.attribute',
    entity: 'receipt-attribution',
    entityId: created.id,
    after: { receiptId: receipt.id, version: created.version, totalAttributedCents: totalAttr.toString() },
  });
  return created;
}

export async function reviewSignalConference(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.signal.review' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow)) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  const evidence = full.deal.evidences.find(ev => ev.id === cmd.evidenceId && ev.type === 'SIGNAL');
  if (!evidence || evidence.amountCents === null || !evidence.paidAt) {
    throw new Problem(404, 'Sinal comercial indisponível neste acordo.');
  }
  const computedSig = st.receiptAccount.signals.find(s => s.evidenceId === evidence.id);
  if (!computedSig || !computedSig.scopeShowIds.includes(full.id)) throw missing();
  if (computedSig.incoherent) {
    throw new Problem(409, computedSig.incoherentReason ?? 'Confira o vínculo incoerente antes de conferir.');
  }

  // Idempotência: se já confirmado e pedem CONFIRMED de novo, retorna sem duplicar caixa!
  if (cmd.status === 'CONFIRMED' && computedSig.status === 'CONFIRMED') {
    return { evidenceId: evidence.id, status: 'CONFIRMED', receiptId: canEditAllDealShowsFinance(session, full, today) ? computedSig.linkedReceiptIds[0] ?? null : null };
  }

  if (cmd.status === 'CONFIRMED') {
    // D0: validar pertencimento de parcela ao acordo ANTES de qualquer escrita (inclusive ADMIN!)
    if (cmd.installmentId && !canEditAllDealShowsFinance(session, full, today)) throw forbidden();
    if (cmd.installmentId && !full.deal.installments.some(i => i.id === cmd.installmentId)) {
      throw new Problem(404, 'Parcela selecionada indisponível neste acordo.');
    }
    // CF01: verificar escopo de livro/equipe e impacto em irmãos fechados abrangidos pelo sinal
    const affectedForSignal = new Set<string>(computedSig.scopeShowIds);
    let linkedReceiptId: string;
    if (cmd.existingReceiptId) {
      const existingRec = full.deal.receipts.find(
        r => r.id === cmd.existingReceiptId && r.voidedAt === null && r.kind === 'RECEIPT' && !r.signalEvidenceId,
      );
      if (!existingRec) throw new Problem(404, 'Recebimento selecionado indisponível para vínculo ao sinal.');
      assertReceiptAuthority(session, full, existingRec, operatingTeamId, nineTeamId, today);
      if (existingRec.originShowId) affectedForSignal.add(existingRec.originShowId);
      const attr = parseMoneyMapJson(existingRec.attributions[0]?.values);
      if (attr) {
        for (const [sid, amt] of Object.entries(attr)) {
          if (amt > 0n) {
            affectedForSignal.add(sid);
            if (!computedSig.scopeShowIds.includes(sid)) {
              throw new Problem(422, 'O recebimento selecionado possui atribuição fora do escopo deste sinal.');
            }
          }
        }
      }
      await assertNoAffectedClosedShows(
        tx,
        [...affectedForSignal],
        undefined,
        'Uma apresentação abrangida por este sinal já está fechada. Abra a revisão contextual antes de conferi-lo.',
      );
      await tx.dealReceipt.update({
        where: { id: existingRec.id },
        data: {
          signalEvidenceId: evidence.id,
          installmentId: cmd.installmentId ?? existingRec.installmentId,
          revision: { increment: 1 },
        },
      });
      linkedReceiptId = existingRec.id;
    } else {
      await assertNoAffectedClosedShows(
        tx,
        [...affectedForSignal],
        undefined,
        'Uma apresentação abrangida por este sinal já está fechada. Abra a revisão contextual antes de conferi-lo.',
      );
      const book = cmd.book ?? (st.isNineContext ? 'INTERNAL' : 'EXTERNAL');
      const holderIsNineOrg = book === 'INTERNAL' ? (cmd.holderIsNineOrg ?? !cmd.holderPersonId) : false;
      const holderPersonId = book === 'INTERNAL' && !holderIsNineOrg ? (cmd.holderPersonId ?? null) : null;
      const holderTeamId =
        book === 'INTERNAL'
          ? nineTeamId
          : book === 'EXTERNAL'
            ? (cmd.holderTeamId ?? (!st.isNineContext ? operatingTeamId : null))
            : null;
      if (holderTeamId) {
        const tExists = await tx.team.findFirst({ where: { id: holderTeamId, ...participant }, select: { id: true } });
        if (!tExists) throw new Problem(404, 'Equipe recebedora indisponível.');
      }
      if (!session.identity.nineAdmin || session.teamId !== null) {
        if (book === 'INTERNAL' && !st.isNineContext) {
          throw new Problem(403, 'Apenas o Financeiro Nine ou ADMIN Nine pode confirmar sinal no caixa interno da Nine.');
        }
        if (book === 'EXTERNAL' && holderTeamId && holderTeamId !== operatingTeamId) {
          throw new Problem(403, 'Apenas a própria equipe recebedora ou ADMIN Nine pode confirmar sinal em seu caixa.');
        }
      }
      let dateStr = evidence.paidAt;
      if (cmd.date) {
        try {
          dateStr = parseCivilDate(cmd.date, 'Data do depósito') ?? evidence.paidAt;
        } catch (error) {
          domainError(error);
        }
      }
      // CF02: chave idempotente estável por tentativa (permite reconfirmar sinal após soft-void preservando trilha!)
      const priorLinkedCount = full.deal.receipts.filter(r => r.signalEvidenceId === evidence.id).length;
      const attemptRequestId = cmd.requestId ?? `signal-conf-${evidence.id}-v${priorLinkedCount + 1}`;
      const dupByReq = await tx.dealReceipt.findUnique({
        where: { requestId: attemptRequestId },
        select: { id: true, dealId: true, voidedAt: true },
      });
      if (dupByReq && dupByReq.voidedAt === null) {
        if (dupByReq.dealId !== full.dealId) throw forbidden();
        return { evidenceId: evidence.id, status: 'CONFIRMED', receiptId: dupByReq.id };
      }
      const createdRec = await tx.dealReceipt.create({
        data: {
          dealId: full.dealId,
          requestId: attemptRequestId,
          kind: 'RECEIPT',
          signalEvidenceId: evidence.id,
          installmentId: cmd.installmentId ?? null,
          amountCents: evidence.amountCents,
          receivedAt: dateStr,
          book,
          holderIsNineOrg,
          holderPersonId,
          holderTeamId,
          originShowId: computedSig.scopeShowIds.length === 1 ? computedSig.scopeShowIds[0] : null,
          note: cmd.note ?? 'Sinal conferido no Financeiro',
          recordedByAccountId: session.accountId,
          recordedByPersonId: session.identity.personId,
        },
        select: { id: true },
      });
      linkedReceiptId = createdRec.id;
    }

    await tx.commercialEvidence.update({
      where: { id: evidence.id },
      data: { checkStatus: 'CONFIRMED' },
    });
    await tx.signalConferenceEvent.create({
      data: {
        evidenceId: evidence.id,
        status: 'CONFIRMED',
        receiptId: linkedReceiptId,
        note: cmd.note ?? 'Sinal confirmado',
        actorAccountId: session.accountId,
        actorPersonId: session.identity.personId,
      },
    });
    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'finance.signal.review',
      entity: 'commercial-evidence',
      entityId: evidence.id,
      after: { status: 'CONFIRMED', receiptId: linkedReceiptId },
    });
    return { evidenceId: evidence.id, status: 'CONFIRMED', receiptId: linkedReceiptId };
  }

  // MISSING ou PENDING (não desconfirma comercialmente o Show — D01/D05.2!)
  if (computedSig.status === 'CONFIRMED') {
    throw new Problem(409, 'Desfaça o recebimento vinculado antes de retornar o sinal para conferência.');
  }
  await tx.commercialEvidence.update({
    where: { id: evidence.id },
    data: { checkStatus: cmd.status },
  });
  await tx.signalConferenceEvent.create({
    data: {
      evidenceId: evidence.id,
      status: cmd.status,
      note: cmd.note ?? (cmd.status === 'MISSING' ? 'Sinal não localizado no extrato' : 'Retornado para conferência'),
      actorAccountId: session.accountId,
      actorPersonId: session.identity.personId,
    },
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.signal.review',
    entity: 'commercial-evidence',
    entityId: evidence.id,
    after: { status: cmd.status, note: cmd.note ?? null },
  });
  return { evidenceId: evidence.id, status: cmd.status, receiptId: null };
}

export async function saveDealTeamTransfer(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.transfer.save' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow)) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  if (cmd.fromTeamId === cmd.toTeamId) {
    throw new Problem(422, 'Origem e destino do repasse devem ser equipes distintas.');
  }
  if (!(session.identity.nineAdmin && session.teamId === null) && operatingTeamId !== cmd.fromTeamId && operatingTeamId !== cmd.toTeamId) {
    throw new Problem(403, 'Esta equipe não participa deste repasse.');
  }
  // CF01: validar equipes participantes do acordo e pertencimento de targetShowId ao Deal!
  const allowedDealTeams = new Set(dealTeamIdsOf(full));
  if (!allowedDealTeams.has(cmd.fromTeamId) || !allowedDealTeams.has(cmd.toTeamId)) {
    throw new Problem(422, 'Origem e destino do repasse devem ser equipes participantes deste acordo.');
  }
  const targetShowId = cmd.targetShowId ?? full.id;
  if (!full.deal.shows.some(s => s.id === targetShowId)) {
    throw new Problem(404, 'Apresentação de destino do repasse não pertence a este acordo.');
  }
  assertShowFinanceEditScope(session, full, targetShowId, today);
  await assertNoAffectedClosedShows(
    tx,
    [targetShowId],
    [cmd.fromTeamId, cmd.toTeamId],
    'Esta transferência afeta uma apresentação já fechada. Abra a revisão contextual antes de alterá-la.',
  );

  if (!cmd.transferId && cmd.requestId) {
    const dup = await tx.dealTeamTransfer.findUnique({ where: { requestId: cmd.requestId }, select: { id: true, dealId: true } });
    if (dup) {
      if (dup.dealId !== full.dealId) throw forbidden();
      return { id: dup.id };
    }
  }

  let amountCents: bigint | null = null;
  let transferredAt: string | null = null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor do repasse');
    transferredAt = parseCivilDate(cmd.date, 'Data do repasse');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n) throw new Problem(422, 'Informe um valor de repasse maior que zero.');
  if (!transferredAt) throw new Problem(422, 'Informe a data real do repasse.');

  const holderIsNineOrg = cmd.toTeamId === nineTeamId ? (cmd.holderIsNineOrg ?? !cmd.holderPersonId) : false;
  const holderPersonId = !holderIsNineOrg ? (cmd.holderPersonId ?? null) : null;
  let holderDivergent = false;
  if (cmd.toTeamId === nineTeamId) {
    const matchesExpected = st.payerIsNineOrg ? holderIsNineOrg : (holderPersonId === st.payerPersonId);
    if (!matchesExpected) {
      if (!cmd.allowDivergentHolder) {
        throw new Problem(422, 'Titular do repasse difere do pagador do Show. Confirme explicitamente se houve titular divergente.');
      }
      holderDivergent = true;
    }
  }

  if (cmd.transferId) {
    const prior = full.deal.teamTransfers.find(t => t.id === cmd.transferId && t.voidedAt === null);
    if (!prior) throw new Problem(404, 'Repasse indisponível para correção.');
    if (!(session.identity.nineAdmin && session.teamId === null) && operatingTeamId !== prior.fromTeamId && operatingTeamId !== prior.toTeamId) {
      throw new Problem(403, 'Esta equipe não participa deste repasse.');
    }
    if (prior.showId && prior.showId !== full.id) assertShowFinanceEditScope(session, full, prior.showId, today);
    if (cmd.transferRevision !== undefined && cmd.transferRevision !== null && prior.revision !== cmd.transferRevision) {
      throw changed();
    }
    if (!(cmd.reason && cmd.reason.trim())) {
      throw new Problem(422, 'Informe o motivo da correção do repasse.');
    }
    await assertNoAffectedClosedShows(
      tx,
      prior.showId ? [prior.showId] : full.deal.shows.map(s => s.id),
      [prior.fromTeamId, prior.toTeamId],
      'O repasse anterior afeta uma apresentação já fechada. Abra a revisão contextual antes de corrigi-lo.',
    );
    const updated = await tx.dealTeamTransfer.update({
      where: { id: prior.id },
      data: {
        showId: targetShowId,
        fromTeamId: cmd.fromTeamId,
        toTeamId: cmd.toTeamId,
        amountCents,
        transferredAt,
        holderIsNineOrg,
        holderPersonId,
        holderDivergent,
        counterparty: cmd.counterparty ?? prior.counterparty,
        note: cmd.note !== undefined ? cmd.note : prior.note,
        previousSnapshot: {
          showId: prior.showId,
          fromTeamId: prior.fromTeamId,
          toTeamId: prior.toTeamId,
          amountCents: prior.amountCents.toString(),
          transferredAt: prior.transferredAt,
          holderDivergent: prior.holderDivergent,
          note: prior.note,
        },
        revision: { increment: 1 },
      },
      select: { id: true, revision: true },
    });
    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'finance.transfer.save',
      entity: 'deal-team-transfer',
      entityId: updated.id,
      reason: cmd.reason,
      after: { fromTeamId: cmd.fromTeamId, toTeamId: cmd.toTeamId, amountCents: amountCents.toString(), corrected: true },
    });
    return updated;
  }

  const created = await tx.dealTeamTransfer.create({
    data: {
      dealId: full.dealId,
      showId: targetShowId,
      requestId: cmd.requestId ?? null,
      fromTeamId: cmd.fromTeamId,
      toTeamId: cmd.toTeamId,
      amountCents,
      transferredAt,
      holderIsNineOrg,
      holderPersonId,
      holderDivergent,
      counterparty: cmd.counterparty ?? null,
      note: cmd.note ?? null,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.transfer.save',
    entity: 'deal-team-transfer',
    entityId: created.id,
    after: { fromTeamId: cmd.fromTeamId, toTeamId: cmd.toTeamId, amountCents: amountCents.toString(), holderDivergent },
  });
  return created;
}

export async function voidDealTeamTransfer(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.transfer.void' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, historicalBooks(full, full.deal))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  const transfer = full.deal.teamTransfers.find(t => t.id === cmd.transferId && t.voidedAt === null);
  if (transfer?.showId && transfer.showId !== full.id) assertShowFinanceEditScope(session, full, transfer.showId, today);
  if (!transfer) throw new Problem(404, 'Repasse indisponível.');
  if (!(session.identity.nineAdmin && session.teamId === null) && operatingTeamId !== transfer.fromTeamId && operatingTeamId !== transfer.toTeamId) {
    throw new Problem(403, 'Esta equipe não participa deste repasse.');
  }
  await assertNoAffectedClosedShows(
    tx,
    transfer.showId ? [transfer.showId] : full.deal.shows.map(s => s.id),
    [transfer.fromTeamId, transfer.toTeamId],
    'Este repasse afeta uma apresentação já fechada. Abra a revisão contextual antes de desfazê-lo.',
  );

  await tx.dealTeamTransfer.update({
    where: { id: transfer.id },
    data: {
      voidedAt: new Date(),
      voidedByAccountId: session.accountId,
      voidedReason: cmd.reason.slice(0, 240),
      revision: { increment: 1 },
    },
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.transfer.void',
    entity: 'deal-team-transfer',
    entityId: transfer.id,
    reason: cmd.reason,
  });
  return { id: transfer.id };
}

export async function recordObligationPayment(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.obligation.payment.record' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, obligationBooks(full))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  if (!cmd.paymentId && cmd.requestId) {
    const dup = await tx.showObligationPayment.findUnique({ where: { requestId: cmd.requestId }, select: { id: true, showId: true, teamId: true } });
    if (dup) {
      if (dup.showId !== full.id || dup.teamId !== operatingTeamId) throw forbidden();
      return { id: dup.id };
    }
  }

  let amountCents: bigint | null = null;
  let paidAt: string | null = null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor do pagamento');
    paidAt = parseCivilDate(cmd.date, 'Data do pagamento');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n) throw new Problem(422, 'Informe um valor maior que zero.');
  if (!paidAt) throw new Problem(422, 'Informe a data real do pagamento.');

  if (st.scope.conflictingTerms) {
    throw new Problem(409, 'Confira as condições de remuneração registradas em mais de uma equipe antes da baixa.');
  }
  const line = st.position.lines.find(l => l.key === cmd.obligationKey && l.kind === cmd.obligationKind);
  const ownFeeMode = Boolean(cmd.ownFeeSettlement || (line?.ownFee && cmd.obligationKind === 'FEE'));

  if (ownFeeMode) {
    if (!line || !line.ownFee) {
      throw new Problem(422, 'Acerto interno de Fee próprio aplica-se apenas quando o titular do caixa é o mesmo credor do Fee.');
    }
    // CF03 / RF-04: distingue caixa efetivo do titular de cobertura/absorção explícita no resultado negativo!
    const availableCash = st.position.availableOwnFeeCash > 0n ? st.position.availableOwnFeeCash : 0n;
    const shortfall = amountCents > availableCash ? amountCents - availableCash : 0n;
    const coverageKind: ObligationCoverageKind = cmd.coverageKind ?? 'NONE';
    let coverageCents = 0n;
    let coveragePayerPersonId: string | null = null;
    let coveragePayerName: string | null = null;

    if (cmd.coverageAmount) {
      try {
        coverageCents = parseCents(cmd.coverageAmount, 'Valor de cobertura') ?? 0n;
      } catch (error) {
        domainError(error);
      }
    }
    if (shortfall > 0n || (st.position.resultCents !== null && st.position.resultCents < 0n)) {
      if (coverageKind === 'NONE') {
        throw new Problem(
          422,
          'Em resultado negativo ou caixa insuficiente, reduza voluntariamente o Fee ou registre explicitamente quem absorveu/cobriu a diferença (empresa ou adiantamento de terceiro).',
        );
      }
      if (coverageCents === 0n) coverageCents = shortfall > 0n ? shortfall : amountCents;
      if (coverageCents > amountCents) {
        throw new Problem(422, 'O valor da cobertura não pode exceder o valor acertado neste Fee.');
      }
      if (coverageCents < shortfall) {
        throw new Problem(
          422,
          `A cobertura informada (${formatCents(coverageCents)}) não cobre a diferença descoberta no caixa (${formatCents(shortfall)}).`,
        );
      }
      if (coverageKind === 'THIRD_PARTY_ADVANCE') {
        coveragePayerPersonId = cmd.coveragePayerPersonId ?? null;
        if (coveragePayerPersonId) {
          const payerPerson = await tx.person.findFirst({ where: { id: coveragePayerPersonId }, select: { name: true } });
          if (!payerPerson) throw new Problem(404, 'Responsável pela cobertura não encontrado.');
          coveragePayerName = (cmd.coveragePayerName ?? '').trim() || payerPerson.name;
        } else {
          coveragePayerName = (cmd.coveragePayerName ?? '').trim() || null;
        }
        if (!coveragePayerName) {
          throw new Problem(422, 'Informe quem realizou o adiantamento ou cobertura da diferença.');
        }
      } else {
        coveragePayerName = (cmd.coveragePayerName ?? '').trim() || 'Nine Shows (absorção)';
      }
    } else if (coverageKind !== 'NONE' && coverageCents > amountCents) {
      throw new Problem(422, 'O valor da cobertura não pode exceder o valor acertado neste Fee.');
    }

    const created = await tx.showObligationPayment.create({
      data: {
        requestId: cmd.requestId ?? null,
        showId: full.id,
        teamId: operatingTeamId,
        obligationKind: 'FEE',
        obligationKey: line.key,
        creditorPersonId: line.creditorPersonId,
        creditorIsNineOrg: line.creditorIsNineOrg,
        settlementType: 'OWN_FEE_SETTLEMENT',
        amountCents,
        coverageKind,
        coverageCents,
        coveragePayerPersonId,
        coveragePayerName,
        paidAt,
        recipientPersonId: line.creditorPersonId,
        recipientName: line.creditorName,
        destinationSnapshot: null,
        destinationTypeSnapshot: 'INTERNAL',
        divergence: false,
        note:
          cmd.note ??
          (coverageKind === 'COMPANY_ABSORPTION'
            ? `Acerto de Fee próprio com absorção (${coveragePayerName})`
            : coverageKind === 'THIRD_PARTY_ADVANCE'
              ? `Acerto de Fee próprio com cobertura de ${coveragePayerName}`
              : 'Acerto operacional de Fee próprio'),
        recordedByAccountId: session.accountId,
        recordedByPersonId: session.identity.personId,
      },
      select: { id: true },
    });
    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'finance.obligation.payment.record',
      entity: 'obligation-payment',
      entityId: created.id,
      label: `Acerto Fee próprio · ${formatCents(amountCents)}`,
      after: {
        showId: full.id,
        settlementType: 'OWN_FEE_SETTLEMENT',
        amountCents: amountCents.toString(),
        coverageKind,
        coverageCents: coverageCents.toString(),
        coveragePayerName,
      },
    });
    return created;
  }

  // Pagamento externo real (Comissão, Carreira ou Fee de terceiro)
  const recipientName = (cmd.recipientName ?? '').trim() || line?.creditorName || '';
  if (!recipientName || (st.payerIsNineOrg && isNineOrgName(recipientName))) {
    throw new Problem(422, 'Informe um destinatário externo válido. A Nine não registra transferência para si mesma.');
  }

  const destinationSnapshot = (cmd.destination ?? line?.destination ?? '').trim() || null;
  const destinationTypeSnapshot = destinationSnapshot ? (cmd.destinationType ?? line?.destinationType ?? 'PIX') : null;

  const expectedName = line?.creditorName ?? '';
  const divergence = Boolean(
    expectedName && normalizeSearchText(recipientName) !== normalizeSearchText(expectedName),
  );

  if (cmd.paymentId) {
    const prior = st.scopedObligationPayments.find(p => p.id === cmd.paymentId && p.voidedAt === null);
    if (!prior) throw new Problem(404, 'Pagamento indisponível para correção.');
    if (!cmd.note?.trim()) throw new Problem(422, 'Informe o motivo da correção do pagamento.');
    const updated = await tx.showObligationPayment.update({
      where: { id: prior.id },
      data: {
        amountCents,
        paidAt,
        recipientPersonId: cmd.recipientPersonId ?? prior.recipientPersonId,
        recipientName,
        destinationSnapshot,
        destinationTypeSnapshot,
        divergence,
        note: cmd.note.slice(0, 300),
        previousSnapshot: {
          amountCents: prior.amountCents.toString(),
          paidAt: prior.paidAt,
          recipientName: prior.recipientName,
          destination: prior.destinationSnapshot,
        },
        revision: { increment: 1 },
      },
      select: { id: true },
    });
    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'finance.obligation.payment.record',
      entity: 'obligation-payment',
      entityId: updated.id,
      label: `${recipientName} · ${formatCents(amountCents)}`,
      reason: cmd.note,
      after: { corrected: true, amountCents: amountCents.toString() },
    });
    return updated;
  }

  const created = await tx.showObligationPayment.create({
    data: {
      requestId: cmd.requestId ?? null,
      showId: full.id,
      teamId: operatingTeamId,
      obligationKind: cmd.obligationKind,
      obligationKey: cmd.obligationKey,
      creditorPersonId: cmd.creditorPersonId ?? line?.creditorPersonId ?? null,
      creditorIsNineOrg: cmd.creditorIsNineOrg ?? line?.creditorIsNineOrg ?? false,
      settlementType: 'EXTERNAL_PAYMENT',
      amountCents,
      paidAt,
      recipientPersonId: cmd.recipientPersonId ?? line?.creditorPersonId ?? null,
      recipientName,
      destinationSnapshot,
      destinationTypeSnapshot,
      divergence,
      note: cmd.note ? cmd.note.slice(0, 300) : null,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
    },
    select: { id: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.obligation.payment.record',
    entity: 'obligation-payment',
    entityId: created.id,
    label: `${recipientName} · ${formatCents(amountCents)}`,
    after: { showId: full.id, obligationKind: cmd.obligationKind, amountCents: amountCents.toString(), divergence },
  });
  return created;
}

export async function markObligationPaid(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.obligation.payment.markPaid' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, obligationBooks(full))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  if (cmd.requestId) {
    const dup = await tx.showObligationPayment.findUnique({ where: { requestId: cmd.requestId }, select: { id: true, showId: true, teamId: true } });
    if (dup) {
      if (dup.showId !== full.id || dup.teamId !== operatingTeamId) throw forbidden();
      return { id: dup.id };
    }
  }

  if (st.scope.conflictingTerms) {
    throw new Problem(409, 'Confira as condições de remuneração registradas em mais de uma equipe antes da baixa.');
  }
  const line = st.position.lines.find(l => l.key === cmd.obligationKey && l.kind === cmd.obligationKind);
  if (!line || !line.directQuote || line.directQuote !== cmd.quote || line.remainingCents <= 0n) {
    throw new Problem(409, 'O saldo ou destino desta obrigação mudou. Atualize a tela antes de marcar como pago.');
  }

  const amountStr = formatCentsInput(line.remainingCents);
  return recordObligationPayment(tx, session, {
    action: 'finance.obligation.payment.record',
    context: cmd.context,
    showId: cmd.showId,
    requestId: cmd.requestId,
    obligationKind: cmd.obligationKind,
    obligationKey: cmd.obligationKey,
    creditorPersonId: line.creditorPersonId,
    creditorIsNineOrg: line.creditorIsNineOrg,
    ownFeeSettlement: line.ownFee,
    amount: amountStr,
    date: cmd.date,
    recipientPersonId: line.creditorPersonId,
    recipientName: line.creditorName,
    destination: line.destination,
    destinationType: (line.destinationType === 'OTHER' ? 'OTHER' : 'PIX'),
    note: cmd.note ?? null,
  });
}

export async function voidObligationPayment(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.obligation.payment.void' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, historicalBooks(full, full.deal))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);
  assertNotClosed(st);

  const pay = st.scopedObligationPayments.find(p => p.id === cmd.paymentId && p.voidedAt === null);
  if (!pay) throw new Problem(404, 'Pagamento de obrigação indisponível.');
  if (pay.divergence) {
    throw new Problem(409, 'Preserve pagamentos divergentes para conciliação.');
  }

  await tx.showObligationPayment.update({
    where: { id: pay.id },
    data: {
      voidedAt: new Date(),
      voidedByAccountId: session.accountId,
      voidedReason: cmd.reason.slice(0, 240),
      revision: { increment: 1 },
    },
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.obligation.payment.void',
    entity: 'obligation-payment',
    entityId: pay.id,
    reason: cmd.reason,
  });
  return { id: pay.id };
}

// ============================================================================
// Taxa Nine Shows de Equipes Externas (T03 / D05.5)
// ============================================================================

export async function overrideShowTeamFeeRule(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.teamFee.override' }>,
) {
  // T03: APENAS ADMIN Nine pode configurar ou alterar Taxa Nine Shows (equipe externa NUNCA pode se auto-isentar!).
  if (!session.identity.nineAdmin) {
    throw new Problem(403, 'Apenas ADMIN Nine pode definir ou alterar a regra de Taxa Nine Shows.');
  }
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();

  let fixedAmountCents: bigint | null = null;
  let percentUnits: bigint | null = null;
  try {
    fixedAmountCents = parseCents(cmd.fixedAmount ?? null, 'Valor fixo da taxa');
    percentUnits = parseRateUnits(cmd.percent ?? null, 'Percentual da taxa');
  } catch (error) {
    domainError(error);
  }
  if (cmd.mode === 'FIXED' && (!fixedAmountCents || fixedAmountCents <= 0n)) {
    throw new Problem(422, 'Informe o valor fixo da Taxa Nine Shows maior que zero.');
  }
  if (cmd.mode === 'PERCENT' && (!percentUnits || percentUnits <= 0n)) {
    throw new Problem(422, 'Informe o percentual da Taxa Nine Shows maior que zero.');
  }

  const debtorTeamId = cmd.debtorTeamId ?? teamFeeDebtor(full);
  if (!debtorTeamId) throw new Problem(422, 'Defina a equipe devedora para esta taxa.');
  const priorRule = full.teamFeeRules[0] ?? null;
  const materialRuleChange =
    !priorRule ||
    priorRule.mode !== cmd.mode ||
    (priorRule.fixedAmountCents ?? null) !== (cmd.mode === 'FIXED' ? fixedAmountCents : null) ||
    (priorRule.percentUnits ?? null) !== (cmd.mode === 'PERCENT' ? percentUnits : null) ||
    teamFeeDebtor(full) !== debtorTeamId;
  // CF04 / T03: alteração material na regra de taxa de Show externo já fechado abre revisão contextual apenas na equipe devedora (v1/PDF preservados)!
  if (materialRuleChange) {
    await guardAndHandleClosureImpact(tx, session, {
      showIds: [full.id],
      teamIds: [debtorTeamId],
      materialChanged: true,
      sourceLabel: 'Taxa Nine Shows alterada',
      reason: cmd.reason ?? `Regra alterada para ${cmd.mode}`,
    });
  }
  const nextVersion = (priorRule?.version ?? 0) + 1;
  const created = await tx.showTeamFeeRule.create({
    data: {
      showId: full.id,
      version: nextVersion,
      mode: cmd.mode,
      fixedAmountCents: cmd.mode === 'FIXED' ? fixedAmountCents : null,
      percentUnits: cmd.mode === 'PERCENT' ? percentUnits : null,
      debtorTeamId,
      reason: cmd.reason ?? null,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, version: true },
  });

  await auditLog(tx, session, {
    action: 'finance.teamFee.override',
    entity: 'team-fee-rule',
    entityId: created.id,
    label: `${full.title} · ${cmd.mode}`,
    after: { showId: full.id, mode: cmd.mode, version: created.version },
  });
  return created;
}

export async function recordShowTeamFeeEntry(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.teamFee.entry.record' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = resolveOperatingTeamId(session, full);
  const isNineActor = canAccessTeamFeesTab(session.identity, session.teamId, nineTeamId);
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  const isDebtorExternal = !isNineActor && canEditShowFinance(session.identity, session.teamId, authShow, historicalBooks(full, full.deal));

  if (!isNineActor && (!isDebtorExternal || teamFeeDebtor(full) !== operatingTeamId)) {
    throw forbidden();
  }

  if (!cmd.entryId && cmd.requestId) {
    const dup = await tx.showTeamFeeEntry.findUnique({ where: { requestId: cmd.requestId }, select: { id: true, showId: true } });
    if (dup) {
      if (dup.showId !== full.id) throw forbidden();
      return { id: dup.id };
    }
  }

  let amountCents: bigint | null = null;
  let paidAt: string | null = null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor da taxa');
    paidAt = parseCivilDate(cmd.date, 'Data do pagamento');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n) throw new Problem(422, 'Informe um valor maior que zero.');
  if (!paidAt) throw new Problem(422, 'Informe a data do pagamento.');

  const st = await computeShowContextState(tx, full, isNineActor ? nineTeamId : operatingTeamId, nineTeamId);
  if (!st.teamFeeSummary.applicable || !st.teamFeeSummary.debtorTeamId) {
    throw new Problem(422, 'Este Show está isento de Taxa Nine Shows.');
  }

  const holderIsNineOrg = cmd.holderIsNineOrg ?? !cmd.holderPersonId;
  const holderPersonId = !holderIsNineOrg ? (cmd.holderPersonId ?? null) : null;
  const holderDivergent = Boolean(isNineActor && !holderIsNineOrg && cmd.allowDivergentHolder);
  if (isNineActor && !holderIsNineOrg && !cmd.allowDivergentHolder) {
    throw new Problem(422, 'Titular diferente da Nine Shows exige marcação explícita de divergência.');
  }

  const created = await tx.showTeamFeeEntry.create({
    data: {
      requestId: cmd.requestId ?? null,
      showId: full.id,
      debtorTeamId: st.teamFeeSummary.debtorTeamId,
      amountCents,
      paidAt,
      status: isNineActor ? 'CONFIRMED' : 'DECLARED',
      conferenceStatus: isNineActor ? 'CONFIRMED' : 'PENDING',
      holderIsNineOrg,
      holderPersonId,
      holderDivergent,
      note: cmd.note ? cmd.note.slice(0, 300) : null,
      declaredByAccountId: session.accountId,
      declaredByPersonId: session.identity.personId,
      confirmedByAccountId: isNineActor ? session.accountId : null,
      confirmedByPersonId: isNineActor ? session.identity.personId : null,
      confirmedAt: isNineActor ? new Date() : null,
    },
    select: { id: true, status: true, conferenceStatus: true },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.teamFee.entry.record',
    entity: 'team-fee-entry',
    entityId: created.id,
    label: `${full.title} · ${formatCents(amountCents)}`,
    after: { status: created.status, amountCents: amountCents.toString(), holderDivergent },
  });
  return created;
}

export async function reviewShowTeamFeeEntry(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.teamFee.entry.review' }>,
) {
  const nineTeamId = await resolveNineTeamId(tx);
  if (!canAccessTeamFeesTab(session.identity, session.teamId, nineTeamId)) {
    throw new Problem(403, 'Apenas Financeiro Nine ou ADMIN Nine pode conferir pagamentos de Taxa Nine Shows.');
  }
  const entry = await tx.showTeamFeeEntry.findFirst({
    where: { id: cmd.entryId, showId: cmd.showId, voidedAt: null },
  });
  if (!entry) throw new Problem(404, 'Lançamento de Taxa Nine Shows indisponível.');

  if (cmd.decision === 'NOT_LOCATED') {
    if (entry.status === 'CONFIRMED') {
      throw new Problem(409, 'Este lançamento já foi confirmado pela Nine.');
    }
    const updated = await tx.showTeamFeeEntry.update({
      where: { id: entry.id },
      data: {
        conferenceStatus: 'NOT_LOCATED',
        conferenceNote: (cmd.note ?? 'Pagamento informado ainda não localizado pela Nine').slice(0, 300),
        revision: { increment: 1 },
      },
      select: { id: true, status: true, conferenceStatus: true },
    });
    await auditLog(tx, session, {
      teamId: nineTeamId,
      action: 'finance.teamFee.entry.review',
      entity: 'team-fee-entry',
      entityId: entry.id,
      after: { decision: 'NOT_LOCATED', note: cmd.note ?? null },
    });
    return updated;
  }

  // CONFIRMED
  const holderIsNineOrg = cmd.holderIsNineOrg ?? entry.holderIsNineOrg;
  const holderPersonId = !holderIsNineOrg ? (cmd.holderPersonId ?? entry.holderPersonId) : null;
  const holderDivergent = !holderIsNineOrg;
  if (holderDivergent && !cmd.allowDivergentHolder) {
    throw new Problem(422, 'Confirmação em titular divergente exige sinalização explícita.');
  }

  const updated = await tx.showTeamFeeEntry.update({
    where: { id: entry.id },
    data: {
      status: 'CONFIRMED',
      conferenceStatus: 'CONFIRMED',
      holderIsNineOrg,
      holderPersonId,
      holderDivergent,
      conferenceNote: (cmd.note ?? 'Recebimento conferido pela Nine Shows').slice(0, 300),
      confirmedByAccountId: session.accountId,
      confirmedByPersonId: session.identity.personId,
      confirmedAt: new Date(),
      revision: { increment: 1 },
    },
    select: { id: true, status: true, conferenceStatus: true, holderDivergent: true },
  });

  // CF04 / D05.5 / T03: confirmação exata e NOT_LOCATED NÃO reabrem fechamento externo; apenas divergência material confirmada sinaliza revisão contextual!
  if (holderDivergent && entry.debtorTeamId) {
    await guardAndHandleClosureImpact(tx, session, {
      showIds: [entry.showId],
      teamIds: [entry.debtorTeamId],
      materialChanged: true,
      sourceLabel: 'Divergência na Taxa Nine Shows',
      reason: cmd.note ?? 'Recebimento confirmado em titular divergente do esperado',
    });
  }

  await auditLog(tx, session, {
    teamId: nineTeamId,
    action: 'finance.teamFee.entry.review',
    entity: 'team-fee-entry',
    entityId: entry.id,
    after: { decision: 'CONFIRMED', holderDivergent },
  });
  return updated;
}

export async function voidShowTeamFeeEntry(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.teamFee.entry.void' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const nineTeamId = await resolveNineTeamId(tx);
  const isNineActor = canAccessTeamFeesTab(session.identity, session.teamId, nineTeamId);
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  const isExternalActor = !isNineActor && canEditShowFinance(session.identity, session.teamId, authShow, historicalBooks(full, full.deal));
  if (!isNineActor && !isExternalActor) throw forbidden();

  const entry = full.teamFeeEntries.find(e => e.id === cmd.entryId && e.voidedAt === null);
  if (!entry) throw new Problem(404, 'Registro de Taxa Nine Shows indisponível.');
  if (isExternalActor) {
    const operatingTeamId = resolveOperatingTeamId(session, full);
    if (entry.debtorTeamId !== operatingTeamId) {
      throw new Problem(403, 'Este registro de Taxa Nine Shows pertence a outra equipe.');
    }
    if (entry.status === 'CONFIRMED') {
      throw new Problem(403, 'Lançamento já confirmado pela Nine não pode ser desfeito pela equipe externa.');
    }
  }

  await tx.showTeamFeeEntry.update({
    where: { id: entry.id },
    data: {
      voidedAt: new Date(),
      voidedByAccountId: session.accountId,
      voidedReason: cmd.reason.slice(0, 240),
      revision: { increment: 1 },
    },
  });
  await auditLog(tx, session, {
    action: 'finance.teamFee.entry.void',
    entity: 'team-fee-entry',
    entityId: entry.id,
    reason: cmd.reason,
  });
  return { id: entry.id };
}

// ============================================================================
// Fechamento Individual Versionado (v1/v2), Revisão Contextual e PDF do Artista
// ============================================================================

export async function closeShowFinancial(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.show.close' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, obligationBooks(full))) throw forbidden();

  const nineTeamId = await resolveNineTeamId(tx);
  const operatingTeamId = financeBook(session, full);
  const st = await computeShowContextState(tx, full, operatingTeamId, nineTeamId);

  if (cmd.requestId) {
    const dup = await tx.showFinancialClosure.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, showId: true, teamId: true, version: true, artistDocumentId: true },
    });
    if (dup) {
      if (dup.showId !== full.id || dup.teamId !== operatingTeamId) throw forbidden();
      return {
        id: dup.id,
        version: dup.version,
        artistDocumentId: dup.artistDocumentId,
        deduplicated: true,
      };
    }
  }

  // Se já fechado e sem revisão aberta, retorna idempotentemente sem duplicar v2!
  if (st.isClosed && st.latestClosure) {
    return {
      id: st.latestClosure.id,
      version: st.latestClosure.version,
      artistDocumentId: st.latestClosure.artistDocumentId,
      deduplicated: true,
    };
  }

  if (!st.position.closeable) {
    throw new Problem(422, st.position.issues.join(' '));
  }

  const version = (st.latestClosure?.version ?? 0) + 1;
  const closureId = randomUUID();
  const closedAt = new Date();
  const artistPayeeId = st.careerRule?.artistPayeePersonId ?? full.artist.personId ?? null;
  const ownShareLine = st.position.lines.find(
    l => l.kind === 'CAREER_SHARE' && l.creditorPersonId === artistPayeeId,
  );
  const ownPayments = st.scopedObligationPayments
    .filter(p => p.voidedAt === null && p.obligationKind === 'CAREER_SHARE' && p.creditorPersonId === artistPayeeId)
    .map(p => ({ date: p.paidAt, amountCents: p.amountCents }));

  // INVARIANTE DE PRIVACIDADE: snapshot e PDF contêm SOMENTE nome/valor dos custos (ZERO chaves Pix de terceiros!).
  const pdfCosts = st.scopedEntries
    .filter(e => e.costCategory !== 'EXTERNAL_CLIENT')
    .map(e => ({
      name: e.kind === 'TEAM' ? (e.person?.name ?? e.payeeNameFree ?? e.payeeNameSnapshot ?? 'Profissional') : e.description,
      amountCents: e.amountCents ?? 0n,
    }));

  const pdfGrossCents = st.position.isCanceled
    ? (st.position.effectiveGrossForResult ?? 0n)
    : st.position.grossCents!;
  const pdfBaseFeeCents = st.position.baseFeeCents ?? 0n;

  const closingTeam = await tx.team.findUniqueOrThrow({ where: { id: operatingTeamId }, select: { name: true } });
  const pdfBytes = buildArtistStatementPdf({
    closureId,
    teamName: closingTeam.name,
    ownsEconomics: st.scope.ownsEconomics,
    custodyCents: st.settlement.custody,
    outgoingCents: st.settlement.outgoing,
    inboundCents: st.inboundValidCents,
    otherCostsCents: st.scope.otherCostsCents,
    showId: full.id,
    version,
    closedAtIso: closedAt.toISOString(),
    artistName: full.artist.name,
    showTitle: full.title,
    commercialDate: full.commercialDate,
    canceled: st.position.isCanceled,
    refundedCents: st.refundedForShowCents,
    finesReceivedCents: st.finesReceivedForShowCents,
    finesPaidCents: st.finesPaidForShowCents,
    coverageCents: st.position.coveredTotalCents,
    grossCents: pdfGrossCents,
    baseFeeCents: pdfBaseFeeCents,
    logisticsBudgetCents: st.position.logisticsBudgetCents,
    costCents: st.position.totalCostCents,
    feeCents: st.position.feeCents,
    commissionCents: st.position.commissionCents,
    teamFeeCents: st.position.externalTeamFeeDeducted,
    resultCents: st.position.resultCents!,
    receivedCents: st.position.netAttributedReceived,
    ownShareCents: ownShareLine?.dueCents ?? 0n,
    ownShareUnits: ownShareLine?.units ?? null,
    receipts: st.attributedReceipts.map(r => ({ date: r.receivedAt, amountCents: r.amountCents })),
    costs: pdfCosts,
    ownPayments,
  });

  const stored = await savePrivateFile({
    originalName: `demonstrativo-${slugifyFile(full.artist.name)}-${slugifyFile(full.title)}-v${version}.pdf`,
    mimeType: 'application/pdf',
    bytes: pdfBytes,
  });

  try {
    const priorDoc = await tx.privateDocument.findFirst({
      where: { showId: full.id, kind: 'ARTIST_STATEMENT_PDF' },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const doc = await tx.privateDocument.create({
      data: {
        dealId: full.dealId,
        showId: full.id,
        ownerTeamId: operatingTeamId,
        kind: 'ARTIST_STATEMENT_PDF',
        version: (priorDoc?.version ?? 0) + 1,
        originalName: stored.originalName,
        mimeType: stored.mimeType,
        byteSize: stored.byteSize,
        sha256: stored.sha256,
        storageKey: stored.storageKey,
        uploadedByAccountId: session.accountId,
        uploadedByPersonId: session.identity.personId,
      },
      select: { id: true, sha256: true },
    });

    // Fecha revisão anterior se estava aberta (preservando v1 e seu PDF imutáveis!)
    if (st.latestClosure && st.latestClosure.reviewOpen) {
      await tx.showFinancialClosure.update({
        where: { id: st.latestClosure.id },
        data: { reviewOpen: false },
      });
    }

    const created = await tx.showFinancialClosure.create({
      data: {
        id: closureId,
        requestId: cmd.requestId ?? null,
        showId: full.id,
        teamId: operatingTeamId,
        version,
        grossCents: pdfGrossCents,
        baseFeeCents: pdfBaseFeeCents,
        logisticsBudgetCents: st.position.logisticsBudgetCents,
        costCents: st.position.totalCostCents,
        feeCents: st.position.feeCents,
        commissionCents: st.position.commissionCents,
        teamFeeCents: st.position.externalTeamFeeDeducted,
        resultCents: st.position.resultCents!,
        receivedCents: st.position.netAttributedReceived,
        externalPaidCents: st.position.externalPaidTotalCents,
        ownSettledCents: st.position.ownSettledTotalCents,
        artistPayeePersonId: artistPayeeId,
        artistShareCents: ownShareLine?.dueCents ?? 0n,
        artistShareUnits: ownShareLine?.units ?? null,
        artistDocumentId: doc.id,
        snapshot: {
          economicTeamId: st.scope.economicTeamId,
          custodyCents: st.settlement.custody.toString(),
          outgoingCents: st.settlement.outgoing.toString(),
          inboundCents: st.inboundValidCents.toString(),
          otherCostsCents: st.scope.otherCostsCents.toString(),
          version,
          showTitle: full.title,
          artistName: full.artist.name,
          commercialDate: full.commercialDate,
          soldDate: st.soldDate,
          receipts: st.attributedReceipts.map(r => ({ receiptId: r.receiptId, date: r.receivedAt, amountCents: r.amountCents.toString() })),
          costs: pdfCosts.map(c => ({ name: c.name, amountCents: c.amountCents.toString() })),
          lines: st.position.lines.map(l => ({
            key: l.key,
            kind: l.kind,
            creditorName: l.creditorName,
            units: l.units?.toString() ?? null,
            dueCents: l.dueCents.toString(),
            paidCents: l.paidCents.toString(),
          })),
        },
        closedByAccountId: session.accountId,
        closedByPersonId: session.identity.personId,
        closedAt,
      },
      select: { id: true, version: true, artistDocumentId: true },
    });

    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'finance.show.close',
      entity: 'financial-closure',
      entityId: created.id,
      label: `${full.title} · Fechamento v${created.version}`,
      after: {
        showId: full.id,
        version: created.version,
        resultCents: st.position.resultCents!.toString(),
        artistDocumentId: doc.id,
        sha256: doc.sha256,
      },
    });

    return { ...created, sha256: doc.sha256, deduplicated: false };
  } catch (error) {
    await removePrivateFile(stored.storageKey);
    throw error;
  }
}

export async function openShowFinancialReview(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'finance.show.review.open' }>,
) {
  const full = await loadShowFullFinance(tx, cmd.showId);
  if (!full) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(full, today);
  if (!canEditShowFinance(session.identity, session.teamId, authShow, historicalBooks(full, full.deal))) throw forbidden();

  const operatingTeamId = financeBook(session, full);
  const latest = full.financialClosures.find(c => c.teamId === operatingTeamId);
  if (!latest) throw new Problem(404, 'Este Show ainda não possui fechamento financeiro registrado.');
  if (latest.reviewOpen) return { id: latest.id, version: latest.version, reviewOpen: true };

  await tx.showFinancialClosure.update({
    where: { id: latest.id },
    data: {
      reviewOpen: true,
      reviewReason: cmd.reason.slice(0, 300),
      reviewOpenedAt: new Date(),
      reviewOpenedByAccountId: session.accountId,
      reviewOpenedByPersonId: session.identity.personId,
    },
  });

  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'finance.show.review.open',
    entity: 'financial-closure',
    entityId: latest.id,
    label: `${full.title} · Revisão v${latest.version}`,
    reason: cmd.reason,
  });

  return { id: latest.id, version: latest.version, reviewOpen: true };
}
