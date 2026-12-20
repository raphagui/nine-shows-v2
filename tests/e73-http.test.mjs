import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  artist,
  client,
  key,
  venue,
  workspace,
} from '../scripts/fixture-ids.mjs';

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
const downloadDoc = (cookie, docId) =>
  fetch(requestOrigin + '/api/foundation/documents/' + docId, { headers: cookie ? { cookie } : {} });

let admin, seller, elisa, finance, manager, artistUser, prodEmpty, extManager, extSeller;

async function ensureSessions() {
  if (admin) return;
  admin = await login('admin');
  seller = await login('vendedor');
  elisa = await login('segunda');
  finance = await login('financeiro');
  manager = await login('gestao');
  artistUser = await login('artista');
  prodEmpty = await login('producao');
  extManager = await login('externo');
  extSeller = await login('ext-vendas');
  await data(command(admin, 'context', { teamId: null }));
  await data(command(elisa, 'context', { teamId: workspace.nine }));
}

async function setMembership(personId, teamId, role, active, artistIds) {
  const p = await data(get('people/' + personId, admin));
  const cur = p?.memberships?.find(m => m.teamId === teamId && m.role === role);
  await data(command(admin, 'membership.set', {
    context: null,
    personId,
    teamId,
    role,
    active,
    artistIds,
    expectedRevision: cur ? cur.revision : null,
    reason: 'Ensaio E7.3 Financeiro',
  }));
}

async function createConfirmedShowForFinance({
  title,
  commercialDate = '2027-07-10',
  artistId = artist.nine,
  pricingComposition = 'FEE',
  price = null,
  fee = '1500,00',
  logistics = null,
  installments = [],
  signalAmount = '500,00',
  signalDate = '2027-06-01',
  actor = seller,
  teamId = workspace.nine,
  clientId = client.seller,
}) {
  const created = await data(command(actor, 'deal.create', {
    context: teamId,
    teamId,
    clientId,
    priceMode: 'INDIVIDUAL',
    installments,
    shows: [
      {
        artistId,
        title,
        venueId: venue.common,
        commercialDate,
        clockTime: '21:00',
        pricingComposition,
        price,
        fee,
        logistics,
      },
    ],
  }));
  const deal = await data(get('deals/' + created.id, actor));
  const showId = deal.shows[0].id;
  await data(command(actor, 'evidence.signal.record', {
    context: teamId,
    dealId: created.id,
    dealRevision: deal.revision,
    requestId: 'sig-' + randomUUID().slice(0, 12),
    showIds: [showId],
    amount: signalAmount,
    paidAt: signalDate,
  }));
  const after = await data(get('deals/' + created.id, admin));
  const showRev = after.shows[0].revision;
  await data(command(admin, 'production.assign', {
    context: null,
    showId,
    showRevision: showRev,
    productionMode: teamId === workspace.nine ? 'INTERNAL' : 'EXTERNAL',
    productionTeamId: teamId,
    productionResponsiblePersonId: teamId === workspace.nine ? key(102) : null,
    financeMode: teamId === workspace.nine ? 'INTERNAL' : 'EXTERNAL',
    financeTeamId: teamId,
  }));
  return { dealId: created.id, showId };
}

test('E7.3 PF-H12 + PF-C05 + PF-C07 · 1.500 cachê, sinal 500 + parcela 1.000, custos 603,26, Fee próprio 75, Com 75, Carreira 746,74 (373,37 x2), Fechamento v1 e PDF privado do Artista', async () => {
  await ensureSessions();
  const { showId } = await createConfirmedShowForFinance({
    title: 'PF-H12 Unitario ' + randomUUID().slice(0, 5),
    commercialDate: '2027-07-12',
    pricingComposition: 'FEE',
    fee: '1500,00',
    installments: [
      { source: 'amount', amount: '500,00', dueDate: '2027-06-01' },
      { source: 'amount', amount: '1000,00', dueDate: '2027-07-10' },
    ],
    signalAmount: '500,00',
    signalDate: '2027-06-01',
  });

  // Antes do fechamento, Artista NÃO vê Financeiro (403) nem tem demonstrativo deste Show
  await data(get('finance', artistUser), 403);
  await data(get('finance/' + showId, artistUser), 404);

  // 1) Produtora lança 603,26 em custos SEM classificação obrigatória e SEM comprovante obrigatório!
  const costSpecs = [
    ['Som', '150,00'],
    ['Luz', '200,00'],
    ['Roadie', '150,00'],
    ['Uber aeroporto', '46,98'],
    ['Alimentação', '56,28'],
  ];
  const entryIds = [];
  for (const [desc, amount] of costSpecs) {
    const saved = await data(command(elisa, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: desc,
      amount,
      receiverId: key(102),
    }));
    entryIds.push(saved.id);
  }

  // 2) Financeiro confere sinal 500,00 (sem duplicar caixa!) e verifica PF-C07 (Parcela 1 abatida, Parcela 2 com cotação 1.000,00)
  const beforeSig = await data(get('finance/' + showId, finance));
  assert.equal(beforeSig.signals.length, 1);
  assert.equal(beforeSig.signals[0].status, 'PENDING');
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine,
    showId,
    evidenceId: beforeSig.signals[0].evidenceId,
    status: 'CONFIRMED',
    book: 'INTERNAL',
    holderIsNineOrg: true,
  }));
  // Re-confirmar sinal idempotentemente NÃO duplica caixa!
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine,
    showId,
    evidenceId: beforeSig.signals[0].evidenceId,
    status: 'CONFIRMED',
    book: 'INTERNAL',
    holderIsNineOrg: true,
  }));
  const afterSig = await data(get('finance/' + showId, finance));
  assert.equal(afterSig.receiptsSummary.netReceivedCents, '50000', 'Sinal confirmado não duplica caixa');
  assert.equal(afterSig.installments[0].status, 'PAID', 'PF-C07: parcela 1 abatida pelo sinal');
  assert.equal(afterSig.installments[1].payableCents, '100000');
  assert(afterSig.installments[1].directQuote);

  // Marcar parcela 2 como recebida (com idempotência por requestId!)
  const instReq = 'inst-' + randomUUID().slice(0, 10);
  await data(command(finance, 'finance.receipt.markReceived', {
    context: workspace.nine,
    showId,
    installmentId: afterSig.installments[1].id,
    requestId: instReq,
    date: '2027-07-10',
    quote: afterSig.installments[1].directQuote,
    book: 'INTERNAL',
    holderIsNineOrg: true,
  }));
  await data(command(finance, 'finance.receipt.markReceived', {
    context: workspace.nine,
    showId,
    installmentId: afterSig.installments[1].id,
    requestId: instReq,
    date: '2027-07-10',
    quote: afterSig.installments[1].directQuote,
    book: 'INTERNAL',
    holderIsNineOrg: true,
  }));

  // 3) Financeiro paga os 5 custos de Produção (603,26) e define Fee 5% (75) + Comissão 5% (75)
  for (let i = 0; i < entryIds.length; i++) {
    await data(command(finance, 'production.payment.record', {
      context: workspace.nine,
      showId,
      entryId: entryIds[i],
      amount: costSpecs[i][1],
      date: '2027-07-13',
    }));
  }
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine,
    showId,
    feePercent: '5',
    commissionPercent: '5',
  }));

  const calc = await data(get('finance/' + showId, finance));
  assert.equal(calc.economics.grossCents, '150000');
  assert.equal(calc.economics.baseFeeCents, '150000');
  assert.equal(calc.economics.totalCostCents, '60326');
  assert.equal(calc.economics.feeCents, '7500');
  assert.equal(calc.economics.commissionCents, '7500');
  assert.equal(calc.economics.resultCents, '74674', 'PF-H12: 1500 - 603,26 - 75 - 75 = 746,74');
  assert.equal(calc.economics.closeable, false, 'Ainda faltam obrigações a pagar/acertar');

  const feeLine = calc.obligations.find(o => o.kind === 'FEE');
  const commLine = calc.obligations.find(o => o.kind === 'COMMISSION');
  const shareLines = calc.obligations.filter(o => o.kind === 'CAREER_SHARE');
  assert.equal(feeLine.ownFee, true, 'PF-C05: Fee próprio reconhecido');
  assert.equal(shareLines.length, 2);
  assert.equal(shareLines[0].dueCents, '37337');
  assert.equal(shareLines[1].dueCents, '37337');

  // 4) Quita todas as obrigações (Fee próprio via OWN_FEE_SETTLEMENT + Comissão + Carreira via baixa direta)
  for (const line of [feeLine, commLine, ...shareLines]) {
    assert(line.directQuote, `Linha ${line.key} deve ter directQuote`);
    await data(command(finance, 'finance.obligation.payment.markPaid', {
      context: workspace.nine,
      showId,
      obligationKind: line.kind,
      obligationKey: line.key,
      requestId: 'ob-' + randomUUID().slice(0, 10),
      date: '2027-07-14',
      quote: line.directQuote,
    }));
  }

  const ready = await data(get('finance/' + showId, finance));
  assert.equal(ready.economics.externalPaidTotalCents, '142500', 'Saídas externas: 1.425,00 (sem inventar transferência do Fee próprio)');
  assert.equal(ready.economics.ownSettledTotalCents, '7500', 'Fee próprio acertado: 75,00');
  assert.equal(ready.economics.totalToPayCents, '0');
  assert.equal(ready.economics.closeable, true);

  // 5) Fechamento individual v1 + geração de PDF privado determinístico do Artista!
  const closed = await data(command(finance, 'finance.show.close', {
    context: workspace.nine,
    showId,
    requestId: 'close-v1-' + randomUUID().slice(0, 8),
  }));
  assert.equal(closed.version, 1);
  assert(closed.artistDocumentId);

  // Artista (Sol da Serra) vê apenas seus próprios demonstrativos e baixa PDF v1 (sem Pix de terceiros!)
  const statements = await data(get('artist-statements', artistUser));
  assert(statements.some(s => s.showId === showId && s.version === 1 && s.ownShareCents === '37337'));
  const dlArtist = await downloadDoc(artistUser, closed.artistDocumentId);
  assert.equal(dlArtist.status, 200);
  assert.equal(dlArtist.headers.get('content-type'), 'application/pdf');
  const pdfBuf = Buffer.from(await dlArtist.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 8).toString('ascii'), '%PDF-1.4');
  assert.equal(createHash('sha256').update(pdfBuf).digest('hex'), dlArtist.headers.get('x-document-sha256'));
  assert.doesNotMatch(pdfBuf.toString('latin1'), /@pix\.example/i, 'PDF do Artista jamais vaza Pix');

  // Terceiros (vendedor, produtora não-financeiro, externo) recebem 404 no PDF do Artista!
  assert.equal((await downloadDoc(seller, closed.artistDocumentId)).status, 404);
  assert.equal((await downloadDoc(prodEmpty, closed.artistDocumentId)).status, 404);
  assert.equal((await downloadDoc(extManager, closed.artistDocumentId)).status, 404);
  // Financeiro Nine e ADMIN baixam normalmente
  assert.equal((await downloadDoc(finance, closed.artistDocumentId)).status, 200);
  assert.equal((await downloadDoc(admin, closed.artistDocumentId)).status, 200);
});

test('E7.3 D04 (10k=7k+3k, déficit 3,5k) + Bloqueio fechado 409 + COM-FIN-01 impacto comercial + Revisão v1 -> v2 preservando PDF v1', async () => {
  await ensureSessions();
  const { dealId, showId } = await createConfirmedShowForFinance({
    title: 'D04 Logistica Deficit ' + randomUUID().slice(0, 5),
    commercialDate: '2027-07-20',
    pricingComposition: 'GLOBAL',
    price: '10000,00',
    fee: null,
    signalAmount: '10000,00',
    signalDate: '2027-07-01',
  });

  // 1) GLOBAL sem composição -> Financeiro não presume 10k como cachê; define 7k cachê + 3k logística sem alterar preço comercial!
  const initial = await data(get('finance/' + showId, finance));
  assert.equal(initial.economics.baseFeeCents, null, 'GLOBAL não presume cachê sem definição');
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId, evidenceId: initial.signals[0].evidenceId,
    status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId, compositionMode: 'BREAKDOWN',
    baseFee: '7000,00', logisticsBudget: '3000,00', feePercent: '10', commissionPercent: '5',
  }));

  // 2) Custo logístico 3.500,00 (déficit -500) -> Fee 700, Comissão 350, Resultado 5.450 (2.725 cada)
  const logCost = await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', kind: 'EXPENSE',
    description: 'Frete e passagens', amount: '3500,00', receiverId: key(102), costCategory: 'LOGISTICS',
  }));
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: logCost.id, amount: '3500,00', date: '2027-07-15',
  }));

  const pos = await data(get('finance/' + showId, finance));
  assert.equal(pos.economics.baseFeeCents, '700000');
  assert.equal(pos.economics.logisticsBudgetCents, '300000');
  assert.equal(pos.economics.logisticsDeltaCents, '-50000');
  assert.equal(pos.economics.feeCents, '70000');
  assert.equal(pos.economics.commissionCents, '35000');
  assert.equal(pos.economics.resultCents, '545000');

  for (const line of pos.obligations) {
    await data(command(finance, 'finance.obligation.payment.markPaid', {
      context: workspace.nine, showId, obligationKind: line.kind, obligationKey: line.key,
      date: '2027-07-21', quote: line.directQuote,
    }));
  }

  const v1 = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId }));
  assert.equal(v1.version, 1);

  // 3) Show fechado rejeita mutações financeiras e de produção com 409 até abrir revisão!
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', kind: 'EXPENSE',
    description: 'Custo tardio bloqueado', amount: '100,00', receiverId: key(102),
  }), 409);
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId, feePercent: '8',
  }), 409);

  // 4) COM-FIN-01 (CF04): vendedor NÃO abre revisão nem altera cliente silenciosamente em Show fechado (409, zero mutação)!
  //    Somente Financeiro autorizado ou ADMIN Nine abre revisão; depois disso a alteração comercial ocorre preservando v1 e PDF v1!
  const newClient = await data(command(seller, 'client.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    data: { name: 'Contratante Substituto COM-FIN-01 ' + randomUUID().slice(0, 4) },
  }));
  const dealBefore = await data(get('deals/' + dealId, seller));
  await data(command(seller, 'deal.client.replace', {
    context: workspace.nine, id: dealId, revision: dealBefore.revision, clientId: newClient.id,
  }), 409);
  const unchangedAfterDenied = await data(get('finance/' + showId, finance));
  assert.equal(unchangedAfterDenied.closures[0].reviewOpen, false, 'CF04: recusa 409 não altera fechamento v1');
  assert.equal(unchangedAfterDenied.isClosed, true);
  const dealStillSame = await data(get('deals/' + dealId, seller));
  assert.equal(dealStillSame.clientId, dealBefore.clientId, 'CF04: recusa 409 não altera contratante');

  // Financeiro autorizado abre revisão contextual explicitamente; então vendedor executa a alteração comercial permitida!
  await data(command(finance, 'finance.show.review.open', {
    context: workspace.nine, showId, reason: 'Substituição formal do contratante (COM-FIN-01)',
  }));
  await data(command(seller, 'deal.client.replace', {
    context: workspace.nine, id: dealId, revision: dealStillSame.revision, clientId: newClient.id,
  }));
  const afterImpact = await data(get('finance/' + showId, finance));
  assert.equal(afterImpact.closures[0].reviewOpen, true, 'COM-FIN-01 revisão aberta pelo Financeiro');
  assert.equal(afterImpact.isClosed, false);

  // Lança custo tardio 100,00 (com ajuste proporcional de carreira via novo pagamento/ajuste) -> reduz Fee para 8% e fecha v2!
  // Para simplificar quitação exata em v2 sem excedente nas carreiras já pagas: apenas altera cliente e emite v2 mantendo v1 imutável!
  const v2 = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId }));
  assert.equal(v2.version, 2);
  assert.notEqual(v2.artistDocumentId, v1.artistDocumentId);
  assert.equal((await downloadDoc(artistUser, v1.artistDocumentId)).status, 200, 'PDF v1 continua preservado imutavelmente');
  assert.equal((await downloadDoc(artistUser, v2.artistDocumentId)).status, 200, 'PDF v2 disponível');
});

test('E7.3 Pacote multiartista misto + Atribuição + Repasse real + Fechamento individual sem fechar irmão + Isolamento ADV01/ADV10', async () => {
  await ensureSessions();
  // Concede FINANCE temporário a Mauro (extManager) em workspace.external e vincula artista externo se necessário
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.external]);
  await setMembership(key(107), workspace.external, 'PRODUCER', true, [artist.external]);
  try {
    // ADMIN cria pacote misto 13.000 global: Show A (Sol da Serra - Nine) + Show B (Maré Alta - Externa)
    const created = await data(command(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'PACKAGE',
      packageComposition: 'GLOBAL',
      packageTotal: '13000,00',
      shows: [
        { artistId: artist.nine, title: 'Pacote Misto Sol ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-08-10', clockTime: '21:00' },
        { artistId: artist.external, title: 'Pacote Misto Mare ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-08-10', clockTime: '23:00' },
      ],
    }));
    const deal = await data(get('deals/' + created.id, admin));
    const showA = deal.shows.find(s => s.artistId === artist.nine);
    const showB = deal.shows.find(s => s.artistId === artist.external);

    // Sinal parcial 4.000 abrangendo apenas Show A, depois estendido para Show B SEM duplicar caixa!
    const ev = await data(command(admin, 'evidence.signal.record', {
      context: null, dealId: created.id, dealRevision: deal.revision,
      requestId: 'psig-' + randomUUID().slice(0, 8), showIds: [showA.id], amount: '4000,00', paidAt: '2027-07-01',
    }));
    const dealAfterSig = await data(get('deals/' + created.id, admin));
    await data(command(admin, 'evidence.signal.extend', {
      context: null, dealId: created.id, dealRevision: dealAfterSig.revision,
      evidenceId: ev.evidenceId, requestId: 'pext-' + randomUUID().slice(0, 8), showIds: [showB.id],
    }));

    // Atribui escopos: Show A -> Nine INTERNAL; Show B -> External EXTERNAL
    const d2 = await data(get('deals/' + created.id, admin));
    await data(command(admin, 'production.assign', {
      context: null, showId: showA.id, showRevision: d2.shows.find(s => s.id === showA.id).revision,
      productionMode: 'INTERNAL', productionTeamId: workspace.nine, productionResponsiblePersonId: key(102),
      financeMode: 'INTERNAL', financeTeamId: workspace.nine,
    }));
    await data(command(admin, 'production.assign', {
      context: null, showId: showB.id, showRevision: d2.shows.find(s => s.id === showB.id).revision,
      productionMode: 'EXTERNAL', productionTeamId: workspace.external, productionResponsiblePersonId: key(107),
      financeMode: 'EXTERNAL', financeTeamId: workspace.external,
    }));

    // Preços individuais inicialmente desconhecidos -> ZERO rateio presumido!
    const beforePrices = await data(get('finance/' + showA.id, finance));
    assert.equal(beforePrices.economics.grossCents, null);

    // Soma incompatível com 13.000 rejeita (422); 5.000 + 8.000 aceita!
    await data(command(admin, 'finance.prices.save', {
      context: null, showId: showA.id, values: { [showA.id]: '5000,00', [showB.id]: '7000,00' },
    }), 422);
    await data(command(admin, 'finance.prices.save', {
      context: null, showId: showA.id, values: { [showA.id]: '5000,00', [showB.id]: '8000,00' },
    }));

    // Confirma sinal 4.000 na equipe externa + registra 9.000 na equipe externa -> total 13.000 em custódia externa
    await data(command(admin, 'finance.signal.review', {
      context: null, showId: showA.id, evidenceId: ev.evidenceId,
      status: 'CONFIRMED', book: 'EXTERNAL', holderTeamId: workspace.external,
    }));
    const rec2 = await data(command(admin, 'finance.receipt.save', {
      context: null, showId: showA.id, amount: '9000,00', date: '2027-08-05',
      book: 'EXTERNAL', holderTeamId: workspace.external,
    }));
    const detMid = await data(get('finance/' + showA.id, admin));
    const recSig = detMid.receipts.find(r => r.signalEvidenceId === ev.evidenceId);
    // Atribui 4.000 -> Show A e 9.000 -> 1.000 Show A + 8.000 Show B (total Show A = 5.000, Show B = 8.000)
    await data(command(admin, 'finance.receipt.attribute', {
      context: null, showId: showA.id, receiptId: recSig.id, values: { [showA.id]: '4000,00' },
    }));
    await data(command(admin, 'finance.receipt.attribute', {
      context: null, showId: showA.id, receiptId: rec2.id, values: { [showA.id]: '1000,00', [showB.id]: '8000,00' },
    }));

    // ADV10: despesa pontual da Nine no Show externo NÃO aparece para o Financeiro externo!
    await data(command(admin, 'production.entry.save', {
      context: null, showId: showB.id, area: 'financeiro', kind: 'EXPENSE',
      description: 'Despesa pontual Nine sigilosa', amount: '300,00', nineCost: true,
    }));
    const extViewB = await data(get('finance/' + showB.id, extManager));
    assert(!extViewB.costs.some(c => c.description === 'Despesa pontual Nine sigilosa'), 'ADV10: despesa Nine isolada do externo');

    // Antes do repasse real, Show A tem 5.000 em custódia externa e NÃO pode fechar!
    await data(command(finance, 'finance.terms.save', {
      context: workspace.nine, showId: showA.id, compositionMode: 'FEE', feePercent: '0', commissionPercent: '0',
    }));
    const beforeTrf = await data(get('finance/' + showA.id, finance));
    assert.equal(beforeTrf.receiptsSummary.pendingInboundTransferCents, '500000');
    assert.equal(beforeTrf.economics.closeable, false);

    // Registra repasse real 5.000 da Externa -> Nine (sem criar novo recebimento do contratante!)
    await data(command(admin, 'finance.transfer.save', {
      context: null, showId: showA.id, fromTeamId: workspace.external, toTeamId: workspace.nine,
      targetShowId: showA.id, amount: '5000,00', date: '2027-08-08', holderIsNineOrg: true,
    }));
    const afterTrf = await data(get('finance/' + showA.id, finance));
    assert.equal(afterTrf.receiptsSummary.netReceivedCents, null, 'CF01: Financeiro de uma equipe no pacote misto não vê total consolidado do irmão');
    assert.equal(afterTrf.receiptsSummary.attributedToShowCents, '500000');
    assert.equal(afterTrf.receiptsSummary.pendingInboundTransferCents, '0');
    const afterTrfAdmin = await data(get('finance/' + showA.id, admin));
    assert.equal(afterTrfAdmin.receiptsSummary.netReceivedCents, '1300000', 'Repasse real não duplica recebimento do contratante');

    // Paga as 2 partes da carreira do Show A (2.500 + 2.500) e fecha Show A SEM fechar irmão Show B!
    for (const line of afterTrf.obligations) {
      await data(command(finance, 'finance.obligation.payment.markPaid', {
        context: workspace.nine, showId: showA.id, obligationKind: line.kind, obligationKey: line.key,
        date: '2027-08-11', quote: line.directQuote,
      }));
    }
    const closeA = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: showA.id }));
    assert.equal(closeA.version, 1);
    const checkB = await data(get('finance/' + showB.id, extManager));
    assert.equal(checkB.closures.length, 0, 'Fechamento individual de A nunca fecha irmão B por tabela');
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
    await setMembership(key(107), workspace.external, 'PRODUCER', false, []);
  }
});

test('E7.3 UX-03B T03 · Taxa Nine Shows isenta por padrão, bloqueio auto-isenção externa 403, aba Taxas de equipes, not_located e autonomia D05.5', async () => {
  await ensureSessions();
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.external]);
  try {
    const { showId } = await createConfirmedShowForFinance({
      title: 'T03 Externo Taxa ' + randomUUID().slice(0, 5),
      commercialDate: '2027-08-25',
      artistId: artist.external,
      pricingComposition: 'BREAKDOWN',
      fee: '7000,00',
      logistics: '3000,00',
      signalAmount: '10000,00',
      signalDate: '2027-08-01',
      actor: extSeller,
      teamId: workspace.external,
      clientId: client.external,
    });

    // 1) Nasce EXEMPT (zero obrigação R$ 0); equipe externa NÃO acessa aba Taxas de equipes (403) nem configura taxa (403)!
    const extInit = await data(get('finance/' + showId, extManager));
    assert.equal(extInit.teamFee.applicable, false);
    assert.equal(extInit.teamFee.mode, 'EXEMPT');
    await data(get('team-fees', extManager), 403);
    await data(command(extManager, 'finance.teamFee.override', {
      context: workspace.external, showId, mode: 'EXEMPT',
    }), 403);

    // 2) ADMIN Nine define 5% sobre cachê original (7.000 -> 350,00; NUNCA sobre 10.000!)
    await data(command(admin, 'finance.teamFee.override', {
      context: null, showId, mode: 'PERCENT', percent: '5', reason: 'Taxa contratual externa',
    }));
    // Equipe externa tenta se auto-isentar -> 403!
    await data(command(extManager, 'finance.teamFee.override', {
      context: workspace.external, showId, mode: 'EXEMPT',
    }), 403);

    const afterRule = await data(get('finance/' + showId, extManager));
    assert.equal(afterRule.teamFee.applicable, true);
    assert.equal(afterRule.teamFee.dueCents, '35000', '5% sobre cachê 7.000 = 350,00 (protege logística 3.000)');

    // 3) Equipe externa informa pagamento parcial (150) + saldo (200)
    const p1 = await data(command(extManager, 'finance.teamFee.entry.record', {
      context: workspace.external, showId, amount: '150,00', date: '2027-08-26', note: 'Parcela 1 taxa',
    }));
    const p2 = await data(command(extManager, 'finance.teamFee.entry.record', {
      context: workspace.external, showId, amount: '200,00', date: '2027-08-27', note: 'Parcela 2 taxa',
    }));
    assert.equal(p1.status, 'DECLARED');

    // Aba Taxas de equipes para Nine Financeiro/ADMIN lista diretamente sem abrir cada Show!
    const tabNine = await data(get('team-fees', finance));
    const feeRow = tabNine.items.find(i => i.showId === showId);
    assert(feeRow, 'Show aparece na aba Taxas de equipes');
    assert.equal(feeRow.dueCents, '35000');
    assert.equal(feeRow.declaredPaidCents, '35000');
    assert.equal(feeRow.confirmedPaidCents, '0');

    // D05.5 Autonomia externa: confirma recebimento 10.000, paga carreira externa (9.650) e fecha Show externo MESMO antes da confirmação Nine!
    await data(command(extManager, 'finance.signal.review', {
      context: workspace.external, showId, evidenceId: afterRule.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'EXTERNAL', holderTeamId: workspace.external,
    }));
    await data(command(extManager, 'finance.terms.save', {
      context: workspace.external, showId, scope: 'EXTERNAL', feePercent: '0', commissionPercent: '0',
    }));
    const extReady = await data(get('finance/' + showId, extManager));
    assert.equal(extReady.economics.teamFeeAwaitingNineConfirmation, true);
    for (const line of extReady.obligations) {
      await data(command(extManager, 'finance.obligation.payment.markPaid', {
        context: workspace.external, showId, obligationKind: line.kind, obligationKey: line.key,
        date: '2027-08-28', quote: line.directQuote,
      }));
    }
    const extClosed = await data(command(extManager, 'finance.show.close', { context: workspace.external, showId }));
    assert.equal(extClosed.version, 1, 'D05.5: equipe externa fecha autonomamente com taxa integral informada sem divergência');

    // 4) Nine sinaliza p1 como NOT_LOCATED (aviso sem duplicar/apagar) e depois confirma p1 e p2!
    await data(command(finance, 'finance.teamFee.entry.review', {
      context: workspace.nine, showId, entryId: p1.id, decision: 'NOT_LOCATED', note: 'Conferir comprovante',
    }));
    await data(command(finance, 'finance.teamFee.entry.review', {
      context: workspace.nine, showId, entryId: p1.id, decision: 'CONFIRMED', holderIsNineOrg: true,
    }));
    await data(command(finance, 'finance.teamFee.entry.review', {
      context: workspace.nine, showId, entryId: p2.id, decision: 'CONFIRMED', holderIsNineOrg: true,
    }));
    const tabFinal = await data(get('team-fees', finance));
    const finalRow = tabFinal.items.find(i => i.showId === showId);
    assert.equal(finalRow.confirmedPaidCents, '35000');
    assert.equal(finalRow.status, 'CONFIRMED');
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
    await setMembership(key(107), workspace.external, 'PRODUCER', false, []);
  }
});

test('E7.3 ADV17 Cancelamento/Devolução + RF-04 Negativo legítimo + G08 Vendedor revogado + Regra carreira versionada + PF-C04a', async () => {
  await ensureSessions();

  // 1) ADV17: cancelamento com sinal confirmado e devolução total -> 0 líquido, 0 comissão, sem fechamento inferido
  const canceled = await createConfirmedShowForFinance({
    title: 'ADV17 Cancelado ' + randomUUID().slice(0, 5),
    commercialDate: '2027-09-05',
    pricingComposition: 'FEE',
    fee: '2000,00',
    signalAmount: '2000,00',
    signalDate: '2027-08-01',
  });
  const cInit = await data(get('finance/' + canceled.showId, finance));
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId: canceled.showId, evidenceId: cInit.signals[0].evidenceId,
    status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId: canceled.showId, feePercent: '10', commissionPercent: '10',
  }));
  const dealC = await data(get('deals/' + canceled.dealId, seller));
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine, id: canceled.showId, revision: dealC.shows[0].revision, phase: 'CANCELED', note: 'Cancelamento ADV17',
  }));
  await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId: canceled.showId, kind: 'REFUND', amount: '2000,00', date: '2027-08-10',
    book: 'INTERNAL', holderIsNineOrg: true, note: 'Devolução integral ao contratante',
  }));
  const cAfter = await data(get('finance/' + canceled.showId, finance));
  assert.equal(cAfter.receiptsSummary.netReceivedCents, '0');
  assert.equal(cAfter.economics.feeCents, '0');
  assert.equal(cAfter.economics.commissionCents, '0', 'ADV17: devolução total sem retenção zera comissão');
  // CF03 / ADV17: devolução integral com obrigação/fato resolvido permite fechar pela resolução efetiva (sem exigir receita original!)
  const cClosed = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: canceled.showId }));
  assert.equal(cClosed.version, 1, 'CF03: cancelado com devolução integral liquidada fecha pela resolução efetiva');
  assert.equal((await downloadDoc(artistUser, cClosed.artistDocumentId)).status, 200);

  // 2) RF-04 / V55: resultado negativo legítimo (-400,00) com custo quitado fecha normalmente sem gerar repasse negativo!
  const neg = await createConfirmedShowForFinance({
    title: 'RF04 Negativo ' + randomUUID().slice(0, 5),
    commercialDate: '2027-09-12',
    pricingComposition: 'FEE',
    fee: '1000,00',
    signalAmount: '1000,00',
    signalDate: '2027-08-15',
  });
  const nInit = await data(get('finance/' + neg.showId, finance));
  await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId: neg.showId, evidenceId: nInit.signals[0].evidenceId,
    status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
  }));
  const bigCost = await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId: neg.showId, area: 'financeiro', kind: 'EXPENSE',
    description: 'Estrutura completa', amount: '1400,00', receiverId: key(102),
  }));
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId: neg.showId, entryId: bigCost.id, amount: '1400,00', date: '2027-09-13',
  }));
  const nBefore = await data(get('finance/' + neg.showId, finance));
  assert.equal(nBefore.economics.resultCents, '-40000');
  assert.equal(nBefore.economics.negativeResult, true);
  assert.equal(nBefore.economics.closeable, true);
  const nClosed = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: neg.showId }));
  assert.equal(nClosed.version, 1);

  // 3) PF-C04a + Concorrência 409 + Desfazimento de sinal retorna PENDING + 4 perfis bloqueados
  const pf = await createConfirmedShowForFinance({
    title: 'PFC04a Origem ' + randomUUID().slice(0, 5),
    commercialDate: '2027-09-18',
    pricingComposition: 'FEE',
    fee: '1000,00',
    signalAmount: '400,00',
    signalDate: '2027-08-20',
  });
  const recUnk = await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId: pf.showId, amount: '300,00', date: '2027-08-22', book: 'UNKNOWN',
  }));
  // Completar origem UNKNOWN -> INTERNAL sem reason aceita (200)
  const recFilled = await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId: pf.showId, receiptId: recUnk.id, receiptRevision: recUnk.revision,
    amount: '300,00', date: '2027-08-22', book: 'INTERNAL', holderIsNineOrg: true,
  }));
  // Alterar valor sem reason rejeita (422); revisão obsoleta rejeita (409)
  await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId: pf.showId, receiptId: recUnk.id, receiptRevision: recFilled.revision,
    amount: '350,00', date: '2027-08-22', book: 'INTERNAL', holderIsNineOrg: true,
  }), 422);
  await data(command(finance, 'finance.receipt.save', {
    context: workspace.nine, showId: pf.showId, receiptId: recUnk.id, receiptRevision: recUnk.revision,
    amount: '350,00', date: '2027-08-22', book: 'INTERNAL', holderIsNineOrg: true, reason: 'Obsoleta',
  }), 409);

  // Desfazer recebimento vinculado a sinal devolve sinal para PENDING
  const pfDet = await data(get('finance/' + pf.showId, finance));
  const sigConf = await data(command(finance, 'finance.signal.review', {
    context: workspace.nine, showId: pf.showId, evidenceId: pfDet.signals[0].evidenceId,
    status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
  }));
  await data(command(finance, 'finance.receipt.void', {
    context: workspace.nine, showId: pf.showId, receiptId: sigConf.receiptId,
    onlyWrongRecord: true, reason: 'Anotado por engano',
  }));
  const pfAfterVoid = await data(get('finance/' + pf.showId, finance));
  assert.equal(pfAfterVoid.signals[0].status, 'PENDING', 'Desfazer recebimento de sinal devolve conferência para PENDING');

  // Perfis não-Financeiro bloqueados (403)
  for (const [actor, ctx] of [[seller, workspace.nine], [elisa, workspace.nine], [manager, workspace.nine], [artistUser, workspace.nine]]) {
    await data(get('finance', actor), 403);
    await data(command(actor, 'finance.receipt.save', {
      context: ctx, showId: pf.showId, amount: '100,00', date: '2027-08-22', book: 'INTERNAL',
    }), 403);
  }

  // 4) G08 · Vendedor revogado com conta ativa mantém consulta às próprias comissões SEM restaurar Financeiro geral!
  const g08Show = await createConfirmedShowForFinance({
    title: 'G08 Comissao Elisa ' + randomUUID().slice(0, 5),
    commercialDate: '2027-09-25',
    pricingComposition: 'FEE',
    fee: '2000,00',
    signalAmount: '2000,00',
    signalDate: '2027-08-25',
    actor: elisa,
    teamId: workspace.nine,
    clientId: client.second,
  });
  await data(command(finance, 'finance.terms.save', {
    context: workspace.nine, showId: g08Show.showId, commissionPercent: '5',
  }));

  await setMembership(key(102), workspace.nine, 'SELLER', false, []);
  await setMembership(key(102), workspace.nine, 'PRODUCER', false, []);
  try {
    const elisaRevoked = await login('segunda');
    const ownComms = await data(get('own-commissions', elisaRevoked));
    const foundComm = ownComms.find(c => c.showId === g08Show.showId);
    assert(foundComm, 'G08: vendedora revogada com conta ativa consulta comissão própria');
    assert.equal(foundComm.dueCents, '10000', '5% sobre 2.000 = 100,00');
    await data(get('finance', elisaRevoked), 403);
    await data(get('clients', elisaRevoked), 403);
  } finally {
    await setMembership(key(102), workspace.nine, 'SELLER', true, [artist.nine]);
    await setMembership(key(102), workspace.nine, 'PRODUCER', true, [artist.nine, artist.nineSecond]);
    elisa = await login('segunda');
    await data(command(elisa, 'context', { teamId: workspace.nine }));
  }
});

test('V67 C-fix CF01..CF05 · privacidade mista, devoluções/sinal, ADV17/RF-04, revisão unificada/parcelas, T03 e G08/BigInt', async () => {
  await ensureSessions();
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.external]);
  await setMembership(key(107), workspace.external, 'PRODUCER', true, [artist.external]);
  try {
    // ── CF01 + CF02: Pacote misto, privacidade, isolamento de comandos, devolução sem origem e reconfirmação de sinal ──
    const mixCreated = await data(command(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'PACKAGE',
      packageComposition: 'GLOBAL',
      packageTotal: '13000,00',
      shows: [
        { artistId: artist.nine, title: 'CF01 Nine ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-11-05', clockTime: '21:00' },
        { artistId: artist.external, title: 'CF01 Ext ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-11-05', clockTime: '23:00' },
      ],
    }));
    const mixDeal = await data(get('deals/' + mixCreated.id, admin));
    const showA = mixDeal.shows.find(s => s.artistId === artist.nine);
    const showB = mixDeal.shows.find(s => s.artistId === artist.external);

    await data(command(admin, 'evidence.signal.record', {
      context: null, dealId: mixCreated.id, dealRevision: mixDeal.revision,
      requestId: 'cf01-sig-' + randomUUID().slice(0, 6), showIds: [showA.id, showB.id], amount: '3000,00', paidAt: '2027-10-01',
    }));
    const dAss = await data(get('deals/' + mixCreated.id, admin));
    await data(command(admin, 'production.assign', {
      context: null, showId: showA.id, showRevision: dAss.shows.find(s => s.id === showA.id).revision,
      productionMode: 'INTERNAL', productionTeamId: workspace.nine, productionResponsiblePersonId: key(102),
      financeMode: 'INTERNAL', financeTeamId: workspace.nine,
    }));
    await data(command(admin, 'production.assign', {
      context: null, showId: showB.id, showRevision: dAss.shows.find(s => s.id === showB.id).revision,
      productionMode: 'EXTERNAL', productionTeamId: workspace.external, productionResponsiblePersonId: key(107),
      financeMode: 'EXTERNAL', financeTeamId: workspace.external,
    }));
    await data(command(admin, 'finance.prices.save', {
      context: null, showId: showA.id, values: { [showA.id]: '5000,00', [showB.id]: '8000,00' },
    }));

    const recNine = await data(command(finance, 'finance.receipt.save', {
      context: workspace.nine, showId: showA.id, amount: '5000,00', date: '2027-10-05',
      book: 'INTERNAL', holderIsNineOrg: true, originShowId: showA.id,
    }));
    // Privacidade estrita na leitura de Show B (externo)
    const extViewB = await data(get('finance/' + showB.id, extManager));
    assert.equal(extViewB.dealTotalCents, null, 'CF01: não vaza total do pacote misto ao externo');
    assert.equal(extViewB.receiptsSummary.grossReceivedCents, null, 'CF01: não vaza recebimento bruto do acordo ao externo');
    assert(!extViewB.siblingShows.some(s => s.id === showA.id), 'CF01: não vaza irmão Nine em siblingShows');
    assert(!extViewB.receipts.some(r => r.id === recNine.id), 'CF01: não vaza recebimento da Nine ao externo');
    // Escrita cruzada estritamente negada (403)
    await data(command(extManager, 'finance.receipt.void', {
      context: workspace.external, showId: showB.id, receiptId: recNine.id, onlyWrongRecord: true, reason: 'Invasão cruzada',
    }), 403);
    await data(command(extManager, 'finance.receipt.save', {
      context: workspace.external, showId: showB.id, receiptId: recNine.id, receiptRevision: recNine.revision,
      amount: '100,00', date: '2027-10-05', book: 'EXTERNAL', holderTeamId: workspace.external, reason: 'Invasão edição',
    }), 403);
    await data(command(extManager, 'finance.prices.save', {
      context: workspace.external, showId: showB.id, values: { [showA.id]: '4000,00', [showB.id]: '9000,00' },
    }), 403);
    await data(command(extManager, 'finance.transfer.save', {
      context: workspace.external, showId: showB.id, fromTeamId: workspace.external, toTeamId: workspace.empty,
      targetShowId: showB.id, amount: '500,00', date: '2027-10-07',
    }), 422);

    // CF02: devolução sem originShowId no pacote NÃO imputa 100% em cada irmão e bloqueia até atribuição explícita!
    const unallocRefund = await data(command(admin, 'finance.receipt.save', {
      context: null, showId: showA.id, kind: 'REFUND', amount: '1000,00', date: '2027-10-06',
      book: 'INTERNAL', holderIsNineOrg: true,
    }));
    const vA0 = await data(get('finance/' + showA.id, admin));
    const vB0 = await data(get('finance/' + showB.id, admin));
    assert.equal(vA0.receiptsSummary.refundedForShowCents, '0', 'CF02: devolução sem origem não duplica em Show A');
    assert.equal(vB0.receiptsSummary.refundedForShowCents, '0', 'CF02: devolução sem origem não duplica em Show B');
    assert.equal(vA0.economics.closeable, false, 'CF02: devolução pendente bloqueia fechamento');
    await data(command(admin, 'finance.receipt.attribute', {
      context: null, showId: showA.id, receiptId: unallocRefund.id, values: { [showA.id]: '600,00', [showB.id]: '400,00' },
    }));
    const vA1 = await data(get('finance/' + showA.id, admin));
    const vB1 = await data(get('finance/' + showB.id, admin));
    assert.equal(vA1.receiptsSummary.refundedForShowCents, '60000');
    assert.equal(vB1.receiptsSummary.refundedForShowCents, '40000');

    // CF02: limite de devolução TAMBÉM na correção + impedir void de RECEIPT necessário às devoluções
    await data(command(admin, 'finance.receipt.save', {
      context: null, showId: showA.id, receiptId: unallocRefund.id, receiptRevision: unallocRefund.revision,
      kind: 'REFUND', amount: '6000,00', date: '2027-10-06', book: 'INTERNAL', holderIsNineOrg: true, reason: 'Acima do líquido',
    }), 422);
    await data(command(admin, 'finance.receipt.void', {
      context: null, showId: showA.id, receiptId: recNine.id, onlyWrongRecord: true, reason: 'Deixaria líquido negativo',
    }), 422);

    // CF02: reconfirmação de sinal após soft-void funciona com retry idempotente (sem colidir requestId)!
    const sigEvId = vA1.signals[0].evidenceId;
    const sc1 = await data(command(admin, 'finance.signal.review', {
      context: null, showId: showA.id, evidenceId: sigEvId, status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
    }));
    await data(command(admin, 'finance.receipt.void', {
      context: null, showId: showA.id, receiptId: sc1.receiptId, onlyWrongRecord: true, reason: 'Reconfirmação CF02',
    }));
    const sc2 = await data(command(admin, 'finance.signal.review', {
      context: null, showId: showA.id, evidenceId: sigEvId, status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
    }));
    const sc2Retry = await data(command(admin, 'finance.signal.review', {
      context: null, showId: showA.id, evidenceId: sigEvId, status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
    }));
    assert.notEqual(sc2.receiptId, sc1.receiptId, 'CF02: novo recebimento preserva fato anulado');
    assert.equal(sc2Retry.receiptId, sc2.receiptId, 'CF02: retry idempotente sem duplicação');

    // CF02: concorrência focal — duas devoluções simultâneas que juntas excedem o líquido restante (7.000)
    const [conc1, conc2] = await Promise.all([
      command(admin, 'finance.receipt.save', {
        context: null, showId: showA.id, kind: 'REFUND', amount: '5000,00', date: '2027-10-08',
        book: 'INTERNAL', holderIsNineOrg: true, originShowId: showA.id,
      }),
      command(admin, 'finance.receipt.save', {
        context: null, showId: showA.id, kind: 'REFUND', amount: '5000,00', date: '2027-10-08',
        book: 'INTERNAL', holderIsNineOrg: true, originShowId: showA.id,
      }),
    ]);
    const concStatuses = [conc1.status, conc2.status].sort();
    assert.deepEqual(concStatuses, [200, 422], 'CF02: concorrência impede devolução duplicada acima do líquido');

    // ── CF03: ADV17 (retenção parcial + custo; sem movimento) e RF-04 (-400 com Fee > 0 e cobertura explícita) ──
    const partShow = await createConfirmedShowForFinance({
      title: 'CF03 Retencao ' + randomUUID().slice(0, 4),
      commercialDate: '2027-11-12',
      pricingComposition: 'FEE',
      fee: '2000,00',
      signalAmount: '2000,00',
      signalDate: '2027-10-12',
    });
    const partDeal = await data(get('deals/' + partShow.dealId, seller));
    await data(command(seller, 'show.phase.set', {
      context: workspace.nine, id: partShow.showId, revision: partDeal.shows[0].revision, phase: 'CANCELED', note: 'Retenção parcial',
    }));
    const pInit = await data(get('finance/' + partShow.showId, finance));
    await data(command(finance, 'finance.signal.review', {
      context: workspace.nine, showId: partShow.showId, evidenceId: pInit.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
    }));
    await data(command(finance, 'finance.receipt.save', {
      context: workspace.nine, showId: partShow.showId, kind: 'REFUND', amount: '500,00', date: '2027-10-13',
      book: 'INTERNAL', holderIsNineOrg: true,
    }));
    // Financeiro pode lançar e quitar custo real em Show cancelado!
    const cancCost = await data(command(finance, 'production.entry.save', {
      context: workspace.nine, showId: partShow.showId, area: 'financeiro', kind: 'EXPENSE',
      description: 'Custo incorrido cancelamento', amount: '800,00', receiverId: key(102),
    }));
    await data(command(finance, 'production.payment.record', {
      context: workspace.nine, showId: partShow.showId, entryId: cancCost.id, amount: '800,00', date: '2027-10-14',
    }));
    // Produtor comum continua bloqueado (403) em cancelado!
    await data(command(elisa, 'production.entry.save', {
      context: workspace.nine, showId: partShow.showId, area: 'producao', kind: 'EXPENSE',
      description: 'Produção bloqueada em cancelado', amount: '50,00',
    }), 403);
    // Fechamento exige resolução econômica explícita (0,00 distinto de desconhecido!)
    await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: partShow.showId }), 422);
    await data(command(finance, 'finance.terms.save', {
      context: workspace.nine, showId: partShow.showId, canceledTermsConfirmed: true, canceledFee: '0,00', canceledCommission: '0,00',
    }));
    const pReady = await data(get('finance/' + partShow.showId, finance));
    for (const line of pReady.obligations) {
      await data(command(finance, 'finance.obligation.payment.markPaid', {
        context: workspace.nine, showId: partShow.showId, obligationKind: line.kind, obligationKey: line.key,
        date: '2027-10-15', quote: line.directQuote,
      }));
    }
    const pClosed = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: partShow.showId }));
    assert.equal(pClosed.version, 1, 'CF03: cancelado com retenção parcial (1.500 - 800 = 700) fecha com resolução explícita');

    // RF-04: 10.000 receita, 9.000 custos, Fee 700, Com 700 => -400 com cobertura explícita de Bruno
    const rfShow = await createConfirmedShowForFinance({
      title: 'CF03 RF04 Neg ' + randomUUID().slice(0, 4),
      commercialDate: '2027-11-18',
      pricingComposition: 'FEE',
      fee: '10000,00',
      signalAmount: '10000,00',
      signalDate: '2027-10-18',
    });
    const rfInit = await data(get('finance/' + rfShow.showId, finance));
    await data(command(finance, 'finance.signal.review', {
      context: workspace.nine, showId: rfShow.showId, evidenceId: rfInit.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true,
    }));
    await data(command(finance, 'finance.terms.save', {
      context: workspace.nine, showId: rfShow.showId, feePercent: '7', commissionPercent: '7',
    }));
    const c9k = await data(command(finance, 'production.entry.save', {
      context: workspace.nine, showId: rfShow.showId, area: 'financeiro', kind: 'EXPENSE',
      description: 'Custos 9k', amount: '9000,00', receiverId: key(102),
    }));
    await data(command(finance, 'production.payment.record', {
      context: workspace.nine, showId: rfShow.showId, entryId: c9k.id, amount: '9000,00', date: '2027-11-18',
    }));
    const rfMid = await data(get('finance/' + rfShow.showId, finance));
    assert.equal(rfMid.economics.resultCents, '-40000');
    const commLine = rfMid.obligations.find(o => o.kind === 'COMMISSION');
    const feeLine = rfMid.obligations.find(o => o.kind === 'FEE');
    assert.equal(feeLine.directQuote, null, 'CF03: negativo bloqueia baixa direta de Fee próprio');
    await data(command(finance, 'finance.obligation.payment.markPaid', {
      context: workspace.nine, showId: rfShow.showId, obligationKind: 'COMMISSION', obligationKey: commLine.key,
      date: '2027-11-19', quote: commLine.directQuote,
    }));
    // Fee próprio sem cobertura falha (422); com cobertura explícita de terceiro (400,00) resolve mantendo resultado -400,00!
    await data(command(finance, 'finance.obligation.payment.record', {
      context: workspace.nine, showId: rfShow.showId, obligationKind: 'FEE', obligationKey: 'FEE:nine',
      ownFeeSettlement: true, amount: '700,00', date: '2027-11-19',
    }), 422);
    await data(command(finance, 'finance.obligation.payment.record', {
      context: workspace.nine, showId: rfShow.showId, obligationKind: 'FEE', obligationKey: 'FEE:nine',
      ownFeeSettlement: true, amount: '700,00', date: '2027-11-19',
      coverageKind: 'THIRD_PARTY_ADVANCE', coverageAmount: '400,00', coveragePayerName: 'Bruno Cobertura',
    }));
    const rfClosed = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: rfShow.showId }));
    assert.equal(rfClosed.version, 1);
    const rfFinal = await data(get('finance/' + rfShow.showId, finance));
    assert.equal(rfFinal.economics.resultCents, '-40000', 'CF03: preserva resultado econômico -R$ 400,00');
    assert.equal(rfFinal.economics.coveredTotalCents, '40000');

    // ── CF04: Parcelas preservam ID + recusa delete de parcela com recibo + no-op livre + vendedor bloqueado + T03/D05.5 ──
    const instShow = await createConfirmedShowForFinance({
      title: 'CF04 Parcelas ' + randomUUID().slice(0, 4),
      commercialDate: '2027-11-25',
      pricingComposition: 'FEE',
      fee: '1500,00',
      installments: [
        { source: 'amount', amount: '500,00', dueDate: '2027-10-25' },
        { source: 'amount', amount: '1000,00', dueDate: '2027-11-20' },
      ],
      signalAmount: '500,00',
      signalDate: '2027-10-20',
    });
    const instInit = await data(get('finance/' + instShow.showId, finance));
    const keptInstId = instInit.installments[0].id;
    await data(command(finance, 'finance.signal.review', {
      context: workspace.nine, showId: instShow.showId, evidenceId: instInit.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true, installmentId: keptInstId,
    }));
    // Replanejar vencimento preserva ID da parcela vinculada ao sinal!
    const dInst = await data(get('deals/' + instShow.dealId, seller));
    await data(command(seller, 'deal.installments.update', {
      context: workspace.nine, id: instShow.dealId, revision: dInst.revision,
      installments: [
        { source: 'amount', amount: '500,00', dueDate: '2027-10-26' },
        { source: 'amount', amount: '1000,00', dueDate: '2027-11-22' },
      ],
    }));
    const dInstAfter = await data(get('deals/' + instShow.dealId, seller));
    assert.equal(dInstAfter.installments[0].id, keptInstId, 'CF04: replanejamento preserva DealInstallment.id');
    // Tentar remover parcela com recibo vinculado -> 409!
    await data(command(seller, 'deal.installments.update', {
      context: workspace.nine, id: instShow.dealId, revision: dInstAfter.revision,
      installments: [],
    }), 409);

    // Fechar show -> testar no-op neutro permitido vs alterações materiais bloqueadas (409) para vendedor!
    const instMid = await data(get('finance/' + instShow.showId, finance));
    await data(command(finance, 'finance.receipt.markReceived', {
      context: workspace.nine, showId: instShow.showId, installmentId: instMid.installments[1].id,
      date: '2027-11-20', quote: instMid.installments[1].directQuote,
    }));
    await data(command(finance, 'finance.terms.save', {
      context: workspace.nine, showId: instShow.showId, feePercent: '0', commissionPercent: '0',
    }));
    const instPay = await data(get('finance/' + instShow.showId, finance));
    for (const l of instPay.obligations) {
      await data(command(finance, 'finance.obligation.payment.markPaid', {
        context: workspace.nine, showId: instShow.showId, obligationKind: l.kind, obligationKey: l.key,
        date: '2027-11-26', quote: l.directQuote,
      }));
    }
    await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: instShow.showId }));
    const dClosed = await data(get('deals/' + instShow.dealId, seller));
    await data(command(seller, 'show.identity.update', {
      context: workspace.nine, id: instShow.showId, revision: dClosed.shows[0].revision,
      title: 'CF04 Parcelas Titulo Neutro',
    }));
    const dAfterTitle = await data(get('deals/' + instShow.dealId, seller));
    await data(command(seller, 'show.schedule.update', {
      context: workspace.nine, id: instShow.showId, revision: dAfterTitle.shows[0].revision,
      commercialDate: '2027-11-28', clockTime: '21:00',
    }), 409);
    await data(command(seller, 'deal.pricing.update', {
      context: workspace.nine, id: instShow.dealId, revision: dAfterTitle.revision,
      priceMode: 'PACKAGE', packageComposition: 'GLOBAL',
      showQuotes: { [instShow.showId]: { pricingComposition: 'FEE', fee: '1800,00' } },
    }), 409);
    await data(command(seller, 'show.phase.set', {
      context: workspace.nine, id: instShow.showId, revision: dAfterTitle.shows[0].revision,
      phase: 'POSTPONED', note: 'Bloqueado fechado',
    }), 409);
    await data(command(finance, 'production.resource.record', {
      context: workspace.nine, showId: instShow.showId, amount: '100,00', date: '2027-11-26',
    }), 409);

    // CF04 / T03 D05.5: NOT_LOCATED e confirmação exata em taxa externa NÃO reabrem fechamento externo; divergência material reabre!
    const t03 = await createConfirmedShowForFinance({
      title: 'CF04 T03 Fechado ' + randomUUID().slice(0, 4),
      commercialDate: '2027-12-01',
      artistId: artist.external,
      pricingComposition: 'FEE',
      fee: '4000,00',
      signalAmount: '4000,00',
      signalDate: '2027-11-01',
      actor: extSeller,
      teamId: workspace.external,
      clientId: client.external,
    });
    await data(command(admin, 'finance.teamFee.override', {
      context: null, showId: t03.showId, mode: 'FIXED', fixedAmount: '200,00', reason: 'CF04 taxa',
    }));
    const tfEntry = await data(command(extManager, 'finance.teamFee.entry.record', {
      context: workspace.external, showId: t03.showId, amount: '200,00', date: '2027-12-02',
    }));
    const t03Init = await data(get('finance/' + t03.showId, extManager));
    await data(command(extManager, 'finance.signal.review', {
      context: workspace.external, showId: t03.showId, evidenceId: t03Init.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'EXTERNAL', holderTeamId: workspace.external,
    }));
    await data(command(extManager, 'finance.terms.save', {
      context: workspace.external, showId: t03.showId, scope: 'EXTERNAL', feePercent: '0', commissionPercent: '0',
    }));
    const t03Ready = await data(get('finance/' + t03.showId, extManager));
    for (const l of t03Ready.obligations) {
      await data(command(extManager, 'finance.obligation.payment.markPaid', {
        context: workspace.external, showId: t03.showId, obligationKind: l.kind, obligationKey: l.key,
        date: '2027-12-02', quote: l.directQuote,
      }));
    }
    await data(command(extManager, 'finance.show.close', { context: workspace.external, showId: t03.showId }));
    // NOT_LOCATED + confirmação exata preservam reviewOpen=false!
    await data(command(finance, 'finance.teamFee.entry.review', {
      context: workspace.nine, showId: t03.showId, entryId: tfEntry.id, decision: 'NOT_LOCATED',
    }));
    assert.equal((await data(get('finance/' + t03.showId, extManager))).closures[0].reviewOpen, false, 'CF04: NOT_LOCATED não reabre fechamento externo');
    await data(command(finance, 'finance.teamFee.entry.review', {
      context: workspace.nine, showId: t03.showId, entryId: tfEntry.id, decision: 'CONFIRMED', holderIsNineOrg: true,
    }));
    assert.equal((await data(get('finance/' + t03.showId, extManager))).closures[0].reviewOpen, false, 'CF04: confirmação exata não reabre fechamento externo');
    // Alteração material de regra pelo ADMIN reabre revisão apenas na equipe devedora!
    await data(command(admin, 'finance.teamFee.override', {
      context: null, showId: t03.showId, mode: 'FIXED', fixedAmount: '250,00', reason: 'Revisão material CF04',
    }));
    assert.equal((await data(get('finance/' + t03.showId, extManager))).closures[0].reviewOpen, true, 'CF04: mudança material de taxa abre revisão na equipe devedora');

    // ── CF05: listArtistStatements alinhado com download quando vínculo ARTIST revogado + G08 comissão de equipe externa ──
    await setMembership(key(103), workspace.nine, 'ARTIST', false, []);
    try {
      const revArtist = await login('artista');
      const listed = await data(get('artist-statements', revArtist));
      assert.equal(listed.length, 0, 'CF05: listArtistStatements não exibe PDFs que retornariam 404');
    } finally {
      await setMembership(key(103), workspace.nine, 'ARTIST', true, [artist.nine]);
    }
    // G08 cross-team: comissão própria de vendedora externa (key 108) registrada na equipe externa (sem presumir Nine!)
    await data(command(extManager, 'finance.terms.save', {
      context: workspace.external, showId: t03.showId, scope: 'EXTERNAL', feePercent: '0', commissionPercent: '5',
    }));
    await setMembership(key(108), workspace.external, 'SELLER', false, []);
    try {
      const extSellerRev = await login('ext-vendas');
      const ownComms = await data(get('own-commissions', extSellerRev));
      const found = ownComms.find(c => c.showId === t03.showId);
      assert(found, 'CF05/G08: vendedora externa revogada consulta comissão registrada na equipe externa');
      assert.equal(found.dueCents, '20000', '5% sobre 4.000 = 200,00');
      await data(get('finance', extSellerRev), 403);
    } finally {
      await setMembership(key(108), workspace.external, 'SELLER', true, [artist.external]);
      extSeller = await login('ext-vendas');
    }
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
    await setMembership(key(107), workspace.external, 'PRODUCER', false, []);
  }
});

test('V68 D0 · mapa parcial preserva irmão fechado, atribuição implícita→explícita e pertencimento de IDs (inclusive ADMIN)', async () => {
  await ensureSessions();
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.external]);
  await setMembership(key(107), workspace.external, 'PRODUCER', true, [artist.external]);
  try {
    // Acordo separado apenas para fornecer IDs válidos pertencentes a OUTRO acordo
    const otherShow = await createConfirmedShowForFinance({
      title: 'D0 Outro Acordo ' + randomUUID().slice(0, 4),
      commercialDate: '2027-12-10',
      pricingComposition: 'FEE',
      fee: '1000,00',
      installments: [{ source: 'amount', amount: '1000,00', dueDate: '2027-12-01' }],
      signalAmount: '500,00',
      signalDate: '2027-11-20',
    });
    const otherDetail = await data(get('finance/' + otherShow.showId, admin));
    const foreignShowId = otherShow.showId;
    const foreignInstId = otherDetail.installments[0].id;

    // Pacote misto GLOBAL 13k: Show A (Nine, 5k) + Show B (Externa, 8k)
    const pkg = await data(command(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'PACKAGE',
      packageComposition: 'GLOBAL',
      packageTotal: '13000,00',
      shows: [
        { artistId: artist.nine, title: 'D0 Nine A ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-12-15', clockTime: '21:00', pricingComposition: 'GLOBAL' },
        { artistId: artist.external, title: 'D0 Ext B ' + randomUUID().slice(0, 4), venueId: venue.common, commercialDate: '2027-12-16', clockTime: '21:00', pricingComposition: 'GLOBAL' },
      ],
    }));
    const deal = await data(get('deals/' + pkg.id, admin));
    const showA = deal.shows.find(s => s.artistId === artist.nine);
    const showB = deal.shows.find(s => s.artistId === artist.external);

    await data(command(admin, 'evidence.signal.record', {
      context: null, dealId: deal.id, dealRevision: deal.revision, requestId: 'd0-sig-' + randomUUID().slice(0, 8),
      showIds: [showA.id, showB.id], amount: '5000,00', paidAt: '2027-11-10',
    }));
    const d2 = await data(get('deals/' + pkg.id, admin));
    await data(command(admin, 'production.assign', {
      context: null, showId: showA.id, showRevision: d2.shows.find(s => s.id === showA.id).revision,
      productionMode: 'INTERNAL', productionTeamId: workspace.nine, productionResponsiblePersonId: key(102),
      financeMode: 'INTERNAL', financeTeamId: workspace.nine,
    }));
    await data(command(admin, 'production.assign', {
      context: null, showId: showB.id, showRevision: d2.shows.find(s => s.id === showB.id).revision,
      productionMode: 'EXTERNAL', productionTeamId: workspace.external, productionResponsiblePersonId: key(107),
      financeMode: 'EXTERNAL', financeTeamId: workspace.external,
    }));

    // Atribuição inicial de preços: A=5k, B=8k (v1)
    const pricesV1 = await data(command(admin, 'finance.prices.save', {
      context: null, showId: showA.id, values: { [showA.id]: '5000,00', [showB.id]: '8000,00' },
    }));
    assert.equal(pricesV1.version, 1);

    // Recibo com origem IMPLÍCITA em Show A (5k, livro Nine) + fecha Show A!
    const recA = await data(command(finance, 'finance.receipt.save', {
      context: workspace.nine, showId: showA.id, amount: '5000,00', date: '2027-11-15',
      book: 'INTERNAL', holderIsNineOrg: true, originShowId: showA.id,
    }));
    await data(command(finance, 'finance.terms.save', {
      context: workspace.nine, showId: showA.id, compositionMode: 'FEE', feePercent: '0', commissionPercent: '0',
    }));
    // Sinal precisa ser vinculado ao recibo para fechar A sem duplicar caixa; primeiro valida pertencimento de installmentId (inclusive ADMIN)!
    const viewA0 = await data(get('finance/' + showA.id, admin));
    await data(command(admin, 'finance.signal.review', {
      context: null, showId: showA.id, evidenceId: viewA0.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'INTERNAL', holderIsNineOrg: true, installmentId: foreignInstId,
    }), 404);
    await data(command(admin, 'finance.signal.review', {
      context: null, showId: showA.id, evidenceId: viewA0.signals[0].evidenceId,
      status: 'CONFIRMED', existingReceiptId: recA.id,
    }));
    const viewA1 = await data(get('finance/' + showA.id, finance));
    for (const l of viewA1.obligations) {
      await data(command(finance, 'finance.obligation.payment.markPaid', {
        context: workspace.nine, showId: showA.id, obligationKind: l.kind, obligationKey: l.key,
        date: '2027-12-16', quote: l.directQuote,
      }));
    }
    const closeA = await data(command(finance, 'finance.show.close', { context: workspace.nine, showId: showA.id }));
    assert.equal(closeA.version, 1);

    // 1. D0 saveDealShowPrices: mapa parcial da equipe B NÃO apaga irmão fechado A nem contorna soma 13k!
    await data(command(extManager, 'finance.prices.save', {
      context: workspace.external, showId: showB.id, values: { [showB.id]: '9000,00' },
    }), 422);
    // No-op parcial de B retorna v1 sem criar revisão redundante e preservando A!
    const noopB = await data(command(extManager, 'finance.prices.save', {
      context: workspace.external, showId: showB.id, values: { [showB.id]: '8000,00' },
    }));
    assert.equal(noopB.version, 1, 'D0: no-op parcial não cria revisão histórica');
    // Tentar excluir A explicitamente -> 403!
    await data(command(extManager, 'finance.prices.save', {
      context: workspace.external, showId: showB.id, values: { [showA.id]: null, [showB.id]: '8000,00' },
    }), 403);
    // ADMIN também é impedido de alterar/excluir preço de A fechado sem abrir revisão (409)!
    await data(command(admin, 'finance.prices.save', {
      context: null, showId: showB.id, values: { [showA.id]: null, [showB.id]: '8000,00' },
    }), 409);
    const checkAAfter = await data(get('finance/' + showA.id, admin));
    assert.equal(checkAAfter.economics.grossCents, '500000', 'D0: valor individual de A preservado integralmente');

    // 2. D0 pertencimento de IDs inclusive ADMIN institucional -> 404 sem mutação!
    await data(command(admin, 'finance.prices.save', {
      context: null, showId: showB.id, values: { [foreignShowId]: '1000,00' },
    }), 404);
    await data(command(admin, 'finance.receipt.save', {
      context: null, showId: showB.id, amount: '500,00', date: '2027-12-01',
      book: 'EXTERNAL', holderTeamId: workspace.external, originShowId: foreignShowId,
    }), 404);
    await data(command(admin, 'finance.receipt.attribute', {
      context: null, showId: showB.id, receiptId: recA.id, values: { [foreignShowId]: '500,00' },
    }), 404);

    // 3. D0 atribuição implícita -> explícita (recA tem originShowId = A, A está fechado!)
    // Omitir A ao atribuir B excede valor do recibo (A preservado: 5k + 5k > 5k) -> 422!
    await data(command(admin, 'finance.receipt.attribute', {
      context: null, showId: showB.id, receiptId: recA.id, values: { [showB.id]: '5000,00' },
    }), 422);
    // Zerar A explicitamente para mover para B -> 403 para equipe B, 409 para ADMIN (A fechado!)
    await data(command(extManager, 'finance.receipt.attribute', {
      context: workspace.external, showId: showB.id, receiptId: recA.id, values: { [showA.id]: '0', [showB.id]: '5000,00' },
    }), 403);
    await data(command(admin, 'finance.receipt.attribute', {
      context: null, showId: showB.id, receiptId: recA.id, values: { [showA.id]: '0', [showB.id]: '5000,00' },
    }), 409);

    // 4. D0 repasse real por participante autorizado não concede poder sobre preço/caixa alheio
    const recB = await data(command(extManager, 'finance.receipt.save', {
      context: workspace.external, showId: showB.id, amount: '8000,00', date: '2027-11-25',
      book: 'EXTERNAL', holderTeamId: workspace.external, originShowId: showB.id,
    }));
    assert(recB.id);
    // Nine não pode alterar preço de B nem anular recB só por participar do mesmo acordo
    await data(command(finance, 'finance.receipt.void', {
      context: workspace.nine, showId: showB.id, receiptId: recB.id, onlyWrongRecord: true, reason: 'Indevido Nine',
    }), 403);
    // Conferência de repasse autorizado por ADMIN B->Nine para B aberto funciona sem alterar A fechado
    const trf = await data(command(admin, 'finance.transfer.save', {
      context: null, showId: showB.id, fromTeamId: workspace.external, toTeamId: workspace.nine,
      targetShowId: showB.id, amount: '1000,00', date: '2027-12-02', holderIsNineOrg: true,
    }));
    assert(trf.id);
    assert.equal((await data(get('finance/' + showA.id, admin))).closures[0].reviewOpen, false, 'D0: Show A fechado permanece intacto');
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
    await setMembership(key(107), workspace.external, 'PRODUCER', false, []);
  }
});

test('V86 · venda e Produção não concedem caixa, titular histórico corrige sem lançar e revogação prevalece', async () => {
  await ensureSessions();
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.external]);
  try {
    const { showId, dealId } = await createConfirmedShowForFinance({
      title: 'Titularidade ' + randomUUID().slice(0, 6), artistId: artist.external,
      actor: extSeller, teamId: workspace.external, clientId: client.external, commercialDate: '2028-01-14',
    });
    const change = async (financeMode, financeTeamId) => {
      const deal = await data(get('deals/' + dealId, admin));
      await data(command(admin, 'production.assign', {
        context: null, showId, showRevision: deal.shows[0].revision, financeMode, financeTeamId,
      }));
    };
    const ctx = { context: workspace.external, showId };
    const pay = { ...ctx, amount: '123,45', date: '2027-12-01', book: 'EXTERNAL', holderTeamId: workspace.external };
    await change('INTERNAL', workspace.nine);
    await data(get('finance/' + showId, extManager), 404);
    await data(command(extManager, 'finance.receipt.save', pay), 403);
    await data(command(extManager, 'finance.terms.save', { ...ctx, scope: 'EXTERNAL' }), 403);
    await change('EXTERNAL', workspace.external);
    await data(command(extManager, 'finance.receipt.save', { ...pay, book: 'INTERNAL', holderTeamId: workspace.nine }), 403);
    const first = await data(command(extManager, 'finance.receipt.save', pay));
    await change('INTERNAL', workspace.nine);
    await data(command(admin, 'finance.receipt.save', {
      context: null, showId, amount: '98,76', date: '2027-12-02', book: 'INTERNAL', note: 'Caixa reservado Nine',
    }));
    const old = await data(get('finance/' + showId, extManager));
    assert.equal(old.canEdit, false);
    assert.equal(old.canReconcile, true);
    assert.deepEqual(old.receipts.map(r => r.id), [first.id]);
    assert.equal(old.receipts[0].amountCents, '12345');
    assert(!JSON.stringify(old).includes('Caixa reservado Nine'));
    await data(command(extManager, 'finance.receipt.save', pay), 403);
    await change('NONE', null);
    await data(command(extManager, 'finance.receipt.void', {
      ...ctx, receiptId: first.id, onlyWrongRecord: true, reason: 'Correção na equipe de origem',
    }));
    await data(command(extManager, 'finance.receipt.save', pay), 403);
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
  }
  await data(get('finance', extManager), 403);
});

test('V86 · sinal em custódia externa, troca de gestão, repasse individual e chegada tardia', async () => {
  await ensureSessions();
  await data(command(admin, 'artist.link', { context: null, teamId: workspace.external, artistId: artist.nine }));
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.nine]);
  try {
    const { showId, dealId } = await createConfirmedShowForFinance({
      title: 'Custódia ' + randomUUID().slice(0, 6), fee: '10000,00', signalAmount: '2000,00', commercialDate: '2028-01-16',
    });
    const change = async (financeMode, financeTeamId) => {
      const deal = await data(get('deals/' + dealId, admin));
      await data(command(admin, 'production.assign', {
        context: null, showId, showRevision: deal.shows[0].revision, financeMode, financeTeamId,
      }));
    };
    await change('EXTERNAL', workspace.external);
    const external = await data(get('finance/' + showId, extManager));
    await data(command(extManager, 'finance.signal.review', {
      context: workspace.external, showId, evidenceId: external.signals[0].evidenceId,
      status: 'CONFIRMED', book: 'EXTERNAL', holderTeamId: workspace.external,
    }));
    await change('INTERNAL', workspace.nine);
    const before = await data(get('finance/' + showId, finance));
    assert.deepEqual(before.custodianTeams, [workspace.external]);
    assert.equal(before.receiptsSummary.pendingInboundTransferCents, '200000');
    assert.equal(before.receiptsSummary.dealRemainingCents, '800000');
    const body = JSON.stringify({
      action: 'finance.transfer.save', context: workspace.nine, showId, targetShowId: showId,
      fromTeamId: workspace.external, toTeamId: workspace.nine, amount: '2000,00', date: '2027-12-02', holderIsNineOrg: true,
    });
    const headers = { origin, cookie: finance, 'content-type': 'application/json', 'x-command-intent': randomUUID() };
    const check = () => request('reconcile', { method: 'POST', headers });
    const send = () => request('command', { method: 'POST', headers, body });
    assert.equal((await data(check())).committed, false);
    await data(send(), 409);
    headers['x-command-intent'] = randomUUID();
    await data(send());
    assert.equal((await data(check())).committed, true);
    await data(send(), 409);
    await data(request('reconcile', { method: 'POST', headers: { ...headers, cookie: extManager } }), 403);
    const after = await data(get('finance/' + showId, finance));
    assert.equal(after.transfers.length, 1);
    assert.equal(after.receiptsSummary.pendingInboundTransferCents, '0');
    assert.equal(after.receiptsSummary.netReceivedCents, '200000');
    assert.equal(after.receiptsSummary.dealRemainingCents, '800000');
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
  }
});

test('V86 · devolução integral e v1 e v2 em dois livros', async () => {
  await ensureSessions();
  await data(command(admin, 'artist.link', { context: null, teamId: workspace.external, artistId: artist.nine }));
  await setMembership(key(107), workspace.external, 'FINANCE', true, [artist.nine]);
  try {
    const { showId, dealId } = await createConfirmedShowForFinance({
      title: 'Custódia ' + randomUUID().slice(0, 6), fee: '10000,00', signalAmount: '2000,00', commercialDate: '2028-01-16',
    });
    const change = async (financeMode, financeTeamId) => {
      const deal = await data(get('deals/' + dealId, admin));
      await data(command(admin, 'production.assign', {
        context: null, showId, showRevision: deal.shows[0].revision, financeMode, financeTeamId,
      }));
    };
    await change('EXTERNAL', workspace.external);
    const ext = { context: workspace.external, showId };
    const nine = { context: workspace.nine, showId };
    const initial = await data(get('finance/' + showId, extManager));
    await data(command(extManager, 'finance.signal.review', {
      ...ext, evidenceId: initial.signals[0].evidenceId, status: 'CONFIRMED', book: 'EXTERNAL', holderTeamId: workspace.external,
    }));
    await data(command(extManager, 'finance.terms.save', {
      ...ext, scope: 'EXTERNAL', feePercent: '0', commissionPercent: '0',
    }));
    await data(command(extManager, 'finance.receipt.save', {
      ...ext, kind: 'REFUND', amount: '2000,00', date: '2027-08-10',
      book: 'EXTERNAL', holderTeamId: workspace.external, note: 'Devolução integral ao contratante',
    }));
    await change('INTERNAL', workspace.nine);
    await data(command(finance, 'finance.terms.save', { ...nine, feePercent: '0', commissionPercent: '0' }));
    const sale = await data(get('deals/' + dealId, seller));
    await data(command(seller, 'show.phase.set', {
      context: workspace.nine, id: showId, revision: sale.shows[0].revision, phase: 'CANCELED', note: 'Cancelamento com devolução',
    }));
    const docs = new Set();
    for (const version of [1, 2]) {
      for (const [actor, payload] of [[extManager, ext], [finance, nine]]) {
        const detail = await data(get('finance/' + showId, actor));
        assert.equal(detail.receiptsSummary.pendingInboundTransferCents, '0');
        assert.equal(detail.receiptsSummary.attributedToShowCents, '0');
        assert.equal(detail.closures.length, version - 1);
        if (version === 2) await data(command(actor, 'finance.show.review.open', { ...payload, reason: 'Conferência do estorno' }));
        const closed = await data(command(actor, 'finance.show.close', payload));
        assert.equal(closed.version, version);
        assert.equal((await downloadDoc(actor, closed.artistDocumentId)).status, 200);
        docs.add(closed.artistDocumentId);
      }
    }
    assert.equal(docs.size, 4);
    const query = '?view=admin&scope=all&period=all&drillMetric=sharesClosed';
    const report = await data(get('reports' + query, admin));
    const entries = metric => report.metrics[metric].entries.filter(row => row.showId === showId);
    assert.equal(entries('closedShows').length, 1);
    assert.equal(entries('sharesClosed').length, 2);
    assert.equal(new Set(entries('sharesClosed').map(row => row.teamName)).size, 2);
    for (const row of entries('sharesClosed')) {
      assert.match(row.sublabel, /v2/);
      assert.equal(row.amountCents, '0');
    }
    const csv = await get('reports/export' + query, admin);
    assert.equal(csv.status, 200);
    assert.equal((await csv.text()).split('\n').filter(line => line.includes(sale.shows[0].title)).length, 2);
  } finally {
    await setMembership(key(107), workspace.external, 'FINANCE', false, []);
  }
});

test('V88 S76 · Nine para externa preserva custo pago, comissão e custódia em cada sentido', async () => {
  await ensureSessions();
  await data(command(admin, 'artist.link', {context:null,teamId:workspace.external,artistId:artist.nine}));
  await setMembership(key(107),workspace.external,'FINANCE',true,[artist.nine]);
  try {
    const {showId,dealId} = await createConfirmedShowForFinance({
      title:'Retorno '+randomUUID().slice(0,6), fee:'10000,00', signalAmount:'2000,00', commercialDate:'2028-02-02',
    });
    const nine = {showId,context:workspace.nine};
    const ext = {showId,context:workspace.external};
    const detail = p => data(get('finance/'+showId,p));
    const assign = async patch => {
      const deal = await data(get('deals/'+dealId,admin));
      await data(command(admin,'production.assign',{showId,context:null,showRevision:deal.shows[0].revision,...patch}));
    };
    await data(command(finance,'finance.signal.review',{
      ...nine,evidenceId:(await detail(finance)).signals[0].evidenceId,status:'CONFIRMED',book:'INTERNAL',holderIsNineOrg:true,
    }));
    await data(command(finance,'finance.terms.save',{...nine,feePercent:'0',commissionPercent:'10'}));
    const cost = await data(command(finance,'production.entry.save',{
      ...nine,area:'financeiro',kind:'EXPENSE',description:'Transporte S76',amount:'400,00',receiverId:key(102),costCategory:'UNCLASSIFIED',
    }));
    await data(command(finance,'production.payment.record',{...nine,entryId:cost.id,amount:'400,00',date:'2027-08-01'}));
    await assign({productionMode:'EXTERNAL',productionTeamId:workspace.external});
    assert.equal((await detail(finance)).economics.resultCents,'860000');
    await assign({financeMode:'EXTERNAL',financeTeamId:workspace.external});
    assert.equal((await detail(admin)).operatingTeamId,workspace.external);
    await data(command(admin,'finance.terms.save',{showId,context:null,commissionPercent:'10'}),409);
    await data(command(admin,'finance.terms.save',{showId,context:null,scope:'EXTERNAL',feePercent:'0',commissionPercent:'0'}));
    assert.equal((await detail(extManager)).terms.version,1);
    assert.equal((await detail(finance)).terms.version,1);
    await data(command(extManager,'finance.receipt.save',{
      ...ext,book:'EXTERNAL',holderTeamId:workspace.external,amount:'8000,00',date:'2027-08-01',
    }));
    await data(command(extManager,'finance.transfer.save',{
      ...ext,targetShowId:showId,fromTeamId:workspace.nine,toTeamId:workspace.external,amount:'2000,00',date:'2027-08-02',
    }));
    const prior = await detail(finance);
    assert.equal(prior.economics.commissionCents,'100000');
    assert.equal(prior.economics.resultCents,'860000');
    assert.equal(prior.receiptsSummary.custodyCents,'0');
    assert.equal((await detail(extManager)).receiptsSummary.custodyCents,'1000000');
    assert.equal((await detail(extManager)).economics.commissionCents,'0');
    assert(!JSON.stringify(await detail(extManager)).includes('Transporte S76'));
    await assign({financeMode:'INTERNAL',financeTeamId:workspace.nine});
    const returned = await detail(finance);
    assert.equal(returned.receiptsSummary.pendingInboundTransferCents,'1000000');
    assert.equal(returned.receiptsSummary.dealRemainingCents,'0');
    assert.equal(returned.economics.commissionCents,'100000');
    await data(command(finance,'finance.transfer.save',{
      ...nine,targetShowId:showId,fromTeamId:workspace.external,toTeamId:workspace.nine,amount:'10000,00',date:'2027-08-03',holderIsNineOrg:true,
    }));
    const end = await detail(finance);
    assert.equal(end.receiptsSummary.pendingInboundTransferCents,'0');
    assert.equal(end.receiptsSummary.custodyCents,'1000000');
    assert.equal(end.receiptsSummary.netReceivedCents,'1000000');
    assert.equal((await detail(extManager)).receiptsSummary.custodyCents,'0');
  } finally {
    await setMembership(key(107),workspace.external,'FINANCE',false,[]);
  }
});
