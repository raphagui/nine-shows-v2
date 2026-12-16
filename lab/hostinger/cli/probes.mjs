import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { inspectDdl, nativeHistory } from './migrations.mjs';

const fixture = { id: 'show-sintetico', budgetCents: 100003 };
const amounts = [30001, 70002];

async function lockShow(tx, id) {
  const [row] = await tx.$queryRaw`SELECT id, budgetCents, revision, state FROM LabShow WHERE id = ${id} FOR UPDATE`;
  assert(row, 'show_sintetico_ausente');
  return row;
}

async function payment(tx, showId, intent, cents, afterLock = async () => {}) {
  const show = await lockShow(tx, showId);
  await afterLock();
  const recorded = await tx.labPayment.findUnique({ where: { intent } });
  if (recorded) {
    assert(recorded.showId === showId && recorded.cents === cents, 'intencao_divergente');
    return 'replayed';
  }
  const { _sum } = await tx.labPayment.aggregate({ where: { showId }, _sum: { cents: true } });
  assert(show.state === 'OPEN' && Number.isSafeInteger(cents) && cents > 0
    && (_sum.cents ?? 0) + cents <= show.budgetCents, 'fato_fora_do_saldo');
  await tx.labPayment.create({ data: { showId, intent, cents } });
  return 'created';
}

async function race(db, first, second) {
  const locked = Promise.withResolvers();
  const attempted = Promise.withResolvers();
  const release = Promise.withResolvers();
  const one = db.$transaction(async tx => {
    const [connection] = await tx.$queryRaw`SELECT CONNECTION_ID() AS id`;
    return first(tx, () => {
      locked.resolve(connection.id);
      return release.promise;
    });
  });
  await Promise.race([locked.promise, one]);
  const two = db.$transaction(async tx => {
    const [connection] = await tx.$queryRaw`SELECT CONNECTION_ID() AS id`;
    attempted.resolve(connection.id);
    return second(tx);
  });
  // Registra ambas as saídas antes de liberar o primeiro lock, inclusive rejeições.
  const result = Promise.allSettled([one, two]);
  try {
    const otherId = await Promise.race([attempted.promise, two]);
    assert.notEqual(await locked.promise, otherId, 'concorrencia_requer_conexoes_distintas');
    assert.equal(await Promise.race([two.then(() => false), sleep(80, true)]), true, 'segundo_comando_nao_esperou');
  } finally {
    release.resolve();
    await result;
  }
  return result;
}

async function revise(tx, id, action, afterLock = async () => {}) {
  const row = await lockShow(tx, id);
  await afterLock();
  assert(row.revision === 1 && row.state === 'OPEN', 'revisao_obsoleta');
  await tx.labShow.update({ where: { id }, data: action === 'close'
    ? { state: 'CLOSED', revision: 2 }
    : { budgetCents: row.budgetCents + 1, revision: 2 } });
}

export async function transactions(db, connection) {
  await nativeHistory(connection, 1);
  assert.equal(await db.labShow.count(), 0, 'prova_requer_uma_origem_sem_fixtures');
  await db.labShow.createMany({ data: [fixture,
    { id: 'race-edit', budgetCents: 1 }, { id: 'race-close', budgetCents: 1 }] });
  // Segunda sessão verifica visibilidade e rollback do par fato/outbox.
  await assert.rejects(db.$transaction(async tx => {
    await payment(tx, fixture.id, 'revertido', 12);
    await tx.labOutbox.create({ data: { id: 'rollback', mode: 'OK', retryAt: new Date(0) } });
    const [outside] = await connection.query("SELECT COUNT(*) AS n FROM LabOutbox WHERE id='rollback'");
    assert.equal(Number(outside.n), 0, 'evento_visivel_antes_do_commit');
    throw new Error('falha_injetada');
  }), /falha_injetada/);
  assert.equal(await db.labPayment.count(), 0, 'fato_restou_apos_rollback');
  assert.equal(await db.labOutbox.count(), 0, 'evento_restou_apos_rollback');

  const leg = await race(db,
    (tx, gate) => payment(tx, fixture.id, 'intencao-1', amounts[0], gate),
    (tx) => payment(tx, fixture.id, 'intencao-1', amounts[0]));
  assert.deepEqual(leg, [
    { status: 'fulfilled', value: 'created' }, { status: 'fulfilled', value: 'replayed' },
  ]);
  await assert.rejects(db.$transaction(tx => payment(tx, fixture.id, 'intencao-1', 1)), /intencao_divergente/);
  await db.$transaction(tx => payment(tx, fixture.id, 'intencao-2', amounts[1]));
  assert.equal(await db.labPayment.count(), 2, 'ocorrencia_duplicada');
  assert.equal((await db.labPayment.aggregate({ _sum: { cents: true } }))._sum.cents, fixture.budgetCents);

  for (const [id, winner, loser] of [['race-edit', 'edit', 'close'], ['race-close', 'close', 'edit']]) {
    const [first, second] = await race(db,
      (tx, gate) => revise(tx, id, winner, gate), (tx) => revise(tx, id, loser));
    assert(first.status === 'fulfilled' && second.status === 'rejected'
      && second.reason.message === 'revisao_obsoleta', 'conflito_de_revisao_nao_detectado');
    const row = await db.labShow.findUniqueOrThrow({ where: { id } });
    assert.equal(row.state, winner === 'close' ? 'CLOSED' : 'OPEN');
    assert.equal(row.budgetCents, winner === 'edit' ? 2 : 1);
  }

  // O banco, independentemente do código TypeScript, recusa FK e CHECK inválidos.
  await assert.rejects(connection.query('INSERT INTO LabPayment VALUES (?, ?, ?)', ['fk', 'ausente', 1]),
    { code: 'ER_NO_REFERENCED_ROW_2' });
  await assert.rejects(connection.query('INSERT INTO LabPayment VALUES (?, ?, ?)', ['check', fixture.id, -1]),
    { errno: 4025 });
  console.log(JSON.stringify({ rollback: true, payments: 2, cents: fixture.budgetCents, lockWaits: 3 }));
}

export async function rollbackWrite(db, connection) {
  await nativeHistory(connection, 2);
  const id = 'show-apos-expansao';
  await db.$transaction(async tx => {
    await tx.labShow.upsert({ where: { id }, create: { id, budgetCents: 1 }, update: {} });
    await tx.$executeRaw`UPDATE LabShow SET labNote = 'r2-sintetico' WHERE id = ${id}`;
    await payment(tx, id, 'intencao-r2', 1);
  });
  console.log(JSON.stringify({ recordedByR2: 'intencao-r2' }));
}

export async function rollbackCheck(db, connection) {
  await nativeHistory(connection, 2);
  await inspectDdl(connection, 2);
  assert.equal((await db.labPayment.findUniqueOrThrow({ where: { intent: 'intencao-r2' } })).cents, 1);
  assert.equal((await db.labPayment.aggregate({ _sum: { cents: true } }))._sum.cents, 100004);
  assert.equal(await db.labPayment.count(), 3);
  assert.equal(await db.$transaction(tx => payment(tx, 'show-apos-expansao', 'intencao-r2', 1)), 'replayed');
  const [row] = await db.$queryRaw`SELECT labNote FROM LabShow WHERE id = 'show-apos-expansao'`;
  assert.equal(row.labNote, 'r2-sintetico');
  console.log(JSON.stringify({ readWithOriginalClient: true, payments: 3, cents: 100004, replay: true }));
}

async function drain(db, receiver, limit) {
  const outcomes = [];
  for (let i = 0; i < limit; i++) {
    const result = await db.$transaction(async tx => {
      const [entry] = await tx.$queryRaw`
        SELECT id, mode, attempts FROM LabOutbox WHERE status='READY' AND retryAt <= UTC_TIMESTAMP(3)
        ORDER BY retryAt, id LIMIT 1 FOR UPDATE SKIP LOCKED
      `;
      if (!entry) return null;
      const attempts = entry.attempts + 1;
      const rejected = entry.mode === 'FAIL' || (entry.mode === 'FAIL_ONCE' && attempts === 1);
      if (!rejected) {
        // Receptor fictício com commit independente, no mesmo banco de laboratório.
        await receiver.query('INSERT INTO LabReceipt (id) VALUES (?) ON DUPLICATE KEY UPDATE id=VALUES(id)', [entry.id]);
      }
      const uncertain = entry.mode === 'UNCERTAIN' && attempts === 1;
      const status = rejected || uncertain ? (attempts >= 3 ? 'FAILED' : 'READY') : 'SENT';
      await tx.labOutbox.update({ where: { id: entry.id }, data: {
        attempts, status, retryAt: new Date(Date.now() + 350),
      } });
      return { id: entry.id, status, attempts };
    });
    if (!result) break;
    outcomes.push(result);
  }
  return outcomes;
}

export async function cronSeed(db) {
  assert.equal(await db.labOutbox.count(), 0, 'outbox_deve_estar_vazia');
  await db.labOutbox.createMany({ data: [
    { id: 'mock-ok', mode: 'OK' }, { id: 'mock-incerto', mode: 'UNCERTAIN' },
    { id: 'mock-repetir', mode: 'FAIL_ONCE' }, { id: 'mock-falhar', mode: 'FAIL' },
  ].map(row => ({ ...row, retryAt: new Date(0) })) });
}

export async function cron(db, connection, exercise) {
  assert.equal(process.env.TZ, 'UTC', 'cron_requer_TZ_UTC');
  if (!exercise) {
    console.log(JSON.stringify({ utc: new Date().toISOString(), outcomes: await drain(db, connection, 8) }));
    return;
  }
  for (let i = 0; i < 3; i++) {
    const results = await Promise.allSettled([drain(db, connection, 4), drain(db, connection, 4)]);
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    await sleep(400);
  }
  const events = await db.labOutbox.findMany({ orderBy: { id: 'asc' } });
  assert.deepEqual(events.map(({ id, attempts, status }) => [id, attempts, status]), [
    ['mock-falhar', 3, 'FAILED'], ['mock-incerto', 2, 'SENT'],
    ['mock-ok', 1, 'SENT'], ['mock-repetir', 2, 'SENT'],
  ]);
  assert.deepEqual(await db.labReceipt.findMany({ orderBy: { id: 'asc' } }),
    [{ id: 'mock-incerto' }, { id: 'mock-ok' }, { id: 'mock-repetir' }]);
  assert.deepEqual(await drain(db, connection, 1), []);
  console.log(JSON.stringify({ utc: new Date().toISOString(), events: events.length, receipts: 3, replay: 0 }));
}
