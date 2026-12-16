import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createDb, db } from '../lib/db.ts';
import { sha256, storePath } from '../lib/documents.ts';
import { exportGroups } from '../lib/package.ts';
import { run } from './support.ts';

const folder = '.run/backup';
const target = createDb(33308);

try {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  // The orchestrator stops the app and all jobs before this snapshot.
  const started = performance.now();
  const sourceRows = await exportGroups(['package', 'status', 'controls', 'performance']);
  const sourceDocs = await db.document.findMany({ orderBy: [{ showId: 'asc' }, { kind: 'asc' }, { version: 'asc' }] });
  const sourceOutbox = await db.outbox.findMany({ orderBy: { id: 'asc' } });
  const sourceReceipts = await db.mockReceipt.findMany({ orderBy: { id: 'asc' } });
  const dump = await run('./database.sh', ['dump'], { timeout: 20000 });
  const dumpPath = join(folder, 'source.sql');
  await writeFile(dumpPath, dump.stdout, { mode: 0o600 });
  const objectNames = await readdir(storePath());
  for (const name of objectNames) await copyFile(join(storePath(), name), join(folder, name));
  const snapshotMs = performance.now() - started;
  const restoreStarted = performance.now();
  // This always replaces the independent, volatile restore container.
  await run('./database.sh', ['stop', 'restore']);
  await run('./database.sh', ['start', 'restore'], { timeout: 60000 });
  const restoreLog = await run('bash', ['-c', 'exec ./database.sh restore < "$1"', 'restore', dumpPath], { timeout: 20000 });
  await mkdir(storePath(true), { recursive: true, mode: 0o700 });
  for (const name of objectNames) await copyFile(join(folder, name), join(storePath(true), name));
  const restored = await exportGroups(['package', 'status', 'controls', 'performance'], target);
  assert.deepEqual(restored, sourceRows);
  assert.deepEqual(await target.document.findMany({
    orderBy: [{ showId: 'asc' }, { kind: 'asc' }, { version: 'asc' }],
  }), sourceDocs);
  assert.deepEqual(await target.outbox.findMany({ orderBy: { id: 'asc' } }), sourceOutbox);
  assert.deepEqual(await target.mockReceipt.findMany({ orderBy: { id: 'asc' } }), sourceReceipts);
  for (const object of sourceDocs) {
    const sourceBytes = await readFile(join(storePath(), object.hash));
    const restoredBytes = await readFile(join(storePath(true), object.hash));
    assert.deepEqual(restoredBytes, sourceBytes);
    assert.equal(sha256(restoredBytes), object.hash);
    assert.equal(restoredBytes.length, object.bytes);
  }
  await run('./database.sh', ['readonly']);
  const [settings] = await target.$queryRaw<Array<{ Value: string }>>`SHOW GLOBAL VARIABLES LIKE 'read_only'`;
  assert.equal(settings.Value, 'ON');
  await assert.rejects(target.party.create({ data: { id: 'unexpected', label: 'Dados sintéticos' } }), /read.only/i);
  assert.equal(await target.party.count({ where: { id: 'unexpected' } }), 0);
  console.log(JSON.stringify({
    snapshotMs, restoreAndVerifyMs: performance.now() - restoreStarted,
    dumpBytes: Buffer.byteLength(dump.stdout), dumpHash: sha256(dump.stdout),
    dataHash: restored.hash, counts: restored.manifest.counts, objectNames,
    distinctInstances: await db.$queryRaw`SELECT @@hostname AS container`,
    restoredInstance: await target.$queryRaw`SELECT @@hostname AS container`,
    docs: sourceDocs.length, outbox: sourceOutbox.length, receipts: sourceReceipts.length,
    lostRows: 0, lostBytes: 0, diffCents: 0, destinationReadOnly: settings.Value, restoreStderr: restoreLog.stderr,
  }));
} finally {
  await Promise.all([db.$disconnect(), target.$disconnect()]);
}
