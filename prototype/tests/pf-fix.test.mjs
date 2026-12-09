import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { ARTISTS, ROLES, configureEnvironment, findShow } from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
import {
  balance, directPaymentQuote, entryPaymentDetails, markPaid, person, productionRecord,
  saveDestination, saveEntry, savePayment,
} from '../src/production.mjs';
import { classify, termsOf } from '../src/economics.mjs';
import { agreedQuote, payAgreed, readyToClose, reviseSection } from '../src/r1-agreement.mjs';
import { position, recordEconomicPayment, recordRights } from '../src/settlement.mjs';
import { accountReceipts, markReceived, receiptKey, reviewSignal, saveReceipt } from '../src/receipts.mjs';
import { financeShow } from '../src/r1-finance.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';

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

test('PF-C01 · divergência de Pix bloqueia baixa direta, exige escolha explícita e preserva baixa direta no caso comum', () => {
  const state = seed();
  // Caso comum (sem divergência): baixa direta funciona normalmente
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'common-ivo',
    personId: 'ivo',
    description: 'Som comum',
    amount: '200',
  });
  const commonEntry = productionRecord(state, 'aurora').entries.find((e) => e.id === 'common-ivo');
  const commonQuote = directPaymentQuote(state, commonEntry);
  assert.ok(commonQuote);
  assert.equal(commonQuote.destination, 'IVO-TESTE');
  markPaid(state, 'aurora', 'finance', { requestId: 'pay-common', entryId: commonEntry.id, date: '2026-12-03', quote: JSON.stringify(commonQuote) });
  assert.equal(balance(productionRecord(state, 'aurora').entries.find((e) => e.id === 'common-ivo')), 0n);

  // Divergência por ajuste pontual no lançamento (destinationOverride != cadastro)
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'div-pontual',
    personId: 'ivo',
    description: 'Som pontual',
    amount: '300',
    costDestination: 'PIX-PONTUAL-01',
    costDestinationType: 'pix',
    updatePix: false,
  });
  const pontual = productionRecord(state, 'aurora').entries.find((e) => e.id === 'div-pontual');
  assert.equal(entryPaymentDetails(state, pontual).divergent, true);
  assert.equal(directPaymentQuote(state, pontual), null);
  assert.throws(() =>
    markPaid(state, 'aurora', 'finance', { requestId: 'forged-1', entryId: pontual.id, quote: 'forged-quote' }),
  );
  // Salvar com destinationChoice === 'pending' também é recusado pelo domínio
  assert.throws(() =>
    savePayment(state, 'aurora', 'finance', {
      requestId: 'pending-reject',
      entryId: pontual.id,
      date: '2026-12-03',
      amount: '300',
      destinationChoice: 'pending',
    }),
  );
  // Escolha explícita 'recorded' funciona e é idempotente por requestId
  const payInput = {
    requestId: 'choose-recorded',
    entryId: pontual.id,
    date: '2026-12-03',
    amount: '150,50',
    destinationChoice: 'recorded',
    destination: 'PIX-PONTUAL-01',
    destinationType: 'pix',
  };
  savePayment(state, 'aurora', 'finance', payInput);
  savePayment(state, 'aurora', 'finance', payInput);
  const pontualAfter1 = productionRecord(state, 'aurora').entries.find((e) => e.id === 'div-pontual');
  assert.equal(pontualAfter1.payments.length, 1);
  assert.equal(pontualAfter1.payments[0].destination, 'PIX-PONTUAL-01');
  assert.equal(balance(pontualAfter1), 14950n);

  // Escolha explícita 'other' aceita destino vazio (não obriga Pix)
  savePayment(state, 'aurora', 'finance', {
    requestId: 'choose-other-empty',
    entryId: pontual.id,
    date: '2026-12-03',
    amount: '149,50',
    destinationChoice: 'other',
    destination: '',
    destinationType: 'other',
  });
  const pontualAfter2 = productionRecord(state, 'aurora').entries.find((e) => e.id === 'div-pontual');
  assert.equal(balance(pontualAfter2), 0n);
  assert.equal(pontualAfter2.payments[1].destination, '');

  // Divergência por alteração posterior de cadastro (saveDestination) também bloqueia baixa direta
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'div-catalog',
    personId: 'bia',
    description: 'Luz',
    amount: '400',
  });
  const catEntry = productionRecord(state, 'aurora').entries.find((e) => e.id === 'div-catalog');
  const beforeQuote = directPaymentQuote(state, catEntry);
  assert.ok(beforeQuote);
  saveDestination(state, 'aurora', 'lia', 'producao', 'bia', 'PIX-BIA-NOVO');
  assert.equal(entryPaymentDetails(state, catEntry).divergent, true);
  assert.equal(directPaymentQuote(state, catEntry), null);
  // Quote obtida antes da alteração cadastral falha
  assert.throws(() =>
    markPaid(state, 'aurora', 'finance', { requestId: 'stale-quote', entryId: catEntry.id, quote: JSON.stringify(beforeQuote) }),
  );
  // HTML do Financeiro mostra "Conferir e pagar" e não "Marcar pago" para o item divergente
  const html = financeShow(state, { role: 'finance', financeTab: 'payments' }, findShow(state, 'aurora').show);
  assert.match(html, /Conferir e pagar/);
});

test('PF-C02 · correção contextual de credor da comissão sem seletor livre, preservando acordos legítimos, direitos e pagamentos', () => {
  // 1) p03-palco: owner='ana' (seller-ana), termos históricos registram 'bia' -> sem marcar, preserva 'bia'
  const s1 = r1Seed();
  const show1 = findShow(s1, 'p03-palco').show;
  const t1 = termsOf(show1);
  assert.equal(t1.commission.personId, 'bia');
  reviseSection(s1, 'p03-palco', 'finance', 'rate', {
    kind: 'commission',
    termsId: t1.id,
    percent: '8',
    alignCanonicalCreditor: false,
  });
  assert.equal(termsOf(show1).commission.personId, 'bia');

  // 2) Seletor livre de credor continua bloqueado pelo domínio
  assert.throws(() =>
    reviseSection(s1, 'p03-palco', 'finance', 'rate', {
      kind: 'commission',
      termsId: termsOf(show1).id,
      percent: '8',
      creditor: 'lia',
    }),
  );

  // 3) Com confirmação explícita (alignCanonicalCreditor: true) e sem direitos/pagamentos, alinha para seller-ana com auditoria
  reviseSection(s1, 'p03-palco', 'finance', 'rate', {
    kind: 'commission',
    termsId: termsOf(show1).id,
    percent: '10',
    alignCanonicalCreditor: true,
  });
  const tAligned = termsOf(show1);
  assert.equal(tAligned.commission.personId, 'seller-ana');
  assert.match(tAligned.reason, /corrigido para o vendedor responsável/i);

  // 4) Quando já existem direitos constituídos, recusa alteração silenciosa do credor
  const s2 = r1Seed();
  const show2 = findShow(s2, 'p03-palco').show;
  recordRights(s2, 'p03-palco', 'finance', { reason: 'Direitos constituídos' });
  assert.throws(() =>
    reviseSection(s2, 'p03-palco', 'finance', 'rate', {
      kind: 'commission',
      termsId: termsOf(show2).id,
      percent: '10',
      alignCanonicalCreditor: true,
    }),
  );

  // 5) Quando já existe pagamento ativo na comissão, recusa alteração do credor
  const s3 = r1Seed();
  const show3 = findShow(s3, 'p03-palco').show;
  recordEconomicPayment(s3, 'p03-palco', 'finance', {
    kind: 'commission',
    personId: 'bia',
    amount: '100',
    date: '2026-11-29',
    recipient: 'Bia Passo',
    destination: 'PIX-BIA',
    destinationType: 'pix',
    reason: 'Adiantamento de comissão',
    occurred: true,
  });
  assert.throws(() =>
    reviseSection(s3, 'p03-palco', 'finance', 'rate', {
      kind: 'commission',
      termsId: termsOf(show3).id,
      percent: '10',
      alignCanonicalCreditor: true,
    }),
  );

  // 6) Sem beneficiário canônico cadastrado para o owner, recusa honestamente
  const s4 = r1Seed();
  const found4 = findShow(s4, 'p03-palco');
  found4.deal.owner = 'vendedor-sem-cadastro';
  assert.throws(() =>
    reviseSection(s4, 'p03-palco', 'finance', 'rate', {
      kind: 'commission',
      termsId: termsOf(found4.show).id,
      percent: '10',
      alignCanonicalCreditor: true,
    }),
  );
});

test('PF-C03 · Baile Horizonte (HO05): comissão desbloqueada antes da classificação, classificação inline sem motivo obrigatório, carreira destravada e RF-04 honesto', () => {
  withHo05((state) => {
    const { show } = findShow(state, 'ho05-aimi-noite');
    const posBefore = position(state, 'ho05-aimi-noite');
    // Translado começa sem classificação (unknown)
    const translado = posBefore.costs.find((c) => c.id === 'ho05-noite-van');
    assert.equal(translado.category, 'unknown');

    // Antes de classificar Translado:
    // - Comissão (Samyr, R$ 300,00) pode ser paga diretamente via quote 'advance' sem congelar direitos da carreira!
    const samyrBefore = posBefore.rows.find((r) => r.line === 'commission:ho05-samyr');
    const aimiBefore = posBefore.rows.find((r) => r.line === 'share:ho05-aimi');
    const feeBefore = posBefore.rows.find((r) => r.line === 'fee:nine-organization');
    const commQuote = agreedQuote(posBefore, samyrBefore);
    assert.ok(commQuote);
    assert.equal(JSON.parse(commQuote)[0], 'advance');
    assert.equal(BigInt(samyrBefore.forecast.amount), 30000n);
    // - Carreira permanece bloqueada enquanto houver custo sem classificação
    assert.equal(aimiBefore ? agreedQuote(posBefore, aimiBefore) : null, null);
    // - Fee Nine Shows (payer === nine-organization === feePerson) bloqueado honestamente por RF-04
    assert.equal(agreedQuote(posBefore, feeBefore), null);
    assert.ok(posBefore.issues.some((i) => /RF-04/.test(i)));

    // Pagar Comissão (R$ 300,00) antes de classificar -> registra fato econômico sem criar show.rights prematuramente
    payAgreed(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'pay-samyr-before',
      line: 'commission:ho05-samyr',
      date: '2026-12-06',
      quote: commQuote,
    });
    assert.equal(show.rights?.length || 0, 0);
    const posMid = position(state, 'ho05-aimi-noite');
    const samyrRow = posMid.rows.find((r) => r.line === 'commission:ho05-samyr');
    assert.equal(samyrRow.paid, 30000n);
    assert.equal(BigInt(samyrRow.forecast.amount) - samyrRow.paid, 0n);

    // HTML de Pagamentos mostra "Definir tipo" para Translado, "Retenção RF-04" para Fee e NÃO mostra "Conferir" verde nem "parcial" nas linhas de Fee (RF-04) ou Samyr (saldo zero)
    const htmlMid = financeShow(state, { role: 'bruno', financeTab: 'payments' }, show);
    assert.match(htmlMid, /Definir tipo/);
    assert.match(htmlMid, /Retenção RF-04/);
    assert.match(htmlMid, /Registrado/);
    assert.doesNotMatch(htmlMid, /class="pill ok">Conferir</);
    const feeRowHtml = htmlMid.match(/<tr[^>]*data-entry="fee:nine-organization"[\s\S]*?<\/tr>/)?.[0] || '';
    const samyrRowHtml = htmlMid.match(/<tr[^>]*data-entry="commission:ho05-samyr"[\s\S]*?<\/tr>/)?.[0] || '';
    assert.ok(feeRowHtml && samyrRowHtml);
    assert.doesNotMatch(feeRowHtml, /Registrar pagamento parcial/);
    assert.doesNotMatch(samyrRowHtml, /Registrar pagamento parcial/);
    assert.match(samyrRowHtml, /Registrar pagamento adicional ocorrido/);

    // Primeira classificação (unknown -> logistics) aceita observação vazia (sem ritual de motivo obrigatório)
    classify(state, 'ho05-aimi-noite', 'bruno', { entryId: 'ho05-noite-van', category: 'logistics' });
    // Reclassificação posterior (logistics -> own) continua exigindo motivo
    assert.throws(() => classify(state, 'ho05-aimi-noite', 'bruno', { entryId: 'ho05-noite-van', category: 'own' }));
    classify(state, 'ho05-aimi-noite', 'bruno', {
      entryId: 'ho05-noite-van',
      category: 'own',
      reason: 'Reclassificado como despesa do show',
    });

    // Agora os números exatos do Baile Horizonte estão disponíveis e carreira destrava:
    // Contratado 4.000, Custos 1.030 (400+350+280), Fee 300, Comissão 300, Carreira 2.370 (1.422 / 474 / 474)
    const posAfter = position(state, 'ho05-aimi-noite');
    assert.equal(posAfter.cost, 103000n);
    assert.equal(posAfter.deductions.fee, 30000n);
    assert.equal(posAfter.deductions.commission, 30000n);
    assert.equal(posAfter.result, 237000n);
    const rowAimi = posAfter.rows.find((r) => r.line === 'share:ho05-aimi');
    const rowBruno = posAfter.rows.find((r) => r.line === 'share:ho05-bruno');
    const rowNine = posAfter.rows.find((r) => r.line === 'share:ho05-nine-music');
    assert.equal(BigInt(rowAimi.forecast.amount), 142200n);
    assert.equal(BigInt(rowBruno.forecast.amount), 47400n);
    assert.equal(BigInt(rowNine.forecast.amount), 47400n);
    const qAimi = agreedQuote(posAfter, rowAimi);
    assert.ok(qAimi);
    // Pagar carreira sequencialmente (cada pagamento pode constituir direitos e atualizar a quote da linha seguinte)
    payAgreed(state, 'ho05-aimi-noite', 'bruno', { requestId: 'p-aimi', line: 'share:ho05-aimi', date: '2026-12-06', quote: qAimi });
    const pos2 = position(state, 'ho05-aimi-noite');
    payAgreed(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'p-bruno',
      line: 'share:ho05-bruno',
      date: '2026-12-06',
      quote: agreedQuote(pos2, pos2.rows.find((r) => r.line === 'share:ho05-bruno')),
    });
    const pos3 = position(state, 'ho05-aimi-noite');
    payAgreed(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'p-nine',
      line: 'share:ho05-nine-music',
      date: '2026-12-06',
      quote: agreedQuote(pos3, pos3.rows.find((r) => r.line === 'share:ho05-nine-music')),
    });
    const posFinal = position(state, 'ho05-aimi-noite');
    assert.equal(readyToClose(state, 'ho05-aimi-noite', 'bruno', posFinal), false);
    assert.ok(posFinal.issues.some((i) => /RF-04/.test(i)));
  });
});

test('PF-C04 · origem leve sem alterar valor/data, identificação inline e coerência de titularidades na demonstração HO05', () => {
  // 1) saveReceipt({ originOnly: true }) preserva valor/data/parcela e dispensa motivo ao complementar origem ausente
  const s = r1Seed();
  const { deal, show } = findShow(s, 'p03-palco');
  reviewSignal(s, 'p03-palco', 'finance', {
    signalId: 'entrada-veredas',
    status: 'confirmed',
    installmentId: 'sinal-veredas',
    book: 'internal',
    holder: 'r1-palco',
  });
  const inst = accountReceipts(deal, show).installments.find((i) => i.remaining > 0n);
  markReceived(s, 'p03-palco', 'finance', {
    requestId: 'pfc04-unidentified',
    installmentId: inst.id,
    quote: inst.quote,
    date: '2026-11-29',
  });
  const recBefore = deal.receipts.find((r) => r.id === 'pfc04-unidentified');
  assert.equal(recBefore.book ?? null, null);
  saveReceipt(s, 'p03-palco', 'finance', {
    receiptId: receiptKey(recBefore),
    originOnly: true,
    book: 'internal',
    holder: 'r1-palco',
  });
  const rec = deal.receipts.find((r) => r.id === 'pfc04-unidentified');
  assert.equal(rec.amount, 700000);
  assert.equal(rec.date, '2026-11-29');
  assert.equal(rec.book, 'internal');
  assert.equal(rec.holder, 'r1-palco');
  assert.ok(rec.previous);
  assert.match(rec.reason, /Origem e titular conferidos/);

  // Alterar titular já confirmado continua exigindo motivo
  assert.throws(() =>
    saveReceipt(s, 'p03-palco', 'finance', {
      receiptId: receiptKey(rec),
      originOnly: true,
      book: 'internal',
      holder: 'nine-organization',
    }),
  );

  // 2) Coerência de titularidades HO05: contratante (Produtora Ensaio Sul) nunca é holder/payer
  withHo05((h) => {
    assert.equal(person(h, 'ho05-pagador'), undefined);
    assert.equal(termsOf(findShow(h, 'ho05-aimi-noite').show).holder, 'nine-organization');
    assert.equal(termsOf(findShow(h, 'ho05-aimi-noite').show).payer, 'nine-organization');
    assert.equal(termsOf(findShow(h, 'ho05-jhow-show').show).holder, 'ho05-operadora');
    assert.equal(termsOf(findShow(h, 'ho05-jhow-show').show).payer, 'ho05-operadora');
    assert.equal(termsOf(findShow(h, 'ho05-aimi-anterior').show).holder, 'ho05-operadora');
    assert.equal(termsOf(findShow(h, 'ho05-aimi-anterior').show).payer, 'ho05-operadora');
    assert.equal(termsOf(findShow(h, 'ho05-keevin-centavos').show).holder, 'nine-organization');
    assert.equal(termsOf(findShow(h, 'ho05-keevin-centavos').show).payer, 'nine-organization');

    // Após confirmar o sinal, a parcela final exibe identificação inline visível (sem <details> fechado)
    reviewSignal(h, 'ho05-aimi-noite', 'bruno', {
      signalId: 'ho05-sig-aimi',
      status: 'confirmed',
      installmentId: 'ho05-inst-aimi-1',
      book: 'internal',
      holder: 'nine-organization',
    });
    const { show: bh } = findShow(h, 'ho05-aimi-noite');
    const html = financeShow(h, { role: 'bruno', financeTab: 'receipts' }, bh);
    assert.match(html, /Recebido internamente por <strong>Nine Shows<\/strong>/);
    assert.doesNotMatch(html, /<summary>Identificar recebimento<\/summary>/);
  });
});

test('PF-L01 · HTML técnico offline não contém nenhum dado nominal ou chave da demonstração HO05', async () => {
  const techHtml = await readFile(new URL('../offline/nine-shows-p03-r1.html', import.meta.url), 'utf8');
  const demoHtml = await readFile(new URL('../offline/nine-shows-demo-ho05.html', import.meta.url), 'utf8');
  const forbidden = [
    'DJ Aimi',
    'DJ Alexia',
    'DJ Keevin',
    'Guilherme Duarte',
    'Bruno Cardoso',
    'Matheus Alves',
    'GP da ZL',
    'Baile Horizonte',
    'Sessão Paulista',
    'Virada da Barra',
    'Noite da Lapa',
    HO05_STORAGE.stateKey,
    HO05_STORAGE.roleKey,
    'nine-shows-demo-ho05',
  ];
  for (const token of forbidden) {
    assert.equal(techHtml.includes(token), false, `HTML técnico vazou dado HO05: ${token}`);
  }
  assert.ok(demoHtml.includes('DJ Aimi'));
  assert.ok(demoHtml.includes('Baile Horizonte'));
  assert.ok(demoHtml.includes(HO05_STORAGE.stateKey));
  assert.doesNotMatch(techHtml, /<link\s+rel="stylesheet"|<script\s+type="module"/i);
  assert.doesNotMatch(demoHtml, /<link\s+rel="stylesheet"|<script\s+type="module"/i);
});
