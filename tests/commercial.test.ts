import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowsInstallmentRevision, amountFromPercent, effectiveCivilDate, installmentLimits,
  isCivilDate, isClockTime, suggestsOvernight,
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
});
