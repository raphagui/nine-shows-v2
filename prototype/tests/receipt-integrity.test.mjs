import assert from 'node:assert/strict';
import {test} from 'node:test';
import {example,settle,day,finance} from './settlement-fixtures.mjs';
import {mixedReceipt} from './receipt-edit-fixture.mjs';
import {changeScopes} from '../src/artist-profile.mjs';
import {findShow} from '../src/domain.mjs';
import {r1Seed} from '../src/r1-demo.mjs';
import {accountReceipts,importLegacyReceipts,markReceived,reviewSignal,reviseReceiptLink,saveReceipt} from '../src/receipts.mjs';
import {receiptLink,signalConference,signalScope} from '../src/signals.mjs';
import {attributeReceipt,closeAccount,position,reviewImportedClosures,statement} from '../src/settlement.mjs';
import {artistPdf} from '../src/artist-pdf.mjs';

test('G0-3 · mesma alta/baixa em unidades, pacotes internos e mistos; repetição e cotação',()=>{
  for (const mixed of [false,true]) for(const reverse of [false,true]) {
    const initial=example(), found=findShow(initial,'p03-b');
    if (mixed) changeScopes(initial,'p03-b','admin',{finance:'external',assignment:found.show.productionAssignment});
    if (reverse) found.deal.shows.reverse();
    for(const route of ['p03-a','p03-b','p03-palco']) for (const direct of [false,true]) for (const book of [null,'internal','external']) {
      const state=structuredClone(initial), {deal,show}=findShow(state,route);
      const plan=accountReceipts(deal,show).installments[0];
      const holder=show.economicTerms.at(-1).holder;
      const facts=book ? {book,holder,originShow:deal.shows.length===1 ? route : 'p03-a'} : {};
      const input={...facts,requestId:'extrato',date:day,amount:'5000',installmentId:plan.id,quote:plan.quote};
      const op=direct?markReceived:saveReceipt;
      assert.throws(()=>op(state,route,'artist',input));
      if(direct) assert.throws(()=>op(state,route,finance,{...input,quote:'desatualizada'}));
      op(state,route,finance,input);op(state,route,finance,input);
      const [entry]=deal.receipts;
      assert.equal(deal.receipts.length,1);
      assert.deepEqual([entry.book??null,entry.holder??null,entry.originShow??null],
        [book,book?holder:null,facts.originShow??null]);
    }
  }
});
test('G0-4 · conflito documental isolado ou combinado, vínculo válido com data/valor diferentes e correção posterior',()=>{
  for (const change of [{book:'external'},{holder:'bia'},{originShow:'B'},{book:'external',holder:'bia'}]) {
    const {state,deal,signal,holder}=mixedReceipt();
    signal.receiptOrigin={book:'internal',holder,originShow:'A'};
    const entry=deal.receipts[0];
    saveReceipt(state,'A',finance,{receiptId:entry.id,...change,reason:'Extrato revisado'});
    const conference=signalConference(deal,signal);
    assert.equal(conference.confirmed,null);
    assert.equal(conference.incoherent,true);
    assert.equal(position(state,'A').validReceived,0n);
    assert.equal(accountReceipts(deal,deal.shows[0]).received,500000n);
    reviseReceiptLink(state,'B',finance,{receiptId:entry.id,signalId:'',reason:'Extrato independente'});
    assert.throws(()=>reviewSignal(state,'A',finance,{signalId:signal.id,status:'confirmed',existingId:entry.id}),/divergem/);
    saveReceipt(state,'B',finance,{receiptId:entry.id,book:'internal',holder,originShow:'A',date:'2026-12-02',reason:'Extrato identificado'});
    reviewSignal(state,'A',finance,{signalId:signal.id,status:'confirmed',existingId:entry.id});
    assert.equal(signalConference(deal,signal).confirmed.id,entry.id);
    assert.equal(deal.receipts.length,1);
  }
  const state=r1Seed(),{deal}=findShow(state,'p03-palco'),s=deal.evidence.find(e=>e.type==='signal');
  saveReceipt(state,'p03-palco',finance,{requestId:'sem-origem',date:day,amount:'2999,99'});
  reviewSignal(state,'p03-palco',finance,{signalId:s.id,existingId:'sem-origem',status:'confirmed'});
  assert.equal(signalConference(deal,s).confirmed.holder,undefined);
});
test('G0-5 · contrato, ID inválido ou de outro acordo não conferem crédito; regularização e PDF histórico',()=>{
  for(const target of ['contrato-p03-palco','ausente','contrato-p03-a','']) {
    const state=example(),id='p03-palco',{deal,show}=findShow(state,id);
    settle(state,id,false);
    state.production[id].receipts=[{id:'extrato',amount:1000000,date:day,book:'internal',holder:show.economicTerms.at(-1).holder,signalId:target}];
    importLegacyReceipts(state);importLegacyReceipts(state);
    const [entry]=deal.receipts;
    assert.deepEqual([deal.receipts.length,position(state,id).received,accountReceipts(deal,show).received],[1,null,1000000n]);
    assert.throws(()=>closeAccount(state,id,finance),/Vínculo/);
    const correction={receiptId:entry.legacyKey,signalId:'',reason:'Extrato independente comprovado'};
    assert.throws(()=>reviseReceiptLink(state,id,'ana',correction));
    reviseReceiptLink(state,id,finance,correction);
    assert.equal(deal.receipts[0].previous.signalId,target);
    assert.equal(closeAccount(state,id,finance).received,'1000000');
    const pdf=artistPdf(statement(state,id,'artist',1));
    const relinked=structuredClone(state);
    const revised=findShow(relinked,id);
    revised.deal.evidence.push({id:'sinal-comprovado',type:'signal',scope:[id],amount:1000000,paidAt:day});
    revised.deal.receipts[0].signalId='sinal-comprovado';
    reviewImportedClosures(relinked);
    assert.equal(revised.show.financialReview.version,1);
    assert.deepEqual(artistPdf(statement(relinked,id,'artist',1)),pdf);
    const persisted=JSON.parse(JSON.stringify(state));
    const loaded=findShow(persisted,id);
    loaded.deal.receipts[0].signalId=target;
    reviewImportedClosures(persisted);
    assert.equal(loaded.show.financialReview.version,1);
    assert.deepEqual(artistPdf(statement(persisted,id,'artist',1)),pdf);
  }
});
test('G0-5 · escopo original/ampliado, duplicidade, identidade e abrangência inválida',()=>{
  const {state,deal,signal}=mixedReceipt();
  signal.scope=['A'];
  const receipt=deal.receipts[0];
  assert.throws(()=>attributeReceipt(state,'A',finance,{receiptId:receipt.id,values:{B:'12'},reason:'fora'}),/escopo/);
  signal.scopeHistory=[{before:['A'],after:['A','B'],by:'ana',at:'2026-12-01T12:00:00Z',signalId:signal.id,requestId:'versao'}];
  assert.deepEqual(signalScope(deal,signal),['A','B']);
  assert.deepEqual(signal.scope,['A']);
  for(const broken of [null,[],['A','A'],['outro-acordo']]){
    const original=signal.scope;signal.scope=broken;
    assert.ok(receiptLink(deal,receipt).issue);signal.scope=original;
  }
  deal.receipts.push({...receipt,id:'outro-extrato'});
  assert.equal(signalConference(deal,signal).confirmed,null);
  assert.equal(position(state,'B').validReceived,0n);
  assert.throws(()=>attributeReceipt(state,'B',finance,{receiptId:receipt.id,values:{B:'10'},reason:'Duplicidade'}),/mais de um/);
});
