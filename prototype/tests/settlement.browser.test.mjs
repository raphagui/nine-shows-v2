import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile, writeFile } from 'node:fs/promises';
import { setup, open, role, desktop, mobile, fits } from './browser-support.mjs';
import { example, concert, finance } from './settlement-fixtures.mjs';
import { recordRights } from '../src/settlement.mjs';
import { seed } from '../src/seed.mjs';

const key = 'nine-shows-p03-r1-state-v1',
  legacy = 'nine-shows-p02-r3-state-v1';
let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());
const btn = (root, name) => root.getByRole('button', { name, exact: true });
const dialog = (page) => page.getByRole('dialog').last();
async function submit(page, name = 'Salvar') {
  const form = dialog(page).locator('form'),
    handle = await form.elementHandle();
  await btn(form, name).click();
  await page.waitForFunction((el) => !el.isConnected, handle);
  await handle.dispose();
}
async function route(page, base, path) {
  await page.goto(base + '#' + path);
  await page.locator('h1').waitFor();
}
const installed = (page, data, k = key) =>
  page.evaluate(([k, data]) => localStorage.setItem(k, JSON.stringify(data)), [k, data]);
const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
test('P03 A–D · jornada sem rede, fechamento definitivo e download PDF próprio repetível', async (t) => {
  const ctx = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(7000);
    const errors = [],
      requests = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => requests.push(r.url()));
    const path = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);
    let base = path.href;
    try {
      await page.goto(base);
    } catch (e) {
      assert.match(e.message, /ERR_BLOCKED_BY_ADMINISTRATOR/);
      base = 'http://p03-offline.invalid/';
      const html = await readFile(path, 'utf8');
      await ctx.route(base, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
      await page.goto(base);
    }
    t.diagnostic('Origem offline em uso: ' + base);
    await route(page, base, 'financeiro/' + concert);
    assert.match(await page.locator('.composition').innerText(), /3.564,50/);
    assert.equal(await page.locator('[data-tab="receipts"]').getAttribute('aria-pressed'),'true');
    await btn(page,'Conferir sinal').click();
    assert.equal(await dialog(page).locator('[name=installmentId]').inputValue(),'sinal-veredas');
    await submit(page,'Confirmar recebimento do sinal');
    await page.locator('.r2-installment').filter({has:page.locator('[data-action="mark-received"]')}).getByText('Identificar recebimento',{exact:true}).click();
    await page.locator('[data-intake-holder]').check();
    await page.locator('[data-action="mark-received"]').click();
    await btn(page,'Pagamentos').click();
    const payments = page.locator('[data-action="mark-paid"],[data-action="p03-paid"]');
    assert.equal(await payments.count(), 7);
    for (let n = 7; n > 0; n--) {
      await payments.first().click();
      await page.waitForFunction(
        (n) => document.querySelectorAll('[data-action="mark-paid"],[data-action="p03-paid"]').length === n - 1,
        n,
      );
    }
    assert.equal(await btn(page,'Concluir fechamento').isEnabled(),true);
    await btn(page, 'Concluir fechamento').click();
    await submit(page, 'Confirmar fechamento');
    await role(page, 'artist');
    await route(page, base, 'artistas');
    await page.locator('.artist-card').filter({hasText:'Luna Vale'}).click();
    assert.doesNotMatch(
      await page.locator('main').innerText(),
      /Banda Horizonte|NINE-SHOWS-TESTE|Circuito Cedro · encerramento/,
    );
    async function exportPdf() {
      const pending = page.waitForEvent('download');
      await btn(page, 'PDF v1').click();
      const file = await pending;
      assert.equal(file.suggestedFilename(), 'nine-shows-p03-palco-v1.pdf');
      return readFile(await file.path());
    }
    const pdf = await exportPdf();
    assert.equal(pdf.subarray(0, 8).toString(), '%PDF-1.4');
    assert.deepEqual(await exportPdf(), pdf);
    if(process.env.R1_EXPORT_PDF) await writeFile(process.env.R1_EXPORT_PDF,pdf);
    const state = await saved(page);
    assert.equal(state.deals.find((d) => d.id === 'p03-encontro').shows[0].closures.length, 1);
    await page.reload();
    await page.getByRole('heading',{name:'Shows e demonstrativos'}).waitFor();
    assert.deepEqual(await exportPdf(), pdf);
    assert.deepEqual(errors, []);
    assert.deepEqual(
      requests.filter((u) => u.startsWith('http') && u !== base),
      [],
    );
  } finally {
    await ctx.close();
  }
});
test('P03 C · A1, falha de gravação, aba obsoleta e duplo toque sem duplicação', async () => {
  const { page, context, check } = await open(runtime.browser, runtime.base, mobile);
  try {
    page.setDefaultTimeout(6500);
    const s = example();
    recordRights(s, concert, finance, { reason: 'Acordo sintético de teste' });
    await installed(page, s);
    await page.reload();
    await role(page, finance);
    await route(page, runtime.base, 'financeiro/' + concert);
    const other = await context.newPage();
    await route(other, runtime.base, 'financeiro/' + concert);
    await btn(page,'Pagamentos').click();await btn(other,'Pagamentos').click();
    const rows = page.locator('tr[data-entry^="fee:"],tr[data-entry^="share:"]'),
      r = rows.first(),
      line = await r.getAttribute('data-entry');
    await r.getByRole('button', { name: /Mais ações/ }).click();
    await r.getByRole('menuitem', { name: 'Registrar pagamento parcial ou com outros dados' }).click();
    const form = dialog(page);
    await form.getByLabel('Valor pago').fill('12,34');
    await form.getByLabel('Conferi o destinatário').check();
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'nine-shows-p03-r1-state-v1' && !window.quotaOnce) {
          window.quotaOnce = true;
          throw new DOMException('Quota', 'QuotaExceededError');
        }
        return set.call(this, k, v);
      };
    });
    await btn(form, 'Salvar').click();
    await form.getByText(/O navegador não gravou/).waitFor();
    assert.equal(await form.getByLabel('Valor pago').inputValue(), '12,34');
    await btn(other.locator('tr[data-entry^="share:"]').last(), 'Marcar pago').evaluate((b) => {
      b.click();
      b.click();
    });
    await other.getByText('Pagamento registrado.', { exact: true }).first().waitFor();
    await btn(form, 'Salvar').click();
    await form.locator('.form-error').filter({ hasText: 'outra aba' }).waitFor();
    await btn(form, 'Carregar dados atuais').click();
    assert.equal(await dialog(page).getByLabel('Valor pago').inputValue(), '12,34');
    await submit(page);
    let state = await saved(page);
    const current = (s) => s.deals.find((d) => d.id === 'p03-encontro').shows[0];
    assert.equal(current(state).economicPayments.length, 2);
    assert.equal(current(state).economicPayments.find((f) => f.lineId === line).amount, 1234);
    await r.getByRole('button', { name: /Mais ações/ }).click();
    await r.getByRole('menuitem', { name: 'Histórico e correções' }).click();
    await btn(dialog(page), 'Corrigir registro').click();
    await dialog(page).getByLabel('Valor pago').fill('10');
    await dialog(page).getByLabel('Motivo ou referência').fill('Erro no valor anotado');
    await dialog(page).getByLabel('Conferi o destinatário').check();
    await submit(page);
    state = await saved(page);
    assert.equal(current(state).economicPayments.find((f) => f.lineId === line).previous.amount, 1234);
    await fits(page);
    check();
  } finally {
    await context.close();
  }
});
test('P03 A/E · importação R3 intacta, cadastro, autorização de Gestão e atribuição por ficha', async () => {
  const { page, context, check } = await open(runtime.browser, runtime.base, desktop);
  try {
    page.setDefaultTimeout(6500);
    const source = seed();
    await installed(page, source, legacy);
    await page.reload();
    await role(page, 'admin');
    await route(page, runtime.base, 'artistas');
    await page.getByText('Cadastros e exemplos',{exact:true}).click();
    await btn(page, 'Cadastrar pessoa ou empresa').click();
    await dialog(page).getByLabel('Nome', { exact: true }).fill('Instituto da Música');
    await submit(page);
    assert.deepEqual(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), legacy), source);
    let s = await saved(page);
    assert.deepEqual(s.deals, source.deals);
    assert.equal(s.artistRules, undefined);
    await page.getByText('Cadastros e exemplos',{exact:true}).click();
    await btn(page, 'Carregar exemplos P03').click();
    await submit(page, 'Carregar exemplos');
    await role(page, 'manager');
    await route(page, runtime.base, 'artistas');
    assert.equal(await btn(page, 'Nova versão').count(), 0);
    await page.locator('.artist-card').first().click();
    await btn(page, 'Atribuir preço').last().click();
    await dialog(page).getByLabel('Circuito Cedro · abertura').fill('3500');
    await dialog(page).getByLabel('Circuito Cedro · encerramento').fill('1500');
    await dialog(page).getByLabel('Motivo ou referência').fill('Atribuição pactuada por apresentação');
    await submit(page);
    s = await saved(page);
    assert.deepEqual(s.deals.at(-1).showPrices[0].values, { 'p03-a': 350000, 'p03-b': 150000 });
    await role(page, 'artist');
    await route(page, runtime.base, 'artistas');
    await page.locator('.artist-card').first().click();
    assert.match(await page.locator('main').innerText(), /3.500,00/);
    assert.doesNotMatch(await page.locator('main').innerText(), /1.500,00|Circuito Cedro · encerramento/);
    check();
  } finally {
    await context.close();
  }
});

test('P03 E · um depósito, composição e quitação da abertura pelo Financeiro', async () => {
  const { page, context, check } = await open(runtime.browser,runtime.base,mobile);
  try {
    page.setDefaultTimeout(6500);
    await installed(page,example());await page.reload();await role(page,finance);
    await route(page,runtime.base,'financeiro/p03-a');
    await page.getByText('Condições, pendências e histórico',{exact:true}).click();
    await btn(page,'Preços por Show').click();
    const form=dialog(page);
    await form.getByLabel('Circuito Cedro · abertura').fill('3500');
    await form.getByLabel('Circuito Cedro · encerramento').fill('1500');
    await form.getByLabel('Motivo ou referência').fill('Preço atribuído conforme contrato fictício');
    await submit(page);
    await page.getByText('Condições, pendências e histórico',{exact:true}).click();
    await btn(page,'Conferir composição').click();
    await form.getByLabel('Composição individual').selectOption('fee');
    await form.getByLabel('Cachê original',{exact:true}).fill('3500');
    await form.getByLabel('Motivo ou referência').fill('Cachê integral da abertura');
    await submit(page);
    await btn(page,'Recebimentos').click();await page.locator('.r2-installment').filter({has:page.locator('[data-action="mark-received"]')}).getByText('Identificar recebimento',{exact:true}).click();
    await page.locator('[data-intake-holder]').check();
    await page.locator('[data-action="mark-received"]').click();
    await page.locator('[data-command="attribute"]').click();
    await form.getByLabel('Circuito Cedro · abertura').fill('3500');
    await form.getByLabel('Circuito Cedro · encerramento').fill('1500');
    await form.getByLabel('Motivo ou referência').fill('Vínculo do depósito identificado pelo contratante');
    await submit(page);
    await page.getByText('Condições, pendências e histórico',{exact:true}).click();
    await btn(page,'Conciliar repasses acordados').click();await form.getByLabel('Motivo ou referência').fill('Direitos pactuados da abertura');await submit(page);
    await btn(page,'Pagamentos').click();
    for(let n=5;n>0;n--) {
      await page.locator('[data-action="p03-paid"]').first().click();
      await page.waitForFunction(n=>document.querySelectorAll('[data-action="p03-paid"]').length===n-1,n);
    }
    await btn(page,'Concluir fechamento').click();await submit(page,'Confirmar fechamento');
    const packet=(await saved(page)).deals.find(d=>d.id==='p03-circuito');
    assert.equal(packet.receipts.length,1);assert.equal(packet.shows[0].closures[0].received,'350000');
    assert.equal(packet.shows[1].closures,undefined);assert.equal(packet.total,500000);
    await fits(page);check();
  } finally {await context.close()}
});
