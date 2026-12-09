import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdir,readFile} from 'node:fs/promises';
import {setup,fits} from './browser-support.mjs';
import {mixedReceipt} from './receipt-edit-fixture.mjs';
import {saveReceipt} from '../src/receipts.mjs';
import {closeAccount,statement,position} from '../src/settlement.mjs';
import {artistPdf} from '../src/artist-pdf.mjs';
import {findShow,cents} from '../src/domain.mjs';
const key='nine-shows-p03-r1-state-v1';
const html='http://offline.test/';
const document=await readFile('offline/nine-shows-p03-r1.html','utf8');
const evidence=process.env.NINE_R4_CAPTURES;
let run;
before(async()=>{run=await setup(); if(evidence) await mkdir(evidence,{recursive:true});});
after(async()=>run?.close());
async function offline(state,width,route,action) {
  const ctx=await run.browser.newContext({offline:true,hasTouch:true,viewport:{width,height:width<500?844:900}});
  try {
    const page=await ctx.newPage(),errors=[],net=[];
    page.setDefaultTimeout(7500);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url()!==html) net.push(r.url());});
    await page.route(html,route=>route.fulfill({contentType:'text/html',body:document}));
    await page.goto(html);
    await page.evaluate(([s,k])=>{localStorage.setItem(k,JSON.stringify(s));localStorage.setItem('nine-shows-p03-r1-role-v1','admin');},[state,key]);
    await page.goto(html+'#'+route);await page.reload();
    const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const capture=async (name,element)=>{
      await fits(page);
      if(evidence) {
        if(element) await element.evaluate(e=>e.scrollIntoView({block:'start'}));
        await page.screenshot({path:join(evidence,name+'-'+width+'.png'),animations:'disabled'});
      }
    };
    await action(page,saved,capture);
    assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  } finally {await ctx.close();}
}
for (const [width,closed] of [[320,false],[390,true],[1024,true],[1440,false]]) {
  test('R4 HTML offline · inclusão, abrangência e fechamento pela ficha · '+width, async()=>{
    const {state,deal,signal}=mixedReceipt(closed);
    saveReceipt(state,'A','finance',{receiptId:'extrato',book:'internal',reason:'Origem comprovada'});
    const original=structuredClone(deal.receipts);
    if(closed) closeAccount(state,'A','finance');
    const pdf=closed && artistPdf(statement(state,'A','artist',1));
    await offline(state,width,'show/A',async(page,saved,capture)=>{
      await page.getByText('Adicionar apresentação',{exact:true}).tap();
      const form=page.locator('[data-form="include-show"]');
      await form.locator('[name=artist]').selectOption('Banda Horizonte');
      await form.locator('[name=title]').fill('Encontro de dezembro · participação adicional');
      await form.locator('[name=date]').fill('22122026');
      await form.getByRole('button',{name:'Incluir em negociação'}).tap();
      await page.waitForURL(url=>url.hash.startsWith('#show/') && url.hash!=='#show/A');
      assert.equal(await page.locator('.titleline .badge').innerText(),'Em negociação');
      const id=new URL(page.url()).hash.slice(6);
      const details=page.getByText(/Utilizar sinal existente ·/);
      await details.tap();
      const reuseDlg=page.getByRole('dialog').last();
      await capture('ampliacao',reuseDlg);
      await reuseDlg.locator('[data-form="extend-signal"] button[type="submit"]').tap();
      await page.waitForFunction(()=>document.querySelector('.titleline .badge')?.textContent==='Confirmado');
      await page.reload();
      const data=await saved(),updated=findShow(data,id).deal;
      assert.deepEqual(updated.receipts,original);
      assert.deepEqual(updated.evidence[0].scope,signal.scope);
      assert.equal(updated.evidence[0].scopeHistory.length,1);
      assert.equal(position(data,id).validReceived,0n);
      await page.goto(html+'#financeiro/A');
      if(!closed) {
        await capture('fechamento-apto',page.locator('.closing'));
        await page.getByRole('button',{name:'Concluir fechamento',exact:true}).tap();
        await page.getByRole('button',{name:'Confirmar fechamento',exact:true}).tap();
      }
      await page.getByRole('heading',{name:'Fechamento concluído'}).waitFor();
      await capture('fechamento-v1',page.locator('.closing'));
      const final=await saved();
      assert.equal(findShow(final,'A').show.closures.length,1);
      if(closed) assert.deepEqual(artistPdf(statement(final,'A','artist',1)),pdf);
    });
  });
}
test('R4 HTML offline · escolha de valores, rascunho, histórico e edição por teclado',async()=>{
  const {state}=mixedReceipt();
  await offline(state,390,'novo',async(page,saved,capture)=>{
    const f=page.locator('#new-form');
    assert.equal(await page.locator('[data-preview-price]').innerText(),'A definir');
    await f.locator('[name=common-title]').fill('Festival de Inverno com programação e nome extensos');
    await f.locator('[name=s0-artist]').selectOption('Luna Vale');
    await f.locator('[name=clientId]').selectOption({index:1});
    await f.locator('[data-action="open-add-presentation"]').tap();
    const pd=page.getByRole('dialog').last();
    await pd.locator('[name=artist]').selectOption('Duo Maré');
    await pd.locator('[name=title]').fill('Segundo palco');
    await pd.getByRole('button',{name:'Adicionar',exact:true}).tap();
    await pd.waitFor({state:'hidden'});
    await f.locator('[name=total]').fill('5000');
    await f.getByLabel('Por apresentação',{exact:true}).tap();
    assert.equal(await f.locator('[name=total]').isVisible(),false);
    await f.locator('[name=s0-price]').fill('3500');
    assert.match(await f.locator('[data-agreement-detail]').innerText(),/Subtotal conhecido.*3.500,00/);
    await capture('preco-parcial',f.locator('[data-agreement-total]'));
    await f.getByLabel('Preço do pacote',{exact:true}).tap();
    assert.equal(await f.locator('[name=total]').inputValue(),'5.000,00');
    await capture('total-explicito',f.locator('.r4-choice'));
    await f.getByLabel('Por apresentação',{exact:true}).tap();
    assert.match(await f.locator('[data-agreement-detail]').innerText(),/Subtotal conhecido.*3.500,00/);
    await f.locator('[name=s1-price]').fill('1500');
    assert.match(await f.locator('[data-agreement-total]').innerText(),/5.000,00/);
    await page.reload();
    assert.equal(cents(await f.locator('[name=s1-price]').inputValue()),150000);
    await f.getByRole('button',{name:'Salvar negociação'}).tap();
    await page.locator('.detail-layout').waitFor();
    const id=new URL(page.url()).hash.slice(6);
    assert.equal(findShow(await saved(),id).deal.total,500000);
    await page.locator('#edit-identity').tap();
    const editor=page.locator('dialog.r4-editor');
    const original=await editor.locator('[name=title]').inputValue();
    await editor.locator('[name=title]').fill('Descartado');await page.keyboard.press('Escape');
    await editor.getByRole('button',{name:'Descartar alterações',exact:true}).tap();
    assert.equal(await page.locator('#edit-identity').evaluate(e=>e===document.activeElement),true);
    await page.locator('#edit-identity').tap();
    assert.equal(await editor.locator('[name=title]').inputValue(),original);
    await editor.locator('[name=title]').fill('Identificação corrigida');await editor.locator('button[type=submit],button.primary').last().tap();
    await editor.waitFor({state:'detached'});
    assert.equal(findShow(await saved(),id).show.title,'Identificação corrigida');
    await page.locator('#edit-conditions').tap();
    const conditions=page.locator('dialog.r4-editor');
    await conditions.locator('[name="rehearsalOn"]').check();
    await conditions.getByLabel('Contexto do ensaio').fill('Preparação exclusiva do primeiro palco');
    await conditions.getByRole('button',{name:'Salvar condições'}).tap();
    await conditions.waitFor({state:'detached'});
    const members=findShow(await saved(),id).deal.shows;
    assert.match(members[0].specialConditions.rehearsalContext,/primeiro palco/);
    assert.equal(members[1].specialConditions?.rehearsalContext,undefined);
    await page.goto(html+'#comercial');
    await page.getByRole('button',{name:/Sem data/}).tap();
    const link=page.locator('.r4-record[href="#show/'+id+'"]');
    await link.tap();await page.locator('.detail-layout').waitFor();
    await page.goBack();await link.waitFor();
    assert.equal(await page.locator('[data-group=undated]').getAttribute('aria-pressed'),'true');
    await page.goForward();await page.locator('.detail-layout').waitFor();
  });
});

test('R4 HTML offline · pacote, composição, saldo parcial, erro no centavo e busca vazia',async()=>{
  const {state}=mixedReceipt();
  await offline(state,1024,'novo',async(page,saved,capture)=>{
    const form=page.locator('#new-form');
    await form.locator('[name=common-title]').fill('Feira do Vale');
    await form.locator('[name=s0-artist]').selectOption('Luna Vale');
    await form.locator('[name=clientId]').selectOption({index:1});
    await form.locator('[data-action="open-add-presentation"]').tap();
    const pd=page.getByRole('dialog').last();
    await pd.locator('[name=artist]').selectOption('Duo Maré');
    await pd.locator('[name=title]').fill('Feira do Vale · segundo palco');
    await pd.getByRole('button',{name:'Adicionar',exact:true}).tap();
    await pd.waitFor({state:'hidden'});
    await form.locator('[name=total]').fill('5000');
    await form.getByRole('button',{name:'Salvar negociação'}).tap();
    await page.locator('.detail-layout').waitFor();
    await page.locator('#edit-partial').tap();
    const partialDlg=page.getByRole('dialog').last();
    await partialDlg.locator('[name=fee]').fill('4000');
    await partialDlg.locator('[name=logistics]').fill('1000,01');
    await partialDlg.getByRole('button',{name:'Salvar composição'}).tap();
    const error=partialDlg.locator('.form-error');
    await error.waitFor();assert.match(await error.innerText(),/excedem/);
    await capture('erro-centavo',error);
    await partialDlg.locator('[name=logistics]').fill('1000');
    await partialDlg.getByRole('button',{name:'Salvar composição'}).tap();
    await partialDlg.waitFor({state:'hidden'});
    const id=new URL(page.url()).hash.slice(6),deal=findShow(await saved(),id).deal;
    assert.deepEqual(deal.shows.map(s=>s.price),[null,null]);
    assert.deepEqual(deal.packageComposition,{scope:deal.shows.map(s=>s.id),fee:400000,logistics:100000});
    await capture('negociacao',page.locator('.detail-intro'));
    await page.goto(html+'#comercial');
    await page.getByRole('searchbox').fill('sem correspondência na carteira');
    await page.getByText('Nenhum resultado',{exact:true}).waitFor();
    await capture('busca-vazia',page.locator('.page-heading'));
  });
});
