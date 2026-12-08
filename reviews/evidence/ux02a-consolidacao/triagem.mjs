// Executar na raiz. O argumento opcional seleciona a árvore de referência.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(resolve(process.argv[2] || 'prototype') + '/');
const load = path => import(new URL(path + '.mjs', root));
const { example, settle, day, finance } = await load('tests/settlement-fixtures');
const { findShow } = await load('src/domain');
const { changeScopes } = await load('src/artist-profile');
const { r1Seed } = await load('src/r1-demo');
const { termsOf } = await load('src/economics');
const { accountReceipts, importLegacyReceipts, markReceived, receiptKey, reviseReceiptLink, reviewSignal, saveReceipt } = await load('src/receipts');
const { closeAccount, position } = await load('src/settlement');
const { signalConference } = await load('src/signals');
const a = 'p03-a', b = 'p03-b', unit = 'p03-palco';

const initial = example();
const {show:external} = findShow(initial,b);
changeScopes(initial,b,'admin',{assignment:external.productionAssignment,finance:'external'});
const holder = termsOf(findShow(initial,a).show).holder;
for (const op of ['registro','baixa']) for (const route of [a,b]) {
  const state = structuredClone(initial);
  const {deal,show} = findShow(state,route);
  const plan = accountReceipts(deal,show).installments[0];
  const args = {requestId:'deposito',date:day,installmentId:plan.id};
  if (op==='registro') saveReceipt(state,route,finance,{...args,amount:'5000',holder});
  else markReceived(state,route,finance,{...args,quote:plan.quote});
  const [entry] = deal.receipts;
  assert.equal(deal.receipts.length,1);
  assert.equal(entry.amount,500000);
  assert.equal(entry.book,undefined);
  assert.equal(entry.originShow,undefined);
  assert.equal(entry.holder,op==='registro'?holder:undefined);
  console.log(JSON.stringify({op,route,livro:entry.book??null,origem:entry.originShow,
    titular:entry.holder===holder?'titular do ensaio':null,valor:entry.amount,parcela:entry.installmentId}));
}

// Um registro legado só fornece fatos por seus campos documentados. Na baixa de um acordo
// inteiramente interno, nenhuma informação do titular foi enviada por quem registra.
{
  const state=example();
  const {deal,show}=findShow(state,a);
  const plan=accountReceipts(deal,show).installments[0];
  markReceived(state,a,finance,{requestId:'baixa',date:day,installmentId:plan.id,quote:plan.quote});
  assert.equal(deal.receipts[0].holder,undefined);
  console.log('Baixa sem titular informado, conta homogênea: titular efetivo permanece a conferir.');
}

// Mesma comprovação sintética do exemplo Veredas usado pela primeira conferência G0-1.
{
  const state=r1Seed();
  const {deal}=findShow(state,unit);
  const evidence=deal.evidence.find(e=>e.id==='entrada-veredas');
  const imported={id:'extrato-externo',amount:evidence.amount,date:evidence.paidAt,book:'external',holder:'r1-vereda'};
  state.production[unit].receipts=[...(state.production[unit].receipts??[]),imported];
  importLegacyReceipts(state);
  const entry=deal.receipts.find(e=>e.id===imported.id);
  assert.throws(()=>reviewSignal(state,unit,finance,{signalId:evidence.id,existingId:receiptKey(entry),status:'confirmed'}),/divergem/);
  entry.signalId=evidence.id; // Estado importado contraditório.
  const seen=signalConference(deal,evidence);
  assert.equal(seen.status,'pending');
  assert.equal(seen.confirmed,null);
  assert.equal(seen.incoherent,true);
  assert.equal(deal.receipts.length,1);
  console.log(JSON.stringify({op:'vínculo com extrato importado',referencia:[evidence.receiptOrigin.book,evidence.receiptOrigin.holder],
    extrato:[entry.book,entry.holder],conferencia:seen.status,incoerente:seen.incoherent}));
}

// Importação com um vínculo de sinal que aponta ao contrato assinado do mesmo Show.
{
  const state=example();
  const {deal,show}=findShow(state,unit);
  settle(state,unit,false);
  const contract=deal.evidence.find(e=>e.type==='contract');
  state.production[unit].receipts=[...(state.production[unit].receipts??[]),{id:'extrato-importado',amount:1000000,date:day,
    book:'internal',holder:termsOf(show).holder,signalId:contract.id}];
  importLegacyReceipts(state);
  const p=position(state,unit);
  assert.equal(p.received,null);
  assert.equal(p.validReceived,0n);
  assert.throws(()=>closeAccount(state,unit,finance),/Vínculo/);
  reviseReceiptLink(state,unit,finance,{receiptId:receiptKey(deal.receipts[0]),signalId:null,reason:"Depósito comprovado independente"});
  const closure=closeAccount(state,unit,finance);
  assert.equal(closure.receipts[0].signalId,null);
  assert.equal(closure.received,"1000000");
  console.log(JSON.stringify({op:'vínculo importado',tipoReferenciado:contract.type,
    recebido:String(p.received),pendencias:p.issues,versao:closure.version,sinalNoFechamento:closure.receipts[0].signalId}));
}

// Dois depósitos ativos com o mesmo vínculo não confirmam automaticamente esse sinal.
{
  const state=r1Seed();
  const {deal,show}=findShow(state,unit);
  const signal=deal.evidence.find(e=>e.type==='signal');
  const holder=termsOf(show).holder;
  state.production[unit].receipts=['um','dois'].map(id=>({id,amount:150000,date:day,book:'internal',holder,signalId:signal.id}));
  importLegacyReceipts(state);
  const c=signalConference(deal,signal);
  assert.equal(c.incoherent,true);
  assert.equal(c.confirmed,null);
  assert.throws(()=>reviewSignal(state,unit,finance,{signalId:signal.id,status:'confirmed'}),/vinculados/);
  assert.ok(position(state,unit).issues.some(t=>t.includes('sinal informado')));
  console.log('Controle de duplicidade: dois depósitos ativos no mesmo sinal, incoerência indicada, sem confirmação automática ou fechamento.');
}
