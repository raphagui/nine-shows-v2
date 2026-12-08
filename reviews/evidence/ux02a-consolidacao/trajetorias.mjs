import assert from 'node:assert/strict';
import { mixedReceipt, reconcileMixed } from '../../../prototype/tests/receipt-edit-fixture.mjs';
import { findShow } from '../../../prototype/src/domain.mjs';
import { accountReceipts, saveReceipt } from '../../../prototype/src/receipts.mjs';
import { closeAccount, position } from '../../../prototype/src/settlement.mjs';

const initial=mixedReceipt();
for (const route of ['A','B']) for (const book of [undefined,'internal','external']) {
  const state=structuredClone(initial.state);
  const {deal}=findShow(state,route);
  if (book) saveReceipt(state,route,'finance',{receiptId:'extrato',book,reason:'Classificação comprovada do depósito original'});
  const before=structuredClone(deal.receipts[0]);
  saveReceipt(state,route,'finance',{receiptId:'extrato',amount:'3000',reason:'Somente o valor difere do extrato'});
  const entry=deal.receipts[0];
  assert.deepEqual(entry.previous,before);
  assert.equal(entry.book,book);
  const account=accountReceipts(deal,deal.shows[0]);
  assert.equal(account.entries.length,1);
  assert.deepEqual([account.received,account.remaining],[300000n,200000n]);
  reconcileMixed(state,initial.holder,Boolean(book));
  let version,reason;
  try {version=closeAccount(state,'A','finance').version;} catch(error) {reason=error.message;}
  if (book==='internal') assert.equal(version,1);
  else assert.match(reason,/Origem do recebimento não registrada|fora do caixa interno/);
  console.log(JSON.stringify({ficha:route,origemAntes:before.book??null,origemDepois:entry.book??null,
    depositosAntesDoComplemento:1,deposito:entry.id,apresentacao:entry.originShow,mesmoTitular:entry.holder===before.holder,
    recebidoAcordoAntesDoComplemento:String(account.received),saldoAntesDoComplemento:String(account.remaining),
    recebidoIndividualDepois:String(position(state,'A').received),versaoFechada:version??null,pendencia:reason??null}));
}

if (process.env.CAPTURAR==='1') {
  const {chromium}=await import('../../../prototype/node_modules/playwright/index.mjs');
  const {fileURLToPath}=await import('node:url');
  const baseline=process.env.HTML_BASE;
  const html=baseline || fileURLToPath(new URL('../../../prototype/offline/nine-shows-p03-r1.html',import.meta.url));
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  const url='http://ensaio.test/lab';
  try {
    for (const route of ['A','B']) {
      const ctx=await browser.newContext({offline:true,viewport:{width:1024,height:900}});
      await ctx.route(url,r=>r.fulfill({path:html,contentType:'text/html; charset=utf-8'}));
      const page=await ctx.newPage();
      await page.goto(url);
      await page.evaluate(state=>{
        localStorage.setItem('nine-shows-p03-r1-state-v1',JSON.stringify(state));
        localStorage.setItem('nine-shows-p03-r1-role-v1','finance');
      },initial.state);
      await page.goto(url+'#financeiro/'+route);
      await page.reload();
      const optional=page.getByText('Entrada comprovada ou obrigação específica',{exact:true});
      if(await optional.isVisible()) await optional.click();
      const row=page.locator('[data-receipt="extrato"]');
      async function edit(target = row) {
        await target.getByRole('button',{name:/Mais ações/}).click();
        await target.getByRole('menuitem',{name:'Corrigir recebimento'}).click();
        return page.locator('dialog[open]');
      }
      const dialog=await edit();
      if (!baseline) assert.equal(await dialog.locator('[name=book]').inputValue(),'');
      await dialog.locator('[name=amount]').fill('3000,00');
      await dialog.locator('[name=reason]').fill('Somente o valor difere do extrato');
      await dialog.getByRole('button',{name:'Salvar correção'}).click();
      await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
      await page.goto(url+'#financeiro/A');
      await page.reload();
      await row.scrollIntoViewIfNeeded();
      if (baseline) {
        const label=await row.innerText();
        if (route==='B') assert.match(label,/recebido externamente/i);
        else assert.doesNotMatch(label,/recebido externamente/i);
        await page.screenshot({path:fileURLToPath(new URL('antes-edicao-por-'+route+'.png',import.meta.url))});
        console.log('Interface na base: edição por '+route+'; '+label.replaceAll('\n',' '));
        await ctx.close();
        continue;
      }
      assert.match(await row.innerText(),/origem não registrada/i);
      await page.screenshot({path:fileURLToPath(new URL('edicao-por-'+route+'.png',import.meta.url))});
      const read=async()=>findShow(await page.evaluate(()=>JSON.parse(localStorage.getItem('nine-shows-p03-r1-state-v1'))),'A').deal.receipts[0];
      const unchanged=await read();
      assert.equal(Object.hasOwn(unchanged,'book'),false);
      async function submit(dlg, label) {
        await dlg.getByRole('button',{name:label,exact:true}).click();
        await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
      }
      async function assign(target, a, b, reason) {
        await target.getByRole('button',{name:'Atribuir depósito'}).click();
        const dlg=page.locator('dialog[open]');
        await dlg.locator('[name=value-A]').fill(a);
        await dlg.locator('[name=value-B]').fill(b);
        await dlg.locator('[name=reason]').fill(reason);
        await submit(dlg,'Salvar');
      }
      async function classify(target, book, reason) {
        const dlg=await edit(target);
        await dlg.locator('[name=book]').selectOption(book);
        await dlg.locator('[name=reason]').fill(reason);
        await submit(dlg,'Salvar correção');
      }
      await assign(row,'2000,00','1000,00','Extrato discriminado');
      await page.getByRole('button',{name:'Outro depósito',exact:true}).click();
      const receipt=page.locator('dialog[open]');
      await receipt.locator('[name=amount]').fill('1500,00');
      await receipt.getByText('Identificar origem e titular',{exact:true}).click();
      await receipt.locator('[name=holder]').selectOption(initial.holder);
      await submit(receipt,'Salvar recebimento');
      const complement=page.locator('[data-receipt]:not([data-receipt="extrato"])');
      await assign(complement,'1500,00','','Complemento efetivo de A');
      const close=page.getByRole('button',{name:'Concluir fechamento',exact:true});
      assert.equal(await close.isEnabled(),false);
      await classify(complement,'internal','Extrato interno do complemento');
      assert.equal(await close.isEnabled(),false);
      await classify(row,'external','Primeira identificação do extrato pelo Financeiro');
      await page.reload();
      assert.equal(await close.isEnabled(),false);
      assert.equal((await read()).book,'external');
      await classify(row,'internal','Correção apoiada no extrato do titular identificado');
      await page.reload();
      const proof=await read();
      assert.equal(proof.previous.book,'external');
      assert.equal(proof.id,unchanged.id);
      assert.equal(proof.holder,initial.holder);
      assert.deepEqual(proof.attributions.map(v=>v.values),[{A:350000,B:150000},{A:200000,B:100000}]);
      await close.click();
      await submit(page.locator('dialog[open]'),'Confirmar fechamento');
      await page.reload();
      const closed=await page.evaluate(()=>JSON.parse(localStorage.getItem('nine-shows-p03-r1-state-v1')));
      const found=findShow(closed,'A');
      assert.equal(found.deal.receipts.length,2);
      assert.equal(found.show.closures[0].received,'350000');
      assert.equal(found.show.closures[0].version,1);
      await page.getByRole('heading',{name:'Fechamento concluído',exact:true}).scrollIntoViewIfNeeded();
      await page.screenshot({path:fileURLToPath(new URL('fechamento-por-'+route+'.png',import.meta.url))});
      console.log('Offline: edição por '+route+', duas atribuições no mesmo extrato, complemento efetivo R$ 1.500, origens ausente e externa impedem o fechamento; correção factual interna e recarga, fechamento A v1 por R$ 3.500.');
      await ctx.close();
    }
  } finally {await browser.close();}
}

// Duas contas quitadas, cada uma com seu depósito. Revisão factual somente em B.
{
  const {example,settle,terms,day,finance}=await import('../../../prototype/tests/settlement-fixtures.mjs');
  const {savePrices}=await import('../../../prototype/src/economics.mjs');
  const {attributeReceipt,auditClosedChanges,beginReview,reviewImportedClosures,statement}=await import('../../../prototype/src/settlement.mjs');
  const {artistPdf}=await import('../../../prototype/src/artist-pdf.mjs');
  const state=example(), a='p03-a', b='p03-b';
  const prices={[a]:'3500',[b]:'1500'};
  savePrices(state,a,'manager',{values:prices,reason:'Preço discriminado'});
  for (const id of [a,b]) {
    terms(state,id,{mode:'fee',base:prices[id]});
    saveReceipt(state,id,finance,{requestId:id,amount:prices[id],date:day});
    saveReceipt(state,id,finance,{receiptId:id,book:'internal',holder:findShow(state,id).show.economicTerms.at(-1).holder,reason:'Origem e titular identificados no extrato'});
    attributeReceipt(state,id,finance,{receiptId:id,values:{[id]:prices[id]},reason:'Identificação individual'});
    settle(state,id,false);
    closeAccount(state,id,finance);
  }
  const before=structuredClone(state);
  beginReview(state,b,finance,'Conferência do extrato de B');
  saveReceipt(state,b,finance,{receiptId:b,book:'external',reason:'Origem externa comprovada'});
  auditClosedChanges(before,state,finance);
  const read=reviewImportedClosures(JSON.parse(JSON.stringify(state)));
  assert.equal(findShow(read,a).show.financialReview,null);
  assert.equal(findShow(read,b).show.financialReview.version,1);
  for (const id of [a,b]) {
    assert.deepEqual(findShow(read,id).show.closures,findShow(before,id).show.closures);
    assert.deepEqual(artistPdf(statement(read,id,'finance',1)),artistPdf(statement(before,id,'finance',1)));
  }
  console.log('Dois fechamentos independentes: revisão de B, A segue fechada, ambos os PDFs v1 idênticos após recarga.');
}
