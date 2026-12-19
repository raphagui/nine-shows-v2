import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addCivilDays,
  allowsInstallmentRevision,
  amountFromPercent,
  calculateInstallmentPlan,
  classifyDealProgress,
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
  isNegotiationExpired,
  negotiationExpirationDate,
  normalizeClockTime,
  parseCents,
  parseCivilDate,
  parsePercentUnits,
  resolveDealTotal,
  resolveConfirmedDealVolume,
  resolveScopedShowValues,
  todaySaoPaulo,
  resolveEffectiveShowPhase,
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

  // Indisponibilidade V54: data comercial governa bloqueio; sábado bloqueado não impede sexta D+1 (apenas aviso logístico)
  const block = { id: 'u1', artistId: 'a1', date: '2026-12-03', active: true };
  assert.equal(evaluateUnavailability(s2, [block])?.definite, true);
  assert.equal(evaluateUnavailability(s1, [block])?.definite, false);
  assert.equal(evaluateUnavailability(s1, [block])?.boundary, 'effective_date_logistics');
  assert.equal(evaluateUnavailability(s1, [block])?.logisticsNotice, true);

  // Mínimo S92: compara cachê, nunca bruto com logística
  assert.equal(
    checkMinimumFee({ pricingComposition: 'BREAKDOWN', priceCents: null, feeCents: 450000n, logisticsCents: 150000n }, 500000n).below,
    true,
  );
  assert.equal(
    checkMinimumFee({ pricingComposition: 'GLOBAL', priceCents: 400000n, feeCents: null, logisticsCents: null }, 500000n).below,
    false,
  );

  // Expiração S27 (V54/V60): mantém todo D+7 e expira somente a partir de D+8 pela data comercial
  const expired = findExpiredShowIds(
    [
      { id: 'd8-open', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-01', clockTime: '21:00', overnight: false, effectiveDate: '2026-12-01' },
      { id: 'd7-open', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-02', clockTime: '21:00', overnight: false, effectiveDate: '2026-12-02' },
      { id: 'd8-d1-open', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-01', clockTime: '02:00', overnight: true, effectiveDate: '2026-12-02' },
      { id: 'd8-confirmed', phase: 'ACTIVE', confirmedEvidenceId: 'ev1', commercialDate: '2026-12-01', clockTime: '21:00', overnight: false, effectiveDate: '2026-12-01' },
      { id: 'd8-postponed', phase: 'POSTPONED', confirmedEvidenceId: null, commercialDate: '2026-12-01', clockTime: null, overnight: false, effectiveDate: '2026-12-01' },
      { id: 'undated', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: null, clockTime: null, overnight: false, effectiveDate: null },
    ],
    '2026-12-09',
  );
  assert.deepEqual(expired, ['d8-open', 'd8-d1-open']);
});

test('E71-R01 (S27): carência D+7/D+8, virada de mês/bissexto/ano, D+1, confirmados/adiados/sem data e pacote parcial', () => {
  // Virada de mês (janeiro → fevereiro)
  assert.equal(isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-01-28' }, '2026-02-04'), false);
  assert.equal(isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-01-28' }, '2026-02-05'), true);
  assert.equal(negotiationExpirationDate('2026-01-28'), '2026-02-05');

  // Ano bissexto (2028-02-29 existe)
  assert.equal(addCivilDays('2028-02-24', 7), '2028-03-02');
  assert.equal(isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2028-02-24' }, '2028-03-02'), false);
  assert.equal(isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2028-02-24' }, '2028-03-03'), true);

  // Virada de ano (dezembro → janeiro)
  assert.equal(isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-28' }, '2027-01-04'), false);
  assert.equal(isNegotiationExpired({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-28' }, '2027-01-05'), true);

  // D+1 segue data comercial (2026-12-10 + 7 = 17 ativo; 18 expirado mesmo sendo madrugada de 11)
  const d1Show = { phase: 'ACTIVE' as const, confirmedEvidenceId: null, commercialDate: '2026-12-10', clockTime: '02:30', overnight: true, effectiveDate: '2026-12-11' };
  assert.equal(resolveEffectiveShowPhase(d1Show, '2026-12-17'), 'ACTIVE');
  assert.equal(resolveEffectiveShowPhase(d1Show, '2026-12-18'), 'EXPIRED');

  // Confirmado, adiado, cancelado, histórico e sem data não expiram
  assert.equal(resolveEffectiveShowPhase({ phase: 'ACTIVE', confirmedEvidenceId: 'ev-1', commercialDate: '2025-01-01' }, '2026-12-17'), 'ACTIVE');
  assert.equal(resolveEffectiveShowPhase({ phase: 'POSTPONED', confirmedEvidenceId: null, commercialDate: '2025-01-01' }, '2026-12-17'), 'POSTPONED');
  assert.equal(resolveEffectiveShowPhase({ phase: 'CANCELED', confirmedEvidenceId: null, commercialDate: '2025-01-01' }, '2026-12-17'), 'CANCELED');
  assert.equal(resolveEffectiveShowPhase({ phase: 'HISTORICAL', confirmedEvidenceId: 'ev-2', commercialDate: '2025-01-01' }, '2026-12-17'), 'HISTORICAL');
  assert.equal(resolveEffectiveShowPhase({ phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: null }, '2026-12-17'), 'ACTIVE');

  // Pacote parcial: apenas a apresentação não confirmada expira em D+8
  const partialIds = findExpiredShowIds(
    [
      { id: 'pkg-confirmed', phase: 'ACTIVE', confirmedEvidenceId: 'ev-1', commercialDate: '2026-12-01' },
      { id: 'pkg-open', phase: 'ACTIVE', confirmedEvidenceId: null, commercialDate: '2026-12-01' },
    ],
    '2026-12-09',
  );
  assert.deepEqual(partialIds, ['pkg-open']);
});

test('E71-R02 (S82 V54): bloqueio governado pela data comercial independe da ordem dos registros e preserva radar efetivo', () => {
  const fridayD1 = {
    artistId: 'a1',
    commercialDate: '2027-08-20',
    clockTime: '02:00',
    overnight: true,
    effectiveDate: '2027-08-21',
    durationMinutes: 90,
  };
  const saturdayShow = {
    artistId: 'a1',
    commercialDate: '2027-08-21',
    clockTime: '22:00',
    overnight: false,
    effectiveDate: '2027-08-21',
    durationMinutes: 90,
  };
  const blockFri = { id: 'b-fri', artistId: 'a1', date: '2027-08-20', active: true };
  const blockSat = { id: 'b-sat', artistId: 'a1', date: '2027-08-21', active: true };

  // 1. Sexta bloqueada / sábado livre -> sexta D+1 BLOQUEADA
  const friOnly = evaluateUnavailability(fridayD1, [blockFri]);
  assert.equal(friOnly?.definite, true);
  assert.equal(friOnly?.blocked, true);
  assert.equal(friOnly?.entry.id, 'b-fri');
  assert.equal(friOnly?.logisticsNotice, false);

  // 2. Sexta livre / sábado bloqueado -> sexta D+1 PERMITIDA (apenas aviso logístico)
  const satOnly = evaluateUnavailability(fridayD1, [blockSat]);
  assert.equal(satOnly?.definite, false);
  assert.equal(satOnly?.blocked, false);
  assert.equal(satOnly?.logisticsNotice, true);
  assert.equal(satOnly?.boundary, 'effective_date_logistics');

  // 3. Ambas bloqueadas em qualquer ordem -> SEMPRE bloqueado pela sexta (entry = b-fri) + aviso logístico
  for (const order of [[blockFri, blockSat], [blockSat, blockFri]]) {
    const both = evaluateUnavailability(fridayD1, order);
    assert.equal(both?.definite, true);
    assert.equal(both?.blocked, true);
    assert.equal(both?.entry.id, 'b-fri');
    assert.equal(both?.logisticsNotice, true);
    assert.equal(both?.logisticsEntry?.id, 'b-sat');
  }

  // 4. Sábado comercial bloqueado -> show comercial de sábado BLOQUEADO
  assert.equal(evaluateUnavailability(saturdayShow, [blockSat])?.definite, true);
});

test('E71-R01b: histórico não confirma irmão aberto e terminal misto não volta às ativas', () => {
  const active = { phase: 'ACTIVE', confirmed: false };
  const sold = { phase: 'ACTIVE', confirmed: true };
  const historic = { phase: 'HISTORICAL', confirmed: true };
  const expired = { phase: 'EXPIRED', confirmed: false };
  const canceled = { phase: 'CANCELED', confirmed: true };
  const postponed = { phase: 'POSTPONED', confirmed: true };
  assert.equal(classifyDealProgress([historic, active]).statusKey, 'PARTIAL');
  assert.equal(classifyDealProgress([expired, canceled]).statusKey, 'EXPIRED');
  assert.equal(classifyDealProgress([sold, expired]).statusKey, 'CONFIRMED');
  assert.equal(classifyDealProgress([sold, active]).statusKey, 'PARTIAL');
  assert.equal(classifyDealProgress([sold, sold]).statusKey, 'CONFIRMED');
  assert.equal(classifyDealProgress([historic]).statusKey, 'HISTORICAL');
  assert.equal(classifyDealProgress([postponed, expired]).statusKey, 'POSTPONED');
  assert.equal(classifyDealProgress([canceled, active]).statusKey, 'NEGOTIATION');
  assert.equal(classifyDealProgress([historic, canceled]).statusKey, 'HISTORICAL');
});

test('E71-R01b: volume confirmado ativo sem rateio, dupla contagem ou zero presumido', () => {
  const item = (phase: string, confirmed: boolean, priceCents: bigint | null) =>
    ({ phase, confirmed, priceCents, pricingComposition: 'GLOBAL' as const, feeCents: null, logisticsCents: null });
  const confirmed = item('ACTIVE', true, 200000n);
  const unknown = item('ACTIVE', true, null);
  const expired = item('EXPIRED', false, 300000n);
  const historical = item('HISTORICAL', true, 300000n);
  const packet = { priceMode: 'PACKAGE' as const, packageComposition: 'GLOBAL' as const, packageTotalCents: 500000n, packageFeeCents: null, packageLogisticsCents: null };
  const individual = { ...packet, priceMode: 'INDIVIDUAL' as const, packageTotalCents: null };
  assert.deepEqual(resolveConfirmedDealVolume({ ...individual, shows: [confirmed, expired] }), { knownCents: 200000n, incomplete: false });
  assert.deepEqual(resolveConfirmedDealVolume({ ...packet, shows: [unknown, expired] }), { knownCents: null, incomplete: true });
  assert.deepEqual(resolveConfirmedDealVolume({ ...packet, shows: [confirmed, expired] }), { knownCents: 200000n, incomplete: false });
  assert.deepEqual(resolveConfirmedDealVolume({ ...packet, shows: [confirmed, unknown] }), { knownCents: 500000n, incomplete: false });
  assert.deepEqual(resolveConfirmedDealVolume({ ...individual, shows: [confirmed, unknown] }), { knownCents: 200000n, incomplete: true });
  assert.deepEqual(resolveConfirmedDealVolume({ ...individual, shows: [historical, expired] }), { knownCents: 0n, incomplete: false });
  assert.deepEqual(resolveConfirmedDealVolume({ ...packet, packageTotalCents: null, shows: [confirmed, unknown] }), { knownCents: 200000n, incomplete: true });
  assert.deepEqual(resolveConfirmedDealVolume({ ...individual, shows: [item('ACTIVE', true, 0n), unknown] }), { knownCents: 0n, incomplete: true });
});

test('V79: escopo parcial considera somente preços individuais conhecidos e não atribui valor desconhecido', () => {
  const known = { pricingComposition: 'GLOBAL' as const, priceCents: 150001n, feeCents: null, logisticsCents: null };
  const unknown = { ...known, priceCents: null };
  assert.deepEqual(resolveScopedShowValues([known]), { total: 150001n, knownSubtotal: 150001n, complete: true });
  assert.deepEqual(resolveScopedShowValues([known, unknown]), { total: null, knownSubtotal: 150001n, complete: false });
  assert.deepEqual(resolveScopedShowValues([unknown]), { total: null, knownSubtotal: null, complete: false });
  assert.deepEqual(resolveScopedShowValues([]), { total: 0n, knownSubtotal: 0n, complete: true });
});

test('V79: dia comercial São Paulo não avança às 21h locais e D+1 permanece explícito', () => {
  assert.equal(todaySaoPaulo(new Date('2026-12-19T00:20:00Z')), '2026-12-18');
  assert.equal(todaySaoPaulo(new Date('2026-12-19T03:00:00Z')), '2026-12-19');
  assert.equal(effectiveCivilDate('2026-12-18', '03:00', true), '2026-12-19');
});
