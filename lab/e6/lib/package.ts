import { createHash } from 'node:crypto';
import type { Access, Bundle, Obligation, Party, Payment, PrismaClient, Show, Snapshot } from '../generated/client.ts';
import { db } from './db.ts';
import { LabError } from './domain.ts';

export function digest(payload: unknown) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

type Payload = {
  bundles: Bundle[]; shows: Show[]; obligations: Obligation[]; payments: Payment[];
  parties: Party[]; access: Access[]; snapshots: Snapshot[];
};

export function exportGroups(groups: string[], client = db) {
  return client.$transaction(async tx => {
    const bundles = await tx.bundle.findMany({
      where: { id: { in: groups } }, orderBy: { id: 'asc' },
    });
    if (bundles.length !== new Set(groups).size) throw new LabError(422, 'grupo_desconhecido');
    const shows = await tx.show.findMany({
      where: { bundleId: { in: groups } }, orderBy: { id: 'asc' },
    });
    const obligations = await tx.obligation.findMany({
      where: { show: { bundleId: { in: groups } } }, orderBy: { id: 'asc' },
    });
    const payments = await tx.payment.findMany({
      where: { obligation: { show: { bundleId: { in: groups } } } }, orderBy: { intent: 'asc' },
    });
    const parties = await tx.party.findMany({
      where: { id: { in: [
        ...obligations.map(row => row.creditorId),
        ...payments.flatMap(row => row.recipientId ? [row.recipientId] : []),
      ] } },
      orderBy: { id: 'asc' },
    });
    const access = await tx.access.findMany({
      where: { team: { in: shows.map(row => row.team) } }, orderBy: [{ actor: 'asc' }, { team: 'asc' }],
    });
    const snapshots = await tx.snapshot.findMany({
      where: { show: { bundleId: { in: groups } } }, orderBy: [{ showId: 'asc' }, { version: 'asc' }],
    });
    const payload = { bundles, shows, obligations, payments, parties, access, snapshots };
    const manifest = {
      version: 1, origin: 'e65-synthetic', mapping: 'preserve-source-ids', groups: bundles.map(row => row.id),
      counts: counts(payload), payloadHash: digest(payload),
    };
    return { manifest, payload, hash: digest(manifest) };
  }, { isolationLevel: 'RepeatableRead' });
}

type Packet = Awaited<ReturnType<typeof exportGroups>>;

function counts(payload: Payload): Record<keyof Payload, number> {
  return {
    bundles: payload.bundles.length, shows: payload.shows.length,
    obligations: payload.obligations.length, payments: payload.payments.length,
    parties: payload.parties.length, access: payload.access.length, snapshots: payload.snapshots.length,
  };
}

function validate({ manifest, payload, hash }: Packet) {
  if (manifest.version !== 1 || manifest.origin !== 'e65-synthetic' || manifest.mapping !== 'preserve-source-ids') {
    throw new LabError(422, 'formato_desconhecido');
  }
  if (digest(manifest) !== hash || digest(payload) !== manifest.payloadHash) {
    throw new LabError(422, 'hash_divergente');
  }
  if (digest(counts(payload)) !== digest(manifest.counts)
      || digest(payload.bundles.map(row => row.id)) !== digest(manifest.groups)) {
    throw new LabError(422, 'manifesto_divergente');
  }
}

export async function importGroups(target: PrismaClient, packet: Packet) {
  validate(packet);
  try {
    await target.$transaction(async tx => {
      await tx.importRecord.create({ data: { hash: packet.hash } });
      const { bundles, shows, obligations, payments, parties, access, snapshots } = packet.payload;
      await tx.bundle.createMany({ data: bundles });
      await tx.show.createMany({ data: shows });
      await tx.party.createMany({ data: parties });
      await tx.access.createMany({ data: access });
      await tx.obligation.createMany({ data: obligations });
      await tx.payment.createMany({ data: payments });
      await tx.snapshot.createMany({
        data: snapshots.map(row => ({ ...row, data: JSON.parse(JSON.stringify(row.data)) })),
      });
    });
    return 'imported';
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
    if (await target.importRecord.findUnique({ where: { hash: packet.hash } })) return 'already-imported';
    throw new LabError(409, 'conflito_de_identidade');
  }
}
