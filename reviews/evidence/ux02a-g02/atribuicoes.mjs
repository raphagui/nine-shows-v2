// Na raiz: CAPTURAR=1 node reviews/evidence/ux02a-g02/atribuicoes.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const root = pathToFileURL(resolve(process.argv[2] || 'prototype') + '/');
const load = file => import(new URL('src/' + file + '.mjs', root));
const { addDeal, addEvidence, blankShow } = await load('domain');
const { r1Seed } = await load('r1-demo');
const { saveReceipt, accountReceipts, reviewSignal } = await load('receipts');
const { attributeReceipt, receiptPosition } = await load('settlement');
const { financeIndex } = await load('r1-finance');
const state = r1Seed();
const shows = ['A', 'B'].map((id, i) => ({
  ...blankShow(), id, artist: 'Luna Vale', title: 'Ensaio de atribuição ' + id,
  date: '2026-12-' + (20 + i), price: i ? '1500' : '3500',
}));
const deal = addDeal(state, 'ana', { clientId: state.clients.find(c => c.owner === 'ana').id,
  total: '5000', terms: '', installments: [], shows });
const signal = addEvidence(state, deal, 'ana', { type: 'signal', scope: ['A', 'B'],
  amount: '3000', paidAt: '2026-12-01', requestId: 'sinal' });
saveReceipt(state, 'A', 'finance', { requestId: 'extrato', amount: '5000', date: signal.paidAt });
attributeReceipt(state, 'A', 'finance', { receiptId: 'extrato', values: { A: '3500', B: '1500' },
  reason: 'Detalhamento original do acordo sintético' });
function snapshot(stage) {
  const account = accountReceipts(deal, deal.shows[0]);
  const positions = deal.shows.map(show => receiptPosition(deal, show));
  const index = financeIndex(state, { role: 'finance', operationQuery: 'Ensaio de atribuição' });
  const summary = index.match(/<small>Recebido<\/small><strong>([^<]+)<\/strong>/)?.[1];
  assert.ok(summary, 'Indicador recebido na lista financeira');
  console.log(JSON.stringify({ etapa: stage, totalDoAcordoRecebido: String(account.received),
    saldoAReceber: String(account.remaining), entradas: account.entries.length, atribuicoes: positions.map(p => String(p.received)),
    recebidoNaLista: summary, pendencias: positions.map(p => p.issues), vinculadoAoSinal: deal.receipts[0].signalId === signal.id }));
}
snapshot('Depósito registrado');
saveReceipt(state, 'A', 'finance', { receiptId: 'extrato', amount: '3000', date: signal.paidAt,
  reason: 'Correção de digitação conforme extrato de R$ 3.000' });
snapshot('Imediatamente após a correção de valor');
reviewSignal(state, 'B', 'finance', { signalId: signal.id, status: 'confirmed', existingId: 'extrato' });
snapshot('Após vincular o depósito existente ao sinal');

// Opcional: abrir o mesmo estado no HTML offline e capturar as duas leituras.
if (process.env.CAPTURAR === '1') {
  const { chromium } = await import('../../../prototype/node_modules/playwright/index.mjs');
  const { fileURLToPath } = await import('node:url');
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 1024, height: 900 } });
    const url = 'http://ensaio.test/lab';
    await context.route(url, route => route.fulfill({
      path: fileURLToPath(new URL('offline/nine-shows-p03-r1.html', root)), contentType: 'text/html; charset=utf-8',
    }));
    const page = await context.newPage();
    await page.goto(url);
    await page.evaluate(data => {
      localStorage.setItem('nine-shows-p03-r1-state-v1', JSON.stringify(data));
      localStorage.setItem('nine-shows-p03-r1-role-v1', 'finance');
    }, state);
    await page.goto(url + '#financeiro');
    await page.reload();
    await page.locator('[name=operationQuery]').fill('Ensaio de atribuição');
    await page.waitForFunction(() => document.querySelectorAll('.listrow').length === 2);
    const list = page.locator('.metric').nth(1);
    assert.match(await list.innerText(), /A conferir/);
    assert.match(await page.locator('main').innerText(), /Acordos completos na seleção · Recebido R\$\s*3\.000,00 · Saldo contratual R\$\s*2\.000,00/);
    await page.locator('[name=operationQuery]').fill('Ensaio de atribuição A');
    await page.waitForFunction(() => document.querySelectorAll('.listrow').length === 1);
    assert.doesNotMatch(await page.locator('main').innerText(), /Acordos completos/);
    assert.match(await list.innerText(), /A conferir/);
    await page.locator('[name=operationQuery]').fill('Ensaio de atribuição');
    await page.waitForFunction(() => document.querySelectorAll('.listrow').length === 2);
    await page.screenshot({ path: fileURLToPath(new URL('resumo-financeiro.png', import.meta.url)) });
    await page.getByRole('button', { name: /Ensaio de atribuição A/ }).click();
    const summary = page.locator('.r2-receipt-summary');
    await summary.scrollIntoViewIfNeeded();
    assert.match(await summary.innerText(), /Recebido R\$\s*3\.000,00/);
    await page.screenshot({ path: fileURLToPath(new URL('recebido-acordo.png', import.meta.url)) });
    assert.match(await page.locator('[data-receipt="extrato"]').innerText(), /Atribuição excedente R\$\s*2\.000,00/);
    await page.getByRole('button', {name:'Atribuir depósito'}).click();
    const form = page.locator('dialog[open] form');
    await form.locator('[name=value-A]').fill('2000,00');
    await form.locator('[name=value-B]').fill('1000,00');
    await form.locator('[name=reason]').fill('Detalhamento comprovado no extrato sintético');
    await form.getByRole('button', {name:'Salvar',exact:true}).click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await page.reload();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nine-shows-p03-r1-state-v1')));
    const result = saved.deals.find(d => d.id === deal.id);
    const [entry] = result.receipts;
    assert.equal(result.receipts.length,1);
    assert.equal(entry.signalId,signal.id);
    assert.equal(entry.id,'extrato');
    assert.deepEqual(entry.attributions.map(revision => revision.values),[{A:350000,B:150000},{A:200000,B:100000}]);
    assert.equal(accountReceipts(result,result.shows[0]).remaining,200000n);
    assert.match(await page.locator('.metric').nth(1).innerText(), /2\.000,00/);
    await page.screenshot({path:fileURLToPath(new URL('regularizado.png',import.meta.url))});
    console.log('Após recarga offline: um depósito, mesmo sinal, duas versões de atribuição, A 2000 / B 1000, saldo contratual 2000.');
  } finally {
    await browser.close();
  }
}
