import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';

const config = dbConfig();
const connection = await mariadb.createConnection(config);
try {
  await assertSynthetic(connection);
  await connection.query('DELETE FROM LoginWindow');
} finally { await connection.end(); }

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
  if (!process.argv.includes('--http-only')) await run('tests/browser.test.mjs');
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
  await stop(app);
  app = await start();
  assert.equal((await request('me', { headers })).status, 200);
  const restored = await request('clients?q=Cliente%20m%C3%B3vel%20E7', { headers });
  assert.equal(restored.status, 200);
  assert.deepEqual(await restored.json(), saved);
  console.log('Smoke após reinício: sessão opaca e cadastros continuaram disponíveis no MariaDB local.');
} finally { await stop(app); }
