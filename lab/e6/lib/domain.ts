import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PrismaClient, Show } from '../generated/client.ts';
import { db, type Tx } from './db.ts';

export class LabError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const actors = ['admin', 'finance', 'seller', 'recipient', 'homonym', 'empty'] as const;
export type Actor = typeof actors[number];

export function actorFrom(value: string | null): Actor {
  const actor = actors.find(candidate => candidate === value);
  if (!actor) throw new LabError(401, 'identidade_sintetica_necessaria');
  return actor;
}

function institutional(actor: Actor) {
  return actor === 'admin' || actor === 'finance';
}

export async function accessFilter(tx: Tx, actor: Actor) {
  if (institutional(actor)) return {};
  const grants = await tx.access.findMany({ where: { actor }, select: { team: true } });
  return { team: { in: grants.map(grant => grant.team) } };
}

export async function assertAccess(tx: Tx, actor: Actor, shows: Show[]) {
  if (institutional(actor)) return;
  const grants = await tx.$queryRaw<Array<{ team: string }>>`
    SELECT team FROM Access WHERE actor = ${actor} FOR UPDATE
  `;
  if (shows.some(show => !grants.some(grant => grant.team === show.team))) {
    throw new LabError(404, 'objeto_indisponivel');
  }
}

export async function lockBundle(tx: Tx, showId: string) {
  const reference = await tx.show.findUnique({ where: { id: showId }, select: { bundleId: true } });
  if (!reference) throw new LabError(404, 'objeto_indisponivel');
  await tx.$queryRaw`SELECT id FROM Bundle WHERE id = ${reference.bundleId} FOR UPDATE`;
  const shows = await tx.show.findMany({ where: reference, orderBy: { id: 'asc' } });
  const show = shows.find(row => row.id === showId)!;
  return { show, shows };
}

export function positiveCents(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    throw new LabError(422, 'centavos_inteiros_positivos');
  }
  return value;
}

type Change = { showId: string; scope: 'local' | 'bundle'; cents: number; revise?: boolean };
type ChangeContext = { show: Show; affected: Show[] };
const ttlMs = 1500;

async function changeContext(tx: Tx, actor: Actor, change: Change): Promise<ChangeContext> {
  if (actor !== 'admin' && actor !== 'seller' && !(actor === 'finance' && change.revise)) {
    throw new LabError(403, 'alçada_comercial');
  }
  positiveCents(change.cents);
  const { show, shows } = await lockBundle(tx, change.showId);
  const affected = change.scope === 'bundle' ? shows : [show];
  await assertAccess(tx, actor, affected);
  return { show, affected };
}

function signature(actor: Actor, change: Change, affected: Show[], expiry: number) {
  const secret = process.env.LAB_PRIVATE_MARKER;
  if (!secret) throw new LabError(503, 'ambiente_privado_ausente');
  return createHmac('sha256', secret).update(JSON.stringify([
    actor, change.showId, change.scope, change.cents, change.revise === true, expiry,
    affected.map(row => [row.id, row.revision]),
  ])).digest('hex');
}

export function preview(actor: Actor, change: Change, client = db) {
  return client.$transaction(async tx => {
    const { affected } = await changeContext(tx, actor, change);
    const expiry = Date.now() + ttlMs;
    return {
      token: `${expiry}.${signature(actor, change, affected, expiry)}`,
      notice: affected.map(row => ({
        object: row.label, previousCents: row.priceCents, proposedCents: change.cents,
      })),
    };
  });
}

type TxProbe = (tx: Tx) => Promise<unknown>;

export function changePrice(
  actor: Actor, change: Change, token: string, client = db, probe?: TxProbe,
) {
  return client.$transaction(async tx => {
    const { affected } = await changeContext(tx, actor, change);
    const [expiration, digest] = token.split('.');
    const expiry = Number(expiration);
    const expected = signature(actor, change, affected, expiry);
    if (!Number.isSafeInteger(expiry) || expiry < Date.now() || !/^[a-f0-9]{64}$/.test(digest)
        || !timingSafeEqual(Buffer.from(digest), Buffer.from(expected))) {
      throw new LabError(409, 'ciencia_obsoleta');
    }
    for (const row of affected) {
      if (row.state === 'VOID' || (row.state === 'CLOSED' && !(change.revise && institutional(actor)))) {
        throw new LabError(409, 'revisao_necessaria');
      }
      const revision = row.revision + 1;
      await tx.show.update({
        where: { id: row.id }, data: { priceCents: change.cents, revision, state: 'OPEN' },
      });
      await tx.outbox.createMany({ data: ['calendar', 'smtp'].map(channel => ({
        id: `${row.id}:${revision}:${channel}`, showId: row.id, revision, channel, actor,
      })) });
    }
    await probe?.(tx);
    return { changed: affected.length };
  });
}

type Pay = {
  showId: string; obligationId: string; intent: string; cents: number;
  recipientId: string | null; freeName: string | null;
};

export function pay(actor: Actor, input: Pay, client = db) {
  if (!institutional(actor)) throw new LabError(403, 'alçada_financeira');
  const cents = positiveCents(input.cents);
  if (Boolean(input.recipientId) === Boolean(input.freeName)) throw new LabError(422, 'destino_explicito');
  return client.$transaction(async tx => {
    const { show } = await lockBundle(tx, input.showId);
    const obligation = await tx.obligation.findUnique({ where: { id: input.obligationId } });
    if (!obligation || obligation.showId !== show.id) throw new LabError(404, 'objeto_indisponivel');
    const existing = await tx.payment.findUnique({ where: { intent: input.intent } });
    if (existing) {
      if (existing.obligationId !== input.obligationId || existing.cents !== cents
          || existing.recipientId !== input.recipientId || existing.freeName !== input.freeName) {
        throw new LabError(409, 'intencao_divergente');
      }
      return { recorded: false };
    }
    if (show.state !== 'OPEN') throw new LabError(409, 'revisao_necessaria');
    if (input.recipientId && !await tx.access.findUnique({
      where: { actor_team: { actor: input.recipientId, team: show.team } },
    })) {
      throw new LabError(422, 'destino_fora_do_escopo');
    }
    const total = await tx.payment.aggregate({
      where: { obligationId: obligation.id }, _sum: { cents: true },
    });
    if ((total._sum.cents ?? 0) + cents > obligation.cents) throw new LabError(409, 'saldo_insuficiente');
    await tx.payment.create({ data: {
      intent: input.intent, obligationId: input.obligationId,
      cents, recipientId: input.recipientId, freeName: input.freeName,
    } });
    await tx.show.update({ where: { id: show.id }, data: { revision: { increment: 1 } } });
    return { recorded: true };
  });
}

export function close(actor: Actor, id: string, revision: number, client = db, probe?: TxProbe) {
  if (!institutional(actor)) throw new LabError(403, 'alçada_financeira');
  return client.$transaction(async tx => {
    const { show } = await lockBundle(tx, id);
    if (show.revision !== revision || show.state !== 'OPEN') throw new LabError(409, 'revisao_necessaria');
    const obligations = await tx.obligation.findMany({
      where: { showId: id, book: 'NINE' }, include: { payments: true }, orderBy: { id: 'asc' },
    });
    if (show.priceCents === null || !obligations.length || obligations.some(row =>
      row.cents !== row.payments.reduce((total, payment) => total + payment.cents, 0),
    )) {
      throw new LabError(409, 'conciliacao_incompleta');
    }
    await tx.snapshot.create({ data: {
      showId: id, version: revision, data: { priceCents: show.priceCents, obligations },
    } });
    await tx.show.update({
      where: { id }, data: { state: 'CLOSED', revision: { increment: 1 } },
    });
    await probe?.(tx);
    return { closedVersion: revision };
  });
}

type View = 'detail' | 'list' | 'report' | 'export' | 'm26';
type Filters = { id?: string; team?: string; state?: string; after?: string };

export function read(actor: Actor, view: View, filters: Filters = {}, client: PrismaClient = db) {
  return client.$transaction(async tx => {
    const acl = await accessFilter(tx, actor);
    const where = {
      AND: [acl, { team: filters.team, state: filters.state }, filters.after ? { id: { gt: filters.after } } : {}],
    };
    if (view === 'm26') {
      const obligations = await tx.obligation.findMany({
        where: {
          book: 'NINE', kind: 'COMMISSION', show: { ...where, id: filters.id },
          OR: [{ creditorId: actor }, { payments: { some: { recipientId: actor } } }],
        },
        include: { payments: { select: { cents: true, recipientId: true } } },
      });
      return obligations.map(row => {
        const belongs = row.creditorId === actor;
        const discharged = row.payments.reduce((sum, payment) => sum + payment.cents, 0);
        return {
          showId: row.showId, obligationId: row.id, forecast: belongs ? row.cents : 0,
          due: belongs ? row.cents - discharged : 0,
          received: row.payments.filter(payment => payment.recipientId === actor)
            .reduce((sum, payment) => sum + payment.cents, 0),
        };
      });
    }
    if (view === 'report') {
      const report = await tx.show.groupBy({ by: ['team'], where, _count: { id: true }, _sum: { priceCents: true } });
      return report.map(row => ({ team: row.team, count: row._count.id, cents: row._sum.priceCents }));
    }
    const select = { id: true, label: true, team: true, state: true, priceCents: true, revision: true } as const;
    if (view === 'detail') {
      const row = filters.id && await tx.show.findFirst({ where: { ...where, id: filters.id }, select });
      if (!row) throw new LabError(404, 'objeto_indisponivel');
      return row;
    }
    return tx.show.findMany({ where, select, take: 25, orderBy: { id: 'asc' } });
  }, { isolationLevel: 'RepeatableRead' });
}
