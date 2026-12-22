import 'server-only';
import type { Command } from '@/domain/input';
import type { Prisma } from '@/generated/prisma/client';
import type { Session } from './access';
import { participant } from './catalog';
import { forbidden, missing, Problem } from './problems';

type Tx = Prisma.TransactionClient;

export type CalendarProjectionInput = {
  sourceType: 'SHOW' | 'UNAVAILABILITY';
  sourceId: string;
  artistId: string;
  teamId?: string | null;
  operation: 'UPSERT' | 'CANCEL';
  summary: string;
  eventDate: string | null;
  clockTime?: string | null;
  overnight?: boolean;
};

/**
 * V97.1 R14 (LA09/S11): chave determinística de deduplicação para a fila simulada do Google Agenda.
 * Garante idempotência (nunca cria eventos duplicados para o mesmo estado) e zero segredos/valores no payload.
 */
export function buildCalendarDedupKey(input: CalendarProjectionInput): string {
  return [
    input.sourceType,
    input.sourceId,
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
 * Falhas nesta camada auxiliar são isoladas por `safeEnqueueCalendarSync` e nunca bloqueiam vendas/agenda.
 */
export async function enqueueCalendarSyncItem(tx: Tx, input: CalendarProjectionInput) {
  const dedupKey = buildCalendarDedupKey(input);
  const summary = input.summary.trim().slice(0, 180) || 'Evento de agenda';
  const payload = {
    mode: 'OFFLINE_SIMULATED',
    sourceType: input.sourceType,
    operation: input.operation,
    summary,
    eventDate: input.eventDate,
    clockTime: input.clockTime ?? null,
    overnight: Boolean(input.overnight),
    note: 'Projeção sanitizada local (sem Pix, valores comerciais ou contato de terceiros).',
  };

  return tx.calendarSyncItem.upsert({
    where: { dedupKey },
    create: {
      dedupKey,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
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
      status: 'PENDING',
      lastError: null,
      payload,
    },
    select: { id: true, dedupKey: true, status: true },
  });
}

export async function safeEnqueueCalendarSync(tx: Tx, input: CalendarProjectionInput) {
  try {
    return await enqueueCalendarSyncItem(tx, input);
  } catch (err) {
    console.warn(
      'V97.1 R14: falha não bloqueante ao enfileirar projeção local de agenda:',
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

async function isArtistSyncAuthorized(tx: Tx, item: { artistId: string; teamId: string | null }) {
  const activeLink = await tx.teamArtist.findFirst({
    where: {
      artistId: item.artistId,
      team: participant,
      ...(item.teamId ? { teamId: item.teamId } : {}),
    },
    select: { artistId: true },
  });
  return Boolean(activeLink);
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
    orderBy: [{ createdAt: 'asc' }],
    take: 50,
  });

  let synced = 0;
  let failed = 0;
  let skippedRevoked = 0;
  const now = new Date();

  for (const item of items) {
    const allowed = await isArtistSyncAuthorized(tx, item);
    if (!allowed) {
      await tx.calendarSyncItem.update({
        where: { id: item.id },
        data: {
          status: 'SKIPPED_REVOKED',
          attempts: { increment: 1 },
          lastError: 'Vínculo participante do artista revogado antes da sincronização simulada.',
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
  if (item.status === 'SIMULATED_SYNCED') {
    return { id: item.id, status: item.status, idempotent: true };
  }

  const allowed = await isArtistSyncAuthorized(tx, item);
  const now = new Date();
  if (!allowed) {
    await tx.calendarSyncItem.update({
      where: { id: item.id },
      data: {
        status: 'SKIPPED_REVOKED',
        attempts: { increment: 1 },
        lastError: 'Vínculo participante revogado no retry simulado.',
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
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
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
    })),
  };
}
