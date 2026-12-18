import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { artist, client, key, venue, workspace } from '../scripts/fixture-ids.mjs';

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

async function setMembership(admin, personId, teamId, role, active, artistIds) {
  const p = await data(get('people/' + personId, admin));
  const cur = p?.memberships?.find(m => m.teamId === teamId && m.role === role);
  await data(command(admin, 'membership.set', {
    context: null, personId, teamId, role, active, artistIds,
    expectedRevision: cur ? cur.revision : null, reason: 'Ensaio E7.4 Relatórios',
  }));
}

test('E7.4 Relatórios HTTP · privacidade V55, Financeiro sem extrato geral, G08 revogado, Artista/Produtor e CSV seguro', async () => {
  // 1. Não autenticado -> 401
  assert.equal((await get('reports')).status, 401);
  assert.equal((await get('reports/export')).status, 401);

  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const elisa = await login('segunda');
  await data(command(elisa, 'context', { teamId: workspace.nine }));
  const finance = await login('financeiro');
  const artistUser = await login('artista');
  const producer = await login('producao');

  // Cria venda da segunda vendedora (Elisa) para garantir isolamento de carteira + ranking V55!
  const elisaDeal = await data(command(elisa, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.second,
    priceMode: 'INDIVIDUAL',
    shows: [{
      artistId: artist.nine,
      title: 'SigiloRelatorioElisa ' + randomUUID().slice(0, 4),
      venueId: venue.common,
      commercialDate: '2027-09-12',
      clockTime: '21:00',
      pricingComposition: 'FEE',
      fee: '12000,00',
    }],
  }));
  const elisaDetail = await data(get('deals/' + elisaDeal.id, elisa));
  await data(command(elisa, 'evidence.signal.record', {
    context: workspace.nine, dealId: elisaDeal.id, dealRevision: elisaDetail.revision,
    requestId: 'r4-el-' + randomUUID().slice(0, 8), showIds: [elisaDetail.shows[0].id],
    amount: '2000,00', paidAt: '2026-12-10',
  }));
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId: elisaDetail.shows[0].id, compositionMode: 'FEE',
    feePercent: '10', commissionPercent: '5',
  }));

  // 2. ADMIN institucional: escopo full vs all + M32 + compare
  const adminAll = await data(get('reports?view=admin&scope=all&period=all&compare=none', admin));
  assert.equal(adminAll.filters.view, 'admin');
  assert.equal(adminAll.nineOwnSummary.status, 'ok');
  assert(adminAll.rankingSellers.length >= 1);
  assert(adminAll.rankingArtists.length >= 1);
  assert.equal(adminAll.catalog.length, 32, 'Catálogo M01–M32 completo');
  assert(adminAll.metrics.commDue.status !== 'na', 'ADMIN Nine vê comissões');

  // 3. Financeiro Nine: vê caixa/taxas/despesas, mas NÃO vê extrato geral de comissões (V55)!
  const finRep = await data(get('reports?period=all', finance));
  assert.equal(finRep.filters.view, 'team');
  assert.equal(finRep.metrics.commDue.status, 'na', 'V55: Financeiro não recebe extrato geral de comissões');
  assert.equal(finRep.metrics.commEstimated.status, 'na');
  assert.equal(finRep.metrics.commPaid.status, 'na');
  assert.equal(finRep.rankingSellers.length, 0, 'Financeiro não vê ranking de vendedores');

  // 4. Vendedor A (seller): vê próprias vendas, Minhas comissões e ranking agregado V55 SEM vazar Elisa!
  const selRep = await data(get('reports?period=all&tab=commercial', seller));
  assert.equal(selRep.filters.view, 'seller');
  assert(selRep.allowedTabs.includes('commissions'), 'UX4-COM-01: aba Minhas comissões disponível');
  assert(selRep.rankingSellers.some(r => r.sellerName.includes('Elisa')), `V55: vendedor autorizado vê ranking agregado da equipe (got: ${JSON.stringify(selRep.rankingSellers.map(r => r.sellerName))})`);
  for (const r of selRep.rankingSellers) {
    assert.equal(r.sellerPersonId, '', 'V55: ranking agregado não expõe ID interno de colega');
  }
  const selProbe = await data(get('reports?period=all&q=SigiloRelatorioElisa', seller));
  assert.equal(selProbe.metrics.sold.entries.length, 0, 'V55: busca não revela venda/cliente de colega');
  assert.equal(selProbe.metrics.clientReceipts.status, 'na');
  // CSV de métrica proibida retorna vazio/não aplicável sem vazar dados
  const selForbiddenCsvRes = await get('reports/export?period=all&drillMetric=clientReceipts', seller);
  assert.equal(selForbiddenCsvRes.status, 200);
  assert.match(await selForbiddenCsvRes.text(), /Não aplicável neste recorte/);

  // 5. Artista: vê apenas próprios Shows/cachê/resultados fechados; zero cliente/vendedor/custos/comissões!
  const artRep = await data(get('reports?period=all', artistUser));
  assert.equal(artRep.filters.view, 'artist');
  assert.equal(artRep.metrics.clientReceipts.status, 'na');
  assert.equal(artRep.metrics.expensesPaid.status, 'na');
  assert.equal(artRep.metrics.feePaid.status, 'na');
  assert.equal(artRep.rankingSellers.length, 0);
  assert.equal(artRep.filterOptions.sellers.length, 0);
  for (const e of artRep.metrics.count.entries) {
    assert.equal(e.sellerName, null, 'Artista não vê vendedor');
  }

  // 6. Produtor: somente operacionais (zero sold/cache/bruto/fee/tax/commissions/ranking)!
  const prodRep = await data(get('reports?period=all', producer));
  assert.equal(prodRep.filters.view, 'producer');
  assert.equal(prodRep.metrics.sold.status, 'na');
  assert.equal(prodRep.metrics.cache.status, 'na');
  assert.equal(prodRep.metrics.bruto.status, 'na');
  assert.equal(prodRep.metrics.feePaid.status, 'na');
  assert.equal(prodRep.metrics.clientReceipts.status, 'na');
  assert.equal(prodRep.rankingSellers.length, 0);

  // 7. CSV real: BOM UTF-8, header attachment, no-store e nosniff
  const csvRes = await get('reports/export?view=admin&scope=all&period=all&drillMetric=sold', admin);
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type') ?? '', /text\/csv/i);
  assert.match(csvRes.headers.get('content-disposition') ?? '', /attachment;/i);
  assert.match(csvRes.headers.get('x-content-type-options') ?? '', /nosniff/i);
  assert.match(csvRes.headers.get('cache-control') ?? '', /no-store/i);
  const csvText = await csvRes.text();
  assert(csvText.includes('Indicador;Catálogo;Registro'), 'CSV estruturado com cabeçalho esperado');

  // 8. G08: vendedora Elisa revogada (mesmo mantendo outro papel como PRODUCER!) continua consultando próprias comissões/vendas sem restaurar acesso à equipe!
  await setMembership(admin, key(102), workspace.nine, 'SELLER', false, []);
  try {
    const elisaRev = await login('segunda');
    const revRep = await data(get('reports?view=seller&period=all&tab=commissions', elisaRev));
    assert.equal(revRep.filters.view, 'seller');
    const ownRow = revRep.ownCommissions.rows.find(r => r.showId === elisaDetail.shows[0].id);
    assert(ownRow, 'G08: vendedora revogada vê própria comissão em /relatorios');
    assert.equal(ownRow.dueCents, '60000', '5% sobre 12.000 = 600,00');
    assert.equal(revRep.rankingSellers.length, 0, 'G08: revogada não acessa ranking da antiga equipe');
    await data(get('deals', elisaRev), 403);
  } finally {
    await setMembership(admin, key(102), workspace.nine, 'SELLER', true, [artist.nine]);
  }
});

test('E7.4 Relatórios HTTP · devolução pendente de atribuição em pacote misto aparece uma única vez (CF02/D0)', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));

  const pkg = await data(command(admin, 'deal.create', {
    context: null, teamId: workspace.nine, clientId: client.seller,
    priceMode: 'PACKAGE', packageComposition: 'GLOBAL', packageTotal: '10000,00',
    shows: [
      { artistId: artist.nine, title: 'RepPacote A ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-09-20', clockTime: '21:00' },
      { artistId: artist.external, title: 'RepPacote B ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-09-21', clockTime: '21:00' },
    ],
  }));
  const deal = await data(get('deals/' + pkg.id, admin));
  const showA = deal.shows[0];
  await data(command(admin, 'evidence.signal.record', {
    context: null, dealId: deal.id, dealRevision: deal.revision,
    requestId: 'rep-psig-' + randomUUID().slice(0, 8), showIds: [deal.shows[0].id, deal.shows[1].id],
    amount: '3000,00', paidAt: '2026-12-01',
  }));
  await data(command(admin, 'finance.receipt.save', {
    context: null, showId: showA.id, amount: '3000,00', date: '2026-12-02',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(admin, 'finance.receipt.save', {
    context: null, showId: showA.id, kind: 'REFUND', amount: '700,00', date: '2026-12-03',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));

  const rep = await data(get('reports?view=admin&scope=all&period=custom&from=2026-12-01&to=2026-12-31', admin));
  assert(BigInt(rep.pendingUnattributed.refundsCents) >= 70000n, 'Devolução sem origem registrada em pendingUnattributed');
  assert.equal(rep.metrics.refunds.entries.filter(e => e.dealId === deal.id && e.amountCents === '70000').length, 1, 'Devolução pendente contada exatamente 1x no acordo');
});
