import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCentsInput } from '../src/domain/commercial';
import {
  computeDealReceiptAccount,
  computeShowFinancePosition,
  computeTeamFeeSummary,
  exactShares,
  formatRateUnits,
  parseRateUnits,
  percentOfCents,
  RATE_ONE_PERCENT,
  resolveActiveCareerRule,
  type CareerRuleSnapshot,
} from '../src/domain/finance';
import { buildArtistStatementPdf } from '../src/server/artist-pdf';

const baseRule: CareerRuleSnapshot = {
  id: 'rule-v1',
  version: 1,
  effectiveDate: '2026-01-01',
  artistPayeePersonId: 'p-artist',
  defaultFeeUnits: null,
  defaultFeePersonId: null,
  defaultCommissionUnits: null,
  defaultPayerPersonId: null,
  defaultHolderPersonId: null,
  defaultExternalFeeMode: 'EXEMPT',
  defaultExternalFeeAmountCents: null,
  defaultExternalFeePercentUnits: null,
  shares: [
    { personId: 'p-artist', name: 'Sol da Serra', units: 500_000n },
    { personId: 'p-partner', name: 'Joana Dias', units: 500_000n },
  ],
};

const payeeMeta = new Map([
  ['p-artist', { name: 'Sol da Serra', destination: 'sol@pix.example', destinationType: 'PIX' }],
  ['p-partner', { name: 'Joana Dias', destination: 'joana@pix.example', destinationType: 'PIX' }],
]);

test('D04 / S41-S44 · 10k = 7k cachê + 3k logística: déficit logístico 3,5k (-500) não duplica dedução e protege base 7k; sobra fica na carreira', () => {
  const deficitPos = computeShowFinancePosition({
    showId: 's1',
    phase: 'ACTIVE',
    confirmed: true,
    grossCents: 1_000_000n,
    commercialComposition: 'BREAKDOWN',
    commercialFeeCents: 700_000n,
    commercialLogisticsCents: 300_000n,
    terms: {
      scope: 'INTERNAL',
      payerIsNineOrg: true,
      payerPersonId: null,
      payerName: 'Nine Shows',
      holderIsNineOrg: true,
      holderPersonId: null,
      holderName: 'Nine Shows',
      feeUnits: 10n * RATE_ONE_PERCENT, // 10% sobre 7.000 = 700
      feeIsNineOrg: true,
      feePersonId: null,
      feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null,
      feeCreditorDestinationType: null,
      feeSpecific: false,
      commissionUnits: 5n * RATE_ONE_PERCENT, // 5% sobre 7.000 = 350
      commissionPersonId: 'p-seller',
      commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example',
      commissionCreditorDestinationType: 'PIX',
      commissionSpecific: false,
      compositionMode: null,
      baseFeeCents: null,
      logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [
      {
        id: 'c1',
        name: 'Voo e hotel',
        kind: 'EXPENSE',
        amountCents: 350_000n, // 3.500 -> déficit de 500
        funding: 'DUE',
        costCategory: 'LOGISTICS',
        hasPayee: true,
        removed: false,
        payments: [{ amountCents: 350_000n, divergence: false, voided: false }],
      },
    ],
    obligationPayments: [],
    attributedReceipts: [
      { receiptId: 'r1', amountCents: 1_000_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-10' },
    ],
    refundedForShowCents: 0n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 700_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });

  assert.equal(deficitPos.baseFeeCents, 700_000n);
  assert.equal(deficitPos.logisticsBudgetCents, 300_000n);
  assert.equal(deficitPos.logisticsDeltaCents, -50_000n);
  assert.equal(deficitPos.feeCents, 70_000n, 'Fee 10% sobre cachê 7k (nunca 10k)');
  assert.equal(deficitPos.commissionCents, 35_000n, 'Comissão 5% sobre cachê 7k (nunca 10k)');
  assert.equal(deficitPos.resultCents, 545_000n, '10.000 - 3.500 - 700 - 350 = 5.450 (déficit -500 contado 1x)');
  assert.equal(deficitPos.careerShares[0].amountCents, 272_500n);
  assert.equal(deficitPos.careerShares[1].amountCents, 272_500n);

  // Sobra logística (gasto 2.400 sobre verba 3.000 -> +600 fica na carreira)
  const surplusPos = computeShowFinancePosition({
    showId: 's2',
    phase: 'ACTIVE',
    confirmed: true,
    grossCents: 1_000_000n,
    commercialComposition: 'BREAKDOWN',
    commercialFeeCents: 700_000n,
    commercialLogisticsCents: 300_000n,
    terms: {
      scope: 'INTERNAL',
      payerIsNineOrg: true,
      payerPersonId: null,
      payerName: 'Nine Shows',
      holderIsNineOrg: true,
      holderPersonId: null,
      holderName: 'Nine Shows',
      feeUnits: 10n * RATE_ONE_PERCENT,
      feeIsNineOrg: true,
      feePersonId: null,
      feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null,
      feeCreditorDestinationType: null,
      feeSpecific: false,
      commissionUnits: 5n * RATE_ONE_PERCENT,
      commissionPersonId: 'p-seller',
      commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example',
      commissionCreditorDestinationType: 'PIX',
      commissionSpecific: false,
      compositionMode: null,
      baseFeeCents: null,
      logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [
      {
        id: 'c2',
        name: 'Van',
        kind: 'EXPENSE',
        amountCents: 240_000n,
        funding: 'DUE',
        costCategory: 'LOGISTICS',
        hasPayee: true,
        removed: false,
        payments: [{ amountCents: 240_000n, divergence: false, voided: false }],
      },
    ],
    obligationPayments: [],
    attributedReceipts: [
      { receiptId: 'r2', amountCents: 1_000_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-10' },
    ],
    refundedForShowCents: 0n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 700_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });
  assert.equal(surplusPos.logisticsDeltaCents, 60_000n);
  assert.equal(surplusPos.resultCents, 655_000n, 'Sobra +600 permanece na carreira');
});

test('PF-H12 · 1.500 cachê, custos 603,26 sem classificação obrigatória, Fee/Com 75 cada => carreira 746,74 (373,37 + 373,37)', () => {
  const pos = computeShowFinancePosition({
    showId: 's-pfh12',
    phase: 'ACTIVE',
    confirmed: true,
    grossCents: 150_000n,
    commercialComposition: 'FEE',
    commercialFeeCents: 150_000n,
    commercialLogisticsCents: null,
    terms: {
      scope: 'INTERNAL',
      payerIsNineOrg: true,
      payerPersonId: null,
      payerName: 'Nine Shows',
      holderIsNineOrg: true,
      holderPersonId: null,
      holderName: 'Nine Shows',
      feeUnits: 5n * RATE_ONE_PERCENT,
      feeIsNineOrg: true,
      feePersonId: null,
      feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null,
      feeCreditorDestinationType: null,
      feeSpecific: false,
      commissionUnits: 5n * RATE_ONE_PERCENT,
      commissionPersonId: 'p-seller',
      commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example',
      commissionCreditorDestinationType: 'PIX',
      commissionSpecific: false,
      compositionMode: null,
      baseFeeCents: null,
      logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [
      { id: '1', name: 'Som', kind: 'TEAM', amountCents: 15_000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [{ amountCents: 15_000n, divergence: false, voided: false }] },
      { id: '2', name: 'Luz', kind: 'TEAM', amountCents: 20_000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [{ amountCents: 20_000n, divergence: false, voided: false }] },
      { id: '3', name: 'Roadie', kind: 'TEAM', amountCents: 15_000n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [{ amountCents: 15_000n, divergence: false, voided: false }] },
      { id: '4', name: 'Uber', kind: 'EXPENSE', amountCents: 4_698n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [{ amountCents: 4_698n, divergence: false, voided: false }] },
      { id: '5', name: 'Lanche', kind: 'EXPENSE', amountCents: 5_628n, funding: 'DUE', costCategory: 'UNCLASSIFIED', hasPayee: true, removed: false, payments: [{ amountCents: 5_628n, divergence: false, voided: false }] },
    ],
    obligationPayments: [
      { id: 'op1', obligationKind: 'FEE', obligationKey: 'FEE:nine', settlementType: 'OWN_FEE_SETTLEMENT', amountCents: 7_500n, paidAt: '2026-12-15', recipientPersonId: null, recipientName: 'Nine Shows', destinationSnapshot: null, destinationTypeSnapshot: 'INTERNAL', divergence: false, voided: false },
      { id: 'op2', obligationKind: 'COMMISSION', obligationKey: 'COMMISSION:p-seller', settlementType: 'EXTERNAL_PAYMENT', amountCents: 7_500n, paidAt: '2026-12-15', recipientPersonId: 'p-seller', recipientName: 'Renato Vale', destinationSnapshot: 'renato@pix.example', destinationTypeSnapshot: 'PIX', divergence: false, voided: false },
      { id: 'op3', obligationKind: 'CAREER_SHARE', obligationKey: 'CAREER_SHARE:p-artist', settlementType: 'EXTERNAL_PAYMENT', amountCents: 37_337n, paidAt: '2026-12-15', recipientPersonId: 'p-artist', recipientName: 'Sol da Serra', destinationSnapshot: 'sol@pix.example', destinationTypeSnapshot: 'PIX', divergence: false, voided: false },
      { id: 'op4', obligationKind: 'CAREER_SHARE', obligationKey: 'CAREER_SHARE:p-partner', settlementType: 'EXTERNAL_PAYMENT', amountCents: 37_337n, paidAt: '2026-12-15', recipientPersonId: 'p-partner', recipientName: 'Joana Dias', destinationSnapshot: 'joana@pix.example', destinationTypeSnapshot: 'PIX', divergence: false, voided: false },
    ],
    attributedReceipts: [
      { receiptId: 'r1', amountCents: 50_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-01' },
      { receiptId: 'r2', amountCents: 100_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-12' },
    ],
    refundedForShowCents: 0n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 150_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });

  assert.equal(pos.totalCostCents, 60_326n);
  assert.equal(pos.feeCents, 7_500n);
  assert.equal(pos.commissionCents, 7_500n);
  assert.equal(pos.resultCents, 74_674n);
  assert.equal(pos.careerShares[0].amountCents, 37_337n);
  assert.equal(pos.careerShares[1].amountCents, 37_337n);
  assert.equal(pos.externalPaidTotalCents, 142_500n, 'Saídas externas: 603,26 + 75,00 + 746,74 = 1.425,00 (sem contar Fee próprio como saída externa)');
  assert.equal(pos.ownSettledTotalCents, 7_500n, 'Fee próprio acertado separadamente');
  assert.equal(pos.closeable, true, 'Pronto para fechar sem classificação obrigatória de custos');
  assert.deepEqual(pos.issues, []);
});

test('S50 · exactShares maior resto, 1 centavo, estabilidade por permutação e RF-04 zero repasse negativo', () => {
  const sharesA = [
    { personId: 'id-b', name: 'B', units: 333_333n },
    { personId: 'id-a', name: 'A', units: 333_333n },
    { personId: 'id-c', name: 'C', units: 333_334n },
  ];
  const sharesB = [sharesA[2], sharesA[0], sharesA[1]];
  const resA = exactShares(100n, sharesA);
  const resB = exactShares(100n, sharesB);
  const byIdA = Object.fromEntries(resA.map(r => [r.personId, r.amountCents]));
  const byIdB = Object.fromEntries(resB.map(r => [r.personId, r.amountCents]));
  assert.deepEqual(byIdA, byIdB, 'Resultado invariante à ordem das linhas');
  assert.equal(resA.reduce((acc, r) => acc + r.amountCents, 0n), 100n);

  // 1 centavo com empate exato (50/50) desempata deterministicamente por personId ASC
  const oneCent = exactShares(1n, [
    { personId: 'z-id', name: 'Z', units: 500_000n },
    { personId: 'a-id', name: 'A', units: 500_000n },
  ]);
  assert.equal(oneCent.find(x => x.personId === 'a-id')?.amountCents, 1n);
  assert.equal(oneCent.find(x => x.personId === 'z-id')?.amountCents, 0n);

  // Resultado negativo -> zero repasse negativo
  const neg = exactShares(-40_000n, sharesA);
  assert.equal(neg.every(r => r.amountCents === 0n), true);

  assert.equal(parseRateUnits('7,5%'), 75_000n);
  assert.equal(formatRateUnits(75_000n), '7,5');
  assert.equal(percentOfCents(100n, 333_333n), 33n);
});

test('PF-C07 / D05.2 · sinal confirmado abate parcela elegível sem duplicar caixa e preserva cotação da parcela seguinte', () => {
  const acc = computeDealReceiptAccount({
    dealTotalCents: 150_000n,
    showIds: ['s1'],
    installments: [
      { id: 'i1', position: 1, amountCents: 50_000n, percentUnits: null, dueDate: '2026-12-01' },
      { id: 'i2', position: 2, amountCents: 100_000n, percentUnits: null, dueDate: '2026-12-15' },
    ],
    signals: [
      { id: 'ev1', amountCents: 50_000n, paidAt: '2026-12-01', scopeShowIds: ['s1'], latestConferenceStatus: 'CONFIRMED', latestConferenceNote: null },
    ],
    receipts: [
      {
        id: 'rec1', kind: 'RECEIPT', signalEvidenceId: 'ev1', installmentId: null, amountCents: 50_000n,
        receivedAt: '2026-12-01', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null,
        holderName: 'Nine Shows', holderTeamId: 't-nine', originShowId: 's1', splitGroupId: null,
        note: null, voided: false, attributions: null,
      },
    ],
  });
  assert.equal(acc.netReceivedCents, 50_000n, 'Sinal confirmado conta 1x (não 100k)');
  assert.equal(acc.dealRemainingCents, 100_000n);
  assert.equal(acc.installments[0].status, 'PAID', 'Parcela 1 abatida pelo sinal confirmado');
  assert.equal(acc.installments[0].absorbedPaidCents, 50_000n);
  assert.equal(acc.installments[0].directQuote, null);
  assert.equal(acc.installments[1].status, 'OPEN');
  assert.equal(acc.installments[1].payableCents, 100_000n);
  assert.ok(acc.installments[1].directQuote);
});

test('UX-03B T03 · Taxa Nine Shows isenta sem dívida R$ 0, % sobre cachê original (nunca logística) e autonomia externa', () => {
  const exempt = computeTeamFeeSummary(null, 700_000n, [], true);
  assert.equal(exempt.applicable, false);
  assert.equal(exempt.status, 'EXEMPT');
  assert.equal(exempt.dueCents, 0n);

  const pct = computeTeamFeeSummary(
    { mode: 'PERCENT', fixedAmountCents: null, percentUnits: 5n * RATE_ONE_PERCENT, debtorTeamId: 't-ext', source: 'SHOW_OVERRIDE' },
    700_000n,
    [{ id: 'e1', amountCents: 35_000n, status: 'DECLARED', conferenceStatus: 'PENDING', holderIsNineOrg: true, holderPersonId: null, holderDivergent: false, voided: false }],
    true,
  );
  assert.equal(pct.applicable, true);
  assert.equal(pct.dueCents, 35_000n);
  assert.equal(pct.remainingToInformCents, 0n, '100% informado permite fechamento autônomo externo (D05.5)');
  assert.equal(pct.remainingToConfirmCents, 35_000n);
  assert.equal(pct.status, 'DECLARED');

  // Regra de carreira vigente pela data de venda (S45 não retroativa)
  const v2: CareerRuleSnapshot = { ...baseRule, id: 'rule-v2', version: 2, effectiveDate: '2027-01-01' };
  assert.equal(resolveActiveCareerRule([baseRule, v2], '2026-12-20')?.id, 'rule-v1');
  assert.equal(resolveActiveCareerRule([baseRule, v2], '2027-02-01')?.id, 'rule-v2');
});

test('ADV17 + RF-04/V55 · cancelamento com devolução total zera comissão; negativo legítimo fecha sem lembrete anterior', () => {
  const canceled = computeShowFinancePosition({
    showId: 's-cancel',
    phase: 'CANCELED',
    confirmed: true,
    grossCents: 200_000n,
    commercialComposition: 'FEE',
    commercialFeeCents: 200_000n,
    commercialLogisticsCents: null,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine Shows',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine Shows',
      feeUnits: 10n * RATE_ONE_PERCENT, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 10n * RATE_ONE_PERCENT, commissionPersonId: 'p-seller', commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example', commissionCreditorDestinationType: 'PIX', commissionSpecific: false,
      compositionMode: null, baseFeeCents: null, logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [],
    obligationPayments: [],
    attributedReceipts: [{ receiptId: 'r1', amountCents: 200_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-01' }],
    refundedForShowCents: 200_000n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 200_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });
  assert.equal(canceled.feeCents, 0n);
  assert.equal(canceled.commissionCents, 0n, 'ADV17: devolução integral sem retenção zera comissão');
  assert.equal(canceled.isCanceledFullyRefunded, true);
  assert.equal(canceled.closeable, true, 'CF03/ADV17: cancelado com devolução integral liquidada fecha pela resolução efetiva');

  // CF03: cancelado com retenção parcial (2.000 in, 500 refund = 1.500 retido, 800 custos) exige resolução explícita
  const partialUnresolved = computeShowFinancePosition({
    showId: 's-cancel-partial',
    phase: 'CANCELED',
    confirmed: true,
    grossCents: 200_000n,
    commercialComposition: 'FEE',
    commercialFeeCents: 200_000n,
    commercialLogisticsCents: null,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine Shows',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine Shows',
      feeUnits: 10n * RATE_ONE_PERCENT, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 10n * RATE_ONE_PERCENT, commissionPersonId: 'p-seller', commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example', commissionCreditorDestinationType: 'PIX', commissionSpecific: false,
      compositionMode: null, baseFeeCents: null, logisticsBudgetCents: null,
      canceledTermsConfirmed: false,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [
      { id: 'cp', name: 'Som', kind: 'EXPENSE', amountCents: 80_000n, funding: 'DUE', costCategory: 'OWN', hasPayee: true, removed: false, payments: [{ amountCents: 80_000n, divergence: false, voided: false }] },
    ],
    obligationPayments: [],
    attributedReceipts: [{ receiptId: 'r1', amountCents: 200_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-01' }],
    refundedForShowCents: 50_000n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 200_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });
  assert.equal(partialUnresolved.feeCents, 0n, 'Retenção parcial não aciona Fee automaticamente');
  assert.equal(partialUnresolved.commissionCents, 0n, 'Retenção parcial não aciona comissão automaticamente');
  assert.equal(partialUnresolved.canceledNeedsResolution, true);
  assert.equal(partialUnresolved.closeable, false);

  // Cancelado sem movimento nem obrigação -> não exige fechamento artificial
  const noMov = computeShowFinancePosition({
    showId: 's-cancel-empty',
    phase: 'CANCELED',
    confirmed: true,
    grossCents: 200_000n,
    commercialComposition: 'FEE',
    commercialFeeCents: 200_000n,
    commercialLogisticsCents: null,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine Shows',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine Shows',
      feeUnits: 10n * RATE_ONE_PERCENT, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 10n * RATE_ONE_PERCENT, commissionPersonId: 'p-seller', commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example', commissionCreditorDestinationType: 'PIX', commissionSpecific: false,
      compositionMode: null, baseFeeCents: null, logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [],
    obligationPayments: [],
    attributedReceipts: [],
    refundedForShowCents: 0n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 200_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });
  assert.equal(noMov.canceledNoMovement, true);
  assert.equal(noMov.closeable, false);

  // RF-04 negativo legítimo (-400,00) com custos quitados fecha sem lembrete V55
  const negPos = computeShowFinancePosition({
    showId: 's-neg',
    phase: 'ACTIVE',
    confirmed: true,
    grossCents: 100_000n,
    commercialComposition: 'FEE',
    commercialFeeCents: 100_000n,
    commercialLogisticsCents: null,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine Shows',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine Shows',
      feeUnits: 0n, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 0n, commissionPersonId: 'p-seller', commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example', commissionCreditorDestinationType: 'PIX', commissionSpecific: false,
      compositionMode: null, baseFeeCents: null, logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [
      { id: 'cn', name: 'Som', kind: 'EXPENSE', amountCents: 140_000n, funding: 'DUE', costCategory: 'OWN', hasPayee: true, removed: false, payments: [{ amountCents: 140_000n, divergence: false, voided: false }] },
    ],
    obligationPayments: [],
    attributedReceipts: [{ receiptId: 'rn', amountCents: 100_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2026-12-01' }],
    refundedForShowCents: 0n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 100_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });
  assert.equal(negPos.resultCents, -40_000n);
  assert.equal(negPos.negativeResult, true);
  assert.equal(negPos.closeable, true);
});

test('V67 CF02 + CF03 + CF05 · devolução por parcela, OTHER_PAID fora do caixa titular e precisão BigInt', () => {
  // CF02: devolução vinculada marca REFUNDED sem dívida fantasma após cancelamento
  const refAcc = computeDealReceiptAccount({
    dealTotalCents: 200_000n,
    showIds: ['s1'],
    installments: [{ id: 'i1', position: 1, amountCents: 200_000n, percentUnits: null, dueDate: '2027-01-10' }],
    signals: [],
    allCanceled: true,
    receipts: [
      {
        id: 'r1', kind: 'RECEIPT', signalEvidenceId: null, installmentId: 'i1', amountCents: 200_000n,
        receivedAt: '2027-01-01', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null,
        holderName: 'Nine Shows', holderTeamId: 't-nine', originShowId: 's1', splitGroupId: null, note: null, voided: false, attributions: null,
      },
      {
        id: 'rf1', kind: 'REFUND', signalEvidenceId: null, installmentId: 'i1', amountCents: 200_000n,
        receivedAt: '2027-01-05', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null,
        holderName: 'Nine Shows', holderTeamId: 't-nine', originShowId: 's1', splitGroupId: null, note: null, voided: false, attributions: null,
      },
    ],
  });
  assert.equal(refAcc.netReceivedCents, 0n);
  assert.equal(refAcc.dealRemainingCents, 0n, 'Cancelamento não gera dívida comercial fantasma');
  assert.equal(refAcc.installments[0].status, 'REFUNDED');
  assert.equal(refAcc.installments[0].directQuote, null);

  // CF02: devolução sem vínculo bloqueia directQuote para não ratear por hipótese
  const unlinkedRef = computeDealReceiptAccount({
    dealTotalCents: 200_000n,
    showIds: ['s1'],
    installments: [{ id: 'i1', position: 1, amountCents: 200_000n, percentUnits: null, dueDate: '2027-01-10' }],
    signals: [],
    receipts: [
      {
        id: 'r1', kind: 'RECEIPT', signalEvidenceId: null, installmentId: 'i1', amountCents: 150_000n,
        receivedAt: '2027-01-01', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null,
        holderName: 'Nine Shows', holderTeamId: 't-nine', originShowId: 's1', splitGroupId: null, note: null, voided: false, attributions: null,
      },
      {
        id: 'rf1', kind: 'REFUND', signalEvidenceId: null, installmentId: null, amountCents: 50_000n,
        receivedAt: '2027-01-05', book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null,
        holderName: 'Nine Shows', holderTeamId: 't-nine', originShowId: 's1', splitGroupId: null, note: null, voided: false, attributions: null,
      },
    ],
  });
  assert.equal(unlinkedRef.unlinkedRefundedCents, 50_000n);
  assert.equal(unlinkedRef.installments[0].directQuote, null);

  // CF03: RF-04 10k/9k/700/700 => -400; OTHER_PAID não consome caixa do titular Nine
  const rf04 = computeShowFinancePosition({
    showId: 's-rf04',
    phase: 'ACTIVE',
    confirmed: true,
    grossCents: 1_000_000n,
    commercialComposition: 'FEE',
    commercialFeeCents: 1_000_000n,
    commercialLogisticsCents: null,
    terms: {
      scope: 'INTERNAL', payerIsNineOrg: true, payerPersonId: null, payerName: 'Nine Shows',
      holderIsNineOrg: true, holderPersonId: null, holderName: 'Nine Shows',
      feeUnits: 7n * RATE_ONE_PERCENT, feeIsNineOrg: true, feePersonId: null, feeCreditorName: 'Nine Shows',
      feeCreditorDestination: null, feeCreditorDestinationType: null, feeSpecific: false,
      commissionUnits: 7n * RATE_ONE_PERCENT, commissionPersonId: 'p-seller', commissionCreditorName: 'Renato Vale',
      commissionCreditorDestination: 'renato@pix.example', commissionCreditorDestinationType: 'PIX', commissionSpecific: false,
      compositionMode: null, baseFeeCents: null, logisticsBudgetCents: null,
    },
    careerRule: baseRule,
    careerPayeeMeta: payeeMeta,
    costs: [
      { id: 'c1', name: 'Som', kind: 'EXPENSE', amountCents: 860_000n, funding: 'DUE', costCategory: 'OWN', hasPayee: true, removed: false, payments: [{ amountCents: 860_000n, divergence: false, voided: false }] },
      { id: 'c2', name: 'Hotel terceiro', kind: 'EXPENSE', amountCents: 40_000n, funding: 'OTHER_PAID', costCategory: 'OWN', hasPayee: true, removed: false, payments: [] },
    ],
    obligationPayments: [
      {
        id: 'op-c', obligationKind: 'COMMISSION', obligationKey: 'COMMISSION:p-seller',
        settlementType: 'EXTERNAL_PAYMENT', amountCents: 70_000n, paidAt: '2027-01-11',
        recipientPersonId: 'p-seller', recipientName: 'Renato Vale', destinationSnapshot: 'renato@pix.example',
        destinationTypeSnapshot: 'PIX', divergence: false, voided: false,
      },
    ],
    attributedReceipts: [{ receiptId: 'r1', amountCents: 1_000_000n, book: 'INTERNAL', holderIsNineOrg: true, holderPersonId: null, holderTeamId: 't-nine', receivedAt: '2027-01-01' }],
    refundedForShowCents: 0n,
    finesReceivedForShowCents: 0n,
    finesPaidForShowCents: 0n,
    receiptIssues: [],
    inboundTransferToShowCents: 0n,
    pendingInboundTransferCents: 0n,
    divergentInboundTransferCents: 0n,
    teamFeeSummary: computeTeamFeeSummary(null, 1_000_000n, [], false),
    operatingTeamId: 't-nine',
    isNineContext: true,
  });
  assert.equal(rf04.totalCostCents, 900_000n);
  assert.equal(rf04.otherPaidCostsCents, 40_000n);
  assert.equal(rf04.holderCashCostsCents, 860_000n, 'OTHER_PAID não consome caixa do titular');
  assert.equal(rf04.resultCents, -40_000n);
  assert.equal(rf04.availableOwnFeeCash, 70_000n);
  assert.equal(rf04.lines.find(l => l.kind === 'FEE')?.directQuote, null, 'Resultado negativo bloqueia baixa direta de Fee próprio');

  // CF05: formatação BigInt acima de Number.MAX_SAFE_INTEGER sem perda de precisão
  const huge = 900719925474099312n;
  assert.equal(formatCentsInput(huge), '9.007.199.254.740.993,12');
});

test('D05.5 · buildArtistStatementPdf gera PDF 1.4 determinístico com WinAnsi pt-BR e sem Pix de terceiros', () => {
  const input = {
    closureId: 'cl-001',
    showId: 'sh-001',
    version: 1,
    closedAtIso: '2026-12-18T14:00:00.000Z',
    artistName: 'Sol da Serra',
    showTitle: 'Noite de São João',
    commercialDate: '2026-12-20',
    grossCents: 150_000n,
    baseFeeCents: 150_000n,
    logisticsBudgetCents: 0n,
    costCents: 60_326n,
    feeCents: 7_500n,
    commissionCents: 7_500n,
    teamFeeCents: 0n,
    resultCents: 74_674n,
    receivedCents: 150_000n,
    ownShareCents: 37_337n,
    ownShareUnits: 500_000n,
    receipts: [{ date: '2026-12-01', amountCents: 50_000n }, { date: '2026-12-12', amountCents: 100_000n }],
    costs: [{ name: 'Técnico de som', amountCents: 60_326n }],
    ownPayments: [{ date: '2026-12-18', amountCents: 37_337n }],
  };
  const pdf1 = buildArtistStatementPdf(input);
  const pdf2 = buildArtistStatementPdf(input);
  assert.deepEqual(pdf1, pdf2, 'PDF determinístico byte-a-byte');
  assert.equal(pdf1.subarray(0, 8).toString('ascii'), '%PDF-1.4');
  const text = pdf1.toString('latin1');
  assert.match(text, /DEMONSTRATIVO DO ARTISTA/);
  assert.match(text, /Sol da Serra/);
  assert.match(text, /Fechamento v1/);
  assert.match(text, /373,37/);
  assert.doesNotMatch(text, /@pix\.example/i, 'Jamais incluir chaves Pix no demonstrativo do Artista');
});

import { resolveShowEconomicRuleDate, resolveShowFinanceTeamId, historicalBooks, onlyBook, teamFeeDebtor } from '../src/domain/finance';

test('A04 · fronteira civil em São Paulo, sinal tardio e referências preservadas por livro', () => {
  const base = { createdAt: '2026-02-01', confirmedAt: '2026-03-01T02:59:59.999Z',
    firstSignalPaidAt: '2026-03-06', latestTermsSoldDate: null };
  for (const time of ['00:00:00','02:59:59.999']) {
    assert.equal(resolveShowEconomicRuleDate({ ...base, confirmedAt: new Date('2026-03-01T' + time + 'Z') }), '2026-02-28');
  }
  assert.equal(resolveShowEconomicRuleDate({ ...base, confirmedAt: '2026-03-01T03:00:00Z' }), '2026-03-01');
  assert.equal(resolveShowEconomicRuleDate({ ...base, confirmedAt: null }), '2026-03-06');
  assert.equal(resolveShowEconomicRuleDate({ ...base, confirmedAt: null, firstSignalPaidAt: null }), base.createdAt);
  const paid = { ...base, confirmedCivilDate: '2026-03-01' };
  assert.equal(resolveShowEconomicRuleDate(paid), '2026-03-01');
  const closed = { ...paid, closureSnapshot: { soldDate: '2026-02-26' } };
  assert.equal(resolveShowEconomicRuleDate(closed), '2026-02-26');
  assert.equal(resolveShowEconomicRuleDate({ ...closed, latestTermsSoldDate: '2026-02-27' }), '2026-02-27');
});

test('A10 · gestão corrente não escolhe nem transfere o livro histórico', () => {
  const previous = { obligationPayments: [{ teamId: 'A' }], productionEntries: [{ ownerTeamId: 'A' }] };
  for (const financeMode of ['NONE', 'UNASSIGNED'] as const) {
    assert.equal(resolveShowFinanceTeamId({ financeMode, financeTeamId: 'A' }), null);
  }
  for (const financeMode of ['INTERNAL', 'EXTERNAL'] as const) {
    assert.equal(resolveShowFinanceTeamId({ financeMode, financeTeamId: null }), null);
    assert.equal(resolveShowFinanceTeamId({ financeMode, financeTeamId: 'B' }), 'B');
  }
  assert.equal(onlyBook(historicalBooks(previous)), 'A');
  assert.equal(onlyBook(historicalBooks({ ...previous, financialClosures: [{ teamId: 'B' }] })), null);
  assert.equal(onlyBook(historicalBooks({})), null);
});

test('A10 · a taxa não troca de devedor ao alterar o Financeiro', () => {
  const current = { financeMode: 'INTERNAL' as const, financeTeamId: 'nine', teamFeeRules: [], teamFeeEntries: [] };
  assert.equal(teamFeeDebtor(current), null);
  const paid = { ...current, teamFeeEntries: [{ debtorTeamId: 'exterior' }] };
  assert.equal(teamFeeDebtor(paid), 'exterior');
  assert.equal(teamFeeDebtor({ ...paid, financeMode: 'NONE', financeTeamId: null }), 'exterior');
  assert.equal(teamFeeDebtor({ ...paid, teamFeeRules: [{ debtorTeamId: 'regra' }] }), 'regra');
  assert.equal(teamFeeDebtor({ ...paid, teamFeeEntries: [...paid.teamFeeEntries, { debtorTeamId: 'outra' }] }), null);
});
