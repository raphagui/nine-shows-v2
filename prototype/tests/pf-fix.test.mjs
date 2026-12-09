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
import { agreedQuote, closeAgreed, payAgreed, readyToClose, reviseSection } from '../src/r1-agreement.mjs';
import { beginReview, isOwnFeeFact, position, recordEconomicPayment, recordRights, statement } from '../src/settlement.mjs';
import { artistPdf } from '../src/artist-pdf.mjs';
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
  // Escolha explícita 'recorded' funciona e é idempotente por requestId (PF-L02: exige destinationVersion atual)
  const payVersion = entryPaymentDetails(state, pontual).version;
  const payInput = {
    requestId: 'choose-recorded',
    entryId: pontual.id,
    date: '2026-12-03',
    amount: '150,50',
    destinationChoice: 'recorded',
    destinationVersion: payVersion,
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
    destinationVersion: payVersion,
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

test('PF-C03 / PF-C05 · Baile Horizonte (HO05): comissão e Fee próprio no fluxo comum, sem transferência fictícia, guarda de disponibilidade, fechamento e PDF', () => {
  withHo05((state) => {
    const { show } = findShow(state, 'ho05-aimi-noite');
    const posBefore = position(state, 'ho05-aimi-noite');
    const translado = posBefore.costs.find((c) => c.id === 'ho05-noite-van');
    assert.equal(translado.category, 'unknown');

    // Antes de qualquer recebimento no caixa Nine Shows:
    // - Comissão (Samyr, R$ 300,00) pode ser paga via 'advance' sem congelar direitos da carreira
    const samyrBefore = posBefore.rows.find((r) => r.line === 'commission:ho05-samyr');
    const aimiBefore = posBefore.rows.find((r) => r.line === 'share:ho05-aimi');
    const feeBefore = posBefore.rows.find((r) => r.line === 'fee:nine-organization');
    assert.equal(feeBefore.ownFee, true);
    assert.equal(feeBefore.ownFeeAvailable, 0n);
    // - Fee próprio NÃO baixa automaticamente e NÃO tem quote sem recebimento disponível!
    assert.equal(agreedQuote(posBefore, feeBefore), null);
    assert.throws(() =>
      recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
        line: 'fee:nine-organization',
        amount: '300',
        date: '2026-12-06',
        ownFeeSettlement: true,
        occurred: true,
      }),
    );
    // - Auto-transferência bancária fictícia (sem ownFeeSettlement) CONTINUA bloqueada!
    assert.throws(() =>
      recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
        line: 'fee:nine-organization',
        amount: '300',
        date: '2026-12-06',
        recipient: 'Nine Shows',
        destination: 'NINE-SHOWS-ENSAIO',
        occurred: true,
      }),
    );
    assert.equal(aimiBefore ? agreedQuote(posBefore, aimiBefore) : null, null);

    const commQuote = agreedQuote(posBefore, samyrBefore);
    assert.ok(commQuote);
    assert.equal(JSON.parse(commQuote)[0], 'advance');

    // Pagar Comissão (R$ 300,00) antes de classificar -> sem congelar show.rights
    payAgreed(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'pay-samyr-before',
      line: 'commission:ho05-samyr',
      date: '2026-12-06',
      quote: commQuote,
    });
    assert.equal(show.rights?.length || 0, 0);

    // HTML de Pagamentos mostra "Definir tipo" para Translado, "Acerto interno" para Fee, ZERO "RF-04", ZERO "Conferir" verde
    const htmlMid = financeShow(state, { role: 'bruno', financeTab: 'payments' }, show);
    assert.match(htmlMid, /Definir tipo/);
    assert.match(htmlMid, /Acerto interno/);
    assert.match(htmlMid, /Registrado/);
    assert.doesNotMatch(htmlMid, /RF-04/);
    assert.doesNotMatch(htmlMid, /class="pill ok">Conferir</);
    const samyrRowHtml = htmlMid.match(/<tr[^>]*data-entry="commission:ho05-samyr"[\s\S]*?<\/tr>/)?.[0] || '';
    assert.ok(samyrRowHtml);
    assert.doesNotMatch(samyrRowHtml, /Registrar pagamento parcial/);
    assert.match(samyrRowHtml, /Registrar pagamento adicional ocorrido/);

    // Confirmar sinal R$ 1.200,00 -> disponibilidade na Nine Shows = 1.200 - 300 (Samyr) = R$ 900,00 >= R$ 300,00
    reviewSignal(state, 'ho05-aimi-noite', 'bruno', {
      signalId: 'ho05-sig-aimi',
      status: 'confirmed',
      installmentId: 'ho05-inst-aimi-1',
      book: 'internal',
      holder: 'nine-organization',
    });
    const posWithSignal = position(state, 'ho05-aimi-noite');
    const feeWithSignal = posWithSignal.rows.find((r) => r.line === 'fee:nine-organization');
    assert.equal(feeWithSignal.ownFeeAvailable, 90000n);
    const feeQuoteAdvance = agreedQuote(posWithSignal, feeWithSignal);
    assert.ok(feeQuoteAdvance);
    assert.equal(JSON.parse(feeQuoteAdvance)[0], 'advance-own-fee');

    // Acertar Fee próprio (R$ 300,00) ANTES mesmo de classificar Translado (sem exigir ordem artificial) + idempotência
    const feePayload = {
      requestId: 'settle-own-fee-1',
      line: 'fee:nine-organization',
      date: '2026-12-06',
      quote: feeQuoteAdvance,
    };
    payAgreed(state, 'ho05-aimi-noite', 'bruno', feePayload);
    payAgreed(state, 'ho05-aimi-noite', 'bruno', feePayload);
    const feeFacts = show.economicPayments.filter((f) => f.lineId === 'fee:nine-organization' && !f.voided);
    assert.equal(feeFacts.length, 1);
    assert.equal(isOwnFeeFact(feeFacts[0]), true);
    assert.equal(feeFacts[0].destination, '');
    assert.equal(feeFacts[0].destinationType, 'internal_settlement');
    assert.equal(show.rights?.length || 0, 0);

    // Primeira classificação (unknown -> logistics) dispensa motivo; reclassificação exige motivo
    classify(state, 'ho05-aimi-noite', 'bruno', { entryId: 'ho05-noite-van', category: 'logistics' });
    assert.throws(() => classify(state, 'ho05-aimi-noite', 'bruno', { entryId: 'ho05-noite-van', category: 'own' }));
    classify(state, 'ho05-aimi-noite', 'bruno', {
      entryId: 'ho05-noite-van',
      category: 'own',
      reason: 'Reclassificado como despesa do show',
    });

    // Parcela final R$ 2.800,00 (identificada Nine Shows) -> Recebido R$ 4.000,00
    const { deal } = findShow(state, 'ho05-aimi-noite');
    const finalInst = accountReceipts(deal, show).installments.find((i) => i.remaining > 0n);
    markReceived(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'rec-final-bh',
      installmentId: finalInst.id,
      quote: finalInst.quote,
      date: '2026-12-05',
      book: 'internal',
      holder: 'nine-organization',
    });

    // Pagar custos (1.030) e carreira (2.370 = 1.422 + 474 + 474)
    for (const entry of productionRecord(state, 'ho05-aimi-noite').entries) {
      const q = directPaymentQuote(state, entry);
      markPaid(state, 'ho05-aimi-noite', 'bruno', { requestId: 'cost-' + entry.id, entryId: entry.id, date: '2026-12-06', quote: JSON.stringify(q) });
    }
    for (const line of ['share:ho05-aimi', 'share:ho05-bruno', 'share:ho05-nine-music']) {
      const posStep = position(state, 'ho05-aimi-noite');
      payAgreed(state, 'ho05-aimi-noite', 'bruno', {
        requestId: 'pay-' + line,
        line,
        date: '2026-12-06',
        quote: agreedQuote(posStep, posStep.rows.find((r) => r.line === line)),
      });
    }

    // Conferência exata: 4.000 recebidos, 3.700 saídas a terceiros, 300 Fee próprio acertado, 0 pendências, fechamento + PDF!
    const posFinal = position(state, 'ho05-aimi-noite');
    assert.equal(posFinal.received, 400000n);
    assert.equal(posFinal.cost, 103000n);
    assert.equal(posFinal.deductions.fee, 30000n);
    assert.equal(posFinal.deductions.commission, 30000n);
    assert.equal(posFinal.result, 237000n);
    assert.equal(posFinal.externalPaidTotal, 370000n);
    assert.equal(posFinal.ownSettledTotal, 30000n);
    assert.equal(posFinal.issues.length, 0);
    assert.equal(readyToClose(state, 'ho05-aimi-noite', 'bruno', posFinal), true);

    const snap1 = closeAgreed(state, 'ho05-aimi-noite', 'bruno');
    assert.equal(snap1.version, 1);
    assert.equal(snap1.received, '400000');
    assert.equal(snap1.externalPaid, '370000');
    assert.equal(snap1.ownSettled, '30000');
    const doc1 = statement(state, 'ho05-aimi-noite', 'bruno', 1);
    const pdf1 = artistPdf(doc1);
    assert.ok(pdf1.length > 500);
    assert.equal(Buffer.from(pdf1).toString('latin1').includes('NINE-SHOWS-ENSAIO'), false);

    // Revisão pós-fechamento: alterar Fee 10% -> 12% (R$ 360), exigir conciliação, ajustar diferença e fechar v2 preservando v1
    beginReview(state, 'ho05-aimi-noite', 'bruno', 'Ajuste de Fee acordado após revisão');
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'rate', {
      kind: 'fee',
      termsId: termsOf(show).id,
      percent: '12',
    });
    assert.equal(readyToClose(state, 'ho05-aimi-noite', 'bruno', position(state, 'ho05-aimi-noite')), false);
    // Como todos os 4.000 já saíram (3.700 terceiros + 300 Fee), tentar aumentar Fee para 360 sem reduzir carreira falha na guarda de disponibilidade!
    recordRights(state, 'ho05-aimi-noite', 'bruno', { reason: 'Nova revisão de teste', reagreed: true });
    assert.throws(() =>
      recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
        line: 'fee:nine-organization',
        amount: '60',
        date: '2026-12-07',
        ownFeeSettlement: true,
        occurred: true,
      }),
    );
    // Reverter Fee de volta para 10% e reconciliar permite fechar v2 preservando v1 imutável
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'rate', {
      kind: 'fee',
      termsId: termsOf(show).id,
      percent: '10',
    });
    recordRights(state, 'ho05-aimi-noite', 'bruno', { reason: 'Retorno ao acordo original', reagreed: true });
    const snap2 = closeAgreed(state, 'ho05-aimi-noite', 'bruno');
    assert.equal(snap2.version, 2);
    assert.equal(show.closures[0].version, 1);
  });
});

test('PF-C01a · domínio exige escolha válida, versão e consistência no Pix divergente, aceita outro destino vazio e preserva caso comum', () => {
  const state = seed();
  saveEntry(state, 'aurora', 'lia', 'producao', {
    kind: 'team',
    requestId: 'c01a-lia',
    personId: 'lia',
    description: 'Produção',
    amount: '500',
  });
  const entry = productionRecord(state, 'aurora').entries.find((e) => e.id === 'c01a-lia');
  saveDestination(state, 'aurora', 'lia', 'producao', 'lia', 'PIX-LIA-NOVO');
  const details = entryPaymentDetails(state, entry);
  assert.equal(details.divergent, true);
  assert.ok(details.version);

  // 1) Ausência de destinationChoice recusa (caso V8 da revisão PF)
  assert.throws(() =>
    savePayment(state, 'aurora', 'finance', {
      requestId: 'c01a-missing',
      entryId: entry.id,
      date: '2026-12-03',
      amount: '500',
    }),
  );
  // 2) Valor inválido de destinationChoice recusa
  assert.throws(() =>
    savePayment(state, 'aurora', 'finance', {
      requestId: 'c01a-bad-enum',
      entryId: entry.id,
      date: '2026-12-03',
      amount: '500',
      destinationChoice: 'arbitrary',
      destination: 'PIX-LIA-NOVO',
    }),
  );
  // 3) Escolha 'recorded' com destino inconsistente recusa
  assert.throws(() =>
    savePayment(state, 'aurora', 'finance', {
      requestId: 'c01a-mismatch-rec',
      entryId: entry.id,
      date: '2026-12-03',
      amount: '500',
      destinationChoice: 'recorded',
      destination: 'PIX-LIA-NOVO',
    }),
  );
  // 4) Escolha 'current' com destino inconsistente recusa
  assert.throws(() =>
    savePayment(state, 'aurora', 'finance', {
      requestId: 'c01a-mismatch-cur',
      entryId: entry.id,
      date: '2026-12-03',
      amount: '500',
      destinationChoice: 'current',
      destination: 'LIA-TESTE',
    }),
  );
  // 5) Versão obsoleta recusa
  assert.throws(() =>
    savePayment(state, 'aurora', 'finance', {
      requestId: 'c01a-stale-ver',
      entryId: entry.id,
      date: '2026-12-03',
      amount: '500',
      destinationChoice: 'current',
      destination: 'PIX-LIA-NOVO',
      destinationVersion: 'stale-version',
    }),
  );
  // 6) Escolha 'other' com destino vazio aceita sem obrigar Pix + idempotência por requestId
  const emptyOther = {
    requestId: 'c01a-other-empty',
    entryId: entry.id,
    date: '2026-12-03',
    amount: '200',
    destinationChoice: 'other',
    destination: '',
    destinationType: 'other',
    destinationVersion: details.version,
  };
  savePayment(state, 'aurora', 'finance', emptyOther);
  savePayment(state, 'aurora', 'finance', emptyOther);
  const afterOther = productionRecord(state, 'aurora').entries.find((e) => e.id === 'c01a-lia');
  assert.equal(afterOther.payments.length, 1);
  assert.equal(afterOther.payments[0].destination, '');

  // 7) Escolha 'current' coerente + versão válida aceita e quita saldo
  savePayment(state, 'aurora', 'finance', {
    requestId: 'c01a-current-ok',
    entryId: entry.id,
    date: '2026-12-03',
    amount: '300',
    destinationChoice: 'current',
    destination: 'PIX-LIA-NOVO',
    destinationType: 'pix',
    destinationVersion: details.version,
  });
  const afterFull = productionRecord(state, 'aurora').entries.find((e) => e.id === 'c01a-lia');
  assert.equal(balance(afterFull), 0n);
  assert.equal(afterFull.payments[1].destination, 'PIX-LIA-NOVO');

  // 8) Correção de pagamento já gravado continua funcionando sem exigir destinationChoice
  savePayment(state, 'aurora', 'finance', {
    entryId: entry.id,
    paymentId: afterFull.payments[0].id,
    date: '2026-12-04',
    amount: '200',
    destination: 'TED-CONFIRMADO',
    destinationType: 'other',
    note: 'Data corrigida pelo extrato',
  });
  assert.equal(productionRecord(state, 'aurora').entries.find((e) => e.id === 'c01a-lia').payments[0].date, '2026-12-04');
});

test('PF-C04a · complemento sem motivo só preenche campos ausentes e nunca sobrescreve fato conhecido sem justificativa', () => {
  const s = r1Seed();
  const { deal } = findShow(s, 'p03-palco');
  // Caso V8 da revisão PF: recebimento com holder já conhecido ('nine-organization') e book ausente
  saveReceipt(s, 'p03-palco', 'finance', {
    requestId: 'c04a-holder-only',
    amount: '100',
    date: '2026-11-29',
    holder: 'nine-organization',
  });
  const r1 = deal.receipts.find((e) => e.id === 'c04a-holder-only');
  assert.equal(r1.holder, 'nine-organization');
  assert.equal(r1.book ?? null, null);

  // Tentar alterar holder já conhecido para 'seller-ana' enquanto preenche book sem motivo -> RECUSA!
  assert.throws(() =>
    saveReceipt(s, 'p03-palco', 'finance', {
      receiptId: receiptKey(r1),
      originOnly: true,
      book: 'internal',
      holder: 'seller-ana',
    }),
  );
  // Tentar limpar holder já conhecido sem motivo -> RECUSA!
  assert.throws(() =>
    saveReceipt(s, 'p03-palco', 'finance', {
      receiptId: receiptKey(r1),
      originOnly: true,
      book: 'internal',
      holder: '',
    }),
  );
  // Complementar APENAS o campo ausente (book: 'internal', preservando holder: 'nine-organization') sem motivo -> ACEITA!
  saveReceipt(s, 'p03-palco', 'finance', {
    receiptId: receiptKey(r1),
    originOnly: true,
    book: 'internal',
    holder: 'nine-organization',
  });
  const r1After = deal.receipts.find((e) => e.id === 'c04a-holder-only');
  assert.equal(r1After.book, 'internal');
  assert.equal(r1After.holder, 'nine-organization');

  // Alterar titular já conhecido COM motivo explícito -> ACEITA preservando previous e valor/data
  saveReceipt(s, 'p03-palco', 'finance', {
    receiptId: receiptKey(r1After),
    originOnly: true,
    book: 'internal',
    holder: 'r1-palco',
    reason: 'Titular retificado conforme extrato',
  });
  const r1Fixed = deal.receipts.find((e) => e.id === 'c04a-holder-only');
  assert.equal(r1Fixed.holder, 'r1-palco');
  assert.equal(r1Fixed.amount, 10000);
  assert.equal(r1Fixed.reason, 'Titular retificado conforme extrato');

  // Caso inverso: book já conhecido ('internal') e holder ausente -> alterar book sem motivo RECUSA; preencher só holder ACEITA
  saveReceipt(s, 'p03-palco', 'finance', {
    requestId: 'c04a-book-only',
    amount: '200',
    date: '2026-11-29',
    book: 'internal',
  });
  const r2 = deal.receipts.find((e) => e.id === 'c04a-book-only');
  assert.throws(() =>
    saveReceipt(s, 'p03-palco', 'finance', {
      receiptId: receiptKey(r2),
      originOnly: true,
      book: 'external',
      holder: 'r1-palco',
    }),
  );
  saveReceipt(s, 'p03-palco', 'finance', {
    receiptId: receiptKey(r2),
    originOnly: true,
    book: 'internal',
    holder: 'r1-palco',
  });
  assert.equal(deal.receipts.find((e) => e.id === 'c04a-book-only').holder, 'r1-palco');
});

test('PF-C05 · parcial, correção/desfazer, isenção 0%, mudança de titularidade, insuficiência real e não generalização para comissão/carreira', () => {
  withHo05((state) => {
    const { show } = findShow(state, 'ho05-aimi-noite');
    // Confirmar sinal R$ 1.200,00 e pagar custos R$ 1.030,00 -> sobra disponível R$ 170,00 (< Fee R$ 300,00)
    reviewSignal(state, 'ho05-aimi-noite', 'bruno', {
      signalId: 'ho05-sig-aimi',
      status: 'confirmed',
      installmentId: 'ho05-inst-aimi-1',
      book: 'internal',
      holder: 'nine-organization',
    });
    classify(state, 'ho05-aimi-noite', 'bruno', { entryId: 'ho05-noite-van', category: 'own' });
    for (const entry of productionRecord(state, 'ho05-aimi-noite').entries) {
      const q = directPaymentQuote(state, entry);
      markPaid(state, 'ho05-aimi-noite', 'bruno', { requestId: 'c-' + entry.id, entryId: entry.id, date: '2026-12-05', quote: JSON.stringify(q) });
    }
    const posTight = position(state, 'ho05-aimi-noite');
    const feeTight = posTight.rows.find((r) => r.line === 'fee:nine-organization');
    assert.equal(feeTight.ownFeeAvailable, 17000n);
    assert.equal(agreedQuote(posTight, feeTight), null);

    // Tentar acertar R$ 300,00 com apenas R$ 170,00 disponíveis -> RECUSA!
    assert.throws(() =>
      recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
        line: 'fee:nine-organization',
        amount: '300',
        date: '2026-12-05',
        ownFeeSettlement: true,
        occurred: true,
      }),
    );
    // Acerto parcial de R$ 170,00 -> ACEITA; desfazer anotação -> restaura R$ 170,00 disponíveis!
    recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'own-partial-170',
      line: 'fee:nine-organization',
      amount: '170',
      date: '2026-12-05',
      ownFeeSettlement: true,
      occurred: true,
    });
    assert.equal(position(state, 'ho05-aimi-noite').ownSettledTotal, 17000n);
    recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
      line: 'fee:nine-organization',
      paymentId: 'own-partial-170',
      undo: true,
      onlyWrongRecord: true,
      reason: 'Anotação de ensaio desfeita',
    });
    assert.equal(position(state, 'ho05-aimi-noite').ownSettledTotal, 0n);

    // Não generaliza para comissão de mesmo titular!
    const t = termsOf(show);
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'holders', {
      termsId: t.id,
      payer: 'ho05-samyr',
      holder: 'ho05-samyr',
      agreed: true,
      reason: 'Teste de não generalização para comissão',
    });
    const posSamyr = position(state, 'ho05-aimi-noite');
    const samyrRow = posSamyr.rows.find((r) => r.line === 'commission:ho05-samyr');
    assert.equal(samyrRow.ownFee, false);
    assert.equal(agreedQuote(posSamyr, samyrRow), null);
    assert.throws(() =>
      recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
        line: 'commission:ho05-samyr',
        amount: '300',
        date: '2026-12-05',
        ownFeeSettlement: true,
        occurred: true,
      }),
    );

    // Isenção (Fee 0%): sem previsão/direito/obrigação, preservando histórico do fato desfeito
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'holders', {
      termsId: termsOf(show).id,
      payer: 'nine-organization',
      holder: 'nine-organization',
      agreed: true,
      reason: 'Restaura Nine Shows',
    });
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'rate', {
      kind: 'fee',
      termsId: termsOf(show).id,
      percent: '0',
    });
    const posZero = position(state, 'ho05-aimi-noite');
    assert.equal(posZero.deductions.fee, 0n);
    const feeZeroRow = posZero.rows.find((r) => r.line === 'fee:nine-organization');
    assert.equal(feeZeroRow?.forecast, undefined);
    assert.equal(feeZeroRow?.quote, null);
    assert.equal(feeZeroRow?.paid, 0n);
    assert.equal(feeZeroRow?.facts.length, 1);

    // Mudança de titularidade após acerto de Fee próprio invalida o acerto interno (divergence: true) e bloqueia fechamento
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'rate', {
      kind: 'fee',
      termsId: termsOf(show).id,
      percent: '10',
    });
    recordEconomicPayment(state, 'ho05-aimi-noite', 'bruno', {
      requestId: 'own-before-holder-change',
      line: 'fee:nine-organization',
      amount: '150',
      date: '2026-12-05',
      ownFeeSettlement: true,
      occurred: true,
    });
    reviseSection(state, 'ho05-aimi-noite', 'bruno', 'holders', {
      termsId: termsOf(show).id,
      payer: 'ho05-operadora',
      holder: 'ho05-operadora',
      agreed: true,
      reason: 'Mudança de operadora após acerto',
    });
    const posChangedHolder = position(state, 'ho05-aimi-noite');
    const feeChangedRow = posChangedHolder.rows.find((r) => r.line === 'fee:nine-organization');
    assert.equal(feeChangedRow.ownFee, false);
    assert.equal(feeChangedRow.divergence, true);
    assert.equal(readyToClose(state, 'ho05-aimi-noite', 'bruno', posChangedHolder), false);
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
