import 'server-only';
import { canChangeResponsibilityTeam } from '@/domain/responsibilities';
import { Prisma, type ShowPhase } from '../generated/prisma/client';
import type { Command } from '@/domain/input';
import {
  formatCents,
  formatCentsInput,
  parseCents,
  parseCivilDate,
  resolveEffectiveShowPhase,
  serializeBigInt,
  todaySaoPaulo,
} from '@/domain/commercial';
import {
  canAct,
  canAssignProduction,
  canClaimProduction,
  artistsForAction,
  canDeliverShowProduction,
  canEditShowFinance,
  canEditShowFinanceHandoff,
  canEditShowProduction,
  canManageArtistCareerRule,
  canOpenShowFinance,
  canOpenShowFinanceHandoff,
  canOpenShowProduction,
  isArtistOnlyProductionView,
  type ProductionShowAuthSubject,
} from '@/domain/policy';
import {
  computeDeliveryReview,
  computeEntryBalance,
  computeProductionTotals,
  directPaymentQuoteForEntry,
  hasPaymentDivergence,
  isExternalDue,
  isNineOrgName,
  normalizeSearchText,
  PRODUCTION_MODE_LABELS,
  resolveEntryPaymentDetails,
  resolveProductionStatus,
  searchCatalogPeople,
  summarizePostDeliveryChanges,
  type CatalogPersonCandidate,
  type EntryCalculationInput,
  type EntryDestinationSnapshotInput,
  type PaymentDestinationType,
  type ProductionMode,
} from '@/domain/production';
import type { Session } from './access';
import { participant, named } from './catalog';
import { changed, forbidden, missing, Problem } from './problems';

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

async function recordProductionHistory(
  tx: Tx,
  session: Session,
  input: {
    showId: string;
    teamId: string | null;
    entryId?: string | null;
    label: string;
    detail?: string | null;
  },
) {
  await tx.productionHistoryEvent.create({
    data: {
      showId: input.showId,
      teamId: input.teamId,
      entryId: input.entryId ?? null,
      actorAccountId: session.accountId,
      actorPersonId: session.identity.personId,
      label: input.label.slice(0, 160),
      detail: input.detail ? input.detail.slice(0, 300) : null,
    },
  });
}

export type ShowAuthInput = {
  id: string;
  artistId: string;
  artistTeamId: string | null;
  confirmedEvidenceId: string | null;
  phase: ShowPhase;
  commercialDate: string | null;
  productionMode: ProductionMode;
  productionTeamId: string | null;
  productionResponsiblePersonId: string | null;
  financeMode: ProductionMode;
  financeTeamId: string | null;
  deal: { teamId: string };
  artist: { personId: string | null };
};

export function toProductionAuthShow(show: ShowAuthInput, today: string): ProductionShowAuthSubject {
  return {
    id: show.id,
    dealTeamId: show.deal.teamId,
    artistId: show.artistId,
    artistPersonId: show.artist.personId,
    artistTeamId: show.artistTeamId,
    confirmed: show.confirmedEvidenceId !== null,
    phase: resolveEffectiveShowPhase(show, today),
    productionMode: show.productionMode,
    productionTeamId: show.productionTeamId,
    productionResponsiblePersonId: show.productionResponsiblePersonId,
    financeMode: show.financeMode,
    financeTeamId: show.financeTeamId,
  };
}

export function resolveOperatingTeamId(
  session: Session,
  show: { productionTeamId: string | null; financeTeamId: string | null; artistTeamId: string | null; deal: { teamId: string } },
): string {
  if (session.teamId) return session.teamId;
  // ADMIN Nine em contexto institucional (session.teamId === null) opera no livro da Nine,
  // nunca gravando lançamentos, comprovantes ou fechamentos no escopo de uma equipe externa (ADV10 / E72-R01).
  if (session.identity.nineAdmin) {
    // V98 R01: resolve a equipe Nine exclusivamente pela identidade estável systemKey === 'NINE'.
    const nineTeam = session.teams.find(t => t.organization.systemKey === 'NINE');
    if (nineTeam) return nineTeam.id;
  }
  return show.productionTeamId ?? show.financeTeamId ?? show.artistTeamId ?? show.deal.teamId;
}

function cleanDestination(
  value: string | null | undefined,
  type: PaymentDestinationType | null | undefined,
): { destination: string | null; destinationType: PaymentDestinationType | null } {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return { destination: null, destinationType: null };
  return { destination: trimmed, destinationType: type === 'OTHER' ? 'OTHER' : 'PIX' };
}

// Isolamento multi-equipe para pessoas de produção (S32/G07):
// Pessoas registradas contextualmente pertencem ao ownerTeamId; cadastros globais (ownerTeamId=null)
// sem vínculo exclusivo com outra organização permanecem reutilizáveis.
function authorizedPersonWhere(operatingTeamId: string, organizationId: string): Prisma.PersonWhereInput {
  return {
    inEnvironment: true,
    OR: [
      { ownerTeamId: operatingTeamId },
      {
        ownerTeamId: null,
        OR: [
          { memberships: { none: {} } },
          { memberships: { some: { team: { organizationId }, active: true } } },
        ],
      },
    ],
  };
}

async function loadAuthorizedPeopleCatalog(tx: Tx, operatingTeamId: string, take = 60): Promise<CatalogPersonCandidate[]> {
  const team = await tx.team.findUnique({
    where: { id: operatingTeamId },
    select: { id: true, organizationId: true },
  });
  if (!team) return [];
  return tx.person.findMany({
    where: authorizedPersonWhere(operatingTeamId, team.organizationId),
    select: {
      id: true,
      name: true,
      reference: true,
      paymentDestination: true,
      paymentDestinationType: true,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take,
  });
}

async function searchAuthorizedPeopleForTeam(
  tx: Tx,
  operatingTeamId: string,
  q: string,
  take = 20,
): Promise<{ items: CatalogPersonCandidate[]; totalCount: number }> {
  const team = await tx.team.findUnique({
    where: { id: operatingTeamId },
    select: { id: true, organizationId: true },
  });
  if (!team) return { items: [], totalCount: 0 };
  const trimmed = q.trim().slice(0, 160);
  const nameFilter = await named(tx, 'person', trimmed);
  const where: Prisma.PersonWhereInput = {
    AND: [authorizedPersonWhere(operatingTeamId, team.organizationId), nameFilter],
  };
  const [items, totalCount] = await Promise.all([
    tx.person.findMany({
      where,
      select: {
        id: true,
        name: true,
        reference: true,
        paymentDestination: true,
        paymentDestinationType: true,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: Math.max(1, Math.min(50, take)),
    }),
    tx.person.count({ where }),
  ]);
  return { items, totalCount };
}

export async function searchAuthorizedPeople(
  tx: Tx,
  session: Session,
  opts: { showId?: string; artistId?: string; teamId?: string; q?: string; limit?: number },
): Promise<{ items: CatalogPersonCandidate[]; totalCount: number }> {
  if (!session.identity.active) throw forbidden();
  const limit = Math.max(1, Math.min(50, Number(opts.limit) || 20));
  const q = (opts.q ?? '').trim().slice(0, 160);

  // V97 R01: rejeita combinação ambígua e exige contexto explícito autorizado (showId ou artistId).
  if (opts.showId && opts.artistId) {
    throw new Problem(422, 'Informe apenas uma apresentação ou um artista para buscar pessoas.');
  }

  if (opts.showId) {
    const show = await loadShowForProduction(tx, opts.showId);
    if (!show) throw missing();
    const today = todaySaoPaulo();
    const authShow = toProductionAuthShow(show, today);
    const operatingTeamId = resolveOperatingTeamId(session, show);
    if (opts.teamId && opts.teamId !== operatingTeamId) throw forbidden();
    const hasTeamDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);
    const ownedCosts = new Set(show.productionEntries.map(e => e.ownerTeamId));
    const canProd =
      canEditShowProduction(session.identity, session.teamId, authShow, hasTeamDelivery) &&
      !isArtistOnlyProductionView(session.identity, session.teamId, authShow);
    const canFin =
      canOpenShowFinance(session.identity, session.teamId, authShow, ownedCosts) ||
      canOpenShowFinanceHandoff(session.identity, session.teamId, authShow);
    if (!canProd && !canFin) throw forbidden();
    return searchAuthorizedPeopleForTeam(tx, operatingTeamId, q, limit);
  }

  if (opts.artistId) {
    if (!canManageArtistCareerRule(session.identity, session.teamId, opts.artistId)) {
      throw forbidden();
    }
    const artist = await tx.artist.findFirst({
      where: {
        id: opts.artistId,
        teams: {
          some: {
            team: participant,
            ...(session.teamId ? { teamId: session.teamId } : {}),
          },
        },
      },
      select: {
        id: true,
        managementTeamId: true,
        teams: {
          where: { team: participant },
          select: { teamId: true, team: { select: { organizationId: true } } },
        },
      },
    });
    if (!artist) throw session.identity.nineAdmin && !session.teamId ? missing() : forbidden();
    if (opts.teamId) {
      if (session.teamId && opts.teamId !== session.teamId) throw forbidden();
      if (!artist.teams.some(t => t.teamId === opts.teamId)) throw forbidden();
    }
    const scopedTeamId = session.teamId ?? opts.teamId ?? null;
    if (scopedTeamId) {
      return searchAuthorizedPeopleForTeam(tx, scopedTeamId, q, limit);
    }
    const nameFilter = await named(tx, 'person', q);
    const where: Prisma.PersonWhereInput = { AND: [{ inEnvironment: true }, nameFilter] };
    const [items, totalCount] = await Promise.all([
      tx.person.findMany({
        where,
        select: { id: true, name: true, reference: true, paymentDestination: true, paymentDestinationType: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: limit,
      }),
      tx.person.count({ where }),
    ]);
    return { items, totalCount };
  }

  throw forbidden();
}

async function findAuthorizedPerson(tx: Tx, operatingTeamId: string, personId: string): Promise<CatalogPersonCandidate | null> {
  const team = await tx.team.findUnique({
    where: { id: operatingTeamId },
    select: { id: true, organizationId: true },
  });
  if (!team) return null;
  return tx.person.findFirst({
    where: {
      AND: [{ id: personId }, authorizedPersonWhere(operatingTeamId, team.organizationId)],
    },
    select: {
      id: true,
      name: true,
      reference: true,
      paymentDestination: true,
      paymentDestinationType: true,
    },
  });
}

async function loadShowForProduction(tx: Tx, showId: string) {
  return tx.show.findFirst({
    where: { id: showId, deal: { team: participant } },
    include: {
      artist: { select: { id: true, name: true, personId: true } },
      artistTeam: { select: { id: true, name: true, organizationId: true, organization: { select: { name: true } } } },
      venue: {
        select: {
          id: true,
          name: true,
          city: true,
          region: true,
          country: true,
          street: true,
          addressNumber: true,
          contactName: true,
          contactPhone: true,
        },
      },
      deal: {
        select: {
          id: true,
          teamId: true,
          team: { select: { id: true, name: true, organizationId: true, organization: { select: { name: true } } } },
        },
      },
      productionTeam: { select: { id: true, name: true, organizationId: true, organization: { select: { name: true } } } },
      productionResponsiblePerson: { select: { id: true, name: true } },
      financeTeam: { select: { id: true, name: true, organizationId: true } },
      productionDeliveries: {
        include: { deliveredByPerson: { select: { id: true, name: true } } },
      },
      productionEntries: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          person: {
            select: { id: true, name: true, reference: true, paymentDestination: true, paymentDestinationType: true },
          },
          receiverPerson: {
            select: { id: true, name: true, reference: true, paymentDestination: true, paymentDestinationType: true },
          },
          proofDocument: {
            select: { id: true, ownerTeamId: true, originalName: true, mimeType: true, byteSize: true, sha256: true },
          },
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
    },
  });
}

type LoadedShow = NonNullable<Awaited<ReturnType<typeof loadShowForProduction>>>;
type FullEntryRow = LoadedShow['productionEntries'][number];

function toCalcInput(entry: FullEntryRow): EntryCalculationInput {
  const hasPayee = Boolean(
    entry.payeeIsNineOrg ||
      entry.receiverPersonId ||
      entry.payeeNameFree ||
      entry.personId ||
      entry.payeeNameSnapshot,
  );
  return {
    kind: entry.kind,
    amountCents: entry.amountCents,
    funding: entry.funding,
    costCategory: entry.costCategory,
    hasPayee,
    removed: entry.removedAt !== null,
    payments: entry.payments.map(p => ({
      amountCents: p.amountCents,
      divergence: p.divergence,
      voided: p.voidedAt !== null,
    })),
  };
}

function toDestSnapshotInput(entry: FullEntryRow): EntryDestinationSnapshotInput {
  const linked = entry.receiverPerson ?? (!entry.payeeNameFree ? entry.person : null);
  return {
    payeeIsNineOrg: entry.payeeIsNineOrg,
    linkedPersonName: linked?.name ?? null,
    linkedPersonDestination: linked?.paymentDestination ?? null,
    linkedPersonDestinationType: linked?.paymentDestinationType ?? null,
    payeeNameFree: entry.payeeNameFree,
    destinationOverride: entry.destinationOverride,
    destinationValue: entry.destinationValue,
    destinationType: entry.destinationType,
    payeeNameSnapshot: entry.payeeNameSnapshot,
    payeeDestinationSnapshot: entry.payeeDestinationSnapshot,
    payeeDestinationTypeSnapshot: entry.payeeDestinationTypeSnapshot,
  };
}

function entryDisplayName(entry: FullEntryRow): string {
  if (entry.kind === 'TEAM') {
    return entry.person?.name ?? entry.payeeNameFree ?? entry.payeeNameSnapshot ?? 'Profissional';
  }
  return entry.description || 'Despesa';
}

function activePaymentsOf(entry: Pick<FullEntryRow, 'payments'>) {
  return entry.payments.filter(p => p.voidedAt === null);
}

// ============================================================================
// Leitores de Produção (UX-02B R2 / R2.1 / UX-03B R1)
// ============================================================================

export async function listProductionShows(
  tx: Tx,
  session: Session,
  filters: { q?: string; artistId?: string; status?: string; after?: string; focus?: string; limit?: number } = {},
) {
  if (!canAct(session.identity, session.teamId, 'production.read')) throw forbidden();
  const today = todaySaoPaulo();

  const batch = (cursor?: string, ids?: string[]) => tx.show.findMany({
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: 256,
    where: {
      deal: { team: participant },
      ...(ids ? { id: { in: ids } } : {}),
      ...(!session.identity.nineAdmin ? { artistId: { in: artistsForAction(session.identity, session.teamId, 'production.read') } } : {}),
    },
    select: {
      id: true, artistId: true, dealId: true, artistTeamId: true, confirmedEvidenceId: true,
      phase: true, title: true, commercialDate: true, clockTime: true, effectiveDate: true, overnight: true,
      city: true, region: true, durationMinutes: true, revision: true, productionMode: true,
      productionResponsiblePersonId: true, productionTeamId: true, financeMode: true, financeTeamId: true,
      artist: { select: { id: true, name: true, personId: true } },
      venue: { select: { id: true, name: true, city: true, region: true } },
      deal: { select: { id: true, teamId: true } },
      productionTeam: { select: { id: true, name: true } },
      productionResponsiblePerson: { select: { id: true, name: true } },
      financeTeam: { select: { id: true, name: true } },
      productionDeliveries: { select: { teamId: true, deliveredAt: true } },
    },
    orderBy: [{ commercialDate: 'asc' }, { overnight: 'asc' }, { clockTime: 'asc' }, { id: 'asc' }],
  });

  const needle = normalizeSearchText(filters.q);
  const artistsMap = new Map<string, string>();
  const summary = { total: 0, inProduction: 0, delivered: 0, pendingAssignment: 0 };
  function select(show: Awaited<ReturnType<typeof batch>>[number], count: boolean) {
    const subject = toProductionAuthShow(show, today);
    const open = canOpenShowProduction(session.identity, session.teamId, subject);
    const claim = canClaimProduction(session.identity, session.teamId, subject, show.productionDeliveries);
    if (!open && !claim) return [];
    const teamId = resolveOperatingTeamId(session, show);
    const delivery = show.productionDeliveries.find(d => d.teamId === teamId);
    const status = resolveProductionStatus(show.productionMode, !!delivery);
    if (open && count) {
      summary.total++;
      if (status.key === 'OPEN') summary.inProduction++;
      if (delivery) summary.delivered++;
      if (subject.confirmed && subject.phase === 'ACTIVE' && show.productionMode === 'UNASSIGNED') {
        summary.pendingAssignment++;
      }
    }
    artistsMap.set(show.artistId, show.artist.name);
    if (filters.artistId && filters.artistId !== show.artistId) return [];
    const matches = (values: (string | null | undefined)[]) =>
      !needle || normalizeSearchText(values.filter(Boolean).join(' ')).includes(needle);
    const shared = [show.title, show.artist.name, show.city ?? show.venue?.city, show.region ?? show.venue?.region];
    const showClaim = claim && (!filters.status || filters.status === 'AVAILABLE' || filters.status === status.key) && matches(shared);
    const showDetail = open && (!filters.status || filters.status === status.key) &&
      matches([...shared, show.venue?.name, show.productionResponsiblePerson?.name, show.productionTeam?.name]);
    if (!showClaim && !showDetail) return [];
    return [{ show, teamId, showClaim, showDetail, artistOnly: isArtistOnlyProductionView(session.identity, session.teamId, subject) }];
  }
  const candidates: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    const rows = await batch(cursor);
    for (const row of rows) if (select(row, true).length) candidates.push(row.id);
    if (rows.length < 256) break;
    cursor = rows.at(-1)!.id;
  }
  const size = Math.max(1, Math.min(50, filters.limit ?? 50));
  const selected = filters.focus ? candidates.indexOf(filters.focus) : -1;
  const start = selected >= 0 ? Math.floor(selected / size) * size :
    filters.after ? candidates.indexOf(filters.after) + 1 : 0;
  const page = (await batch(undefined, candidates.slice(start, start + size))).flatMap(row => select(row, false));
  const next = start + size < candidates.length ? page.at(-1)?.show.id : undefined;
  const previous = start > size ? candidates[start - size - 1] : start ? '' : undefined;
  const artists = [...artistsMap].map(([id, name]) => ({ id, name })).sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'));

  // Nunca consultar custo, recebedor ou pagamento para o cartão aberto ou a visão do artista.
  const pairs = page.filter(row => row.showDetail && !row.artistOnly)
    .map(row => ({ showId: row.show.id, ownerTeamId: row.teamId }));
  const entries = !pairs.length ? [] : await tx.productionEntry.findMany({
    where: { removedAt: null, OR: pairs },
    select: {
      showId: true, kind: true, amountCents: true, funding: true, costCategory: true,
      payeeIsNineOrg: true, receiverPersonId: true, payeeNameFree: true,
      personId: true, payeeNameSnapshot: true, removedAt: true,
      payments: { select: { amountCents: true, divergence: true, voidedAt: true } },
    },
  });
  const artistPairs = page.filter(row => row.showDetail && row.artistOnly)
    .map(row => ({ showId: row.show.id, ownerTeamId: row.teamId }));
  const counts = !artistPairs.length ? [] : await tx.productionEntry.groupBy({
    by: ['showId'], where: { removedAt: null, kind: 'TEAM', OR: artistPairs }, _count: true,
  });
  const available = page.flatMap(({ show, showClaim }) => {
    if (!showClaim) return [];
    return [{
      id: show.id, revision: show.revision, artistName: show.artist.name, title: show.title,
      date: show.commercialDate, clockTime: show.clockTime, overnight: show.overnight,
      effectiveDate: show.effectiveDate, city: show.city ?? show.venue?.city ?? null,
      region: show.region ?? show.venue?.region ?? null,
    }];
  });

  const items = page.filter(row => row.showDetail)
    .map(({show, teamId: operatingTeamId, artistOnly}) => {
      const authShow = toProductionAuthShow(show, today);
      const delivery = show.productionDeliveries.find(d => d.teamId === operatingTeamId) ?? null;
      const status = resolveProductionStatus(show.productionMode, Boolean(delivery));
      const teamEntries = entries.filter(e => e.showId === show.id);
      const calcInputs: EntryCalculationInput[] = teamEntries.map(e => ({
        kind: e.kind,
        amountCents: e.amountCents,
        funding: e.funding,
        costCategory: e.costCategory,
        hasPayee: Boolean(e.payeeIsNineOrg || e.receiverPersonId || e.payeeNameFree || e.personId || e.payeeNameSnapshot),
        removed: e.removedAt !== null,
        payments: e.payments.map(p => ({
          amountCents: p.amountCents,
          divergence: p.divergence,
          voided: p.voidedAt !== null,
        })),
      }));
      const totals = computeProductionTotals(calcInputs);
      const responsibleLabel =
        show.productionMode === 'INTERNAL'
          ? show.productionResponsiblePerson?.name ?? 'Produção interna · sem responsável'
          : show.productionMode === 'EXTERNAL' && show.productionTeam
            ? `Produção · ${show.productionTeam.name}`
            : PRODUCTION_MODE_LABELS[show.productionMode];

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
        phase: authShow.phase,
        confirmed: authShow.confirmed,
        productionMode: show.productionMode,
        productionTeamId: show.productionTeamId,
        productionTeamName: show.productionTeam?.name ?? null,
        productionResponsiblePersonId: show.productionResponsiblePersonId,
        productionResponsibleName: responsibleLabel,
        statusKey: status.key,
        statusLabel: status.label,
        statusTone: status.tone,
        deliveredAt: delivery?.deliveredAt.toISOString() ?? null,
        isArtistOnly: artistOnly,
        teamCount: artistOnly ? counts.find(row => row.showId === show.id)?._count ?? 0 : totals.teamCount,
        expenseCount: artistOnly ? 0 : totals.expenseCount,
        knownCostCents: artistOnly ? null : serializeBigInt(totals.costCents),
        dueCents: artistOnly ? null : serializeBigInt(totals.dueCents),
        paidCents: artistOnly ? null : serializeBigInt(totals.paidCents),
        unknownCount: artistOnly ? 0 : totals.unknownCount,
      };
    });
  return {
    summary,
    artists,
    items,
    available,
    next,
    previous,
    totalMatches: candidates.length,
    hasEmptyRoleScope: !session.identity.nineAdmin && artistsForAction(session.identity, session.teamId, 'production.read').length === 0,
    pendingAssignmentCount: summary.pendingAssignment,
  };
}

export async function getProductionShowDetail(tx: Tx, session: Session, showId: string) {
  if (!canAct(session.identity, session.teamId, 'production.read')) throw forbidden();
  const show = await loadShowForProduction(tx, showId);
  if (!show) return null;
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const ownedCosts = new Set(show.productionEntries.map(e => e.ownerTeamId));
  const ownFinance = canOpenShowFinance(session.identity, session.teamId, authShow, ownedCosts);
  if (!canOpenShowProduction(session.identity, session.teamId, authShow) && !ownFinance) return null;

  const operatingTeamId = resolveOperatingTeamId(session, show);
  const artistOnly = isArtistOnlyProductionView(session.identity, session.teamId, authShow);
  const delivery = show.productionDeliveries.find(d => d.teamId === operatingTeamId) ?? null;
  const hasTeamDelivery = Boolean(delivery);
  const latestClosure = await tx.showFinancialClosure.findFirst({
    where: { showId: show.id, teamId: operatingTeamId },
    orderBy: { version: 'desc' },
    select: { version: true, reviewOpen: true },
  });
  const hasFinancialClosure = Boolean(latestClosure);
  const financialClosedLocked = Boolean(latestClosure && !latestClosure.reviewOpen);

  const canAssign = canAssignProduction(session.identity, session.teamId, authShow);
  const canEditProdRaw = canEditShowProduction(session.identity, session.teamId, authShow, hasTeamDelivery);
  const canEditProd = canEditProdRaw && !(hasFinancialClosure && !session.identity.nineAdmin) && !financialClosedLocked;
  const effectiveDeliverTeamId =
    session.teamId !== null
      ? session.teamId
      : show.productionMode === 'INTERNAL'
        ? show.productionTeamId
        : null;
  const canDeliver = canDeliverShowProduction(
    session.identity,
    session.teamId,
    authShow,
    hasTeamDelivery,
    effectiveDeliverTeamId,
  );
  const canOpenFinance = !artistOnly && (ownFinance || canOpenShowFinanceHandoff(session.identity, session.teamId, authShow));
  const canEditFinance = !artistOnly && canEditShowFinanceHandoff(session.identity, session.teamId, authShow);

  const isOwnActiveProductionTeam =
    (show.productionMode === 'INTERNAL' || show.productionMode === 'EXTERNAL') &&
    show.productionTeamId === operatingTeamId;
  const requiresNineCostAck =
    !isOwnActiveProductionTeam ||
    (show.financeMode === 'EXTERNAL' && show.financeTeamId !== operatingTeamId) ||
    show.financeMode === 'NONE';

  const status = resolveProductionStatus(show.productionMode, hasTeamDelivery);
  const scopedActiveEntries = show.productionEntries.filter(
    e => e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );

  const responsibleLabel =
    show.productionMode === 'INTERNAL'
      ? show.productionResponsiblePerson?.name ?? 'Produção interna · sem responsável'
      : show.productionMode === 'EXTERNAL' && show.productionTeam
        ? `Produção · ${show.productionTeam.name}`
        : PRODUCTION_MODE_LABELS[show.productionMode];

  // Visão estritamente restrita do Artista: apenas nomes e funções da equipe + dados do evento.
  if (artistOnly) {
    const teamEntries = scopedActiveEntries
      .filter(e => e.kind === 'TEAM')
      .map(e => ({
        id: e.id,
        revision: e.revision,
        kind: 'TEAM' as const,
        displayName: entryDisplayName(e),
        description: e.description || null,
      }));
    return {
      id: show.id,
      revision: show.revision,
      dealId: show.dealId,
      artistId: show.artistId,
      artistName: show.artist.name,
      title: show.title,
      commercialDate: show.commercialDate,
      clockTime: show.clockTime,
      overnight: show.overnight,
      effectiveDate: show.effectiveDate,
      durationMinutes: show.durationMinutes,
      venue: show.venue
        ? {
            id: show.venue.id,
            name: show.venue.name,
            city: show.venue.city,
            region: show.venue.region,
            street: show.venue.street,
            addressNumber: show.venue.addressNumber,
            contactName: show.venue.contactName,
            contactPhone: show.venue.contactPhone,
          }
        : null,
      city: show.city ?? show.venue?.city ?? null,
      region: show.region ?? show.venue?.region ?? null,
      country: show.country ?? show.venue?.country ?? null,
      riderTitle: show.riderTitle,
      riderText: show.riderText,
      hospitalityRiderTitle: show.hospitalityRiderTitle,
      hospitalityRiderText: show.hospitalityRiderText,
      phase: authShow.phase,
      confirmed: authShow.confirmed,
      productionMode: show.productionMode,
      productionTeamId: show.productionTeamId,
      productionTeamName: show.productionTeam?.name ?? null,
      productionResponsiblePersonId: show.productionResponsiblePersonId,
      productionResponsibleName: responsibleLabel,
      financeMode: show.financeMode,
      financeTeamId: show.financeTeamId,
      financeTeamName: show.financeTeam?.name ?? null,
      statusKey: status.key,
      statusLabel: status.label,
      statusTone: status.tone,
      isArtistOnly: true,
      canAssign: false,
      canEditProduction: false,
      canDeliver: false,
      canOpenFinance: false,
      canEditFinance: false,
      requiresNineCostAck: false,
      operatingTeamId,
      totals: {
        teamCount: teamEntries.length,
        expenseCount: 0,
        costCents: null,
        teamCents: null,
        expensesCents: null,
        paidCents: null,
        previouslyPaidCents: null,
        dueCents: null,
        resourcesTotalCents: null,
        unknownCount: 0,
        pendingCount: 0,
      },
      delivery: null,
      deliveryReview: null,
      entries: teamEntries,
      resources: [],
      history: [],
      peopleCatalog: [],
      priorShows: [],
      assignableProducers: [],
      assignableTeams: [],
    };
  }

  const history = await tx.productionHistoryEvent.findMany({
    where: { showId, OR: [{ teamId: null }, { teamId: operatingTeamId }] },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    include: { actorPerson: { select: { name: true } } },
  });
  const scopedResources = show.productionResources.filter(r => r.teamId === operatingTeamId);
  const totals = computeProductionTotals(
    scopedActiveEntries.map(toCalcInput),
    scopedResources.map(r => r.amountCents),
  );

  const mappedEntries = scopedActiveEntries.map(e => {
    const calc = toCalcInput(e);
    const details = resolveEntryPaymentDetails(toDestSnapshotInput(e));
    const bal = computeEntryBalance(calc);
    const quote = directPaymentQuoteForEntry({ ...calc, ...toDestSnapshotInput(e) });
    const activePays = activePaymentsOf(e);
    const lockedPayee = activePays.length > 0 || !isExternalDue(calc);
    const canRemove = activePays.length === 0 && isExternalDue(calc) && e.funding !== 'REFUND';
    return {
      id: e.id,
      revision: e.revision,
      kind: e.kind,
      displayName: entryDisplayName(e),
      personId: e.personId,
      personName: e.person?.name ?? null,
      personReference: e.person?.reference ?? null,
      receiverId: e.receiverPersonId,
      receiverName: e.receiverPerson?.name ?? null,
      payeeIsNineOrg: e.payeeIsNineOrg,
      payeeNameFree: e.payeeNameFree,
      description: e.description || null,
      amountCents: serializeBigInt(e.amountCents),
      funding: e.funding,
      costCategory: e.costCategory,
      nineCost: e.nineResponsibilityConfirmed,
      note: e.note,
      proofDocument:
        e.proofDocument && ((session.identity.nineAdmin && session.teamId === null) || e.proofDocument.ownerTeamId === operatingTeamId)
          ? {
              id: e.proofDocument.id,
              originalName: e.proofDocument.originalName,
              mimeType: e.proofDocument.mimeType,
              byteSize: e.proofDocument.byteSize,
              sha256: e.proofDocument.sha256,
            }
          : null,
      destinationOverride: e.destinationOverride,
      paymentDetails: details,
      balanceCents: serializeBigInt(bal),
      hasDivergence: hasPaymentDivergence(calc),
      lockedPayee,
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
        voidedNote: p.voidedReason,
        recordedByName: p.recordedByPerson.name,
        createdAt: p.recordedAt.toISOString(),
      })),
    };
  });

  const deliveryReview = computeDeliveryReview(
    mappedEntries.map(e => ({
      kind: e.kind,
      removed: false,
      recipientName: e.paymentDetails.recipientName,
      destination: e.paymentDetails.recorded.destination,
      hasProof: Boolean(e.proofDocument),
    })),
  );

  const peopleCatalog = canEditProd || canEditFinance ? await loadAuthorizedPeopleCatalog(tx, operatingTeamId) : [];

  let priorShows: Array<{
    id: string;
    title: string;
    commercialDate: string | null;
    effectiveDate: string | null;
    clockTime: string | null;
    teamEntries: Array<{
      id: string;
      personId: string | null;
      name: string;
      description: string | null;
      amountCents: string | null;
      alreadyInShow: boolean;
    }>;
  }> = [];

  if (canEditProd && show.productionMode === 'INTERNAL' && show.effectiveDate) {
    const occupied = new Set(
      scopedActiveEntries
        .filter(e => e.kind === 'TEAM')
        .map(e => e.personId ?? normalizeSearchText(e.payeeNameFree)),
    );
    const candidates = await tx.show.findMany({
      where: {
        id: { not: show.id },
        artistId: show.artistId,
        confirmedEvidenceId: { not: null },
        deal: { team: participant },
        effectiveDate: { not: null, lte: show.effectiveDate },
        productionEntries: { some: { ownerTeamId: operatingTeamId, kind: 'TEAM', removedAt: null } },
      },
      include: {
        artist: { select: { personId: true } },
        deal: { select: { teamId: true } },
        productionEntries: {
          where: { ownerTeamId: operatingTeamId, kind: 'TEAM', removedAt: null },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: { person: { select: { name: true } } },
        },
      },
      orderBy: [{ effectiveDate: 'desc' }, { clockTime: 'desc' }, { id: 'asc' }],
      take: 25,
    });
    priorShows = candidates
      .filter(cand => {
        const candAuth = toProductionAuthShow(cand, today);
        if (!canOpenShowProduction(session.identity, session.teamId, candAuth)) return false;
        if (!cand.effectiveDate || !show.effectiveDate) return false;
        if (cand.effectiveDate < show.effectiveDate) return true;
        return Boolean(cand.effectiveDate === show.effectiveDate && cand.clockTime && show.clockTime && cand.clockTime < show.clockTime);
      })
      .map(cand => ({
        id: cand.id,
        title: cand.title,
        commercialDate: cand.commercialDate,
        effectiveDate: cand.effectiveDate,
        clockTime: cand.clockTime,
        teamEntries: cand.productionEntries.map(pe => {
          const name = pe.person?.name ?? pe.payeeNameFree ?? pe.payeeNameSnapshot ?? 'Profissional';
          const key = pe.personId ?? normalizeSearchText(pe.payeeNameFree);
          return {
            id: pe.id,
            personId: pe.personId,
            name,
            description: pe.description || null,
            amountCents: serializeBigInt(pe.amountCents),
            alreadyInShow: occupied.has(key),
          };
        }),
      }));
  }

  let assignableProducers: Array<{ personId: string; name: string; teamId: string; teamName: string }> = [];
  let assignableTeams: Array<{ id: string; name: string; organizationName: string; isNineOrg: boolean }> = [];
  if (canAssign) {
    const teamWhere = session.identity.nineAdmin
      ? { ...participant }
      : { ...participant, id: session.teamId ?? '__none__' };
    const [teams, memberships] = await Promise.all([
      tx.team.findMany({
        where: teamWhere,
        select: { id: true, name: true, organization: { select: { name: true, systemKey: true } } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      tx.membership.findMany({
        where: {
          role: 'PRODUCER',
          active: true,
          team: teamWhere,
          person: { inEnvironment: true },
          artists: { some: { artistId: show.artistId } },
        },
        select: {
          personId: true,
          teamId: true,
          person: { select: { name: true } },
          team: { select: { name: true } },
        },
        orderBy: [{ person: { name: 'asc' } }],
      }),
    ]);
    assignableTeams = teams.map(t => ({
      id: t.id,
      name: t.name,
      organizationName: t.organization.name,
      isNineOrg: t.organization.systemKey === 'NINE',
    }));
    assignableProducers = memberships.map(m => ({
      personId: m.personId,
      name: m.person.name,
      teamId: m.teamId,
      teamName: m.team.name,
    }));
  }

  const postDelivery = delivery
    ? summarizePostDeliveryChanges(
        delivery.deliveredAt,
        operatingTeamId,
        show.productionEntries.map(e => ({
          id: e.id,
          ownerTeamId: e.ownerTeamId,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
          removedAt: e.removedAt,
        })),
        history.map(h => ({
          at: h.at,
          teamId: h.teamId,
          entryId: h.entryId,
          label: h.label,
          actorName: h.actorPerson.name,
        })),
      )
    : null;
  const lateAdjustmentsCount = postDelivery?.totalCount ?? 0;

  return {
    id: show.id,
    revision: show.revision,
    dealId: show.dealId,
    artistId: show.artistId,
    artistName: show.artist.name,
    title: show.title,
    commercialDate: show.commercialDate,
    clockTime: show.clockTime,
    overnight: show.overnight,
    effectiveDate: show.effectiveDate,
    durationMinutes: show.durationMinutes,
    venue: show.venue
      ? {
          id: show.venue.id,
          name: show.venue.name,
          city: show.venue.city,
          region: show.venue.region,
          street: show.addressOverride ?? show.venue.street,
          addressNumber: show.addressOverride ? null : show.venue.addressNumber,
          contactName: show.contactNameOverride ?? show.venue.contactName,
          contactPhone: show.contactPhoneOverride ?? show.venue.contactPhone,
        }
      : (show.contactNameOverride || show.contactPhoneOverride || show.addressOverride)
        ? {
            id: '',
            name: 'Local do evento',
            city: show.city,
            region: show.region,
            street: show.addressOverride,
            addressNumber: null,
            contactName: show.contactNameOverride,
            contactPhone: show.contactPhoneOverride,
          }
        : null,
    contactNameOverride: show.contactNameOverride,
    contactPhoneOverride: show.contactPhoneOverride,
    addressOverride: show.addressOverride,
    city: show.city ?? show.venue?.city ?? null,
    region: show.region ?? show.venue?.region ?? null,
    country: show.country ?? show.venue?.country ?? null,
    riderTitle: show.riderTitle,
    riderText: show.riderText,
    hospitalityRiderTitle: show.hospitalityRiderTitle,
    hospitalityRiderText: show.hospitalityRiderText,
    phase: authShow.phase,
    confirmed: authShow.confirmed,
    productionMode: show.productionMode,
    productionTeamId: show.productionTeamId,
    productionTeamName: show.productionTeam?.name ?? null,
    productionResponsiblePersonId: show.productionResponsiblePersonId,
    productionResponsibleName: responsibleLabel,
    financeMode: show.financeMode,
    financeTeamId: show.financeTeamId,
    financeTeamName: show.financeTeam?.name ?? null,
    statusKey: status.key,
    statusLabel: status.label,
    statusTone: status.tone,
    isArtistOnly: false,
    canAssign,
    canEditProduction: canEditProd,
    canDeliver,
    canOpenFinance,
    canEditFinance,
    requiresNineCostAck,
    hasFinancialClosure,
    financialClosedLocked,
    lateAdjustmentsCount,
    lateRemovedCount: postDelivery?.removedCount ?? 0,
    lateLatestActorName: postDelivery?.latestActorName ?? null,
    operatingTeamId,
    totals: {
      teamCount: totals.teamCount,
      expenseCount: totals.expenseCount,
      costCents: totals.costCents.toString(),
      teamCents: totals.teamCents.toString(),
      expensesCents: totals.expensesCents.toString(),
      paidCents: totals.paidCents.toString(),
      previouslyPaidCents: totals.previouslyPaidCents.toString(),
      dueCents: totals.dueCents.toString(),
      resourcesTotalCents: totals.resourcesTotalCents.toString(),
      unknownCount: totals.unknownCount,
      pendingCount: totals.pendingCount,
    },
    delivery: delivery
      ? {
          id: delivery.id,
          teamId: delivery.teamId,
          deliveredByName: delivery.deliveredByPerson.name,
          deliveredAt: delivery.deliveredAt.toISOString(),
          costCents: delivery.knownCostCents.toString(),
          unknownCount: delivery.unknownCount,
          entryCount: delivery.entryCount,
          snapshot: delivery.snapshot,
        }
      : null,
    deliveryReview,
    entries: mappedEntries,
    resources: scopedResources.map(r => ({
      id: r.id,
      amountCents: r.amountCents.toString(),
      occurredAt: r.providedAt,
      recipientName: r.recipientName,
      note: r.note,
      recordedByName: r.recordedByPerson.name,
      createdAt: r.recordedAt.toISOString(),
    })),
    history: history
      .map(h => ({
        id: h.id,
        label: h.label,
        detail: h.detail,
        actorName: h.actorPerson.name,
        at: h.at.toISOString(),
      })),
    peopleCatalog,
    priorShows,
    assignableProducers,
    assignableTeams,
  };
}

// ============================================================================
// Mutações de Produção (executadas dentro de withAuthority)
// ============================================================================

// Executado com a sessão relida sob AuthorityGate, inclusive após revogação.
export async function claimProduction(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.claim' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  const { teamId, identity } = session;
  if (!show || !teamId || show.productionTeamId !== teamId ||
      !artistsForAction(identity, teamId, 'production.operate').includes(show.artistId)) throw forbidden();

  const conflict = () => new Problem(409, 'A responsabilidade ou a situação do show mudou. Atualize a lista de Produção.');
  if (!canClaimProduction(identity, teamId, toProductionAuthShow(show, todaySaoPaulo()), show.productionDeliveries)) {
    throw conflict();
  }
  const result = await tx.show.updateMany({
    where: {
      id: show.id, revision: cmd.showRevision, productionTeamId: teamId,
      productionResponsiblePersonId: null, phase: 'ACTIVE', confirmedEvidenceId: { not: null },
    },
    data: { productionResponsiblePersonId: identity.personId, revision: { increment: 1 } },
  });
  if (!result.count) throw conflict();
  await recordProductionHistory(tx, session, {
    showId: show.id, teamId, label: 'Produção assumida', detail: session.name,
  });
  await auditLog(tx, session, {
    teamId, action: cmd.action, entity: 'show', entityId: show.id, label: show.title,
    before: { productionResponsiblePersonId: null },
    after: { productionResponsiblePersonId: identity.personId },
  });
  return { id: show.id, revision: cmd.showRevision + 1 };
}

export async function assignProduction(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.assign' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  if (!canAssignProduction(session.identity, session.teamId, authShow)) {
    throw forbidden();
  }
  if (show.revision !== cmd.showRevision) throw changed();

  const editProduction = cmd.productionMode !== undefined;
  const editFinance = cmd.financeMode !== undefined || cmd.financeTeamId !== undefined;
  if (!editProduction && (cmd.productionTeamId !== undefined || cmd.productionResponsiblePersonId !== undefined)) {
    throw new Problem(422, 'Informe a responsabilidade de Produção que deseja alterar.');
  }
  if (!editProduction && !editFinance) throw new Problem(422, 'Nenhuma responsabilidade informada.');
  const nextMode: ProductionMode = cmd.productionMode ?? show.productionMode;
  let nextTeamId: string | null = editProduction ? cmd.productionTeamId ?? null : show.productionTeamId;
  let nextResponsibleId: string | null = editProduction ? cmd.productionResponsiblePersonId ?? null : show.productionResponsiblePersonId;
  if (editProduction) {
    if (!canChangeResponsibilityTeam(session.identity.nineAdmin, session.teamId, show.productionTeamId, nextTeamId)) throw forbidden();


    if (!session.identity.nineAdmin) {
      if (nextTeamId && nextTeamId !== session.teamId) {
        throw new Problem(403, 'Mudança de responsabilidade para outra equipe exige ADMIN Nine.');
      }
      if (nextMode === 'INTERNAL') {
        nextTeamId = session.teamId;
      } else if (nextMode === 'EXTERNAL') {
        nextTeamId = show.productionTeamId ?? session.teamId;
      }
    }

    if (nextMode === 'INTERNAL') {
      nextTeamId = nextTeamId ?? session.teamId ?? show.artistTeamId;
      if (!nextTeamId) throw new Problem(422, 'Selecione a equipe de Produção.');
      const team = await tx.team.findFirst({
        where: { id: nextTeamId, ...participant },
        select: { id: true, name: true, organization: { select: { systemKey: true } } },
      });
      if (!team) throw new Problem(404, 'Selecione uma equipe participante válida.');
      if (team.organization.systemKey !== 'NINE') {
        throw new Problem(422, 'Produção interna pertence exclusivamente a uma equipe da organização Nine.');
      }
      if (nextResponsibleId) {
        const producer = await tx.membership.findFirst({
          where: {
            personId: nextResponsibleId,
            teamId: team.id,
            role: 'PRODUCER',
            active: true,
            person: { inEnvironment: true },
            artists: { some: { artistId: show.artistId } },
          },
          select: { personId: true },
        });
        if (!producer) {
          throw new Problem(422, 'Selecione um produtor ativo nesta equipe com escopo para o artista do show.');
        }
      }
    } else if (nextMode === 'EXTERNAL') {
      if (nextTeamId) {
        const team = await tx.team.findFirst({
          where: { id: nextTeamId, ...participant },
          select: { id: true, organization: { select: { systemKey: true } } },
        });
        if (!team) throw new Problem(404, 'Selecione uma equipe externa participante válida.');
        if (team.organization.systemKey === 'NINE') {
          throw new Problem(422, 'Equipes da organização Nine devem ser atribuídas em modo interno.');
        }
        if (nextResponsibleId) {
          const producer = await tx.membership.findFirst({
            where: {
              personId: nextResponsibleId,
              teamId: team.id,
              role: 'PRODUCER',
              active: true,
              person: { inEnvironment: true },
              artists: { some: { artistId: show.artistId } },
            },
            select: { personId: true },
          });
          if (!producer) {
            throw new Problem(422, 'O produtor selecionado não pertence ao escopo desta equipe e artista.');
          }
        }
      } else {
        nextResponsibleId = null;
      }
    } else {
      nextTeamId = null;
      nextResponsibleId = null;
    }

  }

  const nextFinanceMode: ProductionMode = cmd.financeMode ?? show.financeMode;
  let nextFinanceTeamId: string | null =
    cmd.financeTeamId !== undefined ? cmd.financeTeamId : show.financeTeamId;
  if (editFinance) {
    if (!canChangeResponsibilityTeam(session.identity.nineAdmin, session.teamId, show.financeTeamId, nextFinanceTeamId)) throw forbidden();
    if (!session.identity.nineAdmin && nextFinanceTeamId && nextFinanceTeamId !== session.teamId) {
      throw new Problem(403, 'Mudança de escopo financeiro para outra equipe exige ADMIN Nine.');
    }
    if (nextFinanceMode === 'UNASSIGNED' || nextFinanceMode === 'NONE') {
      nextFinanceTeamId = null;
    } else if (nextFinanceTeamId) {
      const fTeam = await tx.team.findFirst({
        where: { id: nextFinanceTeamId, ...participant },
        select: { id: true, organization: { select: { systemKey: true } } },
      });
      if (!fTeam) throw new Problem(404, 'Selecione uma equipe financeira participante válida.');
      if (nextFinanceMode === 'INTERNAL' && fTeam.organization.systemKey !== 'NINE') {
        throw new Problem(422, 'Financeiro interno pertence exclusivamente a uma equipe da organização Nine.');
      }
      if (nextFinanceMode === 'EXTERNAL' && fTeam.organization.systemKey === 'NINE') {
        throw new Problem(422, 'Equipes da organização Nine devem operar Financeiro em modo interno.');
      }
    }
  }

  const productionChanged = show.productionMode !== nextMode || show.productionTeamId !== nextTeamId || show.productionResponsiblePersonId !== nextResponsibleId;
  const financeChanged = show.financeMode !== nextFinanceMode || show.financeTeamId !== nextFinanceTeamId;
  if (!productionChanged && !financeChanged) return { id: show.id, revision: show.revision };

  const updated = await tx.show.update({
    where: { id: show.id },
    data: {
      productionMode: nextMode,
      productionTeamId: nextTeamId,
      productionResponsiblePersonId: nextResponsibleId,
      financeMode: nextFinanceMode,
      financeTeamId: nextFinanceTeamId,
      revision: { increment: 1 },
    },
    select: {
      id: true,
      revision: true,
      productionResponsiblePerson: { select: { name: true } },
      productionTeam: { select: { name: true } },
      financeTeam: { select: { name: true } },
    },
  });

  const beforeDesc = show.productionResponsiblePerson?.name ?? PRODUCTION_MODE_LABELS[show.productionMode];
  const afterDesc =
    updated.productionResponsiblePerson?.name ??
    (nextMode === 'EXTERNAL' && updated.productionTeam
      ? `Produção · ${updated.productionTeam.name}`
      : PRODUCTION_MODE_LABELS[nextMode]);

  if (productionChanged) await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: nextTeamId ?? show.productionTeamId ?? session.teamId,
    label: 'Responsabilidade de Produção alterada',
    detail: `${beforeDesc} → ${afterDesc}`,
  });
  if (financeChanged) await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: nextFinanceTeamId ?? show.financeTeamId ?? session.teamId,
    label: 'Responsabilidade financeira alterada',
    detail: `${show.financeTeam?.name ?? PRODUCTION_MODE_LABELS[show.financeMode]} → ${updated.financeTeam?.name ?? PRODUCTION_MODE_LABELS[nextFinanceMode]}`,
  });

  await auditLog(tx, session, {
    teamId: nextTeamId ?? show.deal.teamId,
    action: 'production.assign',
    entity: 'show',
    entityId: show.id,
    label: show.title,
    before: {
      productionMode: show.productionMode,
      productionTeamId: show.productionTeamId,
      productionResponsiblePersonId: show.productionResponsiblePersonId,
      financeMode: show.financeMode,
      financeTeamId: show.financeTeamId,
    },
    after: {
      productionMode: nextMode,
      productionTeamId: nextTeamId,
      productionResponsiblePersonId: nextResponsibleId,
      financeMode: nextFinanceMode,
      financeTeamId: nextFinanceTeamId,
    },
  });

  return { id: updated.id, revision: updated.revision };
}

// A ficha institucional acompanha o lançamento escolhido. Uma despesa
// explicitamente assumida pela Nine continua pertencendo à Nine (ADV10).
function costTeam(session: Session, show: LoadedShow, entryId?: string | null, useFinance = false) {
  if (!session.teamId && session.identity.nineAdmin) {
    const owner = entryId && show.productionEntries.find(row => row.id === entryId)?.ownerTeamId;
    if (owner) return owner;
    if (useFinance && show.financeTeamId && ['INTERNAL', 'EXTERNAL'].includes(show.financeMode)) return show.financeTeamId;
  }
  return resolveOperatingTeamId(session, show);
}

async function protectClosedResult(tx: Tx, showId: string, teamId: string) {
  const closures = await tx.showFinancialClosure.findMany({
    where: { showId, teamId: { not: teamId } }, orderBy: { version: 'desc' },
    select: { teamId: true, snapshot: true, reviewOpen: true },
  });
  const seen = new Set<string>();
  for (const row of closures) {
    if (seen.has(row.teamId)) continue;
    seen.add(row.teamId);
    const owner = (row.snapshot as { economicTeamId?: string } | null)?.economicTeamId;
    if (owner === row.teamId && !row.reviewOpen) {
      throw new Problem(409, 'O custo altera um resultado já fechado. Abra a revisão na equipe responsável pela apuração.');
    }
  }
}

async function assertShowFinanceNotClosed(
  tx: Tx,
  showId: string,
  teamId: string,
  opts?: { area?: 'producao' | 'financeiro'; nineAdmin?: boolean },
) {
  const latest = await tx.showFinancialClosure.findFirst({
    where: { showId, teamId },
    orderBy: { version: 'desc' },
    select: { version: true, reviewOpen: true },
  });
  if (latest && !latest.reviewOpen) {
    throw new Problem(
      409,
      `Este Show está fechado na versão v${latest.version}. Peça ao Financeiro para abrir a revisão antes de alterar custos ou pagamentos.`,
    );
  }
  if (latest && opts?.area === 'producao' && !opts?.nineAdmin) {
    throw new Problem(
      409,
      `Este Show já possui fechamento financeiro (v${latest.version}). Alterações na revisão v2 ficam com o Financeiro autorizado ou ADMIN Nine.`,
    );
  }
}

function requireCostEditor(
  session: Session,
  authShow: ProductionShowAuthSubject,
  area: 'producao' | 'financeiro',
  hasTeamDelivery: boolean,
) {
  if (area === 'financeiro') {
    if (!canEditShowFinanceHandoff(session.identity, session.teamId, authShow)) {
      throw new Problem(403, 'Show fora do seu escopo financeiro de edição ou encerrado.');
    }
    return;
  }
  if (!canEditShowProduction(session.identity, session.teamId, authShow, hasTeamDelivery)) {
    throw new Problem(
      403,
      hasTeamDelivery
        ? 'A prestação já foi entregue ao Financeiro. Alterações posteriores exigem o Financeiro ou ADMIN Nine.'
        : 'A edição de Produção está fora do seu escopo para este show.',
    );
  }
}

export async function saveProductionEntry(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.entry.save' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const operatingTeamId = costTeam(session, show, cmd.entryId, cmd.area === 'financeiro' && !cmd.nineCost);
  const delivery = show.productionDeliveries.find(d => d.teamId === operatingTeamId) ?? null;
  const hasTeamDelivery = Boolean(delivery);

  requireCostEditor(session, authShow, cmd.area, hasTeamDelivery);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId, { area: cmd.area, nineAdmin: session.identity.nineAdmin });

  if (!cmd.entryId && cmd.requestId) {
    const existingByReq = await tx.productionEntry.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, showId: true, ownerTeamId: true, revision: true },
    });
    if (existingByReq) {
      if (existingByReq.showId !== show.id || existingByReq.ownerTeamId !== operatingTeamId) throw forbidden();
      return { id: existingByReq.id, revision: existingByReq.revision };
    }
  }

  const existing = cmd.entryId
    ? show.productionEntries.find(e => e.id === cmd.entryId && e.ownerTeamId === operatingTeamId && e.removedAt === null) ?? null
    : null;
  if (cmd.entryId && !existing) throw new Problem(404, 'Lançamento indisponível neste escopo.');
  if (existing && cmd.entryRevision !== undefined && cmd.entryRevision !== null && existing.revision !== cmd.entryRevision) {
    throw changed();
  }

  const isOwnActiveProductionTeam =
    (show.productionMode === 'INTERNAL' || show.productionMode === 'EXTERNAL') &&
    show.productionTeamId === operatingTeamId;
  const needsNineAck =
    !isOwnActiveProductionTeam ||
    (show.financeMode === 'EXTERNAL' && show.financeTeamId !== operatingTeamId) ||
    show.financeMode === 'NONE';
  const assignedFinance = cmd.area === 'financeiro' && show.financeTeamId === operatingTeamId &&
    show.financeMode === 'EXTERNAL';
  if (!existing && !assignedFinance && needsNineAck && cmd.nineCost !== true) {
    throw new Problem(422, 'Confirme a responsabilidade da Nine por este custo específico.');
  }

  const kind = existing?.kind ?? cmd.kind;
  const description = (cmd.description ?? '').trim().slice(0, 160);
  if (kind === 'EXPENSE' && !description) {
    throw new Problem(422, 'Descreva a despesa.');
  }

  let amountCents: bigint | null = null;
  try {
    amountCents = parseCents(cmd.amount ?? null, 'Valor');
  } catch (error) {
    domainError(error);
  }
  if (amountCents !== null && amountCents < 0n) {
    throw new Problem(422, 'Informe um valor maior ou igual a zero.');
  }

  let nextProofDocId = existing?.proofDocumentId ?? null;
  if (cmd.clearProof) {
    nextProofDocId = null;
  } else if (cmd.proofDocumentId !== undefined && cmd.proofDocumentId !== null) {
    // E72-R01: comprovante só pode ser vinculado se pertencer ao mesmo Show e à mesma equipe operadora (ownerTeamId).
    const proof = await tx.privateDocument.findFirst({
      where: {
        id: cmd.proofDocumentId,
        showId: show.id,
        kind: 'PRODUCTION_PROOF',
        ownerTeamId: operatingTeamId,
      },
      select: { id: true },
    });
    if (!proof) throw new Problem(404, 'Comprovante de despesa indisponível para este show.');
    nextProofDocId = proof.id;
  }

  // E72-R02: autoridade server-side sobre situação financeira (funding) e classificação econômica (costCategory).
  if (cmd.costCategory === 'EXTERNAL_CLIENT' && existing?.costCategory !== 'EXTERNAL_CLIENT') {
    throw new Problem(422, 'Custos pagos diretamente pelo contratante não devem ser lançados como despesa da equipe.');
  }

  const baseFunding = existing?.funding ?? 'DUE';
  const baseCategory = existing?.costCategory ?? 'UNCLASSIFIED';
  let nextFunding = baseFunding;
  let nextCostCategory = baseCategory;

  if (cmd.area === 'producao') {
    if (cmd.funding !== undefined && cmd.funding !== baseFunding) {
      throw new Problem(403, 'Alteração de situação financeira de pagamento ou quitação é exclusiva do Financeiro.');
    }
    if (cmd.costCategory !== undefined && cmd.costCategory !== baseCategory) {
      throw new Problem(403, 'Classificação econômica de custos é exclusiva do Financeiro.');
    }
  } else {
    nextFunding = cmd.funding ?? baseFunding;
    nextCostCategory = cmd.costCategory ?? baseCategory;
    if (
      (nextFunding === 'NINE_PAID' || nextFunding === 'OTHER_PAID') &&
      existing &&
      activePaymentsOf(existing).length > 0
    ) {
      throw new Problem(409, 'Há pagamentos registrados neste lançamento. Confira os pagamentos antes de alterar a situação financeira.');
    }
    if (
      (nextFunding === 'NINE_PAID' || nextFunding === 'OTHER_PAID') &&
      nextFunding !== baseFunding &&
      !(cmd.note && cmd.note.trim())
    ) {
      throw new Problem(
        422,
        'Informe a justificativa do pagamento prévio ou registre o pagamento real no Financeiro.',
      );
    }
  }

  if (
    nextCostCategory === 'EXTERNAL_CLIENT' &&
    ((existing && activePaymentsOf(existing).length > 0) || nextFunding === 'NINE_PAID' || nextFunding === 'REFUND')
  ) {
    throw new Problem(409, 'Confira o pagamento registrado antes de alterar a finalidade.');
  }

  if ((!existing || existing.amountCents !== amountCents || existing.costCategory !== nextCostCategory) &&
      (nextCostCategory !== 'EXTERNAL_CLIENT' || (existing && existing.costCategory !== 'EXTERNAL_CLIENT'))) {
    await protectClosedResult(tx, show.id, operatingTeamId);
  }
  // --- Fase de validação pura (ZERO gravações antes de todas as regras passarem!) ---
  const personIdInput = cmd.personId ?? null;
  const matchedPerson = personIdInput ? await findAuthorizedPerson(tx, operatingTeamId, personIdInput) : null;
  if (personIdInput && !matchedPerson) {
    throw new Problem(404, 'Selecione um profissional disponível no cadastro deste ambiente.');
  }
  if (kind === 'TEAM' && cmd.receiverIsNineOrg && !cmd.otherReceiver) {
    throw new Problem(422, 'Selecione a pessoa que participou da equipe.');
  }

  const personQuery = (cmd.personQuery ?? '').trim();
  const previousFreeName = kind === 'TEAM' && !existing?.personId && personIdInput ? '' : (existing?.payeeNameFree ?? '');
  let pendingNewPerson: { name: string; destination: string | null; destinationType: PaymentDestinationType | null } | null = null;

  if (kind === 'TEAM' && !personIdInput) {
    if (personQuery && (cmd.createPerson === true || cmd.confirmNewPerson === true)) {
      if (personQuery.length > 100) throw new Problem(422, 'O nome deve ter até 100 caracteres.');
      if (isNineOrgName(personQuery)) throw new Problem(422, 'Selecione a pessoa que participou da equipe.');
      const searched = await searchAuthorizedPeopleForTeam(tx, operatingTeamId, personQuery, 20);
      const found = searchCatalogPeople(searched.items, personQuery);
      if (found.ordered.length > 0 && cmd.confirmNewPerson !== true) {
        throw new Problem(
          422,
          'Selecione o cadastro encontrado, complete o nome ou indique que deseja usar o nome digitado como novo.',
        );
      }
      pendingNewPerson = { name: personQuery, destination: null, destinationType: null };
    } else if (personQuery && personQuery !== previousFreeName) {
      throw new Problem(422, 'Selecione o nome encontrado ou confirme o cadastro da nova pessoa antes de salvar.');
    }
  }
  if (kind === 'TEAM' && !personIdInput && !pendingNewPerson && !previousFreeName) {
    throw new Problem(422, 'Informe o profissional da equipe.');
  }

  const otherExplicit = cmd.otherReceiver === true;
  const otherUnchecked = cmd.otherReceiver === false;
  let receiverIdInput = otherUnchecked ? null : (cmd.receiverId ?? null);
  const receiverIsNineOrg = otherUnchecked ? false : Boolean(cmd.receiverIsNineOrg);
  if (receiverIsNineOrg) receiverIdInput = null;
  const matchedReceiver = receiverIdInput
    ? (receiverIdInput === personIdInput ? matchedPerson : await findAuthorizedPerson(tx, operatingTeamId, receiverIdInput))
    : null;
  if (receiverIdInput && !matchedReceiver) {
    throw new Problem(404, 'Selecione um destinatário disponível neste ambiente.');
  }

  const receiverQuery = cmd.receiverQuery === undefined ? null : (cmd.receiverQuery ?? '').trim();
  if (kind === 'EXPENSE' && receiverIdInput && receiverQuery && matchedReceiver?.name !== receiverQuery) {
    receiverIdInput = null;
  }

  let payeeNameFree: string | null = null;
  if (kind === 'TEAM') {
    if (otherExplicit) {
      payeeNameFree = receiverIdInput || receiverIsNineOrg ? null : (receiverQuery || null);
    } else if (otherUnchecked || receiverIdInput || receiverIsNineOrg) {
      payeeNameFree = null;
    } else {
      payeeNameFree = receiverQuery === null || !personIdInput ? (previousFreeName || null) : (receiverQuery || null);
    }
  } else {
    payeeNameFree = receiverIdInput || receiverIsNineOrg ? null : (receiverQuery === null ? (previousFreeName || null) : (receiverQuery || null));
  }

  const destProvided = cmd.destinationProvided === true || cmd.destination !== undefined;
  const destDetails = destProvided
    ? cleanDestination(cmd.destination, cmd.destinationType)
    : existing?.destinationOverride
      ? cleanDestination(existing.destinationValue, existing.destinationType as PaymentDestinationType | null)
      : { destination: null, destinationType: null };

  if (kind === 'TEAM' && otherExplicit && destDetails.destination && !receiverIdInput && !receiverIsNineOrg && !payeeNameFree) {
    throw new Problem(422, 'Identifique quem recebe este Pix.');
  }

  let pendingNewReceiver: { name: string; destination: string | null; destinationType: PaymentDestinationType | null } | null = null;
  if (kind === 'EXPENSE' && cmd.saveReceiver === true && !receiverIdInput && !receiverIsNineOrg && payeeNameFree) {
    if (isNineOrgName(payeeNameFree)) throw new Problem(422, 'Selecione Nine Shows como recebedor institucional.');
    if (payeeNameFree.length > 100) throw new Problem(422, 'O nome do destinatário deve ter até 100 caracteres.');
    pendingNewReceiver = { name: payeeNameFree, ...destDetails };
  }

  if (pendingNewPerson && !otherExplicit) {
    pendingNewPerson.destination = destDetails.destination;
    pendingNewPerson.destinationType = destDetails.destinationType;
  }

  const linkedTargetId = receiverIsNineOrg
    ? null
    : receiverIdInput || (kind === 'TEAM' && !otherExplicit && !payeeNameFree ? personIdInput : null);
  const linkedTarget = linkedTargetId
    ? (linkedTargetId === receiverIdInput ? matchedReceiver : linkedTargetId === personIdInput ? matchedPerson : null)
    : null;

  let pendingPixUpdate: { personId: string; personName: string; destination: string | null; destinationType: PaymentDestinationType | null } | null = null;
  let destinationOverride = false;
  let destinationValue: string | null = null;
  let destinationType: PaymentDestinationType | null = null;

  if (pendingNewPerson && !otherExplicit) {
    destinationOverride = false;
  } else if (pendingNewReceiver) {
    destinationOverride = false;
  } else if (linkedTarget) {
    if (destProvided) {
      const existingCatalogDest = (linkedTarget.paymentDestination ?? '').trim();
      const existingCatalogType = existingCatalogDest ? (linkedTarget.paymentDestinationType || 'PIX') : '';
      const sameAsCatalog =
        existingCatalogDest === (destDetails.destination ?? '') &&
        (!destDetails.destination || existingCatalogType === destDetails.destinationType);
      if (cmd.updatePix === true && !sameAsCatalog) {
        pendingPixUpdate = {
          personId: linkedTarget.id,
          personName: linkedTarget.name,
          destination: destDetails.destination,
          destinationType: destDetails.destinationType,
        };
      } else if (!sameAsCatalog) {
        destinationOverride = true;
        destinationValue = destDetails.destination;
        destinationType = destDetails.destinationType;
      }
    } else if (existing?.destinationOverride && linkedTargetId === (existing.receiverPersonId ?? existing.personId)) {
      destinationOverride = true;
      destinationValue = existing.destinationValue;
      destinationType = (existing.destinationType as PaymentDestinationType | null) ?? null;
    }
  } else if (!receiverIsNineOrg) {
    destinationValue = destDetails.destination;
    destinationType = destDetails.destinationType;
    destinationOverride = Boolean(destDetails.destination);
  }

  if (existing && (activePaymentsOf(existing).length > 0 || !isExternalDue(toCalcInput(existing)))) {
    const oldDetails = resolveEntryPaymentDetails(toDestSnapshotInput(existing));
    const nextPayeeName = receiverIsNineOrg
      ? 'Nine Shows'
      : pendingNewReceiver
        ? pendingNewReceiver.name
        : receiverIdInput
          ? matchedReceiver?.name ?? ''
          : payeeNameFree || (pendingNewPerson ? pendingNewPerson.name : (personIdInput ? matchedPerson?.name ?? '' : ''));
    if (
      nextPayeeName !== oldDetails.recipientName ||
      (personIdInput ?? null) !== (existing.personId ?? null) ||
      (receiverIdInput ?? null) !== (existing.receiverPersonId ?? null) ||
      receiverIsNineOrg !== existing.payeeIsNineOrg
    ) {
      throw new Problem(409, 'Há pagamento registrado. Confira o pagamento no Financeiro antes de mudar quem recebe.');
    }
    if (cmd.area === 'producao' && !session.identity.nineAdmin && existing.amountCents !== amountCents) {
      throw new Problem(409, 'Há pagamento registrado pelo Financeiro neste lançamento. Peça ao Financeiro para revisar o valor.');
    }
  }

  // --- Fase de commit atômico (após 100% das validações passarem!) ---
  let resolvedPersonId = personIdInput;
  if (pendingNewPerson) {
    const createdPerson = await tx.person.create({
      data: {
        name: pendingNewPerson.name,
        ownerTeamId: operatingTeamId,
        inEnvironment: true,
        paymentDestination: pendingNewPerson.destination,
        paymentDestinationType: pendingNewPerson.destinationType,
        paymentUpdatedAt: pendingNewPerson.destination ? new Date() : null,
        paymentUpdatedByAccountId: pendingNewPerson.destination ? session.accountId : null,
      },
      select: { id: true, name: true },
    });
    resolvedPersonId = createdPerson.id;
    await recordProductionHistory(tx, session, {
      showId: show.id,
      teamId: operatingTeamId,
      label: 'Profissional cadastrado no lançamento',
      detail: createdPerson.name,
    });
  }

  let resolvedReceiverId = receiverIdInput;
  let resolvedPayeeFree = payeeNameFree;
  if (pendingNewReceiver) {
    const createdReceiver = await tx.person.create({
      data: {
        name: pendingNewReceiver.name,
        ownerTeamId: operatingTeamId,
        inEnvironment: true,
        paymentDestination: pendingNewReceiver.destination,
        paymentDestinationType: pendingNewReceiver.destinationType,
        paymentUpdatedAt: pendingNewReceiver.destination ? new Date() : null,
        paymentUpdatedByAccountId: pendingNewReceiver.destination ? session.accountId : null,
      },
      select: { id: true, name: true },
    });
    resolvedReceiverId = createdReceiver.id;
    resolvedPayeeFree = null;
    await recordProductionHistory(tx, session, {
      showId: show.id,
      teamId: operatingTeamId,
      label: 'Destinatário cadastrado no lançamento',
      detail: createdReceiver.name,
    });
  }

  if (pendingPixUpdate) {
    await tx.person.update({
      where: { id: pendingPixUpdate.personId },
      data: {
        paymentDestination: pendingPixUpdate.destination,
        paymentDestinationType: pendingPixUpdate.destinationType,
        paymentRevision: { increment: 1 },
        paymentUpdatedAt: new Date(),
        paymentUpdatedByAccountId: session.accountId,
      },
    });
    await recordProductionHistory(tx, session, {
      showId: show.id,
      teamId: operatingTeamId,
      label: 'Dados de recebimento atualizados',
      detail: pendingPixUpdate.personName,
    });
  }

  let payeeNameSnapshot: string | null = null;
  let payeeDestSnapshot: string | null = null;
  let payeeDestTypeSnapshot: string | null = null;
  if (receiverIsNineOrg) {
    payeeNameSnapshot = 'Nine Shows';
  } else if (pendingNewReceiver) {
    payeeNameSnapshot = pendingNewReceiver.name;
    payeeDestSnapshot = pendingNewReceiver.destination;
    payeeDestTypeSnapshot = pendingNewReceiver.destinationType;
  } else if (resolvedReceiverId) {
    const rec = matchedReceiver;
    payeeNameSnapshot = rec?.name ?? null;
    payeeDestSnapshot = destinationOverride
      ? destinationValue
      : (pendingPixUpdate?.personId === resolvedReceiverId ? pendingPixUpdate.destination : rec?.paymentDestination ?? null);
    payeeDestTypeSnapshot = destinationOverride
      ? destinationType
      : (pendingPixUpdate?.personId === resolvedReceiverId ? pendingPixUpdate.destinationType : rec?.paymentDestinationType ?? null);
  } else if (resolvedPayeeFree) {
    payeeNameSnapshot = resolvedPayeeFree;
    payeeDestSnapshot = destinationValue;
    payeeDestTypeSnapshot = destinationType;
  } else if (pendingNewPerson) {
    payeeNameSnapshot = pendingNewPerson.name;
    payeeDestSnapshot = pendingNewPerson.destination;
    payeeDestTypeSnapshot = pendingNewPerson.destinationType;
  } else if (resolvedPersonId) {
    const per = matchedPerson;
    payeeNameSnapshot = per?.name ?? null;
    payeeDestSnapshot = destinationOverride
      ? destinationValue
      : (pendingPixUpdate?.personId === resolvedPersonId ? pendingPixUpdate.destination : per?.paymentDestination ?? null);
    payeeDestTypeSnapshot = destinationOverride
      ? destinationType
      : (pendingPixUpdate?.personId === resolvedPersonId ? pendingPixUpdate.destinationType : per?.paymentDestinationType ?? null);
  }

  const label = hasTeamDelivery
    ? existing
      ? 'Correção tardia após a entrega'
      : 'Complemento tardio após a entrega'
    : existing
      ? 'Custo corrigido'
      : 'Custo registrado';

  const displayLabel =
    kind === 'TEAM'
      ? pendingNewPerson?.name ?? (resolvedPersonId ? matchedPerson?.name : null) ?? resolvedPayeeFree ?? 'Profissional'
      : description || 'Despesa';

  if (existing) {
    const latestRev = await tx.productionEntryRevision.findFirst({
      where: { entryId: existing.id },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    await tx.productionEntryRevision.create({
      data: {
        entryId: existing.id,
        version: (latestRev?.version ?? 0) + 1,
        area: cmd.area,
        actorAccountId: session.accountId,
        actorPersonId: session.identity.personId,
        previousSnapshot: {
          kind: existing.kind,
          personId: existing.personId,
          receiverPersonId: existing.receiverPersonId,
          payeeIsNineOrg: existing.payeeIsNineOrg,
          payeeNameFree: existing.payeeNameFree,
          destinationOverride: existing.destinationOverride,
          destinationValue: existing.destinationValue,
          destinationType: existing.destinationType,
          payeeNameSnapshot: existing.payeeNameSnapshot,
          payeeDestinationSnapshot: existing.payeeDestinationSnapshot,
          description: existing.description,
          amountCents: serializeBigInt(existing.amountCents),
          funding: existing.funding,
          costCategory: existing.costCategory,
          note: existing.note,
          proofDocumentId: existing.proofDocumentId,
        },
      },
    });
    const updated = await tx.productionEntry.update({
      where: { id: existing.id },
      data: {
        personId: resolvedPersonId,
        receiverPersonId: resolvedReceiverId,
        payeeIsNineOrg: receiverIsNineOrg,
        payeeNameFree: resolvedPayeeFree,
        destinationOverride,
        destinationValue,
        destinationType,
        payeeNameSnapshot,
        payeeDestinationSnapshot: payeeDestSnapshot,
        payeeDestinationTypeSnapshot: payeeDestTypeSnapshot,
        description,
        amountCents,
        funding: nextFunding,
        costCategory: nextCostCategory,
        note: cmd.note ? cmd.note.slice(0, 500) : null,
        proofDocumentId: nextProofDocId,
        revision: { increment: 1 },
      },
      select: { id: true, revision: true },
    });
    const financialChanged = existing.funding !== nextFunding || existing.costCategory !== nextCostCategory;
    const historyDetail = financialChanged
      ? `${displayLabel} · ${existing.funding}→${nextFunding} / ${existing.costCategory}→${nextCostCategory}`
      : displayLabel;
    await recordProductionHistory(tx, session, {
      showId: show.id,
      teamId: operatingTeamId,
      entryId: updated.id,
      label: financialChanged ? 'Situação financeira do custo atualizada' : label,
      detail: historyDetail,
    });
    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'production.entry.save',
      entity: 'production-entry',
      entityId: updated.id,
      label: displayLabel,
      before: {
        amountCents: serializeBigInt(existing.amountCents),
        funding: existing.funding,
        costCategory: existing.costCategory,
      },
      after: {
        showId: show.id,
        kind,
        amountCents: serializeBigInt(amountCents),
        funding: nextFunding,
        costCategory: nextCostCategory,
        area: cmd.area,
        ...(hasTeamDelivery ? { postDelivery: true } : {}),
      },
    });
    return updated;
  }

  const created = await tx.productionEntry.create({
    data: {
      showId: show.id,
      ownerTeamId: operatingTeamId,
      requestId: cmd.requestId ?? null,
      kind,
      personId: resolvedPersonId,
      receiverPersonId: resolvedReceiverId,
      payeeIsNineOrg: receiverIsNineOrg,
      payeeNameFree: resolvedPayeeFree,
      destinationOverride,
      destinationValue,
      destinationType,
      payeeNameSnapshot,
      payeeDestinationSnapshot: payeeDestSnapshot,
      payeeDestinationTypeSnapshot: payeeDestTypeSnapshot,
      description,
      amountCents,
      funding: nextFunding,
      costCategory: nextCostCategory,
      nineResponsibilityConfirmed: Boolean(cmd.nineCost),
      originArea: cmd.area,
      note: cmd.note ? cmd.note.slice(0, 500) : null,
      proofDocumentId: nextProofDocId,
      createdByAccountId: session.accountId,
      createdByPersonId: session.identity.personId,
    },
    select: { id: true, revision: true },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    entryId: created.id,
    label,
    detail: displayLabel,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.entry.save',
    entity: 'production-entry',
    entityId: created.id,
    label: displayLabel,
    after: {
      showId: show.id,
      kind,
      amountCents: serializeBigInt(amountCents),
      funding: nextFunding,
      costCategory: nextCostCategory,
      area: cmd.area,
    },
  });

  return created;
}

export async function removeProductionEntry(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.entry.remove' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const operatingTeamId = costTeam(session, show, cmd.entryId);
  const hasTeamDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);

  requireCostEditor(session, authShow, cmd.area, hasTeamDelivery);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId, { area: cmd.area, nineAdmin: session.identity.nineAdmin });

  const entry = show.productionEntries.find(
    e => e.id === cmd.entryId && e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );
  if (!entry) throw new Problem(404, 'Lançamento indisponível.');
  if (entry.costCategory !== 'EXTERNAL_CLIENT') await protectClosedResult(tx, show.id, operatingTeamId);
  if (entry.revision !== cmd.entryRevision) throw changed();
  if (activePaymentsOf(entry).length > 0 || !isExternalDue(toCalcInput(entry)) || entry.funding === 'REFUND') {
    throw new Problem(409, 'Há um fato de pagamento informado ou o custo já foi retirado. Use a correção contextual.');
  }

  const trimmedNote = cmd.note.slice(0, 240);
  await tx.productionEntry.update({
    where: { id: entry.id },
    data: {
      removedAt: new Date(),
      removedByAccountId: session.accountId,
      removedNote: trimmedNote,
      revision: { increment: 1 },
    },
  });

  const label = hasTeamDelivery
    ? 'Custo retirado após a entrega'
    : 'Custo retirado da apuração';
  const name = entryDisplayName(entry);
  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    entryId: entry.id,
    label,
    detail: `${name} · ${trimmedNote}`,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.entry.remove',
    entity: 'production-entry',
    entityId: entry.id,
    label: name,
    reason: trimmedNote,
  });

  return { id: entry.id };
}

export async function deliverProduction(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.deliver' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const operatingTeamId = resolveOperatingTeamId(session, show);
  const existing = show.productionDeliveries.find(d => d.teamId === operatingTeamId) ?? null;

  if (existing && canOpenShowProduction(session.identity, session.teamId, authShow)) {
    return { id: existing.id, alreadyDelivered: true };
  }

  const effectiveDeliverTeamId =
    session.teamId !== null
      ? session.teamId
      : show.productionMode === 'INTERNAL'
        ? show.productionTeamId
        : null;

  if (!canDeliverShowProduction(session.identity, session.teamId, authShow, false, effectiveDeliverTeamId)) {
    throw new Problem(403, 'A entrega exige Produção atribuída à equipe, Show confirmado e perfil habilitado.');
  }

  const scopedEntries = show.productionEntries.filter(
    e => e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );
  const totals = computeProductionTotals(scopedEntries.map(toCalcInput));

  const snapshotEntries = scopedEntries.map(e => {
    const details = resolveEntryPaymentDetails(toDestSnapshotInput(e));
    const safeProof =
      e.proofDocument && ((session.identity.nineAdmin && session.teamId === null) || e.proofDocument.ownerTeamId === operatingTeamId)
        ? e.proofDocument
        : null;
    return {
      id: e.id,
      kind: e.kind,
      nameAtDelivery: entryDisplayName(e),
      receiverAtDelivery: details.recipientName || null,
      destinationAtDelivery: details.recorded.destination || null,
      description: e.description,
      amountCents: serializeBigInt(e.amountCents),
      funding: e.funding,
      costCategory: e.costCategory,
      note: e.note,
      proofDocumentId: safeProof?.id ?? null,
      proofName: safeProof?.originalName ?? null,
    };
  });

  const created = await tx.productionDelivery.create({
    data: {
      showId: show.id,
      teamId: operatingTeamId,
      deliveredByAccountId: session.accountId,
      deliveredByPersonId: session.identity.personId,
      knownCostCents: totals.costCents,
      unknownCount: totals.unknownCount,
      entryCount: scopedEntries.length,
      snapshot: {
        costCents: totals.costCents.toString(),
        teamCents: totals.teamCents.toString(),
        expensesCents: totals.expensesCents.toString(),
        unknownCount: totals.unknownCount,
        entries: snapshotEntries,
      },
    },
    select: { id: true, deliveredAt: true },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    label: 'Prestação entregue ao Financeiro',
    detail: `Custo conhecido: ${formatCents(totals.costCents)} (${scopedEntries.length} lançamento(s))`,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.deliver',
    entity: 'production-delivery',
    entityId: created.id,
    label: show.title,
    after: { showId: show.id, costCents: totals.costCents.toString(), entryCount: scopedEntries.length },
  });

  return { id: created.id, deliveredAt: created.deliveredAt.toISOString(), alreadyDelivered: false };
}

export async function importProductionTeam(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.team.import' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const operatingTeamId = resolveOperatingTeamId(session, show);
  const hasTeamDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);

  requireCostEditor(session, authShow, 'producao', hasTeamDelivery);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId);
  await protectClosedResult(tx, show.id, operatingTeamId);
  if (show.productionMode !== 'INTERNAL' || show.productionTeamId !== operatingTeamId) {
    throw new Problem(422, 'Registre individualmente o custo de responsabilidade da Nine.');
  }
  if (!show.effectiveDate) {
    throw new Problem(422, 'Defina a data do show antes de reaproveitar equipe de um show anterior.');
  }

  const source = await loadShowForProduction(tx, cmd.sourceShowId);
  if (!source || source.id === show.id || source.artistId !== show.artistId) {
    throw new Problem(404, 'Equipe anterior indisponível neste escopo.');
  }
  const sourceAuth = toProductionAuthShow(source, today);
  if (!canOpenShowProduction(session.identity, session.teamId, sourceAuth)) {
    throw new Problem(404, 'Equipe anterior indisponível neste escopo.');
  }
  const isPrior =
    Boolean(source.effectiveDate) &&
    (source.effectiveDate! < show.effectiveDate ||
      (source.effectiveDate === show.effectiveDate &&
        Boolean(source.clockTime && show.clockTime && source.clockTime < show.clockTime)));
  if (!isPrior) {
    throw new Problem(422, 'Selecione um show anterior do mesmo artista.');
  }

  const requestedIds = [...new Set(cmd.entryIds)];
  const sourceEntries = source.productionEntries.filter(
    e => e.ownerTeamId === operatingTeamId && e.removedAt === null && e.kind === 'TEAM' && requestedIds.includes(e.id),
  );
  if (sourceEntries.length !== requestedIds.length) {
    throw new Problem(422, 'Seleção de equipe indisponível (apenas integrantes da equipe podem ser reaproveitados).');
  }

  const occupied = new Set(
    show.productionEntries
      .filter(e => e.ownerTeamId === operatingTeamId && e.removedAt === null && e.kind === 'TEAM')
      .map(e => e.personId ?? normalizeSearchText(e.payeeNameFree)),
  );

  const toAdd = sourceEntries.filter(e => !occupied.has(e.personId ?? normalizeSearchText(e.payeeNameFree)));
  if (toAdd.length === 0) {
    throw new Problem(422, 'As pessoas selecionadas já estão nesta equipe.');
  }

  const createdIds: string[] = [];
  for (const item of toAdd) {
    const created = await tx.productionEntry.create({
      data: {
        showId: show.id,
        ownerTeamId: operatingTeamId,
        kind: 'TEAM',
        personId: item.personId,
        payeeNameFree: item.personId ? null : item.payeeNameFree,
        payeeNameSnapshot: item.person?.name ?? item.payeeNameFree ?? item.payeeNameSnapshot,
        payeeDestinationSnapshot: item.person?.paymentDestination ?? null,
        payeeDestinationTypeSnapshot: item.person?.paymentDestinationType ?? null,
        description: item.description,
        amountCents: cmd.copyAmounts ? item.amountCents : null,
        funding: 'DUE',
        costCategory: 'UNCLASSIFIED',
        originArea: 'producao',
        importedFromShowId: source.id,
        importedFromEntryId: item.id,
        createdByAccountId: session.accountId,
        createdByPersonId: session.identity.personId,
      },
      select: { id: true },
    });
    createdIds.push(created.id);
  }

  const label =
    session.identity.nineAdmin && hasTeamDelivery
      ? 'Equipe complementada após a entrega'
      : 'Pessoas reaproveitadas da equipe anterior';
  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    label,
    detail: `${createdIds.length} integrante(s) de ${source.title}`,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.team.import',
    entity: 'show',
    entityId: show.id,
    label: show.title,
    after: { sourceShowId: source.id, importedCount: createdIds.length, copyAmounts: cmd.copyAmounts },
  });

  return { importedIds: createdIds };
}

export async function registerProductionPerson(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.person.register' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const operatingTeamId = resolveOperatingTeamId(session, show);
  const hasTeamDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);

  requireCostEditor(session, authShow, cmd.area, hasTeamDelivery);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId, { area: cmd.area, nineAdmin: session.identity.nineAdmin });

  const dest = cleanDestination(cmd.destination, cmd.destinationType);

  if (cmd.personId) {
    const existing = await findAuthorizedPerson(tx, operatingTeamId, cmd.personId);
    if (!existing) throw new Problem(404, 'Pessoa indisponível neste ambiente.');
    await tx.person.update({
      where: { id: existing.id },
      data: {
        paymentDestination: dest.destination,
        paymentDestinationType: dest.destinationType,
        paymentRevision: { increment: 1 },
        paymentUpdatedAt: new Date(),
        paymentUpdatedByAccountId: session.accountId,
      },
    });
    await recordProductionHistory(tx, session, {
      showId: show.id,
      teamId: operatingTeamId,
      label: 'Dados de recebimento atualizados',
      detail: existing.name,
    });
    return { id: existing.id, name: existing.name };
  }

  const name = (cmd.name ?? '').trim();
  if (!name) throw new Problem(422, 'Informe o nome da pessoa ou empresa.');
  if (isNineOrgName(name)) throw new Problem(422, 'Selecione Nine Shows no cadastro institucional.');

  const created = await tx.person.create({
    data: {
      name,
      reference: cmd.reference ?? null,
      ownerTeamId: operatingTeamId,
      inEnvironment: true,
      paymentDestination: dest.destination,
      paymentDestinationType: dest.destinationType,
      paymentUpdatedAt: dest.destination ? new Date() : null,
      paymentUpdatedByAccountId: dest.destination ? session.accountId : null,
    },
    select: { id: true, name: true },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    label: 'Pessoa cadastrada em Produção',
    detail: created.name,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.person.register',
    entity: 'person',
    entityId: created.id,
    label: created.name,
    after: { name: created.name, ownerTeamId: operatingTeamId },
  });

  return created;
}

export async function savePersonDestination(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.person.destination.save' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  const operatingTeamId = resolveOperatingTeamId(session, show);
  const hasTeamDelivery = show.productionDeliveries.some(d => d.teamId === operatingTeamId);

  requireCostEditor(session, authShow, cmd.area, hasTeamDelivery);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId, { area: cmd.area, nineAdmin: session.identity.nineAdmin });

  const existing = await findAuthorizedPerson(tx, operatingTeamId, cmd.personId);
  if (!existing) throw new Problem(404, 'Destinatário indisponível para edição neste ambiente.');

  const dest = cleanDestination(cmd.destination, cmd.destinationType);
  if (
    (existing.paymentDestination ?? null) === dest.destination &&
    (existing.paymentDestinationType ?? null) === dest.destinationType
  ) {
    return { id: existing.id };
  }

  // G07 / PF-C01: altera APENAS o cadastro vigente de Person; nunca sobrescreve snapshots de lançamentos nem pagamentos históricos.
  await tx.person.update({
    where: { id: existing.id },
    data: {
      paymentDestination: dest.destination,
      paymentDestinationType: dest.destinationType,
      paymentRevision: { increment: 1 },
      paymentUpdatedAt: new Date(),
      paymentUpdatedByAccountId: session.accountId,
    },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    label: 'Dados de recebimento atualizados',
    detail: existing.name,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.person.destination.save',
    entity: 'person',
    entityId: existing.id,
    label: existing.name,
    before: {
      paymentDestination: existing.paymentDestination,
      paymentDestinationType: existing.paymentDestinationType,
    },
    after: {
      paymentDestination: dest.destination,
      paymentDestinationType: dest.destinationType,
    },
  });

  return { id: existing.id };
}

export async function recordProductionResource(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.resource.record' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  if (!canEditShowFinanceHandoff(session.identity, session.teamId, authShow)) {
    throw new Problem(403, 'Apenas Financeiro autorizado ou ADMIN Nine pode registrar recursos disponibilizados.');
  }
  const operatingTeamId = resolveOperatingTeamId(session, show);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId);

  if (cmd.requestId) {
    const existing = await tx.productionResource.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, showId: true, teamId: true },
    });
    if (existing) {
      if (existing.showId !== show.id || existing.teamId !== operatingTeamId) throw forbidden();
      return { id: existing.id };
    }
  }

  let amountCents: bigint | null = null;
  let providedAt: string | null = null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor do recurso');
    providedAt = parseCivilDate(cmd.date, 'Data do recurso');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n) {
    throw new Problem(422, 'Informe um valor de recurso maior que zero.');
  }
  if (!providedAt) {
    throw new Problem(422, 'Informe a data do recurso disponibilizado.');
  }

  const created = await tx.productionResource.create({
    data: {
      showId: show.id,
      teamId: operatingTeamId,
      requestId: cmd.requestId ?? null,
      amountCents,
      providedAt,
      recipientName: cmd.recipientName ?? null,
      note: cmd.note ? cmd.note.slice(0, 300) : null,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
    },
    select: { id: true },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    label: 'Recurso disponibilizado registrado',
    detail: `${formatCents(amountCents)}${cmd.recipientName ? ` · ${cmd.recipientName}` : ''}`,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.resource.record',
    entity: 'production-resource',
    entityId: created.id,
    label: show.title,
    after: { showId: show.id, amountCents: amountCents.toString(), providedAt },
  });

  return created;
}

// ============================================================================
// Mutações de pagamento no Handoff Financeiro (estritamente FINANCE / ADMIN Nine)
// ============================================================================

async function recordPaymentInternal(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.payment.record' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  if (!canEditShowFinanceHandoff(session.identity, session.teamId, authShow) &&
      !canEditShowFinance(session.identity, session.teamId, authShow,
        new Set(show.productionEntries.filter(e => e.id === cmd.entryId).map(e => e.ownerTeamId)))) {
    throw new Problem(403, 'Registro de pagamentos é exclusivo do Financeiro autorizado ou ADMIN Nine.');
  }
  const operatingTeamId = costTeam(session, show, cmd.entryId);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId);
  const entry = show.productionEntries.find(
    e => e.id === cmd.entryId && e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );
  if (!entry || !isExternalDue(toCalcInput(entry))) {
    throw new Problem(422, 'Selecione um custo com pagamento ou reembolso a registrar.');
  }

  if (!cmd.paymentId && cmd.requestId) {
    const existingByReq = await tx.productionPayment.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, entryId: true },
    });
    if (existingByReq) {
      if (existingByReq.entryId !== entry.id) throw forbidden();
      return { id: existingByReq.id };
    }
  }

  const prior = cmd.paymentId ? activePaymentsOf(entry).find(p => p.id === cmd.paymentId) ?? null : null;
  if (cmd.paymentId && !prior) throw new Problem(404, 'Pagamento indisponível para correção.');

  let amountCents: bigint | null = null;
  let paidAt: string | null = null;
  try {
    amountCents = parseCents(cmd.amount, 'Valor pago');
    paidAt = parseCivilDate(cmd.date, 'Data do pagamento');
  } catch (error) {
    domainError(error);
  }
  if (!amountCents || amountCents <= 0n) {
    throw new Problem(422, 'Informe um valor pago maior que zero.');
  }
  if (!paidAt) {
    throw new Problem(422, 'Informe a data em que o pagamento ocorreu.');
  }
  const currentBal = computeEntryBalance(toCalcInput(entry));
  if (cmd.partial && (currentBal === null || amountCents >= currentBal)) {
    throw new Problem(422, 'Para pagamento parcial, informe um valor menor que o saldo.');
  }
  if (prior && !cmd.note) {
    throw new Problem(422, 'Informe o motivo da correção do registro.');
  }

  const payDetails = resolveEntryPaymentDetails(toDestSnapshotInput(entry));
  const expectedName = payDetails.recipientName;
  const recipientName = (cmd.recipientName ?? '').trim() || prior?.recipientName || expectedName;
  const alreadyPaid = prior ? prior.alreadyPaid : cmd.alreadyPaid === true;

  if (!recipientName || isNineOrgName(recipientName)) {
    throw new Problem(422, 'Identifique quem recebeu efetivamente. A Nine não paga a si mesma.');
  }
  if (!prior && (entry.payeeIsNineOrg || isNineOrgName(expectedName)) && !alreadyPaid) {
    throw new Problem(
      422,
      'Para um custo bancado pela Nine, registre apenas o pagamento já realizado ao destinatário externo.',
    );
  }

  const divergence = Boolean(
    expectedName &&
      !entry.payeeIsNineOrg &&
      !isNineOrgName(expectedName) &&
      normalizeSearchText(recipientName) !== normalizeSearchText(expectedName),
  );

  let destinationSnapshot: string | null =
    cmd.destination === undefined
      ? (prior?.destinationSnapshot ?? (payDetails.recorded.destination || null))
      : cmd.destination;
  let destinationTypeSnapshot: string | null =
    cmd.destinationType === undefined
      ? (prior?.destinationTypeSnapshot ?? (destinationSnapshot ? (payDetails.recorded.destinationType || 'PIX') : null))
      : cmd.destinationType;

  if (!prior && payDetails.divergent) {
    const choice = cmd.destinationChoice;
    if (!choice || !['recorded', 'current', 'other'].includes(choice)) {
      throw new Problem(422, 'Selecione ou informe o destino efetivo utilizado no pagamento.');
    }
    if (!cmd.destinationVersion || cmd.destinationVersion !== payDetails.version) {
      throw new Problem(
        409,
        'Os dados de recebimento mudaram. Recarregue e confira o destino efetivo antes de registrar.',
      );
    }
    if (choice === 'recorded' || choice === 'current') {
      const picked = payDetails[choice];
      if (cmd.destination !== undefined && (cmd.destination ?? '') !== picked.destination) {
        throw new Problem(
          422,
          'O destino informado não corresponde à opção selecionada. Escolha "Outro destino efetivo" se pagou em outro dado.',
        );
      }
      if (
        picked.destination &&
        cmd.destinationType !== undefined &&
        cmd.destinationType &&
        cmd.destinationType !== picked.destinationType
      ) {
        throw new Problem(
          422,
          'O meio informado não corresponde à opção selecionada. Escolha "Outro destino efetivo" se pagou por outro meio.',
        );
      }
      destinationSnapshot = picked.destination || null;
      destinationTypeSnapshot = picked.destination ? picked.destinationType || 'PIX' : null;
    } else {
      destinationSnapshot = (cmd.destination ?? '').trim() || null;
      destinationTypeSnapshot = destinationSnapshot ? (cmd.destinationType || 'OTHER') : null;
    }
  }

  if (prior) {
    const updated = await tx.productionPayment.update({
      where: { id: prior.id },
      data: {
        amountCents,
        paidAt,
        recipientName,
        destinationSnapshot,
        destinationTypeSnapshot,
        divergence,
        note: (cmd.note ?? prior.note)?.slice(0, 300) ?? null,
        previousSnapshot: {
          amountCents: prior.amountCents.toString(),
          paidAt: prior.paidAt,
          recipientName: prior.recipientName,
          destination: prior.destinationSnapshot,
          destinationType: prior.destinationTypeSnapshot,
          note: prior.note,
        },
        revision: { increment: 1 },
      },
      select: { id: true },
    });
    await recordProductionHistory(tx, session, {
      showId: show.id,
      teamId: operatingTeamId,
      entryId: entry.id,
      label: 'Registro de pagamento corrigido',
      detail: `${recipientName} · ${formatCents(amountCents)}`,
    });
    await auditLog(tx, session, {
      teamId: operatingTeamId,
      action: 'production.payment.record',
      entity: 'production-payment',
      entityId: updated.id,
      label: recipientName,
      after: { entryId: entry.id, amountCents: amountCents.toString(), corrected: true },
    });
    return updated;
  }

  const created = await tx.productionPayment.create({
    data: {
      entryId: entry.id,
      requestId: cmd.requestId ?? null,
      amountCents,
      paidAt,
      recipientName,
      destinationSnapshot,
      destinationTypeSnapshot,
      alreadyPaid,
      divergence,
      note: cmd.note ? cmd.note.slice(0, 300) : null,
      recordedByAccountId: session.accountId,
      recordedByPersonId: session.identity.personId,
    },
    select: { id: true },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    entryId: entry.id,
    label: divergence ? 'Pagamento registrado com divergência' : 'Pagamento registrado',
    detail: `${recipientName} · ${formatCents(amountCents)}`,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.payment.record',
    entity: 'production-payment',
    entityId: created.id,
    label: recipientName,
    after: { entryId: entry.id, amountCents: amountCents.toString(), divergence, alreadyPaid },
  });

  return created;
}

export async function recordProductionPayment(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.payment.record' }>,
) {
  return recordPaymentInternal(tx, session, cmd);
}

export async function markProductionEntryPaid(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.payment.markPaid' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  if (!canEditShowFinanceHandoff(session.identity, session.teamId, authShow) &&
      !canEditShowFinance(session.identity, session.teamId, authShow,
        new Set(show.productionEntries.filter(e => e.id === cmd.entryId).map(e => e.ownerTeamId)))) {
    throw new Problem(403, 'Baixa de pagamento é exclusiva do Financeiro autorizado ou ADMIN Nine.');
  }
  const operatingTeamId = costTeam(session, show, cmd.entryId);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId);
  const entry = show.productionEntries.find(
    e => e.id === cmd.entryId && e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );
  if (!entry || !isExternalDue(toCalcInput(entry))) {
    throw new Problem(422, 'Selecione um custo com pagamento pendente.');
  }
  if (cmd.requestId) {
    const existingByReq = await tx.productionPayment.findUnique({
      where: { requestId: cmd.requestId },
      select: { id: true, entryId: true },
    });
    if (existingByReq) {
      if (existingByReq.entryId !== entry.id) throw forbidden();
      return { id: existingByReq.id };
    }
  }

  const quote = directPaymentQuoteForEntry({ ...toCalcInput(entry), ...toDestSnapshotInput(entry) });
  const serialized = quote
    ? JSON.stringify({
        amountCents: quote.amountCents.toString(),
        recipientName: quote.recipientName,
        destination: quote.destination,
        destinationType: quote.destinationType,
      })
    : null;
  if (!quote || !serialized || serialized !== cmd.quote) {
    throw new Problem(409, 'Confira o saldo, o destinatário e o destino atual antes de registrar.');
  }

  const amountStr = formatCentsInput(quote.amountCents);
  return recordPaymentInternal(tx, session, {
    action: 'production.payment.record',
    context: cmd.context,
    showId: cmd.showId,
    entryId: cmd.entryId,
    requestId: cmd.requestId,
    amount: amountStr,
    date: cmd.date,
    recipientName: quote.recipientName,
    destination: quote.destination,
    destinationType: quote.destinationType,
    note: cmd.note ?? null,
  });
}

export async function voidProductionPayment(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'production.payment.void' }>,
) {
  const show = await loadShowForProduction(tx, cmd.showId);
  if (!show) throw missing();
  const today = todaySaoPaulo();
  const authShow = toProductionAuthShow(show, today);
  if (!canEditShowFinanceHandoff(session.identity, session.teamId, authShow) &&
      !canEditShowFinance(session.identity, session.teamId, authShow,
        new Set(show.productionEntries.filter(e => e.id === cmd.entryId).map(e => e.ownerTeamId)))) {
    throw new Problem(403, 'Apenas Financeiro autorizado ou ADMIN Nine pode desfazer anotação de pagamento.');
  }
  const operatingTeamId = costTeam(session, show, cmd.entryId);
  await assertShowFinanceNotClosed(tx, show.id, operatingTeamId);
  const entry = show.productionEntries.find(
    e => e.id === cmd.entryId && e.ownerTeamId === operatingTeamId && e.removedAt === null,
  );
  if (!entry) throw new Problem(404, 'Lançamento indisponível.');

  const payment = activePaymentsOf(entry).find(p => p.id === cmd.paymentId);
  if (!payment || payment.divergence) {
    throw new Problem(409, 'Preserve pagamentos ocorridos com divergência para conciliação.');
  }

  const trimmedReason = cmd.note.slice(0, 240);
  await tx.productionPayment.update({
    where: { id: payment.id },
    data: {
      voidedAt: new Date(),
      voidedByAccountId: session.accountId,
      voidedReason: trimmedReason,
      revision: { increment: 1 },
    },
  });

  await recordProductionHistory(tx, session, {
    showId: show.id,
    teamId: operatingTeamId,
    entryId: entry.id,
    label: 'Anotação de pagamento desfeita',
    detail: `${payment.recipientName} · ${trimmedReason}`,
  });
  await auditLog(tx, session, {
    teamId: operatingTeamId,
    action: 'production.payment.void',
    entity: 'production-payment',
    entityId: payment.id,
    label: payment.recipientName,
    reason: trimmedReason,
  });

  return { id: payment.id };
}
