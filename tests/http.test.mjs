import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { test, after } from 'node:test';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';
import { key, workspace, artist, client, venue } from '../scripts/fixture-ids.mjs';

const origin = process.env.E7_ORIGIN;
const requestOrigin = process.env.E7_HTTP_TEST_TARGET ?? origin;
if (process.env.E7_HOSTINGER_HOMOLOGATION === 'yes') {
  assert.match(requestOrigin ?? '', /^http:\/\/127\.0\.0\.1:[0-9]+$/);
}
const handlerMode = process.env.E7_HTTP_TEST_MODE === 'handler';
if (handlerMode) assert.equal(process.env.E7_HOSTINGER_HOMOLOGATION, 'yes');
const handler = handlerMode ? await import('../app/api/foundation/[[...path]]/route.ts') : null;
const NextRequest = handlerMode ? (await import('next/server')).NextRequest : null;
if (handlerMode) {
  after(async () => { const { database } = await import('../src/server/db.ts'); await (await database()).$disconnect(); });
}
async function request(path, options) {
  const address = requestOrigin + '/api/foundation/' + path;
  if (!handlerMode) return fetch(address, options);
  const request = new NextRequest(address, options);
  const segments = new URL(address).pathname.split('/').slice(3);
  const context = { params: Promise.resolve({ path: segments }) };
  return options?.method === 'POST' ? handler.POST(request, context) : handler.GET(request, context);
}
const password = process.env.E7_FIXTURE_PASSWORD;
assert(origin && password, 'Execute com o .env.local sintético.');

async function post(path, data, cookie, sendOrigin = origin) {
  return request(path, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: sendOrigin, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(data),
  });
}

async function get(path, cookie) {
  return request(path, { headers: cookie ? { cookie } : {} });
}

async function login(name) {
  const response = await post('login', { email: name + '@nine.example', password });
  assert.equal(response.status, 200, name + ' deve entrar');
  const header = response.headers.get('set-cookie');
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=strict/i);
  assert.match(header, /Expires=/i);
  if (origin.startsWith('https:')) assert.match(header, /;\s*Secure(?:;|$)/i);
  return header.split(';')[0];
}

async function data(response, status = 200) {
  const result = await response;
  const body = await result.json();
  assert.equal(result.status, status, JSON.stringify(body));
  assert.match(result.headers.get('cache-control'), /no-store/i);
  assert(!JSON.stringify(body).includes('passwordHash'));
  assert(!JSON.stringify(body).includes('tokenHash'));
  return body;
}
const command = (cookie, action, payload) => post('command', { action, ...payload }, cookie);
let admin, seller, second, sellerOther;

test('sessão real, expiração, logout, origem e respostas sem enumeração', async () => {
  await data(get('me'), 401);
  const bad = await data(post('login', { email: 'desconhecida@nine.example', password }), 401);
  assert.deepEqual(await data(post('login', { email: 'inativa@nine.example', password }), 401), bad);
  assert.deepEqual(await data(post('login', { email: 'admin@nine.example', password: 'senha incorreta' }), 401), bad);
  assert.deepEqual(await data(post('login', { email: 'externo-fora@nine.example', password }), 401), bad);
  await data(post('login', { email: 'admin@nine.example', password }, undefined, 'http://localhost:3888'), 403);
  admin = await login('admin');
  seller = await login('vendedor');
  sellerOther = await login('vendedor');
  second = await login('segunda');
  const logout = await login('financeiro');
  await data(post('logout', {}, logout));
  await data(get('me', logout), 401);
  const expired = await login('financeiro');
  const db = await mariadb.createConnection(dbConfig());
  try {
    await assertSynthetic(db);
    await db.query('UPDATE Session s JOIN Account a ON a.id = s.accountId SET s.expiresAt = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE a.email = ?', ['financeiro@nine.example']);
  } finally { await db.end(); }
  await data(get('me', expired), 401);
});

test('busca, detalhe, payload, carteiras e contexto de duas equipes', async () => {
  assert.deepEqual((await data(get('clients', seller))).filter(x => x.id === client.second), []);
  assert.deepEqual(await data(get('clients?q=Circuito', seller)), []);
  assert.equal((await data(get('clients?q=PEDRA', seller))).length, 1);
  assert.deepEqual(await data(get('clients?q=%25', seller)), []);
  await data(get('clients/' + client.second, seller), 404);
  await data(command(seller, 'client.update', { context: workspace.nine, id: client.second, revision: 0, data: { name: 'Sem acesso' } }), 404);
  await data(command(seller, 'client.update', { context: workspace.nine, id: client.seller, revision: 0, data: { name: 'Alteração', teamId: workspace.external } }), 422);
  await data(command(seller, 'account.active', { context: workspace.nine, id: key(201), revision: 0, active: true }), 403);
  await data(command(seller, 'context', { teamId: workspace.external }), 403);
  await data(command(admin, 'context', { teamId: workspace.outside }), 403);
  await data(get('clients/' + client.outside, admin), 404);
  await data(get('venues/' + venue.outside, seller), 404);
  assert.equal((await data(get('venues/' + venue.common, seller))).name, 'Teatro Vale Verde');
  await data(command(seller, 'venue.update', { context: workspace.nine, id: venue.common, revision: 0, data: { name: 'Nome alheio' } }), 403);
  assert.equal((await data(get('people?q=Alex', admin))).length, 2);
  await data(get('people/' + key(111), admin), 404);
  assert((await data(get('teams', admin))).some(item => item.id === workspace.empty));
  await data(get('people/' + key(150), seller), 403);
  assert.equal((await data(get('people/' + key(150), admin))).account, null);
  await data(command(second, 'context', { teamId: workspace.nine }));
  assert.deepEqual(new Set((await data(get('me', second))).roles), new Set(['SELLER','PRODUCER']));
  await data(command(second, 'context', { teamId: workspace.external }));
  await data(get('clients', second), 403);
  assert.deepEqual(await data(get('artists', second)), []);
  assert.deepEqual(await data(get('artists?q=Mar%C3%A9', second)), []);
  await data(get('artists/' + artist.external, second), 404);
  await data(command(second, 'context', { teamId: workspace.nine }));
});

test('Gestão Nine e externa, Produção, Financeiro e Artista usam alçadas equivalentes', async () => {
  for (const [loginName, allowedArtist] of [
    ['gestao', artist.nine], ['externo', artist.external], ['artista', artist.nine],
    ['financeiro', artist.nine], ['producao', null], ['sem-escopo', null],
  ]) {
    const cookie = await login(loginName);
    await data(get('clients', cookie), 403);
    await data(get('people', cookie), 403);
    if (loginName === 'sem-escopo') await data(get('artists', cookie), 403);
    else assert.deepEqual((await data(get('artists', cookie))).map(a => a.id), allowedArtist ? [allowedArtist] : []);
  }
  const externalSeller = await login('ext-vendas');
  await data(get('clients/' + client.external, externalSeller));
  await data(get('clients/' + client.seller, externalSeller), 404);
  await data(get('venues/' + venue.common, externalSeller));
});

test('criação e correção conservam ID e trilha e versões não se sobrescrevem', async () => {
  const marker = 'Cadastro HTTP ' + randomUUID();
  const created = await data(command(seller, 'client.create', {
    context: workspace.nine, teamId: workspace.nine, data: { name: marker, country: 'Portugal', postalCode: '0010-042', phone: '+351 00 123' },
  }));
  const initial = await data(get('clients/' + created.id, seller));
  assert.equal(initial.postalCode, '0010-042');
  await data(command(second, 'context', { teamId: workspace.nine }));
  await data(get('clients/' + created.id, second), 404);
  const alternatives = await Promise.all(['A', 'B'].map(suffix => command(seller, 'client.update', {
    context: workspace.nine, id: created.id, revision: initial.revision, data: { name: marker + suffix },
  })));
  assert.deepEqual(alternatives.map(r => r.status).sort(), [200, 409]);
  assert.equal((await data(get('clients/' + created.id, seller))).phone, '+351 00 123');
  const history = await data(get('audit', admin));
  assert(history.some(event => event.entityId === created.id && event.action === 'client.update' &&
    event.before.name === marker && event.actor.person.name === 'Renato Vale'));
});

test('G08 e revogação entre leitura prévia e escrita, com duas sessões', async () => {
  const current = await data(get('clients/' + client.seller, seller));
  const beforePerson = await data(get('people/' + key(101), admin));
  const initialSellerArtists = beforePerson.memberships
    .find(m => m.teamId === workspace.nine && m.role === 'SELLER')
    .artists.map(a => a.artistId);
  const db = await mariadb.createConnection(dbConfig());
  try {
    await assertSynthetic(db);
    await db.beginTransaction();
    await db.query('SELECT id FROM AuthorityGate WHERE id = 1 FOR UPDATE');
    let finished = false;
    const pending = command(sellerOther, 'client.update', {
      context: workspace.nine, id: client.seller, revision: current.revision, data: { name: 'Rascunho antigo' },
    }).finally(() => { finished = true; });
    await setTimeout(150);
    assert.equal(finished, false, 'A requisição permanece esperando o lock de autoridade.');
    await db.query("UPDATE Membership SET active=0, revision=revision+1 WHERE personId = ? AND teamId = ? AND role = 'SELLER'", [key(101), workspace.nine]);
    await db.commit();
    await data(pending, 409);
    await data(get('clients/' + client.seller, seller), 403);
    const history = await data(get('own-history', seller));
    assert.deepEqual(history.map(x => x.id).sort(), [key(71), key(72)]);
    assert(!JSON.stringify(history).includes('Apresentação reservada'));
    assert.equal(history.find(item => item.id === key(71)).authored, true);
    assert.equal(history.find(item => item.id === key(72)).ownBenefit, true);
  } finally {
    await db.rollback();
    await db.end();
    const person = await data(get('people/' + key(101), admin));
    const link = person.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
    await data(command(admin, 'membership.set', {
      context: null, teamId: workspace.nine, personId: key(101), role: 'SELLER', active: true, artistIds: initialSellerArtists, expectedRevision: link.revision,
    }));
  }
  assert.equal((await data(get('clients/' + client.seller, seller))).name, current.name);
});

test('R01: dois ADMINs não sobrescrevem vínculos ou carteiras obsoletos', async () => {
  const otherAdmin = await login('admin');
  const personId = key(101);
  const target = { context: null, teamId: workspace.nine, personId, role: 'SELLER' };
  async function link() {
    const person = await data(get('people/' + personId, admin));
    return person.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
  }
  const initial = await link();
  assert(initial.active);
  try {
    await data(command(admin, 'membership.set', { ...target, active: false, artistIds: [], expectedRevision: initial.revision }));
    await data(command(otherAdmin, 'membership.set', { ...target, active: true, artistIds: [artist.nine], expectedRevision: initial.revision }), 409);
    const revoked = await link();
    assert.equal(revoked.active, false);
    assert.equal(revoked.revision, initial.revision + 1);
    assert.deepEqual(revoked.artists, []);
  } finally {
    const current = await link();
    await data(command(admin, 'membership.set', { ...target, active: true, artistIds: initial.artists.map(a => a.artistId), expectedRevision: current.revision }));
  }
  const db = await mariadb.createConnection(dbConfig());
  const wallet = { context: null, clientId: client.seller, personId };
  async function grant() {
    const [row] = await db.query('SELECT active, revision FROM WalletGrant WHERE clientId=? AND personId=?', [wallet.clientId, wallet.personId]);
    return row;
  }
  try {
    await assertSynthetic(db);
    const start = await grant();
    assert.equal(Number(start.active), 1);
    await data(command(admin, 'wallet.set', { ...wallet, active: false, expectedRevision: start.revision }));
    await data(command(otherAdmin, 'wallet.set', { ...wallet, active: true, expectedRevision: start.revision }), 409);
    const revoked = await grant();
    assert.equal(Number(revoked.active), 0);
    assert.equal(revoked.revision, start.revision + 1);
    await data(command(admin, 'wallet.set', { ...wallet, active: true, expectedRevision: revoked.revision }));
    await data(command(otherAdmin, 'wallet.set', { ...wallet, active: false, expectedRevision: start.revision }), 409);
    assert.equal(Number((await grant()).active), 1);
  } finally {
    const current = await grant();
    if (current && !current.active) await data(command(admin, 'wallet.set', { ...wallet, active: true, expectedRevision: current.revision }));
    await db.end();
  }
});
 
test('desativação real descarta as duas sessões e preserva os fatos e a auditoria', async () => {
  const person = await data(get('people/' + key(101), admin));
  await data(command(admin, 'account.active', { context: null, id: person.account.id, revision: person.account.revision, active: false, reason: 'Ensaio de revogação' }));
  try {
    await data(get('own-history', seller), 401);
    await data(get('me', sellerOther), 401);
    await data(post('login', { email: 'vendedor@nine.example', password }), 401);
    const rows = await data(get('audit', admin));
    assert(rows.some(row => row.entityId === person.account.id && row.after.active === false && row.reason === 'Ensaio de revogação'));
  } finally {
    await data(command(admin, 'account.active', { context: null, id: person.account.id, revision: person.account.revision + 1, active: true }));
  }
});

test('limitação persistida por identificador desconhecido', async () => {
  const email = randomUUID() + '@nine.example';
  for (let i = 0; i < 8; i++) await data(post('login', { email, password }), 401);
  await data(post('login', { email, password }), 429);
});
