// Execute na raiz. O argumento opcional seleciona a árvore prototype da base.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(resolve(process.argv[2] || 'prototype') + '/');
const load = name => import(new URL('src/' + name + '.mjs',root));
const { r1Seed } = await load('r1-demo');
const { changeScopes } = await load('artist-profile');
const { findShow } = await load('domain');
const { saveReceipt } = await load('receipts');

const state = r1Seed(), id = 'p03-palco';
const {deal,show} = findShow(state,id);
saveReceipt(state,id,'finance',{requestId:'c4',amount:'3000',date:'2026-12-01'});
const initial = structuredClone(deal.receipts.find(e=>e.id==='c4'));
assert.equal(Object.hasOwn(initial,'book'),false);
for (const [scope,date] of [['external','2026-12-02'],['internal','2026-12-03']]) {
  changeScopes(state,id,'admin',{assignment:show.productionAssignment,finance:scope});
  saveReceipt(state,id,'finance',{receiptId:'c4',amount:'3000',date,reason:'Somente correção da data'});
  const entry = deal.receipts.find(e=>e.id==='c4');
  assert.equal(entry.holder,initial.holder);
  assert.equal(entry.amount,initial.amount);
  console.log(JSON.stringify({gestao:scope,dataCorrigida:entry.date,deposito:entry.id,
    campoDeClassificacaoPresente:Object.hasOwn(entry,'book'),classificacao:entry.book??null,titular:entry.holder}));
}
