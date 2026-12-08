// Executar da raiz. O argumento opcional seleciona outra árvore prototype do laboratório.
// Só os dados de inclusão posterior inexistentes na interface P03 são montados no ensaio.
// Preço, atribuição, projeção, fechamento, revisão, releitura e PDF usam o motor selecionado.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=pathToFileURL(resolve(process.argv[2] || 'prototype')+'/');
const load=path=>import(new URL(path+'.mjs',root));
const {mixedReceipt}=await load('tests/receipt-edit-fixture');
const {addDeal,blankShow,findShow}=await load('src/domain');
const {saveReceipt,accountReceipts}=await load('src/receipts');
const {economic}=await load('src/economics');
const {auditClosedChanges,closeAccount,position,reviewImportedClosures,statement}=await load('src/settlement');
const {artistPdf}=await load('src/artist-pdf');
const {signalScope}=await load('src/signals');

for(const closed of [false,true]) for(const reversed of [false,true]){
  const {state,deal,signal}=mixedReceipt(reversed);
  const a=findShow(state,'A').show;
  saveReceipt(state,'A','finance',{receiptId:'extrato',book:'internal',reason:'Origem interna documentada'});
  const deposits=structuredClone(deal.receipts);
  const payouts=structuredClone(a.economicPayments);
  const claims=structuredClone(a.rights);
  const beforeIssues=economic(state,'A').issues;
  assert.deepEqual(beforeIssues,[]);
  assert.equal(closeAccount(structuredClone(state),'A','finance').received,'350000');
  if(closed) closeAccount(state,'A','finance');
  const pdf=closed && artistPdf(statement(state,'A','artist',1));
  const original=structuredClone(state);

  const independent=structuredClone(state);
  const separateDeal=addDeal(independent,deal.owner,{clientId:deal.clientId,terms:'',installments:[],
    shows:[{...blankShow(),id:'C',title:'Encontro de dezembro',artist:'Banda Horizonte',date:'2026-12-22'}]});
  auditClosedChanges(original,independent,'ana');
  assert.equal(findShow(independent,'A').show.financialReview??null,null);
  assert.equal(closeAccount(independent,'A','finance').received,'350000');

  // Mesma C, agora como nova integrante do acordo original. Nenhum fato de A ou B é editado.
  const c=structuredClone(separateDeal.shows[0]);
  deal.shows.push(c);
  assert.equal(c.confirmedWith,null);
  assert.equal(c.price,null);
  const issues=economic(state,'A').issues;
  assert.deepEqual(issues,['Atribuição econômica do pacote incompleta.']);
  auditClosedChanges(original,state,'ana');
  const review=a.financialReview?.reason??null;
  assert.equal(Boolean(review),closed);
  const beforeExtension=structuredClone(state);
  const before=[...signal.scope];
  signal.scopeHistory=[{before,after:[...before,c.id],at:'2026-12-02T10:00:00Z',
    by:deal.owner,signalId:signal.id,requestId:'ampliacao-comercial'}];
  c.confirmedWith=signal.id;
  if(signalScope) assert.deepEqual(signalScope(deal,signal),[...before,c.id]);
  auditClosedChanges(beforeExtension,state,'ana');
  const loaded=reviewImportedClosures(JSON.parse(JSON.stringify(state)));
  const {deal:seen,show:seenA}=findShow(loaded,'A');
  assert.deepEqual(seen.receipts,deposits);
  assert.deepEqual(seenA.economicPayments,payouts);
  assert.deepEqual(seenA.rights,claims);
  assert.equal(position(loaded,'A').received,350000n);
  assert.equal(position(loaded,'C').validReceived,0n);
  assert.equal(accountReceipts(seen,seenA).received,500000n);
  assert.deepEqual(seen.evidence.find(e=>e.id===signal.id).scope,before);
  assert.equal(seenA.financialReview?.reason??null,review);
  assert.throws(()=>closeAccount(loaded,'A','finance'),/Atribuição econômica do pacote incompleta/);
  if(closed) assert.deepEqual(artistPdf(statement(loaded,'A','artist',1)),pdf);
  if (process.env.CAPTURAR === '1' && !reversed) {
    const {chromium}=await import('../../../prototype/node_modules/playwright/index.mjs');
    const {fileURLToPath}=await import('node:url');
    const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
    try {
      for(const [step,fixture] of [['antes',original],['depois',loaded]]){
        const page=await browser.newPage({viewport:{width:1024,height:900},offline:true,locale:'pt-BR'});
        await page.route('http://ensaio.test/',r=>r.fulfill({path:resolve('prototype/offline/nine-shows-p03-r1.html'),contentType:'text/html'}));
        await page.addInitScript(s=>{
          localStorage.setItem('nine-shows-p03-r1-state-v1',JSON.stringify(s));
          localStorage.setItem('nine-shows-p03-r1-role-v1','finance');
        },fixture);
        await page.goto('http://ensaio.test/#financeiro/A');
        const panel=page.locator('.closing');
        if (step==='depois') assert.equal(await panel.getByRole('button',{name:'Concluir fechamento'}).isEnabled(),false);
        await panel.screenshot({path:fileURLToPath(new URL((closed?'fechada':'aberta')+'-'+step+'.png',import.meta.url))});
        await page.close();
      }
    } finally {await browser.close();}
  }
  console.log(JSON.stringify({fechadoAntes:closed,ordem:reversed?'B,A':'A,B',total:seen.total,
    depositos:seen.receipts.length,recebidoA:'350000',creditoC:'0',novaApresentacao:'sem preço',
    pendenciasAntes:beforeIssues,pendenciasAposInclusao:issues,revisaoAutomaticaDeA:review,
    fechamentoAntes:'permitido',fechamentoAposInclusao:'impedido',direitosEPagamentos:'idênticos',
    pdfV1:closed?'idêntico':null,controleOutroAcordo:'A mantém a posição original'}));
}
