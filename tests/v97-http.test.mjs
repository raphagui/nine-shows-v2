import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { artist, client, deal, key, venue, workspace } from '../scripts/fixture-ids.mjs';

const origin = process.env.E7_ORIGIN;
const requestOrigin = process.env.E7_HTTP_TEST_TARGET ?? origin;
const password = process.env.E7_FIXTURE_PASSWORD;
assert(origin && password, 'Execute com o .env.local sintético.');

async function request(path, options) {
  return fetch(requestOrigin + '/api/foundation/' + path, options);
}
async function post(path, payload, cookie) {
  return request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(payload),
  });
}
async function get(path, cookie) {
  return request(path, { headers: cookie ? { cookie } : {} });
}
async function login(name) {
  const res = await post('login', { email: name + '@nine.example', password });
  assert.equal(res.status, 200, `${name} deve autenticar`);
  return res.headers.get('set-cookie').split(';')[0];
}
async function data(promise, expectedStatus = 200) {
  const res = await promise;
  const body = await res.json();
  assert.equal(res.status, expectedStatus, `Status ${res.status} != ${expectedStatus}: ${JSON.stringify(body)}`);
  assert.match(res.headers.get('cache-control') ?? '', /no-store/i);
  return body;
}
const command = (cookie, action, payload) => post('command', { action, ...payload }, cookie);

test('V97 R01 · picker?kind=person sem fallback genérico e com isolamento estrito por showId/artistId', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const elisa = await login('segunda');
  const artistUser = await login('artista');
  const emptyProd = await login('producao');
  const finance = await login('financeiro');
  const manager = await login('gestao');
  const extMgr = await login('externo');
  const extSeller = await login('ext-vendas');

  // 1) Não autenticado -> 401
  assert.equal((await get('picker?kind=person&q=Alex')).status, 401);

  // 2) Sem showId/artistId -> 403 para TODOS os perfis (inclusive ADMIN, FINANCE, PRODUCER, ARTIST, MANAGER, externo)
  for (const [label, cookie] of [
    ['admin', admin],
    ['financeiro', finance],
    ['segunda (PRODUCER)', elisa],
    ['producao (escopo vazio)', emptyProd],
    ['artista', artistUser],
    ['vendedor', seller],
    ['gestao', manager],
    ['externo', extMgr],
    ['ext-vendas', extSeller],
  ]) {
    const r1 = await get('picker?kind=person&q=Alex', cookie);
    assert.equal(r1.status, 403, `R01: ${label} sem showId/artistId deve receber 403`);
    const r2 = await get(`picker?kind=person&teamId=${workspace.nine}&q=Alex`, cookie);
    assert.equal(r2.status, 403, `R01: ${label} apenas com teamId deve receber 403`);
  }

  // 3) Cria show confirmado Nine sem atribuição inicial para testar todos os papéis
  const tag = randomUUID().slice(0, 6);
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{
      artistId: artist.nine,
      title: 'R01Picker ' + tag,
      venueId: venue.common,
      commercialDate: '2027-08-22',
      clockTime: '22:00',
      pricingComposition: 'FEE',
      fee: '6000,00',
    }],
  }));
  const deal = await data(get('deals/' + created.id, seller));
  const showId = deal.shows[0].id;
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: deal.id,
    dealRevision: deal.revision,
    requestId: 'r01-sig-' + tag,
    showIds: [showId],
    amount: '1500,00',
    paidAt: '2026-12-16',
  }));

  // Combinação conflitante showId + artistId -> 422
  assert.equal((await get(`picker?kind=person&showId=${showId}&artistId=${artist.nine}&q=Alex`, admin)).status, 422);

  // Antes de atribuir produção/financeiro: Elisa (não atribuída), Bianca (escopo vazio), Ciro (sem gestão financeira), Joana (MANAGER), Sol (ARTIST), Renato (SELLER), Mauro (Brisa) -> 403
  await data(command(elisa, 'context', { teamId: workspace.nine }));
  for (const [label, cookie] of [
    ['artista', artistUser],
    ['vendedor', seller],
    ['gestao', manager],
    ['producao vazia', emptyProd],
    ['produtora não atribuída', elisa],
    ['financeiro sem atribuição', finance],
    ['externo', extMgr],
  ]) {
    const r = await get(`picker?kind=person&showId=${showId}&q=Alex`, cookie);
    assert.equal(r.status, 403, `R01: ${label} não deve consultar pessoas de show fora do escopo operacional`);
  }

  // Atribui produção interna para Elisa (key 102) e financeiro interno para Nine
  const dealAdm = await data(get('deals/' + deal.id, admin));
  await data(command(admin, 'production.assign', {
    context: null,
    showId,
    showRevision: dealAdm.shows[0].revision,
    productionMode: 'INTERNAL',
    productionTeamId: workspace.nine,
    productionResponsiblePersonId: key(102),
    financeMode: 'INTERNAL',
    financeTeamId: workspace.nine,
  }));

  // Agora Elisa (atribuída em Nine), Ciro (FINANCE Nine) e ADMIN Nine conseguem buscar pessoas autorizadas
  const elisaFound = await data(get(`picker?kind=person&showId=${showId}&q=Alex`, elisa));
  assert(elisaFound.items.some(p => p.name === 'Alex Monte'), 'R01: produtora atribuída encontra Alex Monte');
  const finFound = await data(get(`picker?kind=person&showId=${showId}&q=Alex`, finance));
  assert(finFound.items.some(p => p.name === 'Alex Monte'), 'R01: financeiro do show encontra Alex Monte');
  const admFound = await data(get(`picker?kind=person&showId=${showId}&q=Alex`, admin));
  assert(admFound.items.some(p => p.name === 'Alex Monte'), 'R01: ADMIN encontra Alex Monte');

  // Negativos críticos após atribuição: ARTIST, SELLER, MANAGER, empty-scope PRODUCER, externo e teamId adulterado -> 403
  for (const [label, cookie] of [
    ['artista', artistUser],
    ['vendedor', seller],
    ['gestao (MANAGER)', manager],
    ['producao (escopo vazio)', emptyProd],
    ['externo (outra org)', extMgr],
  ]) {
    const r = await get(`picker?kind=person&showId=${showId}&q=Alex`, cookie);
    assert.equal(r.status, 403, `R01: ${label} deve continuar recebendo 403 no showId`);
  }
  assert.equal(
    (await get(`picker?kind=person&showId=${showId}&teamId=${workspace.external}&q=Alex`, elisa)).status,
    403,
    'R01: teamId divergente com showId deve retornar 403',
  );

  // Multipapel Elisa troca para contexto Brisa -> sondar show Nine ou show Brisa sem atribuição deve falhar (403)
  await data(command(elisa, 'context', { teamId: workspace.external }));
  try {
    assert.equal(
      (await get(`picker?kind=person&showId=${showId}&q=Alex`, elisa)).status,
      403,
      'R01: Elisa no contexto Brisa não pode sondar show Nine',
    );
  } finally {
    await data(command(elisa, 'context', { teamId: workspace.nine }));
  }

  // Ramo artistId: autorizado para FINANCE/MANAGER com escopo de carreira e ADMIN; negado para ARTIST/SELLER/PRODUCER/outro artista/teamId divergente
  const finArtistFound = await data(get(`picker?kind=person&artistId=${artist.nine}&q=Alex`, finance));
  assert(finArtistFound.items.length > 0, 'R01: financeiro com escopo no artista pode buscar beneficiários de carreira');
  const mgrArtistFound = await data(get(`picker?kind=person&artistId=${artist.nine}&q=Alex`, manager));
  assert(mgrArtistFound.items.length > 0, 'R01: gestao com career.rule.manage no artista pode buscar beneficiários de carreira');
  const admArtistFound = await data(get(`picker?kind=person&artistId=${artist.nine}&q=Alex`, admin));
  assert(admArtistFound.items.length > 0, 'R01: ADMIN pode buscar beneficiários de carreira');
  assert.equal((await get(`picker?kind=person&artistId=${artist.external}&q=Alex`, finance)).status, 403);
  assert.equal((await get(`picker?kind=person&artistId=${artist.nineSecond}&q=Alex`, manager)).status, 403, 'R01: gestao fora do escopo do artista recebe 403');
  assert.equal((await get(`picker?kind=person&artistId=${artist.nine}&teamId=${workspace.external}&q=Alex`, finance)).status, 403);
  for (const [label, cookie] of [
    ['artista', artistUser],
    ['vendedor', seller],
    ['produtora', elisa],
    ['externo', extMgr],
  ]) {
    assert.equal(
      (await get(`picker?kind=person&artistId=${artist.nine}&q=Alex`, cookie)).status,
      403,
      `R01: ${label} não pode buscar pessoas via artistId sem career.rule.manage`,
    );
  }
});

test('V97 R03 · remoção, edição e adição pós-entrega refletem em Produção, Financeiro e Notificações com autoria real', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const elisa = await login('segunda');
  await data(command(elisa, 'context', { teamId: workspace.nine }));
  const finance = await login('financeiro');

  const tag = randomUUID().slice(0, 6);
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{
      artistId: artist.nine,
      title: 'R03PosEntrega ' + tag,
      venueId: venue.common,
      commercialDate: '2027-09-10',
      clockTime: '22:00',
      pricingComposition: 'FEE',
      fee: '8000,00',
    }],
  }));
  const deal = await data(get('deals/' + created.id, seller));
  const showId = deal.shows[0].id;
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: deal.id,
    dealRevision: deal.revision,
    requestId: 'r03-sig-' + tag,
    showIds: [showId],
    amount: '2000,00',
    paidAt: '2026-12-16',
  }));
  const dealAdm = await data(get('deals/' + deal.id, admin));
  await data(command(admin, 'production.assign', {
    context: null,
    showId,
    showRevision: dealAdm.shows[0].revision,
    productionMode: 'INTERNAL',
    productionTeamId: workspace.nine,
    productionResponsiblePersonId: key(102),
    financeMode: 'INTERNAL',
    financeTeamId: workspace.nine,
  }));

  // Elisa lança 2 despesas antes da entrega e entrega a prestação
  const e1 = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    requestId: 'r03-e1-' + tag,
    kind: 'EXPENSE',
    description: 'Transporte van R03',
    receiverQuery: 'Van Sintética',
    destination: 'van@pix.example',
    destinationType: 'PIX',
    amount: '500,00',
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    requestId: 'r03-e2-' + tag,
    kind: 'EXPENSE',
    description: 'Alimentação camarim R03',
    receiverQuery: 'Buffet Sintético',
    destination: 'buffet@pix.example',
    destinationType: 'PIX',
    amount: '300,00',
  }));
  await data(command(elisa, 'production.deliver', { context: workspace.nine, showId }));

  const prodBefore = await data(get('production/' + showId, elisa));
  const finBefore = await data(get('finance/' + showId, finance));
  assert.equal(prodBefore.lateAdjustmentsCount, 0);
  assert.equal(finBefore.delivery.lateAdjustmentsCount, 0);
  assert.equal(finBefore.delivery.costCents, '80000');
  assert.equal(finBefore.delivery.entryCount, 2);

  // Aguarda 50ms para garantir timestamp estritamente posterior à entrega
  await new Promise(resolve => setTimeout(resolve, 50));

  // ADMIN (pessoa DIFERENTE da entregadora Elisa!) retira o lançamento e1 após a entrega
  await data(command(admin, 'production.entry.remove', {
    context: null,
    showId,
    area: 'producao',
    entryId: e1.id,
    entryRevision: e1.revision,
    note: 'Transporte assumido pelo contratante após entrega',
  }));

  const prodAfterRemove = await data(get('production/' + showId, elisa));
  const finAfterRemove = await data(get('finance/' + showId, finance));
  const notifsAfterRemove = await data(get('notifications', finance));

  assert.equal(prodAfterRemove.lateAdjustmentsCount, 1, 'R03: Produção contabiliza remoção pós-entrega');
  assert.equal(prodAfterRemove.lateRemovedCount, 1);
  assert.equal(prodAfterRemove.lateLatestActorName, 'Cecília da Fundação', 'R03: autoria real da remoção (ADMIN, não Elisa)');

  assert.equal(finAfterRemove.delivery.lateAdjustmentsCount, 1, 'R03: Financeiro contabiliza remoção pós-entrega');
  assert.equal(finAfterRemove.delivery.lateRemovedCount, 1);
  assert.equal(finAfterRemove.delivery.lateLatestActorName, 'Cecília da Fundação');
  // Snapshot original da entrega permanece imutável!
  assert.equal(finAfterRemove.delivery.costCents, '80000', 'R03: snapshot original permanece imutável');
  assert.equal(finAfterRemove.delivery.entryCount, 2, 'R03: contagem original da entrega permanece imutável');

  const lateNotif = notifsAfterRemove.items.find(
    i => i.href === `/financeiro/${showId}` && i.eventKey.startsWith('delivery.late:'),
  );
  assert(lateNotif, 'R03: Financeiro recebe notificação de retirada pós-entrega');
  assert.equal(lateNotif.actorName, 'Cecília da Fundação', 'R03: notificação atribui autoria ao autor real da alteração, não à entregadora');
  assert.match(lateNotif.reason, /retirado/i);

  // Agora Elisa adiciona um complemento tardio -> contagem sobe para 2 e autoria atualiza para Elisa Nunes
  await new Promise(resolve => setTimeout(resolve, 50));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    requestId: 'r03-e3-' + tag,
    kind: 'EXPENSE',
    description: 'Estacionamento tardio R03',
    receiverQuery: 'Estacionamento Central',
    destination: 'est@pix.example',
    destinationType: 'PIX',
    amount: '120,00',
  }));

  const finAfterAdd = await data(get('finance/' + showId, finance));
  assert.equal(finAfterAdd.delivery.lateAdjustmentsCount, 2);
  assert.equal(finAfterAdd.delivery.lateAddedCount, 1);
  assert.equal(finAfterAdd.delivery.lateRemovedCount, 1);
  assert.equal(finAfterAdd.delivery.lateLatestActorName, 'Elisa Nunes');
});

test('V97 R04 · limpeza intencional de rider técnico e/ou camarim sem re-herdar padrão e reflexo em contratos', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const tag = randomUUID().slice(0, 6);

  // Configura ambos riders padrão no artista nineSecond e restaura ao final
  const artistBefore = await data(get('artists/' + artist.nineSecond, admin));
  await data(command(admin, 'artist.commercial.update', {
    context: null,
    id: artist.nineSecond,
    minimumFee: '4000,00',
    defaultRiderTitle: 'Rider Técnico Padrão R04',
    defaultRiderText: 'Mesa digital 32 canais e PA estéreo.',
    defaultHospitalityRiderTitle: 'Rider Camarim Padrão R04',
    defaultHospitalityRiderText: 'Água mineral, frutas e toalhas.',
  }));

  try {
    // Caso 1: deal.create limpando APENAS técnico, preservando camarim padrão
    const d1Res = await data(command(seller, 'deal.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [{
        artistId: artist.nineSecond,
        title: 'R04SemTecnico ' + tag,
        venueId: venue.common,
        commercialDate: '2027-10-05',
        clockTime: '21:00',
        pricingComposition: 'FEE',
        fee: '5000,00',
        conditions: {
          riderTitle: null,
          riderText: null,
          riderCustomized: true,
          hospitalityRiderTitle: null,
          hospitalityRiderText: null,
          hospitalityRiderCustomized: false,
        },
      }],
    }));
    const d1 = await data(get('deals/' + d1Res.id, seller));
    const s1 = d1.shows[0];
    assert.equal(s1.conditions.riderTitle, null, 'R04: rider técnico limpo intencionalmente não re-herda padrão');
    assert.equal(s1.conditions.riderText, null);
    assert.equal(s1.conditions.riderCustomized, true);
    assert.equal(s1.conditions.hospitalityRiderTitle, 'Rider Camarim Padrão R04', 'R04: camarim não alterado continua herdando padrão');

    // Caso 2: deal.create limpando AMBOS riders -> contrato gerado não contém Anexo A nem Anexo B
    const d2Res = await data(command(seller, 'deal.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [{
        artistId: artist.nineSecond,
        title: 'R04SemRiders ' + tag,
        venueId: venue.common,
        commercialDate: '2027-10-08',
        clockTime: '21:00',
        pricingComposition: 'FEE',
        fee: '5000,00',
        conditions: {
          riderTitle: null,
          riderText: null,
          riderCustomized: true,
          hospitalityRiderTitle: null,
          hospitalityRiderText: null,
          hospitalityRiderCustomized: true,
        },
      }],
    }));
    const d2 = await data(get('deals/' + d2Res.id, seller));
    assert.equal(d2.shows[0].conditions.riderTitle, null);
    assert.equal(d2.shows[0].conditions.hospitalityRiderTitle, null);

    // Gera minuta contratual do d2 e verifica ausência de cláusulas RIDER e HOSPITALITY_RIDER
    const tplList = await data(get('contract-templates', admin));
    const tpl = tplList.items.find(t => t.active);
    assert(tpl, 'Deve existir modelo de contrato ativo');
    await data(command(seller, 'contract.draft.init', {
      context: workspace.nine,
      dealId: d2.id,
      templateId: tpl.id,
    }));
    const contractWs = await data(get('contracts/' + d2.id, seller));
    assert(
      !contractWs.draft.clauses.some(c => c.group === 'RIDER' || c.group === 'HOSPITALITY_RIDER'),
      'R04: minuta de show com riders limpos não injeta Anexo A nem Anexo B',
    );

    // Caso 3: show.include limpando apenas camarim, preservando técnico padrão
    await data(command(seller, 'show.include', {
      context: workspace.nine,
      dealId: d1.id,
      dealRevision: d1.revision,
      show: {
        artistId: artist.nineSecond,
        title: 'R04IncludeSemCamarim ' + tag,
        venueId: venue.common,
        commercialDate: '2027-10-12',
        clockTime: '22:00',
        pricingComposition: 'FEE',
        fee: '5000,00',
        conditions: {
          riderCustomized: false,
          hospitalityRiderTitle: null,
          hospitalityRiderText: null,
          hospitalityRiderCustomized: true,
        },
      },
    }));
    const d1After = await data(get('deals/' + d1.id, seller));
    const included = d1After.shows.find(s => s.title.startsWith('R04IncludeSemCamarim'));
    assert(included, 'Show incluído encontrado');
    assert.equal(included.conditions.riderTitle, 'Rider Técnico Padrão R04', 'R04: técnico preservado no show.include');
    assert.equal(included.conditions.hospitalityRiderTitle, null, 'R04: camarim limpo respeitado no show.include');
    assert.equal(included.conditions.hospitalityRiderCustomized, true);
  } finally {
    await data(command(admin, 'artist.commercial.update', {
      context: null,
      id: artist.nineSecond,
      minimumFee: artistBefore.minimumFeeCents ? String(Number(artistBefore.minimumFeeCents) / 100) : null,
      defaultRiderTitle: artistBefore.defaultRiderTitle ?? null,
      defaultRiderText: artistBefore.defaultRiderText ?? null,
      defaultHospitalityRiderTitle: artistBefore.defaultHospitalityRiderTitle ?? null,
      defaultHospitalityRiderText: artistBefore.defaultHospitalityRiderText ?? null,
    }));
  }
});

test('V97 R05 · notification.syncMock e notification.retryMock restritos a ADMIN Nine', async () => {
  const roles = ['vendedor', 'segunda', 'artista', 'producao', 'financeiro', 'gestao', 'externo', 'ext-vendas', 'sem-escopo'];
  for (const name of roles) {
    const cookie = await login(name);
    const me = await data(get('me', cookie));
    const syncRes = await command(cookie, 'notification.syncMock', { context: me.teamId ?? null });
    assert.equal(syncRes.status, 403, `R05: ${name} deve receber 403 em notification.syncMock`);
    const retryRes = await command(cookie, 'notification.retryMock', {
      context: me.teamId ?? null,
      eventKey: 'signal:inexistente:PENDING',
    });
    assert.equal(retryRes.status, 403, `R05: ${name} deve receber 403 em notification.retryMock`);
    const list = await data(get('notifications', cookie));
    for (const item of list.items) {
      assert.equal(item.deliveryStatus, null, `R05: ${name} não deve ver deliveryStatus`);
      assert.equal(item.deliveryAttempts, 0, `R05: ${name} não deve ver deliveryAttempts`);
    }
  }
});

test('V97 R07 · fila de pendentes financeiros com contagem exata e paginação real (sem corte silencioso)', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const tag = randomUUID().slice(0, 6);

  // Cria 3 shows confirmados sem responsabilidade financeira definida (UNASSIGNED)
  const createdIds = [];
  for (let i = 0; i < 3; i++) {
    const c = await data(command(seller, 'deal.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [{
        artistId: artist.nine,
        title: `R07Pend ${tag}-${i}`,
        venueId: venue.common,
        commercialDate: `2027-11-0${i + 1}`,
        clockTime: '21:00',
        pricingComposition: 'FEE',
        fee: '4000,00',
      }],
    }));
    const d = await data(get('deals/' + c.id, seller));
    const sid = d.shows[0].id;
    createdIds.push(sid);
    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine,
      dealId: d.id,
      dealRevision: d.revision,
      requestId: `r07-sig-${tag}-${i}`,
      showIds: [sid],
      amount: '1000,00',
      paidAt: '2026-12-16',
    }));
  }

  // Testa paginação com pendingLimit=2: contagem total >= 3 e página 1 != página 2
  const page1 = await data(get('finance?pendingLimit=2&pendingPage=1', admin));
  assert(page1.pendingResponsibilityTotal >= 3, 'R07: contagem total exata de pendentes >= 3');
  assert.equal(page1.pendingResponsibility.length, 2, 'R07: página 1 respeita pendingLimit=2');
  assert(page1.pendingResponsibilityPages >= 2, 'R07: calcula total real de páginas');

  const page2 = await data(get('finance?pendingLimit=2&pendingPage=2', admin));
  assert.equal(page2.pendingResponsibilityPage, 2);
  assert(page2.pendingResponsibility.length >= 1, 'R07: página 2 retorna itens além do corte inicial');
  assert(
    !page2.pendingResponsibility.some(p => page1.pendingResponsibility.some(p1 => p1.id === p.id)),
    'R07: páginas 1 e 2 não se repetem',
  );
});

test('V97.1 R09 + R10 · S39 organização+equipe vazia, provisionamento descartável, sessões, senha própria, bloqueio reset, filtros pessoas e histórico', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const tag = randomUUID().slice(0, 6);

  // 1) S39: somente ADMIN Nine cria organização; cria organização + equipe com zero usuários e edita identidade emitente
  assert.equal(
    (await command(seller, 'organization.create', { context: workspace.nine, name: 'Org Proibida ' + tag })).status,
    403,
    'R09: não-ADMIN não cria organização',
  );
  const org = await data(command(admin, 'organization.create', {
    context: null,
    name: 'Produtora S39 ' + tag,
    legalName: 'Produtora S39 Eventos Sintéticos Ltda.',
    tradeName: 'Produtora S39',
    documentType: 'CNPJ',
    documentNumber: '00.000.000/0009-39',
    city: 'Belo Horizonte',
    region: 'MG',
    country: 'Brasil',
  }));
  const team = await data(command(admin, 'team.create', {
    context: null,
    organizationId: org.id,
    name: 'Equipe S39 ' + tag,
  }));
  assert(team.id, 'S39: equipe criada com zero usuários vinculados');

  // 2) Provisionamento de conta + token descartável de uso único + corrida concorrente [200, 410]
  const person = await data(command(admin, 'person.create', {
    context: null,
    name: 'Pessoa R09 ' + tag,
    reference: 'Ensaio R09',
  }));
  const newEmail = `r09.${tag}@nine.example`;
  assert.equal(
    (await command(seller, 'account.provision', { context: workspace.nine, personId: person.id, email: newEmail })).status,
    403,
    'R09: não-ADMIN não provisiona conta',
  );
  const prov = await data(command(admin, 'account.provision', {
    context: null,
    personId: person.id,
    email: newEmail,
  }));
  assert.equal(prov.purpose, 'INVITE');
  assert(prov.setupPath.startsWith('/definir-senha?token='), 'R09: retorna link descartável uma única vez');
  const rawToken = prov.setupPath.split('token=')[1];

  // Sem senha definida ainda, login falha (401)
  assert.equal((await post('login', { email: newEmail, password: 'QualquerSenha123!' })).status, 401);

  // Consumo concorrente do mesmo token -> exatamente 1 sucesso (200) e 1 rejeição (410)
  const initialPass = `SenhaInicial!${tag}99`;
  const [c1, c2] = await Promise.all([
    post('token-password', { token: rawToken, password: initialPass }),
    post('token-password', { token: rawToken, password: initialPass }),
  ]);
  const statuses = [c1.status, c2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 410], 'R09: token descartável só pode ser consumido uma única vez sob concorrência');

  // Novo usuário entra com a senha definida, abre 2 sessões e confere /perfil + lastLoginAt
  const u1Res = await post('login', { email: newEmail, password: initialPass });
  assert.equal(u1Res.status, 200);
  const u1Cookie = u1Res.headers.get('set-cookie').split(';')[0];
  const u2Res = await post('login', { email: newEmail, password: initialPass });
  assert.equal(u2Res.status, 200);
  const u2Cookie = u2Res.headers.get('set-cookie').split(';')[0];

  const prof = await data(get('profile', u1Cookie));
  assert.equal(prof.email, newEmail);
  assert.equal(prof.nineAdmin, false, 'R09: provisionamento nunca concede ADMIN Nine');
  assert(prof.lastLoginAt, 'R09: lastLoginAt registrado no login');
  assert(prof.activeSessionsCount >= 2, 'R09: múltiplas sessões contabilizadas');

  // Troca própria de senha: senha errada -> 403; senha certa -> 200 e revoga a outra sessão (u2 -> 401!)
  const newPass = `NovaSenhaSegura!${tag}77`;
  assert.equal(
    (await command(u1Cookie, 'account.password.change', { context: null, currentPassword: 'errada', newPassword: newPass })).status,
    403,
  );
  await data(command(u1Cookie, 'account.password.change', { context: null, currentPassword: initialPass, newPassword: newPass }));
  assert.equal((await get('me', u2Cookie)).status, 401, 'R09: trocar própria senha encerra outras sessões');
  assert.equal((await get('me', u1Cookie)).status, 200, 'R09: sessão atual permanece ativa após troca de senha');

  // ADMIN encerra todas as sessões da conta -> u1 cai para 401
  await data(command(admin, 'account.sessions.revoke', { context: null, accountId: prov.id }));
  assert.equal((await get('me', u1Cookie)).status, 401, 'R09: revogação administrativa derruba sessões imediatamente');

  // Conta desativada explicitamente NÃO pode receber link de reset para auto-reativação (409)
  const personDetail = await data(get('people/' + person.id, admin));
  await data(command(admin, 'account.active', {
    context: null,
    id: prov.id,
    revision: personDetail.account.revision,
    active: false,
    reason: 'Bloqueio de teste R09',
  }));
  assert.equal(
    (await command(admin, 'account.resetToken.create', { context: null, accountId: prov.id })).status,
    409,
    'R09: conta explicitamente desativada não pode ser reativada via reset',
  );

  // 3) R10: filtros em /pessoas (status=inactive encontra a conta bloqueada) e filtros em /historico (entity=account, sem vazar token/senha!)
  const inactivePeople = await data(get(`people?status=inactive&q=${encodeURIComponent(tag)}`, admin));
  assert(inactivePeople.some(p => p.id === person.id), 'R10: filtro status=inactive localiza conta desativada');
  const auditRows = await data(get(`audit?entity=account&q=${encodeURIComponent(tag)}`, admin));
  assert(auditRows.length > 0, 'R10: histórico filtrado por entity=account encontra eventos da conta');
  const auditSerialized = JSON.stringify(auditRows);
  assert(!auditSerialized.includes(rawToken), 'R09/R10: token descartável NUNCA aparece na auditoria');
  assert(!auditSerialized.includes(initialPass), 'R09/R10: senha NUNCA aparece na auditoria');
  assert(!auditSerialized.includes(newPass), 'R09/R10: nova senha NUNCA aparece na auditoria');
});

test('V97.1 R11 · Biblioteca /api/foundation/documents (LA05) com autorização canônica, zero storageKey e isolamento', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const extMgr = await login('externo');
  const artistUser = await login('artista');

  // Garante existência de pelo menos um PDF de minuta no deal confirmado da Nine
  await data(command(admin, 'contract.draft.init', { context: null, dealId: deal.confirmed }));
  const ws = await data(get(`contracts/${deal.confirmed}`, admin));
  let contractDocId = ws.versions[0]?.document?.id ?? null;
  if (!contractDocId) {
    const issued = await data(
      command(admin, 'contract.version.issue', {
        context: null,
        dealId: deal.confirmed,
        revision: ws.draft.revision,
        requestId: randomUUID(),
      }),
    );
    contractDocId = issued.documentId;
  }
  assert(contractDocId, 'R11: minuta contratual emitida para validação da biblioteca');

  // ADMIN Nine lista documentos com filtro kind=CONTRACT_DRAFT_PDF
  const adminDocs = await data(get('documents?kind=CONTRACT_DRAFT_PDF', admin));
  assert(adminDocs.totalCount >= 1);
  assert(adminDocs.items.some(d => d.id === contractDocId), 'R11: ADMIN enxerga PDF de minuta autorizada');
  assert(!JSON.stringify(adminDocs).includes('storageKey'), 'R11: storageKey NUNCA exposto na resposta');

  // Download direto continua funcionando com cabeçalho PDF
  const pdfRes = await get(`documents/${contractDocId}`, admin);
  assert.equal(pdfRes.status, 200);
  const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
  assert.equal(Buffer.from(pdfBytes.subarray(0, 5)).toString('ascii'), '%PDF-');

  // Equipe externa NÃO vê documentos da Nine
  const extDocs = await data(get('documents', extMgr));
  assert(!extDocs.items.some(d => d.id === contractDocId), 'R11: equipe externa não enxerga PDF da Nine');
  assert.equal((await get(`documents/${contractDocId}`, extMgr)).status, 404);

  // Artista vê APENAS ARTIST_STATEMENT_PDF próprios (nunca CONTRACT_PDF, SIGNAL_PROOF ou PRODUCTION_PROOF)
  const artDocs = await data(get('documents', artistUser));
  assert(
    artDocs.items.every(d => d.kind === 'ARTIST_STATEMENT_PDF'),
    `R11: artista só pode listar ARTIST_STATEMENT_PDF, recebeu: ${artDocs.items.map(d => d.kind).join(',')}`,
  );
  assert(!artDocs.items.some(d => d.id === contractDocId), 'R11: artista não enxerga minuta comercial na biblioteca');

  // Usuário não autenticado -> 401
  assert.equal((await get('documents')).status, 401);
});

test('V97.1 R12 · Duplicidade cega de cliente (S66/S68), override local de Show (S71/S96) e emissor imutável (LA07)', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller1 = await login('vendedor');
  const seller2 = await login('segunda');
  const extSeller = await login('ext-vendas');
  await data(command(seller1, 'context', { teamId: workspace.nine }));
  await data(command(seller2, 'context', { teamId: workspace.nine }));
  await data(command(extSeller, 'context', { teamId: workspace.external }));

  const tag = Date.now().toString().slice(-6);
  const secretName = `Contratante Sigiloso ${tag}`;
  const secretEmail = `sigilo.${tag}@cliente.example`;
  const cnpjDigits = `45${tag}000188`; // 14 dígitos
  const cnpjFormatted = `${cnpjDigits.slice(0, 2)}.${cnpjDigits.slice(2, 5)}.${cnpjDigits.slice(5, 8)}/${cnpjDigits.slice(8, 12)}-${cnpjDigits.slice(12)}`;

  // 1) Vendedor 1 cadastra cliente na equipe Nine
  const c1 = await data(
    command(seller1, 'client.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      data: {
        name: secretName,
        email: secretEmail,
        documentType: 'CNPJ',
        documentNumber: cnpjFormatted,
        documentCountry: 'Brasil',
      },
    }),
  );
  assert(c1.id);

  // 2) Vendedor 2 na MESMA equipe tenta cadastrar mesmo CNPJ (sem pontuação) -> 409 cego, ZERO vazamento!
  const dupRes = await command(seller2, 'client.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    data: {
      name: `Tentativa Duplicada ${tag}`,
      documentType: 'CNPJ',
      documentNumber: cnpjDigits,
      documentCountry: 'Brasil',
    },
  });
  assert.equal(dupRes.status, 409, 'S66: documento duplicado na mesma equipe deve retornar 409');
  const dupText = await dupRes.text();
  assert(dupText.includes('documento'), `S66: 409 deve ser de duplicidade de documento, recebeu: ${dupText}`);
  assert(!dupText.includes(secretName), 'S66: 409 NUNCA revela nome do cliente existente');
  assert(!dupText.includes(secretEmail), 'S66: 409 NUNCA revela e-mail do cliente existente');
  assert(!dupText.includes(c1.id), 'S66: 409 NUNCA revela ID do cliente existente');

  // 3) Homônimo SEM documento continua permitido (200)
  const homonym = await data(
    command(seller2, 'client.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      data: { name: secretName },
    }),
  );
  assert(homonym.id && homonym.id !== c1.id, 'S66: cliente sem documento nunca é bloqueado por homônimo');

  // 4) Outra equipe (externa) pode cadastrar o MESMO CNPJ sem bloqueio nem vazamento cross-team
  const extClient = await data(
    command(extSeller, 'client.create', {
      context: workspace.external,
      teamId: workspace.external,
      data: {
        name: `Contratante Externo ${tag}`,
        documentType: 'CNPJ',
        documentNumber: cnpjDigits,
        documentCountry: 'Brasil',
      },
    }),
  );
  assert(extClient.id, 'S66: isolamento multi-equipe permite mesmo CNPJ em outra equipe');

  // 5) Concorrência de criação com mesmo documento -> exatamente [200, 409]
  const raceDoc = `55${tag}000199`;
  const [rA, rB] = await Promise.all([
    command(seller1, 'client.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      data: { name: `Race A ${tag}`, documentType: 'CNPJ', documentNumber: raceDoc, documentCountry: 'Brasil' },
    }),
    command(seller2, 'client.create', {
      context: workspace.nine,
      teamId: workspace.nine,
      data: { name: `Race B ${tag}`, documentType: 'CNPJ', documentNumber: raceDoc, documentCountry: 'Brasil' },
    }),
  ]);
  assert.deepEqual([rA.status, rB.status].sort((a, b) => a - b), [200, 409], 'S66: concorrência protegida atomicamente');

  // 6) Solicitação cega de acesso (S68) -> ADMIN Nine recebe notificação e aprova -> WalletGrant liberado!
  assert.equal((await get(`clients/${c1.id}`, seller2)).status, 404, 'S68: vendedor 2 ainda não tem acesso');
  const reqRes = await data(
    command(seller2, 'client.access.request', {
      context: workspace.nine,
      teamId: workspace.nine,
      documentType: 'CNPJ',
      documentNumber: cnpjDigits,
      documentCountry: 'Brasil',
      reason: `Atendimento conjunto ${tag}`,
    }),
  );
  assert.equal(reqRes.status, 'PENDING');
  assert(!JSON.stringify(reqRes).includes(secretName), 'S68: resposta de solicitação é estritamente cega');
  assert(!JSON.stringify(reqRes).includes(c1.id), 'S68: resposta não vaza clientId');

  // Vendedor comum NÃO pode aprovar (403)
  assert.equal(
    (await command(seller1, 'client.access.review', { context: workspace.nine, requestId: reqRes.requestId, decision: 'APPROVED' })).status,
    403,
  );

  // ADMIN Nine visualiza notificação pendente e aprova
  const adminNotifs = await data(get('notifications?filter=pending&category=COMMERCIAL', admin));
  assert(
    adminNotifs.items.some(n => n.eventKey === `client.access.request:${reqRes.requestId}`),
    'S68: ADMIN Nine recebe notificação acionável da solicitação',
  );
  await data(
    command(admin, 'client.access.review', {
      context: null,
      requestId: reqRes.requestId,
      decision: 'APPROVED',
      note: 'Aprovado no teste R12',
    }),
  );
  const nowVisible = await data(get(`clients/${c1.id}`, seller2));
  assert.equal(nowVisible.name, secretName, 'S68: após aprovação do ADMIN, cliente aparece na carteira do solicitante');

  // 7) S71/S96 + LA07: override local de Show sem alterar Venue + identidade emissora imutável no contrato
  const venueBefore = await data(get(`venues/${venue.common}`, admin));
  const createdDeal = await data(
    command(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [
        {
          artistId: artist.nine,
          title: `Show Override e Emissor ${tag}`,
          commercialDate: '2027-08-20',
          venueId: venue.common,
          pricingComposition: 'GLOBAL',
          price: '12000',
        },
      ],
    }),
  );
  const dealDetail1 = await data(get(`deals/${createdDeal.id}`, admin));
  const show1 = dealDetail1.shows[0];
  const overrideContact = `Produtor Local ${tag}`;
  const overridePhone = '(11) 98888-7766';
  const overrideAddress = `Palco Principal · Portão ${tag}`;

  await data(
    command(admin, 'show.location.update', {
      context: null,
      id: show1.id,
      revision: show1.revision,
      venueId: venue.common,
      city: venueBefore.city,
      region: venueBefore.region,
      country: venueBefore.country,
      contactNameOverride: overrideContact,
      contactPhoneOverride: overridePhone,
      addressOverride: overrideAddress,
    }),
  );

  // Venue compartilhado permanece 100% intacto!
  const venueAfter = await data(get(`venues/${venue.common}`, admin));
  assert.equal(venueAfter.contactName, venueBefore.contactName, 'S71/S96: Venue compartilhado NÃO é alterado');
  assert.equal(venueAfter.contactPhone, venueBefore.contactPhone, 'S71/S96: telefone do Venue NÃO é alterado');

  // Deal detail exibe override
  const dealDetail2 = await data(get(`deals/${createdDeal.id}`, admin));
  assert.equal(dealDetail2.shows[0].contactNameOverride, overrideContact);
  assert.equal(dealDetail2.shows[0].addressOverride, overrideAddress);

  // Emite contrato v1 ANTES de alterar identidade da organização Nine
  await data(command(admin, 'contract.draft.init', { context: null, dealId: createdDeal.id }));
  const ws1 = await data(get(`contracts/${createdDeal.id}`, admin));
  assert(ws1.commercialSnapshot.shows[0].venueLabel.includes(overrideAddress), 'S71/S96: endereço override entra na minuta');
  await data(
    command(admin, 'contract.version.issue', {
      context: null,
      dealId: createdDeal.id,
      revision: ws1.draft.revision,
      requestId: randomUUID(),
    }),
  );
  const wsAfterV1 = await data(get(`contracts/${createdDeal.id}`, admin));
  const v1IssuerBefore = wsAfterV1.versions.find(v => v.versionNumber === 1)?.commercialSnapshot?.issuer ?? null;

  // ADMIN Nine atualiza identidade da organização Nine (LA07)
  const orgList = await data(get('organizations', admin));
  const nineOrg = orgList.find(o => o.id === key(1));
  assert(nineOrg, 'LA07: organização Nine encontrada');
  const nineOrgId = nineOrg.id;

  // Confere seletor de organização em /api/foundation/contract-templates
  const tplList = await data(get(`contract-templates?organizationId=${nineOrgId}`, admin));
  assert(Array.isArray(tplList.organizations) && tplList.organizations.length >= 1, 'LA07: lista de organizações disponível nos modelos');

  const customLegal = `Nine Entretenimento Sintético ${tag} LTDA`;
  const customCnpj = `12.345.678/0001-90`;
  const updOrg = await data(
    command(admin, 'organization.update', {
      context: null,
      id: nineOrgId,
      issuerRevision: nineOrg.issuerRevision,
      name: nineOrg.name ?? 'Nine',
      legalName: customLegal,
      tradeName: 'Nine Shows',
      documentType: 'CNPJ',
      documentNumber: customCnpj,
      email: 'juridico@nine.example',
      phone: '(11) 3000-0000',
      city: 'São Paulo',
      region: 'SP',
      country: 'Brasil',
    }),
  );

  try {
    // Emite contrato v2 após sincronizar o rascunho (alterar emissor marca rascunho como desatualizado!)
    const ws2 = await data(get(`contracts/${createdDeal.id}`, admin));
    assert.equal(ws2.commercialSnapshot.issuer?.legalName, customLegal, 'LA07: nova identidade emissora aparece no snapshot atual');
    assert.equal(ws2.draft.stale, true, 'LA07: rascunho detecta mudança de identidade emissora antes de emitir');
    const savedDraft = await data(
      command(admin, 'contract.draft.save', {
        context: null,
        dealId: createdDeal.id,
        revision: ws2.draft.revision,
        syncCommercial: true,
        clauses: ws2.draft.clauses,
      }),
    );
    await data(
      command(admin, 'contract.version.issue', {
        context: null,
        dealId: createdDeal.id,
        revision: savedDraft.revision,
        requestId: randomUUID(),
      }),
    );
    const wsAfterV2 = await data(get(`contracts/${createdDeal.id}`, admin));
    const v1After = wsAfterV2.versions.find(v => v.versionNumber === 1);
    const v2After = wsAfterV2.versions.find(v => v.versionNumber === 2);
    assert.equal(v2After.commercialSnapshot.issuer?.legalName, customLegal, 'LA07: v2 carrega razão social emissora');
    assert.equal(v2After.commercialSnapshot.issuer?.documentLabel, `CNPJ ${customCnpj}`);
    assert.deepEqual(v1After.commercialSnapshot.issuer ?? null, v1IssuerBefore, 'LA07: v1 emitida antes permanece 100% imutável');
  } finally {
    // Restaura identidade original da organização Nine
    await command(admin, 'organization.update', {
      context: null,
      id: nineOrgId,
      issuerRevision: updOrg.issuerRevision ?? nineOrg.issuerRevision + 1,
      name: nineOrg.name ?? 'Nine',
      legalName: nineOrg.legalName ?? null,
      tradeName: nineOrg.tradeName ?? null,
      documentType: nineOrg.documentType ?? null,
      documentNumber: nineOrg.documentNumber ?? null,
      email: nineOrg.email ?? null,
      phone: nineOrg.phone ?? null,
      city: nineOrg.city ?? null,
      region: nineOrg.region ?? null,
      country: nineOrg.country ?? null,
    });
  }
});

test('V97.1 R13 + R14 · Relatos locais (LA04), comunicados escopados (LA06) e simulação offline Google Agenda (LA09)', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  await data(command(seller, 'context', { teamId: workspace.nine }));
  const finance = await login('financeiro');
  await data(command(finance, 'context', { teamId: workspace.nine }));
  const extMgr = await login('externo');
  const artistUser = await login('artista');

  const tag = Date.now().toString().slice(-6);

  // 1) LA04 · Feedback report com sanitização de rota (remove query e UUID!)
  const fb = await data(
    command(seller, 'feedback.create', {
      context: workspace.nine,
      category: 'SUGGESTION',
      title: `Sugestão Piloto ${tag}`,
      description: 'Facilitar filtro de período na agenda.',
      routePath: '/financeiro/e7100000-0000-4000-8000-000000000091?pix=segredo',
    }),
  );
  assert.equal(fb.routePath, '/financeiro/:id', 'LA04: rota sanitizada sem UUID nem query string');
  assert.equal(fb.status, 'OPEN');

  // Vendedor comum NÃO pode alterar status de relato nem ver relatos de terceiros
  assert.equal(
    (await command(seller, 'feedback.updateStatus', { context: workspace.nine, reportId: fb.id, status: 'RESOLVED' })).status,
    403,
  );
  const financeFeedback = await data(get('feedback', finance));
  assert(!financeFeedback.some(r => r.id === fb.id), 'LA04: outro usuário não enxerga relato de terceiros');

  // ADMIN atualiza status e nota -> autor enxerga retorno em /api/foundation/profile
  await data(
    command(admin, 'feedback.updateStatus', {
      context: null,
      reportId: fb.id,
      status: 'RESOLVED',
      adminNote: `Avaliado no ensaio ${tag}`,
    }),
  );
  const sellerProfile = await data(get('profile', seller));
  const ownFb = sellerProfile.ownReports.find(r => r.id === fb.id);
  assert.equal(ownFb?.status, 'RESOLVED');
  assert.equal(ownFb?.adminNote, `Avaliado no ensaio ${tag}`);

  // 2) LA06 · Comunicado local direcionado apenas a SELLER da Equipe Nine
  assert.equal(
    (await command(seller, 'announcement.publish', { context: workspace.nine, title: 'Tentativa', body: 'Não autorizado' })).status,
    403,
  );
  const ann = await data(
    command(admin, 'announcement.publish', {
      context: null,
      title: `Comunicado Comercial ${tag}`,
      body: 'Lembrete interno sintético apenas para vendedores da Nine.',
      targetTeamId: workspace.nine,
      targetRoles: ['SELLER'],
    }),
  );

  const sellerAnns = await data(get('announcements', seller));
  assert(sellerAnns.some(a => a.id === ann.id), 'LA06: vendedor da Nine enxerga comunicado dirigido a SELLER Nine');
  const finAnns = await data(get('announcements', finance));
  assert(!finAnns.some(a => a.id === ann.id), 'LA06: Financeiro NÃO enxerga comunicado exclusivo de SELLER');
  const extAnns = await data(get('announcements', extMgr));
  assert(!extAnns.some(a => a.id === ann.id), 'LA06: equipe externa NÃO enxerga comunicado exclusivo da Nine');

  // Retirada auditada do comunicado
  await data(command(admin, 'announcement.withdraw', { context: null, announcementId: ann.id, reason: 'Encerrado' }));
  const sellerAnnsAfter = await data(get('announcements', seller));
  assert(!sellerAnnsAfter.some(a => a.id === ann.id), 'LA06: comunicado retirado deixa de aparecer para usuários');

  // 3) LA09 · Fila simulada Google Agenda (100% offline sintético)
  assert.equal((await get('calendar-sync', seller)).status, 403, 'LA09: fila administrativa restrita a ADMIN Nine');
  assert.equal((await command(seller, 'calendar.sync.simulate', { context: workspace.nine })).status, 403);

  // Cria indisponibilidade -> enfileira automaticamente item PENDING na fila simulada
  const unavailDate = `2028-04-${String((Number(tag) % 20) + 5).padStart(2, '0')}`;
  const unavail = await data(
    command(artistUser, 'unavailability.create', {
      context: workspace.nine,
      artistId: artist.nine,
      date: unavailDate,
      reason: `Bloqueio ensaio LA09 ${tag}`,
    }),
  );
  const queue1 = await data(get('calendar-sync', admin));
  assert.equal(queue1.connected, false, 'LA09: explicita estado Não conectada');
  assert.equal(queue1.mode, 'OFFLINE_SIMULATED');
  const syncItem = queue1.items.find(i => i.sourceId === unavail.id && i.operation === 'UPSERT');
  assert(syncItem && syncItem.status === 'PENDING', 'LA09: indisponibilidade gera item PENDING na fila simulada');

  // Simula falha controlada -> FAILED_SIMULATED -> Retry -> SIMULATED_SYNCED (idempotente)
  const simFail = await data(
    command(admin, 'calendar.sync.simulate', {
      context: null,
      itemId: syncItem.id,
      simulateFailureItemId: syncItem.id,
    }),
  );
  assert.equal(simFail.connected, false);
  assert.equal(simFail.failed, 1);

  const retry1 = await data(command(admin, 'calendar.sync.retry', { context: null, itemId: syncItem.id }));
  assert.equal(retry1.status, 'SIMULATED_SYNCED');
  assert.equal(retry1.idempotent, false);
  const retry2 = await data(command(admin, 'calendar.sync.retry', { context: null, itemId: syncItem.id }));
  assert.equal(retry2.status, 'SIMULATED_SYNCED');
  assert.equal(retry2.idempotent, true, 'LA09: retry é idempotente após sucesso simulado');

  // Remove indisponibilidade -> gera evento CANCEL sem bloquear operação
  await data(
    command(artistUser, 'unavailability.remove', {
      context: workspace.nine,
      id: unavail.id,
      revision: 0,
      reason: 'Limpeza teste LA09',
    }),
  );
  const queue2 = await data(get('calendar-sync', admin));
  assert(
    queue2.items.some(i => i.sourceId === unavail.id && i.operation === 'CANCEL'),
    'LA09: remoção de indisponibilidade enfileira CANCEL na fila simulada',
  );
});
