import { db } from './db.ts';

export async function seed() {
  await db.$transaction(async tx => {
    await tx.bundle.createMany({ data: ['package', 'controls', 'status'].map(id => ({ id })) });
    await tx.show.createMany({ data: [
      { id: 'a', bundleId: 'package', label: 'Apresentação Aurora', team: 'NINE', priceCents: 125011 },
      { id: 'b', bundleId: 'package', label: 'Irmão externo reservado', team: 'EXT', priceCents: 967093 },
      { id: 'c', bundleId: 'controls', label: 'Controle de rollback', team: 'NINE', priceCents: 12345 },
      { id: 'unknown', bundleId: 'status', label: 'Preço desconhecido', team: 'NINE', priceCents: null },
      { id: 'void', bundleId: 'status', label: 'Fato anulado', team: 'EXT', priceCents: 333, state: 'VOID' },
    ] });
    await tx.access.createMany({ data: [
      { actor: 'seller', team: 'NINE' }, { actor: 'seller', team: 'EXT' },
      { actor: 'recipient', team: 'EXT' }, { actor: 'homonym', team: 'EXT' },
    ] });
    await tx.party.createMany({ data: [
      { id: 'seller', label: 'Pessoa credora fictícia' },
      { id: 'recipient', label: 'Pessoa Sintética' },
      { id: 'homonym', label: 'Pessoa Sintética' },
    ] });
    await tx.obligation.createMany({ data: [
      { id: 'commission', showId: 'b', creditorId: 'seller', cents: 100003, book: 'NINE', kind: 'COMMISSION' },
      { id: 'external', showId: 'b', creditorId: 'recipient', cents: 240077, book: 'EXTERNAL', kind: 'CASH' },
      { id: 'external-cost', showId: 'b', creditorId: 'recipient', cents: 15331, book: 'EXTERNAL', kind: 'COST' },
    ] });
  });
}
