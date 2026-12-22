import 'server-only';
import { Prisma } from '../generated/prisma/client';
import type { Command } from '@/domain/input';
import { loadInheritedResponsibilities } from './responsibilities';
import { safeEnqueueCalendarSync } from './calendar-sync';
import {
  calculateInstallmentPlan,
  classifyDealProgress,
  checkMinimumFee,
  computeScheduleRadar,
  effectiveCivilDate,
  evaluateUnavailability,
  formatCents,
  formatCentsInput,
  formatCivilDate,
  installmentLimits,
  isNegotiationExpired,
  negotiationExpirationDate,
  normalizeClockTime,
  parseCents,
  parseCivilDate,
  parsePercentUnits,
  resolveDealTotal,
  resolveScopedShowValues,
  resolveConfirmedDealVolume,
  resolveEffectiveShowPhase,
  resolveShowValue,
  serializeBigInt,
  todaySaoPaulo,
  validatePricingIntegrity,
  type DealPriceMode,
  type PricingComposition,
  type RadarCandidate,
} from '@/domain/commercial';
import {
  artistsForAction,
  canAct,
  canActOnArtist,
  canAssignProduction,
  canDownloadArtistStatement,
  canEditShowLocal,
  canManageAgreementScope,
  canManageContractForDeal,
  canManageUnavailability,
  canOpenShowFinanceHandoff,
  canOpenShowProduction,
  canReadDeal,
  canReadOwnDealHistory,
  canReadShowCommercial,
  canSeeAgendaShow,
  isArtistOnlyProductionView,
  type DealAuthSubject,
} from '@/domain/policy';
import { resolveProductionStatus } from '@/domain/production';
import type { Session } from './access';
import { participant, named } from './catalog';
import { changed, forbidden, missing, Problem } from './problems';
import { listProductionShows, toProductionAuthShow } from './production';
import { guardAndHandleClosureImpact, listArtistStatements, listFinanceShows } from './finance';

type Tx = Prisma.TransactionClient;

function domainError(error: unknown): never {
  if (error instanceof Problem) throw error;
  if (error instanceof RangeError) throw new Problem(422, error.message);
  throw error;
}

function formatPercentUnitsInput(units: bigint | null): string | null {
  if (units === null) return null;
  const whole = units / 10000n;
  const frac = (units % 10000n).toString().padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole},${frac}` : `${whole}`;
}

async function reconcileDealInstallments(
  tx: Tx,
  dealId: string,
  existing: readonly { id: string; position: number; amountCents: bigint | null; percentUnits: bigint | null; dueDate: string | null }[],
  nextItems: readonly { position: number; amountCents: bigint | null; percentUnits: bigint | null; dueDate: string | null }[],
  applyWrites: boolean,
): Promise<{ materialChanged: boolean }> {
  const sortedExisting = [...existing].sort((a, b) => a.position - b.position);
  const sortedNext = [...nextItems].sort((a, b) => a.position - b.position);

  const byPosition = new Map(sortedExisting.map(item => [item.position, item]));
  const nextPositions = new Set(sortedNext.map(item => item.position));
  const toRemove = sortedExisting.filter(item => !nextPositions.has(item.position));

  const materialChanged =
    sortedExisting.length !== sortedNext.length ||
    sortedNext.some(item => {
      const prior = byPosition.get(item.position);
      return (
        !prior ||
        prior.amountCents !== item.amountCents ||
        prior.percentUnits !== item.percentUnits ||
        prior.dueDate !== item.dueDate
      );
    });

  if (toRemove.length > 0) {
    const linked = await tx.dealReceipt.findFirst({
      where: { dealId, voidedAt: null, installmentId: { in: toRemove.map(r => r.id) } },
      select: { id: true, installmentId: true },
    });
    if (linked) {
      throw new Problem(
        409,
        'Há recebimento registrado vinculado a uma parcela removida. Ajuste ou desvincule o recebimento no Financeiro antes de excluir esta parcela.',
      );
    }
  }

  if (!applyWrites) return { materialChanged };

  for (const item of sortedNext) {
    const prior = byPosition.get(item.position);
    if (prior) {
      if (
        prior.amountCents !== item.amountCents ||
        prior.percentUnits !== item.percentUnits ||
        prior.dueDate !== item.dueDate
      ) {
        await tx.dealInstallment.update({
          where: { id: prior.id },
          data: {
            amountCents: item.amountCents,
            percentUnits: item.percentUnits,
            dueDate: item.dueDate,
          },
        });
      }
    } else {
      await tx.dealInstallment.create({
        data: {
          dealId,
          position: item.position,
          amountCents: item.amountCents,
          percentUnits: item.percentUnits,
          dueDate: item.dueDate,
        },
      });
    }
  }
  if (toRemove.length > 0) {
    await tx.dealInstallment.deleteMany({
      where: { id: { in: toRemove.map(r => r.id) } },
    });
  }
  return { materialChanged };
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

async function recordRevision(
  tx: Tx,
  session: Session,
  dealId: string,
  kind: string,
  summary: string,
  snapshot: Prisma.InputJsonValue,
  showId?: string | null,
) {
  const latest = await tx.dealTermRevision.findFirst({
    where: { dealId },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  await tx.dealTermRevision.create({
    data: {
      dealId,
      showId: showId ?? null,
      version: (latest?.version ?? 0) + 1,
      kind,
      actorAccountId: session.accountId,
      actorPersonId: session.identity.personId,
      summary: summary.slice(0, 240),
      snapshot,
    },
  });
}

function toAuthDeal(deal: {
  teamId: string;
  commercialOrigin: 'NINE' | 'EXTERNAL_TEAM';
  ownerPersonId: string;
  createdByPersonId: string;
  shows: ReadonlyArray<{ id: string; artistId: string; artistTeamId: string | null }>;
}): DealAuthSubject {
  return {
    teamId: deal.teamId,
    commercialOrigin: deal.commercialOrigin,
    ownerPersonId: deal.ownerPersonId,
    createdByPersonId: deal.createdByPersonId,
    shows: deal.shows,
  };
}

async function loadDealForMutation(tx: Tx, dealId: string) {
  const deal = await tx.deal.findFirst({
    where: { id: dealId, team: participant },
    include: {
      team: { select: { id: true, name: true } },
      client: { select: { id: true, name: true, teamId: true } },
      owner: { select: { id: true, name: true } },
      shows: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { artist: { select: { id: true, name: true, minimumFeeCents: true, defaultRiderTitle: true, defaultRiderText: true } } },
      },
      installments: { orderBy: { position: 'asc' } },
      evidences: { include: { scopes: true } },
    },
  });
  if (!deal) throw missing();
  return deal;
}

async function verifyClientForOwner(
  tx: Tx,
  session: Session,
  teamId: string,
  ownerPersonId: string,
  clientId: string,
) {
  const client = await tx.client.findFirst({
    where: { id: clientId, teamId, team: participant },
    select: { id: true, name: true, teamId: true },
  });
  if (!client) throw new Problem(404, 'Selecione um cliente disponível neste ambiente.');
  // P11/T08: ADMIN vendendo em nome próprio pode usar cliente institucional da equipe sem transferir carteira.
  // Se o responsável comercial for um vendedor comum (mesmo atribuído por ADMIN), exige carteira ativa desse vendedor.
  const ownerIsAdminSelf = session.identity.nineAdmin && ownerPersonId === session.identity.personId;
  if (!ownerIsAdminSelf) {
    const grant = await tx.walletGrant.findFirst({
      where: { clientId: client.id, personId: ownerPersonId, active: true },
      select: { clientId: true },
    });
    if (!grant) {
      throw new Problem(403, 'Este cliente não pertence à carteira do vendedor responsável.');
    }
  }
  return client;
}

function parseConditions(input?: {
  riderTitle?: string | null;
  riderText?: string | null;
  riderCustomized?: boolean;
  hospitalityRiderTitle?: string | null;
  hospitalityRiderText?: string | null;
  hospitalityRiderCustomized?: boolean;
  exclusivityActive?: boolean;
  exclusivityScope?: string | null;
  exclusivityStart?: string | null;
  exclusivityEnd?: string | null;
  exclusivityNote?: string | null;
  soundcheckActive?: boolean;
  soundcheckDate?: string | null;
  soundcheckTime?: string | null;
  soundcheckNote?: string | null;
  rehearsalActive?: boolean;
  rehearsalDate?: string | null;
  rehearsalTime?: string | null;
  rehearsalNote?: string | null;
}) {
  if (!input) return null;
  try {
    const exclusivityStart = parseCivilDate(input.exclusivityStart ?? null, 'Início da exclusividade');
    const exclusivityEnd = parseCivilDate(input.exclusivityEnd ?? null, 'Término da exclusividade');
    if (exclusivityStart && exclusivityEnd && exclusivityEnd < exclusivityStart) {
      throw new RangeError('A data final da exclusividade não pode ser anterior ao início.');
    }
    const soundcheckDate = parseCivilDate(input.soundcheckDate ?? null, 'Data da passagem de som');
    const soundcheckTime = normalizeClockTime(input.soundcheckTime ?? null);
    const rehearsalDate = parseCivilDate(input.rehearsalDate ?? null, 'Data do ensaio');
    const rehearsalTime = normalizeClockTime(input.rehearsalTime ?? null);
    return {
      riderTitle: input.riderTitle ?? null,
      riderText: input.riderText ?? null,
      riderCustomized: Boolean(input.riderCustomized),
      hospitalityRiderTitle: input.hospitalityRiderTitle ?? null,
      hospitalityRiderText: input.hospitalityRiderText ?? null,
      hospitalityRiderCustomized: Boolean(input.hospitalityRiderCustomized),
      exclusivityActive: Boolean(input.exclusivityActive),
      exclusivityScope: input.exclusivityScope ?? null,
      exclusivityStart,
      exclusivityEnd,
      exclusivityNote: input.exclusivityNote ?? null,
      soundcheckActive: Boolean(input.soundcheckActive),
      soundcheckDate,
      soundcheckTime,
      soundcheckNote: input.soundcheckNote ?? null,
      rehearsalActive: Boolean(input.rehearsalActive),
      rehearsalDate,
      rehearsalTime,
      rehearsalNote: input.rehearsalNote ?? null,
    };
  } catch (error) {
    domainError(error);
  }
}

function resolveShowRiders(
  cond: ReturnType<typeof parseConditions>,
  artist: {
    defaultRiderTitle: string | null;
    defaultRiderText: string | null;
    defaultHospitalityRiderTitle: string | null;
    defaultHospitalityRiderText: string | null;
  },
) {
  const riderCustomized = Boolean(cond?.riderCustomized);
  const hospitalityRiderCustomized = Boolean(cond?.hospitalityRiderCustomized);
  return {
    riderTitle: riderCustomized ? (cond?.riderTitle ?? null) : (cond?.riderTitle ?? artist.defaultRiderTitle ?? null),
    riderText: riderCustomized ? (cond?.riderText ?? null) : (cond?.riderText ?? artist.defaultRiderText ?? null),
    riderCustomized,
    hospitalityRiderTitle: hospitalityRiderCustomized
      ? (cond?.hospitalityRiderTitle ?? null)
      : (cond?.hospitalityRiderTitle ?? artist.defaultHospitalityRiderTitle ?? null),
    hospitalityRiderText: hospitalityRiderCustomized
      ? (cond?.hospitalityRiderText ?? null)
      : (cond?.hospitalityRiderText ?? artist.defaultHospitalityRiderText ?? null),
    hospitalityRiderCustomized,
  };
}

function parseSchedule(input: {
  commercialDate?: string | null;
  clockTime?: string | null;
  overnight?: boolean;
  durationMinutes?: number | null;
}) {
  try {
    const commercialDate = parseCivilDate(input.commercialDate ?? null, 'Data do evento');
    const clockTime = normalizeClockTime(input.clockTime ?? null);
    if (clockTime && !commercialDate) {
      throw new RangeError('Informe a data do evento para registrar um horário.');
    }
    const overnight = Boolean(commercialDate && clockTime && input.overnight);
    const effectiveDate = effectiveCivilDate(commercialDate, clockTime, overnight);
    return {
      commercialDate,
      clockTime,
      overnight,
      effectiveDate,
      durationMinutes: input.durationMinutes ?? null,
    };
  } catch (error) {
    domainError(error);
  }
}

function parseShowQuote(input: {
  pricingComposition?: PricingComposition;
  price?: string | null;
  fee?: string | null;
  logistics?: string | null;
}) {
  try {
    const pricingComposition: PricingComposition = input.pricingComposition ?? 'GLOBAL';
    const priceCents = parseCents(input.price ?? null, 'Valor comercial');
    const feeCents = parseCents(input.fee ?? null, 'Cachê');
    const logisticsCents = parseCents(input.logistics ?? null, 'Logística');
    return {
      pricingComposition,
      priceCents: pricingComposition === 'GLOBAL' ? priceCents : null,
      feeCents,
      logisticsCents: pricingComposition === 'FEE' || pricingComposition === 'CLIENT_LOGISTICS' ? null : logisticsCents,
    };
  } catch (error) {
    domainError(error);
  }
}

function parseInstallmentRows(
  rows: ReadonlyArray<{ source: 'amount' | 'percent' | 'saved'; amount?: string | null; percent?: string | null; dueDate?: string | null }>,
  total: bigint | null,
  previous: ReadonlyArray<{ amountCents: bigint | null; percentUnits: bigint | null }> = [],
  priorTotal: bigint | null = null,
) {
  try {
    const prepared = rows.map((row, idx) => ({
      source: row.source,
      amountCents: row.source === 'percent' ? null : parseCents(row.amount ?? null, `Valor da parcela ${idx + 1}`),
      percentUnits: parsePercentUnits(row.percent ?? null),
      dueDate: row.dueDate ?? null,
    }));
    const prevPlanned = previous.map(p => ({ amount: p.amountCents, percent: p.percentUnits }));
    const plan = calculateInstallmentPlan(prepared, total, prevPlanned, priorTotal);
    if (!plan.allowed) {
      const reasons: string[] = [];
      if (plan.excess > 0n) reasons.push(`As parcelas ultrapassam o total negociado em ${formatCents(plan.excess)}.`);
      if (plan.percentExcess > 0n) reasons.push('Os percentuais informados ultrapassam 100%.');
      throw new Problem(422, `${reasons.join(' ')} Revise as parcelas ou informe o total renegociado.`);
    }
    return plan;
  } catch (error) {
    domainError(error);
  }
}

async function assertShowsNotUnavailable(
  tx: Tx,
  shows: ReadonlyArray<{
    id: string;
    artistId: string;
    artistName: string;
    commercialDate: string | null;
    clockTime: string | null;
    overnight: boolean;
    effectiveDate: string | null;
    durationMinutes: number | null;
  }>,
) {
  const artistIds = [...new Set(shows.map(s => s.artistId))];
  const blocks = await tx.artistUnavailability.findMany({
    where: { artistId: { in: artistIds }, active: true },
    select: { id: true, artistId: true, date: true, active: true },
  });
  for (const show of shows) {
    const check = evaluateUnavailability(show, blocks);
    if (check?.definite) {
      throw new Problem(
        409,
        `${show.artistName} possui indisponibilidade expressa em ${formatCivilDate(check.entry.date)}. Revise a data ou o escopo antes de confirmar.`,
      );
    }
  }
}

// ============================================================================
// Mutações comerciais e de Agenda (todas executadas dentro de withAuthority)
// ============================================================================

export async function createDeal(tx: Tx, session: Session, cmd: Extract<Command, { action: 'deal.create' }>) {
  if (!canAct(session.identity, session.teamId, 'commercial.sell')) throw forbidden();
  if (!session.teams.some(team => team.id === cmd.teamId)) throw missing();
  if (session.teamId && session.teamId !== cmd.teamId) throw forbidden();

  const team = await tx.team.findFirst({
    where: { id: cmd.teamId, ...participant },
    select: { id: true, name: true, organization: { select: { id: true, name: true, systemKey: true } } },
  });
  if (!team) throw missing();

  // Idempotência por requestId
  if (cmd.requestId) {
    const existing = await tx.deal.findUnique({
      where: { requestId: cmd.requestId },
      include: { shows: { select: { id: true, artistId: true, artistTeamId: true } } },
    });
    if (existing) {
      if (!canReadDeal(session.identity, session.teamId, toAuthDeal(existing))) throw forbidden();
      return { id: existing.id };
    }
  }

  // V98 R01: origem institucional determinada exclusivamente pela chave estável systemKey === 'NINE', nunca pelo nome editável.
  const teamOrigin = team.organization.systemKey === 'NINE' ? 'NINE' : 'EXTERNAL_TEAM';
  if (!session.identity.nineAdmin && cmd.commercialOrigin && cmd.commercialOrigin !== teamOrigin) throw forbidden();
  const origin = cmd.commercialOrigin ?? teamOrigin;

  let ownerPersonId = session.identity.personId;
  if (cmd.ownerPersonId && cmd.ownerPersonId !== session.identity.personId) {
    if (!session.identity.nineAdmin) throw forbidden();
    const targetSeller = await tx.membership.findFirst({
      where: { personId: cmd.ownerPersonId, teamId: team.id, role: 'SELLER', active: true, person: { inEnvironment: true } },
      select: { personId: true },
    });
    if (!targetSeller) {
      throw new Problem(422, 'Selecione um vendedor ativo desta equipe como responsável comercial.');
    }
    ownerPersonId = targetSeller.personId;
  }

  const client = await verifyClientForOwner(tx, session, team.id, ownerPersonId, cmd.clientId);

  const artistIds = [...new Set(cmd.shows.map(s => s.artistId))];
  const artistRows = await tx.artist.findMany({
    where: { id: { in: artistIds }, teams: { some: { team: participant } } },
    include: { teams: { where: { team: participant }, select: { teamId: true } } },
  });
  const artistMap = new Map(artistRows.map(a => [a.id, a]));
  if (artistMap.size !== artistIds.length) throw new Problem(404, 'Selecione apenas artistas disponíveis neste ambiente.');

  // R03: validar escopo papel+artista+ação (commercial.sell) para cada artista.
  for (const artistId of artistIds) {
    if (!canActOnArtist(session.identity, session.teamId, 'commercial.sell', artistId)) {
      throw new Problem(403, 'Você não possui escopo comercial para um dos artistas selecionados.');
    }
  }

  const venueIds = [...new Set(cmd.shows.map(s => s.venueId).filter((v): v is string => Boolean(v)))];
  const venueRows = venueIds.length
    ? await tx.venue.findMany({
        where: { id: { in: venueIds }, team: participant },
        select: { id: true, name: true, city: true, region: true, country: true },
      })
    : [];
  const venueMap = new Map(venueRows.map(v => [v.id, v]));
  if (venueMap.size !== venueIds.length) throw new Problem(404, 'Selecione um local compartilhado disponível.');

  const isPacket = cmd.shows.length > 1;
  const priceMode: DealPriceMode = isPacket ? cmd.priceMode : 'PACKAGE';

  let packageTotalCents: bigint | null = null;
  let packageFeeCents: bigint | null = null;
  let packageLogisticsCents: bigint | null = null;
  let packageComposition: PricingComposition = 'GLOBAL';
  try {
    if (isPacket && priceMode === 'PACKAGE') {
      packageComposition = cmd.packageComposition;
      packageTotalCents = packageComposition === 'GLOBAL' ? parseCents(cmd.packageTotal ?? null, 'Valor do pacote') : null;
      packageFeeCents = parseCents(cmd.packageFee ?? null, 'Cachê do pacote');
      packageLogisticsCents =
        packageComposition === 'FEE' || packageComposition === 'CLIENT_LOGISTICS'
          ? null
          : parseCents(cmd.packageLogistics ?? null, 'Logística do pacote');
    } else if (isPacket && priceMode === 'INDIVIDUAL') {
      // HARM-C02-G1: rejeitar payload contraditório com campos de pacote em modo individual.
      if (cmd.packageTotal || cmd.packageFee || cmd.packageLogistics || cmd.packageComposition !== 'GLOBAL') {
        throw new RangeError(
          'Este acordo usa preço por apresentação. Ajuste os valores individuais ou altere explicitamente para Preço do pacote.',
        );
      }
    }
  } catch (error) {
    domainError(error);
  }

  const inherited = await loadInheritedResponsibilities(tx, artistRows);
  const preparedShows = cmd.shows.map(showInput => {
    const artist = artistMap.get(showInput.artistId)!;
    const artistTeamId = artist.managementTeamId;
    const venue = showInput.venueId ? venueMap.get(showInput.venueId)! : null;
    const schedule = parseSchedule(showInput);
    const quote = parseShowQuote(showInput);
    const cond = parseConditions(showInput.conditions);
    const minCheck = checkMinimumFee(quote, artist.minimumFeeCents);
    const riders = resolveShowRiders(cond, artist);
    return {
      artistId: artist.id,
      artistTeamId,
      ...inherited.get(artist.id)!,
      venueId: venue?.id ?? null,
      title: showInput.title,
      ...schedule,
      city: showInput.city ?? venue?.city ?? null,
      region: showInput.region ?? venue?.region ?? null,
      country: showInput.country ?? venue?.country ?? null,
      ...quote,
      minimumFeeRefCents: artist.minimumFeeCents,
      belowMinimumAcknowledged: minCheck.below,
      ...riders,
      exclusivityActive: cond?.exclusivityActive ?? false,
      exclusivityScope: cond?.exclusivityScope ?? null,
      exclusivityStart: cond?.exclusivityStart ?? null,
      exclusivityEnd: cond?.exclusivityEnd ?? null,
      exclusivityNote: cond?.exclusivityNote ?? null,
      soundcheckActive: cond?.soundcheckActive ?? false,
      soundcheckDate: cond?.soundcheckDate ?? null,
      soundcheckTime: cond?.soundcheckTime ?? null,
      soundcheckNote: cond?.soundcheckNote ?? null,
      rehearsalActive: cond?.rehearsalActive ?? false,
      rehearsalDate: cond?.rehearsalDate ?? null,
      rehearsalTime: cond?.rehearsalTime ?? null,
      rehearsalNote: cond?.rehearsalNote ?? null,
    };
  });

  let resolved;
  try {
    resolved = validatePricingIntegrity({
      priceMode,
      packageComposition,
      packageTotalCents,
      packageFeeCents,
      packageLogisticsCents,
      shows: preparedShows,
    });
  } catch (error) {
    domainError(error);
  }

  const plan = parseInstallmentRows(cmd.installments, resolved.total);

  const created = await tx.deal.create({
    data: {
      requestId: cmd.requestId ?? null,
      teamId: team.id,
      commercialOrigin: origin,
      ownerPersonId,
      createdByPersonId: session.identity.personId,
      clientId: client.id,
      priceMode,
      packageComposition,
      packageTotalCents,
      packageFeeCents,
      packageLogisticsCents,
      terms: cmd.terms ?? null,
      shows: { create: preparedShows },
      installments: {
        create: plan.items.map(item => ({
          position: item.position,
          amountCents: item.amountCents,
          percentUnits: item.percentUnits,
          dueDate: item.dueDate,
        })),
      },
    },
    select: { id: true, shows: { select: { id: true, title: true } } },
  });

  const summary = `Negociação criada · ${created.shows.map(s => s.title).join(' / ')} · ${formatCents(resolved.total)}`;
  await recordRevision(tx, session, created.id, 'deal.created', summary, {
    clientId: client.id,
    clientName: client.name,
    ownerPersonId,
    createdByPersonId: session.identity.personId,
    commercialOrigin: origin,
    priceMode,
    totalCents: serializeBigInt(resolved.total),
    showIds: created.shows.map(s => s.id),
    inheritedResponsibilities: artistRows.map(a => ({ artistId: a.id, revision: a.defaultResponsibilityRevision, ...inherited.get(a.id) })),
  });
  await auditLog(tx, session, {
    teamId: team.id,
    action: cmd.action,
    entity: 'deal',
    entityId: created.id,
    label: created.shows[0]?.title ?? client.name,
    after: {
      clientId: client.id,
      ownerPersonId,
      createdByPersonId: session.identity.personId,
      totalCents: serializeBigInt(resolved.total),
      shows: created.shows.length,
    },
  });

  return { id: created.id };
}

export async function updateDealPricing(tx: Tx, session: Session, cmd: Extract<Command, { action: 'deal.pricing.update' }>) {
  const deal = await loadDealForMutation(tx, cmd.id);
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
  if (deal.revision !== cmd.revision) throw changed();

  const priorResolved = resolveDealTotal(deal);
  const isPacket = deal.shows.length > 1;
  const priceMode: DealPriceMode = isPacket ? cmd.priceMode : 'PACKAGE';

  let packageTotalCents: bigint | null = null;
  let packageFeeCents: bigint | null = null;
  let packageLogisticsCents: bigint | null = null;
  let packageComposition: PricingComposition = 'GLOBAL';
  try {
    if (isPacket && priceMode === 'PACKAGE') {
      packageComposition = cmd.packageComposition;
      packageTotalCents = packageComposition === 'GLOBAL' ? parseCents(cmd.packageTotal ?? null, 'Valor do pacote') : null;
      packageFeeCents = parseCents(cmd.packageFee ?? null, 'Cachê do pacote');
      packageLogisticsCents =
        packageComposition === 'FEE' || packageComposition === 'CLIENT_LOGISTICS'
          ? null
          : parseCents(cmd.packageLogistics ?? null, 'Logística do pacote');
    } else if (isPacket && priceMode === 'INDIVIDUAL') {
      if (cmd.packageTotal || cmd.packageFee || cmd.packageLogistics || cmd.packageComposition !== 'GLOBAL') {
        throw new RangeError(
          'Este acordo usa preço por apresentação. Ajuste os valores individuais ou altere explicitamente para Preço do pacote.',
        );
      }
    }
  } catch (error) {
    domainError(error);
  }

  const nextShows = deal.shows.map(show => {
    const override = cmd.showQuotes?.[show.id];
    if (!override) {
      return {
        id: show.id,
        pricingComposition: show.pricingComposition,
        priceCents: show.priceCents,
        feeCents: show.feeCents,
        logisticsCents: show.logisticsCents,
        minimumFeeCents: show.artist.minimumFeeCents,
      };
    }
    const parsed = parseShowQuote(override);
    return {
      id: show.id,
      ...parsed,
      minimumFeeCents: show.artist.minimumFeeCents,
    };
  });

  // Validar que nenhum showId desconhecido foi enviado em showQuotes
  if (cmd.showQuotes) {
    const knownIds = new Set(deal.shows.map(s => s.id));
    for (const showId of Object.keys(cmd.showQuotes)) {
      if (!knownIds.has(showId)) throw new Problem(404, 'Apresentação informada não pertence a este acordo.');
    }
  }

  let nextResolved;
  try {
    nextResolved = validatePricingIntegrity({
      priceMode,
      packageComposition,
      packageTotalCents,
      packageFeeCents,
      packageLogisticsCents,
      shows: nextShows,
    });
  } catch (error) {
    domainError(error);
  }

  const plan =
    cmd.installments !== undefined
      ? parseInstallmentRows(cmd.installments, nextResolved.total, deal.installments, priorResolved.total)
      : parseInstallmentRows(
          deal.installments.map(item => ({
            source: 'saved' as const,
            amount: item.amountCents !== null ? formatCentsInput(item.amountCents) : null,
            percent: formatPercentUnitsInput(item.percentUnits),
            dueDate: item.dueDate,
          })),
          nextResolved.total,
          deal.installments,
          priorResolved.total,
        );

  // CF04 / COM-FIN-01: detectar impacto material ANTES de qualquer escrita!
  const pkgChanged =
    deal.priceMode !== priceMode ||
    deal.packageComposition !== packageComposition ||
    deal.packageTotalCents !== packageTotalCents ||
    deal.packageFeeCents !== packageFeeCents ||
    deal.packageLogisticsCents !== packageLogisticsCents;
  const changedShowIds = nextShows
    .filter(s => {
      const orig = deal.shows.find(x => x.id === s.id)!;
      return (
        orig.pricingComposition !== s.pricingComposition ||
        orig.priceCents !== s.priceCents ||
        orig.feeCents !== s.feeCents ||
        orig.logisticsCents !== s.logisticsCents
      );
    })
    .map(s => s.id);
  const instCheck =
    cmd.installments !== undefined
      ? await reconcileDealInstallments(tx, deal.id, deal.installments, plan.items, false)
      : { materialChanged: false };
  const affectedShowIds =
    pkgChanged || instCheck.materialChanged ? deal.shows.map(s => s.id) : changedShowIds;
  const summary = `Negociação atualizada · ${formatCents(priorResolved.total)} → ${formatCents(nextResolved.total)}`;

  await guardAndHandleClosureImpact(tx, session, {
    showIds: affectedShowIds,
    materialChanged: affectedShowIds.length > 0,
    reason: summary,
  });

  await tx.deal.update({
    where: { id: deal.id },
    data: {
      priceMode,
      packageComposition,
      packageTotalCents,
      packageFeeCents,
      packageLogisticsCents,
      terms: cmd.terms !== undefined ? cmd.terms : deal.terms,
      revision: { increment: 1 },
    },
  });

  for (const s of nextShows) {
    const orig = deal.shows.find(x => x.id === s.id)!;
    const minCheck = checkMinimumFee(s, s.minimumFeeCents);
    if (
      orig.pricingComposition !== s.pricingComposition ||
      orig.priceCents !== s.priceCents ||
      orig.feeCents !== s.feeCents ||
      orig.logisticsCents !== s.logisticsCents
    ) {
      await tx.show.update({
        where: { id: s.id },
        data: {
          pricingComposition: s.pricingComposition,
          priceCents: s.priceCents,
          feeCents: s.feeCents,
          logisticsCents: s.logisticsCents,
          belowMinimumAcknowledged: minCheck.below,
          revision: { increment: 1 },
        },
      });
    }
  }

  if (cmd.installments !== undefined) {
    await reconcileDealInstallments(tx, deal.id, deal.installments, plan.items, true);
  }

  await recordRevision(tx, session, deal.id, 'deal.pricing.updated', summary, {
    before: {
      priceMode: deal.priceMode,
      totalCents: serializeBigInt(priorResolved.total),
      shows: deal.shows.map(s => ({ id: s.id, mode: s.pricingComposition, valueCents: serializeBigInt(resolveShowValue(s)) })),
    },
    after: {
      priceMode,
      totalCents: serializeBigInt(nextResolved.total),
      shows: nextShows.map(s => ({ id: s.id, mode: s.pricingComposition, valueCents: serializeBigInt(resolveShowValue(s)) })),
      installmentsUpdated: cmd.installments !== undefined,
    },
  });
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'deal',
    entityId: deal.id,
    label: deal.shows[0]?.title ?? deal.client.name,
    before: { totalCents: serializeBigInt(priorResolved.total), priceMode: deal.priceMode },
    after: { totalCents: serializeBigInt(nextResolved.total), priceMode },
  });

  return { id: deal.id };
}

export async function updateDealPartial(tx: Tx, session: Session, cmd: Extract<Command, { action: 'deal.partial.update' }>) {
  const deal = await loadDealForMutation(tx, cmd.id);
  if (deal.revision !== cmd.revision) throw changed();

  let feeCents: bigint | null;
  let logisticsCents: bigint | null;
  try {
    feeCents = parseCents(cmd.fee ?? null, 'Cachê conhecido');
    logisticsCents = parseCents(cmd.logistics ?? null, 'Logística conhecida');
  } catch (error) {
    domainError(error);
  }

  const isPacket = deal.shows.length > 1;
  if (!cmd.showId && isPacket) {
    if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
    if (deal.priceMode !== 'PACKAGE' || deal.packageComposition !== 'GLOBAL') {
      throw new Problem(422, 'A complementação parcial aplica-se apenas a pacotes em valor total.');
    }
    if (deal.packageTotalCents !== null && (feeCents ?? 0n) + (logisticsCents ?? 0n) > deal.packageTotalCents) {
      throw new Problem(422, 'Os componentes conhecidos excedem o valor total combinado do pacote.');
    }
    const pkgPartialChanged = deal.packageFeeCents !== feeCents || deal.packageLogisticsCents !== logisticsCents;
    await guardAndHandleClosureImpact(tx, session, {
      showIds: deal.shows.map(s => s.id),
      materialChanged: pkgPartialChanged,
      reason: 'Composição conhecida do pacote complementada',
    });
    if (!pkgPartialChanged) return { id: deal.id };
    await tx.deal.update({
      where: { id: deal.id },
      data: { packageFeeCents: feeCents, packageLogisticsCents: logisticsCents, revision: { increment: 1 } },
    });
    await recordRevision(tx, session, deal.id, 'deal.partial.updated', 'Composição conhecida do pacote complementada (total preservado)', {
      before: { feeCents: serializeBigInt(deal.packageFeeCents), logisticsCents: serializeBigInt(deal.packageLogisticsCents) },
      after: { feeCents: serializeBigInt(feeCents), logisticsCents: serializeBigInt(logisticsCents) },
    });
    await auditLog(tx, session, {
      teamId: deal.teamId,
      action: cmd.action,
      entity: 'deal',
      entityId: deal.id,
      after: { feeCents: serializeBigInt(feeCents), logisticsCents: serializeBigInt(logisticsCents) },
    });
    return { id: deal.id };
  }

  const targetShow = cmd.showId ? deal.shows.find(s => s.id === cmd.showId) : deal.shows[0];
  if (!targetShow) throw missing();
  if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(deal), targetShow)) throw forbidden();
  if (targetShow.pricingComposition !== 'GLOBAL') {
    throw new Problem(422, 'A complementação parcial aplica-se apenas a composições em valor total.');
  }
  if (targetShow.priceCents !== null && (feeCents ?? 0n) + (logisticsCents ?? 0n) > targetShow.priceCents) {
    throw new Problem(422, 'Os componentes conhecidos excedem o valor negociado desta apresentação.');
  }
  const showPartialChanged = targetShow.feeCents !== feeCents || targetShow.logisticsCents !== logisticsCents;
  await guardAndHandleClosureImpact(tx, session, {
    showIds: [targetShow.id],
    materialChanged: showPartialChanged,
    reason: `Composição conhecida complementada · ${targetShow.artist.name}`,
  });
  if (!showPartialChanged) return { id: deal.id };
  await tx.show.update({
    where: { id: targetShow.id },
    data: { feeCents, logisticsCents, revision: { increment: 1 } },
  });
  await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });
  await recordRevision(
    tx,
    session,
    deal.id,
    'show.partial.updated',
    `Composição conhecida complementada · ${targetShow.artist.name}`,
    {
      before: { feeCents: serializeBigInt(targetShow.feeCents), logisticsCents: serializeBigInt(targetShow.logisticsCents) },
      after: { feeCents: serializeBigInt(feeCents), logisticsCents: serializeBigInt(logisticsCents) },
    },
    targetShow.id,
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: targetShow.id,
    after: { feeCents: serializeBigInt(feeCents), logisticsCents: serializeBigInt(logisticsCents) },
  });
  return { id: deal.id };
}

export async function updateDealPacts(tx: Tx, session: Session, cmd: Extract<Command, { action: 'deal.pacts.update' }>) {
  const deal = await loadDealForMutation(tx, cmd.id);
  if (deal.revision !== cmd.revision) throw changed();
  if (deal.shows.length < 2 || deal.priceMode !== 'PACKAGE') {
    throw new Problem(422, 'Valores individuais pactuados aplicam-se apenas a pacotes com mais de uma apresentação.');
  }

  const nextMap = new Map<string, bigint | null>();
  try {
    for (const [showId, raw] of Object.entries(cmd.values)) {
      const show = deal.shows.find(s => s.id === showId);
      if (!show) throw new Problem(404, 'Apresentação informada não pertence a este acordo.');
      if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(deal), show)) throw forbidden();
      nextMap.set(showId, parseCents(raw ?? null, `Valor pactuado de ${show.artist.name}`));
    }
  } catch (error) {
    domainError(error);
  }

  const pkgTotal = resolveDealTotal(deal).total;
  const sum = deal.shows.reduce((acc, s) => {
    const val = nextMap.has(s.id) ? nextMap.get(s.id)! : resolveShowValue(s);
    return acc + (val ?? 0n);
  }, 0n);
  if (pkgTotal !== null && sum > pkgTotal) {
    throw new Problem(422, 'Os valores individuais pactuados excedem o total acordado do pacote.');
  }

  const changedPactShowIds = deal.shows
    .filter(s => {
      if (!nextMap.has(s.id)) return false;
      const nextVal = nextMap.get(s.id)!;
      return s.pricingComposition !== 'GLOBAL' || s.priceCents !== nextVal;
    })
    .map(s => s.id);
  await guardAndHandleClosureImpact(tx, session, {
    showIds: changedPactShowIds,
    materialChanged: changedPactShowIds.length > 0,
    reason: 'Valores individuais pactuados atualizados no Comercial',
  });
  if (changedPactShowIds.length === 0) return { id: deal.id };

  const diffs: Record<string, string | null> = {};
  for (const s of deal.shows) {
    if (!nextMap.has(s.id)) continue;
    const priceCents = nextMap.get(s.id)!;
    if (s.pricingComposition === 'GLOBAL' && s.priceCents === priceCents) continue;
    await tx.show.update({
      where: { id: s.id },
      data: { pricingComposition: 'GLOBAL', priceCents, revision: { increment: 1 } },
    });
    diffs[s.artist.name] = serializeBigInt(priceCents);
  }
  await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });
  await recordRevision(tx, session, deal.id, 'deal.pacts.updated', 'Valores individuais pactuados atualizados (sem rateio)', {
    values: diffs,
  });
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'deal',
    entityId: deal.id,
    after: { values: diffs },
  });
  return { id: deal.id };
}

export async function updateDealInstallments(tx: Tx, session: Session, cmd: Extract<Command, { action: 'deal.installments.update' }>) {
  const deal = await loadDealForMutation(tx, cmd.id);
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
  if (deal.revision !== cmd.revision) throw changed();

  const priorResolved = resolveDealTotal(deal);
  const isPacket = deal.shows.length > 1;
  let nextTotal = priorResolved.total;

  let jointMutation: { kind: 'pkgTotal' | 'pkgFee' | 'showPrice' | 'showFee'; parsed: bigint | null } | null = null;
  // HARM-C02: ajuste conjunto inline só é permitido quando um único campo representa a composição ativa sem perda.
  if (cmd.jointPackageTotal !== undefined && cmd.jointPackageTotal !== null && cmd.jointPackageTotal !== '') {
    if (!isPacket || deal.priceMode !== 'PACKAGE' || deal.packageComposition === 'BREAKDOWN') {
      throw new Problem(422, 'Revise o valor na edição completa da negociação para preservar a composição ativa.');
    }
    let parsed: bigint | null;
    try {
      parsed = parseCents(cmd.jointPackageTotal, 'Novo valor do pacote');
    } catch (error) {
      domainError(error);
    }
    if (deal.packageComposition === 'GLOBAL') {
      if (parsed !== null && (deal.packageFeeCents ?? 0n) + (deal.packageLogisticsCents ?? 0n) > parsed) {
        throw new Problem(422, 'O novo total fica abaixo dos componentes já conhecidos do pacote.');
      }
      jointMutation = { kind: 'pkgTotal', parsed };
      nextTotal = parsed;
    } else {
      jointMutation = { kind: 'pkgFee', parsed };
      nextTotal = parsed;
    }
  } else if (cmd.jointShowPrice !== undefined && cmd.jointShowPrice !== null && cmd.jointShowPrice !== '') {
    if (isPacket || deal.shows[0].pricingComposition !== 'GLOBAL') {
      throw new Problem(422, 'Revise o valor na edição completa da negociação para preservar a composição ativa.');
    }
    let parsed: bigint | null;
    try {
      parsed = parseCents(cmd.jointShowPrice, 'Novo valor comercial');
    } catch (error) {
      domainError(error);
    }
    if (parsed !== null && (deal.shows[0].feeCents ?? 0n) + (deal.shows[0].logisticsCents ?? 0n) > parsed) {
      throw new Problem(422, 'O novo valor fica abaixo dos componentes já conhecidos.');
    }
    jointMutation = { kind: 'showPrice', parsed };
    nextTotal = parsed;
  } else if (cmd.jointShowFee !== undefined && cmd.jointShowFee !== null && cmd.jointShowFee !== '') {
    if (isPacket || !['FEE', 'CLIENT_LOGISTICS'].includes(deal.shows[0].pricingComposition)) {
      throw new Problem(422, 'Revise o valor na edição completa da negociação para preservar a composição ativa.');
    }
    let parsed: bigint | null;
    try {
      parsed = parseCents(cmd.jointShowFee, 'Novo cachê');
    } catch (error) {
      domainError(error);
    }
    jointMutation = { kind: 'showFee', parsed };
    nextTotal = parsed;
  }

  const plan = parseInstallmentRows(cmd.installments, nextTotal, deal.installments, priorResolved.total);
  const { materialChanged: instChanged } = await reconcileDealInstallments(tx, deal.id, deal.installments, plan.items, false);
  const jointChanged = Boolean(jointMutation && nextTotal !== priorResolved.total);

  // CF04 / COM-FIN-01: guarda ANTES de gravar qualquer alteração de preço conjunto ou parcelas!
  await guardAndHandleClosureImpact(tx, session, {
    showIds: deal.shows.map(s => s.id),
    materialChanged: jointChanged || instChanged,
    reason: jointChanged
      ? `Valor e parcelas atualizados (${formatCents(priorResolved.total)} → ${formatCents(nextTotal)})`
      : 'Parcelas combinadas alteradas no Comercial',
  });
  if (!jointChanged && !instChanged) return { id: deal.id };

  if (jointMutation?.kind === 'pkgTotal') {
    await tx.deal.update({ where: { id: deal.id }, data: { packageTotalCents: jointMutation.parsed } });
  } else if (jointMutation?.kind === 'pkgFee') {
    await tx.deal.update({ where: { id: deal.id }, data: { packageFeeCents: jointMutation.parsed } });
  } else if (jointMutation?.kind === 'showPrice') {
    await tx.show.update({ where: { id: deal.shows[0].id }, data: { priceCents: jointMutation.parsed, revision: { increment: 1 } } });
  } else if (jointMutation?.kind === 'showFee') {
    await tx.show.update({ where: { id: deal.shows[0].id }, data: { feeCents: jointMutation.parsed, revision: { increment: 1 } } });
  }
  await reconcileDealInstallments(tx, deal.id, deal.installments, plan.items, true);
  await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });

  await recordRevision(
    tx,
    session,
    deal.id,
    'deal.installments.updated',
    `Parcelas combinadas atualizadas · ${plan.items.length} parcela(s) · total ${formatCents(plan.sum)}`,
    {
      totalCents: serializeBigInt(nextTotal),
      installmentSumCents: serializeBigInt(plan.sum),
      count: plan.items.length,
    },
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'deal',
    entityId: deal.id,
    after: { totalCents: serializeBigInt(nextTotal), installments: plan.items.length, sumCents: serializeBigInt(plan.sum) },
  });
  return { id: deal.id };
}

export async function replaceDealClient(tx: Tx, session: Session, cmd: Extract<Command, { action: 'deal.client.replace' }>) {
  const deal = await loadDealForMutation(tx, cmd.id);
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
  if (deal.revision !== cmd.revision) throw changed();
  if (deal.clientId === cmd.clientId) return { id: deal.id };

  const nextClient = await verifyClientForOwner(tx, session, deal.teamId, deal.ownerPersonId, cmd.clientId);
  // CF04 / COM-FIN-01: guarda ANTES de atualizar o contratante!
  await guardAndHandleClosureImpact(tx, session, {
    showIds: deal.shows.map(s => s.id),
    materialChanged: true,
    reason: `Contratante alterado: ${deal.client.name} → ${nextClient.name}`,
  });
  await tx.deal.update({
    where: { id: deal.id },
    data: { clientId: nextClient.id, revision: { increment: 1 } },
  });
  await recordRevision(
    tx,
    session,
    deal.id,
    'deal.client.replaced',
    `Cliente substituído: ${deal.client.name} → ${nextClient.name}`,
    {
      before: { clientId: deal.client.id, clientName: deal.client.name },
      after: { clientId: nextClient.id, clientName: nextClient.name },
    },
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'deal',
    entityId: deal.id,
    label: nextClient.name,
    before: { clientId: deal.client.id, name: deal.client.name },
    after: { clientId: nextClient.id, name: nextClient.name },
  });
  return { id: deal.id };
}

export async function includeShowInDeal(tx: Tx, session: Session, cmd: Extract<Command, { action: 'show.include' }>) {
  const deal = await loadDealForMutation(tx, cmd.dealId);
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal))) throw forbidden();
  if (deal.revision !== cmd.dealRevision) throw changed();
  if (!canActOnArtist(session.identity, session.teamId, 'commercial.sell', cmd.show.artistId)) {
    throw new Problem(403, 'Você não possui escopo comercial para o artista selecionado.');
  }

  const artist = await tx.artist.findFirst({
    where: { id: cmd.show.artistId, teams: { some: { team: participant } } },
    include: { teams: { where: { team: participant }, select: { teamId: true } } },
  });
  if (!artist) throw missing();

  const venue = cmd.show.venueId
    ? await tx.venue.findFirst({ where: { id: cmd.show.venueId, team: participant }, select: { id: true, city: true, region: true, country: true } })
    : null;
  if (cmd.show.venueId && !venue) throw missing();

  const schedule = parseSchedule(cmd.show);
  const quote = parseShowQuote(cmd.show);
  const cond = parseConditions(cmd.show.conditions);
  const artistTeamId = artist.managementTeamId;

  // CF04 / COM-FIN-01: incluir novo Show num pacote global compartilhado impacta fechamentos existentes (INDIVIDUAL não afeta irmão fechado!)
  if (deal.priceMode === 'PACKAGE' && deal.shows.length > 0 && (deal.packageTotalCents !== null || deal.packageFeeCents !== null)) {
    await guardAndHandleClosureImpact(tx, session, {
      showIds: deal.shows.map(s => s.id),
      materialChanged: true,
      reason: `Nova apresentação incluída no pacote global (${artist.name} · ${cmd.show.title})`,
    });
  }

  const inherited = (await loadInheritedResponsibilities(tx, [artist])).get(artist.id)!;
  const created = await tx.show.create({
    data: {
      dealId: deal.id,
      artistId: artist.id,
      artistTeamId,
      ...inherited,
      venueId: venue?.id ?? null,
      title: cmd.show.title,
      ...schedule,
      city: cmd.show.city ?? venue?.city ?? null,
      region: cmd.show.region ?? venue?.region ?? null,
      country: cmd.show.country ?? venue?.country ?? null,
      ...quote,
      minimumFeeRefCents: artist.minimumFeeCents,
      belowMinimumAcknowledged: checkMinimumFee(quote, artist.minimumFeeCents).below,
      ...(resolveShowRiders(cond, artist)),
      exclusivityActive: cond?.exclusivityActive ?? false,
      exclusivityScope: cond?.exclusivityScope ?? null,
      exclusivityStart: cond?.exclusivityStart ?? null,
      exclusivityEnd: cond?.exclusivityEnd ?? null,
      exclusivityNote: cond?.exclusivityNote ?? null,
      soundcheckActive: cond?.soundcheckActive ?? false,
      soundcheckDate: cond?.soundcheckDate ?? null,
      soundcheckTime: cond?.soundcheckTime ?? null,
      soundcheckNote: cond?.soundcheckNote ?? null,
      rehearsalActive: cond?.rehearsalActive ?? false,
      rehearsalDate: cond?.rehearsalDate ?? null,
      rehearsalTime: cond?.rehearsalTime ?? null,
      rehearsalNote: cond?.rehearsalNote ?? null,
    },
    select: { id: true, title: true },
  });

  // Se o acordo antes era unitário com preço próprio na 1ª apresentação, promove para INDIVIDUAL preservando valor dela sem inventar rateio.
  if (deal.shows.length === 1 && resolveShowValue(deal.shows[0]) !== null) {
    await tx.deal.update({
      where: { id: deal.id },
      data: { priceMode: 'INDIVIDUAL', packageComposition: 'GLOBAL', packageTotalCents: null, packageFeeCents: null, packageLogisticsCents: null, revision: { increment: 1 } },
    });
  } else {
    await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });
  }

  await recordRevision(
    tx,
    session,
    deal.id,
    'show.included',
    `Apresentação incluída em negociação: ${artist.name} · ${created.title}`,
    { showId: created.id, artistId: artist.id, commercialDate: schedule.commercialDate, inheritedResponsibilities: { revision: artist.defaultResponsibilityRevision, ...inherited } },
    created.id,
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: created.id,
    label: created.title,
    after: { dealId: deal.id, artistId: artist.id, commercialDate: schedule.commercialDate },
  });
  return { id: deal.id, showId: created.id };
}

async function loadShowForMutation(tx: Tx, showId: string) {
  const show = await tx.show.findFirst({
    where: { id: showId, deal: { team: participant } },
    include: {
      artist: { select: { id: true, name: true } },
      deal: {
        include: {
          shows: { select: { id: true, artistId: true, artistTeamId: true } },
        },
      },
    },
  });
  if (!show) throw missing();
  return show;
}

export async function updateShowIdentity(tx: Tx, session: Session, cmd: Extract<Command, { action: 'show.identity.update' }>) {
  const show = await loadShowForMutation(tx, cmd.id);
  if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(show.deal), show)) throw forbidden();
  if (show.revision !== cmd.revision) throw changed();
  if (show.title === cmd.title) return { id: show.dealId };

  await tx.show.update({ where: { id: show.id }, data: { title: cmd.title, revision: { increment: 1 } } });
  await recordRevision(tx, session, show.dealId, 'show.identity.updated', `Nome do evento: ${show.title} → ${cmd.title}`, {
    before: { title: show.title },
    after: { title: cmd.title },
  }, show.id);
  await auditLog(tx, session, {
    teamId: show.deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: show.id,
    label: cmd.title,
    before: { name: show.title },
    after: { name: cmd.title },
  });
  return { id: show.dealId };
}

export async function updateShowSchedule(tx: Tx, session: Session, cmd: Extract<Command, { action: 'show.schedule.update' }>) {
  const show = await loadShowForMutation(tx, cmd.id);
  if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(show.deal), show)) throw forbidden();
  if (show.revision !== cmd.revision) throw changed();
  const effectivePhase = resolveEffectiveShowPhase(show, todaySaoPaulo());
  if (effectivePhase === 'POSTPONED' || effectivePhase === 'EXPIRED') {
    throw new Problem(422, 'Use a ação de reagendamento ou recuperação para definir uma nova data.');
  }

  const next = parseSchedule(cmd);
  if (show.confirmedEvidenceId && !next.commercialDate) {
    throw new Problem(422, 'Preserve uma data para o compromisso confirmado ou registre o adiamento.');
  }
  const slotChanged =
    show.commercialDate !== next.commercialDate ||
    show.clockTime !== next.clockTime ||
    show.overnight !== next.overnight;
  if (show.confirmedEvidenceId && show.phase === 'ACTIVE' && slotChanged) {
    await assertShowsNotUnavailable(tx, [{ ...next, id: show.id, artistId: show.artistId, artistName: show.artist.name }]);
  }
  await guardAndHandleClosureImpact(tx, session, {
    showIds: [show.id],
    materialChanged: slotChanged,
    reason: `Agenda alterada (${formatCivilDate(show.commercialDate)} → ${formatCivilDate(next.commercialDate)})`,
  });
  if (!slotChanged) return { id: show.dealId };

  await tx.show.update({
    where: { id: show.id },
    data: { ...next, revision: { increment: 1 } },
  });
  if (show.confirmedEvidenceId && show.phase === 'ACTIVE') {
    await safeEnqueueCalendarSync(tx, {
      sourceType: 'SHOW',
      sourceId: show.id,
      sourceRevision: show.revision + 1,
      artistId: show.artistId,
      teamId: show.artistTeamId ?? show.deal.teamId,
      operation: 'UPSERT',
      summary: `${show.artist.name} · ${show.title}`,
      eventDate: next.commercialDate,
      clockTime: next.clockTime,
      overnight: next.overnight,
    });
  }
  await recordRevision(
    tx,
    session,
    show.dealId,
    'show.schedule.updated',
    `Data e horário ajustados · ${show.artist.name}: ${formatCivilDate(show.commercialDate)} → ${formatCivilDate(next.commercialDate)}`,
    {
      before: { commercialDate: show.commercialDate, clockTime: show.clockTime, overnight: show.overnight, effectiveDate: show.effectiveDate },
      after: next,
    },
    show.id,
  );
  await auditLog(tx, session, {
    teamId: show.deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: show.id,
    label: show.title,
    before: { commercialDate: show.commercialDate, clockTime: show.clockTime, overnight: show.overnight },
    after: { commercialDate: next.commercialDate, clockTime: next.clockTime, overnight: next.overnight },
  });
  return { id: show.dealId };
}

export async function updateShowLocation(tx: Tx, session: Session, cmd: Extract<Command, { action: 'show.location.update' }>) {
  const show = await loadShowForMutation(tx, cmd.id);
  if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(show.deal), show)) throw forbidden();
  if (show.revision !== cmd.revision) throw changed();

  const venue = cmd.venueId
    ? await tx.venue.findFirst({ where: { id: cmd.venueId, team: participant }, select: { id: true, name: true, city: true, region: true, country: true } })
    : null;
  if (cmd.venueId && !venue) throw missing();

  const city = cmd.city ?? venue?.city ?? null;
  const region = cmd.region ?? venue?.region ?? null;
  const country = cmd.country ?? venue?.country ?? null;
  const contactNameOverride =
    cmd.contactNameOverride !== undefined ? cmd.contactNameOverride : show.contactNameOverride;
  const contactPhoneOverride =
    cmd.contactPhoneOverride !== undefined ? cmd.contactPhoneOverride : show.contactPhoneOverride;
  const addressOverride =
    cmd.addressOverride !== undefined ? cmd.addressOverride : show.addressOverride;
  await tx.show.update({
    where: { id: show.id },
    data: {
      venueId: venue?.id ?? null,
      city,
      region,
      country,
      contactNameOverride,
      contactPhoneOverride,
      addressOverride,
      revision: { increment: 1 },
    },
  });
  await recordRevision(tx, session, show.dealId, 'show.location.updated', `Local atualizado · ${venue?.name ?? city ?? 'A definir'}`, {
    before: {
      venueId: show.venueId,
      city: show.city,
      region: show.region,
      contactNameOverride: show.contactNameOverride,
      contactPhoneOverride: show.contactPhoneOverride,
      addressOverride: show.addressOverride,
    },
    after: {
      venueId: venue?.id ?? null,
      city,
      region,
      contactNameOverride,
      contactPhoneOverride,
      addressOverride,
    },
  }, show.id);
  await auditLog(tx, session, {
    teamId: show.deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: show.id,
    label: show.title,
    after: {
      venueId: venue?.id ?? null,
      city,
      hasLocalOverride: Boolean(contactNameOverride || contactPhoneOverride || addressOverride),
    },
  });
  return { id: show.dealId };
}

export async function updateShowConditions(tx: Tx, session: Session, cmd: Extract<Command, { action: 'show.conditions.update' }>) {
  const show = await loadShowForMutation(tx, cmd.id);
  if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(show.deal), show)) throw forbidden();
  if (show.revision !== cmd.revision) throw changed();

  const parsed = parseConditions(cmd.conditions)!;
  await tx.show.update({
    where: { id: show.id },
    data: { ...parsed, revision: { increment: 1 } },
  });
  await recordRevision(tx, session, show.dealId, 'show.conditions.updated', `Condições especiais revisadas · ${show.artist.name}`, {
    after: parsed,
  }, show.id);
  await auditLog(tx, session, {
    teamId: show.deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: show.id,
    label: show.title,
    after: { riderTitle: parsed.riderTitle, exclusivityActive: parsed.exclusivityActive, soundcheckActive: parsed.soundcheckActive, rehearsalActive: parsed.rehearsalActive },
  });
  return { id: show.dealId };
}

export async function setShowPhase(tx: Tx, session: Session, cmd: Extract<Command, { action: 'show.phase.set' }>) {
  const show = await loadShowForMutation(tx, cmd.id);
  if (!canEditShowLocal(session.identity, session.teamId, toAuthDeal(show.deal), show)) throw forbidden();
  if (show.revision !== cmd.revision) throw changed();

  const today = todaySaoPaulo();
  const effectivePhase = resolveEffectiveShowPhase(show, today);
  const allowedTargets =
    effectivePhase === 'ACTIVE'
      ? ['POSTPONED', 'CANCELED']
      : effectivePhase === 'POSTPONED' || effectivePhase === 'EXPIRED'
        ? ['ACTIVE', 'CANCELED']
        : [];
  if (!allowedTargets.includes(cmd.phase)) {
    throw new Problem(422, 'Esta transição de situação não se aplica ao estado atual da apresentação.');
  }

  let rescheduled: ReturnType<typeof parseSchedule> | null = null;
  if (cmd.phase === 'POSTPONED') {
    await guardAndHandleClosureImpact(tx, session, {
      showIds: [show.id],
      materialChanged: true,
      reason: `Situação comercial alterada para Adiado (${show.artist.name})`,
    });
    await tx.show.update({
      where: { id: show.id },
      data: {
        phase: 'POSTPONED',
        priorCommercialDate: show.commercialDate,
        priorClockTime: show.clockTime,
        priorOvernight: show.overnight,
        commercialDate: null,
        clockTime: null,
        overnight: false,
        effectiveDate: null,
        revision: { increment: 1 },
      },
    });
    await recordRevision(
      tx,
      session,
      show.dealId,
      'show.postponed',
      `Apresentação adiada · ${show.artist.name} (data anterior: ${formatCivilDate(show.commercialDate)})`,
      { priorCommercialDate: show.commercialDate, priorClockTime: show.clockTime, note: cmd.note ?? null },
      show.id,
    );
  } else if (cmd.phase === 'CANCELED') {
    await guardAndHandleClosureImpact(tx, session, {
      showIds: [show.id],
      materialChanged: true,
      reason: `Situação comercial alterada para Cancelado (${show.artist.name})`,
    });
    await tx.show.update({
      where: { id: show.id },
      data: { phase: 'CANCELED', revision: { increment: 1 } },
    });
    await recordRevision(
      tx,
      session,
      show.dealId,
      'show.canceled',
      `Apresentação cancelada · ${show.artist.name} (evidências e histórico preservados)`,
      { commercialDate: show.commercialDate, confirmed: Boolean(show.confirmedEvidenceId), priorPhase: effectivePhase, note: cmd.note ?? null },
      show.id,
    );
  } else {
    const next = parseSchedule(cmd);
    rescheduled = next;
    if (effectivePhase === 'POSTPONED' && show.confirmedEvidenceId && !next.commercialDate) {
      throw new Problem(422, 'Informe a nova data acordada para reagendar o compromisso confirmado.');
    }
    if (effectivePhase === 'EXPIRED' && next.commercialDate && next.commercialDate === show.commercialDate) {
      throw new Problem(422, 'Informe uma nova data ou deixe a data a definir para recuperar a negociação.');
    }
    if (
      effectivePhase === 'EXPIRED' &&
      next.commercialDate &&
      isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: next.commercialDate }, today)
    ) {
      throw new Problem(422, 'A data informada já ultrapassou a carência vigente. Informe uma data atual/futura ou deixe a data a definir.');
    }
    if (effectivePhase === 'POSTPONED' && next.commercialDate && next.commercialDate === show.priorCommercialDate && !cmd.retainPriorDate) {
      throw new Problem(422, 'Para retornar à data anterior, indique que ela foi novamente acordada.');
    }
    if (show.confirmedEvidenceId && next.commercialDate) {
      await assertShowsNotUnavailable(tx, [{ ...next, id: show.id, artistId: show.artistId, artistName: show.artist.name }]);
    }
    await guardAndHandleClosureImpact(tx, session, {
      showIds: [show.id],
      materialChanged: true,
      reason: `Apresentação retornou para Ativa (${show.artist.name}: ${formatCivilDate(show.priorCommercialDate ?? show.commercialDate)} → ${formatCivilDate(next.commercialDate)})`,
    });
    await tx.show.update({
      where: { id: show.id },
      data: {
        phase: 'ACTIVE',
        ...next,
        revision: { increment: 1 },
      },
    });
    const label = effectivePhase === 'EXPIRED' ? 'Negociação recuperada' : 'Apresentação reagendada';
    await recordRevision(
      tx,
      session,
      show.dealId,
      effectivePhase === 'EXPIRED' ? 'show.recovered' : 'show.rescheduled',
      `${label} · ${show.artist.name}: ${formatCivilDate(show.priorCommercialDate ?? show.commercialDate)} → ${formatCivilDate(next.commercialDate)}`,
      { priorPhase: effectivePhase, after: next, note: cmd.note ?? null },
      show.id,
    );
  }

  await auditLog(tx, session, {
    teamId: show.deal.teamId,
    action: cmd.action,
    entity: 'show',
    entityId: show.id,
    label: show.title,
    before: { phase: effectivePhase, commercialDate: show.commercialDate },
    after: { phase: cmd.phase, commercialDate: cmd.commercialDate ?? null },
    reason: cmd.note ?? null,
  });
  if (show.confirmedEvidenceId) {
    const isCancel = cmd.phase === 'CANCELED' || cmd.phase === 'POSTPONED';
    await safeEnqueueCalendarSync(tx, {
      sourceType: 'SHOW',
      sourceId: show.id,
      sourceRevision: show.revision + 1,
      artistId: show.artistId,
      teamId: show.artistTeamId ?? show.deal.teamId,
      operation: isCancel ? 'CANCEL' : 'UPSERT',
      summary: `${show.artist.name} · ${show.title}`,
      eventDate: isCancel ? show.commercialDate : (rescheduled?.commercialDate ?? show.commercialDate),
      clockTime: isCancel ? show.clockTime : (rescheduled?.clockTime ?? show.clockTime),
      overnight: isCancel ? show.overnight : (rescheduled?.overnight ?? show.overnight),
    });
  }
  return { id: show.dealId };
}

export async function recordSignalEvidence(tx: Tx, session: Session, cmd: Extract<Command, { action: 'evidence.signal.record' }>) {
  const deal = await loadDealForMutation(tx, cmd.dealId);
  const existing = await tx.commercialEvidence.findUnique({ where: { requestId: cmd.requestId }, include: { scopes: true } });
  if (existing) {
    if (existing.dealId !== deal.id || !canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal), existing.scopes.map(s => s.showId))) {
      throw forbidden();
    }
    return { id: deal.id, evidenceId: existing.id };
  }

  const uniqueShowIds = [...new Set(cmd.showIds)];
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal), uniqueShowIds)) throw forbidden();
  if (deal.revision !== cmd.dealRevision) throw changed();

  let amountCents: bigint | null;
  let paidAt: string | null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor do sinal');
    paidAt = parseCivilDate(cmd.paidAt, 'Data do pagamento');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n || !paidAt) {
    throw new Problem(422, 'Informe o valor positivo e a data do pagamento ocorrido.');
  }

  const today = todaySaoPaulo();
  const targetShows = deal.shows.filter(s => uniqueShowIds.includes(s.id));
  const historical = Boolean(cmd.historical);
  if (targetShows.length !== uniqueShowIds.length) {
    throw new Problem(422, 'Selecione apenas apresentações elegíveis abrangidas pelo sinal.');
  }
  if (!historical && targetShows.some(s => resolveEffectiveShowPhase(s, today) === 'EXPIRED')) {
    throw new Problem(409, 'Esta negociação encerrou após a carência de 7 dias da data comercial. Recupere-a com nova data ou registre o fato tardio.');
  }
  const eligible = (s: typeof targetShows[number]) => {
    const eff = resolveEffectiveShowPhase(s, today);
    return historical ? eff === 'EXPIRED' && !s.confirmedEvidenceId : eff === 'ACTIVE';
  };
  if (targetShows.some(s => !eligible(s))) {
    throw new Problem(422, 'Selecione apenas apresentações elegíveis abrangidas pelo sinal.');
  }
  const newlyConfirmed = targetShows.filter(s => !s.confirmedEvidenceId);
  if (newlyConfirmed.length === 0) {
    throw new Problem(422, 'Este fluxo registra sinal para confirmar ao menos uma apresentação ainda em negociação.');
  }
  const undated = newlyConfirmed.find(s => !s.commercialDate);
  if (undated) {
    throw new Problem(422, `Informe a data comercial de ${undated.title} antes de confirmar.`);
  }
  if (!historical) {
    await assertShowsNotUnavailable(
      tx,
      newlyConfirmed.map(s => ({ ...s, artistName: s.artist.name })),
    );
  }
  await guardAndHandleClosureImpact(tx, session, {
    showIds: uniqueShowIds,
    materialChanged: true,
    reason: `Novo sinal informado (${formatCents(amountCents)} em ${formatCivilDate(paidAt)})`,
  });

  if (cmd.documentId) {
    const doc = await tx.privateDocument.findFirst({
      where: { id: cmd.documentId, dealId: deal.id, kind: 'SIGNAL_PROOF' },
      select: { id: true },
    });
    if (!doc) throw new Problem(404, 'Comprovante informado não pertence a este acordo.');
  }

  const now = new Date();
  const evidence = await tx.commercialEvidence.create({
    data: {
      dealId: deal.id,
      requestId: cmd.requestId,
      type: 'SIGNAL',
      amountCents,
      paidAt,
      checkStatus: 'PENDING',
      documentId: cmd.documentId ?? null,
      signedDeclared: false,
      clientIdAtRecord: deal.client.id,
      clientNameAtRecord: deal.client.name,
      note: cmd.note ?? null,
      historical,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
      recordedAt: now,
      scopes: {
        create: targetShows.map(s => ({
          showId: s.id,
          isOriginal: true,
          addedByPersonId: session.identity.personId,
          addedAt: now,
          requestId: cmd.requestId,
        })),
      },
    },
    select: { id: true },
  });

  for (const show of targetShows) {
    await tx.show.update({
      where: { id: show.id },
      data: {
        ...(show.confirmedEvidenceId ? {} : { confirmedEvidenceId: evidence.id, confirmedAt: now, confirmedCivilDate: todaySaoPaulo(now) }),
        ...(historical ? { phase: 'HISTORICAL' } : {}),
        revision: { increment: 1 },
      },
    });
  }
  await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });

  await recordRevision(
    tx,
    session,
    deal.id,
    'evidence.signal.recorded',
    `Sinal informado · ${formatCents(amountCents)} em ${formatCivilDate(paidAt)} (${targetShows.map(s => s.artist.name).join(' · ')}) · conferência financeira pendente`,
    {
      evidenceId: evidence.id,
      amountCents: serializeBigInt(amountCents),
      paidAt,
      scope: uniqueShowIds,
      clientAtRecord: { id: deal.client.id, name: deal.client.name },
      documentId: cmd.documentId ?? null,
    },
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'evidence',
    entityId: evidence.id,
    label: deal.shows[0]?.title ?? deal.client.name,
    after: { dealId: deal.id, type: 'SIGNAL', amountCents: serializeBigInt(amountCents), paidAt, scope: uniqueShowIds },
  });
  if (!historical) {
    for (const s of newlyConfirmed) {
      await safeEnqueueCalendarSync(tx, {
        sourceType: 'SHOW',
        sourceId: s.id,
        sourceRevision: s.revision + 1,
        artistId: s.artistId,
        teamId: s.artistTeamId ?? deal.teamId,
        operation: 'UPSERT',
        summary: `${s.artist.name} · ${s.title}`,
        eventDate: s.commercialDate,
        clockTime: s.clockTime,
        overnight: s.overnight,
      });
    }
  }
  return { id: deal.id, evidenceId: evidence.id };
}

export async function extendSignalEvidence(tx: Tx, session: Session, cmd: Extract<Command, { action: 'evidence.signal.extend' }>) {
  const deal = await loadDealForMutation(tx, cmd.dealId);
  const evidence = deal.evidences.find(e => e.id === cmd.evidenceId && e.type === 'SIGNAL');
  if (!evidence) throw missing();

  // Idempotência por requestId
  const existingReplay = evidence.scopes.filter(s => s.requestId === cmd.requestId && !s.isOriginal);
  if (existingReplay.length > 0) {
    if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal), existingReplay.map(s => s.showId))) {
      throw forbidden();
    }
    return { id: deal.id, evidenceId: evidence.id };
  }

  const existingIds = evidence.scopes.map(s => s.showId);
  const addIds = [...new Set(cmd.showIds)];
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal), [...existingIds, ...addIds])) {
    throw forbidden();
  }
  if (deal.revision !== cmd.dealRevision) throw changed();
  if (evidence.historical || evidence.clientIdAtRecord !== deal.clientId) {
    throw new Problem(422, 'Este sinal não é elegível para ampliação automática neste cliente ou situação.');
  }

  const today = todaySaoPaulo();
  const targets = deal.shows.filter(s => addIds.includes(s.id));
  if (
    targets.length !== addIds.length ||
    targets.some(s => resolveEffectiveShowPhase(s, today) !== 'ACTIVE' || s.confirmedEvidenceId !== null || existingIds.includes(s.id))
  ) {
    throw new Problem(422, 'Selecione apenas apresentações ativas em negociação ainda fora da abrangência deste sinal.');
  }
  const undated = targets.find(s => !s.commercialDate);
  if (undated) throw new Problem(422, `Informe a data comercial de ${undated.title} antes de confirmar.`);

  await assertShowsNotUnavailable(tx, targets.map(s => ({ ...s, artistName: s.artist.name })));
  await guardAndHandleClosureImpact(tx, session, {
    showIds: existingIds,
    materialChanged: true,
    reason: `Abrangência do sinal ampliada para incluir ${targets.map(s => s.artist.name).join(' · ')}`,
  });

  const now = new Date();
  await tx.evidenceScope.createMany({
    data: targets.map(s => ({
      evidenceId: evidence.id,
      showId: s.id,
      isOriginal: false,
      addedByPersonId: session.identity.personId,
      addedAt: now,
      requestId: cmd.requestId,
    })),
  });
  for (const show of targets) {
    await tx.show.update({
      where: { id: show.id },
      data: { confirmedEvidenceId: evidence.id, confirmedAt: now, confirmedCivilDate: todaySaoPaulo(now), revision: { increment: 1 } },
    });
  }
  await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });

  await recordRevision(
    tx,
    session,
    deal.id,
    'evidence.signal.extended',
    `Abrangência do sinal ampliada sem duplicar valor · ${targets.map(s => s.artist.name).join(' · ')}`,
    {
      evidenceId: evidence.id,
      beforeScope: existingIds,
      addedScope: addIds,
    },
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'evidence',
    entityId: evidence.id,
    after: { dealId: deal.id, addedScope: addIds },
  });
  for (const s of targets) {
    await safeEnqueueCalendarSync(tx, {
      sourceType: 'SHOW',
      sourceId: s.id,
      sourceRevision: s.revision + 1,
      artistId: s.artistId,
      teamId: s.artistTeamId ?? deal.teamId,
      operation: 'UPSERT',
      summary: `${s.artist.name} · ${s.title}`,
      eventDate: s.commercialDate,
      clockTime: s.clockTime,
      overnight: s.overnight,
    });
  }
  return { id: deal.id, evidenceId: evidence.id };
}

export async function recordContractEvidence(tx: Tx, session: Session, cmd: Extract<Command, { action: 'evidence.contract.record' }>) {
  const deal = await loadDealForMutation(tx, cmd.dealId);
  const existing = await tx.commercialEvidence.findUnique({ where: { requestId: cmd.requestId }, include: { scopes: true } });
  if (existing) {
    if (existing.dealId !== deal.id || !canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal), existing.scopes.map(s => s.showId))) {
      throw forbidden();
    }
    return { id: deal.id, evidenceId: existing.id };
  }

  const uniqueShowIds = [...new Set(cmd.showIds)];
  if (!canManageAgreementScope(session.identity, session.teamId, toAuthDeal(deal), uniqueShowIds)) throw forbidden();
  if (deal.revision !== cmd.dealRevision) throw changed();

  const doc = await tx.privateDocument.findFirst({
    where: { id: cmd.documentId, dealId: deal.id, kind: 'CONTRACT_SIGNED' },
    select: { id: true, originalName: true, sha256: true, version: true },
  });
  if (!doc) {
    throw new Problem(422, 'Anexe um documento assinado válido vinculado a este acordo antes de confirmar por contrato.');
  }

  const today = todaySaoPaulo();
  const targetShows = deal.shows.filter(s => uniqueShowIds.includes(s.id));
  const historical = Boolean(cmd.historical);
  if (targetShows.length !== uniqueShowIds.length) {
    throw new Problem(422, 'Selecione apenas apresentações ativas abrangidas pelo contrato assinado.');
  }
  if (!historical && targetShows.some(s => resolveEffectiveShowPhase(s, today) === 'EXPIRED')) {
    throw new Problem(409, 'Esta negociação encerrou após a carência de 7 dias da data comercial. Recupere-a com nova data ou registre o fato tardio.');
  }
  const eligible = (s: typeof targetShows[number]) => {
    const eff = resolveEffectiveShowPhase(s, today);
    return historical ? eff === 'EXPIRED' && !s.confirmedEvidenceId : eff === 'ACTIVE';
  };
  if (targetShows.some(s => !eligible(s))) {
    throw new Problem(422, 'Selecione apenas apresentações ativas abrangidas pelo contrato assinado.');
  }

  const newlyConfirmed = targetShows.filter(s => !s.confirmedEvidenceId);
  const undated = newlyConfirmed.find(s => !s.commercialDate);
  if (undated) throw new Problem(422, `Informe a data comercial de ${undated.title} antes de confirmar.`);

  if (!historical && newlyConfirmed.length > 0) {
    await assertShowsNotUnavailable(tx, newlyConfirmed.map(s => ({ ...s, artistName: s.artist.name })));
  }

  const now = new Date();
  const evidence = await tx.commercialEvidence.create({
    data: {
      dealId: deal.id,
      requestId: cmd.requestId,
      type: 'CONTRACT',
      amountCents: null,
      paidAt: null,
      checkStatus: null,
      documentId: doc.id,
      signedDeclared: true,
      clientIdAtRecord: deal.client.id,
      clientNameAtRecord: deal.client.name,
      note: cmd.note ?? null,
      historical,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
      recordedAt: now,
      scopes: {
        create: targetShows.map(s => ({
          showId: s.id,
          isOriginal: true,
          addedByPersonId: session.identity.personId,
          addedAt: now,
          requestId: cmd.requestId,
        })),
      },
    },
    select: { id: true },
  });

  // S25: se apresentação já foi confirmada por sinal, mantém confirmedEvidenceId original sem reconfirmar nem criar nova venda!
  for (const show of targetShows) {
    if (!show.confirmedEvidenceId || historical) {
      await tx.show.update({
        where: { id: show.id },
        data: {
          ...(show.confirmedEvidenceId ? {} : { confirmedEvidenceId: evidence.id, confirmedAt: now, confirmedCivilDate: todaySaoPaulo(now) }),
          ...(historical ? { phase: 'HISTORICAL' } : {}),
          revision: { increment: 1 },
        },
      });
    }
  }
  await tx.deal.update({ where: { id: deal.id }, data: { revision: { increment: 1 } } });

  await recordRevision(
    tx,
    session,
    deal.id,
    'evidence.contract.recorded',
    `Contrato assinado anexado · ${doc.originalName} (v${doc.version}) · ${targetShows.map(s => s.artist.name).join(' · ')}`,
    {
      evidenceId: evidence.id,
      documentId: doc.id,
      documentName: doc.originalName,
      documentVersion: doc.version,
      sha256: doc.sha256,
      scope: uniqueShowIds,
      newlyConfirmedIds: newlyConfirmed.map(s => s.id),
    },
  );
  await auditLog(tx, session, {
    teamId: deal.teamId,
    action: cmd.action,
    entity: 'evidence',
    entityId: evidence.id,
    label: doc.originalName,
    after: { dealId: deal.id, type: 'CONTRACT', documentId: doc.id, scope: uniqueShowIds },
  });
  if (!historical) {
    for (const s of newlyConfirmed) {
      await safeEnqueueCalendarSync(tx, {
        sourceType: 'SHOW',
        sourceId: s.id,
        sourceRevision: s.revision + 1,
        artistId: s.artistId,
        teamId: s.artistTeamId ?? deal.teamId,
        operation: 'UPSERT',
        summary: `${s.artist.name} · ${s.title}`,
        eventDate: s.commercialDate,
        clockTime: s.clockTime,
        overnight: s.overnight,
      });
    }
  }
  return { id: deal.id, evidenceId: evidence.id };
}

export async function createUnavailability(tx: Tx, session: Session, cmd: Extract<Command, { action: 'unavailability.create' }>) {
  const artist = await tx.artist.findFirst({
    where: { id: cmd.artistId, teams: { some: { team: participant } } },
    include: { teams: { where: { team: participant }, select: { teamId: true } } },
  });
  if (!artist) throw missing();
  if (!canManageUnavailability(session.identity, session.teamId, artist.id, artist.personId)) {
    throw new Problem(403, 'Somente o próprio Artista ou ADMIN Nine podem declarar indisponibilidade.');
  }

  let date: string | null;
  try {
    date = parseCivilDate(cmd.date, 'Data da indisponibilidade');
  } catch (error) {
    domainError(error);
  }
  if (!date) throw new Problem(422, 'Informe a data da indisponibilidade.');

  const duplicate = await tx.artistUnavailability.findFirst({
    where: { artistId: artist.id, date, active: true },
    select: { id: true },
  });
  if (duplicate) {
    throw new Problem(409, `Já existe indisponibilidade ativa para ${artist.name} em ${formatCivilDate(date)}.`);
  }

  // D01-DISPONIBILIDADE (V54): a data comercial governa o bloqueio diário.
  // Nunca cancelar ou adiar Show confirmado automaticamente; show confirmado de sexta D+1 não impede bloquear sábado!
  const confirmedConflict = await tx.show.findFirst({
    where: {
      artistId: artist.id,
      phase: 'ACTIVE',
      confirmedEvidenceId: { not: null },
      commercialDate: date,
    },
    select: { id: true, title: true },
  });
  if (confirmedConflict) {
    throw new Problem(
      409,
      `Já existe Show confirmado (${confirmedConflict.title}) em ${formatCivilDate(date)}. Trate o compromisso antes de bloquear a data.`,
    );
  }

  const created = await tx.artistUnavailability.create({
    data: {
      artistId: artist.id,
      date,
      reason: cmd.reason,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true },
  });
  await auditLog(tx, session, {
    teamId: session.teamId ?? artist.managementTeamId,
    action: cmd.action,
    entity: 'unavailability',
    entityId: created.id,
    label: `${artist.name} · ${formatCivilDate(date)}`,
    after: { artistId: artist.id, date },
    reason: cmd.reason,
  });
  await safeEnqueueCalendarSync(tx, {
    sourceType: 'UNAVAILABILITY',
    sourceId: created.id,
    sourceRevision: 0,
    artistId: artist.id,
    teamId: session.teamId ?? artist.managementTeamId,
    operation: 'UPSERT',
    summary: `Indisponibilidade · ${artist.name}`,
    eventDate: date,
    clockTime: null,
    overnight: false,
  });
  return { id: created.id };
}

export async function removeUnavailability(tx: Tx, session: Session, cmd: Extract<Command, { action: 'unavailability.remove' }>) {
  const entry = await tx.artistUnavailability.findFirst({
    where: { id: cmd.id, active: true, artist: { teams: { some: { team: participant } } } },
    include: { artist: { select: { id: true, name: true, personId: true } } },
  });
  if (!entry) throw missing();
  if (!canManageUnavailability(session.identity, session.teamId, entry.artist.id, entry.artist.personId)) {
    throw new Problem(403, 'Somente o próprio Artista ou ADMIN Nine podem remover esta indisponibilidade.');
  }
  if (entry.revision !== cmd.revision) throw changed();

  await tx.artistUnavailability.update({
    where: { id: entry.id },
    data: {
      active: false,
      removedByAccountId: session.accountId,
      removedAt: new Date(),
      removalReason: cmd.reason ?? null,
      revision: { increment: 1 },
    },
  });
  await auditLog(tx, session, {
    action: cmd.action,
    entity: 'unavailability',
    entityId: entry.id,
    label: `${entry.artist.name} · ${formatCivilDate(entry.date)}`,
    before: { active: true, date: entry.date },
    after: { active: false, date: entry.date },
    reason: cmd.reason ?? null,
  });
  await safeEnqueueCalendarSync(tx, {
    sourceType: 'UNAVAILABILITY',
    sourceId: entry.id,
    sourceRevision: entry.revision + 1,
    artistId: entry.artistId,
    teamId: session.teamId,
    operation: 'CANCEL',
    summary: `Indisponibilidade removida · ${entry.artist.name}`,
    eventDate: entry.date,
    clockTime: null,
    overnight: false,
  });
  return { id: entry.id };
}

export async function updateArtistCommercial(tx: Tx, session: Session, cmd: Extract<Command, { action: 'artist.commercial.update' }>) {
  const artist = await tx.artist.findFirst({
    where: { id: cmd.id, teams: { some: { team: participant } } },
    select: {
      id: true,
      name: true,
      minimumFeeCents: true,
      defaultRiderTitle: true,
      defaultRiderText: true,
      defaultRiderRevision: true,
      defaultHospitalityRiderTitle: true,
      defaultHospitalityRiderText: true,
      defaultHospitalityRiderRevision: true,
    },
  });
  if (!artist) throw missing();
  if (!canActOnArtist(session.identity, session.teamId, 'artist.commercial.edit', artist.id)) {
    throw forbidden();
  }

  let minimumFeeCents: bigint | null = artist.minimumFeeCents;
  if (cmd.minimumFee !== undefined) {
    try {
      minimumFeeCents = parseCents(cmd.minimumFee ?? null, 'Cachê mínimo');
    } catch (error) {
      domainError(error);
    }
  }

  const nextRiderTitle = cmd.defaultRiderTitle !== undefined ? (cmd.defaultRiderTitle ?? null) : artist.defaultRiderTitle;
  const nextRiderText = cmd.defaultRiderText !== undefined ? (cmd.defaultRiderText ?? null) : artist.defaultRiderText;
  const riderChanged = nextRiderTitle !== artist.defaultRiderTitle || nextRiderText !== artist.defaultRiderText;

  const nextHospTitle =
    cmd.defaultHospitalityRiderTitle !== undefined ? (cmd.defaultHospitalityRiderTitle ?? null) : artist.defaultHospitalityRiderTitle;
  const nextHospText =
    cmd.defaultHospitalityRiderText !== undefined ? (cmd.defaultHospitalityRiderText ?? null) : artist.defaultHospitalityRiderText;
  const hospChanged = nextHospTitle !== artist.defaultHospitalityRiderTitle || nextHospText !== artist.defaultHospitalityRiderText;

  await tx.artist.update({
    where: { id: artist.id },
    data: {
      minimumFeeCents,
      defaultRiderTitle: nextRiderTitle,
      defaultRiderText: nextRiderText,
      ...(riderChanged ? { defaultRiderRevision: { increment: 1 } } : {}),
      defaultHospitalityRiderTitle: nextHospTitle,
      defaultHospitalityRiderText: nextHospText,
      ...(hospChanged ? { defaultHospitalityRiderRevision: { increment: 1 } } : {}),
    },
  });
  await auditLog(tx, session, {
    action: cmd.action,
    entity: 'artist',
    entityId: artist.id,
    label: artist.name,
    before: {
      minimumFeeCents: serializeBigInt(artist.minimumFeeCents),
      defaultRiderTitle: artist.defaultRiderTitle,
      defaultHospitalityRiderTitle: artist.defaultHospitalityRiderTitle,
    },
    after: {
      minimumFeeCents: serializeBigInt(minimumFeeCents),
      defaultRiderTitle: nextRiderTitle,
      defaultHospitalityRiderTitle: nextHospTitle,
    },
  });
  return { id: artist.id };
}

// ============================================================================
// Leitores (executados em readAs com RepeatableRead; zero writes em leitura)
// ============================================================================

async function loadRadarPool(tx: Tx, artistIds: readonly string[], today: string): Promise<RadarCandidate[]> {
  if (!artistIds.length) return [];
  const rows = await tx.show.findMany({
    where: {
      artistId: { in: [...artistIds] },
      phase: 'ACTIVE',
      commercialDate: { not: null },
      deal: { team: participant },
    },
    select: {
      id: true,
      artistId: true,
      title: true,
      commercialDate: true,
      clockTime: true,
      overnight: true,
      effectiveDate: true,
      durationMinutes: true,
      city: true,
      phase: true,
      confirmedEvidenceId: true,
    },
  });
  return rows
    .filter(row => resolveEffectiveShowPhase(row, today) === 'ACTIVE')
    .map(row => ({
      ...row,
      confirmed: row.confirmedEvidenceId !== null,
    }));
}

export async function listAgenda(
  tx: Tx,
  session: Session,
  filters: { artistId?: string; status?: string; month?: string; dashboard?: boolean } = {},
) {
  if (!canAct(session.identity, session.teamId, 'agenda.read')) throw forbidden();
  const isArtistOnly = !session.identity.nineAdmin && session.roles.every(r => r === 'ARTIST');

  const rawShows = await tx.show.findMany({
    where: {
      deal: { team: participant },
      ...(filters.artistId ? { artistId: filters.artistId } : {}),
    },
    include: {
      artist: { select: { id: true, name: true, personId: true } },
      venue: { select: { id: true, name: true, city: true, region: true } },
      deal: {
        select: {
          id: true,
          teamId: true,
          commercialOrigin: true,
          ownerPersonId: true,
          createdByPersonId: true,
          owner: { select: { name: true } },
        },
      },
    },
    orderBy: [{ commercialDate: 'asc' }, { overnight: 'asc' }, { clockTime: 'asc' }, { id: 'asc' }],
  });

  const today = todaySaoPaulo();
  const visible = rawShows.filter(show => canSeeAgendaShow(session.identity, session.teamId, show.deal.teamId, show));
  const artistIds = [...new Set(visible.map(s => s.artistId))];
  const [radarPool, unavailRows] = await Promise.all([
    filters.dashboard ? [] : loadRadarPool(tx, artistIds, today),
    tx.artistUnavailability.findMany({
      where: {
        active: true,
        artist: { teams: { some: { team: participant } } },
        ...(filters.artistId ? { artistId: filters.artistId } : {}),
      },
      include: { artist: { select: { id: true, name: true, personId: true, teams: { select: { teamId: true } } } } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    }),
  ]);

  const allowedAgendaArtists = session.identity.nineAdmin ? null : new Set(artistsForAction(session.identity, session.teamId, 'agenda.read'));
  const visibleBlocks = unavailRows
    .filter(b => {
      if (session.identity.nineAdmin) {
        return !session.teamId || b.artist.teams.some(t => t.teamId === session.teamId);
      }
      return allowedAgendaArtists?.has(b.artistId) ?? false;
    })
    .map(b => {
      const canSeeReason = session.identity.nineAdmin || b.artist.personId === session.identity.personId;
      return {
        id: b.id,
        artistId: b.artistId,
        artistName: b.artist.name,
        date: b.date,
        reason: canSeeReason ? b.reason : null,
        canRemove: canManageUnavailability(session.identity, session.teamId, b.artistId, b.artist.personId),
        revision: b.revision,
      };
    });

  const items = visible
    .map(show => {
      const authDeal = show.deal;
      const canOpenCommercial = canReadShowCommercial(session.identity, session.teamId, authDeal, show);
      const isOwnArtist = show.artist.personId === session.identity.personId;
      const confirmed = show.confirmedEvidenceId !== null;
      const effectivePhase = resolveEffectiveShowPhase(show, today);
      const statusKey =
        effectivePhase !== 'ACTIVE'
          ? effectivePhase
          : confirmed
            ? 'CONFIRMED'
            : 'NEGOTIATION';
      const radarAlerts = computeScheduleRadar(
        {
          id: show.id,
          artistId: show.artistId,
          title: show.title,
          commercialDate: show.commercialDate,
          clockTime: show.clockTime,
          overnight: show.overnight,
          effectiveDate: show.effectiveDate,
          durationMinutes: show.durationMinutes,
          city: show.city ?? show.venue?.city ?? null,
          phase: effectivePhase,
          confirmed,
        },
        radarPool,
      );
      const unavail = evaluateUnavailability(show, unavailRows);
      const ownFeeCents =
        (canOpenCommercial || (isOwnArtist && confirmed))
          ? serializeBigInt(show.pricingComposition === 'GLOBAL' ? show.priceCents : show.feeCents)
          : null;
      const canOpenProduction = canOpenShowProduction(
        session.identity,
        session.teamId,
        toProductionAuthShow(
          {
            ...show,
            deal: { teamId: show.deal.teamId },
            artist: { personId: show.artist.personId },
          },
          today,
        ),
      );
      return {
        id: show.id,
        dealId: show.dealId,
        artistId: show.artistId,
        artistName: show.artist.name,
        title: show.title,
        commercialDate: show.commercialDate,
        clockTime: show.clockTime,
        overnight: show.overnight,
        effectiveDate: show.effectiveDate,
        durationMinutes: show.durationMinutes,
        venueName: show.venue?.name ?? null,
        city: show.city ?? show.venue?.city ?? null,
        region: show.region ?? show.venue?.region ?? null,
        phase: effectivePhase,
        confirmed,
        statusKey,
        ownerName: show.deal.owner.name,
        canOpenCommercial,
        canOpenProduction,
        ownFeeCents,
        radarCount: radarAlerts.length,
        radarAlerts: radarAlerts.map(a => ({
          otherTitle: a.otherTitle,
          otherCommercialDate: a.otherCommercialDate,
          otherEffectiveDate: a.otherEffectiveDate,
          otherClockTime: a.otherClockTime,
          otherOvernight: a.otherOvernight,
          otherConfirmed: a.otherConfirmed,
          kind: a.kind,
          differentCity: a.differentCity,
        })),
        unavailableWarning: Boolean(unavail),
        unavailableDefinite: Boolean(unavail?.definite),
        unavailableLogisticsNotice: Boolean(unavail?.logisticsNotice),
        isArtistOnly,
      };
    })
    .filter(item => !filters.status || item.statusKey === filters.status);

  const manageableArtists = await tx.artist.findMany({
    where: { teams: { some: { team: { ...participant, ...(session.teamId ? { id: session.teamId } : {}) } } } },
    select: { id: true, name: true, personId: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });

  return {
    items,
    unavailabilities: visibleBlocks,
    artists: manageableArtists
      .filter(a => session.identity.nineAdmin || (allowedAgendaArtists?.has(a.id) ?? false))
      .map(a => ({
        id: a.id,
        name: a.name,
        canDeclareUnavailability: canManageUnavailability(session.identity, session.teamId, a.id, a.personId),
      })),
  };
}

export async function listDeals(
  tx: Tx,
  session: Session,
  filters: { q?: string; status?: string; artistId?: string; ownerId?: string; month?: string } = {},
) {
  if (!canAct(session.identity, session.teamId, 'commercial.read')) throw forbidden();
  const deals = await tx.deal.findMany({
    where: {
      team: participant,
      ...(session.teamId ? { OR: [{ teamId: session.teamId }, { shows: { some: { artistTeamId: session.teamId } } }] } : {}),
    },
    include: {
      team: { select: { id: true, name: true } },
      client: { select: { id: true, name: true, city: true } },
      owner: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      shows: {
        orderBy: [{ commercialDate: 'asc' }, { createdAt: 'asc' }],
        include: {
          artist: { select: { id: true, name: true } },
          venue: { select: { id: true, name: true, city: true, region: true } },
        },
      },
      evidences: { select: { id: true, type: true, scopes: { select: { showId: true } } } },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  });

  const today = todaySaoPaulo();
  const needle = (filters.q ?? '').trim().toLowerCase();
  const visible = deals
    .filter(deal => canReadDeal(session.identity, session.teamId, toAuthDeal(deal)))
    .map(deal => {
      const authDeal = toAuthDeal(deal);
      const visibleShows = deal.shows.filter(s => canReadShowCommercial(session.identity, session.teamId, authDeal, s));
      const visibleShowIds = new Set(visibleShows.map(s => s.id));
      const fullDealVisible = visibleShows.length === deal.shows.length;
      const totals = fullDealVisible ? resolveDealTotal(deal) : null;
      const scopedValues = resolveScopedShowValues(visibleShows);
      const phasedShows = visibleShows.map(s => ({ ...s, effectivePhase: resolveEffectiveShowPhase(s, today) }));
      const progressShows = phasedShows.map(s => ({ ...s, phase: s.effectivePhase, confirmed: s.confirmedEvidenceId !== null }));
      const { statusKey, confirmedCount } = classifyDealProgress(progressShows);
      const partialValues = resolveScopedShowValues(progressShows.filter(s => s.phase === 'ACTIVE' && s.confirmed));
      const confirmedVolume = fullDealVisible
        ? resolveConfirmedDealVolume({ ...deal, shows: progressShows })
        : { knownCents: partialValues.knownSubtotal, incomplete: !partialValues.complete };
      const firstShow = phasedShows[0];
      const relevantEvidences = fullDealVisible
        ? deal.evidences
        : deal.evidences.filter(e => e.scopes.some(sc => visibleShowIds.has(sc.showId)));
      const hasSignal = relevantEvidences.some(e => e.type === 'SIGNAL');
      const hasContract = relevantEvidences.some(e => e.type === 'CONTRACT');
      // E71-R03: em visão parcial de pacote misto, não expor contratante fora do escopo integral.
      const showClientName = fullDealVisible || session.identity.nineAdmin;
      return {
        id: deal.id,
        teamId: deal.teamId,
        teamName: deal.team.name,
        commercialOrigin: deal.commercialOrigin,
        ownerPersonId: deal.ownerPersonId,
        ownerName: deal.owner.name,
        createdByName: deal.createdBy.name,
        clientName: showClientName ? deal.client.name : 'Contratante restrito ao acordo',
        priceMode: deal.priceMode,
        totalCents: serializeBigInt(totals?.total ?? null),
        knownSubtotalCents: serializeBigInt(totals?.knownSubtotal ?? null),
        fullDealVisible,
        scopedTotalCents: fullDealVisible ? null : serializeBigInt(scopedValues.total),
        scopedKnownSubtotalCents: fullDealVisible ? null : serializeBigInt(scopedValues.knownSubtotal),
        statusKey,
        confirmedCount,
        confirmedVolumeCents: serializeBigInt(confirmedVolume.knownCents),
        confirmedVolumeIncomplete: confirmedVolume.incomplete,
        totalShows: phasedShows.length,
        hasSignal,
        hasContract,
        primaryDate: firstShow?.commercialDate ?? null,
        primaryTime: firstShow?.clockTime ?? null,
        primaryOvernight: firstShow?.overnight ?? false,
        primaryEffectiveDate: firstShow?.effectiveDate ?? null,
        primaryCity: firstShow?.city ?? firstShow?.venue?.city ?? null,
        primaryRegion: firstShow?.region ?? firstShow?.venue?.region ?? null,
        title: firstShow?.title ?? 'Acordo comercial',
        shows: phasedShows.map(s => ({
          id: s.id,
          artistId: s.artistId,
          artistName: s.artist.name,
          title: s.title,
          commercialDate: s.commercialDate,
          clockTime: s.clockTime,
          overnight: s.overnight,
          phase: s.effectivePhase,
          confirmed: s.confirmedEvidenceId !== null,
        })),
      };
    });

  const confirmedVolumes = visible.filter(d => d.confirmedVolumeCents !== null && d.shows.some(s => s.phase === 'ACTIVE' && s.confirmed));
  const confirmedValueIncomplete = visible.some(d => d.confirmedVolumeIncomplete);
  const summary = {
    negotiating: visible.filter(d => d.statusKey === 'NEGOTIATION' || d.statusKey === 'PARTIAL').length,
    confirmed: visible.filter(d => d.statusKey === 'CONFIRMED').length,
    expired: visible.filter(d => d.statusKey === 'EXPIRED').length,
    confirmedValueCents: serializeBigInt(
      confirmedValueIncomplete && !confirmedVolumes.length
        ? null
        : confirmedVolumes.reduce((acc, d) => acc + BigInt(d.confirmedVolumeCents!), 0n),
    ),
    confirmedValueIncomplete,
  };

  const filtered = visible.filter(d => {
    if (filters.status && d.statusKey !== filters.status) return false;
    if (filters.artistId && !d.shows.some(s => s.artistId === filters.artistId)) return false;
    if (filters.ownerId && d.ownerPersonId !== filters.ownerId) return false;
    if (filters.month && !d.shows.some(s => s.commercialDate?.startsWith(filters.month!))) return false;
    if (needle) {
      const hay = [d.title, d.clientName, d.ownerName, d.primaryCity, ...d.shows.map(s => `${s.artistName} ${s.title}`)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return { summary, items: filtered };
}

export async function getDealDetail(tx: Tx, session: Session, dealId: string) {
  if (!canAct(session.identity, session.teamId, 'commercial.read')) throw forbidden();
  const deal = await tx.deal.findFirst({
    where: { id: dealId, team: participant },
    include: {
      team: { select: { id: true, name: true } },
      client: true,
      owner: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      shows: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          artist: {
            select: {
              id: true,
              name: true,
              personId: true,
              minimumFeeCents: true,
              defaultRiderTitle: true,
              defaultRiderText: true,
              defaultHospitalityRiderTitle: true,
              defaultHospitalityRiderText: true,
            },
          },
          artistTeam: { select: { id: true, name: true } },
          venue: true,
          productionDeliveries: { select: { teamId: true } },
        },
      },
      installments: { orderBy: { position: 'asc' } },
      contractDraft: {
        select: { id: true, revision: true, updatedAt: true },
      },
      contractVersions: {
        orderBy: { version: 'desc' },
        take: 6,
        include: {
          document: { select: { id: true, originalName: true, mimeType: true, byteSize: true, sha256: true } },
        },
      },
      evidences: {
        orderBy: [{ recordedAt: 'desc' }, { id: 'asc' }],
        include: {
          scopes: true,
          document: { select: { id: true, originalName: true, mimeType: true, byteSize: true, version: true, sha256: true } },
          recordedByPerson: { select: { name: true } },
        },
      },
      termRevisions: {
        orderBy: [{ version: 'desc' }],
        take: 40,
        include: { actorPerson: { select: { name: true } } },
      },
    },
  });
  if (!deal) return null;
  const authDeal = toAuthDeal(deal);
  if (!canReadDeal(session.identity, session.teamId, authDeal)) return null;

  const today = todaySaoPaulo();
  const visibleShows = deal.shows.filter(s => canReadShowCommercial(session.identity, session.teamId, authDeal, s));
  const visibleShowIds = new Set(visibleShows.map(s => s.id));
  const fullDealVisible = visibleShows.length === deal.shows.length;
  const canEditAgreement = canManageAgreementScope(session.identity, session.teamId, authDeal);

  const artistIds = [...new Set(visibleShows.map(s => s.artistId))];
  const [radarPool, unavailRows] = await Promise.all([
    loadRadarPool(tx, artistIds, today),
    tx.artistUnavailability.findMany({
      where: { artistId: { in: artistIds }, active: true },
      select: { id: true, artistId: true, date: true, active: true },
    }),
  ]);

  const totals = fullDealVisible ? resolveDealTotal(deal) : { total: null, knownSubtotal: null, complete: false };
  const instLimits = fullDealVisible
    ? installmentLimits(
        deal.installments.map(i => ({ amount: i.amountCents, percent: i.percentUnits })),
        totals.total,
      )
    : null;

  // E71-R03: visão parcial de pacote misto não expõe contratante nem campos globais do acordo.
  const showClientFull = fullDealVisible || session.identity.nineAdmin;

  const autoExpiredRevisions = visibleShows
    .filter(s => s.phase === 'ACTIVE' && resolveEffectiveShowPhase(s, today) === 'EXPIRED' && s.commercialDate)
    .map(s => {
      const cutDate = negotiationExpirationDate(s.commercialDate!);
      return {
        id: `sys-expired-${s.id}`,
        version: 0,
        kind: 'show.auto_expired',
        summary: `Negociação encerrada automaticamente após carência de 7 dias da data comercial (${formatCivilDate(s.commercialDate)} → corte D+8 em ${formatCivilDate(cutDate)}) · ${s.artist.name}`,
        actorName: 'Sistema (regra S27 · D+8)',
        at: `${cutDate}T03:00:00.000Z`,
      };
    });

  const persistedRevisions = deal.termRevisions
    .filter(r => (fullDealVisible ? true : r.showId !== null && visibleShowIds.has(r.showId)))
    .map(r => ({
      id: r.id,
      version: r.version,
      kind: r.kind,
      summary: r.summary,
      actorName: r.actorPerson.name,
      at: r.at.toISOString(),
    }));

  const combinedRevisions = [...autoExpiredRevisions, ...persistedRevisions].sort((a, b) =>
    b.at.localeCompare(a.at),
  );

  return {
    id: deal.id,
    revision: deal.revision,
    teamId: deal.teamId,
    teamName: deal.team.name,
    commercialOrigin: deal.commercialOrigin,
    ownerPersonId: deal.ownerPersonId,
    ownerName: deal.owner.name,
    createdByPersonId: deal.createdByPersonId,
    createdByName: deal.createdBy.name,
    fullDealVisible,
    canEditAgreement,
    canManageContract: fullDealVisible && canManageContractForDeal(session.identity, session.teamId, authDeal),
    contractSummary: fullDealVisible
      ? {
          hasDraft: Boolean(deal.contractDraft),
          draftUpdatedAt: deal.contractDraft?.updatedAt.toISOString() ?? null,
          versionCount: deal.contractVersions.length,
          latestVersion: deal.contractVersions[0]
            ? {
                id: deal.contractVersions[0].id,
                versionNumber: deal.contractVersions[0].version,
                issuedAt: deal.contractVersions[0].issuedAt.toISOString(),
                sentAt: deal.contractVersions[0].sentDeclaredAt?.toISOString() ?? null,
                document: deal.contractVersions[0].document,
              }
            : null,
        }
      : null,
    priceMode: deal.priceMode,
    packageComposition: deal.packageComposition,
    packageTotalCents: fullDealVisible ? serializeBigInt(deal.packageTotalCents) : null,
    packageFeeCents: fullDealVisible ? serializeBigInt(deal.packageFeeCents) : null,
    packageLogisticsCents: fullDealVisible ? serializeBigInt(deal.packageLogisticsCents) : null,
    totalCents: serializeBigInt(totals.total),
    knownSubtotalCents: serializeBigInt(totals.knownSubtotal),
    terms: fullDealVisible ? deal.terms : null,
    client: showClientFull
      ? {
          id: deal.client.id,
          name: deal.client.name,
          phone: deal.client.phone,
          email: deal.client.email,
          documentType: deal.client.documentType,
          documentNumber: deal.client.documentNumber,
          city: deal.client.city,
          region: deal.client.region,
          country: deal.client.country,
          street: deal.client.street,
          addressNumber: deal.client.addressNumber,
          postalCode: deal.client.postalCode,
        }
      : { id: null, name: 'Contratante restrito ao acordo', phone: null, email: null, documentType: null, documentNumber: null, city: null, region: null, country: null, street: null, addressNumber: null, postalCode: null },
    shows: visibleShows.map(show => {
      const confirmed = show.confirmedEvidenceId !== null;
      const effectivePhase = resolveEffectiveShowPhase(show, today);
      const valueCents = resolveShowValue(show);
      const minCheck = checkMinimumFee(show, show.artist.minimumFeeCents);
      const radar = computeScheduleRadar(
        {
          id: show.id,
          artistId: show.artistId,
          title: show.title,
          commercialDate: show.commercialDate,
          clockTime: show.clockTime,
          overnight: show.overnight,
          effectiveDate: show.effectiveDate,
          durationMinutes: show.durationMinutes,
          city: show.city ?? show.venue?.city ?? null,
          phase: effectivePhase,
          confirmed,
        },
        radarPool,
      );
      const unavail = evaluateUnavailability(show, unavailRows);
      const prodAuthShow = toProductionAuthShow(
        {
          ...show,
          deal: { teamId: deal.teamId },
          artist: { personId: show.artist.personId },
        },
        today,
      );
      const prodTeamKey = session.teamId ?? show.productionTeamId ?? show.artistTeamId;
      const prodDelivered = show.productionDeliveries.some(d => d.teamId === prodTeamKey);
      const prodStatus = resolveProductionStatus(show.productionMode, prodDelivered);
      return {
        id: show.id,
        revision: show.revision,
        artistId: show.artistId,
        artistName: show.artist.name,
        artistTeamId: show.artistTeamId,
        artistTeamName: show.artistTeam?.name ?? 'Gestão a definir',
        title: show.title,
        commercialDate: show.commercialDate,
        clockTime: show.clockTime,
        overnight: show.overnight,
        effectiveDate: show.effectiveDate,
        durationMinutes: show.durationMinutes,
        priorCommercialDate: show.priorCommercialDate,
        canOpenProduction: canOpenShowProduction(session.identity, session.teamId, prodAuthShow),
        canAssignProduction: canAssignProduction(session.identity, session.teamId, prodAuthShow),
        productionMode: show.productionMode,
        financeMode: show.financeMode,
        productionStatusLabel: prodStatus.label,
        venue: show.venue
          ? {
              id: show.venue.id,
              name: show.venue.name,
              city: show.venue.city,
              region: show.venue.region,
              country: show.venue.country,
              street: show.venue.street,
              addressNumber: show.venue.addressNumber,
              postalCode: show.venue.postalCode,
              contactName: show.venue.contactName,
              contactPhone: show.venue.contactPhone,
            }
          : null,
        city: show.city,
        region: show.region,
        country: show.country,
        contactNameOverride: show.contactNameOverride,
        contactPhoneOverride: show.contactPhoneOverride,
        addressOverride: show.addressOverride,
        effectiveContactName: show.contactNameOverride ?? show.venue?.contactName ?? null,
        effectiveContactPhone: show.contactPhoneOverride ?? show.venue?.contactPhone ?? null,
        phase: effectivePhase,
        autoExpired: show.phase === 'ACTIVE' && effectivePhase === 'EXPIRED',
        confirmed,
        confirmedEvidenceId: show.confirmedEvidenceId,
        confirmedAt: show.confirmedAt?.toISOString() ?? null,
        pricingComposition: show.pricingComposition,
        priceCents: serializeBigInt(show.priceCents),
        feeCents: serializeBigInt(show.feeCents),
        logisticsCents: serializeBigInt(show.logisticsCents),
        resolvedValueCents: serializeBigInt(valueCents),
        belowMinimum: minCheck.below,
        minimumFeeCents: serializeBigInt(show.artist.minimumFeeCents),
        canEditLocal: canEditShowLocal(session.identity, session.teamId, authDeal, show),
        radar,
        unavailableWarning: Boolean(unavail),
        unavailableDefinite: Boolean(unavail?.definite),
        unavailableLogisticsNotice: Boolean(unavail?.logisticsNotice),
        unavailableBoundary: unavail?.boundary ?? null,
        conditions: {
          riderTitle: show.riderTitle,
          riderText: show.riderText,
          riderCustomized: show.riderCustomized,
          hospitalityRiderTitle: show.hospitalityRiderTitle,
          hospitalityRiderText: show.hospitalityRiderText,
          hospitalityRiderCustomized: show.hospitalityRiderCustomized,
          exclusivityActive: show.exclusivityActive,
          exclusivityScope: show.exclusivityScope,
          exclusivityStart: show.exclusivityStart,
          exclusivityEnd: show.exclusivityEnd,
          exclusivityNote: show.exclusivityNote,
          soundcheckActive: show.soundcheckActive,
          soundcheckDate: show.soundcheckDate,
          soundcheckTime: show.soundcheckTime,
          soundcheckNote: show.soundcheckNote,
          rehearsalActive: show.rehearsalActive,
          rehearsalDate: show.rehearsalDate,
          rehearsalTime: show.rehearsalTime,
          rehearsalNote: show.rehearsalNote,
        },
        artistDefaults: {
          riderTitle: show.artist.defaultRiderTitle,
          riderText: show.artist.defaultRiderText,
          hospitalityRiderTitle: show.artist.defaultHospitalityRiderTitle,
          hospitalityRiderText: show.artist.defaultHospitalityRiderText,
        },
      };
    }),
    installments: fullDealVisible
      ? deal.installments.map(i => ({
          id: i.id,
          position: i.position,
          amountCents: serializeBigInt(i.amountCents),
          percentUnits: serializeBigInt(i.percentUnits),
          dueDate: i.dueDate,
        }))
      : [],
    installmentSummary: instLimits
      ? {
          sumCents: serializeBigInt(instLimits.sum),
          unplannedCents: serializeBigInt(instLimits.unplanned),
          excessCents: serializeBigInt(instLimits.excess),
          percentSum: serializeBigInt(instLimits.percentSum),
          overLimit: instLimits.overLimit,
        }
      : null,
    evidences: deal.evidences
      .filter(ev => fullDealVisible || ev.scopes.some(sc => visibleShowIds.has(sc.showId)))
      .map(ev => {
        if (!fullDealVisible) {
          // E71-R03: projeção mínima autorizada em pacote misto sem vazar valores comuns, cliente histórico, documento global ou showIds ocultos.
          const scopedVisible = ev.scopes.filter(sc => visibleShowIds.has(sc.showId));
          return {
            id: ev.id,
            type: ev.type,
            amountCents: null,
            paidAt: ev.paidAt,
            checkStatus: ev.checkStatus,
            signedDeclared: ev.signedDeclared,
            clientNameAtRecord: null,
            note: null,
            historical: ev.historical,
            recordedByName: null,
            recordedAt: ev.recordedAt.toISOString(),
            document: null,
            showIds: scopedVisible.map(s => s.showId),
            originalShowIds: scopedVisible.filter(s => s.isOriginal).map(s => s.showId),
            canExtend: false,
            restrictedScope: true,
          };
        }
        return {
          id: ev.id,
          type: ev.type,
          amountCents: serializeBigInt(ev.amountCents),
          paidAt: ev.paidAt,
          checkStatus: ev.checkStatus,
          signedDeclared: ev.signedDeclared,
          clientNameAtRecord: ev.clientNameAtRecord,
          note: ev.note,
          historical: ev.historical,
          recordedByName: ev.recordedByPerson.name,
          recordedAt: ev.recordedAt.toISOString(),
          document: ev.document,
          showIds: ev.scopes.map(s => s.showId),
          originalShowIds: ev.scopes.filter(s => s.isOriginal).map(s => s.showId),
          canExtend:
            canEditAgreement &&
            ev.type === 'SIGNAL' &&
            !ev.historical &&
            ev.clientIdAtRecord === deal.clientId &&
            visibleShows.some(
              s =>
                resolveEffectiveShowPhase(s, today) === 'ACTIVE' &&
                !s.confirmedEvidenceId &&
                !ev.scopes.some(sc => sc.showId === s.id),
            ),
          restrictedScope: false,
        };
      }),
    revisions: combinedRevisions,
  };
}

type PickerQuery = { q?: string; teamId?: string; owner?: string; page?: number };
const locationFields = { id: true, name: true, city: true, region: true, country: true } as const;
type PickerLocation = { id: string; name: string; city: string | null; region: string | null; country: string | null };
type PickerClient = PickerLocation & { teamId: string; walletPersonIds: string[] };
export function commercialPicker(tx: Tx, session: Session, kind: 'client', query?: PickerQuery): Promise<PickerClient[]>;
export function commercialPicker(tx: Tx, session: Session, kind: 'venue', query?: PickerQuery): Promise<PickerLocation[]>;
export async function commercialPicker(tx: Tx, session: Session, kind: 'client' | 'venue', query: PickerQuery = {}) {
  if (!canAct(session.identity, session.teamId, 'commercial.sell')) throw forbidden();
  const match = await named(tx, kind, query.q?.trim().slice(0, 160) ?? '');
  const page = query.page ?? 0;
  const paging = { orderBy: [{ name: 'asc' as const }, { id: 'asc' as const }],
    take: 200, skip: Number.isSafeInteger(page) && page > 0 && page <= 10000000 ? page * 200 : 0 };
  if (kind === 'venue') return tx.venue.findMany({
    where: { team: participant, ...match }, select: locationFields, ...paging,
  });
  const allowed = session.teamId ? [session.teamId] : session.teams.map(t => t.id);
  const teamIds = allowed.filter(id => !query.teamId || query.teamId === id);
  const owner = session.identity.nineAdmin
    ? (query.owner === session.identity.personId ? undefined : query.owner) : session.identity.personId;
  const clients = await tx.client.findMany({
    where: { ...match, team: { ...participant, id: { in: teamIds } },
      ...(owner ? { wallet: { some: { personId: owner, active: true } } } : {}) },
    select: { ...locationFields, teamId: true,
      wallet: { where: { active: true, ...(owner ? { personId: owner } : {}) }, select: { personId: true } } },
    ...paging,
  });
  return clients.map(({ wallet, ...c }) => ({ ...c, walletPersonIds: wallet.map(w => w.personId) }));
}

export async function listCommercialFormOptions(tx: Tx, session: Session) {
  if (!canAct(session.identity, session.teamId, 'commercial.sell')) throw forbidden();
  const teamIds = session.teamId ? [session.teamId] : session.teams.map(t => t.id);
  const sellArtists = session.identity.nineAdmin ? null : artistsForAction(session.identity, session.teamId, 'commercial.sell');

  const [artists, clients, venues, sellers] = await Promise.all([
    tx.artist.findMany({
      where: {
        teams: { some: { team: { ...participant, ...(session.teamId ? { id: session.teamId } : {}) } } },
        ...(sellArtists ? { id: { in: sellArtists } } : {}),
      },
      select: {
        id: true,
        name: true,
        minimumFeeCents: true,
        defaultRiderTitle: true,
        defaultRiderText: true,
        defaultHospitalityRiderTitle: true,
        defaultHospitalityRiderText: true,
        managementTeam: { select: { name: true } },
        teams: { where: { team: participant }, select: { teamId: true } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    commercialPicker(tx, session, 'client'),
    commercialPicker(tx, session, 'venue'),
    session.identity.nineAdmin
      ? tx.membership.findMany({
          where: { teamId: { in: teamIds }, role: 'SELLER', active: true, person: { inEnvironment: true } },
          select: { teamId: true, person: { select: { id: true, name: true } } },
          orderBy: [{ person: { name: 'asc' } }],
        })
      : Promise.resolve([]),
  ]);

  return {
    teams: session.teams,
    artists: artists.map(a => ({
      id: a.id,
      name: a.name,
      minimumFeeCents: serializeBigInt(a.minimumFeeCents),
      defaultRiderTitle: a.defaultRiderTitle,
      defaultRiderText: a.defaultRiderText,
      defaultHospitalityRiderTitle: a.defaultHospitalityRiderTitle,
      defaultHospitalityRiderText: a.defaultHospitalityRiderText,
      managementTeamName: a.managementTeam?.name ?? null,
      teamIds: a.teams.map(t => t.teamId),
    })),
    clients,
    venues,
    sellers: sellers.map(s => ({ teamId: s.teamId, personId: s.person.id, name: s.person.name })),
  };
}

export async function getHomeDashboard(tx: Tx, session: Session) {
  const canAgenda = canAct(session.identity, session.teamId, 'agenda.read');
  const canCommercial = canAct(session.identity, session.teamId, 'commercial.read');
  const canProduction = canAct(session.identity, session.teamId, 'production.read');
  const canFinance = canAct(session.identity, session.teamId, 'finance.read');
  const agendaData = canAgenda ? await listAgenda(tx, session, { dashboard: true }) : { items: [], unavailabilities: [], artists: [] };
  const dealsData = canCommercial ? await listDeals(tx, session) : null;
  const productionData = canProduction ? await listProductionShows(tx, session, { limit: 5 }) : null;
  const financeData = canFinance ? await listFinanceShows(tx, session) : null;
  const artistStatements = await listArtistStatements(tx, session);
  const today = todaySaoPaulo();

  const upcoming = agendaData.items
    .filter(item => item.phase === 'ACTIVE' && (!item.commercialDate || item.commercialDate >= today))
    .slice(0, 5);
  const pendingConfirmations = dealsData
    ? dealsData.items.filter(d => d.statusKey === 'NEGOTIATION' || d.statusKey === 'PARTIAL').slice(0, 5)
    : [];
  const productionShows = productionData ? productionData.items.slice(0, 5) : [];

  return {
    today,
    counts: {
      confirmedShows: agendaData.items.filter(i => i.statusKey === 'CONFIRMED').length,
      negotiatingShows: agendaData.items.filter(i => i.statusKey === 'NEGOTIATION').length,
      unavailabilities: agendaData.unavailabilities.length,
      dealsConfirmedValueCents: dealsData?.summary.confirmedValueCents ?? null,
      dealsConfirmedValueIncomplete: dealsData?.summary.confirmedValueIncomplete ?? false,
      productionTotal: productionData?.summary.total ?? 0,
      productionOpen: productionData?.summary.inProduction ?? 0,
      productionDelivered: productionData?.summary.delivered ?? 0,
      financeReceivedCents: financeData?.metrics.receivedCents ?? null,
      financeCustodyCents: financeData?.metrics.custodyCents ?? null,
      financeTransfersInCents: financeData?.metrics.transfersInCents ?? null,
      financeTransfersOutCents: financeData?.metrics.transfersOutCents ?? null,
      financeToPayCents: financeData?.metrics.toPayCents ?? null,
      financeShowsCount: financeData?.items.length ?? 0,
      pendingResponsibilityCount: financeData?.pendingResponsibility.length ?? 0,
    },
    upcoming,
    pendingConfirmations,
    productionShows,
    financeShows: financeData ? financeData.items.slice(0, 5) : [],
    artistStatements,
  };
}

// G08: histórico próprio de vendas para conta ativa (mesmo após revogação de equipe).
export async function getOwnCommercialHistory(tx: Tx, session: Session) {
  if (!session.identity.active) throw missing();
  const today = todaySaoPaulo();
  const deals = await tx.deal.findMany({
    where: {
      team: participant,
      OR: [{ ownerPersonId: session.identity.personId }, { createdByPersonId: session.identity.personId }],
    },
    select: {
      id: true,
      ownerPersonId: true,
      createdByPersonId: true,
      createdAt: true,
      shows: { select: { id: true, title: true, commercialDate: true, phase: true, confirmedEvidenceId: true, artist: { select: { name: true } } } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  return deals
    .filter(d => canReadOwnDealHistory(session.identity, d))
    .map(d => ({
      id: d.id,
      createdAt: d.createdAt.toISOString(),
      owned: d.ownerPersonId === session.identity.personId,
      authored: d.createdByPersonId === session.identity.personId,
      shows: d.shows.map(s => ({
        id: s.id,
        title: s.title,
        artistName: s.artist.name,
        commercialDate: s.commercialDate,
        confirmed: s.confirmedEvidenceId !== null,
        phase: resolveEffectiveShowPhase(s, today),
      })),
    }));
}

export type AuthorizableDocumentRecord = {
  id: string;
  kind: 'CONTRACT_DRAFT_PDF' | 'CONTRACT_SIGNED' | 'SIGNAL_PROOF' | 'PRODUCTION_PROOF' | 'ARTIST_STATEMENT_PDF';
  ownerTeamId: string | null;
  uploadedByPersonId: string;
  dealId: string;
  showId: string | null;
  deal: {
    teamId: string;
    commercialOrigin: 'NINE' | 'EXTERNAL_TEAM';
    ownerPersonId: string;
    createdByPersonId: string;
    team: { organization: { participates: boolean } };
    shows: Array<{ id: string; artistId: string; artistTeamId: string | null }>;
  } | null;
  show: {
    id: string;
    artistId: string;
    artistTeamId: string | null;
    confirmedEvidenceId: string | null;
    phase: 'ACTIVE' | 'POSTPONED' | 'CANCELED' | 'EXPIRED' | 'HISTORICAL';
    commercialDate: string | null;
    productionMode: 'UNASSIGNED' | 'INTERNAL' | 'EXTERNAL' | 'NONE';
    productionTeamId: string | null;
    productionResponsiblePersonId: string | null;
    financeMode: 'UNASSIGNED' | 'INTERNAL' | 'EXTERNAL' | 'NONE';
    financeTeamId: string | null;
    artist: { personId: string | null };
    deal: {
      teamId: string;
      team: { organization: { participates: boolean } };
    };
  } | null;
  artistStatementClosures: Array<{ teamId: string; artistPayeePersonId: string | null }>;
};

/**
 * V98 R03: avaliador canônico único de autorização de PrivateDocument, compartilhado entre
 * o download direto (`/api/foundation/documents/[id]`) e a biblioteca transversal (`/documentos`)
 * para garantir equivalência exata sem N+1.
 */
export function evaluateDocumentAuthorization(
  session: Session,
  doc: AuthorizableDocumentRecord,
  today: string,
): boolean {
  if (!session.identity.active) return false;

  if (doc.kind === 'ARTIST_STATEMENT_PDF') {
    if (!doc.show || !doc.show.deal.team.organization.participates) return false;
    if (!doc.artistStatementClosures.length) return false;
    return doc.artistStatementClosures.some(closure =>
      canDownloadArtistStatement(session.identity, session.teamId, {
        artistId: doc.show!.artistId,
        artistPersonId: doc.show!.artist.personId,
        closureTeamId: closure.teamId,
        artistPayeePersonId: closure.artistPayeePersonId,
      }),
    );
  }

  if (doc.kind === 'PRODUCTION_PROOF') {
    if (!doc.show || !doc.show.deal.team.organization.participates) return false;
    const authShow = toProductionAuthShow(doc.show, today);
    // E72-R01: ADMIN Nine mantém acesso transversal (context=null) inclusive para reconciliar legados sem ownerTeamId;
    // quando operando em contexto de equipe específica, respeita a titularidade do documento.
    if (session.identity.nineAdmin) {
      return session.teamId === null || doc.ownerTeamId === session.teamId;
    }
    // Comprovante sem ownerTeamId (órfão ou ambíguo em migração) ou de outra equipe é estritamente negado.
    if (!doc.ownerTeamId || !session.teamId || session.teamId !== doc.ownerTeamId) return false;
    // Artista nunca acessa comprovantes de despesa.
    if (isArtistOnlyProductionView(session.identity, session.teamId, authShow)) return false;
    const activeTeamAllowed =
      canOpenShowProduction(session.identity, session.teamId, authShow) ||
      canOpenShowFinanceHandoff(session.identity, session.teamId, authShow);
    // D03/G08: continuidade histórica da própria equipe proprietária após troca de responsabilidade do Show.
    const historicalTeamAllowed =
      !activeTeamAllowed &&
      authShow.confirmed &&
      (canActOnArtist(session.identity, session.teamId, 'production.assign', doc.show.artistId) ||
        canActOnArtist(session.identity, session.teamId, 'finance.handoff', doc.show.artistId) ||
        (canActOnArtist(session.identity, session.teamId, 'production.operate', doc.show.artistId) &&
          doc.uploadedByPersonId === session.identity.personId));
    return activeTeamAllowed || historicalTeamAllowed;
  }

  if (!doc.deal || !doc.deal.team.organization.participates) return false;
  const authDeal = toAuthDeal(doc.deal);
  if (!canReadDeal(session.identity, session.teamId, authDeal)) return false;
  // E71-R03 + D01-CON-01: documento binário comum do acordo (contrato assinado, sinal ou minuta PDF)
  // não pode ser segmentado por apresentação — exige escopo integral do acordo (ou ADMIN Nine).
  return (
    session.identity.nineAdmin ||
    (doc.deal.shows.length > 0 &&
      doc.deal.shows.every(s => canReadShowCommercial(session.identity, session.teamId, authDeal, s)))
  );
}

export async function authorizeDocumentDownload(tx: Tx, session: Session, documentId: string) {
  const doc = await tx.privateDocument.findFirst({
    where: { id: documentId },
    include: {
      deal: {
        select: {
          teamId: true,
          commercialOrigin: true,
          ownerPersonId: true,
          createdByPersonId: true,
          team: { select: { organization: { select: { participates: true } } } },
          shows: { select: { id: true, artistId: true, artistTeamId: true } },
        },
      },
      show: {
        select: {
          id: true,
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
          deal: {
            select: {
              teamId: true,
              team: { select: { organization: { select: { participates: true } } } },
            },
          },
        },
      },
      artistStatementClosures: {
        select: { teamId: true, artistPayeePersonId: true },
      },
    },
  });
  if (!doc) return null;
  if (!evaluateDocumentAuthorization(session, doc, todaySaoPaulo())) return null;
  return {
    id: doc.id,
    originalName: doc.originalName,
    mimeType: doc.mimeType,
    byteSize: doc.byteSize,
    sha256: doc.sha256,
    storageKey: doc.storageKey,
  };
}
