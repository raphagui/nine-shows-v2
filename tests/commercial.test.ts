import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowsInstallmentRevision,
  amountFromPercent,
  calculateInstallmentPlan,
  checkMinimumFee,
  computeScheduleRadar,
  deserializeCents,
  effectiveCivilDate,
  evaluateInstallmentDelta,
  evaluateUnavailability,
  findExpiredShowIds,
  formatCents,
  formatPercentUnits,
  installmentLimits,
  isCivilDate,
  isClockTime,
  normalizeClockTime,
  parseCents,
  parseCivilDate,
  parsePercentUnits,
  resolveDealTotal,
  serializeBigInt,
  shareOfTotal,
  suggestsOvernight,
  validatePricingIntegrity,
} from '../src/domain/commercial';

const part = (amount: bigint | null, percent: bigint | null = null) => ({ amount, percent });

test('S97: teto exato, diferença de um centavo, plano parcial e total desconhecido', () => {
  assert.equal(installmentLimits([part(500001n)], 500000n).excess, 1n);
  assert.equal(allowsInstallmentRevision([part(500001n)], 500000n, [], null), false);
  assert.equal(allowsInstallmentRevision([part(500000n)], 500000n, [], null), true);
  assert.equal(installmentLimits([part(200000n)], 500000n).unplanned, 300000n);
  assert.equal(installmentLimits([part(200000n)], null).unplanned, null);
  assert.equal(installmentLimits([part(1n)], 0n).overLimit, true);
  assert.equal(installmentLimits([part(null, 1000001n)], null).percentExcess, 1n);
});

test('HARM-H01: diferença contextual de preço sem alterar parcelas', () => {
  const existing = [part(300000n), part(300000n), part(350000n)];
  assert.equal(installmentLimits(existing, 1100000n).unplanned, 150000n);
  assert.deepEqual(existing.map(item => item.amount), [300000n, 300000n, 350000n]);
  assert.equal(allowsInstallmentRevision(existing, 1100000n, existing, 950000n), true);
  assert.equal(allowsInstallmentRevision(existing, 949999n, existing, 950000n), false);

  const deltaUp = evaluateInstallmentDelta(950000n, 1100000n, existing);
  assert.equal(deltaUp.needsAttention, true);
  assert.equal(deltaUp.delta, 150000n);
  assert.equal(deltaUp.unplanned, 150000n);
  assert.equal(deltaUp.overLimit, false);
  assert.match(deltaUp.message, /1\.500,00/);

  const deltaDown = evaluateInstallmentDelta(950000n, 800000n, existing);
  assert.equal(deltaDown.needsAttention, true);
  assert.equal(deltaDown.overLimit, true);
  assert.equal(deltaDown.excess, 150000n);

  assert.equal(evaluateInstallmentDelta(950000n, 950000n, existing).needsAttention, false);
  assert.equal(evaluateInstallmentDelta(950000n, 1100000n, []).needsAttention, false);
});

test('S97: divergência antiga não piora e não impede reparo', () => {
  const prior = [part(600000n)];
  assert.equal(allowsInstallmentRevision(prior, 500000n, prior, 500000n), true);
  assert.equal(allowsInstallmentRevision([part(550000n)], 500000n, prior, 500000n), true);
  assert.equal(allowsInstallmentRevision([part(600001n)], 500000n, prior, 500000n), false);
  assert.equal(allowsInstallmentRevision([part(300000n), part(300000n)], 500000n, prior, 500000n), false);
  assert.throws(() => installmentLimits([part(-1n)], 500000n), RangeError);
  assert.throws(() => installmentLimits([part(null, -1n)], null), RangeError);
});

test('S97: percentual exato, arredondamento e desconhecido distinto de zero', () => {
  assert.equal(amountFromPercent(500000n, 400000n), 200000n);
  assert.equal(amountFromPercent(1n, 500000n), 1n);
  assert.equal(amountFromPercent(null, 500000n), null);
  assert.equal(amountFromPercent(0n, 500000n), 0n);
  assert.equal(amountFromPercent(500000n, null), null);
});

test('S80: madrugada é explícita, não altera data comercial e não inventa horário', () => {
  assert.equal(effectiveCivilDate('2026-12-02', '03:00', true), '2026-12-03');
  assert.equal(effectiveCivilDate('2026-12-02', '03:00', false), '2026-12-02');
  assert.equal(effectiveCivilDate('2026-12-31', '00:00', true), '2027-01-01');
  assert.equal(effectiveCivilDate('2028-02-29', '03:00', true), '2028-03-01');
  assert.equal(effectiveCivilDate('2026-12-02', null, true), '2026-12-02');
  assert.equal(effectiveCivilDate(null, null, false), null);
  assert.equal(suggestsOvernight('00:00'), true);
  assert.equal(suggestsOvernight('06:59'), true);
  assert.equal(suggestsOvernight('07:00'), false);
  assert.equal(suggestsOvernight(null), false);
});

test('S80/S89: datas e horários inválidos não viram datas válidas por normalização', () => {
  assert.equal(isCivilDate('2026-02-29'), false);
  assert.equal(isCivilDate('2028-02-29'), true);
  assert.equal(isCivilDate('2026-04-31'), false);
  assert.equal(isClockTime('24:00'), false);
  assert.equal(isClockTime('03:60'), false);
  assert.throws(() => effectiveCivilDate('2026-02-29', '03:00', true), RangeError);
  assert.throws(() => effectiveCivilDate(null, '03:00', false), RangeError);
  assert.throws(() => effectiveCivilDate('9999-12-31', '03:00', true), RangeError);
  assert.equal(normalizeClockTime('1'), '01:00');
  assert.equal(normalizeClockTime('0130'), '01:30');
  assert.equal(normalizeClockTime(''), null);
  assert.throws(() => normalizeClockTime('25:70'), RangeError);
  assert.equal(parseCivilDate('22/12/2026'), '2026-12-22');
  assert.throws(() => parseCivilDate('29/02/2026'), RangeError);
});

test('S97/S98: parsing exato em centavos, serialização BigInt e resíduo de 100% nas parcelas', () => {
  assert.equal(parseCents(''), null);
  assert.equal(parseCents('0,00'), 0n);
  assert.equal(parseCents('10.500,25'), 1050025n);
  assert.throws(() => parseCents('10,123'), RangeError);
  assert.throws(() => parseCents('abc'), RangeError);
  assert.equal(deserializeCents(serializeBigInt(1050025n)), 1050025n);
  assert.match(formatCents(1050025n), /10\.500,25/);
  assert.equal(formatPercentUnits(parsePercentUnits('33,3333')), '33,3333');
  assert.equal(shareOfTotal(300000n, 1000000n), 300000n);

  // 3 parcelas percentuais que somam exatamente 100% sobre R$ 100,00 -> resíduo absorvido na última
  const plan = calculateInstallmentPlan(
    [
      { source: 'percent', percentUnits: 333333n, dueDate: '2026-12-10' },
      { source: 'percent', percentUnits: 333333n, dueDate: '2026-12-15' },
      { source: 'percent', percentUnits: 333334n, dueDate: '2026-12-20' },
    ],
    10000n,
  );
  assert.equal(plan.allowed, true);
  assert.equal(plan.sum, 10000n);
  assert.deepEqual(plan.items.map(i => i.amountCents), [3333n, 3333n, 3334n]);
  assert.equal(plan.adjustment, 1n);
});

test('S99 / HARM-C01 / HARM-C02-G1: composições, total ativo, parcial, pactos e guarda contra payload contraditório', () => {
  // Solo breakdown completo e incompleto
  assert.equal(
    resolveDealTotal({
      priceMode: 'PACKAGE', packageComposition: 'GLOBAL', packageTotalCents: null, packageFeeCents: null, packageLogisticsCents: null,
      shows: [{ pricingComposition: 'BREAKDOWN', priceCents: null, feeCents: 700000n, logisticsCents: 300000n }],
    }).total,
    1000000n,
  );
  const partialBreakdown = resolveDealTotal({
    priceMode: 'PACKAGE', packageComposition: 'GLOBAL', packageTotalCents: null, packageFeeCents: null, packageLogisticsCents: null,
    shows: [{ pricingComposition: 'BREAKDOWN', priceCents: null, feeCents: 700000n, logisticsCents: null }],
  });
  assert.equal(partialBreakdown.total, null);
  assert.equal(partialBreakdown.knownSubtotal, 700000n);

  // HARM-C02-G1: rejeita combinação contraditória INDIVIDUAL + packageTotalCents
  assert.throws(
    () =>
      validatePricingIntegrity({
        priceMode: 'INDIVIDUAL',
        packageComposition: 'GLOBAL',
        packageTotalCents: 800000n,
        packageFeeCents: null,
        packageLogisticsCents: null,
        shows: [
          { pricingComposition: 'FEE', priceCents: null, feeCents: 500000n, logisticsCents: null },
          { pricingComposition: 'FEE', priceCents: null, feeCents: 450000n, logisticsCents: null },
        ],
      }),
    /preço por apresentação/,
  );

  // Excesso de 1 centavo em pactos individuais sobre total do pacote é rejeitado
  assert.throws(
    () =>
      validatePricingIntegrity({
        priceMode: 'PACKAGE',
        packageComposition: 'GLOBAL',
        packageTotalCents: 950000n,
        packageFeeCents: null,
        packageLogisticsCents: null,
        shows: [
          { pricingComposition: 'GLOBAL', priceCents: 500000n, feeCents: null, logisticsCents: null },
          { pricingComposition: 'GLOBAL', priceCents: 450001n, feeCents: null, logisticsCents: null },
        ],
      }),
    /excedem/,
  );

  // Composição FEE não aceita logística preenchida
  assert.throws(
    () =>
      validatePricingIntegrity({
        priceMode: 'PACKAGE',
        packageComposition: 'GLOBAL',
        packageTotalCents: null,
        packageFeeCents: null,
        packageLogisticsCents: null,
        shows: [{ pricingComposition: 'FEE', priceCents: null, feeCents: 500000n, logisticsCents: 10000n }],
      }),
    /Logística/,
  );
});

test('S80/S81/S82/S92/S27: radar não bloqueante em datas adjacentes, indisponibilidade, mínimo e expiração', () => {
  const s1 = {
    id: '1', artistId: 'a1', title: 'Noite A', commercialDate: '2026-12-02', clockTime: '03:00',
    overnight: true, effectiveDate: '2026-12-03', durationMinutes: 60, city: 'Campinas', phase: 'ACTIVE' as const, confirmed: true,
  };
  const s2 = {
    id: '2', artistId: 'a1', title: 'Noite B', commercialDate: '2026-12-03', clockTime: '03:30',
    overnight: false, effectiveDate: '2026-12-03', durationMinutes: 60, city: 'São Paulo', phase: 'ACTIVE' as const, confirmed: false,
  };
  const sCanceled = { ...s2, id: '3', phase: 'CANCELED' as const };
  const alerts = computeScheduleRadar(s1, [s1, s2, sCanceled]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, 'overlap');
  assert.equal(alerts[0].differentCity, true);

  // Indisponibilidade mesmo dia (definitivo) vs borda D+1
  const block = { id: 'u1', artistId: 'a1', date: '2026-12-03', active: true };
  assert.equal(evaluateUnavailability(s2, [block])?.definite, true);
  assert.equal(evaluateUnavailability(s1, [block])?.boundary, 'overnight_edge');

  // Mínimo S92: compara cachê, nunca bruto com logística
  assert.equal(
    checkMinimumFee({ pricingComposition: 'BREAKDOWN', priceCents: null, feeCents: 450000n, logisticsCents: 150000n }, 500000n).below,
    true,
  );
  assert.equal(
    checkMinimumFee({ pricingComposition: 'GLOBAL', priceCents: 400000n, feeCents: null, logisticsCents: null }, 500000n).below,
    false,
  );

  // Expiração S27: só expira negociação ativa não confirmada cuja data efetiva passou
  const expired = findExpiredShowIds(
    [
      { id: 'past-open', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-01', clockTime: '21:00', overnight: false, effectiveDate: '2026-12-01' },
      { id: 'past-d1-still-today', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-01', clockTime: '02:00', overnight: true, effectiveDate: '2026-12-02' },
      { id: 'past-confirmed', phase: 'ACTIVE', confirmedEvidenceId: 'ev1', commercialDate: '2026-12-01', clockTime: '21:00', overnight: false, effectiveDate: '2026-12-01' },
      { id: 'undated', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: null, clockTime: null, overnight: false, effectiveDate: null },
    ],
    '2026-12-02',
  );
  assert.deepEqual(expired, ['past-open']);
});
