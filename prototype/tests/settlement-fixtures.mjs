import { seed } from '../src/seed.mjs';
import { findShow, percentText } from '../src/domain.mjs';
import { directPaymentQuote, markPaid, productionRecord } from '../src/production.mjs';
import { installExamples } from '../src/settlement-demo.mjs';
import { position, recordEconomicPayment, recordRights } from '../src/settlement.mjs';
import { saveTerms, termsOf } from '../src/economics.mjs';
import { saveReceipt } from '../src/receipts.mjs';

export const concert = 'p03-palco',
  finance = 'finance',
  day = '2026-12-01';
export function example() {
  const s = seed();
  installExamples(s, finance);
  return s;
}
export function terms(state, id = concert, changes = {}, role = finance) {
  const t = termsOf(findShow(state, id).show);
  return saveTerms(state, id, role, {
    scope: t.scope,
    sold: t.sold,
    versionId: t.versionId,
    payer: t.payer,
    holder: t.holder,
    fee: percentText(t.fee.units),
    feePerson: t.fee.personId,
    commission: percentText(t.commission.units),
    commissionPerson: t.commission.personId,
    reason: 'Condição sintética expressamente revisada',
    ...changes,
  });
}
export function payCosts(state, id = concert) {
  for (const e of productionRecord(state, id).entries) {
    const quote = directPaymentQuote(state, e);
    if (quote)
      markPaid(state, id, finance, {
        entryId: e.id,
        date: day,
        quote: JSON.stringify(quote),
        requestId: 'pay-' + e.id,
      });
  }
}
export function payRights(state, id = concert) {
  for (const r of position(state, id).rows)
    if (r.quote)
      recordEconomicPayment(state, id, finance, {
        line: r.line,
        quote: r.quote,
        direct: true,
        date: day,
        requestId: 'pay-' + r.line,
      });
}
export function settle(state, id = concert, receipt = true) {
  recordRights(state, id, finance, { reason: 'Acordo celebrado no cenário sintético' });
  payCosts(state, id);
  payRights(state, id);
  if (receipt) saveReceipt(state, id, finance, { holder: termsOf(findShow(state,id).show).holder, book:'internal', date: day, amount: '10000', requestId: 'dep-unico' });
}
