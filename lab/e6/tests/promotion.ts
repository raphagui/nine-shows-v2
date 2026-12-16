import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createDb, db } from '../lib/db.ts';
import { sha256 } from '../lib/documents.ts';
import { digest } from '../lib/package.ts';
import { evidence, get, post, status } from './support.ts';

const id = 'after-promotion';
const documentHash = async () => {
  const pdf = await status(get('view=object&id=a&kind=contract&version=1', 'seller'), 200);
  return sha256(Buffer.from(await pdf.arrayBuffer()));
};
const snapshots = () => db.snapshot.findMany({ orderBy: [{ showId: 'asc' }, { version: 'asc' }] });
const facts = () => db.payment.findMany({ orderBy: { intent: 'asc' } });
const phase = process.argv[2];
const target = createDb(33308);

try {
  const expectedRelease = phase === 'forward' ? 'r2' : 'r1';
  const health = await status(get('view=health'), phase === 'no-marker' ? 503 : 200);
  assert.deepEqual(await health.json(), { ready: phase !== 'no-marker', release: expectedRelease });
  if (phase === 'before') {
    const model = { snapshots: digest(await snapshots()), facts: digest(await facts()), pdf: await documentHash() };
    console.log(JSON.stringify(model));
  } else if (phase === 'forward') {
    const [column] = await db.$queryRaw<Array<{ found: bigint }>>`
      SELECT COUNT(*) AS found FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA='e65_lab' AND TABLE_NAME='Show' AND COLUMN_NAME='labNote'
    `;
    assert.equal(Number(column.found), 1);
    const newFact = { action: 'pay', showId: 'c', obligationId: 'new-c-charge', intent: id, cents: 99, freeName: 'Avulso sintético' };
    await db.obligation.create({ data: {
      id: 'new-c-charge', showId: 'c', book: 'NINE', kind: 'CASH', creditorId: 'seller', cents: 99,
    } });
    assert.deepEqual(await (await status(post('finance', newFact), 200)).json(), { recorded: true });
    console.log(JSON.stringify({ release: 'r2', column: 'labNote', fact: await db.payment.findUnique({ where: { intent: id } }) }));
  } else if (phase === 'rollback') {
    const baseline = JSON.parse(await readFile(join(evidence, 'promotion-before.log'), 'utf8'));
    assert.equal(digest(await snapshots()), baseline.snapshots);
    assert.equal(digest((await facts()).filter(row => row.intent !== id)), baseline.facts);
    assert.equal(await documentHash(), baseline.pdf);
    assert.ok(await db.payment.findUnique({ where: { intent: id } }));
    assert.equal(await target.payment.findUnique({ where: { intent: id } }), null);
    const repeat = { action: 'pay', showId: 'c', obligationId: 'new-c-charge', intent: id, cents: 99, freeName: 'Avulso sintético' };
    assert.deepEqual(await (await status(post('finance', repeat), 200)).json(), { recorded: false });
    console.log(JSON.stringify({
      release: 'r1', compatibleWithExpansion: true, snapshots: baseline.snapshots,
      previousFacts: baseline.facts, previousPdf: baseline.pdf, newFactIntact: true, missedPostSnapshotFacts: 1,
    }));
  } else {
    assert.equal(phase, 'no-marker');
    const response = await status(post('admin', { action: 'preview', showId: 'a', scope: 'local', cents: 1 }), 503);
    assert.deepEqual(await response.json(), { error: 'ambiente_privado_ausente' });
    console.log(JSON.stringify({ release: 'r1', absentMarker: 503, writePreparation: 503 }));
  }
} finally {
  await Promise.all([db.$disconnect(), target.$disconnect()]);
}
