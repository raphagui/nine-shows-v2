import { addDeal, addEvidence, blankShow, findShow } from '../src/domain.mjs';
import { saveTerms, termsOf } from '../src/economics.mjs';
import { reviewSignal, saveReceipt } from '../src/receipts.mjs';
import { attributeReceipt } from '../src/settlement.mjs';
import { day, example, finance, settle } from './settlement-fixtures.mjs';

export function mixedReceipt(reversed = false) {
  const state = example();
  const shows = ['Luna Vale', 'Duo Maré'].map((artist, i) => ({
    ...blankShow(), id: i ? 'B' : 'A', title: 'Ensaio C4 ' + (i ? 'B' : 'A'), artist,
    date: '2026-12-' + (20 + i), price: i ? '1500' : '3500',
  }));
  const deal = addDeal(state, 'ana', { clientId: state.clients.find(c => c.owner === 'ana').id,
    total: '5000', terms: '', installments: [], shows: reversed ? shows.toReversed() : shows });
  const signal = addEvidence(state, deal, 'ana', { type: 'signal', scope: ['A','B'], amount: '3000',
    paidAt: day, requestId: 'sinal' });
  const model = termsOf(findShow(state, 'p03-a').show);
  for (const s of shows) {
    saveTerms(state, s.id, 'admin', {scope: s.id === 'A' ? 'internal' : 'external', sold: day,
      payer: model.payer, holder: model.holder, fee: '10', feePerson: model.fee.personId,
      commission: '10', commissionPerson: model.commission.personId, mode: 'fee', base: s.price,
      agreed: true, reason: 'Condições do acordo misto'});
  }
  saveReceipt(state, 'A', finance, {amount:'5000', date:day, originShow:'A', holder:model.holder, requestId:'extrato'});
  attributeReceipt(state, 'A', finance, {receiptId:'extrato', values:{A:'3500', B:'1500'}, reason:'Primeira atribuição'});
  reviewSignal(state, 'B', finance, {signalId:signal.id, existingId:'extrato', status:'confirmed'});
  settle(state, 'A', false);
  return { state, deal, signal, holder: model.holder };
}

export function reconcileMixed(state, holder, provedComplement = true) {
  attributeReceipt(state,'A',finance,{receiptId:'extrato', values:{A:'2000',B:'1000'}, reason:'Extrato discriminado'});
  saveReceipt(state,'A',finance,{requestId:'complemento', amount:'1500', date:day, holder});
  if (provedComplement) saveReceipt(state,'A',finance,{receiptId:'complemento',book:'internal',reason:'Origem do complemento comprovada'});
  attributeReceipt(state,'A',finance,{receiptId:'complemento',values:{A:'1500'},reason:'Complemento de A'});
}
