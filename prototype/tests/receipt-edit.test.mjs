import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findShow } from '../src/domain.mjs';
import { changeScopes } from '../src/artist-profile.mjs';
import { accountReceipts, importLegacyReceipts, receiptKey, reviewSignal, saveReceipt } from '../src/receipts.mjs';
import { attributeReceipt, auditClosedChanges, closeAccount, position, reviewImportedClosures, statement } from '../src/settlement.mjs';
import { savePrices } from '../src/economics.mjs';
import { artistPdf } from '../src/artist-pdf.mjs';
import { day, finance, example, settle, terms } from './settlement-fixtures.mjs';
import { mixedReceipt, reconcileMixed } from './receipt-edit-fixture.mjs';

test('C4 · edição pelo Financeiro conserva classificação, titular, âmbito e histórico nas duas ordens', () => {
  for (const reversed of [false,true]) {
    const initial = mixedReceipt(reversed);
    for (const book of [undefined,null,'unknown','internal','external']) {
      for (const holder of [undefined,initial.holder]) for (const route of ['A','B']) {
        const state = structuredClone(initial.state);
        const {deal} = findShow(state,route);
        const entry = deal.receipts[0];
        if (book !== undefined) entry.book = book;
        if (!holder) delete entry.holder;
        delete entry.originShow;
        const before = structuredClone(entry);
        const edit = {receiptId:entry.id, amount:'3000', date:'2026-12-02', reason:'Extrato conferido'};
        saveReceipt(state,route,finance,edit);
        const [after] = deal.receipts;
        assert.equal(deal.receipts.length,1);
        assert.deepEqual(after.previous,before);
        for (const key of ['book','holder','originShow','signalId','id','attributions','installmentId']) {
          assert.equal(Object.hasOwn(after,key),Object.hasOwn(before,key),key);
          assert.deepEqual(after[key],before[key],key);
        }
        assert.deepEqual([after.amount,after.date],[300000,'2026-12-02']);
        assert.deepEqual(deal.evidence[0].scope,initial.signal.scope);
        saveReceipt(state,route,finance,edit);
        assert.equal(deal.receipts[0],after);
      }
    }
  }
});

test('C4 original · mudanças de gestão nos dois sentidos e edição de data conservam o extrato', () => {
  for (const scopes of [['internal','external','internal'],['external','internal','external']]) {
    const {state, deal} = mixedReceipt();
    const show = findShow(state,'A').show;
    for (const [i,scope] of scopes.entries()) {
      acknowledgeImpact(token => changeScopes(state,'A','admin',{assignment:show.productionAssignment, finance:scope}, token));
      if (!i) saveReceipt(state,'A',finance,{receiptId:'extrato',book:scope,reason:'Extrato identificado antes da troca'});
      saveReceipt(state,'A',finance,{receiptId:'extrato',date:'2026-12-0'+(i+2),reason:'Só corrige a data'});
      assert.deepEqual([deal.receipts[0].book,deal.receipts[0].amount,deal.receipts[0].originShow],[scopes[0],500000,'A']);
    }
  }
});

test('C4 · ambas as trajetórias até fechamento com origem ausente, externa e interna comprovada', () => {
  for (const book of [undefined,'internal','external','unknown']) for (const route of ['A','B']) {
    const { state, deal, holder } = mixedReceipt(route === 'B');
    if (book) saveReceipt(state,'A',finance,{receiptId:'extrato',book,reason:'Origem factual inicial'});
    saveReceipt(state,route,finance,{receiptId:'extrato',amount:'3000',reason:'Somente o valor'});
    assert.equal(deal.receipts[0].book,book);
    assert.equal(position(state,'A').received,null);
    const account = accountReceipts(deal,deal.shows[0]);
    assert.deepEqual([account.received,account.remaining],[300000n,200000n]);
    reconcileMixed(state,holder);
    assert.equal(position(state,'A').received,350000n);
    if (book !== 'internal') {
      assert.throws(()=>closeAccount(state,'A',finance),/Origem do recebimento|caixa interno|titular efetivo/);
      saveReceipt(state,route,finance,{receiptId:'extrato',book:'internal',reason:'Financeiro identificou o extrato interno'});
    }
    const doc = closeAccount(state,'A',finance);
    assert.equal(doc.version,1);
    const bytes = artistPdf(statement(state,'A','artist',1));
    const prior = structuredClone(state);
    saveReceipt(state,'B',finance,{receiptId:'extrato',note:'Referência do anexo',reason:'Só observação'});
    auditClosedChanges(prior,state,finance);
    assert.equal(findShow(state,'A').show.financialReview,null);
    const stable = structuredClone(state);
    saveReceipt(state,'B',finance,{receiptId:'extrato',book:'external',reason:'Correção documentada da classificação'});
    const imported = reviewImportedClosures(JSON.parse(JSON.stringify(state)));
    assert.equal(findShow(imported,'A').show.financialReview.version,1);
    assert.deepEqual(artistPdf(statement(imported,'A','artist',1)),bytes);
    auditClosedChanges(stable,state,finance);
    assert.equal(findShow(state,'A').show.financialReview.version,1);
    assert.deepEqual(artistPdf(statement(state,'A','artist',1)),bytes);
    assert.equal(deal.receipts.length,2);
  }
});

test('C4 · importação idempotente, origem declarada/nula, parcela, edição autorizada e recarga', () => {
  const {state,deal,holder} = mixedReceipt();
  deal.installments.push({id:'plano',amount:500000,date:day});
  state.production.A = {receipts:[{id:'local',date:day,amount:200,originShow:null,book:null,holder,installmentId:'plano'}]};
  importLegacyReceipts(state);
  const imported = deal.receipts.at(-1);
  const key = receiptKey(imported);
  const before = structuredClone(imported);
  for (const role of ['ana','artist','lia','manager']) assert.throws(()=>saveReceipt(state,'B',role,
    {receiptId:key, book:'internal',reason:'Tentativa sem alçada'}),/escopo/);
  for (const change of [{book:'outro'},{holder:'ausente'},{originShow:'p03-a'}]) {
    assert.throws(()=>saveReceipt(state,'B',finance,{receiptId:key,...change,reason:'Inválido'}));
  }
  saveReceipt(state,'B',finance,{receiptId:key,amount:'3',reason:'Valor conforme extrato'});
  const adjusted = deal.receipts.at(-1);
  assert.deepEqual([adjusted.originShow,adjusted.book,adjusted.holder,adjusted.installmentId],[null,null,holder,'plano']);
  assert.deepEqual(adjusted.previous,before);
  saveReceipt(state,'A',finance,{receiptId:key,installmentId:'',book:'external',originShow:'B',reason:'Extrato identificado'});
  const fresh = importLegacyReceipts(JSON.parse(JSON.stringify(state)));
  const entries = findShow(fresh,'A').deal.receipts.filter(e=>receiptKey(e)===key);
  assert.equal(entries.length,1);
  assert.deepEqual([entries[0].originShow,entries[0].book,entries[0].date,entries[0].amount,entries[0].installmentId],['B','external',day,300,null]);
  assert.deepEqual(entries[0].previous.previous,before);
});

test('C4 · a origem de uma entrada criada na conferência aceita complemento sem mudar o sinal', () => {
  const {state,deal,signal,holder} = mixedReceipt();
  deal.receipts=[]; deal.receiptReviews=[];
  reviewSignal(state,'B',finance,{signalId:signal.id,status:'confirmed'});
  const original = structuredClone(deal.receipts[0]);
  saveReceipt(state,'A',finance,{receiptId:original.id,book:'internal',holder,originShow:'A',reason:'Extrato identificado'});
  const verified = structuredClone(deal.receipts[0]);
  saveReceipt(state,'B',finance,{receiptId:original.id,date:'2026-12-02',reason:'Só data'});
  assert.deepEqual(deal.receipts[0].previous,verified);
  assert.deepEqual(verified.previous,original);
  assert.equal(deal.receipts[0].signalId,signal.id);
  assert.equal(deal.receipts[0].book,'internal');
});


test('C4 · alteração exclusiva de gestão em B conserva o fechamento e o PDF de A', () => {
  for (const shared of [false, true]) {
    const state = example(), a = 'p03-a', b = 'p03-b';
    const prices = { [a]: '3500', [b]: '1500' };
    savePrices(state,a,'manager',{values:prices,reason:'Preço discriminado'});
    terms(state,a,{mode:'fee',base:'3500'});
    terms(state,b,{mode:'fee',base:'1500'});
    const show = findShow(state,a).show;
    saveReceipt(state,a,finance,{requestId:'extrato',date:day,amount:shared ? '5000' : '3500',
      holder:show.economicTerms.at(-1).holder});
    attributeReceipt(state,a,finance,{receiptId:'extrato',values:shared ? prices : {[a]:'3500'},reason:'Segundo o extrato'});
    settle(state,a,false);
    closeAccount(state,a,finance);
    const previous = structuredClone(state);
    acknowledgeImpact(token => changeScopes(state,b,'admin',{assignment:findShow(state,b).show.productionAssignment,finance:'external'}, token));
    auditClosedChanges(previous,state,'admin');
    assert.equal(show.financialReview,null);
    assert.deepEqual(show.closures,findShow(previous,a).show.closures);
    assert.deepEqual(artistPdf(statement(state,a,'artist',1)),artistPdf(statement(previous,a,'artist',1)));
    if (!shared) assert.deepEqual(position(state,a).issues,[]);
  }
});
