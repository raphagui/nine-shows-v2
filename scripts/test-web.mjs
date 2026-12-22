import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const config = dbConfig();
async function clearLoginWindow() {
  const connection = await mariadb.createConnection(config);
  try {
    await assertSynthetic(connection);
    await connection.query('DELETE FROM LoginWindow');
  } finally { await connection.end(); }
}
await clearLoginWindow();

const origin = process.env.E7_TEST_ORIGIN ?? 'http://127.0.0.1:3108';
const url = new URL(origin);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.protocol, 'http:');
assert(Number(url.port) >= 1024);
const hostinger = process.env.E7_HOSTINGER_HOMOLOGATION === 'yes';
assert(!hostinger || process.argv.includes('--http-only'), 'Navegador exige HTTPS real na homologação.');
const env = { ...process.env, E7_ORIGIN: hostinger ? process.env.E7_ORIGIN : origin, E7_HTTP_TEST_TARGET: origin };

async function start() {
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', url.port], {
    env, stdio: 'inherit',
  });
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (server.exitCode !== null) break;
      const ready = await fetch(origin + '/api/foundation/me').catch(() => null);
      if (ready?.status === 401 && server.exitCode === null) return server;
      await setTimeout(200);
    }
    throw new Error('O servidor E7.0 não iniciou.');
  } catch (error) {
    await stop(server);
    throw error;
  }
}

async function stop(server) {
  if (server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, 'exit');
  }
}

async function run(file) {
  const child = spawn(process.execPath, ['--test', file], { env, stdio: 'inherit' });
  const [exit] = await once(child, 'exit');
  assert.equal(exit, 0);
}

async function request(path, options) {
  return fetch(origin + '/api/foundation/' + path, options);
}

let app = await start();
try {
  await run('tests/http.test.mjs');
  await clearLoginWindow();
  await run('tests/e72-http.test.mjs');
  await clearLoginWindow();
  await run('tests/e73-http.test.mjs');
  await clearLoginWindow();
  await run('tests/e74-http.test.mjs');
  await clearLoginWindow();
  await run('tests/e75-http.test.mjs');
  await clearLoginWindow();
  await run('tests/v97-http.test.mjs');
  await clearLoginWindow();
  await run('tests/v98-http.test.mjs');
  if (!process.argv.includes('--http-only')) {
    await clearLoginWindow();
    await run('tests/browser.test.mjs');
    await clearLoginWindow();
    await run('tests/e72-browser.test.mjs');
    await clearLoginWindow();
    await run('tests/e73-browser.test.mjs');
    await clearLoginWindow();
    await run('tests/e74-browser.test.mjs');
    await clearLoginWindow();
    await run('tests/e75-browser.test.mjs');
    await clearLoginWindow();
    await run('tests/v97-browser.test.mjs');
  }
  await clearLoginWindow();
  const auth = await request('login', {
    method: 'POST', headers: { origin: env.E7_ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@nine.example', password: process.env.E7_FIXTURE_PASSWORD }),
  });
  assert.equal(auth.status, 200);
  const headers = { cookie: auth.headers.get('set-cookie').split(';')[0] };
  const stored = await request('clients?q=Cliente%20m%C3%B3vel%20E7', { headers });
  assert.equal(stored.status, 200);
  const saved = await stored.json();
  if (!process.argv.includes('--http-only')) assert(saved.length > 0);
  // Verifica também dados E7.2 (Produção + Modelos de contrato + PDFs/comprovantes privados) antes e após reinício
  const prodBefore = await (await request('production', { headers })).json();
  const tplBefore = await (await request('contract-templates', { headers })).json();
  assert(prodBefore.items.length > 0, 'Deve haver shows de Produção antes do reinício');
  assert(tplBefore.items.length >= 6, 'Deve haver modelos de contrato antes do reinício');
  // Localiza um PDF de contrato emitido e um comprovante de Produção para validar armazenamento privado pós-reinício
  const dbBefore = await mariadb.createConnection(config);
  let contractDocId = null;
  let proofDocId = null;
  let artistPdfDocId = null;
  try {
    await assertSynthetic(dbBefore);
    const [cDoc] = await dbBefore.query("SELECT id FROM PrivateDocument WHERE kind = 'CONTRACT_DRAFT_PDF' ORDER BY uploadedAt DESC LIMIT 1");
    const [pDoc] = await dbBefore.query("SELECT id FROM PrivateDocument WHERE kind = 'PRODUCTION_PROOF' ORDER BY uploadedAt DESC LIMIT 1");
    const [aDoc] = await dbBefore.query("SELECT id FROM PrivateDocument WHERE kind = 'ARTIST_STATEMENT_PDF' ORDER BY uploadedAt DESC LIMIT 1");
    contractDocId = cDoc?.id ?? null;
    proofDocId = pDoc?.id ?? null;
    artistPdfDocId = aDoc?.id ?? null;
  } finally { await dbBefore.end(); }
  assert(contractDocId, 'Deve existir PDF privado de contrato emitido');
  assert(proofDocId, 'Deve existir comprovante privado de Produção');
  assert(artistPdfDocId, 'Deve existir PDF privado de demonstrativo do Artista emitido');
  await stop(app);
  app = await start();
  assert.equal((await request('me', { headers })).status, 200);
  const restored = await request('clients?q=Cliente%20m%C3%B3vel%20E7', { headers });
  assert.equal(restored.status, 200);
  assert.deepEqual(await restored.json(), saved);
  const prodAfter = await (await request('production', { headers })).json();
  const tplAfter = await (await request('contract-templates', { headers })).json();
  assert.equal(prodAfter.items.length, prodBefore.items.length);
  assert.equal(tplAfter.items.length, tplBefore.items.length);
  const pdfAfter = await request('documents/' + contractDocId, { headers });
  assert.equal(pdfAfter.status, 200);
  assert.equal(pdfAfter.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await pdfAfter.arrayBuffer()).subarray(0, 8).toString('ascii'), '%PDF-1.4');
  const proofAfter = await request('documents/' + proofDocId, { headers });
  assert.equal(proofAfter.status, 200);
  const artistPdfAfter = await request('documents/' + artistPdfDocId, { headers });
  assert.equal(artistPdfAfter.status, 200);
  assert.equal(artistPdfAfter.headers.get('content-type'), 'application/pdf');
  assert.equal(Buffer.from(await artistPdfAfter.arrayBuffer()).subarray(0, 8).toString('ascii'), '%PDF-1.4');
  console.log('Smoke após reinício: sessão opaca, cadastros, Produção, Financeiro, comprovante privado, PDF de contrato e PDF do Artista continuaram disponíveis no MariaDB local.');
} finally { await stop(app); }
