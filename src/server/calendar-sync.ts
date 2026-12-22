import 'server-only';
import { resolveEffectiveShowPhase, todaySaoPaulo } from '@/domain/commercial';
import type { Command } from '@/domain/input';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from './access';
import { participant } from './catalog';
import { forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;

export type CalendarProjectionInput = {
  sourceType: 'SHOW' | 'UNAVAILABILITY';
  sourceId: string;
  sourceRevision?: number;
  artistId: string;
  teamId?: string | null;
  operation: 'UPSERT' | 'CANCEL';
  summary: string;
  eventDate: string | null;
  clockTime?: string | null;
  overnight?: boolean;
};

/**
 * V97.1 R14 + V98 R05 (LA09/S11): chave determinística versionada por revisão e estado para a fila
 * simulada offline do Google Agenda. Evita colisão e reabertura retroativa em cenários A -> B -> A.
 */
export function buildCalendarDedupKey(input: CalendarProjectionInput): string {
  const rev = Number.isFinite(input.sourceRevision) ? Math.max(0, Math.floor(input.sourceRevision!)) : 0;
  return [
    input.sourceType,
    input.sourceId,
    `r${rev}`,
    input.operation,
    input.eventDate ?? 'TBD',
    input.clockTime ?? 'TBD',
    input.overnight ? 'D1' : 'D0',
  ]
    .join(':')
    .slice(0, 180);
}

/**
 * Enfileira projeção local offline (NENHUMA chamada externa Google API).
 * Marca projeções anteriores abertas/falhadas do mesmo compromisso como SUPERSEDED antes de gravar a revisão vigente.
 * Falhas nesta camada auxiliar são isoladas por `safeEnqueueCalendarSync` e nunca bloqueiam vendas/agenda.
 */
export async function enqueueCalendarSyncItem(tx: Tx, input: CalendarProjectionInput) {
  const sourceRevision = Number.isFinite(input.sourceRevision) ? Math.max(0, Math.floor(input.sourceRevision!)) : 0;
  const dedupKey = buildCalendarDedupKey({ ...input, sourceRevision });
  const summary = input.summary.trim().slice(0, 180) || 'Evento de agenda';
  const now = new Date();
  const payload = {
    mode: 'OFFLINE_SIMULATED',
    sourceType: input.sourceType,
    sourceRevision,
    operation: input.operation,
    summary,
    eventDate: input.eventDate,
    clockTime: input.clockTime ?? null,
    overnight: Boolean(input.overnight),
    note: 'Projeção sanitizada local (sem Pix, valores comerciais ou contato de terceiros).',
  };

  // V98 R05: qualquer item anterior ainda pendente ou com falha simulada do mesmo compromisso é substituído (SUPERSEDED).
  await tx.calendarSyncItem.updateMany({
    where: {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      dedupKey: { not: dedupKey },
      status: { in: ['PENDING', 'FAILED_SIMULATED'] },
    },
    data: {
      status: 'SUPERSEDED',
      supersededAt: now,
      lastError: 'Substituído por atualização mais recente do compromisso.',
    },
  });

  return tx.calendarSyncItem.upsert({
    where: { dedupKey },
    create: {
      dedupKey,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      sourceRevision,
      artistId: input.artistId,
      teamId: input.teamId ?? null,
      operation: input.operation,
      status: 'PENDING',
      summary,
      eventDate: input.eventDate,
      clockTime: input.clockTime ?? null,
      overnight: Boolean(input.overnight),
      payload,
    },
    update: {
      summary,
      sourceRevision,
      teamId: input.teamId ?? null,
      status: 'PENDING',
      supersededAt: null,
      lastError: null,
      payload,
    },
    select: { id: true, dedupKey: true, sourceRevision: true, status: true },
  });
}

export async function safeEnqueueCalendarSync(tx: Tx, input: CalendarProjectionInput) {
  try {
    return await enqueueCalendarSyncItem(tx, input);
  } catch (err) {
    console.warn(
      'V98 R05: falha não bloqueante ao enfileirar projeção local de agenda:',
      err instanceof Error ? err.name : 'Erro desconhecido',
    );
    return null;
  }
}

function assertSyntheticSimulationAllowed(session: Session) {
  if (!session.identity.nineAdmin) throw forbidden();
  if (process.env.E7_SYNTHETIC !== 'yes') {
    throw new Problem(
      403,
      'A simulação local de Google Agenda está restrita ao laboratório sintético. Nenhuma integração externa real está conectada.',
    );
  }
}

async function isArtistSyncAuthorized(tx: Tx, artistId: string, teamId: string | null) {
  const activeLink = await tx.teamArtist.findFirst({
    where: {
      artistId,
      team: participant,
      ...(teamId ? { teamId } : {}),
    },
    select: { artistId: true },
  });
  return Boolean(activeLink);
}

type LiveCalendarValidation =
  | { outcome: 'VALID' }
  | { outcome: 'SUPERSEDED'; reason: string }
  | { outcome: 'SKIPPED_REVOKED'; reason: string };

/**
 * V98 R05: revalida se o item ainda representa o estado vigente do compromisso e se o vínculo
 * participante do artista continua autorizado antes de sincronizar ou retentar.
 */
async function validateLiveCalendarItem(
  tx: Tx,
  item: {
    id: string;
    sourceType: string;
    sourceId: string;
    sourceRevision: number;
    artistId: string;
    teamId: string | null;
    operation: string;
    eventDate: string | null;
    clockTime: string | null;
    overnight: boolean;
    createdAt: Date;
  },
): Promise<LiveCalendarValidation> {
  // 1) Existe projeção mais recente para o mesmo compromisso?
  const newer = await tx.calendarSyncItem.findFirst({
    where: {
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      id: { not: item.id },
      status: { not: 'SUPERSEDED' },
      OR: [
        { sourceRevision: { gt: item.sourceRevision } },
        { sourceRevision: item.sourceRevision, createdAt: { gt: item.createdAt } },
      ],
    },
    select: { id: true },
  });
  if (newer) {
    return { outcome: 'SUPERSEDED', reason: 'Existe projeção mais recente para este compromisso.' };
  }

  // 2) Revalidação do estado atual da entidade de origem e alçada vigente
  if (item.sourceType === 'SHOW') {
    const show = await tx.show.findUnique({
      where: { id: item.sourceId },
      select: {
        id: true,
        artistId: true,
        artistTeamId: true,
        phase: true,
        commercialDate: true,
        clockTime: true,
        overnight: true,
        confirmedEvidenceId: true,
        deal: { select: { teamId: true, team: { select: { organization: { select: { participates: true } } } } } },
      },
    });
    if (!show || !show.deal.team.organization.participates) {
      return { outcome: 'SKIPPED_REVOKED', reason: 'Show ou organização não participa mais deste ambiente.' };
    }
    const currentTeamId = show.artistTeamId ?? show.deal.teamId;
    if (item.teamId && item.teamId !== currentTeamId) {
      return { outcome: 'SKIPPED_REVOKED', reason: 'Escopo de equipe do show foi transferido antes da sincronização.' };
    }
    const allowed = await isArtistSyncAuthorized(tx, show.artistId, item.teamId ?? currentTeamId);
    if (!allowed) {
      return { outcome: 'SKIPPED_REVOKED', reason: 'Vínculo participante do artista revogado antes da sincronização simulada.' };
    }

    const effectivePhase = resolveEffectiveShowPhase(show, todaySaoPaulo());
    if (item.operation === 'UPSERT') {
      if (!show.confirmedEvidenceId || effectivePhase !== 'ACTIVE') {
        return { outcome: 'SUPERSEDED', reason: 'O show não está mais confirmado e ativo (cancelado, adiado ou encerrado).' };
      }
      if (
        (show.commercialDate ?? null) !== (item.eventDate ?? null) ||
        (show.clockTime ?? null) !== (item.clockTime ?? null) ||
        Boolean(show.overnight) !== Boolean(item.overnight)
      ) {
        return { outcome: 'SUPERSEDED', reason: 'Data ou horário do show mudou após o enfileiramento desta projeção.' };
      }
    } else if (item.operation === 'CANCEL') {
      if (show.confirmedEvidenceId && effectivePhase === 'ACTIVE') {
        return { outcome: 'SUPERSEDED', reason: 'O show voltou a ficar confirmado e ativo após este cancelamento.' };
      }
    }
    return { outcome: 'VALID' };
  }

  if (item.sourceType === 'UNAVAILABILITY') {
    const allowed = await isArtistSyncAuthorized(tx, item.artistId, item.teamId);
    if (!allowed) {
      return { outcome: 'SKIPPED_REVOKED', reason: 'Vínculo participante do artista revogado antes da sincronização simulada.' };
    }
    const entry = await tx.artistUnavailability.findUnique({
      where: { id: item.sourceId },
      select: { id: true, date: true, active: true },
    });
    if (!entry) {
      return { outcome: 'SUPERSEDED', reason: 'Indisponibilidade de origem não localizada.' };
    }
    if (item.operation === 'UPSERT' && (!entry.active || entry.date !== item.eventDate)) {
      return { outcome: 'SUPERSEDED', reason: 'Indisponibilidade foi removida ou alterada antes da sincronização.' };
    }
    if (item.operation === 'CANCEL' && entry.active) {
      return { outcome: 'SUPERSEDED', reason: 'Indisponibilidade permanece ativa.' };
    }
    return { outcome: 'VALID' };
  }

  const allowed = await isArtistSyncAuthorized(tx, item.artistId, item.teamId);
  if (!allowed) {
    return { outcome: 'SKIPPED_REVOKED', reason: 'Vínculo participante do artista revogado antes da sincronização simulada.' };
  }
  return { outcome: 'VALID' };
}

export async function simulateCalendarSync(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'calendar.sync.simulate' }>,
) {
  assertSyntheticSimulationAllowed(session);

  const where: Prisma.CalendarSyncItemWhereInput = cmd.itemId
    ? { id: cmd.itemId }
    : { status: 'PENDING' };

  const items = await tx.calendarSyncItem.findMany({
    where,
    orderBy: [{ sourceRevision: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    take: 50,
  });

  let synced = 0;
  let failed = 0;
  let skippedRevoked = 0;
  let superseded = 0;
  const now = new Date();

  for (const item of items) {
    if (item.status === 'SUPERSEDED' || item.status === 'SKIPPED_REVOKED' || item.status === 'SIMULATED_SYNCED') {
      continue;
    }
    const check = await validateLiveCalendarItem(tx, item);
    if (check.outcome === 'SUPERSEDED') {
      await tx.calendarSyncItem.update({
        where: { id: item.id },
        data: {
          status: 'SUPERSEDED',
          supersededAt: now,
          attempts: { increment: 1 },
          lastError: check.reason.slice(0, 240),
        },
      });
      superseded++;
      continue;
    }
    if (check.outcome === 'SKIPPED_REVOKED') {
      await tx.calendarSyncItem.update({
        where: { id: item.id },
        data: {
          status: 'SKIPPED_REVOKED',
          attempts: { increment: 1 },
          lastError: check.reason.slice(0, 240),
        },
      });
      skippedRevoked++;
      continue;
    }

    if (cmd.simulateFailureItemId && cmd.simulateFailureItemId === item.id) {
      await tx.calendarSyncItem.update({
        where: { id: item.id },
        data: {
          status: 'FAILED_SIMULATED',
          attempts: { increment: 1 },
          lastError: 'Falha simulada no adaptador offline (nenhuma chamada externa executada).',
        },
      });
      failed++;
      continue;
    }

    await tx.calendarSyncItem.update({
      where: { id: item.id },
      data: {
        status: 'SIMULATED_SYNCED',
        attempts: { increment: 1 },
        syncedAt: now,
        lastError: null,
      },
    });
    synced++;
  }

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: session.teamId,
      action: 'calendar.sync.simulate',
      entity: 'calendar-sync',
      entityId: cmd.itemId ?? session.accountId,
      after: {
        label: 'Simulação local Google Agenda',
        processed: items.length,
        synced,
        failed,
        skippedRevoked,
        superseded,
        connected: false,
      },
    },
  });

  return {
    connected: false,
    mode: 'OFFLINE_SIMULATED' as const,
    processed: items.length,
    synced,
    failed,
    skippedRevoked,
    superseded,
  };
}

export async function retryCalendarSyncItem(
  tx: Tx,
  session: Session,
  cmd: Extract<Command, { action: 'calendar.sync.retry' }>,
) {
  assertSyntheticSimulationAllowed(session);

  const item = await tx.calendarSyncItem.findUnique({ where: { id: cmd.itemId } });
  if (!item) throw missing();
  if (item.status === 'SIMULATED_SYNCED' || item.status === 'SUPERSEDED' || item.status === 'SKIPPED_REVOKED') {
    return { id: item.id, status: item.status, idempotent: true };
  }

  const check = await validateLiveCalendarItem(tx, item);
  const now = new Date();
  if (check.outcome === 'SUPERSEDED') {
    await tx.calendarSyncItem.update({
      where: { id: item.id },
      data: {
        status: 'SUPERSEDED',
        supersededAt: now,
        attempts: { increment: 1 },
        lastError: check.reason.slice(0, 240),
      },
    });
    await tx.auditEvent.create({
      data: {
        actorId: session.accountId,
        teamId: item.teamId,
        action: 'calendar.sync.retry',
        entity: 'calendar-sync',
        entityId: item.id,
        after: { label: item.summary, status: 'SUPERSEDED' },
        reason: check.reason,
      },
    });
    return { id: item.id, status: 'SUPERSEDED' as const, idempotent: false };
  }

  if (check.outcome === 'SKIPPED_REVOKED') {
    await tx.calendarSyncItem.update({
      where: { id: item.id },
      data: {
        status: 'SKIPPED_REVOKED',
        attempts: { increment: 1 },
        lastError: check.reason.slice(0, 240),
      },
    });
    await tx.auditEvent.create({
      data: {
        actorId: session.accountId,
        teamId: item.teamId,
        action: 'calendar.sync.retry',
        entity: 'calendar-sync',
        entityId: item.id,
        after: { label: item.summary, status: 'SKIPPED_REVOKED' },
        reason: check.reason,
      },
    });
    return { id: item.id, status: 'SKIPPED_REVOKED' as const, idempotent: false };
  }

  await tx.calendarSyncItem.update({
    where: { id: item.id },
    data: {
      status: 'SIMULATED_SYNCED',
      attempts: { increment: 1 },
      syncedAt: now,
      lastError: null,
    },
  });

  await tx.auditEvent.create({
    data: {
      actorId: session.accountId,
      teamId: item.teamId,
      action: 'calendar.sync.retry',
      entity: 'calendar-sync',
      entityId: item.id,
      after: { label: item.summary, status: 'SIMULATED_SYNCED' },
    },
  });

  return { id: item.id, status: 'SIMULATED_SYNCED' as const, idempotent: false };
}

export async function listCalendarSyncQueue(tx: Tx, session: Session) {
  if (!session.identity.nineAdmin) throw forbidden();

  const [rows, grouped] = await Promise.all([
    tx.calendarSyncItem.findMany({
      orderBy: [{ updatedAt: 'desc' }, { sourceRevision: 'desc' }, { id: 'desc' }],
      take: 80,
      include: {
        artist: { select: { name: true } },
        team: { select: { name: true } },
      },
    }),
    tx.calendarSyncItem.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
  ]);

  const counts = Object.fromEntries(grouped.map(g => [g.status, g._count._all]));

  return {
    connected: false,
    mode: 'OFFLINE_SIMULATED' as const,
    syntheticEnabled: process.env.E7_SYNTHETIC === 'yes',
    counts,
    items: rows.map(r => ({
      id: r.id,
      dedupKey: r.dedupKey,
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      sourceRevision: r.sourceRevision,
      artistName: r.artist.name,
      teamName: r.team?.name ?? null,
      operation: r.operation,
      status: r.status,
      summary: r.summary,
      eventDate: r.eventDate,
      clockTime: r.clockTime,
      overnight: r.overnight,
      attempts: r.attempts,
      lastError: r.lastError,
      updatedAt: r.updatedAt.toISOString(),
      syncedAt: r.syncedAt?.toISOString() ?? null,
      supersededAt: r.supersededAt?.toISOString() ?? null,
    })),
  };
}
