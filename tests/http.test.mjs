import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { test, after } from 'node:test';
import mariadb from 'mariadb';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';
import { key, workspace, artist, client, venue, deal as fixtureDeal, show as fixtureShow } from '../scripts/fixture-ids.mjs';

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

async function uploadDoc(cookie, { dealId, kind, context, fileName, mimeType, bytes }) {
  const form = new FormData();
  form.set('dealId', dealId);
  form.set('kind', kind);
  if (context !== null && context !== undefined) form.set('context', context);
  form.set('file', new Blob([bytes], { type: mimeType }), fileName);
  return fetch(requestOrigin + '/api/foundation/documents', {
    method: 'POST',
    headers: { origin, ...(cookie ? { cookie } : {}) },
    body: form,
  });
}

async function downloadDoc(cookie, docId) {
  return fetch(requestOrigin + '/api/foundation/documents/' + docId, {
    headers: cookie ? { cookie } : {},
  });
}

test('E7.1 R03: papel+artista+ação, venda própria de ADMIN sem transferir carteira e vendedor atribuído', async () => {
  seller = await login('vendedor');
  await data(command(second, 'context', { teamId: workspace.nine }));
  // Elisa (segunda) tem PRODUCER para [Sol da Serra, Banda Horizonte], mas SELLER somente para Sol da Serra.
  const elisaAgenda = await data(get('agenda', second));
  assert(elisaAgenda.items.some(i => i.artistId === artist.nine), 'Elisa deve ver Sol da Serra na agenda');
  assert(elisaAgenda.items.some(i => i.artistId === artist.nineSecond), 'Elisa deve ver Banda Horizonte na agenda como Produtora');

  // R03 negativo: Elisa tenta vender Banda Horizonte (escopo apenas de PRODUCER, não de SELLER) -> 403
  await data(command(second, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.second,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nineSecond, title: 'Tentativa sem escopo SELLER', commercialDate: '2027-03-10' }],
  }), 403);

  // R03 positivo: Elisa vende Sol da Serra usando cliente da própria carteira -> 200
  const elisaDeal = await data(command(second, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.second,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nine, title: 'Show Elisa R03', commercialDate: '2027-03-12', clockTime: '21:00', pricingComposition: 'GLOBAL', price: '18000,00' }],
  }));
  assert(elisaDeal.id);
  // Outro vendedor (Renato) não acessa negociação da Elisa -> 404
  await data(get('deals/' + elisaDeal.id, seller), 404);

  // Produção com lista artística vazia -> agenda vazia, comercial 403
  const prod = await login('producao');
  assert.deepEqual((await data(get('agenda', prod))).items, []);
  await data(get('deals', prod), 403);

  // ADMIN venda própria usando cliente da carteira de Renato sem transferir carteira
  const adminOwn = await data(command(admin, 'deal.create', {
    context: null,
    teamId: workspace.nine,
    ownerPersonId: key(100),
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nine, title: 'Venda Própria ADMIN', commercialDate: '2027-04-10', pricingComposition: 'GLOBAL', price: '25000,00' }],
  }));
  const adminOwnDetail = await data(get('deals/' + adminOwn.id, admin));
  assert.equal(adminOwnDetail.ownerPersonId, key(100));
  assert.equal(adminOwnDetail.createdByPersonId, key(100));
  // Carteira de Renato continua intacta (não foi transferida nem removida)
  assert.equal((await data(get('clients/' + client.seller, seller))).id, client.seller);

  // ADMIN atribuindo venda a Renato (owner != createdBy) com cliente da carteira de Renato -> 200
  const adminAssigned = await data(command(admin, 'deal.create', {
    context: null,
    teamId: workspace.nine,
    ownerPersonId: key(101),
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nineSecond, title: 'Venda Atribuída a Renato', commercialDate: '2027-04-15', pricingComposition: 'GLOBAL', price: '30000,00' }],
  }));
  const assignedDetail = await data(get('deals/' + adminAssigned.id, seller));
  assert.equal(assignedDetail.ownerPersonId, key(101));
  assert.equal(assignedDetail.createdByPersonId, key(100));

  // ADMIN tentando atribuir venda a Renato usando cliente exclusivo de Elisa -> rejeitado (403)
  await data(command(admin, 'deal.create', {
    context: null,
    teamId: workspace.nine,
    ownerPersonId: key(101),
    clientId: client.second,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nine, title: 'Carteira incompatível', commercialDate: '2027-04-16' }],
  }), 403);
});

test('E7.1 HARM-C01/C02-G1, S97 parcelas 100%/0,01, S29 sinal parcial/extensão, S86/S87 troca de cliente e 409', async () => {
  const reqId = 'req-multi-' + randomUUID().slice(0, 12);
  const createPayload = {
    context: workspace.nine,
    requestId: reqId,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    installments: [
      { source: 'percent', percent: '33,3333', dueDate: '2027-05-01' },
      { source: 'percent', percent: '33,3333', dueDate: '2027-05-15' },
      { source: 'percent', percent: '33,3334', dueDate: '2027-06-01' },
    ],
    shows: [
      {
        artistId: artist.nine,
        title: 'Festival Duplo HARM-C01',
        commercialDate: '2027-06-10',
        clockTime: '22:00',
        overnight: false,
        pricingComposition: 'BREAKDOWN',
        fee: '40000,00',
        logistics: '10000,00',
      },
      {
        artistId: artist.nineSecond,
        title: 'Festival Duplo HARM-C01',
        commercialDate: '2027-06-10',
        clockTime: '01:30',
        overnight: true,
        pricingComposition: 'GLOBAL',
        price: '30000,00',
      },
    ],
  };

  const created = await data(command(seller, 'deal.create', createPayload));
  // Idempotência por requestId: reenvio retorna o mesmo acordo sem duplicar
  const replay = await data(command(seller, 'deal.create', createPayload));
  assert.equal(replay.id, created.id);

  let detail = await data(get('deals/' + created.id, seller));
  assert.equal(detail.totalCents, '8000000');
  assert.equal(detail.installmentSummary.sumCents, '8000000');
  assert.equal(detail.installmentSummary.unplannedCents, '0');
  const show1 = detail.shows.find(s => s.artistId === artist.nine);
  const show2 = detail.shows.find(s => s.artistId === artist.nineSecond);
  assert.equal(show2.overnight, true);
  assert.equal(show2.effectiveDate, '2027-06-11');

  // HARM-C02-G1: payload contraditório INDIVIDUAL + packageTotal -> 422
  await data(command(seller, 'deal.pricing.update', {
    context: workspace.nine,
    id: detail.id,
    revision: detail.revision,
    priceMode: 'INDIVIDUAL',
    packageTotal: '10000,00',
  }), 422);

  // S97: diferença de R$ 0,01 acima do total -> 422 rejeitada
  await data(command(seller, 'deal.installments.update', {
    context: workspace.nine,
    id: detail.id,
    revision: detail.revision,
    installments: [
      { source: 'amount', amount: '40000,00' },
      { source: 'amount', amount: '40000,01' },
    ],
  }), 422);

  // S97: plano parcial permitido (50% = R$ 40.000,00)
  await data(command(seller, 'deal.installments.update', {
    context: workspace.nine,
    id: detail.id,
    revision: detail.revision,
    installments: [{ source: 'percent', percent: '50', dueDate: '2027-05-05' }],
  }));
  detail = await data(get('deals/' + detail.id, seller));
  assert.equal(detail.installmentSummary.sumCents, '4000000');
  assert.equal(detail.installmentSummary.unplannedCents, '4000000');

  // Concorrência otimista (409) em edição simultânea do acordo
  const race = await Promise.all(['Termo A', 'Termo B'].map(terms => command(seller, 'deal.pricing.update', {
    context: workspace.nine,
    id: detail.id,
    revision: detail.revision,
    priceMode: 'INDIVIDUAL',
    terms,
  })));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);

  // S29: confirmação parcial por sinal (somente show1) + idempotência + extensão explícita sem duplicar
  detail = await data(get('deals/' + detail.id, seller));
  const sigReq = 'sig-' + randomUUID().slice(0, 12);
  const sig1 = await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: detail.id,
    dealRevision: detail.revision,
    requestId: sigReq,
    showIds: [show1.id],
    amount: '15000,00',
    paidAt: '2027-04-20',
    note: 'Sinal parcial de teste',
  }));
  const sigReplay = await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: detail.id,
    dealRevision: detail.revision,
    requestId: sigReq,
    showIds: [show1.id],
    amount: '15000,00',
    paidAt: '2027-04-20',
  }));
  assert.equal(sigReplay.evidenceId, sig1.evidenceId);

  detail = await data(get('deals/' + detail.id, seller));
  assert.equal(detail.shows.find(s => s.id === show1.id).confirmed, true);
  assert.equal(detail.shows.find(s => s.id === show2.id).confirmed, false);
  assert.equal(detail.evidences.length, 1);

  // Extensão explícita do sinal para show2 sem duplicar evidência
  await data(command(seller, 'evidence.signal.extend', {
    context: workspace.nine,
    dealId: detail.id,
    dealRevision: detail.revision,
    evidenceId: sig1.evidenceId,
    requestId: 'ext-' + randomUUID().slice(0, 12),
    showIds: [show2.id],
  }));
  detail = await data(get('deals/' + detail.id, seller));
  assert.equal(detail.shows.find(s => s.id === show2.id).confirmed, true);
  assert.equal(detail.evidences.length, 1);
  assert.equal(detail.evidences[0].showIds.length, 2);

  // S86/S87: substituir cliente preserva deal.id e clientNameAtRecord histórico na evidência
  const altClient = await data(command(seller, 'client.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    data: { name: 'Produtora Substituta ' + randomUUID().slice(0, 5), city: 'Campinas' },
  }));
  await data(command(seller, 'deal.client.replace', {
    context: workspace.nine,
    id: detail.id,
    revision: detail.revision,
    clientId: altClient.id,
  }));
  const afterReplace = await data(get('deals/' + detail.id, seller));
  assert.equal(afterReplace.id, detail.id);
  assert.equal(afterReplace.client.id, altClient.id);
  assert.equal(afterReplace.evidences[0].clientNameAtRecord, 'Festival Pedra Clara');
});

test('E7.1 S24/S25: upload real de PDF privado, rejeições negativas, contrato assinado e download autorizado', async () => {
  if (handlerMode) return; // Multipart stream testado contra servidor HTTP real
  const dealBefore = await data(get('deals/' + fixtureDeal.confirmed, seller));
  const origConfirmedEvidenceId = dealBefore.shows[0].confirmedEvidenceId;

  // Negativo 1: bytes falsos com extensão .pdf -> 422
  const fakeRes = await uploadDoc(seller, {
    dealId: fixtureDeal.confirmed,
    kind: 'CONTRACT_SIGNED',
    context: workspace.nine,
    fileName: 'falso.pdf',
    mimeType: 'application/pdf',
    bytes: Buffer.from('isto-nao-e-um-pdf-valido', 'utf8'),
  });
  assert.equal(fakeRes.status, 422);

  // Negativo 2: usuário sem acesso ao acordo (segunda) tenta subir arquivo -> 403
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');
  const expectedSha = createHash('sha256').update(pdfBytes).digest('hex');
  const unauthUpload = await uploadDoc(second, {
    dealId: fixtureDeal.confirmed,
    kind: 'CONTRACT_SIGNED',
    context: workspace.nine,
    fileName: 'contrato-invasao.pdf',
    mimeType: 'application/pdf',
    bytes: pdfBytes,
  });
  assert.equal(unauthUpload.status, 403);

  // Positivo: upload real do PDF privado -> 201 com SHA-256 exato
  const upRes = await uploadDoc(seller, {
    dealId: fixtureDeal.confirmed,
    kind: 'CONTRACT_SIGNED',
    context: workspace.nine,
    fileName: 'contrato-assinado-e71.pdf',
    mimeType: 'application/pdf',
    bytes: pdfBytes,
  });
  assert.equal(upRes.status, 201);
  const uploaded = await upRes.json();
  assert.equal(uploaded.sha256, expectedSha);
  assert.equal(uploaded.byteSize, pdfBytes.byteLength);

  // Negativo 3: contrato sem signedDeclared=true é rejeitado (422)
  await data(command(seller, 'evidence.contract.record', {
    context: workspace.nine,
    dealId: fixtureDeal.confirmed,
    dealRevision: dealBefore.revision,
    requestId: 'ctr-fail-' + randomUUID().slice(0, 8),
    showIds: [fixtureShow.confirmed],
    documentId: uploaded.id,
    signedDeclared: false,
  }), 422);

  // Positivo: contrato assinado após sinal preserva confirmedEvidenceId original!
  await data(command(seller, 'evidence.contract.record', {
    context: workspace.nine,
    dealId: fixtureDeal.confirmed,
    dealRevision: dealBefore.revision,
    requestId: 'ctr-ok-' + randomUUID().slice(0, 8),
    showIds: [fixtureShow.confirmed],
    documentId: uploaded.id,
    signedDeclared: true,
    note: 'Contrato assinado anexado após sinal',
  }));
  const dealAfter = await data(get('deals/' + fixtureDeal.confirmed, seller));
  assert.equal(dealAfter.shows[0].confirmedEvidenceId, origConfirmedEvidenceId);
  assert(dealAfter.evidences.some(e => e.type === 'CONTRACT' && e.document?.id === uploaded.id));

  // Download privado autorizado vs bloqueado
  assert.equal((await downloadDoc(undefined, uploaded.id)).status, 401);
  assert.equal((await downloadDoc(second, uploaded.id)).status, 404);
  const extSeller = await login('ext-vendas');
  assert.equal((await downloadDoc(extSeller, uploaded.id)).status, 404);

  const okDownload = await downloadDoc(seller, uploaded.id);
  assert.equal(okDownload.status, 200);
  assert.match(okDownload.headers.get('cache-control') ?? '', /private, no-store/i);
  assert.equal(okDownload.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(okDownload.headers.get('x-document-sha256'), expectedSha);
  const received = Buffer.from(await okDownload.arrayBuffer());
  assert.deepEqual(received, pdfBytes);
});

test('E7.1 S82 indisponibilidade, S27 expiração/recuperação, S30/S93 adiar/cancelar e G08 own-deals', async () => {
  const artistCookie = await login('artista');

  // S82 negativo: vendedor não pode registrar indisponibilidade -> 403
  await data(command(seller, 'unavailability.create', {
    context: workspace.nine,
    artistId: artist.nine,
    date: '2027-08-15',
    reason: 'Tentativa indevida de vendedor',
  }), 403);

  // S82 negativo: não pode registrar indisponibilidade em data com show já confirmado (2026-12-20)
  await data(command(artistCookie, 'unavailability.create', {
    context: workspace.nine,
    artistId: artist.nine,
    date: '2026-12-20',
    reason: 'Conflito com show confirmado',
  }), 409);

  // S82 positivo: artista registra indisponibilidade com motivo privado
  const block = await data(command(artistCookie, 'unavailability.create', {
    context: workspace.nine,
    artistId: artist.nine,
    date: '2027-08-15',
    reason: 'Motivo reservado da família',
  }));
  try {
    // Vendedor vê bloqueio na agenda, mas motivo vem null (não vaza!)
    const sellerAgenda = await data(get('agenda', seller));
    const foundForSeller = sellerAgenda.unavailabilities.find(u => u.id === block.id);
    assert(foundForSeller, 'Vendedor deve ver data indisponível');
    assert.equal(foundForSeller.reason, null);
    assert(!JSON.stringify(sellerAgenda).includes('Motivo reservado da família'));

    // Artista e ADMIN veem o motivo real
    const artistAgenda = await data(get('agenda', artistCookie));
    assert.equal(artistAgenda.unavailabilities.find(u => u.id === block.id).reason, 'Motivo reservado da família');

    // Criar negociação em data bloqueada é permitido (aviso), mas confirmar por sinal é bloqueado (422)
    const blockedDeal = await data(command(seller, 'deal.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [{ artistId: artist.nine, title: 'Show em Data Bloqueada', commercialDate: '2027-08-15', clockTime: '20:00' }],
    }));
    const bd = await data(get('deals/' + blockedDeal.id, seller));
    assert.equal(bd.shows[0].unavailableDefinite, true);
    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine,
      dealId: bd.id,
      dealRevision: bd.revision,
      requestId: 'sig-blk-' + randomUUID().slice(0, 8),
      showIds: [bd.shows[0].id],
      amount: '5000,00',
      paidAt: '2027-07-01',
    }), 409);
  } finally {
    const cur = (await data(get('agenda', artistCookie))).unavailabilities.find(u => u.id === block.id);
    if (cur) {
      await data(command(artistCookie, 'unavailability.remove', {
        context: workspace.nine,
        id: cur.id,
        revision: cur.revision,
        reason: 'Fim do ensaio S82',
      }));
    }
  }

  // S27 expiração automática (sem botão manual) e recuperação + S30/S93 adiar, remarcar e cancelar
  const pastDeal = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nine, title: 'Show Expirável S27', commercialDate: '2025-05-10' }],
  }));
  // Tentativa de forçar data arbitrária via comando antigo negotiations.expire é rejeitada (422)
  await data(command(seller, 'negotiations.expire', { context: workspace.nine, asOfDate: '2099-01-01' }), 422);
  let pd = await data(get('deals/' + pastDeal.id, seller));
  assert.equal(pd.shows[0].phase, 'EXPIRED');
  assert(pd.revisions.some(r => r.kind === 'show.auto_expired' && r.actorName.includes('Sistema')));

  // Recuperar (EXPIRED -> ACTIVE com nova data)
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine,
    id: pd.shows[0].id,
    revision: pd.shows[0].revision,
    phase: 'ACTIVE',
    commercialDate: '2027-09-10',
    clockTime: '21:00',
    note: 'Negociação retomada',
  }));
  pd = await data(get('deals/' + pastDeal.id, seller));
  assert.equal(pd.shows[0].phase, 'ACTIVE');
  assert.equal(pd.shows[0].commercialDate, '2027-09-10');

  // Adiar (ACTIVE -> POSTPONED) preservando priorCommercialDate
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine,
    id: pd.shows[0].id,
    revision: pd.shows[0].revision,
    phase: 'POSTPONED',
    retainPriorDate: true,
    note: 'Reagendamento solicitado',
  }));
  pd = await data(get('deals/' + pastDeal.id, seller));
  assert.equal(pd.shows[0].phase, 'POSTPONED');
  assert.equal(pd.shows[0].priorCommercialDate, '2027-09-10');

  // Cancelar (POSTPONED -> CANCELED)
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine,
    id: pd.shows[0].id,
    revision: pd.shows[0].revision,
    phase: 'CANCELED',
    note: 'Evento cancelado pelo contratante',
  }));
  pd = await data(get('deals/' + pastDeal.id, seller));
  assert.equal(pd.shows[0].phase, 'CANCELED');

  // G08 own-deals: mesmo sem equipe ativa, conta ativa consulta vendas próprias
  const pBefore = await data(get('people/' + key(101), admin));
  const linkBefore = pBefore.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
  const origArtists = linkBefore.artists.map(a => a.artistId);
  try {
    await data(command(admin, 'membership.set', {
      context: null, teamId: workspace.nine, personId: key(101), role: 'SELLER', active: false, artistIds: [], expectedRevision: linkBefore.revision,
    }));
    await data(get('deals', seller), 403);
    const ownDeals = await data(get('own-deals', seller));
    assert(ownDeals.some(d => d.id === fixtureDeal.confirmed), 'G08 deve preservar consulta às vendas próprias enquanto conta ativa');
  } finally {
    const pNow = await data(get('people/' + key(101), admin));
    const linkNow = pNow.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
    await data(command(admin, 'membership.set', {
      context: null, teamId: workspace.nine, personId: key(101), role: 'SELLER', active: true, artistIds: origArtists, expectedRevision: linkNow.revision,
    }));
  }
});

function shiftIsoDate(iso, deltaDays) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

test('E71-R01 HTTP: D+7 ativo, D+8 expirado automaticamente sem write em leitura, fato tardio, recuperação e concorrência', async () => {
  const home = await data(get('home', seller));
  const today = home.today;
  const d7Date = shiftIsoDate(today, -7); // Hoje é D+7 -> ainda dentro da carência!
  const d8Date = shiftIsoDate(today, -8); // Hoje é D+8 -> expirado automaticamente!

  // 1. Negociação em D+7 permanece ACTIVE em Comercial, Agenda e Início
  const dealD7 = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nine, title: 'Carência D+7 Ativa', commercialDate: d7Date, clockTime: '21:00' }],
  }));
  const d7Detail = await data(get('deals/' + dealD7.id, seller));
  assert.equal(d7Detail.shows[0].phase, 'ACTIVE');
  const dealsD7 = await data(get('deals', seller));
  assert.equal(dealsD7.items.find(d => d.id === dealD7.id).statusKey, 'NEGOTIATION');

  // 2. Pacote em D+8 (com D+1 madrugada): sai das ativas automaticamente em Agenda, Comercial, Início e Ficha sem atribuir ao vendedor
  const dealD8 = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [
      { artistId: artist.nine, title: 'D+8 Expirado Madrugada', commercialDate: d8Date, clockTime: '02:00', overnight: true },
      { artistId: artist.nineSecond, title: 'D+8 Irmão Fato Tardio', commercialDate: d8Date, clockTime: '22:00' },
    ],
  }));
  const d8Detail = await data(get('deals/' + dealD8.id, seller));
  const showA = d8Detail.shows.find(s => s.artistId === artist.nine);
  const showB = d8Detail.shows.find(s => s.artistId === artist.nineSecond);
  assert.equal(showA.phase, 'EXPIRED');
  assert.equal(showB.phase, 'EXPIRED');
  assert(d8Detail.revisions.some(r => r.kind === 'show.auto_expired' && r.actorName.includes('Sistema')));
  // Consistência em Agenda, Comercial e Início (fora das pendentes ativas)
  const agendaD8 = await data(get('agenda', seller));
  assert.equal(agendaD8.items.find(i => i.id === showA.id).statusKey, 'EXPIRED');
  const dealsD8 = await data(get('deals', seller));
  assert.equal(dealsD8.items.find(d => d.id === dealD8.id).statusKey, 'EXPIRED');
  const homeD8 = await data(get('home', seller));
  assert(!homeD8.pendingConfirmations.some(d => d.id === dealD8.id));

  // 3. Confirmação normal (historical=false) sobre show D+8 expirado é bloqueada (409)
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: dealD8.id,
    dealRevision: d8Detail.revision,
    requestId: 'sig-exp-' + randomUUID().slice(0, 8),
    showIds: [showA.id],
    amount: '3000,00',
    paidAt: d8Date,
  }), 409);

  // 4. Tentativa de recuperar showA para data que também já venceu D+8 -> rejeitada (422)
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine,
    id: showA.id,
    revision: showA.revision,
    phase: 'ACTIVE',
    commercialDate: shiftIsoDate(today, -12),
  }), 422);

  // 5. Recuperação concorrente em showA: uma vence (200), a outra recebe 409
  const futureDate = shiftIsoDate(today, 30);
  const recRace = await Promise.all([futureDate, shiftIsoDate(today, 31)].map(commercialDate =>
    command(seller, 'show.phase.set', {
      context: workspace.nine,
      id: showA.id,
      revision: showA.revision,
      phase: 'ACTIVE',
      commercialDate,
      note: 'Recuperação R01',
    }),
  ));
  assert.deepEqual(recRace.map(r => r.status).sort(), [200, 409]);

  // 6. Fato tardio legítimo (historical=true) em showB preserva identidade e trilha sem confirmar como futuro
  const afterRec = await data(get('deals/' + dealD8.id, seller));
  assert.equal(afterRec.shows.find(s => s.id === showA.id).phase, 'ACTIVE');
  assert.equal(afterRec.shows.find(s => s.id === showB.id).phase, 'EXPIRED');
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: dealD8.id,
    dealRevision: afterRec.revision,
    requestId: 'sig-hist-' + randomUUID().slice(0, 8),
    showIds: [showB.id],
    amount: '4500,00',
    paidAt: d8Date,
    historical: true,
    note: 'Sinal real informado tardiamente',
  }));
  const afterHist = await data(get('deals/' + dealD8.id, seller));
  assert.equal(afterHist.shows.find(s => s.id === showB.id).phase, 'HISTORICAL');
  assert.equal(afterHist.shows.find(s => s.id === showB.id).confirmed, true);
  assert.equal(afterHist.id, dealD8.id);
  const afterHistList = await data(get('deals', seller));
  assert.equal(afterHistList.items.find(d => d.id === dealD8.id).statusKey, 'PARTIAL');
  assert.equal(afterHistList.items.find(d => d.id === dealD8.id).confirmedVolumeCents, '0');
  const afterHistHome = await data(get('home', seller));
  assert(afterHistHome.pendingConfirmations.some(d => d.id === dealD8.id), 'Irmão futuro deve permanecer nas pendências');
});

test('E71-R02 HTTP (V54): bloqueio pela data comercial em sexta D+1/sábado, criação de bloqueio no sábado, sinal/contrato/remarcação e concorrência', async () => {
  if (handlerMode) return;
  const artistCookie = await login('artista');
  const createdBlocks = [];
  try {
    // Caso 1: Sexta livre (2027-08-20) / Sábado bloqueado (2027-08-21) -> show sexta D+1 (01:30 sáb) PERMITIDO para confirmar por sinal e contrato!
    const satBlock = await data(command(artistCookie, 'unavailability.create', {
      context: workspace.nine, artistId: artist.nine, date: '2027-08-21', reason: 'Sábado reservado V54',
    }));
    createdBlocks.push(satBlock.id);

    const friD1Deal = await data(command(seller, 'deal.create', {
      context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
      shows: [{ artistId: artist.nine, title: 'Sexta D+1 com Sábado Bloqueado', commercialDate: '2027-08-20', clockTime: '01:30', overnight: true }],
    }));
    let friDetail = await data(get('deals/' + friD1Deal.id, seller));
    assert.equal(friDetail.shows[0].unavailableDefinite, false);
    assert.equal(friDetail.shows[0].unavailableLogisticsNotice, true);

    // Confirma por sinal -> 200 (sábado bloqueado não impede sexta D+1!)
    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine, dealId: friD1Deal.id, dealRevision: friDetail.revision,
      requestId: 'sig-v54-ok-' + randomUUID().slice(0, 8), showIds: [friDetail.shows[0].id], amount: '6000,00', paidAt: '2027-07-10',
    }));

    // Caso 2: Confirmar sexta D+1 (2027-08-27 02:00 efetiva 28) -> depois bloquear SÁBADO (2027-08-28) é PERMITIDO (200), bloquear SEXTA (2027-08-27) é IMPEDIDO (409)!
    const fri2Deal = await data(command(seller, 'deal.create', {
      context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
      shows: [{ artistId: artist.nine, title: 'Sexta D+1 Confirmada Antes', commercialDate: '2027-08-27', clockTime: '02:00', overnight: true }],
    }));
    const fri2Detail = await data(get('deals/' + fri2Deal.id, seller));
    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine, dealId: fri2Deal.id, dealRevision: fri2Detail.revision,
      requestId: 'sig-v54-f2-' + randomUUID().slice(0, 8), showIds: [fri2Detail.shows[0].id], amount: '5000,00', paidAt: '2027-07-10',
    }));
    const sat2Block = await data(command(artistCookie, 'unavailability.create', {
      context: workspace.nine, artistId: artist.nine, date: '2027-08-28', reason: 'Sábado após sexta D+1',
    }));
    createdBlocks.push(sat2Block.id);
    await data(command(artistCookie, 'unavailability.create', {
      context: workspace.nine, artistId: artist.nine, date: '2027-08-27', reason: 'Tentativa na sexta confirmada',
    }), 409);

    // Caso 3: Sexta bloqueada (2027-09-03) / Sábado livre (2027-09-04) -> sexta D+1 BLOQUEADA para sinal (409), contrato (409) e remarcação (409)!
    const friBlock = await data(command(artistCookie, 'unavailability.create', {
      context: workspace.nine, artistId: artist.nine, date: '2027-09-03', reason: 'Sexta privada bloqueada',
    }));
    createdBlocks.push(friBlock.id);

    const blockedD1 = await data(command(seller, 'deal.create', {
      context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
      shows: [{ artistId: artist.nine, title: 'Sexta Bloqueada D+1', commercialDate: '2027-09-03', clockTime: '01:30', overnight: true }],
    }));
    const bDetail = await data(get('deals/' + blockedD1.id, seller));
    assert.equal(bDetail.shows[0].unavailableDefinite, true);

    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine, dealId: blockedD1.id, dealRevision: bDetail.revision,
      requestId: 'sig-v54-blk-' + randomUUID().slice(0, 8), showIds: [bDetail.shows[0].id], amount: '4000,00', paidAt: '2027-08-01',
    }), 409);

    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');
    const up = await uploadDoc(seller, {
      dealId: blockedD1.id, kind: 'CONTRACT_SIGNED', context: workspace.nine, fileName: 'ctr-v54.pdf', mimeType: 'application/pdf', bytes: pdfBytes,
    });
    assert.equal(up.status, 201);
    const upDoc = await up.json();
    await data(command(seller, 'evidence.contract.record', {
      context: workspace.nine, dealId: blockedD1.id, dealRevision: bDetail.revision,
      requestId: 'ctr-v54-blk-' + randomUUID().slice(0, 8), showIds: [bDetail.shows[0].id], documentId: upDoc.id, signedDeclared: true,
    }), 409);

    // Remarcar show já confirmado (fri2) para sexta bloqueada 2027-09-03 D+1 -> 409!
    const fri2Current = await data(get('deals/' + fri2Deal.id, seller));
    await data(command(seller, 'show.schedule.update', {
      context: workspace.nine, id: fri2Current.shows[0].id, revision: fri2Current.shows[0].revision,
      commercialDate: '2027-09-03', clockTime: '01:30', overnight: true,
    }), 409);

    // Concorrência sob AuthorityGate: confirmação simultânea + criação de indisponibilidade na mesma data comercial (2027-09-10) -> [200, 409]
    const raceDeal = await data(command(seller, 'deal.create', {
      context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
      shows: [{ artistId: artist.nine, title: 'Corrida S82', commercialDate: '2027-09-10', clockTime: '22:00' }],
    }));
    const rd = await data(get('deals/' + raceDeal.id, seller));
    const [sigRes, blkRes] = await Promise.all([
      command(seller, 'evidence.signal.record', {
        context: workspace.nine, dealId: raceDeal.id, dealRevision: rd.revision,
        requestId: 'sig-race-' + randomUUID().slice(0, 8), showIds: [rd.shows[0].id], amount: '3000,00', paidAt: '2027-08-01',
      }),
      command(artistCookie, 'unavailability.create', {
        context: workspace.nine, artistId: artist.nine, date: '2027-09-10', reason: 'Corrida com confirmação',
      }),
    ]);
    assert.deepEqual([sigRes.status, blkRes.status].sort(), [200, 409]);
    if (blkRes.status === 200) createdBlocks.push((await blkRes.json()).id);
  } finally {
    const curAgenda = await data(get('agenda', artistCookie));
    for (const id of createdBlocks) {
      const found = curAgenda.unavailabilities.find(u => u.id === id);
      if (found) {
        await data(command(artistCookie, 'unavailability.remove', {
          context: workspace.nine, id: found.id, revision: found.revision, reason: 'Limpeza R02',
        }));
      }
    }
  }
});

test('E71-R03 HTTP: escopo de documento comum e projeção mínima de pacote misto (A visível, B oculto)', async () => {
  if (handlerMode) return;
  const managerCookie = await login('gestao'); // Marina Campos: MANAGER somente de artist.nine (Sol da Serra), SEM acesso a artist.nineSecond (Banda Horizonte)

  const pkg = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'PACKAGE',
    packageComposition: 'GLOBAL',
    packageTotal: '50000,00',
    terms: 'TERMO-SIGILOSO-PACOTE-R03',
    shows: [
      { artistId: artist.nine, title: 'Pacote Misto R03 A', commercialDate: '2027-10-10', clockTime: '21:00' },
      { artistId: artist.nineSecond, title: 'Pacote Misto R03 B Oculto', commercialDate: '2027-10-10', clockTime: '23:00' },
    ],
  }));
  let fullDetail = await data(get('deals/' + pkg.id, seller));
  const showA = fullDetail.shows.find(s => s.artistId === artist.nine);
  const showB = fullDetail.shows.find(s => s.artistId === artist.nineSecond);
  const pdfBytes = Buffer.from('%PDF-1.4\n% R03 mixed package doc\n%%EOF\n', 'utf8');
  const expectedSha = createHash('sha256').update(pdfBytes).digest('hex');

  // 1. Documento comum ainda NÃO associado a nenhuma evidência
  const upUnlinked = await uploadDoc(seller, {
    dealId: pkg.id, kind: 'SIGNAL_PROOF', context: workspace.nine, fileName: 'comum-nao-vinculado.pdf', mimeType: 'application/pdf', bytes: pdfBytes,
  });
  assert.equal(upUnlinked.status, 201);
  const unlinkedDoc = await upUnlinked.json();
  // Gestor com visão parcial (só A) NÃO pode baixar documento comum não vinculado -> 404
  assert.equal((await downloadDoc(managerCookie, unlinkedDoc.id)).status, 404);
  // Vendedor integral e ADMIN Nine podem baixar -> 200
  assert.equal((await downloadDoc(seller, unlinkedDoc.id)).status, 200);
  assert.equal((await downloadDoc(admin, unlinkedDoc.id)).status, 200);

  // 2. Sinal cobrindo A+B com comprovante real + contrato assinado cobrindo apenas A (parcial)
  const upSig = await uploadDoc(seller, {
    dealId: pkg.id, kind: 'SIGNAL_PROOF', context: workspace.nine, fileName: 'sinal-ab.pdf', mimeType: 'application/pdf', bytes: pdfBytes,
  });
  assert.equal(upSig.status, 201);
  const sigDoc = await upSig.json();
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: pkg.id, dealRevision: fullDetail.revision,
    requestId: 'sig-r03-ab-' + randomUUID().slice(0, 8), showIds: [showA.id, showB.id],
    amount: '20000,00', paidAt: '2027-09-01', documentId: sigDoc.id, note: 'NOTA-GLOBAL-R03',
  }));

  fullDetail = await data(get('deals/' + pkg.id, seller));
  const upCtr = await uploadDoc(seller, {
    dealId: pkg.id, kind: 'CONTRACT_SIGNED', context: workspace.nine, fileName: 'contrato-parcial-a.pdf', mimeType: 'application/pdf', bytes: pdfBytes,
  });
  assert.equal(upCtr.status, 201);
  const ctrDoc = await upCtr.json();
  await data(command(seller, 'evidence.contract.record', {
    context: workspace.nine, dealId: pkg.id, dealRevision: fullDetail.revision,
    requestId: 'ctr-r03-a-' + randomUUID().slice(0, 8), showIds: [showA.id],
    documentId: ctrDoc.id, signedDeclared: true, note: 'NOTA-CONTRATO-R03',
  }));

  // 3. Download: gestor parcial (só A) recebe 404 tanto para sinal A+B quanto para contrato parcial A (arquivo inteiro do acordo!)
  assert.equal((await downloadDoc(managerCookie, sigDoc.id)).status, 404);
  assert.equal((await downloadDoc(managerCookie, ctrDoc.id)).status, 404);
  const sellerCtrDl = await downloadDoc(seller, ctrDoc.id);
  assert.equal(sellerCtrDl.status, 200);
  assert.equal(sellerCtrDl.headers.get('x-document-sha256'), expectedSha);
  assert.equal((await downloadDoc(admin, ctrDoc.id)).status, 200);

  // 4. Ficha parcial de gestao: zero vazamento de B, valores globais, cliente, notas, metadados de arquivo ou revisões comuns
  const partialView = await data(get('deals/' + pkg.id, managerCookie));
  const partialRaw = JSON.stringify(partialView);
  assert.equal(partialView.fullDealVisible, false);
  assert.equal(partialView.shows.length, 1);
  assert.equal(partialView.shows[0].id, showA.id);
  assert.equal(partialView.shows[0].confirmed, true);
  assert.equal(partialView.totalCents, null);
  assert.equal(partialView.terms, null);
  assert.deepEqual(partialView.installments, []);
  assert.equal(partialView.client.id, null);
  assert.equal(partialView.client.name, 'Contratante restrito ao acordo');
  assert(!partialRaw.includes(showB.id), 'Não pode vazar ID de apresentação oculta B');
  assert(!partialRaw.includes('Banda Horizonte'), 'Não pode vazar nome de artista oculto B');
  assert(!partialRaw.includes('TERMO-SIGILOSO-PACOTE-R03'), 'Não pode vazar termos globais');
  assert(!partialRaw.includes('NOTA-GLOBAL-R03'), 'Não pode vazar nota global da evidência');
  assert(!partialRaw.includes('NOTA-CONTRATO-R03'), 'Não pode vazar nota de contrato comum');
  assert(!partialRaw.includes('2000000'), 'Não pode vazar valor global do sinal');
  assert(!partialRaw.includes('5000000'), 'Não pode vazar valor global do pacote');
  assert(!partialRaw.includes('sinal-ab.pdf'), 'Não pode vazar nome do documento comum');
  assert(!partialRaw.includes('contrato-parcial-a.pdf'), 'Não pode vazar nome do contrato comum');
  assert(!partialRaw.includes('Festival Pedra Clara'), 'Não pode vazar nome do cliente/carteira');
  for (const ev of partialView.evidences) {
    assert.equal(ev.restrictedScope, true);
    assert.equal(ev.amountCents, null);
    assert.equal(ev.clientNameAtRecord, null);
    assert.equal(ev.document, null);
    assert.deepEqual(ev.showIds, [showA.id]);
  }

  // Listagem de gestao também não vaza valor global nem nome do cliente
  const managerList = await data(get('deals', managerCookie));
  const listedPkg = managerList.items.find(d => d.id === pkg.id);
  assert.equal(listedPkg.totalCents, null);
  assert.equal(listedPkg.fullDealVisible, false);
  assert.equal(listedPkg.scopedTotalCents, null); // pacote global sem atribuição individual
  assert.equal(listedPkg.scopedKnownSubtotalCents, null);
  const individuallyPriced = await data(command(seller, 'deal.create', {
    context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
    shows: [
      { artistId: artist.nine, title: 'V79 A visível', commercialDate: '2027-10-11', pricingComposition: 'GLOBAL', price: '1234,56' },
      { artistId: artist.nineSecond, title: 'V79 B restrito', commercialDate: '2027-10-11', pricingComposition: 'GLOBAL', price: '7654,32' },
    ],
  }));
  const partialPriced = (await data(get('deals', managerCookie))).items.find(d => d.id === individuallyPriced.id);
  assert.equal(partialPriced.totalCents, null);
  assert.equal(partialPriced.scopedTotalCents, '123456');
  assert.equal(partialPriced.fullDealVisible, false);
  assert(!JSON.stringify(partialPriced).includes('765432'));
  assert(!JSON.stringify(partialPriced).includes('V79 B restrito'));
  assert.equal(listedPkg.clientName, 'Contratante restrito ao acordo');
  assert.equal(listedPkg.totalShows, 1);

  // 5. Revogação do escopo do vendedor bloqueia download imediato, mantendo G08 own-deals sem carteira/documentos
  const pBefore = await data(get('people/' + key(101), admin));
  const linkBefore = pBefore.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
  const origArtists = linkBefore.artists.map(a => a.artistId);
  try {
    await data(command(admin, 'membership.set', {
      context: null, teamId: workspace.nine, personId: key(101), role: 'SELLER', active: false, artistIds: [], expectedRevision: linkBefore.revision,
    }));
    assert.equal((await downloadDoc(seller, ctrDoc.id)).status, 404);
    const own = await data(get('own-deals', seller));
    assert(own.some(d => d.id === pkg.id));
    assert(!JSON.stringify(own).includes('Festival Pedra Clara'));
    assert(!JSON.stringify(own).includes('contrato-parcial-a.pdf'));
  } finally {
    const pNow = await data(get('people/' + key(101), admin));
    const linkNow = pNow.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
    await data(command(admin, 'membership.set', {
      context: null, teamId: workspace.nine, personId: key(101), role: 'SELLER', active: true, artistIds: origArtists, expectedRevision: linkNow.revision,
    }));
  }
});

test('E71-R01b HTTP: pacote misto encerrado, valor individual confirmado e preço global sem atribuição', async () => {
  const today = (await data(get('home', seller))).today;
  const oldDate = shiftIsoDate(today, -8);
  const futureDate = shiftIsoDate(today, 60);
  const make = async (name, priceMode, priced) => data(command(seller, 'deal.create', {
    context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode,
    ...(priceMode === 'PACKAGE' ? { packageComposition: 'GLOBAL', packageTotal: '5000,00' } : {}),
    shows: [
      { artistId: artist.nine, title: name + ' A', commercialDate: futureDate, ...(priced ? { pricingComposition: 'GLOBAL', price: '2000,00' } : {}) },
      { artistId: artist.nineSecond, title: name + ' B', commercialDate: oldDate, ...(priced ? { pricingComposition: 'GLOBAL', price: '3000,00' } : {}) },
    ],
  }));
  const individual = await make('R01b individual', 'INDIVIDUAL', true);
  let detail = await data(get('deals/' + individual.id, seller));
  const a = detail.shows.find(s => s.artistId === artist.nine);
  const b = detail.shows.find(s => s.artistId === artist.nineSecond);
  assert.equal(b.phase, 'EXPIRED');
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: individual.id, dealRevision: detail.revision,
    requestId: 'r01b-' + randomUUID(), showIds: [a.id], amount: '500,00', paidAt: today,
  }));
  let row = (await data(get('deals', seller))).items.find(d => d.id === individual.id);
  assert.equal(row.statusKey, 'CONFIRMED');
  assert.equal(row.totalCents, '500000');
  assert.equal(row.confirmedVolumeCents, '200000');
  assert.equal(row.confirmedVolumeIncomplete, false);
  detail = await data(get('deals/' + individual.id, seller));
  const currentA = detail.shows.find(s => s.id === a.id);
  await data(command(seller, 'show.phase.set', { context: workspace.nine, id: a.id, revision: currentA.revision, phase: 'CANCELED' }));
  row = (await data(get('deals', seller))).items.find(d => d.id === individual.id);
  assert.equal(row.statusKey, 'EXPIRED');
  assert.equal(row.confirmedVolumeCents, '0');
  const global = await make('R01b global', 'PACKAGE', false);
  detail = await data(get('deals/' + global.id, seller));
  const globalA = detail.shows.find(s => s.artistId === artist.nine);
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: global.id, dealRevision: detail.revision,
    requestId: 'r01b-' + randomUUID(), showIds: [globalA.id], amount: '500,00', paidAt: today,
  }));
  const final = await data(get('deals', seller));
  row = final.items.find(d => d.id === global.id);
  assert.equal(row.totalCents, '500000');
  assert.equal(row.confirmedVolumeCents, null);
  assert.equal(row.confirmedVolumeIncomplete, true);
  assert.equal(final.summary.confirmedValueIncomplete, true);
  assert.equal((await data(get('home', seller))).counts.dealsConfirmedValueIncomplete, true);
});
