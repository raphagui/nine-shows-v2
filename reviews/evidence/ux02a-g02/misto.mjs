// Execute da raiz. Um argumento opcional seleciona outra árvore prototype para comparação.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = pathToFileURL(resolve(process.argv[2] || 'prototype') + '/');
const load = path => import(new URL(path + '.mjs', root));
const { example, settle, day } = await load('tests/settlement-fixtures');
const { addDeal, addEvidence, blankShow, findShow } = await load('src/domain');
const { saveTerms, termsOf } = await load('src/economics');
const { accountReceipts, reviewSignal, saveReceipt } = await load('src/receipts');
const { attributeReceipt, closeAccount, position } = await load('src/settlement');
const state = example();
const role = 'finance';
const shows = ['Luna Vale', 'Duo Maré'].map((artist, i) => ({
  ...blankShow(), id: i ? 'B' : 'A', artist, title: 'Ensaio de atribuição ' + (i ? 'B' : 'A'),
  date: '2026-12-' + (20 + i), price: i ? '1500' : '3500',
}));
const deal = addDeal(state, 'ana', {clientId: state.clients.find(c => c.owner === 'ana').id,
  total: '5000', terms: '', installments: [], shows});
const signal = addEvidence(state, deal, 'ana', {type:'signal',scope:['A','B'],amount:'3000',paidAt:day,requestId:'sinal'});
const model = termsOf(findShow(state,'p03-a').show);
for (const show of shows) {
  saveTerms(state,show.id,'admin',{scope:show.id === 'A' ? 'internal' : 'external',sold:day,
    payer:model.payer,holder:model.holder,fee:'10',feePerson:model.fee.personId,
    commission:'10',commissionPerson:model.commission.personId,mode:'fee',base:show.price,
    agreed:true,reason:'Condições do ensaio misto'});
}
saveReceipt(state,'A',role,{amount:'5000',date:day,holder:model.holder,requestId:'extrato'});
attributeReceipt(state,'A',role,{receiptId:'extrato',values:{A:'3500',B:'1500'},reason:'Atribuição original'});
reviewSignal(state,'B',role,{signalId:signal.id,existingId:'extrato',status:'confirmed'});
settle(state,'A',false);
const before = deal.receipts[0];
for (const route of ['A','B']) {
  const run = structuredClone(state);
  const shared = findShow(run,'A').deal;
  saveReceipt(run,route,role,{receiptId:'extrato',amount:'3000',date:day,holder:model.holder,reason:'Somente o valor difere do extrato'});
  const entry = shared.receipts[0];
  assert.deepEqual([entry.id,entry.date,entry.holder,entry.originShow,entry.signalId,entry.attributions],
    [before.id,before.date,before.holder,before.originShow,before.signalId,before.attributions]);
  const account = accountReceipts(shared,shared.shows[0]);
  const current = position(run,'A');
  assert.deepEqual([account.entries.length,account.received,account.remaining],[1,300000n,200000n]);
  attributeReceipt(run,'A',role,{receiptId:'extrato',values:{A:'2000',B:'1000'},reason:'Valores conciliados com o extrato'});
  saveReceipt(run,'A',role,{requestId:'complemento',amount:'1500',date:day,holder:model.holder});
  attributeReceipt(run,'A',role,{receiptId:'complemento',values:{A:'1500'},reason:'Complemento real de A'});
  let closure, reason;
  try {closure=closeAccount(run,'A',role).version;} catch(error) {reason=error.message;}
  console.log(JSON.stringify({ficha:route,deposito:entry.id,apresentacaoDeOrigem:entry.originShow,titular:entry.holder,
    classificacaoAntes:before.book ?? null,classificacaoDepois:entry.book ?? null,recebidoDoAcordo:String(account.received),
    saldoDoAcordo:String(account.remaining),recebidoIndividualAntesDeConciliar:String(current.received),
    recebidoIndividualAposComplemento:String(position(run,'A').received),versaoFechada:closure ?? null,pendencia:reason ?? null}));
  if(route==='A') assert.equal(closure,1);
  else {assert.equal(entry.book,'external');assert.match(reason,/fora do caixa interno/);}
}

if (process.env.CAPTURAR === '1') {
  const { chromium } = await import('../../../prototype/node_modules/playwright/index.mjs');
  const { fileURLToPath } = await import('node:url');
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  try {
    const url = 'http://ensaio.test/lab';
    for (const route of ['A','B']) {
      const context = await browser.newContext({offline:true,viewport:{width:1024,height:900}});
      await context.route(url, r => r.fulfill({path:fileURLToPath(new URL('offline/nine-shows-p03-r1.html',root)),contentType:'text/html; charset=utf-8'}));
      const page = await context.newPage();
      await page.goto(url);
      await page.evaluate(data => {
        localStorage.setItem('nine-shows-p03-r1-state-v1',JSON.stringify(data));
        localStorage.setItem('nine-shows-p03-r1-role-v1','finance');
      },state);
      await page.goto(url+'#financeiro/'+route);
      await page.reload();
      const more = page.getByText('Entrada comprovada ou obrigação específica',{exact:true});
      if(await more.isVisible()) await more.click();
      const row = page.locator('[data-receipt="extrato"]');
      await row.getByRole('button',{name:/Mais ações/}).click();
      await row.getByRole('menuitem',{name:'Corrigir recebimento'}).click();
      const dialog = page.locator('dialog[open]');
      await dialog.locator('[name=amount]').fill('3000,00');
      await dialog.locator('[name=reason]').fill('Somente o valor difere do extrato');
      await dialog.getByRole('button',{name:'Salvar correção'}).click();
      await page.waitForFunction(() => !document.querySelector('dialog[open]'));
      await page.goto(url+'#financeiro/A');
      await page.reload();
      const data = await page.evaluate(() => JSON.parse(localStorage.getItem('nine-shows-p03-r1-state-v1')));
      const [entry] = findShow(data,'A').deal.receipts;
      assert.equal(entry.id,'extrato');
      assert.equal(entry.amount,300000);
      assert.equal(entry.book ?? null,route==='A'?null:'external');
      await row.scrollIntoViewIfNeeded();
      console.log('Interface offline, edição por '+route+', mesma ficha A após recarga: '+(await row.innerText()).replaceAll('\n',' '));
      await page.screenshot({path:fileURLToPath(new URL('edicao-por-'+route+'.png',import.meta.url))});
      await context.close();
    }
  } finally {await browser.close();}
}
