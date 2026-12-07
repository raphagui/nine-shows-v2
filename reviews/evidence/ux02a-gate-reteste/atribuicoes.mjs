// Na raiz: node reviews/evidence/ux02a-gate-reteste/atribuicoes.mjs [pasta prototype]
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
    assert.match(await list.innerText(), /5\.000,00/);
    await page.screenshot({ path: fileURLToPath(new URL('resumo-financeiro.png', import.meta.url)) });
    await page.getByRole('button', { name: /Ensaio de atribuição A/ }).click();
    const summary = page.locator('.r2-receipt-summary');
    await summary.scrollIntoViewIfNeeded();
    assert.match(await summary.innerText(), /Recebido R\$\s*3\.000,00/);
    await page.screenshot({ path: fileURLToPath(new URL('recebido-acordo.png', import.meta.url)) });
  } finally {
    await browser.close();
  }
}
