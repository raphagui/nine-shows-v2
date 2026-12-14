import assert from 'node:assert/strict';
import test from 'node:test';
import { ARTISTS, ROLES, addDeal, addEvidence, changePhase, configureEnvironment, findShow } from '../src/domain.mjs';
import { economic, savePrices, termsOf } from '../src/economics.mjs';
import { HO05_ARTISTS, HO05_ROLES, ho05Seed } from '../src/ho05-demo.mjs';
import {
  balance,
  entryPaymentDetails,
  productionRecord,
  registerPerson,
  saveDestination,
  saveEntry,
  savePayment,
  searchPeople,
} from '../src/production.mjs';
import { agreedQuote, payAgreed, readyToClose, reviseSection } from '../src/r1-agreement.mjs';
import { financeShow } from '../src/r1-finance.mjs';
import {
  accountReceipts,
  markReceived,
  receiptHolder,
  receiptKey,
  reviewSignal,
  saveReceipt,
  suggestSignalInstallment,
} from '../src/receipts.mjs';
import { seed } from '../src/seed.mjs';
import {
  attributeReceipt,
  closeAccount,
  distributeDealReceipts,
  position,
  receiptAllocation,
  receiptPosition,
  suggestReceiptDistribution,
} from '../src/settlement.mjs';

const showInput = (fields) => ({
  venueId: '',
  time: '',
  city: 'São Paulo',
  address: '',
  contact: '',
  ...fields,
});

function withHo05(fn) {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    return fn(ho05Seed());
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

test('PF-L02 · divergência de Pix exige destinationVersion presente e vigente em savePayment', () => {
  const state = seed();
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'l02-team',
    personId: 'bia',
    description: 'Luz',
    amount: '400',
    costDestination: 'PIX-PONTUAL-L02',
    costDestinationType: 'pix',
    updatePix: false,
  });
  const entry = productionRecord(state, 'aurora').entries.find((e) => e.id === 'l02-team');
  const details = entryPaymentDetails(state, entry);
  assert.equal(details.divergent, true);

  // Sem destinationVersion -> bloqueia
  assert.throws(
    () =>
      savePayment(state, 'aurora', 'finance', {
        requestId: 'l02-missing-ver',
        entryId: entry.id,
        date: '2026-12-03',
        amount: '400',
        destinationChoice: 'recorded',
        destination: 'PIX-PONTUAL-L02',
        destinationType: 'pix',
      }),
    /Recarregue e confira/,
  );

  // Com destinationVersion obsoleta -> bloqueia
  assert.throws(
    () =>
      savePayment(state, 'aurora', 'finance', {
        requestId: 'l02-stale-ver',
        entryId: entry.id,
        date: '2026-12-03',
        amount: '400',
        destinationChoice: 'recorded',
        destinationVersion: 'stale-version',
        destination: 'PIX-PONTUAL-L02',
        destinationType: 'pix',
      }),
    /Recarregue e confira/,
  );

  // Após alterar cadastro de Bia, versão anterior fica obsoleta
  const vBefore = details.version;
  saveDestination(state, 'aurora', 'lia', 'producao', 'bia', 'PIX-BIA-V2');
  assert.throws(
    () =>
      savePayment(state, 'aurora', 'finance', {
        requestId: 'l02-after-change',
        entryId: entry.id,
        date: '2026-12-03',
        amount: '400',
        destinationChoice: 'current',
        destinationVersion: vBefore,
        destination: 'PIX-BIA-V2',
        destinationType: 'pix',
      }),
    /Recarregue e confira/,
  );

  // Versão atual válida -> registra
  const vCurrent = entryPaymentDetails(state, entry).version;
  savePayment(state, 'aurora', 'finance', {
    requestId: 'l02-valid',
    entryId: entry.id,
    date: '2026-12-03',
    amount: '400',
    destinationChoice: 'current',
    destinationVersion: vCurrent,
    destination: 'PIX-BIA-V2',
    destinationType: 'pix',
  });
  const updatedEntry = productionRecord(state, 'aurora').entries.find((e) => e.id === 'l02-team');
  assert.equal(balance(updatedEntry), 0n);
});

test('PF-H06 · microtexto da mesa de pagamentos reflete valores pagos ou acertados', () => withHo05((state) => {
  const show = findShow(state, 'ho05-aimi-noite').show;
  const html = financeShow(state, { role: 'bruno', financeTab: 'payments' }, show);
  assert.match(html, /Registre os valores já pagos ou acertados\./);
}));

test('PF-C07 · sinal confirmado abate parcelas elegíveis sem duplicar recebimentos e preserva planos pós-sinal e excessos', () => withHo05((state) => {
  const clientId = state.clients[0].id;
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId,
    priceMode: 'individual',
    total: '1500,00',
    installments: [
      { id: 'c07-p1', source: 'amount', amount: '500,00', date: '2026-08-05' },
      { id: 'c07-p2', source: 'amount', amount: '1000,00', date: '2026-08-20' },
    ],
    shows: [
      showInput({
        id: 'c07-keevin',
        artist: 'DJ Keevin',
        title: 'Baile C07',
        date: '2026-08-25',
        city: 'São Paulo',
        pricingMode: 'fee',
        fee: '1500,00',
      }),
    ],
  });
  const ev = addEvidence(state, deal, 'samyr', {
    type: 'signal',
    scope: ['c07-keevin'],
    amount: '500,00',
    paidAt: '2026-08-05',
  });
  const show = deal.shows[0];

  // Sugestão inteligente identifica a 1ª parcela
  const before = accountReceipts(deal, show, state);
  assert.equal(suggestSignalInstallment(deal, before, ev), deal.installments[0].id);

  // Mesmo confirmando o sinal SEM installmentId explícito, abate a 1ª parcela sem duplicar
  reviewSignal(state, show.id, 'bruno', {
    signalId: ev.id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
  });
  const afterSignal = accountReceipts(deal, show, state);
  assert.equal(afterSignal.received, 50000n);
  assert.equal(afterSignal.remaining, 100000n);
  assert.equal(afterSignal.installments[0].allocated, 50000n);
  assert.equal(afterSignal.installments[0].remaining, 0n);
  assert.equal(afterSignal.installments[0].quote, '');
  assert.equal(afterSignal.installments[1].remaining, 100000n);
  assert.ok(afterSignal.installments[1].quote);

  // 1-clique quita a 2ª parcela
  markReceived(state, show.id, 'bruno', {
    requestId: 'c07-p2',
    installmentId: afterSignal.installments[1].id,
    quote: afterSignal.installments[1].quote,
    date: '2026-08-20',
    book: 'internal',
    holder: 'nine-organization',
  });
  const settled = accountReceipts(deal, show, state);
  assert.equal(settled.received, 150000n);
  assert.equal(settled.remaining, 0n);
  assert.equal(settled.installments.every((i) => i.quote === ''), true);

  // Excedente real explícito via saveReceipt continua permitido
  saveReceipt(state, show.id, 'bruno', {
    requestId: 'c07-excess',
    amount: '100,00',
    date: '2026-08-21',
    book: 'internal',
    holder: 'nine-organization',
    note: 'Depósito adicional real do contratante',
  });
  assert.equal(accountReceipts(deal, show, state).remaining, -10000n);

  // Caso B: plano representa apenas o saldo pós-sinal (1.000 de 1.500) -> não abate duas vezes
  const dealPost = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId,
    priceMode: 'individual',
    total: '1500,00',
    installments: [{ id: 'c07-post-p1', source: 'amount', amount: '1000,00', date: '2026-09-20' }],
    shows: [
      showInput({
        id: 'c07-post',
        artist: 'DJ Keevin',
        title: 'Baile Pós-Sinal',
        date: '2026-09-25',
        city: 'São Paulo',
        pricingMode: 'fee',
        fee: '1500,00',
      }),
    ],
  });
  const evPost = addEvidence(state, dealPost, 'samyr', {
    type: 'signal',
    scope: ['c07-post'],
    amount: '500,00',
    paidAt: '2026-09-05',
  });
  const prePost = accountReceipts(dealPost, dealPost.shows[0], state);
  assert.equal(suggestSignalInstallment(dealPost, prePost, evPost), '');
  reviewSignal(state, 'c07-post', 'bruno', {
    signalId: evPost.id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
  });
  const afterPost = accountReceipts(dealPost, dealPost.shows[0], state);
  assert.equal(afterPost.installments[0].remaining, 100000n);
  assert.equal(afterPost.remaining, 100000n);

  // Caso C: sinal maior que a 1ª parcela (700 sobre 500 + 800) -> abate 1ª e parcial da 2ª com 1 único depósito
  const dealOver = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId,
    priceMode: 'individual',
    total: '1300,00',
    installments: [
      { id: 'c07-over-p1', source: 'amount', amount: '500,00', date: '2026-10-05' },
      { id: 'c07-over-p2', source: 'amount', amount: '800,00', date: '2026-10-20' },
    ],
    shows: [
      showInput({
        id: 'c07-over',
        artist: 'DJ Keevin',
        title: 'Baile Sinal Maior',
        date: '2026-10-25',
        city: 'São Paulo',
        pricingMode: 'fee',
        fee: '1300,00',
      }),
    ],
  });
  const evOver = addEvidence(state, dealOver, 'samyr', {
    type: 'signal',
    scope: ['c07-over'],
    amount: '700,00',
    paidAt: '2026-10-05',
  });
  reviewSignal(state, 'c07-over', 'bruno', {
    signalId: evOver.id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
  });
  const afterOver = accountReceipts(dealOver, dealOver.shows[0], state);
  assert.equal(dealOver.receipts.length, 1);
  assert.equal(afterOver.installments[0].remaining, 0n);
  assert.equal(afterOver.installments[1].remaining, 60000n);
}));

test('PF-C09 & PF-C11 · Show novo DJ Keevin (HO05) herda configuração vigente sem saveTerms, custeia 603,26 sem classificação inútil e fecha', () => {
  // Sem inferir 5%/10% universal fora de perfil configurado (fixture técnica seed() sem defaultFee)
  const tech = seed();
  const techDeal = addDeal(tech, 'ana', {
    owner: 'ana',
    terms: '',
    clientId: tech.clients[0].id,
    priceMode: 'individual',
    total: '2000,00',
    shows: [
      showInput({
        id: 'tech-new',
        artist: 'Luna Vale',
        title: 'Show Técnico Novo',
        date: '2026-11-10',
        city: 'Curitiba',
        pricingMode: 'fee',
        fee: '2000,00',
      }),
    ],
  });
  addEvidence(tech, techDeal, 'ana', { type: 'contract', signed: true, scope: ['tech-new'], file: 'contrato.pdf' });
  const techTerms = termsOf(techDeal.shows[0], tech, techDeal);
  assert.equal(techTerms.fee?.units ?? null, null);
  assert.equal(techTerms.commission?.units ?? null, null);

  withHo05((state) => {
    const deal = addDeal(state, 'samyr', {
      owner: 'samyr',
    terms: '',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      total: '1500,00',
      installments: [
        { amount: '500,00', date: '2026-08-01' },
        { amount: '1000,00', date: '2026-08-10' },
      ],
      shows: [
        showInput({
          id: 'c09-keevin',
          artist: 'DJ Keevin',
          title: 'Festa da Faculdade',
          date: '2026-08-15',
          city: 'Campinas',
          pricingMode: 'fee',
          fee: '1500,00',
        }),
      ],
    });
    // Antes de confirmar não há fatos nem termos gravados
    const show = deal.shows[0];
    assert.equal(show.economicTerms, undefined);

    // Confirmação via contrato também herda termos vigentes (sem saveTerms)
    addEvidence(state, deal, 'samyr', {
      type: 'contract',
      signed: true,
      scope: ['c09-keevin'],
      file: 'contrato-faculdade.pdf',
    });
    const t = termsOf(show, state, deal);
    assert.equal(t.scope, 'internal');
    assert.equal(t.holder, 'nine-organization');
    assert.equal(t.payer, 'nine-organization');
    assert.equal(t.fee.units, 100000); // 10% configurado no perfil HO05
    assert.equal(t.commission.units, 100000);
    assert.equal(t.commission.personId, 'ho05-samyr');
    assert.equal(receiptHolder(deal, state), 'nine-organization');

    // PF-C11: custos ordinários em mode='fee' (R$ 603,26) não exigem classificação nem bloqueiam carreira
    const costs = [
      { kind: 'team', requestId: 'k1', description: 'Produtor', amount: '150,00', personId: 'ho05-fabio' },
      { kind: 'team', requestId: 'k2', description: 'Fotógrafo', amount: '200,00', personId: 'ho05-lourenco' },
      { kind: 'expense', requestId: 'k3', description: 'Combustível', amount: '150,00', receiverIdQuery: 'Posto Modelo', costDestination: 'PIX-POSTO' },
      { kind: 'expense', requestId: 'k4', description: 'Pedágio', amount: '46,98', receiverIdQuery: 'Concessionária Sul', costDestination: 'PIX-PEDAGIO' },
      { kind: 'expense', requestId: 'k5', description: 'Alimentação', amount: '56,28', receiverIdQuery: 'Restaurante Praça', costDestination: 'PIX-ALIM' },
    ];
    for (const c of costs) saveEntry(state, 'c09-keevin', 'fabio', 'producao', c);

    // Ajustar Fee e Comissão para 5% (ensaio DJ Keevin)
    reviseSection(state, 'c09-keevin', 'bruno', 'rate', { termsId: termsOf(show, state, deal).id, kind: 'fee', percent: '5' });
    reviseSection(state, 'c09-keevin', 'bruno', 'rate', { termsId: termsOf(show, state, deal).id, kind: 'commission', percent: '5' });

    const calc = economic(state, 'c09-keevin');
    assert.equal(calc.budget, null); // invariante de domínio preservada (settlement.test.mjs:97)
    assert.equal(calc.cost, 60326n);
    assert.equal(calc.deductions.fee, 7500n);
    assert.equal(calc.deductions.commission, 7500n);
    assert.equal(calc.result, 74674n);
    assert.equal(calc.costs.some((c) => c.needsClassification), false);
    const careerLines = calc.lines.filter((l) => l.kind === 'share');
    assert.equal(careerLines.length, 2);
    assert.equal(careerLines[0].amount, 37337n);
    assert.equal(careerLines[1].amount, 37337n);

    // UI exibe "Logística R$ 0,00" em vez de "Logística A definir"
    const html = financeShow(state, { role: 'bruno', financeTab: 'payments' }, show);
    assert.match(html, /Logística R\$ 0,00/);

    // H07 (retificação aceita 14/12): Baile Horizonte (mode='breakdown' com logística > 0) NÃO exige mais classificação obrigatória
    const bhCalc = economic(state, 'ho05-aimi-noite');
    assert.equal(bhCalc.costs.some((c) => c.needsClassification), false);

    // Receber 500 + 1000, quitar custos e repasses, fechar
    saveReceipt(state, 'c09-keevin', 'bruno', { requestId: 'r1', amount: '500,00', date: '2026-08-01', book: 'internal', holder: 'nine-organization' });
    saveReceipt(state, 'c09-keevin', 'bruno', { requestId: 'r2', amount: '1000,00', date: '2026-08-10', book: 'internal', holder: 'nine-organization' });
    for (const e of productionRecord(state, 'c09-keevin').entries) {
      savePayment(state, 'c09-keevin', 'bruno', { requestId: 'p-' + e.id, entryId: e.id, amount: (e.amount / 100).toFixed(2).replace('.', ','), date: '2026-08-16' });
    }
    for (const line of position(state, 'c09-keevin').rows.map((r) => r.line)) {
      const fresh = position(state, 'c09-keevin');
      const row = fresh.rows.find((r) => r.line === line);
      const q = agreedQuote(fresh, row);
      payAgreed(state, 'c09-keevin', 'bruno', { requestId: 'pa-' + row.line, line: row.line, direct: true, quote: q, date: '2026-08-16' });
    }
    assert.equal(readyToClose(state, 'c09-keevin', 'bruno', position(state, 'c09-keevin')), true);
    closeAccount(state, 'c09-keevin', 'bruno');
    assert.equal(show.closures.length, 1);
  });
});

test('PF-C08 & §§8-9 · Pacote misto Aimi (Nine R$ 5.000) + Alexia (Externa R$ 8.000) segrega caixa Nine, terceiros em trânsito e fecha Aimi sem fechar Alexia', () => withHo05((state) => {
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'individual',
    total: '13000,00',
    installments: [
      { id: 'mix-p1', source: 'amount', amount: '4000,00', date: '2026-09-01' },
      { id: 'mix-p2', source: 'amount', amount: '4000,00', date: '2026-09-10' },
      { id: 'mix-p3', source: 'amount', amount: '5000,00', date: '2026-09-20' },
    ],
    shows: [
      showInput({
        id: 'mix-aimi',
        artist: 'DJ Aimi',
        title: 'Festival Misto · Aimi',
        date: '2026-09-25',
        city: 'Belo Horizonte',
        pricingMode: 'fee',
        fee: '5000,00',
      }),
      showInput({
        id: 'mix-alexia',
        artist: 'DJ Alexia',
        title: 'Festival Misto · Alexia',
        date: '2026-09-25',
        city: 'Belo Horizonte',
        pricingMode: 'fee',
        fee: '8000,00',
      }),
    ],
  });
  const ev = addEvidence(state, deal, 'samyr', {
    type: 'signal',
    scope: ['mix-aimi', 'mix-alexia'],
    amount: '4000,00',
    paidAt: '2026-09-01',
  });
  const aimi = deal.shows[0];
  const alexia = deal.shows[1];

  // DJ Alexia é externa e NÃO herda fee/caixa Nine
  assert.equal(termsOf(aimi, state, deal).scope, 'internal');
  assert.equal(termsOf(alexia, state, deal).scope, 'external');
  assert.equal(termsOf(alexia, state, deal).holder, null);
  assert.equal(termsOf(alexia, state, deal).fee?.units ?? null, null);
  assert.equal(receiptHolder(deal, state), null);

  // Recebimentos separados: Nine recebe 4.000 + 1.000 = 5.000; Externa recebe 3.000 + 5.000 = 8.000
  reviewSignal(state, 'mix-aimi', 'bruno', {
    signalId: ev.id,
    status: 'confirmed',
    book: 'internal',
    holder: 'nine-organization',
    installmentId: deal.installments[0].id,
  });
  saveReceipt(state, 'mix-aimi', 'bruno', { requestId: 'm2', amount: '1000,00', date: '2026-09-10', book: 'internal', holder: 'nine-organization', installmentId: deal.installments[1].id });
  saveReceipt(state, 'mix-aimi', 'bruno', { requestId: 'm3', amount: '3000,00', date: '2026-09-10', book: 'external', installmentId: deal.installments[1].id });
  saveReceipt(state, 'mix-aimi', 'bruno', { requestId: 'm4', amount: '5000,00', date: '2026-09-20', book: 'external', installmentId: deal.installments[2].id });

  // Comercial quitado (13.000 / saldo 0)
  const acc = accountReceipts(deal, aimi, state);
  assert.equal(acc.received, 1300000n);
  assert.equal(acc.remaining, 0n);

  // Distribuição 1-clique respeita natureza Nine vs Externa
  distributeDealReceipts(state, 'mix-aimi', 'bruno');
  assert.equal(receiptPosition(deal, aimi, state).received, 500000n);
  assert.equal(receiptPosition(deal, alexia, state).received, 800000n);

  // UI exibe segregação de Recebido na Nine R$ 5.000,00 vs Recebido pela equipe externa R$ 8.000,00
  const html = financeShow(state, { role: 'bruno', financeTab: 'receipts' }, aimi);
  assert.match(html, /Recebido na Nine:.*5\.000,00/);
  assert.match(html, /Recebido pela equipe externa:.*8\.000,00/);

  // Pagar obrigações de Aimi e fechar Aimi SEM exigir fechamento de Alexia
  for (const line of position(state, 'mix-aimi').rows.map((r) => r.line)) {
    const fresh = position(state, 'mix-aimi');
    const row = fresh.rows.find((r) => r.line === line);
    const q = agreedQuote(fresh, row);
    payAgreed(state, 'mix-aimi', 'bruno', { requestId: 'ma-' + row.line, line: row.line, direct: true, quote: q, date: '2026-09-26' });
  }
  assert.equal(readyToClose(state, 'mix-aimi', 'bruno', position(state, 'mix-aimi')), true);
  closeAccount(state, 'mix-aimi', 'bruno');
  assert.equal(aimi.closures.length, 1);
  assert.equal(alexia.closures, undefined);

  // Variante de trânsito: dinheiro de terceiros que entra no caixa Nine fica explícito como trânsito
  const stateTransit = ho05Seed();
  const dealT = addDeal(stateTransit, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: stateTransit.clients[0].id,
    priceMode: 'individual',
    total: '13000,00',
    shows: [
      showInput({ id: 'tr-aimi', artist: 'DJ Aimi', title: 'Trânsito Aimi', date: '2026-10-10', city: 'SP', pricingMode: 'fee', fee: '5000,00' }),
      showInput({ id: 'tr-alexia', artist: 'DJ Alexia', title: 'Trânsito Alexia', date: '2026-10-10', city: 'SP', pricingMode: 'fee', fee: '8000,00' }),
    ],
  });
  addEvidence(stateTransit, dealT, 'samyr', { type: 'contract', signed: true, scope: ['tr-aimi', 'tr-alexia'], file: 'contrato.pdf' });
  saveReceipt(stateTransit, 'tr-aimi', 'bruno', { requestId: 'tr1', amount: '7000,00', date: '2026-10-01', book: 'internal', holder: 'nine-organization' });
  attributeReceipt(stateTransit, 'tr-aimi', 'bruno', {
    receiptId: receiptKey(dealT.receipts[0]),
    values: { 'tr-aimi': '5000,00', 'tr-alexia': '2000,00' },
  });
  const htmlTransit = financeShow(stateTransit, { role: 'bruno', financeTab: 'receipts' }, dealT.shows[0]);
  assert.match(htmlTransit, /Valor de terceiros em trânsito no caixa Nine:.*2\.000,00/);
  assert.equal(receiptPosition(dealT, dealT.shows[0], stateTransit).received, 500000n);
}));

test('PF-C08 · Pacote global interno+interno: definir preços uma vez sem motivo obrigatório, distribuir e fechar A com pendência exclusiva em B', () => withHo05((state) => {
  const deal = addDeal(state, 'samyr', {
    owner: 'samyr',
    terms: '',
    clientId: state.clients[0].id,
    priceMode: 'package',
    total: '10000,00',
    shows: [
      showInput({ id: 'pkg-a', artist: 'DJ Aimi', title: 'Noite Dupla · Aimi', date: '2026-11-01', city: 'SP', pricingMode: 'global' }),
      showInput({ id: 'pkg-b', artist: 'Jhow', title: 'Noite Dupla · Jhow', date: '2026-11-01', city: 'SP', pricingMode: 'global' }),
    ],
  });
  addEvidence(state, deal, 'samyr', { type: 'contract', signed: true, scope: ['pkg-a', 'pkg-b'], file: 'contrato-pkg.pdf' });

  // Primeira definição de valores individuais sem exigir motivo obrigatório
  savePrices(state, 'pkg-a', 'bruno', { values: { 'pkg-a': '6000,00', 'pkg-b': '4000,00' } });
  // Alteração posterior EXIGE motivo
  assert.throws(
    () => savePrices(state, 'pkg-a', 'bruno', { values: { 'pkg-a': '5500,00', 'pkg-b': '4500,00' } }),
    /acordo|motivo/i,
  );

  // Informar composição de A como cachê integral (sem motivo obrigatório na 1ª discriminação)
  reviseSection(state, 'pkg-a', 'bruno', 'terms', { termsId: termsOf(deal.shows[0], state, deal).id, mode: 'fee', base: '6000,00' });
  reviseSection(state, 'pkg-b', 'bruno', 'terms', { termsId: termsOf(deal.shows[1], state, deal).id, mode: 'fee', base: '4000,00' });

  // Recebimento único de 10.000 distribuído em 1 ação
  saveReceipt(state, 'pkg-a', 'bruno', { requestId: 'pkg-r1', amount: '10000,00', date: '2026-10-20', book: 'internal', holder: 'nine-organization' });
  distributeDealReceipts(state, 'pkg-a', 'bruno');
  assert.equal(receiptPosition(deal, deal.shows[0], state).received, 600000n);
  assert.equal(receiptPosition(deal, deal.shows[1], state).received, 400000n);

  // Pendência exclusiva em B (custo não pago em Jhow) NÃO impede fechamento de A (DJ Aimi)
  saveEntry(state, 'pkg-b', 'ph', 'producao', {
    kind: 'expense',
    requestId: 'pkg-b-cost',
    description: 'Hospedagem Jhow',
    amount: '300,00',
    receiverIdQuery: 'Hotel Centro',
  });
  for (const line of position(state, 'pkg-a').rows.map((r) => r.line)) {
    const fresh = position(state, 'pkg-a');
    const row = fresh.rows.find((r) => r.line === line);
    const q = agreedQuote(fresh, row);
    payAgreed(state, 'pkg-a', 'bruno', { requestId: 'pkga-' + row.line, line: row.line, direct: true, quote: q, date: '2026-11-02' });
  }
  assert.equal(readyToClose(state, 'pkg-a', 'bruno', position(state, 'pkg-a')), true);
  assert.equal(readyToClose(state, 'pkg-b', 'bruno', position(state, 'pkg-b')), false);
  closeAccount(state, 'pkg-a', 'bruno');
  assert.equal(deal.shows[0].closures.length, 1);
  assert.equal(deal.shows[1].closures, undefined);
}));

test('PF-C10 · busca inteligente de destinatários suporta 300+ nomes, acentos, homônimos e destinatário avulso sem criar cadastro órfão', () => withHo05((state) => {
  for (let i = 1; i <= 300; i++) {
    registerPerson(state, 'ho05-aimi-noite', 'pizza', 'producao', {
      requestId: 'syn-' + i,
      name: `Fornecedor Sintético ${String(i).padStart(3, '0')}`,
      destination: `pix-syn-${i}@teste.invalid`,
      destinationType: 'pix',
    });
  }
  // Homônimos
  registerPerson(state, 'ho05-aimi-noite', 'pizza', 'producao', {
    requestId: 'hom-1',
    name: 'João Pereira',
    destination: 'joao.som@teste.invalid',
    destinationType: 'pix',
  });
  registerPerson(state, 'ho05-aimi-noite', 'pizza', 'producao', {
    requestId: 'hom-2',
    name: 'João Pereira',
    destination: 'joao.luz@teste.invalid',
    destinationType: 'pix',
  });

  // Busca sem acento encontra com acento e limita resultados
  const resAccent = searchPeople(state, 'fornecedor sintetico 250');
  assert.equal(resAccent.exact.length, 1);
  assert.equal(resAccent.exact[0].name, 'Fornecedor Sintético 250');

  const resBroad = searchPeople(state, 'fornecedor');
  assert.ok(resBroad.ordered.length <= 6);

  const resHom = searchPeople(state, 'joao pereira');
  assert.equal(resHom.exact.length, 2);
  assert.notEqual(resHom.exact[0].destination, resHom.exact[1].destination);

  // Destinatário avulso sem marcar saveReceiver não cria cadastro órfão
  const countBefore = Object.keys(state.receivers ?? {}).length;
  saveEntry(state, 'ho05-aimi-noite', 'pizza', 'producao', {
    kind: 'expense',
    requestId: 'adhoc-1',
    description: 'Estacionamento eventual',
    amount: '45,00',
    receiverIdQuery: 'Estacionamento Avulso XYZ',
    costDestination: 'pix-avulso@teste.invalid',
    saveReceiver: false,
  });
  assert.equal(Object.keys(state.receivers ?? {}).length, countBefore);
}));
