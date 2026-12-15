import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {addDeal,addEvidence,agreementValue,blankShow,editAgreement,extendSignal,findShow,includePresentation} from '../src/domain.mjs';
import {savePrices} from '../src/economics.mjs';
import {saveReceipt,reviewSignal,accountReceipts} from '../src/receipts.mjs';
import {signalScope,signalConference} from '../src/signals.mjs';
import {auditClosedChanges,attributeReceipt,beginReview,closeAccount,position,reviewImportedClosures,statement} from '../src/settlement.mjs';
import {artistPdf} from '../src/artist-pdf.mjs';
import {mixedReceipt} from './receipt-edit-fixture.mjs';
import {example,day} from './settlement-fixtures.mjs';

const extra={id:'C',title:'Encontro',artist:'Banda Horizonte',date:'2026-12-22'};
test('R4-1 · ampliação no mesmo acordo mantém A apta ou fechada; adicional real e alteração material posterior',()=>{
  for (const reversed of [false,true]) for (const closed of [false,true]) {
    const {state,deal,signal,holder}=mixedReceipt(reversed);
    saveReceipt(state,'A','finance',{receiptId:'extrato',book:'internal',reason:'Extrato identificado'});
    if (closed) closeAccount(state,'A','finance');
    const pdf=closed && artistPdf(statement(state,'A','artist',1));
    const original=structuredClone(state);
    const source=structuredClone(deal.receipts);
    assert.throws(()=>includePresentation(state,deal,'bruno',extra));
    const c=includePresentation(state,deal,'ana',extra);
    assert.equal(includePresentation(state,deal,'ana',extra),c);
    assert.deepEqual([deal.priceBasis.amount,deal.total,c.price,c.confirmedWith],[500000,null,null,null]);
    assert.equal(agreementValue(deal).known,500000n);
    const act={showId:c.id,signalId:signal.id,requestId:'ext'};
    assert.throws(()=>extendSignal(state,deal,'bruno',act));
    assert.throws(()=>extendSignal(state,deal,'ana',{...act,signalId:'outro-acordo'}));
    extendSignal(state,deal,'ana',act);extendSignal(state,deal,'ana',act);
    assert.equal(signal.scopeHistory.length,1);
    assert.deepEqual(signalScope(deal,signal),[...signal.scope,'C']);
    assert.deepEqual(deal.receipts,source);
    assert.equal(position(state,'C').validReceived,0n);
    assert.throws(()=>closeAccount(state,'C','finance'));
    auditClosedChanges(original,state,'ana');
    const loaded=reviewImportedClosures(JSON.parse(JSON.stringify(state)));
    assert.equal(findShow(loaded,'A').show.financialReview??null,null);
    assert.equal(closeAccount(loaded,'A','finance').received,'350000');
    if(closed) assert.deepEqual(artistPdf(statement(loaded,'A','artist',1)),pdf);
    acknowledgeImpact(token => editAgreement(state,deal,c,'ana',{price:'1200',terms:deal.terms}, token));
    assert.equal(deal.total,620000);
    savePrices(state,'A','finance',{values:{C:'1200'},reason:'Preço adicional comprovado'});
    assert.throws(()=>savePrices(state,'A','finance',{values:{C:'1200,01'},reason:'Excesso'}),/excede/);
    saveReceipt(state,'C','finance',{requestId:'adicional',amount:'1200',date:day,book:'internal',holder});
    attributeReceipt(state,'A','finance',{receiptId:'adicional',values:{C:'1200'},reason:'Pagamento de C'});
    assert.equal(position(state,'C').validReceived,120000n);
    assert.equal(accountReceipts(deal,c).received,620000n);
    auditClosedChanges(original,state,'finance');
    assert.equal(findShow(state,'A').show.financialReview??null,null);
    if(closed) {
      const correction = { values: { A: '3499' }, reason: 'Preço anterior revisado' };
      assert.throws(() => savePrices(state, 'A', 'finance', correction), /revisão do fechamento/);
      beginReview(state, 'A', 'finance', correction.reason);
      savePrices(state, 'A', 'finance', correction);
      assert.ok(findShow(state,'A').show.financialReview);
      assert.deepEqual(artistPdf(statement(state,'A','artist',1)),pdf);
    }
  }
});

test('R4 · unitário, sinal pendente/conferido, origem histórica, disponibilidade e abrangência',()=>{
  for(const confirmed of [false,true]){
    const state=example(), clientId=state.clients.find(c=>c.owner==='ana').id;
    const deal=addDeal(state,'ana',{clientId,terms:'',installments:[],shows:[{...blankShow(),id:'A',title:'Feira',artist:'Luna Vale',date:'2026-12-20',price:'3500'}]});
    const signal=addEvidence(state,deal,'ana',{type:'signal',scope:['A'],requestId:'dep',amount:'3000',paidAt:day});
    if(confirmed) reviewSignal(state,'A','finance',{signalId:signal.id,status:'confirmed'});
    const c=includePresentation(state,deal,'ana',extra);
    const act={showId:'C',signalId:signal.id,requestId:'ext'};
    c.time='18:00';state.unavailability.push({artist:c.artist,date:c.date});
    assert.throws(()=>extendSignal(state,deal,'ana',act),/indisponível/);
    state.unavailability.pop();extendSignal(state,deal,'ana',act);
    assert.deepEqual(signal.scope,['A']);
    assert.equal(signalConference(deal,signal).status,confirmed?'confirmed':'pending');
    assert.equal(position(state,'A').validReceived,confirmed?300000n:0n);
    assert.equal(position(state,'C').validReceived,0n);
    assert.equal(deal.receipts?.length??0,confirmed?1:0);
  }
});

test('R4 · subtotal, total exato, pacote explícito e limite em centavos', () => {
  function create(prices, total, priceMode) {
    const state = example();
    const input = {clientId:state.clients.find(c=>c.owner==='ana').id, terms:'', installments:[],
      priceMode, total, shows:prices.map((price,i)=>({...blankShow(),title:'Feira',artist:i?'Duo Maré':'Luna Vale',price}))};
    return addDeal(state,'ana',input);
  }
  assert.deepEqual(agreementValue(create(['',''],'','individual')), {total:null,known:null,complete:false});
  assert.deepEqual(agreementValue(create(['0',''],'','individual')), {total:null,known:0n,complete:false});
  assert.deepEqual(agreementValue(create(['10,20',''],'','individual')), {total:null,known:1020n,complete:false});
  assert.deepEqual(agreementValue(create(['10,20',''],'','package')), {total:null,known:1020n,complete:false});
  assert.equal(agreementValue(create(['10,20','0,01'],'','individual')).total,1021);
  for (const mode of ['individual','package']) {
    assert.equal(agreementValue(create(['10,20',''],'20',mode)).total,2000);
    assert.throws(()=>create(['10,20','9,81'],'20',mode), /excedem/);
  }
  const deal = create(['',''],'50','package');
  assert.deepEqual(deal.shows.map(s=>s.price),[null,null]);
  assert.equal(deal.total,5000);
});

test('R4-1 · incluir uma apresentação não sana o excesso de um centavo anterior',()=>{
  const {state,deal,holder}=mixedReceipt();
  saveReceipt(state,'A','finance',{receiptId:'extrato',book:'internal',reason:'Origem comprovada'});
  saveReceipt(state,'A','finance',{requestId:'centavo',amount:'0,01',date:day,book:'internal',holder});
  assert.ok(position(state,'A').issues.some(issue=>issue.includes('RF-04')));
  includePresentation(state,deal,'ana',extra);
  assert.ok(position(state,'A').issues.some(issue=>issue.includes('RF-04')));
  assert.throws(()=>closeAccount(state,'A','finance'));
  assert.equal(position(state,'C').issues.some(issue=>issue.includes('RF-04')),false);
});

test('R4 · rider e condições do acordo unitário permanecem em A após a inclusão de C',()=>{
  const state=example(),clientId=state.clients.find(c=>c.owner==='ana').id;
  const deal=addDeal(state,'ana',{clientId, terms:'', installments:[], specialConditions:{rider:'Rider de A'},
    shows:[{...blankShow(),id:'A',title:'Feira',artist:'Luna Vale'}]});
  const c=includePresentation(state,deal,'ana',extra);
  assert.equal(deal.shows[0].specialConditions.rider,'Rider de A');
  assert.equal(deal.specialConditions?.rider,undefined);
  assert.equal(c.specialConditions?.rider,undefined);
  editAgreement(state,deal,c,'ana',{terms:'',showConditions:{rider:'Rider de C'}});
  assert.equal(c.specialConditions.rider,'Rider de C');
  assert.equal(deal.shows[0].specialConditions.rider,'Rider de A');
});
