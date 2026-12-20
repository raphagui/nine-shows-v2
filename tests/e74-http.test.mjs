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

async function assignBooks(admin, dealId) {
  const deal = await data(get('deals/' + dealId, admin));
  for (const show of deal.shows) {
    const external = show.artistId === artist.external;
    await data(command(admin, 'production.assign', {
      context: null, showId: show.id, showRevision: show.revision,
      financeMode: external ? 'EXTERNAL' : 'INTERNAL',
      financeTeamId: external ? workspace.external : workspace.nine,
    }));
  }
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
  await assignBooks(admin, elisaDeal.id);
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
  await assignBooks(admin, deal.id);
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

test('E0 (E74-R01) · paridade Financeiro <-> Relatórios <-> CSV: retenção 1500, regra por data de venda e zero Pix', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const finance = await login('financeiro');

  // 1) Show cancelado com retenção 1.500 (2.000 recebido - 500 devolvido) + custo real 200
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{
      artistId: artist.nine,
      title: 'E0Retencao ' + randomUUID().slice(0, 4),
      venueId: venue.common,
      commercialDate: '2027-10-15',
      clockTime: '21:00',
      pricingComposition: 'FEE',
      fee: '10000,00',
    }],
  }));
  const d1 = await data(get('deals/' + created.id, seller));
  const showId = d1.shows[0].id;
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: d1.id, dealRevision: d1.revision,
    requestId: 'e0-sig-' + randomUUID().slice(0, 8), showIds: [showId],
    amount: '2000,00', paidAt: '2026-12-10',
  }));
  await assignBooks(admin, d1.id);
  await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId, amount: '2000,00', date: '2026-12-11',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId, kind: 'REFUND', amount: '500,00', date: '2026-12-12',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', kind: 'EXPENSE',
    description: 'Custo pré-cancelamento E0', amount: '200,00', funding: 'DUE',
    receiverIsNineOrg: false, receiverQuery: 'Fornecedor E0', nineCost: true,
  }));
  const d1BeforeCancel = await data(get('deals/' + created.id, seller));
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine, id: showId, revision: d1BeforeCancel.shows[0].revision,
    phase: 'CANCELED', note: 'Cancelamento E0 com retenção parcial',
  }));

  // Antes de confirmar termos de cancelamento: Financeiro e Relatórios ambos preservam 1.500 retido e 1.300 provisório (NÃO zero!)
  const finPending = await data(get('finance/' + showId, finance));
  assert.equal(finPending.economics.canceledNeedsResolution, true);
  assert.equal(finPending.economics.baseFeeCents, '150000');
  assert.equal(finPending.economics.resultCents, '130000');

  const repPending = await data(get('reports?view=admin&scope=all&period=all&tab=commissions', admin));
  const selPending = await data(get('reports?view=seller&period=all&tab=commissions', seller));
  const ownRowPending = selPending.ownCommissions.rows.find(r => r.showId === showId);
  assert(ownRowPending, 'Vendedor vê linha pendente da própria comissão');
  assert.equal(ownRowPending.dueCents, null, 'Cancelado com retenção sem resolução não fabrica comissão zero');
  const repJsonPending = JSON.stringify(repPending);
  assert(!repJsonPending.includes('paymentDestination') && !repJsonPending.includes('destinationSnapshot'), 'Relatórios não carrega Pix/destination no payload');

  // Confirma retenção: fee = 150,00 / comissão = 100,00 -> resultado = 1.500 - 200 - 150 - 100 = 1.050,00
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId, compositionMode: 'FEE',
    canceledTermsConfirmed: true, canceledFee: '150,00', canceledCommission: '100,00',
  }));
  const finResolved = await data(get('finance/' + showId, finance));
  assert.equal(finResolved.economics.canceledNeedsResolution, false);
  assert.equal(finResolved.economics.feeCents, '15000');
  assert.equal(finResolved.economics.commissionCents, '10000');
  assert.equal(finResolved.economics.resultCents, '105000');

  const selResolved = await data(get('reports?view=seller&period=all&tab=commissions', seller));
  const ownRowResolved = selResolved.ownCommissions.rows.find(r => r.showId === showId);
  assert.equal(ownRowResolved.dueCents, finResolved.economics.commissionCents, 'Paridade Financeiro <-> Minhas comissões após resolução');

  const adminResolved = await data(get('reports?view=admin&scope=all&period=all&metric=commDue', admin));
  const repFeeMatch = adminResolved.metrics.commDue.entries.find(e => e.showId === showId);
  assert.equal(repFeeMatch?.amountCents, '10000', 'Paridade ADMIN Relatórios commDue <-> Financeiro');

  // 2) Regra de carreira versionada por DATA DA VENDA (2026-12-10) != data do Show (2027-10-15) e override explícito careerRuleId
  // Preserva divisão 50/50 (Sol da Serra + Joana Dias) para não perturbar fixtures posteriores e restaura defaults ao final!
  const seededShares = [{ personId: key(103), percent: '50' }, { personId: key(106), percent: '50' }];
  await data(command(admin, 'finance.careerRule.save', {
    context: null, artistId: artist.nine, effectiveDate: '2026-01-01',
    defaultFeePercent: '10', defaultCommissionPercent: '5',
    shares: seededShares,
    reason: 'Regra E0 2026',
  }));
  const rule2027Res = await data(command(admin, 'finance.careerRule.save', {
    context: null, artistId: artist.nine, effectiveDate: '2027-01-01',
    defaultFeePercent: '20', defaultCommissionPercent: '12',
    shares: seededShares,
    reason: 'Regra E0 2027',
  }));
  try {
    const s2Created = await data(command(seller, 'deal.create', {
      context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
      shows: [{
        artistId: artist.nine, title: 'E0RuleDate ' + randomUUID().slice(0, 4), venueId: venue.common,
        commercialDate: '2027-10-20', clockTime: '21:00', pricingComposition: 'FEE', fee: '10000,00',
      }],
    }));
    const d2 = await data(get('deals/' + s2Created.id, seller));
    const s2Id = d2.shows[0].id;
    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine, dealId: d2.id, dealRevision: d2.revision,
      requestId: 'e0-r2-' + randomUUID().slice(0, 8), showIds: [s2Id],
      amount: '1000,00', paidAt: '2026-12-10',
    }));
    // A10 · sem equipe financeira e sem fatos não há comissão presumida.
    const unassigned = await data(get('reports?view=seller&period=all&tab=commissions', seller));
    assert(!unassigned.ownCommissions.rows.some(r => r.showId === s2Id));
    const current = await data(get('deals/' + d2.id, admin));
    await data(command(admin, 'production.assign', {
      context: null, showId: s2Id, showRevision: current.shows[0].revision,
      financeMode: 'INTERNAL', financeTeamId: workspace.nine,
    }));
    // Sem override explícito, a confirmação no exercício de 2026 aplica a regra de 2026.
    const finRule26 = await data(get('finance/' + s2Id, finance));
    const selRule26 = await data(get('reports?view=seller&period=all&tab=commissions', seller));
    assert.equal(finRule26.economics.feeCents, '100000');
    assert.equal(finRule26.economics.commissionCents, '50000');
    assert.equal(selRule26.ownCommissions.rows.find(r => r.showId === s2Id)?.dueCents, finRule26.economics.commissionCents);

    // Com explicit careerRuleId = regra 2027 -> ambas as camadas usam a regra explícita (e com percentuais da regra 2027: Fee 20% = 2.000, Comissão 12% = 1.200)
    const finDetailRules = finRule26.availableCareerRules ?? [];
    const rule2027Id = rule2027Res?.id ?? finDetailRules.find(r => r.effectiveDate === '2027-01-01')?.id;
    assert(rule2027Id, 'Regra 2027 encontrada');
    await data(command(finance, 'finance.terms.save', {
      context: workspace.nine, showId: s2Id, soldDate: '2026-12-10',
      careerRuleId: rule2027Id, compositionMode: 'FEE',
      feePercent: '20', commissionPercent: '12',
    }));
    const finRule27 = await data(get('finance/' + s2Id, finance));
    assert.equal(finRule27.terms.careerRuleId, rule2027Id, 'Financeiro aplica override explícito de careerRuleId');
    const selRule27 = await data(get('reports?view=seller&period=all&tab=commissions', seller));
    assert.equal(finRule27.economics.feeCents, '200000');
    assert.equal(finRule27.economics.commissionCents, '120000');
    assert.equal(selRule27.ownCommissions.rows.find(r => r.showId === s2Id)?.dueCents, '120000', 'Override explícito de careerRuleId reflete nos Relatórios');
    const csvComm = await (await get('reports/export?view=admin&scope=all&period=all&drillMetric=commDue', admin)).text();
    assert(/R\$\s*1\.200,00/.test(csvComm), `CSV commDue reflete regra explícita 1.200,00 (sample: ${csvComm.slice(0, 400)})`);
    // S37 · a configuração não troca o livro dos termos já pactuados.
    for (const change of [
      { productionMode: 'INTERNAL', productionTeamId: workspace.nine },
      { financeMode: 'EXTERNAL', financeTeamId: workspace.external },
      { financeMode: 'NONE', financeTeamId: null },
      { financeMode: 'INTERNAL', financeTeamId: workspace.nine },
    ]) {
      const previous = await data(get('deals/' + d2.id, admin));
      await data(command(admin, 'production.assign', {
        context: null, showId: s2Id, showRevision: previous.shows[0].revision, ...change,
      }));
      const nine = await data(get('finance/' + s2Id, finance));
      assert.equal(nine.terms.careerRuleId, rule2027Id);
      assert.equal(nine.economics.feeCents, '200000');
      assert.equal(nine.economics.commissionCents, '120000');
      const commissions = await data(get('reports?view=seller&period=all&tab=commissions', seller));
      const rows = commissions.ownCommissions.rows.filter(row => row.showId === s2Id);
      assert.deepEqual(rows.map(row => [row.teamId, row.dueCents]), [[workspace.nine, '120000']]);
    }
  } finally {
    await data(command(admin, 'finance.careerRule.save', {
      context: null, artistId: artist.nine, effectiveDate: '2027-01-01',
      defaultFeePercent: '10', defaultCommissionPercent: '5',
      shares: seededShares,
      reason: 'Restauração pós-ensaio E0',
    }));
  }
});

test('E0 (E74-R02/R03) · pacote misto 600/400, parcela global não imputada e escopo restrito por equipe', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const ext = await login('externo');
  await data(command(ext, 'context', { teamId: workspace.external }));

  const pkg = await data(command(admin, 'deal.create', {
    context: null, teamId: workspace.nine, clientId: client.seller,
    priceMode: 'PACKAGE', packageComposition: 'GLOBAL', packageTotal: '10000,00',
    installments: [{ amount: '5000,00', dueDate: '2027-03-15' }],
    shows: [
      { artistId: artist.nine, title: 'E0MixA ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-11-10', clockTime: '21:00' },
      { artistId: artist.external, title: 'E0MixB ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-11-11', clockTime: '21:00' },
    ],
  }));
  const deal = await data(get('deals/' + pkg.id, admin));
  const showA = deal.shows.find(s => s.artistId === artist.nine);
  const showB = deal.shows.find(s => s.artistId === artist.external);
  assert(showA && showB);

  await data(command(admin, 'evidence.signal.record', {
    context: null, dealId: deal.id, dealRevision: deal.revision,
    requestId: 'e0-msig-' + randomUUID().slice(0, 8), showIds: [showA.id, showB.id],
    amount: '1000,00', paidAt: '2026-12-05',
  }));
  await assignBooks(admin, deal.id);
  const recSaved = await data(command(admin, 'finance.receipt.save', {
    context: null, showId: showA.id, amount: '1000,00', date: '2026-12-06',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(admin, 'finance.receipt.attribute', {
    context: null, showId: showA.id, receiptId: recSaved.id,
    values: { [showA.id]: '600,00', [showB.id]: '400,00' },
    reason: 'Atribuição E0 600/400',
  }));
  const refSaved = await data(command(admin, 'finance.receipt.save', {
    context: null, showId: showA.id, kind: 'REFUND', amount: '1000,00', date: '2026-12-07',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(admin, 'finance.receipt.attribute', {
    context: null, showId: showA.id, receiptId: refSaved.id,
    values: { [showA.id]: '600,00', [showB.id]: '400,00' },
    reason: 'Devolução E0 600/400',
  }));
  await data(command(admin, 'finance.receipt.save', {
    context: null, showId: showA.id, kind: 'FINE_RECEIVED', amount: '300,00', date: '2026-12-08',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));

  // ADMIN total: 1.000 recebido (600 + 400), 1.000 devolvido (600 + 400), 300 multa pendente sem imputar ao A
  const admAll = await data(get('reports?view=admin&scope=all&period=custom&from=2026-12-01&to=2026-12-31', admin));
  const recDealEntries = admAll.metrics.clientReceipts.entries.filter(e => e.dealId === deal.id);
  const refDealEntries = admAll.metrics.refunds.entries.filter(e => e.dealId === deal.id);
  assert.equal(recDealEntries.reduce((s, e) => s + BigInt(e.amountCents), 0n), 100000n);
  assert.equal(recDealEntries.length, 2, 'Recebimento 1000 dividido em fatias explícitas 600/400');
  assert.equal(refDealEntries.reduce((s, e) => s + BigInt(e.amountCents), 0n), 100000n);
  assert.equal(refDealEntries.length, 2, 'Devolução 1000 dividida em fatias explícitas 600/400');

  const admA = await data(get(`reports?view=admin&scope=all&period=custom&from=2026-12-01&to=2026-12-31&artistId=${artist.nine}`, admin));
  assert.equal(admA.metrics.clientReceipts.entries.filter(e => e.dealId === deal.id).reduce((s, e) => s + BigInt(e.amountCents), 0n), 60000n);
  assert.equal(admA.metrics.refunds.entries.filter(e => e.dealId === deal.id).reduce((s, e) => s + BigInt(e.amountCents), 0n), 60000n);

  const admB = await data(get(`reports?view=admin&scope=all&period=custom&from=2026-12-01&to=2026-12-31&artistId=${artist.external}`, admin));
  assert.equal(admB.metrics.clientReceipts.entries.filter(e => e.dealId === deal.id).reduce((s, e) => s + BigInt(e.amountCents), 0n), 40000n);
  assert.equal(admB.metrics.refunds.entries.filter(e => e.dealId === deal.id).reduce((s, e) => s + BigInt(e.amountCents), 0n), 40000n);

  // Previsão global de 2027-03-15 não imputada ao Artista A
  const admPlanAll = await data(get('reports?view=admin&scope=all&period=custom&from=2027-03-01&to=2027-03-31', admin));
  assert(admPlanAll.metrics.plan.entries.some(e => e.dealId === deal.id && e.amountCents === '500000' && e.artistId === null), 'Parcela global preservada sem artista');
  const admPlanA = await data(get(`reports?view=admin&scope=all&period=custom&from=2027-03-01&to=2027-03-31&artistId=${artist.nine}`, admin));
  assert.equal(admPlanA.metrics.plan.entries.filter(e => e.dealId === deal.id).length, 0, 'Parcela global não imputada ao primeiro Show');

  // E74-R03: equipe externa com acesso somente ao Show B NÃO enxerga Show A, parcela global nem recebimentos INTERNOS Nine!
  const extPlan = await data(get('reports?view=team&period=custom&from=2027-03-01&to=2027-03-31', ext));
  assert.equal(extPlan.metrics.plan.entries.filter(e => e.dealId === deal.id).length, 0, 'Equipe externa sem escopo integral não vê parcela global do pacote');
  const extDec = await data(get('reports?view=team&period=custom&from=2026-12-01&to=2026-12-31', ext));
  assert.equal(extDec.metrics.clientReceipts.entries.filter(e => e.dealId === deal.id).length, 0, 'Equipe externa não vê recebimento INTERNAL da Nine');
  assert.equal(extDec.metrics.refunds.entries.filter(e => e.dealId === deal.id).length, 0, 'Equipe externa não vê devolução INTERNAL da Nine');
  assert.equal(extDec.metrics.count.entries.filter(e => e.showId === showA.id).length, 0, 'Equipe externa não vê Show A da Nine');
});
