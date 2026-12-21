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
    expectedRevision: cur ? cur.revision : null, reason: 'Ensaio E7.5 NT05',
  }));
}

test('E7.5 NT05 · notificações: dedup multipapel, lida != resolvida, resolução real, revogação e falha/retry EMAIL_MOCK', async () => {
  // 1) Não autenticado -> 401
  assert.equal((await get('notifications')).status, 401);

  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const finance = await login('financeiro');
  const ext = await login('externo');
  await data(command(ext, 'context', { teamId: workspace.external }));

  // 2) Cria venda Nine com sinal pendente -> Financeiro recebe pendência, Equipe Externa NÃO enxerga!
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [{
      artistId: artist.nine,
      title: 'NT05Sinal ' + randomUUID().slice(0, 4),
      venueId: venue.common,
      commercialDate: '2027-08-18',
      clockTime: '21:00',
      pricingComposition: 'FEE',
      fee: '10000,00',
    }],
  }));
  const deal = await data(get('deals/' + created.id, seller));
  const showId = deal.shows[0].id;
  const sigRes = await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine,
    dealId: deal.id,
    dealRevision: deal.revision,
    requestId: 'nt05-sig-' + randomUUID().slice(0, 8),
    showIds: [showId],
    amount: '2000,00',
    paidAt: '2026-12-15',
  }));
  async function assignFinance(dealId, id) {
    const current = await data(get('deals/' + dealId, admin));
    await data(command(admin, 'production.assign', {
      context: null, showId: id, showRevision: current.shows.find(s => s.id === id).revision,
      financeMode: 'INTERNAL', financeTeamId: workspace.nine,
    }));
  }
  const before = await data(get('notifications?filter=pending', finance));
  await assignFinance(deal.id, showId);
  const finDetail = await data(get('finance/' + showId, finance));
  const signalEvidenceId = finDetail.signals[0]?.evidenceId ?? sigRes.id;
  assert(signalEvidenceId, 'Sinal registrado para conferência');
  const pendingKey = `signal:${signalEvidenceId}:PENDING`;
  assert(!before.items.some(i => i.eventKey === pendingKey), 'Sem equipe não há alerta financeiro por fallback');

  // Equipe externa nunca recebe notificação Nine
  const extList = await data(get('notifications', ext));
  assert(!extList.items.some(i => i.eventKey === pendingKey), 'Isolamento: externo não recebe notificação Nine');

  // Financeiro recebe pendência única e não lida
  const finBefore = await data(get('notifications?filter=pending', finance));
  const pendingItem = finBefore.items.find(i => i.eventKey === pendingKey);
  assert(pendingItem, 'Financeiro recebe pendência de sinal declarado');
  assert.equal(pendingItem.resolved, false);
  assert.equal(pendingItem.read, false);

  // 3) Marcar como lida NÃO resolve pendência operacional!
  await data(command(finance, 'notification.read', { context: workspace.nine, eventKey: pendingKey, read: true }));
  const finAfterRead = await data(get('notifications?filter=pending', finance));
  const stillPending = finAfterRead.items.find(i => i.eventKey === pendingKey);
  assert(stillPending, 'NT01: marcar como lida não resolve a pendência real');
  assert.equal(stillPending.read, true);
  assert.equal(stillPending.resolved, false);

  // 4) V97 R05: EMAIL_MOCK é estritamente restrito a ADMIN Nine no servidor (não-ADMIN recebe 403 e não vê entrega mock)
  const finSyncDenied = await command(finance, 'notification.syncMock', {
    context: workspace.nine,
    simulateFailureEventKey: pendingKey,
  });
  assert.equal(finSyncDenied.status, 403, 'R05: Financeiro não pode executar notification.syncMock');
  const sellerSyncDenied = await command(seller, 'notification.syncMock', { context: workspace.nine });
  assert.equal(sellerSyncDenied.status, 403, 'R05: Vendedor não pode executar notification.syncMock');
  const finRetryDenied = await command(finance, 'notification.retryMock', {
    context: workspace.nine,
    eventKey: pendingKey,
  });
  assert.equal(finRetryDenied.status, 403, 'R05: Financeiro não pode executar notification.retryMock');
  assert.equal(stillPending.deliveryStatus, null, 'R05: não-ADMIN não recebe metadados EMAIL_MOCK');
  assert.equal(stillPending.deliveryAttempts, 0, 'R05: não-ADMIN não recebe contagem de tentativas EMAIL_MOCK');

  // ADMIN Nine exercita o ensaio local EMAIL_MOCK: falha simulada não bloqueia nem duplica; retry idempotente conclui envio!
  const syncFail = await data(command(admin, 'notification.syncMock', {
    context: null,
    simulateFailureEventKey: pendingKey,
  }));
  assert(syncFail.failed >= 1, 'Simula falha transitória EMAIL_MOCK como ADMIN Nine');
  const adminFailed = await data(get('notifications', admin));
  const failedItem = adminFailed.items.find(i => i.eventKey === pendingKey);
  assert.equal(failedItem.deliveryStatus, 'FAILED');
  assert.equal(failedItem.deliveryAttempts, 1);

  const retryOk = await data(command(admin, 'notification.retryMock', {
    context: null,
    eventKey: pendingKey,
  }));
  assert.equal(retryOk.status, 'SENT_MOCK');
  assert.equal(retryOk.attempts, 2);

  // Retry repetido é estritamente idempotente
  const retryDup = await data(command(admin, 'notification.retryMock', {
    context: null,
    eventKey: pendingKey,
  }));
  assert.equal(retryDup.idempotent, true);
  assert.equal(retryDup.attempts, 2);

  // 5) Deduplicação multipapel: Elisa (SELLER + PRODUCER) recebe no máximo 1 entrada por eventKey
  const elisa = await login('segunda');
  await data(command(elisa, 'context', { teamId: workspace.nine }));
  const elisaNotifs = await data(get('notifications', elisa));
  const elisaKeys = elisaNotifs.items.map(i => i.eventKey);
  assert.equal(new Set(elisaKeys).size, elisaKeys.length, 'NT04: nenhum eventKey duplicado com múltiplos papéis');

  // 6) Resolução real do sinal faz a pendência desaparecer automaticamente!
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine,
    showId,
    evidenceId: signalEvidenceId,
    status: 'CONFIRMED',
    book: 'INTERNAL',
    holderIsNineOrg: true,
    date: '2026-12-16',
    note: 'Conferido no NT05',
  }));
  const finResolved = await data(get('notifications?filter=pending', finance));
  assert(!finResolved.items.some(i => i.eventKey === pendingKey), 'NT05: pendência some quando o fato real é resolvido');

  // 7) Revogação: falha pendente de reenvio para destinatário revogado transiciona para SKIPPED_REVOKED sob autoridade ADMIN Nine!
  const d2Created = await data(command(seller, 'deal.create', {
    context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
    shows: [{
      artistId: artist.nine, title: 'NT05Revog ' + randomUUID().slice(0, 4), venueId: venue.common,
      commercialDate: '2027-09-29', clockTime: '21:00', pricingComposition: 'FEE', fee: '5000,00',
    }],
  }));
  const d2 = await data(get('deals/' + d2Created.id, seller));
  const s2Id = d2.shows[0].id;
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: d2.id, dealRevision: d2.revision,
    requestId: 'nt05-rev-' + randomUUID().slice(0, 8), showIds: [s2Id], amount: '1000,00', paidAt: '2026-12-15',
  }));
  await assignFinance(d2.id, s2Id);
  const f2 = await data(get('finance/' + s2Id, finance));
  const revKey = `signal:${f2.signals[0].evidenceId}:PENDING`;
  await data(command(admin, 'notification.syncMock', {
    context: null,
    targetPersonId: key(105),
    targetTeamId: workspace.nine,
    simulateFailureEventKey: revKey,
  }));

  // Revoga FINANCE (key 105 = Ciro Lago) temporariamente e tenta retry administrativo -> bloqueia e marca SKIPPED_REVOKED
  await setMembership(admin, key(105), workspace.nine, 'FINANCE', false, []);
  try {
    const finRev = await login('financeiro');
    const revRetryDenied = await command(finRev, 'notification.retryMock', {
      context: null,
      eventKey: revKey,
    });
    assert.equal(revRetryDenied.status, 403, 'R05: usuário revogado não pode invocar retryMock');
    const revRetry = await data(command(admin, 'notification.retryMock', {
      context: null,
      targetPersonId: key(105),
      targetTeamId: workspace.nine,
      eventKey: revKey,
    }));
    assert.equal(revRetry.status, 'SKIPPED_REVOKED', 'NT04: revogação bloqueia reenvio pendente');
    const revList = await data(get('notifications', finRev));
    assert(!revList.items.some(i => i.eventKey === revKey), 'NT04: revogação remove acesso da listagem e contador');
  } finally {
    await setMembership(admin, key(105), workspace.nine, 'FINANCE', true, [artist.nine]);
  }
});

test('E7.5 Jornada integrada ponta a ponta · Deal -> Sinal -> Produção/Entrega -> Financeiro/Fechamento PDF -> Relatórios -> Notificações', async () => {
  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const finance = await login('financeiro');
  const artistUser = await login('artista');

  const tag = randomUUID().slice(0, 5);
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    installments: [{ amount: '2000,00', dueDate: '2026-12-28' }],
    shows: [{
      artistId: artist.nine,
      title: 'JornadaE75 ' + tag,
      venueId: venue.common,
      commercialDate: '2027-07-30',
      clockTime: '22:00',
      pricingComposition: 'FEE',
      fee: '2500,00',
    }],
  }));
  const deal = await data(get('deals/' + created.id, seller));
  const showId = deal.shows[0].id;

  // Sinal + confirmação comercial
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: deal.id, dealRevision: deal.revision,
    requestId: 'je75-sig-' + tag, showIds: [showId], amount: '500,00', paidAt: '2026-12-16',
  }));
  await data(get('finance/' + showId, finance), 404);
  const dealAfterSig = await data(get('deals/' + created.id, admin));
  await data(command(admin, 'production.assign', {
    context: null,
    showId,
    showRevision: dealAfterSig.shows[0].revision,
    productionMode: 'INTERNAL',
    productionTeamId: workspace.nine,
    productionResponsiblePersonId: key(102),
    financeMode: 'INTERNAL',
    financeTeamId: workspace.nine,
  }));
  const fin0 = await data(get('finance/' + showId, finance));
  const sigId = fin0.signals[0].evidenceId;

  // Financeiro confere sinal e recebe saldo 2.000
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId, evidenceId: sigId, status: 'CONFIRMED',
    book: 'INTERNAL', holderIsNineOrg: true, date: '2026-12-16', note: 'Sinal recebido jornada E7.5',
  }));
  await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId, amount: '2000,00', date: '2026-12-17',
    book: 'INTERNAL', holderIsNineOrg: true,
  }));

  // Produção: atribui equipe interna, lança custo e entrega prestação -> notificação aparece para Financeiro!
  await data(command(admin, 'production.entry.save', {
    context: null, showId, area: 'producao', kind: 'EXPENSE',
    description: 'Transporte jornada ' + tag, amount: '500,00', funding: 'DUE',
    receiverIsNineOrg: false, receiverQuery: 'Van E75 ' + tag, nineCost: true,
  }));
  const elisaProd = await login('segunda');
  await data(command(elisaProd, 'context', { teamId: workspace.nine }));
  await data(command(elisaProd, 'production.deliver', { context: workspace.nine, showId }));
  const finNotifsDelivered = await data(get('notifications?filter=pending', finance));
  assert(finNotifsDelivered.items.some(i => i.title.includes('Prestação entregue') && i.href === `/financeiro/${showId}`),
    'Entrega da Produção gera ação pendente para o Financeiro');

  // Financeiro define termos (10% fee, 5% comissão), paga custo, fee próprio e fecha v1 gerando PDF do Artista
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId, compositionMode: 'FEE', feePercent: '10', commissionPercent: '5',
  }));
  const fin1 = await data(get('finance/' + showId, finance));
  assert.equal(fin1.economics.feeCents, '25000');
  assert.equal(fin1.economics.commissionCents, '12500');
  // Paga custo 500
  const costEntry = fin1.costs[0];
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: costEntry.id, amount: '500,00', date: '2026-12-17',
    recipientName: 'Van E75 ' + tag, destination: 'van-e75@example.invalid', destinationType: 'PIX',
  }));
  // Paga Fee próprio (250) e Comissão (125)
  const feeLine = fin1.obligations.find(o => o.kind === 'FEE');
  const commLine = fin1.obligations.find(o => o.kind === 'COMMISSION');
  await data(command(finance, 'finance.obligation.payment.record', {
    context: workspace.nine, showId, obligationKind: 'FEE', obligationKey: feeLine.key,
    ownFeeSettlement: true, amount: '250,00', date: '2026-12-17', recipientName: 'Nine Shows',
  }));
  await data(command(finance, 'finance.obligation.payment.record', {
    context: workspace.nine, showId, obligationKind: 'COMMISSION', obligationKey: commLine.key,
    creditorPersonId: key(101), amount: '125,00', date: '2026-12-17', recipientName: 'Renato Vale',
  }));
  // Paga parcelas da carreira restantes (ex.: Sol da Serra 100% = 1.625,00) antes do fechamento v1
  const toMoneyBr = (centsStr) => {
    const v = BigInt(centsStr);
    const whole = v / 100n;
    const frac = String(v % 100n).padStart(2, '0');
    return `${whole},${frac}`;
  };
  for (const share of fin1.obligations.filter(o => o.kind === 'CAREER_SHARE' && BigInt(o.remainingCents) > 0n)) {
    await data(command(finance, 'finance.obligation.payment.record', {
      context: workspace.nine, showId, obligationKind: 'CAREER_SHARE', obligationKey: share.key,
      creditorPersonId: share.creditorPersonId, amount: toMoneyBr(share.remainingCents),
      date: '2026-12-17', recipientName: share.creditorName,
    }));
  }

  // Fecha v1 e gera PDF do Artista
  const closed = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId }));
  assert(closed.artistDocumentId, 'Fechamento v1 gera PDF privado do Artista');

  // Artista recebe notificação do demonstrativo fechado e consegue baixar o PDF!
  const artNotifs = await data(get('notifications', artistUser));
  assert(artNotifs.items.some(i => i.title.includes('Demonstrativo fechado v1') && i.href === `/api/foundation/documents/${closed.artistDocumentId}`),
    'Artista recebe notificação com link ao demonstrativo fechado PDF');
  const pdfRes = await fetch(requestOrigin + '/api/foundation/documents/' + closed.artistDocumentId, { headers: { cookie: artistUser } });
  assert.equal(pdfRes.status, 200);
  const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

  // Relatórios refletem fechamento v1 com paridade (sem Pix!)
  const repAdmin = await data(get('reports?view=admin&scope=all&period=all&tab=overview', admin));
  assert(repAdmin.metrics.closedShows.entries.some(e => e.showId === showId), 'Show fechado reflete em Relatórios');
  assert(!JSON.stringify(repAdmin).includes('van-e75@example.invalid'), 'Relatórios nunca vaza destino Pix/e-mail de fornecedor');
});

test('E7.5 V96 Checkpoint A · UX90-01/02/03/05/13/16: pendência sem atribuição, escopo explícito, custódia separada, pós-fechamento e conta inativa', async () => {
  // UX90-13: conta inativa bloqueada no login (401)
  const inactiveRes = await post('login', { email: 'inativa@nine.example', password });
  assert.equal(inactiveRes.status, 401, 'Conta inativa deve falhar com 401');

  const admin = await login('admin');
  await data(command(admin, 'context', { teamId: null }));
  const seller = await login('vendedor');
  const manager = await login('gestao');
  const finance = await login('financeiro');
  const elisa = await login('segunda');
  await data(command(elisa, 'context', { teamId: workspace.nine }));
  const bianca = await login('producao');
  const ext = await login('externo');
  await data(command(ext, 'context', { teamId: workspace.external }));

  const tag = randomUUID().slice(0, 5);

  // UX90-01: show confirmado com responsabilidades UNASSIGNED gera alerta para ADMIN/Gestão e aparece no painel pendente do ADMIN em /financeiro, sem vazar para Vendedor nem ampliar ACL
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    installments: [{ amount: '3000,00', dueDate: '2026-12-20' }],
    shows: [{
      artistId: artist.nine,
      title: 'V96ChA ' + tag,
      venueId: venue.common,
      commercialDate: '2027-09-12',
      clockTime: '21:00',
      pricingComposition: 'FEE',
      fee: '3000,00',
    }],
  }));
  const deal = await data(get('deals/' + created.id, seller));
  const showId = deal.shows[0].id;
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: deal.id, dealRevision: deal.revision,
    requestId: 'v96cha-sig-' + tag, showIds: [showId], amount: '500,00', paidAt: '2026-12-10',
  }));

  // Vendedor NÃO vê alerta de responsabilidade nem acessa Financeiro
  const sellerNotifs = await data(get('notifications?filter=pending', seller));
  assert(!sellerNotifs.items.some(i => i.eventKey.startsWith(`responsibility.pending:${showId}:`)),
    'UX90-01: vendedor não recebe pendência administrativa de atribuição');
  assert.equal((await get('finance/' + showId, finance)).status, 404,
    'UX90-01: ACL permanece restrita enquanto Financeiro estiver UNASSIGNED');

  // ADMIN e Gestão recebem notificação acionável e ADMIN vê em pendingResponsibility do /financeiro
  const [adminNotifs, mgrNotifs, adminFinList] = await Promise.all([
    data(get('notifications?filter=pending', admin)),
    data(get('notifications?filter=pending', manager)),
    data(get('finance', admin)),
  ]);
  assert(adminNotifs.items.some(i => i.eventKey.startsWith(`responsibility.pending:${showId}:`)),
    'UX90-01: ADMIN recebe alerta de responsabilidade pendente');
  assert(mgrNotifs.items.some(i => i.eventKey.startsWith(`responsibility.pending:${showId}:`)),
    'UX90-01: Gestão autorizada recebe alerta de responsabilidade pendente');
  assert(adminFinList.pendingResponsibility.some(p => p.id === showId),
    'UX90-01: ADMIN enxerga show pendente de definição financeira em /financeiro');

  // UX90-02: produtora Bianca (escopo vazio) vê hasEmptyRoleScope=true e NÃO acessa shows não vinculados
  const biancaProdList = await data(get('production', bianca));
  assert.equal(biancaProdList.hasEmptyRoleScope, true);
  assert.equal(biancaProdList.items.length, 0);

  // Atribui Produção (Elisa) e Financeiro (Nine) -> pendência desaparece!
  const dealAdm = await data(get('deals/' + deal.id, admin));
  await data(command(admin, 'production.assign', {
    context: null, showId, showRevision: dealAdm.shows[0].revision,
    productionMode: 'INTERNAL', productionTeamId: workspace.nine, productionResponsiblePersonId: key(102),
    financeMode: 'INTERNAL', financeTeamId: workspace.nine,
  }));
  const adminFinListAfter = await data(get('finance', admin));
  assert(!adminFinListAfter.pendingResponsibility.some(p => p.id === showId),
    'UX90-01: após atribuição, show sai de pendingResponsibility');

  // UX90-16: parcela vencida/próxima tem valor e vencimento na notificação autenticada, sem vazar valores no safeEmailSummary
  const finNotifs = await data(get('notifications', finance));
  const instNotif = finNotifs.items.find(i => i.href === `/financeiro/${showId}` && i.category === 'finance' && i.eventKey.startsWith('installment:'));
  if (instNotif) {
    assert(instNotif.summary.includes('R$'), 'UX90-16: resumo autenticado inclui valor da parcela');
    assert(!instNotif.safeEmailSummary.includes('R$'), 'UX90-16: resumo de e-mail mock não vaza valor');
  }

  // UX90-03: Recebido de contratantes (R$ 500) separado de repasse enviado (R$ 4.500) e custódia (-R$ 4.000)
  const finDet0 = await data(get('finance/' + showId, finance));
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId, evidenceId: finDet0.signals[0].evidenceId, status: 'CONFIRMED',
    book: 'INTERNAL', holderIsNineOrg: true, date: '2026-12-10',
  }));
  // Transfere responsabilidade financeira para equipe externa (cenário real de passagem entre livros)
  const dealBeforeTransfer = await data(get('deals/' + deal.id, admin));
  await data(command(admin, 'production.assign', {
    context: null, showId, showRevision: dealBeforeTransfer.shows[0].revision,
    financeMode: 'EXTERNAL', financeTeamId: workspace.external,
  }));
  await data(command(admin, 'finance.transfer.save', {
    context: null, showId, requestId: 'v96-trf-' + tag,
    fromTeamId: workspace.nine, toTeamId: workspace.external, targetShowId: showId,
    amount: '4500,00', date: '2026-12-11', holderIsNineOrg: false, note: 'Repasse de teste UX90-03',
  }));
  const ciroList = await data(get('finance', finance));
  const ciroRow = ciroList.items.find(i => i.id === showId);
  assert(ciroRow, 'Show deve aparecer na lista financeira de Ciro (livro histórico Nine)');
  assert.equal(ciroRow.receivedCents, '50000', 'UX90-03: Recebido de contratantes permanece +R$ 500,00');
  assert.equal(ciroRow.transfersOutCents, '450000', 'UX90-03: Repasse enviado aparece separado como R$ 4.500,00');
  assert.equal(ciroRow.custodyCents, '-400000', 'UX90-03: Custódia líquida preserva exatamente -R$ 4.000,00');

  // E no lado da equipe externa receptora: Recebido de contratantes = R$ 0, Repasse recebido = R$ 4.500, Custódia = R$ 4.500
  await data(command(admin, 'context', { teamId: workspace.external }));
  try {
    const extList = await data(get('finance', admin));
    const extRow = extList.items.find(i => i.id === showId);
    assert(extRow, 'Show deve aparecer no livro da equipe externa receptora');
    assert.equal(extRow.receivedCents, '0', 'UX90-03: Recebido direto de contratante no livro receptor é R$ 0,00');
    assert.equal(extRow.transfersInCents, '450000', 'UX90-03: Repasse recebido aparece separado como R$ 4.500,00');
    assert.equal(extRow.custodyCents, '450000', 'UX90-03: Custódia líquida no receptor é +R$ 4.500,00');
  } finally {
    await data(command(admin, 'context', { teamId: null }));
  }

  // UX90-05 pós-fechamento: se o show já estiver fechado, produtora recebe 409 ao tentar alterar custos!
  // (Estorna repasse de teste via recebimento restante + liquidação para fechar v1 ou testa diretamente em show já fechado)
  // Criamos um show limpo para provar bloqueio 409 pós-fechamento para PRODUCER
  const c2 = await data(command(seller, 'deal.create', {
    context: workspace.nine, teamId: workspace.nine, clientId: client.seller, priceMode: 'INDIVIDUAL',
    shows: [{ artistId: artist.nine, title: 'V96Lock ' + tag, venueId: venue.common, commercialDate: '2027-09-20', clockTime: '21:00', pricingComposition: 'FEE', fee: '1000,00' }],
  }));
  const d2 = await data(get('deals/' + c2.id, seller));
  const s2 = d2.shows[0].id;
  await data(command(seller, 'evidence.signal.record', {
    context: workspace.nine, dealId: d2.id, dealRevision: d2.revision,
    requestId: 'v96l-sig-' + tag, showIds: [s2], amount: '1000,00', paidAt: '2026-12-10',
  }));
  const d2Adm = await data(get('deals/' + d2.id, admin));
  await data(command(admin, 'production.assign', {
    context: null, showId: s2, showRevision: d2Adm.shows[0].revision,
    productionMode: 'INTERNAL', productionTeamId: workspace.nine, productionResponsiblePersonId: key(102),
    financeMode: 'INTERNAL', financeTeamId: workspace.nine,
  }));
  const f2 = await data(get('finance/' + s2, finance));
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId: s2, evidenceId: f2.signals[0].evidenceId, status: 'CONFIRMED',
    book: 'INTERNAL', holderIsNineOrg: true, date: '2026-12-10',
  }));
  await data(command(elisa, 'production.deliver', { context: workspace.nine, showId: s2 }));
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId: s2, compositionMode: 'FEE', feePercent: '0', commissionPercent: '0',
  }));
  const f2b = await data(get('finance/' + s2, finance));
  for (const share of f2b.obligations.filter(o => BigInt(o.remainingCents) > 0n)) {
    const v = BigInt(share.remainingCents);
    await data(command(finance, 'finance.obligation.payment.record', {
      context: workspace.nine, showId: s2, obligationKind: share.kind, obligationKey: share.key,
      creditorPersonId: share.creditorPersonId, amount: `${v / 100n},${String(v % 100n).padStart(2, '0')}`,
      date: '2026-12-12', recipientName: share.creditorName,
    }));
  }
  await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: s2 }));
  // Produtora bloqueada (409) após fechamento financeiro v1!
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId: s2, area: 'producao', kind: 'EXPENSE',
    description: 'Bloqueada após fechamento', amount: '50,00',
  }), 409);
  // Mesmo após revisão v2 aberta, produtora continua bloqueada (apenas Financeiro/ADMIN editam na revisão pós-fechamento)
  await data(command(finance, 'finance.show.review.open', {
    context: workspace.nine, showId: s2, reason: 'Revisão de teste V96',
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId: s2, area: 'producao', kind: 'EXPENSE',
    description: 'Bloqueada em revisão v2', amount: '50,00',
  }), 409);
});
