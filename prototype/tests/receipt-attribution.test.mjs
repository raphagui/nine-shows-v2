import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example, terms, day, finance, settle } from './settlement-fixtures.mjs';
import { findShow } from '../src/domain.mjs';
import { savePrices } from '../src/economics.mjs';
import { accountReceipts, reviewSignal, saveReceipt } from '../src/receipts.mjs';
import { attributeReceipt, auditClosedChanges, closeAccount, position, statement } from '../src/settlement.mjs';
import { financeIndex } from '../src/r1-finance.mjs';
import { artistPdf } from '../src/artist-pdf.mjs';

const a = 'p03-a', b = 'p03-b';
function setup() {
  const state = example();
  const { deal } = findShow(state, a);
  const values = { [a]: '3500', [b]: '1500' };
  savePrices(state, a, 'manager', { values, reason: 'Preços individuais acordados' });
  terms(state, a, { mode: 'fee', base: '3500' });
  terms(state, b, { mode: 'fee', base: '1500' });
  saveReceipt(state, a, finance, { requestId: 'deposito', book:'internal',holder:deal.shows[0].economicTerms.at(-1).holder, date: day, amount: '5000' });
  attributeReceipt(state, a, finance, { receiptId: 'deposito', values, reason: 'Atribuição original' });
  return { state, deal };
}
function correct(state, amount, id = a) {
  saveReceipt(state, id, finance, { receiptId: 'deposito', date: day, amount, reason: 'Valor conforme extrato' });
}
test('G0-2 · diferença exata, vínculo ao sinal, uma entrada e regularização autorizada', () => {
  const { deal, state } = setup();
  const original = structuredClone(deal.receipts[0]);
  for (const [amount, excess] of [['4999,99', '0,01'], ['3000', '2.000,00']]) {
    correct(state, amount);
    for (const id of [a, b]) {
      const p = position(state, id);
      assert.equal(p.received, null);
      assert.equal(p.validReceived, 0n);
      assert.ok(p.issues.some(t => t.includes(excess)));
    }
  }
  // O contrato já abrangia ambos; um sinal posterior é um fato distinto na amostra.
  deal.evidence.push({id:'sinal-factual',type:'signal',scope:[a,b],paidAt:day,amount:300000});
  reviewSignal(state, b, finance, { status:'confirmed', signalId:'sinal-factual', existingId:'deposito' });
  const [entry] = deal.receipts;
  assert.equal(deal.receipts.length, 1);
  assert.deepEqual(entry.attributions, original.attributions);
  assert.deepEqual([entry.id, entry.date, entry.originShow, entry.holder, entry.amount],
    [original.id, original.date, original.originShow, original.holder, 300000]);
  const account = accountReceipts(deal, deal.shows[0]);
  assert.deepEqual([account.received, account.remaining], [300000n, 200000n]);
  const query = q => financeIndex(state,{role:finance,operationQuery:q});
  assert.match(query('Circuito Cedro'), /Acordos completos[^<]+3\.000,00[^<]+2\.000,00/);
  assert.doesNotMatch(query('encerramento'), /Acordos completos/);
  assert.match(query('encerramento'), /A conferir/);
  const input = {receiptId:entry.id,values:{[a]:'2000',[b]:'1000'},reason:'Identificado no extrato'};
  for (const role of ['ana','artist','lia','manager']) assert.throws(() => attributeReceipt(state,b,role,input));
  attributeReceipt(state,b,finance,input);
  assert.equal(entry.attributions.length,2);
  assert.deepEqual(entry.previous.attributions,original.attributions);
  assert.deepEqual(entry.attributions[0],original.attributions[0]);
  assert.deepEqual([position(state,a).received,position(state,b).received],[200000n,100000n]);
  assert.equal(accountReceipts(deal,deal.shows[0]).remaining,200000n);
});

test('G0-2 · aumento, atribuição parcial, depósito independente, origem e seleção mista', () => {
  const {state,deal}=setup();
  correct(state,'5000,01');
  assert.equal(position(state,a).received,350000n);
  correct(state,'3000');
  saveReceipt(state,b,finance,{requestId:'outro',amount:'400',date:day,holder:''});
  attributeReceipt(state,b,finance,{receiptId:'outro',values:{[b]:'250'},reason:'Parcial comprovado'});
  assert.equal(position(state,b).received,null);
  assert.equal(position(state,b).validReceived,25000n);
  assert.equal(position(state,a).validReceived,0n);
  const account=accountReceipts(deal,deal.shows[1]);
  assert.deepEqual([account.received,account.remaining],[340000n,160000n]);
  terms(state,b,{scope:'external'},'admin');
  const selection=mode=>financeIndex(state,{role:finance,operationQuery:'Circuito Cedro',financeMode:mode});
  assert.match(selection(''),/Acordos completos[^<]+3\.400,00/);
  assert.doesNotMatch(selection('internal'),/3\.400,00/);
  assert.doesNotMatch(selection('external'),/3\.400,00/);
  assert.match(selection('external'),/Gestão externa · recebimento individual a conferir[^<]+250,00/);
  assert.equal(deal.receipts[1].holder,undefined);
});

test('G0-2 · fechamento atingido em revisão, PDF anterior imutável e nova versão só após conciliar', () => {
  const {state,deal}=setup();
  settle(state,a,false);
  closeAccount(state,a,finance);
  const before = structuredClone(state);
  const pdf=artistPdf(statement(state,a,'artist',1));
  const payments=structuredClone(deal.shows[0].economicPayments);
  correct(state,'3000',b);
  auditClosedChanges(before,state,finance);
  assert.equal(deal.shows[0].financialReview.version,1);
  assert.deepEqual(artistPdf(statement(state,a,'artist',1)),pdf);
  assert.throws(()=>closeAccount(state,a,finance),/excedem/);
  attributeReceipt(state,b,finance,{receiptId:'deposito',values:{[a]:'2000',[b]:'1000'},reason:'Revisão comprovada'});
  assert.throws(()=>closeAccount(state,a,finance),/incompleto/);
  saveReceipt(state,a,finance,{requestId:'complemento',book:'internal',holder:deal.shows[0].economicTerms.at(-1).holder,amount:'1500',date:day});
  attributeReceipt(state,a,finance,{receiptId:'complemento',values:{[a]:'1500'},reason:'Complemento pago para A'});
  const v2=closeAccount(state,a,finance);
  assert.deepEqual([v2.version,v2.received],[2,'350000']);
  assert.deepEqual(deal.shows[0].economicPayments,payments);
  assert.deepEqual(artistPdf(statement(state,a,'artist',1)),pdf);
});

test('G0-2 · outro depósito em divergência preserva o fechamento já conciliado do irmão', () => {
  const { state, deal } = setup();
  attributeReceipt(state, a, finance, {
    receiptId: 'deposito', values: { [a]: '3500' }, reason: 'Primeiro depósito devido a A',
  });
  correct(state, '3500');
  saveReceipt(state, b, finance, { requestId: 'dep-b', date: day, amount: '1500' });
  attributeReceipt(state, b, finance, {
    receiptId: 'dep-b', values: { [b]: '1500' }, reason: 'Segundo depósito devido a B',
  });
  settle(state, a, false);
  closeAccount(state, a, finance);
  const snapshot = structuredClone(deal.shows[0].closures[0]);
  const before = structuredClone(state);
  saveReceipt(state, b, finance, {
    receiptId: 'dep-b', date: day, amount: '1499,99', reason: 'Diferença de um centavo no depósito de B',
  });
  auditClosedChanges(before, state, finance);
  assert.equal(position(state, a).received, 350000n);
  assert.equal(position(state, b).received, null);
  assert.equal(deal.shows[0].financialReview, null);
  assert.deepEqual(deal.shows[0].closures, [snapshot]);
});
