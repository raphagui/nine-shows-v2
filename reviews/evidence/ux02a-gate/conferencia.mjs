import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../prototype/node_modules/playwright/index.mjs';
import { addDeal, addEvidence, blankShow } from '../../../prototype/src/domain.mjs';
import { r1Seed } from '../../../prototype/src/r1-demo.mjs';

const state = r1Seed();
const shows = ['Duo Maré', 'Luna Vale'].map((artist, i) => ({
  ...blankShow(), id: 'gate-' + i, title: 'Ensaio ' + artist, artist,
  date: '2026-12-20', time: '18:00', city: 'Recife',
}));
const deal = addDeal(state, 'ana', {
  clientId: state.clients.find(c => c.owner === 'ana').id, shows, terms: '', total: '9000', installments: [],
});
const signal = addEvidence(state, deal, 'ana', {
  type: 'signal', scope: [shows[0].id], paidAt: '2026-12-01', amount: '3000', requestId: 'sinal-A',
});
addEvidence(state, deal, 'ana', {
  type: 'contract', scope: [shows[1].id], file: 'aditivo-B.txt', signed: true, requestId: 'contrato-B',
});
assert.deepEqual(deal.shows.map(s => s.financeScope), ['external', 'internal']);

const html = new URL('../../../prototype/offline/nine-shows-p03-r1.html', import.meta.url);
const url = new URL('http://nine.test/lab.html');
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
try {
  for (const { id } of shows) {
    const context = await browser.newContext({ offline: true, viewport: { width: 1024, height: 900 } });
    await context.route('**/*', route => route.request().url() === url.href
      ? route.fulfill({ path: fileURLToPath(html), contentType: 'text/html; charset=UTF-8' })
      : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const stateKey = 'nine-shows-p03-r1-state-v1';
    await page.goto(url.href);
    await page.evaluate(([key, data]) => {
      localStorage.setItem(key, JSON.stringify(data));
      localStorage.setItem('nine-shows-p03-r1-role-v1', 'finance');
    }, [stateKey, state]);
    await page.goto(url.href + '#financeiro/' + id);
    await page.reload();
    if (id === shows[0].id) {
      await page.getByText('Entrada comprovada ou obrigação específica', { exact: true }).click();
    }
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    const dialog = page.getByRole('dialog').last();
    await dialog.getByRole('button', { name: 'Confirmar recebimento do sinal' }).waitFor();
    await page.screenshot({ path: fileURLToPath(new URL(id + '.png', import.meta.url)) });
    await dialog.getByRole('button', { name: 'Confirmar recebimento do sinal' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.reload();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), stateKey);
    const result = saved.deals.find(d => d.id === deal.id);
    assert.equal(result.receipts.length, 1);
    const [receipt] = result.receipts;
    assert.equal(receipt.signalId, signal.id);
    assert.equal(receipt.amount, 300000);
    assert.deepEqual(result.evidence[0].scope, [shows[0].id]);
    console.log(JSON.stringify({ ficha: id, abrangencia: result.evidence[0].scope, origem: receipt.originShow,
      livro: receipt.book ?? null, titular: receipt.holder ?? null, centavos: receipt.amount }));
    // Compare a mesma ficha interna após as duas jornadas, com a mesma largura.
    await page.goto(url.href + '#financeiro/' + shows[1].id);
    const row = page.locator('[data-receipt]').first();
    await row.scrollIntoViewIfNeeded();
    console.log('Linha visível após recarga:', await row.locator('span').first().innerText());
    await page.screenshot({ path: fileURLToPath(new URL(id + '-resultado.png', import.meta.url)) });
    await context.close();
  }
} finally {
  await browser.close();
}
