import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import mariadb from 'mariadb';
import {
  artist,
  client,
  contractTemplate,
  deal as fixtureDeal,
  key,
  show as fixtureShow,
  venue,
  workspace,
} from '../scripts/fixture-ids.mjs';
import { dbConfig } from '../src/server/synthetic-db.mjs';

const origin = process.env.E7_ORIGIN;
const requestOrigin = process.env.E7_HTTP_TEST_TARGET ?? origin;
const password = process.env.E7_FIXTURE_PASSWORD;
assert(origin && password, 'Execute com o .env.local sintético.');

const SAMPLE_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 0 /Kids [] >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'ascii',
);
const SAMPLE_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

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

async function uploadProof(cookie, { showId, context, fileName = 'recibo.png', mimeType = 'image/png', bytes = SAMPLE_PNG_BYTES }) {
  const form = new FormData();
  form.set('showId', showId);
  form.set('kind', 'PRODUCTION_PROOF');
  if (context !== null && context !== undefined) form.set('context', context);
  form.set('file', new Blob([bytes], { type: mimeType }), fileName);
  return fetch(requestOrigin + '/api/foundation/documents', {
    method: 'POST',
    headers: { origin, ...(cookie ? { cookie } : {}) },
    body: form,
  });
}

async function uploadDealDoc(cookie, { dealId, kind, context, fileName = 'contrato-assinado.pdf', mimeType = 'application/pdf', bytes = SAMPLE_PDF_BYTES }) {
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

let admin, seller, elisa, finance, manager, artistUser, prodEmpty, extManager;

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
  await data(command(admin, 'context', { teamId: null }));
  await data(command(elisa, 'context', { teamId: workspace.nine }));
}

async function createConfirmedShow({
  title,
  commercialDate,
  clockTime = '21:00',
  artistId = artist.nine,
  confirmBy = 'SIGNAL',
  assignElisa = true,
}) {
  const created = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [
      {
        artistId,
        title,
        venueId: venue.common,
        commercialDate,
        clockTime,
        pricingComposition: 'GLOBAL',
        price: '12000,00',
      },
    ],
  }));
  const detail = await data(get('deals/' + created.id, seller));
  const showId = detail.shows[0].id;
  if (confirmBy === 'SIGNAL') {
    await data(command(seller, 'evidence.signal.record', {
      context: workspace.nine,
      dealId: created.id,
      dealRevision: detail.revision,
      requestId: 'sig-' + randomUUID().slice(0, 12),
      showIds: [showId],
      amount: '3000,00',
      paidAt: '2026-12-10',
    }));
  } else {
    const up = await uploadDealDoc(seller, {
      dealId: created.id,
      kind: 'CONTRACT_SIGNED',
      context: workspace.nine,
    });
    assert.equal(up.status, 201);
    const doc = await up.json();
    await data(command(seller, 'evidence.contract.record', {
      context: workspace.nine,
      dealId: created.id,
      dealRevision: detail.revision,
      requestId: 'con-' + randomUUID().slice(0, 12),
      showIds: [showId],
      documentId: doc.id,
      signedDeclared: true,
    }));
  }
  const afterConfirm = await data(get('deals/' + created.id, admin));
  const showRev = afterConfirm.shows[0].revision;
  if (assignElisa) {
    await data(command(manager, 'production.assign', {
      context: workspace.nine,
      showId,
      showRevision: showRev,
      productionMode: 'INTERNAL',
      productionTeamId: workspace.nine,
      productionResponsiblePersonId: key(102),
      financeMode: 'INTERNAL',
      financeTeamId: workspace.nine,
    }));
  }
  return { dealId: created.id, showId };
}

test('E7.2 S67/S96 · sinal e contrato liberam mesmo Show em Produção; ajustes comerciais preservam lançamentos', async () => {
  await ensureSessions();
  for (const mode of ['SIGNAL', 'CONTRACT']) {
    const { dealId, showId } = await createConfirmedShow({
      title: `S67 ${mode} ${randomUUID().slice(0, 5)}`,
      commercialDate: '2027-05-10',
      confirmBy: mode,
    });
    const listElisa = await data(get('production', elisa));
    assert(listElisa.items.some(i => i.id === showId), `Show confirmado por ${mode} deve aparecer para Elisa`);

    const reqId = 'ops-' + randomUUID().slice(0, 10);
    await data(command(elisa, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      requestId: reqId,
      kind: 'EXPENSE',
      description: 'Táxi da equipe',
      amount: '45,00',
    }));

    // Ajuste comercial de horário/madrugada e local reflete no mesmo Show ID sem apagar lançamento
    const dealBefore = await data(get('deals/' + dealId, seller));
    await data(command(seller, 'show.schedule.update', {
      context: workspace.nine,
      id: showId,
      revision: dealBefore.shows[0].revision,
      commercialDate: '2027-05-12',
      clockTime: '02:30',
      overnight: true,
    }));
    const prodAfter = await data(get('production/' + showId, elisa));
    assert.equal(prodAfter.commercialDate, '2027-05-12');
    assert.equal(prodAfter.overnight, true);
    assert.equal(prodAfter.effectiveDate, '2027-05-13');
    assert.equal(prodAfter.entries.length, 1);
    assert.equal(prodAfter.entries[0].description, 'Táxi da equipe');
  }
});

test('E7.2 S56/S57 · equipe 1.050 + despesas 150 = 1.200, comprovante privado opcional, entrega idempotente e bloqueio pós-entrega', async () => {
  await ensureSessions();
  const { showId } = await createConfirmedShow({
    title: 'S56 Aurora ' + randomUUID().slice(0, 5),
    commercialDate: '2027-05-15',
  });

  // 5 integrantes somando 1.050,00 (300 + 200 + 150 + 150 + 250)
  for (const [name, amount] of [
    ['Integrante Um', '300,00'],
    ['Integrante Dois', '200,00'],
    ['Integrante Três', '150,00'],
    ['Integrante Quatro', '150,00'],
    ['Integrante Cinco', '250,00'],
  ]) {
    await data(command(elisa, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'TEAM',
      personQuery: `${name} ${randomUUID().slice(0, 4)}`,
      createPerson: true,
      confirmNewPerson: true,
      description: 'Técnico',
      amount,
      destination: `${name.toLowerCase().replace(/\s+/g, '')}@pix.example`,
      destinationType: 'PIX',
      destinationProvided: true,
    }));
  }

  // Upload privado real de comprovante de despesa (PRODUCTION_PROOF)
  const upRes = await uploadProof(elisa, { showId, context: workspace.nine, fileName: 'recibo-uber.png' });
  assert.equal(upRes.status, 201);
  const proofDoc = await upRes.json();
  const expectedSha = createHash('sha256').update(SAMPLE_PNG_BYTES).digest('hex');
  assert.equal(proofDoc.sha256, expectedSha);

  // Despesa 60 com comprovante + despesa 90 sem comprovante = 150
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Uber aeroporto',
    receiverId: key(102),
    amount: '60,00',
    proofDocumentId: proofDoc.id,
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Efeitos de palco',
    receiverId: key(150),
    amount: '90,00',
  }));

  // Download privado do comprovante: autorizado para Elisa/Financeiro, 404 para Artista e Seller sem produção!
  const dlElisa = await downloadDoc(elisa, proofDoc.id);
  assert.equal(dlElisa.status, 200);
  assert.equal(dlElisa.headers.get('x-document-sha256'), expectedSha);
  assert.equal((await downloadDoc(finance, proofDoc.id)).status, 200);
  assert.equal((await downloadDoc(artistUser, proofDoc.id)).status, 404);
  assert.equal((await downloadDoc(seller, proofDoc.id)).status, 404);

  // Verifica visão restrita do Artista: vê os 5 integrantes, ZERO despesas, ZERO valores, ZERO Pix, ZERO histórico
  const artistDetail = await data(get('production/' + showId, artistUser));
  assert.equal(artistDetail.isArtistOnly, true);
  assert.equal(artistDetail.entries.length, 5);
  assert.equal(artistDetail.entries.every(e => e.kind === 'TEAM' && e.amountCents === undefined), true);
  assert.equal(artistDetail.totals.costCents, null);
  assert.equal(artistDetail.history.length, 0);

  const beforeDeliver = await data(get('production/' + showId, elisa));
  assert.equal(beforeDeliver.totals.teamCents, '105000');
  assert.equal(beforeDeliver.totals.expensesCents, '15000');
  assert.equal(beforeDeliver.totals.costCents, '120000');
  assert.equal(beforeDeliver.deliveryReview.missingProofCount, 1);

  // Entrega idempotente (2x)
  const d1 = await data(command(elisa, 'production.deliver', { context: workspace.nine, showId }));
  assert.equal(d1.alreadyDelivered, false);
  const d2 = await data(command(elisa, 'production.deliver', { context: workspace.nine, showId }));
  assert.equal(d2.alreadyDelivered, true);
  assert.equal(d2.id, d1.id);

  const afterDeliver = await data(get('production/' + showId, elisa));
  assert.equal(afterDeliver.delivery.costCents, '120000');
  assert.equal(afterDeliver.delivery.entryCount, 7);
  assert.equal(afterDeliver.history.filter(h => h.label === 'Prestação entregue ao Financeiro').length, 1);

  // UX90-05: produtora responsável pode registrar complemento tardio após entrega (antes do fechamento),
  // preservando a entrega original imutável, registrando histórico distinto e gerando alerta ao Financeiro.
  const lateEntry = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Despesa tardia pós-entrega (reembolso pedágio)',
    receiverId: key(102),
    amount: '25,00',
  }));
  const afterLate = await data(get('production/' + showId, elisa));
  assert.equal(afterLate.delivery.costCents, '120000', 'snapshot da entrega original deve permanecer imutável');
  assert.equal(afterLate.delivery.entryCount, 7, 'contagem da entrega original deve permanecer imutável');
  assert.equal(afterLate.totals.costCents, '122500', 'custo conhecido atual deve refletir o complemento tardio');
  assert.equal(afterLate.lateAdjustmentsCount >= 1, true);
  assert.equal(afterLate.history.some(h => h.label === 'Complemento tardio após a entrega'), true);

  // Financeiro recebe notificação de ajuste tardio pós-entrega
  const finNotifs = await data(get('notifications', finance));
  assert.equal(
    finNotifs.items.some(
      n => n.href === `/financeiro/${showId}` && n.eventKey.startsWith('delivery.late:') && /complemento tardio/i.test(n.title),
    ),
    true,
    'Financeiro deve receber aviso de complemento tardio após a entrega',
  );

  // Se o Financeiro pagar o item tardio, a produtora não pode alterar o valor já pago (409)
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine,
    showId,
    entryId: lateEntry.id,
    amount: '25,00',
    date: '2027-05-11',
    recipientName: 'Recebedor tardio',
    destination: 'pix-tardio@nine.example',
    destinationType: 'PIX',
  }));
  const lateAfterPay = (await data(get('production/' + showId, elisa))).entries.find(e => e.id === lateEntry.id);
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: lateEntry.id,
    entryRevision: lateAfterPay.revision,
    kind: 'EXPENSE',
    description: 'Tentativa de mudar valor já pago',
    receiverId: key(102),
    amount: '99,00',
  }), 409);

  // Produtor NÃO atribuído (prodEmpty) continua bloqueado (403)
  await data(command(prodEmpty, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Intruso pós-entrega',
    amount: '10,00',
  }), 403);
});

test('E7.2 S58 · reaproveitar equipe parcial, valores nulos por padrão, copyAmounts preserva zero e origem intocada', async () => {
  await ensureSessions();
  const src = await createConfirmedShow({
    title: 'S58 Origem ' + randomUUID().slice(0, 5),
    commercialDate: '2027-06-01',
  });
  const dst = await createConfirmedShow({
    title: 'S58 Destino ' + randomUUID().slice(0, 5),
    commercialDate: '2027-06-10',
  });

  const p1 = await data(command(elisa, 'production.person.register', {
    context: workspace.nine, showId: src.showId, name: 'Músico A ' + randomUUID().slice(0, 4),
  }));
  const p2 = await data(command(elisa, 'production.person.register', {
    context: workspace.nine, showId: src.showId, name: 'Músico B ' + randomUUID().slice(0, 4),
  }));
  const p3 = await data(command(elisa, 'production.person.register', {
    context: workspace.nine, showId: src.showId, name: 'Convidado Zero ' + randomUUID().slice(0, 4),
  }));

  const e1 = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId: src.showId, kind: 'TEAM', personId: p1.id, description: 'Guitarra', amount: '300,00',
  }));
  const e2 = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId: src.showId, kind: 'TEAM', personId: p2.id, description: 'Bateria', amount: '200,00',
  }));
  const e3 = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId: src.showId, kind: 'TEAM', personId: p3.id, description: 'Participação', amount: '0,00',
  }));
  const exp = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId: src.showId, kind: 'EXPENSE', description: 'Uber origem', amount: '40,00',
  }));

  // Tentativa de importar despesa falha (422)
  await data(command(elisa, 'production.team.import', {
    context: workspace.nine, showId: dst.showId, sourceShowId: src.showId, entryIds: [exp.id], copyAmounts: false,
  }), 422);

  // Importa e1 e e2 sem valores (copyAmounts=false)
  await data(command(elisa, 'production.team.import', {
    context: workspace.nine, showId: dst.showId, sourceShowId: src.showId, entryIds: [e1.id, e2.id], copyAmounts: false,
  }));
  // Importa e3 com copyAmounts=true preservando 0
  await data(command(elisa, 'production.team.import', {
    context: workspace.nine, showId: dst.showId, sourceShowId: src.showId, entryIds: [e3.id], copyAmounts: true,
  }));

  const dstDetail = await data(get('production/' + dst.showId, elisa));
  assert.equal(dstDetail.entries.length, 3);
  assert.equal(dstDetail.entries.find(e => e.personId === p1.id).amountCents, null);
  assert.equal(dstDetail.entries.find(e => e.personId === p2.id).amountCents, null);
  assert.equal(dstDetail.entries.find(e => e.personId === p3.id).amountCents, '0');
  assert.equal(dstDetail.entries.every(e => e.kind === 'TEAM' && !e.proofDocument), true);

  // Reimportar os mesmos já presentes rejeita (422)
  await data(command(elisa, 'production.team.import', {
    context: workspace.nine, showId: dst.showId, sourceShowId: src.showId, entryIds: [e1.id], copyAmounts: false,
  }), 422);

  // Show de origem preservado
  const srcAfter = await data(get('production/' + src.showId, elisa));
  assert.equal(srcAfter.entries.length, 4);
  assert.equal(srcAfter.totals.costCents, '54000');
});

test('E7.2 S59 + S35/S53/S46/PF-C01 · custo 2.380/380, recurso fora do custo, complemento pós-entrega, Pix divergente e bloqueios', async () => {
  await ensureSessions();
  const { showId } = await createConfirmedShow({
    title: 'S59 Finance Handoff ' + randomUUID().slice(0, 5),
    commercialDate: '2027-06-20',
  });

  // Passagem Nine 2.000 + Uber 80 + Técnico 300 = 2.380
  const trip = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'EXPENSE', description: 'Passagem aérea',
    amount: '2000,00', receiverIsNineOrg: true,
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'EXPENSE', description: 'Uber',
    amount: '80,00', receiverId: key(102),
  }));
  const techPerson = await data(command(elisa, 'production.person.register', {
    context: workspace.nine, showId, name: 'Técnico PF ' + randomUUID().slice(0, 4),
    destination: 'pix-inicial@example.test', destinationType: 'PIX',
  }));
  const tech = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'TEAM', personId: techPerson.id,
    description: 'Som', amount: '300,00',
  }));

  // Produtora NUNCA pode registrar pagamento (403)
  await data(command(elisa, 'production.payment.record', {
    context: workspace.nine, showId, entryId: tech.id, amount: '100,00', date: '2027-06-21',
  }), 403);

  // Nine não paga a si mesma (422) e exige alreadyPaid=true para custo Nine
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: trip.id, amount: '2000,00', date: '2027-06-15',
  }), 422);
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: trip.id, amount: '2000,00', date: '2027-06-15',
    recipientName: 'Companhia Aérea Fictícia',
  }), 422);
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: trip.id, amount: '2000,00', date: '2027-06-15',
    recipientName: 'Companhia Aérea Fictícia', alreadyPaid: true,
  }));

  // Recurso disponibilizado (100,00) NUNCA entra no custo efetivo
  await data(command(finance, 'production.resource.record', {
    context: workspace.nine, showId, requestId: 'res-' + randomUUID().slice(0, 8),
    amount: '100,00', date: '2027-06-18', recipientName: 'Elisa Nunes', note: 'Caixa de estrada',
  }));

  const s59Detail = await data(get('production/' + showId, finance));
  assert.equal(s59Detail.totals.costCents, '238000');
  assert.equal(s59Detail.totals.paidCents, '200000');
  assert.equal(s59Detail.totals.dueCents, '38000');
  assert.equal(s59Detail.totals.resourcesTotalCents, '10000');

  // Entrega de produção trava snapshot em 2.380,00
  await data(command(elisa, 'production.deliver', { context: workspace.nine, showId }));

  // Financeiro adiciona complemento tardio de 150,00 (com idempotência 2x) -> total 2.530, entrega original segue 2.380!
  const lateReq = 'late-' + randomUUID().slice(0, 10);
  for (let i = 0; i < 2; i++) {
    await data(command(finance, 'production.entry.save', {
      context: workspace.nine, showId, area: 'financeiro', requestId: lateReq,
      kind: 'EXPENSE', description: 'Pedágio tardio', amount: '150,00', receiverId: key(102),
    }));
  }
  const afterLate = await data(get('production/' + showId, finance));
  assert.equal(afterLate.totals.costCents, '253000');
  assert.equal(afterLate.delivery.costCents, '238000');

  // PF-C01 / G07: atualizar Pix da pessoa no cadastro cria divergência no lançamento existente e bloqueia baixa direta!
  await data(command(finance, 'production.person.destination.save', {
    context: workspace.nine, showId, area: 'financeiro', personId: techPerson.id,
    destination: 'pix-novo@example.test', destinationType: 'PIX',
  }));
  const divDetail = await data(get('production/' + showId, finance));
  const techRow = divDetail.entries.find(e => e.id === tech.id);
  assert.equal(techRow.paymentDetails.divergent, true);
  assert.equal(techRow.paymentDetails.recorded.destination, 'pix-inicial@example.test');
  assert.equal(techRow.paymentDetails.current.destination, 'pix-novo@example.test');
  assert.equal(techRow.directPaymentQuote, null);

  // Sem destinationChoice explícito rejeita (422); com escolha 'current' + version correta registra!
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: tech.id, amount: '100,00', date: '2027-06-21', partial: true,
  }), 422);
  const pay1 = await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: tech.id, amount: '100,00', date: '2027-06-21',
    partial: true, destinationChoice: 'current', destinationVersion: techRow.paymentDetails.version,
  }));

  // Com pagamento registrado: proibido remover custo (409) ou mudar quem recebe (409)
  await data(command(finance, 'production.entry.remove', {
    context: workspace.nine, showId, area: 'financeiro', entryId: tech.id, entryRevision: techRow.revision, note: 'Tentativa',
  }), 409);
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', entryId: tech.id, entryRevision: techRow.revision,
    kind: 'TEAM', personId: techPerson.id, otherReceiver: true, receiverId: key(102), amount: '300,00',
  }), 409);

  // Desfazer anotação de pagamento não divergente funciona; pagamento divergente é preservado (409)
  await data(command(finance, 'production.payment.void', {
    context: workspace.nine, showId, entryId: tech.id, paymentId: pay1.id, onlyWrongRecord: true, note: 'Anotado no item errado',
  }));
  const divPay = await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: tech.id, amount: '120,00', date: '2027-06-21',
    recipientName: 'Terceiro Divergente', destinationChoice: 'other', destinationVersion: techRow.paymentDetails.version,
    destination: 'terceiro@pix.example', destinationType: 'OTHER',
  }));
  await data(command(finance, 'production.payment.void', {
    context: workspace.nine, showId, entryId: tech.id, paymentId: divPay.id, onlyWrongRecord: true, note: 'Tentar apagar divergência',
  }), 409);

  // Correção de pagamento preserva destino histórico e registra previousSnapshot
  const corrected = await data(command(finance, 'production.payment.record', {
    context: workspace.nine, showId, entryId: tech.id, paymentId: divPay.id,
    amount: '115,00', date: '2027-06-21', note: 'Ajuste de tarifa',
  }));
  assert.equal(corrected.id, divPay.id);
});

test('E7.2 A2/A4/B10/S32/S33 · atomicidade sem órfãos, homônimos, isolamento multi-equipe, show externo/cancelado e 409', async () => {
  await ensureSessions();
  const { dealId, showId } = await createConfirmedShow({
    title: 'A2 Atomico ' + randomUUID().slice(0, 5),
    commercialDate: '2027-07-05',
  });

  // Falha de validação (valor negativo/inválido) NUNCA cria cadastro órfão de pessoa
  const ghostName = 'Fantasma Atomico ' + randomUUID().slice(0, 6);
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'TEAM', personQuery: ghostName,
    createPerson: true, confirmNewPerson: true, amount: '-50,00',
  }), 422);
  const peopleCheck = await data(get('people?q=' + encodeURIComponent(ghostName), admin));
  assert.equal(peopleCheck.length, 0, 'Erro de validação não pode criar Person órfã');

  // Homônimos sem mescla
  const homonym = 'Homônimo Palco ' + randomUUID().slice(0, 5);
  const h1 = await data(command(elisa, 'production.person.register', {
    context: workspace.nine, showId, name: homonym, destination: 'h1@pix.example', destinationType: 'PIX',
  }));
  const h2 = await data(command(elisa, 'production.person.register', {
    context: workspace.nine, showId, name: homonym, destination: 'h2@pix.example', destinationType: 'OTHER',
  }));
  assert.notEqual(h1.id, h2.id);

  // Concorrência otimista 409 em edição de lançamento
  const createdEntry = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'EXPENSE', description: 'Água camarim', amount: '50,00',
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, entryId: createdEntry.id, entryRevision: createdEntry.revision,
    kind: 'EXPENSE', description: 'Água camarim v2', amount: '55,00',
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, entryId: createdEntry.id, entryRevision: createdEntry.revision,
    kind: 'EXPENSE', description: 'Edição obsoleta', amount: '60,00',
  }), 409);

  // H07: rejeita EXTERNAL_CLIENT como nova despesa na Produção
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'EXPENSE', description: 'Hotel pago pelo cliente',
    amount: '500,00', costCategory: 'EXTERNAL_CLIENT',
  }), 422);

  // Produtor sem atribuição (Bianca/producao) não vê nem edita este show
  await data(get('production/' + showId, prodEmpty), 404);
  await data(command(prodEmpty, 'production.entry.save', {
    context: workspace.nine, showId, kind: 'EXPENSE', description: 'Invasão', amount: '10,00',
  }), 403);

  // B10: modo EXTERNAL exige nineCost=true para Nine lançar custo excepcional e proíbe entrega artificial da Nine
  const curShow = await data(get('production/' + showId, admin));
  await data(command(admin, 'production.assign', {
    context: null, showId, showRevision: curShow.revision,
    productionMode: 'EXTERNAL', productionTeamId: workspace.external,
  }));
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', kind: 'EXPENSE', description: 'Passagem Nine sem aceite', amount: '200,00',
  }), 422);
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', kind: 'EXPENSE', description: 'Passagem Nine com aceite', amount: '200,00', nineCost: true,
  }));
  await data(command(admin, 'production.deliver', { context: null, showId }), 403);

  // Gestor externo não pode reatribuir show externo para equipe Nine (403)
  const extShowRev = (await data(get('production/' + fixtureShow.external, admin))).revision;
  await data(command(extManager, 'production.assign', {
    context: workspace.external, showId: fixtureShow.external, showRevision: extShowRev,
    productionMode: 'INTERNAL', productionTeamId: workspace.nine,
  }), 403);

  // Show cancelado bloqueia Produção comum (403), mas permite ao Financeiro resolver obrigações reais (ADV17 / V67 CF03)
  const dealCur = await data(get('deals/' + dealId, seller));
  await data(command(seller, 'show.phase.set', {
    context: workspace.nine, id: showId, revision: dealCur.shows[0].revision, phase: 'CANCELED', note: 'Cancelamento ensaio',
  }));
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine, showId, area: 'producao', kind: 'EXPENSE', description: 'Produtora bloqueada', amount: '30,00',
  }), 403);
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine, showId, area: 'financeiro', kind: 'EXPENSE', description: 'Custo real cancelamento ADV17', amount: '30,00', nineCost: true,
  }), 200);
  const canceledView = await data(get('production/' + showId, finance));
  assert.equal(canceledView.phase, 'CANCELED');
});

test('E7.2 Contratos R4 · 6 modelos, rascunho, emissão PDF imutável + dedup, stale 409 e emissão/envio NUNCA confirmam Show', async () => {
  await ensureSessions();
  // 1) Verifica 6 modelos-base semeados na organização Nine
  const tplList = await data(get('contract-templates', admin));
  assert(tplList.items.length >= 6);
  for (const id of Object.values(contractTemplate)) {
    assert(tplList.items.some(t => t.id === id), `Modelo base ${id} deve existir`);
  }

  // 2) Cria acordo NÃO confirmado para provar que rascunho, PDF emitido e envio manual NUNCA confirmam o Show!
  const dealCreated = await data(command(seller, 'deal.create', {
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    shows: [
      {
        artistId: artist.nine,
        title: 'Show Contrato R4 ' + randomUUID().slice(0, 5),
        venueId: venue.common,
        commercialDate: '2027-08-15',
        clockTime: '22:00',
        durationMinutes: 90,
        pricingComposition: 'GLOBAL',
        price: '15000,00',
      },
    ],
  }));
  const dealId = dealCreated.id;

  // Inicia rascunho contratual
  const initRes = await data(command(seller, 'contract.draft.init', {
    context: workspace.nine, dealId, templateId: contractTemplate.comercial,
  }));
  const ws1 = await data(get('contracts/' + dealId, seller));
  assert.equal(ws1.canEdit, true);
  assert.equal(ws1.canManageTemplates, false);
  assert.equal(ws1.draft.stale, false);

  // Salva personalização com cláusula extra + Rider (Anexo A)
  const customClauses = [
    ...ws1.draft.clauses,
    {
      group: 'FINAL',
      title: 'Cláusula especial de ensaio ' + randomUUID().slice(0, 4),
      body: 'Cláusula personalizada para validar edição e PDF imutável.',
    },
  ];
  const saved = await data(command(seller, 'contract.draft.save', {
    context: workspace.nine,
    dealId,
    revision: initRes.revision,
    syncCommercial: true,
    clauses: customClauses,
  }));

  // Concorrência otimista 409 com revisão antiga
  await data(command(seller, 'contract.draft.save', {
    context: workspace.nine, dealId, revision: initRes.revision, clauses: customClauses,
  }), 409);

  // Emite versão v1 -> gera PDF 1.4 privado real + SHA-256
  const v1 = await data(command(seller, 'contract.version.issue', {
    context: workspace.nine, dealId, revision: saved.revision, requestId: 'iss1-' + randomUUID().slice(0, 8),
  }));
  assert.equal(v1.versionNumber, 1);
  assert.equal(v1.deduplicated, false);

  // Re-emissão idêntica deduplica sem criar v2
  const v1Dup = await data(command(seller, 'contract.version.issue', {
    context: workspace.nine, dealId, revision: saved.revision, requestId: 'iss2-' + randomUUID().slice(0, 8),
  }));
  assert.equal(v1Dup.versionNumber, 1);
  assert.equal(v1Dup.deduplicated, true);

  // Baixa PDF privado e valida %PDF-1.4, watermark, Anexo A e SHA-256
  const pdfRes = await downloadDoc(seller, v1.documentId);
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 8).toString('ascii'), '%PDF-1.4');
  assert.match(pdfBuf.toString('latin1'), /MINUTA SINT/);
  assert.match(pdfBuf.toString('latin1'), /ANEXO A/);
  assert.equal(createHash('sha256').update(pdfBuf).digest('hex'), pdfRes.headers.get('x-document-sha256'));

  // Marca envio manual
  await data(command(seller, 'contract.version.markSent', {
    context: workspace.nine, dealId, versionId: v1.id, note: 'Enviado por e-mail',
  }));

  // INVARIANTE INVIOLÁVEL: Show continua NÃO confirmado!
  const dealAfterContract = await data(get('deals/' + dealId, seller));
  assert.equal(dealAfterContract.shows[0].confirmed, false, 'Emitir/enviar minuta NUNCA confirma Show');
  assert.equal(dealAfterContract.evidences.length, 0);

  // Alteração na Ficha Comercial torna o rascunho STALE e bloqueia emissão (409) até sincronizar!
  await data(command(seller, 'show.schedule.update', {
    context: workspace.nine,
    id: dealAfterContract.shows[0].id,
    revision: dealAfterContract.shows[0].revision,
    commercialDate: '2027-08-22',
    clockTime: '23:00',
    overnight: false,
  }));
  const wsStale = await data(get('contracts/' + dealId, seller));
  assert.equal(wsStale.draft.stale, true);
  assert.equal(wsStale.versions[0].commercialChangedSinceIssue, true);
  await data(command(seller, 'contract.version.issue', {
    context: workspace.nine, dealId, revision: wsStale.draft.revision, requestId: 'stale-' + randomUUID().slice(0, 8),
  }), 409);

  // Após sincronizar, emite v2 mantendo v1 imutável
  const synced = await data(command(seller, 'contract.draft.save', {
    context: workspace.nine, dealId, revision: wsStale.draft.revision, syncCommercial: true, clauses: wsStale.draft.clauses,
  }));
  const v2 = await data(command(seller, 'contract.version.issue', {
    context: workspace.nine, dealId, revision: synced.revision, requestId: 'iss-v2-' + randomUUID().slice(0, 8),
  }));
  assert.equal(v2.versionNumber, 2);
  assert.notEqual(v2.documentId, v1.documentId);
  const wsAfterV2 = await data(get('contracts/' + dealId, seller));
  assert.equal(wsAfterV2.versions.length, 2);
  assert.equal(wsAfterV2.versions.find(v => v.versionNumber === 1).commercialSnapshot.shows[0].commercialDate, '2027-08-15');
  assert.equal(wsAfterV2.versions.find(v => v.versionNumber === 2).commercialSnapshot.shows[0].commercialDate, '2027-08-22');
});

test('E7.2 Contratos R4 · biblioteca de modelos exclusiva ADMIN Nine, versões imutáveis e proteção R03 em pacote misto', async () => {
  await ensureSessions();
  // Vendedor recebe 403 em TODAS as operações de administração de modelos
  await data(command(seller, 'contract.template.create', {
    context: workspace.nine,
    name: 'Tentativa Vendedor',
    eventKind: 'COMERCIAL',
    clauses: [{ group: 'OBJECT', title: 'Objeto', body: 'Texto' }],
  }), 403);
  await data(command(seller, 'contract.template.duplicate', {
    context: workspace.nine, templateId: contractTemplate.comercial,
  }), 403);
  await data(command(seller, 'contract.template.archive', {
    context: workspace.nine, templateId: contractTemplate.comercial, revision: 0, active: false,
  }), 403);
  await data(get('contract-templates/' + contractTemplate.comercial, seller), 403);

  // ADMIN cria, edita (v1 -> v2 imutável), duplica, arquiva e salva-como-modelo a partir de um rascunho
  const tplName = 'Modelo ADMIN ' + randomUUID().slice(0, 5);
  const createdTpl = await data(command(admin, 'contract.template.create', {
    context: null,
    name: tplName,
    eventKind: 'CORPORATIVO',
    hint: 'Modelo corporativo de ensaio',
    clauses: [
      { group: 'OBJECT', title: 'Objeto corporativo', body: 'Apresentação corporativa padrão.' },
      { group: 'PRICE', title: 'Preço', body: 'Pagamento conforme quadro comercial.' },
    ],
  }));
  assert.equal(createdTpl.versionNumber, 1);

  // Nome duplicado rejeita com 409
  await data(command(admin, 'contract.template.create', {
    context: null,
    name: tplName,
    eventKind: 'CORPORATIVO',
    clauses: [{ group: 'OBJECT', title: 'Objeto', body: 'Duplicado' }],
  }), 409);

  // Vincula rascunho ao modelo v1 e depois ADMIN edita modelo para v2 -> rascunho segue em v1 com aviso de atualização!
  const draftInit = await data(command(admin, 'contract.draft.init', {
    context: null, dealId: fixtureDeal.confirmed, templateId: createdTpl.id,
  }));
  assert(draftInit.id);
  const updatedTpl = await data(command(admin, 'contract.template.update', {
    context: null,
    templateId: createdTpl.id,
    revision: createdTpl.revision,
    name: tplName,
    eventKind: 'CORPORATIVO',
    clauses: [
      { group: 'OBJECT', title: 'Objeto corporativo', body: 'Texto atualizado na v2.' },
      { group: 'PRICE', title: 'Preço', body: 'Pagamento conforme quadro comercial.' },
      { group: 'FINAL', title: 'Foro', body: 'Cláusula adicional na v2.' },
    ],
  }));
  assert.equal(updatedTpl.versionNumber, 2);

  const wsCheck = await data(get('contracts/' + fixtureDeal.confirmed, admin));
  assert.equal(wsCheck.draft.templateVersionNumber, 1);
  assert.equal(wsCheck.draft.latestTemplateVersionNumber, 2);
  assert.equal(wsCheck.draft.templateUpdated, true);

  // Salvar-como-modelo a partir do rascunho copia apenas textos (ZERO campos do cliente/show!)
  const fromDraftName = 'Do Rascunho ' + randomUUID().slice(0, 5);
  const savedFromDraft = await data(command(admin, 'contract.template.saveFromDraft', {
    context: null,
    dealId: fixtureDeal.confirmed,
    name: fromDraftName,
    eventKind: 'COMERCIAL',
    reviewedConfirmed: true,
  }));
  const detailFromDraft = await data(get('contract-templates/' + savedFromDraft.id, admin));
  assert.equal(detailFromDraft.name, fromDraftName);
  assert(!JSON.stringify(detailFromDraft.clauses).includes('Festival Pedra Clara'));

  // Duplicar e arquivar
  const dup = await data(command(admin, 'contract.template.duplicate', {
    context: null, templateId: savedFromDraft.id,
  }));
  await data(command(admin, 'contract.template.archive', {
    context: null, templateId: dup.id, revision: dup.revision, active: false,
  }));

  // R03 em pacote misto: Elisa (SELLER só de Sol da Serra, não Banda Horizonte) e Gestão (escopo parcial Sol da Serra)
  // NÃO podem abrir, editar nem baixar PDF da minuta do pacote misto (fixtureDeal.packageOpen tem Sol + Banda Horizonte)!
  const pkgInit = await data(command(seller, 'contract.draft.init', {
    context: workspace.nine, dealId: fixtureDeal.packageOpen, templateId: contractTemplate.festival,
  }));
  const pkgV1 = await data(command(seller, 'contract.version.issue', {
    context: workspace.nine, dealId: fixtureDeal.packageOpen, revision: pkgInit.revision,
    requestId: 'pkg-r03-' + randomUUID().slice(0, 8),
  }));
  // Gestor (só tem escopo de Sol da Serra, não Banda Horizonte): vê parcialmente o pacote mas NÃO acessa minuta comum nem PDF!
  await data(get('contracts/' + fixtureDeal.packageOpen, manager), 404);
  await data(command(manager, 'contract.draft.init', {
    context: workspace.nine, dealId: fixtureDeal.packageOpen,
  }), 403);
  assert.equal((await downloadDoc(manager, pkgV1.documentId)).status, 404);
  // Seller (escopo integral de ambos os artistas) baixa normalmente!
  assert.equal((await downloadDoc(seller, pkgV1.documentId)).status, 200);
});

test('E72-R01 · isolamento de comprovante por ownerTeamId com duas equipes no mesmo Show, troca de responsabilidade e órfão NULL', async () => {
  await ensureSessions();
  const { dealId, showId } = await createConfirmedShow({
    title: 'E72-R01 Isolamento ' + randomUUID().slice(0, 5),
    commercialDate: '2027-09-10',
    assignElisa: true,
  });

  // 1) Equipe Nine (Elisa) envia comprovante ANTES de vincular a um lançamento
  const upNine = await uploadProof(elisa, {
    showId,
    context: workspace.nine,
    fileName: 'comprovante-equipe-nine.png',
  });
  assert.equal(upNine.status, 201);
  const proofNine = await upNine.json();

  // Equipe Nine anexa o próprio comprovante ao seu custo -> permitido (200)
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Despesa Nine com comprovante próprio',
    amount: '120,00',
    receiverId: key(102),
    proofDocumentId: proofNine.id,
  }));

  // 2) ADMIN vincula o artista à equipe externa, concede escopo operacional à equipe externa e muda a responsabilidade do Show
  //    Agora DUAS equipes têm autorização legítima sobre seus respectivos custos no MESMO Show!
  await data(command(admin, 'artist.link', {
    context: null,
    teamId: workspace.external,
    artistId: artist.nine,
  }));
  const extLinks = async (role, active, artistIds) => {
    const mauro = await data(get('people/' + key(107), admin));
    const current = mauro?.memberships?.find(m => m.teamId === workspace.external && m.role === role);
    await data(command(admin, 'membership.set', {
      context: null,
      personId: key(107),
      teamId: workspace.external,
      role,
      active,
      artistIds,
      expectedRevision: current ? current.revision : null,
      reason: 'Ensaio E72-R01 duas equipes no mesmo show',
    }));
  };

  try {
    await extLinks('PRODUCER', true, [artist.nine]);
    await extLinks('FINANCE', true, [artist.nine]);

    const showBeforeShift = await data(get('production/' + showId, admin));
    await data(command(admin, 'production.assign', {
      context: null,
      showId,
      showRevision: showBeforeShift.revision,
      productionMode: 'EXTERNAL',
      productionTeamId: workspace.external,
      productionResponsiblePersonId: key(107),
      financeMode: 'EXTERNAL',
      financeTeamId: workspace.external,
    }));

    // 3) Equipe externa envia seu próprio comprovante (antes de vincular a lançamento!)
    const extBytes = Buffer.concat([SAMPLE_PNG_BYTES, Buffer.from('ext-marker')]);
    const upExt = await uploadProof(extManager, {
      showId,
      context: workspace.external,
      fileName: 'comprovante-equipe-externa.png',
      bytes: extBytes,
    });
    assert.equal(upExt.status, 201);
    const proofExt = await upExt.json();

    // 4) Vínculo cruzado estritamente NEGADO (404):
    //    - Equipe externa tenta anexar comprovante da Nine
    await data(command(extManager, 'production.entry.save', {
      context: workspace.external,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: 'Tentativa externa com comprovante alheio',
      amount: '80,00',
      proofDocumentId: proofNine.id,
    }), 404);
    //    - Equipe Nine (Financeiro com aceite nineCost) tenta anexar comprovante externo ainda sem vínculo
    await data(command(finance, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'financeiro',
      kind: 'EXPENSE',
      description: 'Tentativa Nine com comprovante externo',
      amount: '90,00',
      nineCost: true,
      proofDocumentId: proofExt.id,
    }), 403); // A10 rejeita o lançamento novo antes de consultar o documento.

    //    - Equipe externa anexa o próprio comprovante -> 200 OK
    await data(command(extManager, 'production.entry.save', {
      context: workspace.external,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: 'Despesa externa com comprovante próprio',
      amount: '180,00',
      proofDocumentId: proofExt.id,
    }));

    // 5) GET direto por ID: isolamento estrito entre equipes + continuidade histórica D03/G08 após troca de responsabilidade!
    assert.equal((await downloadDoc(extManager, proofNine.id)).status, 404, 'Equipe externa não pode baixar comprovante da Nine');
    assert.equal((await downloadDoc(extManager, proofExt.id)).status, 200, 'Equipe externa baixa seu próprio comprovante');

    assert.equal((await downloadDoc(finance, proofExt.id)).status, 404, 'Equipe Nine (Financeiro) não pode baixar comprovante externo');
    assert.equal((await downloadDoc(manager, proofExt.id)).status, 404, 'Equipe Nine (Gestão) não pode baixar comprovante externo');
    assert.equal((await downloadDoc(elisa, proofExt.id)).status, 404, 'Equipe Nine (Produtora) não pode baixar comprovante externo');

    // Continuidade histórica: após troca de responsabilidade para equipe externa, Nine mantém leitura legítima de seu próprio comprovante
    assert.equal((await downloadDoc(elisa, proofNine.id)).status, 200, 'Uploader da equipe proprietária mantém acesso histórico');
    assert.equal((await downloadDoc(finance, proofNine.id)).status, 200, 'Financeiro da equipe proprietária mantém acesso histórico');
    assert.equal((await downloadDoc(manager, proofNine.id)).status, 200, 'Gestor da equipe proprietária mantém acesso histórico');

    // Artista e Vendedor continuam bloqueados (404) em ambos os comprovantes
    assert.equal((await downloadDoc(artistUser, proofNine.id)).status, 404);
    assert.equal((await downloadDoc(artistUser, proofExt.id)).status, 404);
    assert.equal((await downloadDoc(seller, proofNine.id)).status, 404);
    assert.equal((await downloadDoc(seller, proofExt.id)).status, 404);

    // Metadados na ficha de Produção respeitam estritamente ownerTeamId
    const detailExt = await data(get('production/' + showId, extManager));
    assert(detailExt.entries.some(e => e.proofDocument?.id === proofExt.id));
    assert(!detailExt.entries.some(e => e.proofDocument?.id === proofNine.id));
    const detailNine = await data(get('production/' + showId, finance));
    assert.equal(detailNine.canEditFinance, false);
    assert(detailNine.entries.some(e => e.proofDocument?.id === proofNine.id));
    assert(!detailNine.entries.some(e => e.proofDocument?.id === proofExt.id));

    // ADMIN Nine: acesso transversal (context=null) lê ambos; em contexto de equipe específica respeita a equipe ativa!
    assert.equal((await downloadDoc(admin, proofNine.id)).status, 200);
    assert.equal((await downloadDoc(admin, proofExt.id)).status, 200);
    await data(command(admin, 'context', { teamId: workspace.nine }));
    assert.equal((await downloadDoc(admin, proofNine.id)).status, 200);
    assert.equal((await downloadDoc(admin, proofExt.id)).status, 404);
    await data(command(admin, 'context', { teamId: null }));

    // 6) Comprovante legado órfão (ownerTeamId = NULL): negado a todos os não-ADMIN (404) e vedado para vínculo; ADMIN reconcilia (200)
    const orphanId = randomUUID();
    const db = await mariadb.createConnection(dbConfig());
    try {
      const [row] = await db.query('SELECT storageKey, sha256, byteSize FROM PrivateDocument WHERE id = ?', [proofNine.id]);
      const orphanKey = row.storageKey;
      // Criar cópia com storageKey único reaproveitando o mesmo arquivo? Não: usar upload real e zerar ownerTeamId em SQL para simular legado órfão!
      assert(orphanKey);
    } finally {
      await db.end();
    }
    const upOrphan = await uploadProof(elisa, { showId, context: workspace.nine, fileName: 'legado-orfao.png' });
    // Elisa não pode fazer upload após troca de responsabilidade -> usar ADMIN para gerar o arquivo físico e simular legado com ownerTeamId=NULL!
    assert.equal(upOrphan.status, 403);
    const upOrphanAdmin = await uploadProof(admin, { showId, context: null, fileName: 'legado-orfao.png' });
    assert.equal(upOrphanAdmin.status, 201);
    const orphanDoc = await upOrphanAdmin.json();
    const db2 = await mariadb.createConnection(dbConfig());
    try {
      await db2.query('UPDATE PrivateDocument SET ownerTeamId = NULL WHERE id = ?', [orphanDoc.id]);
    } finally {
      await db2.end();
    }
    assert.equal((await downloadDoc(elisa, orphanDoc.id)).status, 404, 'Órfão sem ownerTeamId negado à produtora');
    assert.equal((await downloadDoc(finance, orphanDoc.id)).status, 404, 'Órfão sem ownerTeamId negado ao financeiro');
    assert.equal((await downloadDoc(extManager, orphanDoc.id)).status, 404, 'Órfão sem ownerTeamId negado à equipe externa');
    await data(command(extManager, 'production.entry.save', {
      context: workspace.external,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: 'Tentativa vínculo órfão',
      amount: '50,00',
      proofDocumentId: orphanDoc.id,
    }), 404);
    assert.equal((await downloadDoc(admin, orphanDoc.id)).status, 200, 'ADMIN Nine transversal acessa órfão para reconciliação');
    assert(dealId && orphanId);
  } finally {
    await data(command(admin, 'context', { teamId: null }));
    await extLinks('PRODUCER', false, []);
    await extLinks('FINANCE', false, []);
  }
});

test('E72-R02 · autoridade server-side sobre funding/costCategory, bloqueio de quitação fictícia pela Produção e coerência de saldo', async () => {
  await ensureSessions();
  const { showId } = await createConfirmedShow({
    title: 'E72-R02 Alcada Funding ' + randomUUID().slice(0, 5),
    commercialDate: '2027-09-20',
    assignElisa: true,
  });

  // 1) Reprodução na CRIAÇÃO: produtora (area=producao) tentando gravar funding NINE_PAID / OTHER_PAID / REFUND ou costCategory OWN/LOGISTICS -> 403!
  for (const badFunding of ['NINE_PAID', 'OTHER_PAID', 'REFUND']) {
    await data(command(elisa, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: `Bypass ${badFunding}`,
      amount: '500,00',
      receiverId: key(102),
      funding: badFunding,
    }), 403);
  }
  for (const badCat of ['OWN', 'LOGISTICS']) {
    await data(command(elisa, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: `Bypass ${badCat}`,
      amount: '500,00',
      receiverId: key(102),
      costCategory: badCat,
    }), 403);
  }
  const emptyCheck = await data(get('production/' + showId, finance));
  assert.equal(emptyCheck.entries.length, 0);
  assert.equal(emptyCheck.totals.dueCents, '0');
  assert.equal(emptyCheck.totals.previouslyPaidCents, '0');

  // 2) Produtora cria custo ordinário não quitado -> funding=DUE, costCategory=UNCLASSIFIED, dueCents=500,00
  const created = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Som adicional',
    amount: '500,00',
    receiverId: key(102),
  }));
  const afterCreate = await data(get('production/' + showId, finance));
  assert.equal(afterCreate.entries[0].funding, 'DUE');
  assert.equal(afterCreate.entries[0].costCategory, 'UNCLASSIFIED');
  assert.equal(afterCreate.totals.dueCents, '50000');
  assert.equal(afterCreate.totals.previouslyPaidCents, '0');

  // 3) Reprodução na ALTERAÇÃO: produtora tenta alterar funding ou costCategory via POST direto -> 403 e saldo inalterado!
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: created.id,
    entryRevision: created.revision,
    kind: 'EXPENSE',
    description: 'Som adicional',
    amount: '500,00',
    receiverId: key(102),
    funding: 'NINE_PAID',
  }), 403);
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: created.id,
    entryRevision: created.revision,
    kind: 'EXPENSE',
    description: 'Som adicional',
    amount: '500,00',
    receiverId: key(102),
    funding: 'OTHER_PAID',
  }), 403);
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: created.id,
    entryRevision: created.revision,
    kind: 'EXPENSE',
    description: 'Som adicional',
    amount: '500,00',
    receiverId: key(102),
    costCategory: 'LOGISTICS',
  }), 403);

  // Negativos por papel/contexto: produtora, vendedor, gestor, artista e externo tentando area='financeiro' -> 403!
  for (const [actor, ctx] of [
    [elisa, workspace.nine],
    [seller, workspace.nine],
    [manager, workspace.nine],
    [artistUser, workspace.nine],
    [extManager, workspace.external],
  ]) {
    await data(command(actor, 'production.entry.save', {
      context: ctx,
      showId,
      area: 'financeiro',
      entryId: created.id,
      entryRevision: created.revision,
      kind: 'EXPENSE',
      description: 'Tentativa indevida financeiro',
      amount: '500,00',
      receiverId: key(102),
      funding: 'NINE_PAID',
      note: 'Invasão',
    }), 403);
  }

  // Confirma saldo/previouslyPaid intocados após todas as tentativas bloqueadas
  const afterDenied = await data(get('production/' + showId, finance));
  assert.equal(afterDenied.totals.dueCents, '50000');
  assert.equal(afterDenied.totals.previouslyPaidCents, '0');

  // 4) Edição neutra pela produtora (alterando valor/descrição) continua direta (200) e mantém funding=DUE
  const neutralEdit = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: created.id,
    entryRevision: created.revision,
    kind: 'EXPENSE',
    description: 'Som adicional revisado',
    amount: '550,00',
    receiverId: key(102),
  }));

  // 5) Financeiro classifica economicamente (LOGISTICS) com trilha de histórico; edição neutra posterior da produtora PRESERVA classificação!
  const finClassified = await data(command(finance, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'financeiro',
    entryId: created.id,
    entryRevision: neutralEdit.revision,
    kind: 'EXPENSE',
    description: 'Som adicional revisado',
    amount: '550,00',
    receiverId: key(102),
    costCategory: 'LOGISTICS',
  }));
  const afterNeutralPreserve = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: created.id,
    entryRevision: finClassified.revision,
    kind: 'EXPENSE',
    description: 'Som adicional revisado 2',
    amount: '550,00',
    receiverId: key(102),
  }));
  const checkPreserved = await data(get('production/' + showId, finance));
  assert.equal(checkPreserved.entries[0].costCategory, 'LOGISTICS');
  assert(checkPreserved.history.some(h => h.label === 'Situação financeira do custo atualizada'));

  // Produtora tentar reverter costCategory de LOGISTICS para UNCLASSIFIED -> 403!
  await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    entryId: created.id,
    entryRevision: afterNeutralPreserve.revision,
    kind: 'EXPENSE',
    description: 'Som adicional revisado 2',
    amount: '550,00',
    receiverId: key(102),
    costCategory: 'UNCLASSIFIED',
  }), 403);

  // 6) Positivo Financeiro: pagamento parcial real (200,00 de 550,00) + proteção contra duplicação com NINE_PAID (409)
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine,
    showId,
    entryId: created.id,
    amount: '200,00',
    date: '2027-09-21',
    partial: true,
  }));
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'financeiro',
    entryId: created.id,
    entryRevision: afterNeutralPreserve.revision,
    kind: 'EXPENSE',
    description: 'Som adicional revisado 2',
    amount: '550,00',
    receiverId: key(102),
    funding: 'NINE_PAID',
    note: 'Não pode duplicar pagamento ativo',
  }), 409);

  // 7) Registrar Nine como destinatário NÃO equivale a baixa, nem permite pagamento Nine→Nine!
  const ninePayee = await data(command(elisa, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Passagem aérea Nine',
    amount: '800,00',
    receiverIsNineOrg: true,
  }));
  const beforeNineRealPay = await data(get('production/' + showId, finance));
  assert.equal(beforeNineRealPay.totals.costCents, '135000');
  assert.equal(beforeNineRealPay.totals.paidCents, '20000');
  assert.equal(beforeNineRealPay.totals.dueCents, '115000', 'Nine como destinatário não suprime saldo devido');
  assert.equal(beforeNineRealPay.totals.previouslyPaidCents, '0');

  // Financeiro liquida passagem via fato real de pagamento externo (alreadyPaid=true), sem transferência Nine→Nine
  await data(command(finance, 'production.payment.record', {
    context: workspace.nine,
    showId,
    entryId: ninePayee.id,
    amount: '800,00',
    date: '2027-09-18',
    recipientName: 'Companhia Aérea Fictícia',
    alreadyPaid: true,
  }));

  // Quitação prévia excepcional pelo Financeiro exige justificativa (422 sem note; 200 com note e trilha auditada)
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'financeiro',
    kind: 'EXPENSE',
    description: 'Despesa histórica liquidada externamente',
    amount: '300,00',
    funding: 'OTHER_PAID',
  }), 422);
  await data(command(finance, 'production.entry.save', {
    context: workspace.nine,
    showId,
    area: 'financeiro',
    kind: 'EXPENSE',
    description: 'Despesa histórica liquidada externamente',
    amount: '300,00',
    funding: 'OTHER_PAID',
    note: 'Liquidado diretamente fora do caixa conforme recibo conferido',
  }));

  const finalTotals = (await data(get('production/' + showId, finance))).totals;
  assert.equal(finalTotals.costCents, '165000');
  assert.equal(finalTotals.paidCents, '100000');
  assert.equal(finalTotals.previouslyPaidCents, '30000');
  assert.equal(finalTotals.dueCents, '35000');
});

test('V96.1 B2 · riders independentes (H94-02) e busca remota de pessoas com ACL (H94-07)', async () => {
  await ensureSessions();
  const artistBefore = await data(get('artists/' + artist.nine, admin));

  // 1) Atualiza apenas o rider de camarim sem apagar o rider técnico existente
  await data(command(admin, 'artist.commercial.update', {
    context: null,
    id: artist.nine,
    defaultHospitalityRiderTitle: 'Rider de Camarim V96',
    defaultHospitalityRiderText: 'Água mineral sem gás, frutas frescas e 4 toalhas.',
  }));
  const artistAfter = await data(get('artists/' + artist.nine, admin));
  assert.equal(artistAfter.defaultRiderTitle, artistBefore.defaultRiderTitle, 'Rider técnico deve permanecer intacto');
  assert.equal(artistAfter.defaultHospitalityRiderTitle, 'Rider de Camarim V96');

  try {
    // 2) Novo show herda ambos os riders independentemente e emite Anexo A + Anexo B no contrato
    const { dealId, showId } = await createConfirmedShow({
      title: 'Dual Rider V96 ' + randomUUID().slice(0, 5),
      commercialDate: '2027-11-12',
    });
    const dealDetail = await data(get('deals/' + dealId, admin));
    assert.equal(dealDetail.shows[0].conditions.hospitalityRiderTitle, 'Rider de Camarim V96');
    const prodDetail = await data(get('production/' + showId, elisa));
    assert.equal(prodDetail.hospitalityRiderTitle, 'Rider de Camarim V96');

    await data(command(admin, 'contract.draft.init', { context: null, dealId }));
    const ws = await data(get('contracts/' + dealId, admin));
    assert.ok(ws.draft.clauses.some(c => c.group === 'HOSPITALITY_RIDER'), 'Rascunho deve incluir Anexo B · Rider de camarim');
    const issued = await data(command(admin, 'contract.version.issue', {
      context: null, dealId, revision: ws.draft.revision, requestId: 'v96-dual-' + randomUUID().slice(0, 8),
    }));
    const wsAfter = await data(get('contracts/' + dealId, admin));
    const ver = wsAfter.versions.find(v => v.id === issued.id);
    const pdfRes = await fetch(requestOrigin + '/api/foundation/documents/' + ver.document.id, { headers: { cookie: admin } });
    assert.equal(pdfRes.status, 200);
    const pdfText = Buffer.from(await pdfRes.arrayBuffer()).toString('latin1');
    assert.match(pdfText, /ANEXO B/);

    // 3) Busca remota de pessoas (/api/foundation/picker?kind=person) respeita ACL
    const pickerOk = await data(get(`picker?kind=person&showId=${showId}&q=Elisa`, elisa));
    assert.ok(Array.isArray(pickerOk.items) && pickerOk.items.length >= 1);
    assert.equal(typeof pickerOk.totalCount, 'number');

    const pickerCareer = await data(get(`picker?kind=person&artistId=${artist.nine}&q=Sol`, admin));
    assert.ok(Array.isArray(pickerCareer.items));

    // Artista restrito ou gestor externo sem acesso ao show Nine recebe 403/404
    const artistDenied = await get(`picker?kind=person&showId=${showId}&q=Elisa`, artistUser);
    assert.ok([403, 404].includes(artistDenied.status), `Artista não pode consultar catálogo de pessoas (${artistDenied.status})`);
    const extDenied = await get(`picker?kind=person&showId=${showId}&q=Elisa`, extManager);
    assert.ok([403, 404].includes(extDenied.status), `Gestor externo não pode consultar catálogo da Nine (${extDenied.status})`);
  } finally {
    // Restaura rider de camarim para o estado original (null) para preservar seed limpo
    await data(command(admin, 'artist.commercial.update', {
      context: null,
      id: artist.nine,
      defaultHospitalityRiderTitle: artistBefore.defaultHospitalityRiderTitle ?? null,
      defaultHospitalityRiderText: artistBefore.defaultHospitalityRiderText ?? null,
    }));
  }
});
