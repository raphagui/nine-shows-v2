import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const release = process.env.V17_BUILD_RELEASE ?? 'r1';
const username = 'prova-sintetica';
const secret = randomBytes(32).toString('hex');
const authorization = 'Basic ' + Buffer.from(username + ':' + secret).toString('base64');
const absent = ['/api/lab', '/api/seed', '/api/cron', '/api/restore', '/api/migrate', '/admin',
  '/artifacts/contrato-v1.pdf', '/.env', '/cli/lab.mjs', '/prisma/schema.prisma', '/package.json'];

async function serve(configured, probe) {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const app = spawn(process.execPath, [
    'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port),
  ], {
    env: { PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      V17_BUILD_RELEASE: release, ...(configured ? { V17_HTTP_USER: username, V17_HTTP_SECRET: secret } : {}) },
    stdio: 'ignore',
  });
  const done = once(app, 'exit');
  const base = 'http://127.0.0.1:' + port;
  const request = (path, options) => fetch(base + path, {
    redirect: 'manual', signal: AbortSignal.timeout(4000), ...options,
  });
  try {
    for (let i = 0; i < 40; i++) {
      if (app.exitCode !== null) throw new Error('next_start_falhou');
      const response = await request('/').catch(() => null);
      if (response?.ok) {
        await response.body?.cancel();
        await probe(request);
        return;
      }
      await sleep(200);
    }
    throw new Error('next_start_excedeu_prazo');
  } finally {
    app.kill('SIGTERM');
    await done;
  }
}

await serve(false, async request => {
  const response = await request('/prova', { headers: { authorization } });
  assert.equal(response.status, 503);
  assert.match(response.headers.get('cache-control'), /no-store/);
  console.log(JSON.stringify({ release, missingConfig: 503 }));
});

await serve(true, async request => {
  const response = await request('/');
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.match(body, /Nine Shows 2.0/);
  assert(!body.includes(secret) && !body.includes(username) && !body.includes('V17_HTTP'));
  const scripts = [...body.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match => match[1]);
  assert(scripts.length > 0);
  for (const path of scripts) {
    assert(path.startsWith('/_next/static/'));
    const asset = await request(path);
    const source = await asset.text();
    assert.equal(asset.status, 200);
    assert(!source.includes(secret) && !source.includes(username) && !source.includes('V17_HTTP'));
  }
  const invalids = [{}, { 'X-Lab-Actor': 'admin' }, { authorization: 'Bearer lab' },
    { authorization: 'Basic ' + Buffer.from('outro:' + secret).toString('base64') },
    { authorization: 'Basic ' + Buffer.from(username + ':senha-errada').toString('base64') }];
  for (const headers of invalids) {
    const denied = await request('/prova', { headers });
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get('www-authenticate'), /^Basic /);
    assert.match(denied.headers.get('cache-control'), /no-store/);
    assert(!((await denied.text()).includes(release)));
  }
  const headers = { authorization };
  const allowed = await request('/prova', { headers });
  const proof = await allowed.text();
  assert.equal(allowed.status, 200);
  assert.equal(proof, 'Acesso autorizado. Versão ' + release + '.');
  assert.match(allowed.headers.get('cache-control'), /no-store/);
  assert(allowed.headers.get('vary')?.toLowerCase().split(/,\s*/).includes('authorization'));
  assert.equal((await request('/prova')).status, 401);
  assert.equal((await request('/prova', { method: 'HEAD' })).status, 401);
  assert.equal((await request('/prova', { method: 'HEAD', headers })).status, 200);
  assert.equal((await request('/prova', { method: 'POST', headers })).status, 405);

  for (const path of absent) {
    assert.equal((await request(path)).status, 404, path);
    assert.equal((await request(path, { headers })).status, 404, path);
  }
  console.log(JSON.stringify({ release, home: 200, denied: invalids.length, authenticated: 200,
    assetsWithoutSecrets: scripts.length, absent: absent.length, head: [401, 200], post: 405 }));
});
