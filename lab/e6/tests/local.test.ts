import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { stat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createDb, db } from '../lib/db.ts';
import { changePrice, close, preview } from '../lib/domain.ts';
import { seed } from '../lib/fixtures.ts';
import { documentPreview, issue, removeOrphans, renderPdfkit, sha256, storePath } from '../lib/documents.ts';
import { digest, exportGroups, importGroups } from '../lib/package.ts';
import { evidence, get, mariaStatus, origin, post, run, status } from './support.ts';
import { launchChromium, renderChromium } from './render-chromium.ts';

const revisionOf = async (id: string) => (await db.show.findUniqueOrThrow({ where: { id } })).revision;
const balanceData = { action: 'pay', showId: 'b', obligationId: 'commission' };
const target = createDb(33308);
const objects = resolve(evidence, 'pdf');
after(async () => {
  await Promise.all([db.$disconnect(), target.$disconnect()]);
});

test('V01 · servidor de produção, HTML React e ambiente privado', async () => {
  const marker = process.env.LAB_PRIVATE_MARKER;
  assert.ok(marker);
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  const body = await page.text();
  assert.match(body, /laboratório E6.5/);
  assert.ok(!body.includes(marker));
  const health = await status(get('view=health'), 200);
  assert.deepEqual(await health.json(), { ready: true, release: 'r1' });
  const scripts = [...body.matchAll(/src="([^"]+\.js)"/g)].map(match => match[1]);
  assert.ok(scripts.length > 0);
  for (const src of scripts) {
    const response = await fetch(new URL(src, origin));
    assert.equal(response.status, 200);
    assert.ok(!(await response.text()).includes(marker));
  }
  const browser = await launchChromium();
  try {
    const tab = await browser.newPage({ viewport: { width: 800, height: 630 } });
    await tab.route('**/*', route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    await tab.goto(origin);
    await tab.getByRole('button', { name: 'Consultar servidor' }).click();
    await tab.getByText('Servidor respondeu', { exact: true }).waitFor({ timeout: 5000 });
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify({ health: 200, page: 200, browserAssetsChecked: scripts.length, reactHydration: true }));
});

test('V02 · MariaDB 12.3.4, InnoDB, constraints, rollback e pool de três conexões', async () => {
  await seed();
  const [server] = await db.$queryRaw<Array<{ version: string; timeZone: string; maxConnections: bigint }>>`
    SELECT VERSION() AS version, @@session.time_zone AS timeZone, @@max_connections AS maxConnections
  `;
  assert.match(server.version, /^12\.3\.4-MariaDB/);
  const engines = await db.$queryRaw<Array<{ T: string; ENGINE: string }>>`
    SELECT TABLE_NAME AS T, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'e65_lab'
  `;
  assert.ok(engines.length >= 10 && engines.every(table => table.ENGINE === 'InnoDB'));
  const ssl = await db.$queryRaw`SHOW SESSION STATUS LIKE 'Ssl_cipher'`;
  await assert.rejects(db.payment.create({ data: { intent: 'bad-fk', obligationId: 'missing', freeName: 'Avulso', cents: 1 } }),
    { code: 'P2003' });
  await assert.rejects(db.$executeRaw`
    INSERT INTO Payment(intent,obligationId,freeName,cents) VALUES ('bad-check','commission','Avulso',-1)
  `, /payment_cents_ck/);
  const client = createDb();
  try {
    const before = performance.now();
    const connections = await Promise.all(Array.from({ length: 9 }, () =>
      client.$transaction(async tx => {
        const [result] = await tx.$queryRaw<Array<{ id: bigint }>>`SELECT CONNECTION_ID() AS id, SLEEP(0.12)`;
        return Number(result.id);
      }),
    ));
    assert.equal(new Set(connections).size, 3);
    console.log(JSON.stringify({
      server: { ...server, maxConnections: Number(server.maxConnections) }, engines, ssl,
      connections, poolElapsedMs: performance.now() - before,
    }));
  } finally {
    await client.$disconnect();
  }

  const change = { showId: 'c', scope: 'local' as const, cents: 32178 };
  const { token } = await preview('admin', change);
  const before = await db.show.findUniqueOrThrow({ where: { id: 'c' } });
  await assert.rejects(changePrice('admin', change, token, db, async tx => {
    assert.equal(await tx.outbox.count({ where: { showId: 'c' } }), 2);
    assert.equal(await db.outbox.count({ where: { showId: 'c' } }), 0);
    throw new Error('falha injetada após atualização e outbox');
  }), /falha injetada/);
  assert.deepEqual(await db.show.findUniqueOrThrow({ where: { id: 'c' } }), before);
  assert.equal(await db.outbox.count({ where: { showId: 'c' } }), 0);
  assert.equal(await db.mockReceipt.count(), 0);
});

test('V03 · HTTP concorrente, identidade, centavos e fechamento em ambas as ordens', async () => {
  const payment = { ...balanceData, intent: 'partial', cents: 30001, recipientId: 'recipient' };
  const repetitions = await Promise.all([post('finance', payment), post('finance', payment)]);
  const recorded = [];
  for (const response of repetitions) recorded.push((await (await status(response, 200)).json()).recorded);
  assert.deepEqual(recorded.sort(), [false, true]);
  await status(post('finance', { ...payment, cents: 30002 }), 409, 'intencao_divergente');
  await status(post('finance', { ...payment, intent: 'fraction', cents: 1.25 }), 422, 'entrada_invalida');
  await status(post('finance', { ...payment, intent: 'outside', recipientId: 'empty' }), 422, 'destino_fora_do_escopo');
  const partial = await (await status(get('id=b&view=m26', 'seller'), 200)).json();
  assert.deepEqual(partial, [{ showId: 'b', obligationId: 'commission', forecast: 100003, due: 70002, received: 0 }]);
  await status(post('finance', { action: 'close', showId: 'b', revision: await revisionOf('b') }), 409, 'conciliacao_incompleta');
  await status(post('finance', { ...balanceData, intent: 'remainder', cents: 70002, freeName: 'Pessoa Sintética' }), 200);
  const book = await db.obligation.findMany({ where: { showId: 'b' }, include: { payments: true }, orderBy: { id: 'asc' } });
  assert.deepEqual(book.map(row => [row.book, row.kind, row.cents, row.payments.reduce((n, item) => n + item.cents, 0)]), [
    ['NINE', 'COMMISSION', 100003, 100003], ['EXTERNAL', 'CASH', 240077, 0], ['EXTERNAL', 'COST', 15331, 0],
  ]);
  assert.deepEqual(book[0].payments.map(row => [row.recipientId, row.freeName]), [['recipient', null], [null, 'Pessoa Sintética']]);

  const independent = createDb();
  const pendingLocks = await mariaStatus('INNODB_ROW_LOCK_WAITS');
  const options = { showId: 'b', scope: 'local' as const, cents: 88001 };
  try {
    const beforeFirst = await revisionOf('b');
    const first = await preview('admin', options);
    const held = Promise.withResolvers<void>();
    const letCommit = Promise.withResolvers<void>();
    const writer = changePrice('admin', options, first.token, db, async () => {
      held.resolve();
      await letCommit.promise;
    });
    await held.promise;
    const competingClose = close('finance', 'b', beforeFirst, independent);
    const closeConflict = assert.rejects(competingClose, /revisao_necessaria/);
    await delay(120);
    letCommit.resolve();
    await Promise.all([writer, closeConflict]);
    assert.equal(await db.snapshot.count(), 0);

    const next = { ...options, cents: 88002 };
    const second = await preview('admin', next);
    const beforeSecond = await revisionOf('b');
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const closing = close('finance', 'b', beforeSecond, db, async () => {
      locked.resolve();
      await release.promise;
    });
    await locked.promise;
    const competingEdit = changePrice('admin', next, second.token, independent);
    const editConflict = assert.rejects(competingEdit, /ciencia_obsoleta/);
    await delay(120);
    release.resolve();
    await Promise.all([closing, editConflict]);
    const closed = await db.snapshot.findUniqueOrThrow({ where: { showId_version: { showId: 'b', version: beforeSecond } } });
    assert.equal((await db.show.findUniqueOrThrow({ where: { id: 'b' } })).priceCents, options.cents);
    const revise = { ...next, revise: true };
    const approved = await preview('finance', revise);
    await changePrice('finance', revise, approved.token);
    await close('finance', 'b', await revisionOf('b'));
    assert.deepEqual(await db.snapshot.findUniqueOrThrow({
      where: { showId_version: { showId: 'b', version: beforeSecond } },
    }), closed);
    assert.equal(await db.snapshot.count(), 2);
    const actualWaits = await mariaStatus('INNODB_ROW_LOCK_WAITS') - pendingLocks;
    assert.ok(actualWaits >= 2);
    console.log(JSON.stringify({ recorded, obligations: book, conflictInBothOrders: true, actualWaits, preserved: digest(closed) }));
  } finally {
    await independent.$disconnect();
  }
});

test('V04 · autorização HTTP, revogação no conjunto afetado, ciência e M26', async () => {
  assert.deepEqual(await (await status(get('view=m26&id=b', 'recipient'), 200)).json(), [
    { showId: 'b', obligationId: 'commission', forecast: 0, due: 0, received: 30001 },
  ]);
  assert.deepEqual(await (await status(get('view=m26&id=b', 'homonym'), 200)).json(), []);
  assert.deepEqual(await (await status(get('view=m26&id=b&actor=seller', 'empty'), 200)).json(), []);
  await status(get('id=a'), 401);
  await status(get('id=a', 'empty'), 404, 'objeto_indisponivel');
  await status(post('recipient', { action: 'preview', showId: 'b', scope: 'local', cents: 1 }),
    403, 'alçada_comercial');

  const bundle = { showId: 'a', scope: 'bundle', cents: 400007 };
  const [originalA, originalB] = await Promise.all([revisionOf('a'), revisionOf('b')]);
  const bundlePreview = await (await status(post('seller', { action: 'preview', ...bundle }), 200)).json();
  assert.equal(bundlePreview.notice.length, 2);
  await db.access.delete({ where: { actor_team: { actor: 'seller', team: 'EXT' } } });
  await status(post('seller', { action: 'change', ...bundle, token: bundlePreview.token }), 404, 'objeto_indisponivel');
  await status(post('seller', { action: 'preview', ...bundle }), 404, 'objeto_indisponivel');
  await status(get('id=b', 'seller'), 404, 'objeto_indisponivel');
  assert.equal(await revisionOf('a'), originalA);
  assert.equal(await revisionOf('b'), originalB);
  await status(post('seller', { ...balanceData, action: 'pay', intent: 'unauthorized', cents: 1, recipientId: 'recipient' }), 403);

  const local = { ...bundle, scope: 'local' };
  const localPreview = await (await status(post('seller', { action: 'preview', ...local }), 200)).json();
  assert.deepEqual(localPreview.notice, [{
    object: 'Apresentação Aurora', previousCents: 125011, proposedCents: 400007,
  }]);
  assert.ok(!JSON.stringify(localPreview).includes('Irmão'));
  await status(post('seller', { action: 'change', ...local, cents: 400008, token: localPreview.token }), 409, 'ciencia_obsoleta');
  await status(post('admin', { action: 'change', ...local, token: localPreview.token }), 409, 'ciencia_obsoleta');
  await delay(1600);
  await status(post('seller', { action: 'change', ...local, token: localPreview.token }), 409, 'ciencia_obsoleta');
  assert.equal(await revisionOf('a'), originalA);
  const fresh = await (await status(post('seller', { action: 'preview', ...local }), 200)).json();
  await status(post('seller', { action: 'change', ...local, token: fresh.token }), 200);
  assert.equal(await revisionOf('a'), originalA + 1);
  assert.equal(await revisionOf('b'), originalB);
  await status(post('seller', { action: 'change', ...local, token: fresh.token }), 409, 'ciencia_obsoleta');

  for (const view of ['list', 'report', 'export']) {
    const admin = await status(get('view=' + view, 'admin'), 200);
    const seller = await status(get('view=' + view, 'seller'), 200);
    assert.match(seller.headers.get('vary') ?? '', /x-lab-actor/i);
    assert.doesNotMatch(await seller.text(), /Irmão|EXT|88002|person|freeName|recipientId|commission/);
    if (view === 'export') assert.match(await admin.text(), /Irmão/);
    const empty = await status(get('view=' + view, 'empty'), 200);
    assert.doesNotMatch(await empty.text(), /Aurora|Irmão|NINE|EXT/);
  }
  console.log(JSON.stringify({ bundle: 'denied-after-revocation', local: localPreview.notice, expired: 409, crossActor: 409, m26: { ownerBeforeRevoke: '100003/70002', recipient: 30001, homonym: 0 } }));
});

test('V05 · dois jobs UTC, queda/resposta incerta, retentativa e obsolescência', async () => {
  const env = { ...process.env, TZ: 'UTC' };
  const execute = async (mode: string) => {
    const job = await run(process.execPath, ['lib/job.ts', mode], { env, timeout: 15000 });
    console.log(job.stdout.trim());
    return JSON.parse(job.stdout).outcomes as Array<{ id: string; status: string; attempts: number }>;
  };
  const publish = async (cents: number) => {
    const request = { showId: 'c', scope: 'local' as const, cents };
    return changePrice('admin', request, (await preview('admin', request)).token);
  };

  await db.access.delete({ where: { actor_team: { actor: 'seller', team: 'NINE' } } });
  await publish(12121);
  await publish(13131);
  const revision = await revisionOf('c');
  assert.equal(await db.mockReceipt.count(), 0);
  const parallel = (await Promise.all([execute('uncertain'), execute('uncertain')])).flat();
  assert.equal(parallel.filter(row => row.id === `c:${revision}:calendar` && row.status === 'READY').length, 1);
  assert.equal(await db.mockReceipt.count(), 2);
  await delay(320);
  const retry = await execute('uncertain');
  assert.ok(retry.some(row => row.id === `c:${revision}:calendar` && row.status === 'SENT' && row.attempts === 2));
  assert.equal(await db.mockReceipt.count(), 2);
  for (const id of [`a:${await revisionOf('a')}:smtp`, `c:${revision - 1}:smtp`]) {
    assert.equal((await db.outbox.findUniqueOrThrow({ where: { id } })).status, 'SKIPPED');
    assert.equal(await db.mockReceipt.count({ where: { id } }), 0);
  }

  await publish(14141);
  const second = await revisionOf('c');
  const failure = await execute('fail-once');
  assert.ok(failure.some(row => row.id === `c:${second}:smtp` && row.status === 'READY'));
  assert.equal(await db.mockReceipt.count({ where: { id: `c:${second}:smtp` } }), 0);
  await delay(320);
  await execute('fail-once');
  assert.equal(await db.mockReceipt.count({ where: { id: `c:${second}:smtp` } }), 1);
  await publish(15151);
  for (let attempt = 0; attempt < 3; attempt++) {
    await execute('always-fail');
    await delay(320);
  }
  assert.equal(await db.outbox.count({ where: { status: 'FAILED', attempts: 3 } }), 2);
  await db.access.create({ data: { actor: 'seller', team: 'NINE' } });
});

test('V06 · editar, rever, emitir, baixar, versionar e comparar documentos', async () => {
  await mkdir(objects, { recursive: true });
  const original = { title: 'Contrato fictício · sessão de ensaio', note: 'Variável de teste: endereço Aurora.' };
  const edited = { title: 'Contrato fictício · edição revisada', note: 'Variável de teste: local alterado e cláusula fictícia ajustada.' };
  const statement = { title: 'Demonstrativo fictício · conciliação', note: 'Apresentação de ensaio e posição sintética.' };
  const prepare = async (kind: string, draft: typeof original) => (await (await status(post('seller',
    { action: 'document-preview', showId: 'a', kind, ...draft },
  ), 200)).json()) as { revision: number; html: string };
  const lifecycleBefore = await db.show.findUniqueOrThrow({ where: { id: 'a' } });
  const earlier = await prepare('contract', original);
  assert.ok(earlier.html.includes(original.note));
  assert.ok(!earlier.html.includes('Irmão externo'));
  const filesBeforeFailure = await db.document.count();
  await assert.rejects(issue('seller', 'a', 'contract', original, earlier.revision, async () => {
    throw new Error('renderer indisponível');
  }), /renderer indisponível/);
  assert.equal(await db.document.count(), filesBeforeFailure);

  const emit = async (kind: string, draft: typeof original, revision: number) =>
    (await (await status(post('seller', { action: 'document-issue', showId: 'a', kind, ...draft, revision }), 201))
      .json()) as { version: number; hash: string; bytes: number };
  const getPdf = async (kind: string, version: number) =>
    Buffer.from(await (await status(get(`view=object&id=a&kind=${kind}&version=${version}`, 'seller'), 200)).arrayBuffer());
  const v1 = await emit('contract', original, earlier.revision);
  const before = await getPdf('contract', 1);
  const later = await prepare('contract', edited);
  assert.ok(later.html.includes(edited.note) && !later.html.includes(original.note));
  await writeFile(join(objects, 'contract-v1-preview.html'), earlier.html);
  await writeFile(join(objects, 'contract-v2-preview.html'), later.html);
  await writeFile(join(objects, 'drafts-synthetic.json'), JSON.stringify({ original, edited, statement }, null, 2));
  assert.equal(await db.document.count(), 1);
  await status(post('seller', {
    action: 'document-issue', showId: 'a', kind: 'contract', ...edited, revision: later.revision - 1,
  }), 409, 'previa_obsoleta');
  const v2 = await emit('contract', edited, later.revision);
  const demonstration = await emit('statement', statement, (await prepare('statement', statement)).revision);
  assert.deepEqual([v1.version, v2.version, demonstration.version], [1, 2, 1]);
  assert.equal(sha256(before), v1.hash);
  assert.notEqual(v1.hash, v2.hash);
  assert.deepEqual(await getPdf('contract', 1), before);
  await status(get('view=object&id=a&kind=contract&version=1', 'empty'), 404);
  await status(get('view=object&id=a&kind=contract&version=1'), 401);
  assert.equal((await fetch(origin + '/' + v1.hash)).status, 404);

  const tail = { action: 'document-attach', showId: 'a', revision: later.revision };
  await status(post('seller', { ...tail, base64: Buffer.from('txt arbitrário').toString('base64') }), 422, 'pdf_invalido');
  await status(post('seller', { ...tail, base64: Buffer.from('%PDF- quebrado').toString('base64') }), 422, 'pdf_invalido');
  await status(post('empty', { ...tail, base64: before.toString('base64') }), 404);
  await status(post('seller', { ...tail, base64: before.toString('base64') }), 201);
  assert.deepEqual(await db.show.findUniqueOrThrow({ where: { id: 'a' } }), lifecycleBefore);
  const orphan = Buffer.from('bytes órfãos simulados após falha entre arquivo e metadados');
  const orphanHash = sha256(orphan);
  await writeFile(join(storePath(), orphanHash), orphan);
  assert.deepEqual(await removeOrphans(), [orphanHash]);
  assert.equal((await readdir(storePath())).length, 3);

  async function capture(name: string, pdf: Buffer, required: string[]) {
    const location = join(objects, name + '.pdf');
    await writeFile(location, pdf);
    const { stdout: info } = await run('pdfinfo', [location]);
    const { stdout: fonts } = await run('pdffonts', [location]);
    if (name.includes('pdfkit')) assert.match(fonts, /LiberationSans.*yes\s+yes\s+yes/);
    const { stdout: extracted } = await run('pdftotext', ['-layout', location, '-']);
    await writeFile(join(objects, name + '.txt'), extracted);
    await writeFile(join(objects, name + '.fonts.txt'), fonts);
    const pages = extracted.trimEnd().split('\f');
    assert.match(info, /^Pages:\s+3$/m);
    assert.equal(pages.length, 3);
    for (const [index, page] of pages.entries()) {
      assert.ok(page.includes('SEM VALOR JURÍDICO'));
      assert.ok(page.includes(`Página ${index + 1} de 3`));
      assert.ok(page.includes('Referência'));
    }
    assert.ok(pages[2].includes('44'), 'linha final da tabela/rider');
    for (const text of required) assert.ok(extracted.includes(text), text);
    assert.doesNotMatch(extracted, /Irmão externo|967093|credora|Pessoa Sintética|comissão/i);
    const bounds = await run('pdftotext', ['-bbox', location, '-']);
    const wordBounds = [...bounds.stdout.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/g)];
    assert.ok(wordBounds.length > 200);
    assert.ok(wordBounds.every(match => {
      const [, left, top, right, bottom] = match.map(Number);
      return left >= 32 && top >= 30 && right <= 563 && bottom <= 821;
    }), 'cada palavra dentro da área útil A4');
    console.log(JSON.stringify({ document: name, bytes: pdf.length, hash: sha256(pdf), pages: pages.length, words: wordBounds.length }));
  }
  await capture('contract-v1-pdfkit', before, [original.note, 'Rider técnico', 'iluminação']);
  await capture('contract-v2-pdfkit', await getPdf('contract', 2), [edited.note, 'Rider técnico', 'iluminação']);
  await capture('statement-v1-pdfkit', await getPdf('statement', 1), [statement.note, 'Tabela de conferência', 'Posição']);

  for (const [kind, draft] of [['contract', edited], ['statement', statement]] as const) {
    const { content } = await documentPreview('seller', 'a', kind, draft);
    let started = performance.now();
    const ramBefore = process.memoryUsage().rss;
    await renderPdfkit(content);
    console.log(JSON.stringify({
      renderer: 'PDFKit', kind, elapsedMs: performance.now() - started,
      nodeRssBefore: ramBefore, nodeRssAfter: process.memoryUsage().rss,
    }));
    started = performance.now();
    const pdf = await renderChromium(content);
    console.log(JSON.stringify({ renderer: 'Chromium', kind, elapsedMs: performance.now() - started }));
    await capture(`${kind}-comparison-chromium`, pdf, [draft.note]);
  }
});

test('V07 · manifesto, importação repetida, grupos, desconhecido e anulado', async () => {
  const started = performance.now();
  const packet = await exportGroups(['package', 'status']);
  await writeFile(join(evidence, 'package-synthetic.json'), JSON.stringify(packet, null, 2));
  const reopened: typeof packet = JSON.parse(await readFile(join(evidence, 'package-synthetic.json'), 'utf8'));

  const tampered = structuredClone(reopened);
  tampered.payload.shows[0].priceCents = 1;
  await assert.rejects(importGroups(target, tampered), /hash_divergente/);
  const unsupported = structuredClone(reopened);
  unsupported.manifest.version = 2;
  await assert.rejects(importGroups(target, unsupported), /formato_desconhecido/);
  const broken = structuredClone(reopened);
  broken.payload.obligations[0].creditorId = 'missing-party';
  broken.manifest.payloadHash = digest(broken.payload);
  broken.hash = digest(broken.manifest);
  await assert.rejects(importGroups(target, broken), { code: 'P2003' });
  assert.equal(await target.show.count(), 0);
  assert.equal(await target.importRecord.count(), 0);
  const operator = await Promise.all([importGroups(target, reopened), importGroups(target, reopened)]);
  assert.deepEqual(operator.sort(), ['already-imported', 'imported']);
  assert.equal(await importGroups(target, reopened), 'already-imported');
  assert.deepEqual(await exportGroups(['package', 'status'], target), packet);
  assert.equal((await target.show.findUniqueOrThrow({ where: { id: 'unknown' } })).priceCents, null);
  assert.deepEqual(await target.show.findUnique({ where: { id: 'void' }, select: { state: true, priceCents: true } }),
    { state: 'VOID', priceCents: 333 });
  assert.equal(await target.outbox.count(), 0);
  assert.equal(await target.mockReceipt.count(), 0);
  assert.equal(await target.importRecord.count(), 1);
  console.log(JSON.stringify({
    manifest: packet.manifest, hash: packet.hash, outcomes: operator, elapsedMs: performance.now() - started,
    paymentsCents: packet.payload.payments.reduce((sum, row) => sum + row.cents, 0), differenceCents: 0,
  }));
});

test('V08 · carga HTTP controlada, 1200 Shows, filtros, cursor, CPU, RSS e pool', async () => {
  await db.bundle.create({ data: { id: 'performance' } });
  await db.show.createMany({ data: Array.from({ length: 1200 }, (_, i) => ({
    id: `sample-${String(i).padStart(4, '0')}`, bundleId: 'performance', label: `Show fictício ${i}`,
    team: i % 3 === 0 ? 'EXT' : 'NINE', priceCents: 180100 + i,
    state: i % 11 === 0 ? 'VOID' : 'OPEN',
  })) });
  const pid = Number(process.env.LAB_APP_PID);
  assert.ok(pid > 0);
  const stats = async () => {
    const line = await readFile(`/proc/${pid}/stat`, 'utf8');
    const values = line.slice(line.lastIndexOf(')') + 2).trim().split(/\s+/);
    const rss = (await readFile(`/proc/${pid}/status`, 'utf8')).match(/^VmRSS:\s+(\d+)/m)?.[1];
    return { cpuTicks: Number(values[11]) + Number(values[12]), rssKiB: Number(rss) };
  };
  const queries = ['view=list&state=OPEN', 'view=list&team=NINE&state=OPEN&after=sample-0200', 'view=report&state=OPEN'];
  for (const query of queries) await status(get(query, 'seller'), 200);
  const databaseStats = async () => {
    const result = await run('docker', [
      '--host', 'unix://' + (process.env.LAB_DOCKER_SOCKET ?? '/var/run/docker.sock'),
      'exec', 'nine-e65-source', 'sh', '-c',
      'cat /proc/1/comm /proc/1/stat; grep VmRSS /proc/1/status; cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/cpu.max',
    ]);
    const [name, line, rss, cgroupMemory, cgroupCpu] = result.stdout.trim().split('\n');
    assert.equal(name, 'mariadbd');
    const values = line.slice(line.lastIndexOf(')') + 2).trim().split(/\s+/);
    return { cpuTicks: Number(values[11]) + Number(values[12]), rssKiB: Number(rss.match(/\d+/)?.[0]),
      cgroupMemory, cgroupCpu };
  };
  const dbBefore = await databaseStats();
  const before = await stats();
  const samples: Array<{ ms: number; status: number; query: string }> = [];
  const rss = [before.rssKiB];
  const threads = [await mariaStatus('THREADS_CONNECTED')];
  const start = performance.now();
  await Promise.all(Array.from({ length: 8 }, async (_, client) => {
    for (let request = 0; request < 30; request++) {
      const query = queries[(request + client) % queries.length];
      const t0 = performance.now();
      const response = await get(query, 'seller');
      const data = await response.json();
      samples.push({ ms: performance.now() - t0, status: response.status, query });
      if (response.ok) {
        assert.ok(data.every((row: { team: string }) => row.team === 'NINE'));
        if (query.includes('view=list')) {
          assert.equal(data.length, 25);
          const keys: string[] = data.map((row: { id: string }) => row.id);
          assert.deepEqual(keys, [...new Set(keys)].sort());
          if (query.includes('after=')) assert.ok(keys[0] > 'sample-0200');
        }
      }
      if (client === 0 && request % 5 === 0) {
        threads.push(await mariaStatus('THREADS_CONNECTED'));
        rss.push((await stats()).rssKiB);
      }
    }
  }));
  const afterRun = await stats();
  const elapsedMs = performance.now() - start;
  const p = (q: number) => [...samples].sort((left, right) => left.ms - right.ms)[Math.ceil(samples.length * q) - 1].ms;
  const summary = {
    inserted: 1200, totalRows: await db.show.count(), clients: 8, requests: samples.length,
    errors: samples.filter(sample => sample.status !== 200).length, p50Ms: p(0.5), p95Ms: p(0.95), elapsedMs,
    cpuTicks: afterRun.cpuTicks - before.cpuTicks, ticksPerSec: Number((await run('getconf', ['CLK_TCK'])).stdout.trim()),
    rssKiB: [...rss, afterRun.rssKiB], dbThreads: threads, dbMaxUsed: await mariaStatus('MAX_USED_CONNECTIONS'),
  };
  await writeFile(join(evidence, 'load-requests.jsonl'), samples.map(sample => JSON.stringify(sample)).join('\n') + '\n');
  console.log(JSON.stringify(summary));
  const dbAfter = await databaseStats();
  console.log(JSON.stringify({ dbBefore, dbAfter, dbCpuTicks: dbAfter.cpuTicks - dbBefore.cpuTicks }));
  assert.equal(summary.errors, 0);
  assert.equal(summary.requests, 240);
});
