// Laboratório de volume descartável e exclusivo. Não usar na base da suíte.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { database } from '../src/server/db.ts';
import { signIn } from '../src/server/auth.ts';
import { readAs } from '../src/server/access.ts';
import { listProductionShows } from '../src/server/production.ts';
import { listFinanceShows } from '../src/server/finance.ts';
import { getReportsPayload } from '../src/server/reports.ts';
import { artist, client, key, workspace } from './fixture-ids.mjs';

assert.equal(process.env.E7_VOLUME, 'local-only');
assert.equal(process.env.E7_SYNTHETIC, 'yes');
assert(!process.env.E7_HOSTINGER_HOMOLOGATION);
assert.notEqual(process.env.E7_DB_PORT, '33307');
const db = await database();
const prefix = 'Volume V86 ';
const count = 2000;
try {
  const existing = await db.show.count({ where: { title: { startsWith: prefix } } });
  if (!existing) {
    assert.equal(await db.deal.count(), 3, 'Use uma base sintética nova, só com as fixtures.');
    const actor = { recordedByPersonId: key(101), recordedByAccountId: key(201) };
    const teamId = workspace.nine;
    for (let start = 0; start < count; start += 100) {
      const rows = Array.from({ length: 100 }, (_, i) => ({
        dealId: randomUUID(), evidenceId: randomUUID(), showId: randomUUID(), index: start + i,
      }));
      await db.$transaction(async tx => {
        await tx.deal.createMany({ data: rows.map(r => ({
          id: r.dealId, teamId, ownerPersonId: key(101), createdByPersonId: key(101),
          clientId: client.seller, priceMode: 'INDIVIDUAL',
        })) });
        await tx.commercialEvidence.createMany({ data: rows.map(r => ({
          id: r.evidenceId, dealId: r.dealId, requestId: r.evidenceId, type: 'SIGNAL', checkStatus: 'PENDING',
          amountCents: 20000n, paidAt: '2026-12-19', clientIdAtRecord: client.seller,
          clientNameAtRecord: 'Cliente sintético', ...actor,
        })) });
        await tx.show.createMany({ data: rows.map(r => ({
          id: r.showId, dealId: r.dealId, title: prefix + r.index, artistId: artist.nine, artistTeamId: teamId,
          commercialDate: '2028-01-14', effectiveDate: '2028-01-14', confirmedAt: new Date('2026-12-19T15:00Z'), confirmedEvidenceId: r.evidenceId,
          pricingComposition: 'FEE', feeCents: 100000n, priceCents: 100000n,
          productionMode: 'INTERNAL', productionTeamId: teamId, financeMode: 'INTERNAL', financeTeamId: teamId,
        })) });
        await tx.evidenceScope.createMany({ data: rows.map(r => ({
          evidenceId: r.evidenceId, showId: r.showId, addedByPersonId: key(101),
        })) });
        await tx.dealReceipt.createMany({ data: rows.map(r => ({
          dealId: r.dealId, originShowId: r.showId, signalEvidenceId: r.evidenceId, amountCents: 20000n,
          receivedAt: '2026-12-19', book: 'INTERNAL', holderIsNineOrg: true, holderTeamId: teamId, ...actor,
        })) });
      });
    }
  }
  assert.equal(await db.show.count({ where: { title: { startsWith: prefix } } }), count);
  const login = await signIn('admin@nine.example', process.env.E7_FIXTURE_PASSWORD);
  assert(login?.token);
  const selects = async () => Number((await db.$queryRawUnsafe("SHOW GLOBAL STATUS LIKE 'Com_select'"))[0].Value);
  async function measure(name, run) {
    const before = await selects();
    const start = performance.now();
    try {
      const result = await readAs(login.token, run);
      console.log(name, result, Math.round(performance.now() - start), 'ms', await selects() - before, 'SELECT',
        Math.round(process.memoryUsage().rss / 1048576), 'MiB RSS');
    } catch (error) {
      console.error(name, error.code || error.name, Math.round(performance.now() - start), 'ms');
      process.exitCode = 1;
    }
  }
  await measure('Produção', async (tx, s) => {
    const first = await listProductionShows(tx, s, { q: prefix });
    const next = await listProductionShows(tx, s, { q: prefix, after: first.next });
    assert.equal(first.totalMatches, count);
    assert.equal(new Set([...first.items, ...next.items].map(x => x.id)).size, 100);
    return '2 × 50';
  });
  await measure('Financeiro', async (tx, s) => {
    const list = await listFinanceShows(tx, s, { q: prefix });
    assert.equal(list.items.length, count);
    assert.equal(list.items.reduce((n, r) => n + BigInt(r.receivedCents), 0n), 40000000n);
    return '2.000 recibos de R$ 200,00';
  });
  await measure('Relatórios', async (tx, s) => {
    const report = await getReportsPayload(tx, s, { view: 'admin', scope: 'all', period: 'all' });
    assert.equal(report.metrics.count.entries.filter(r => r.label.includes(prefix)).length, count);
    return '2.000 vendas';
  });
} finally { await db.$disconnect(); }
