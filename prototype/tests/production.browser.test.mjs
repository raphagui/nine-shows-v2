import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';

const storage = 'nine-shows-p02-state-v1';
let runtime;
before(async () => { runtime = await setup(); });
after(async () => { await runtime?.close(); });

const narrow = { ...mobile, viewport: { width: 320, height: 740 } };
const medium = { viewport: { width: 1024, height: 900 } };
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true });
const goto = async (page, route, title) => {
  await page.goto(runtime.base + '/#' + route);
  await heading(page, title).waitFor();
};
const operation = (owner, key) => owner.locator(`form[data-operation="${key}"]:visible`).last();
const openForm = async (owner, label, key) => {
  await owner.getByText(label, { exact: true }).click();
  return operation(owner, key);
};
const submit = async (page, form, name, message) => {
  await form.getByRole('button', { name, exact: true }).click();
  if (message) await page.locator('.flash').getByText(message, { exact: true }).waitFor();
};
const snapshot = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), storage);
const matchMoney = (text, amount) => assert.ok(text.replace(/\s/g, '').includes('R$' + amount), text);

async function session(device, fn) {
  const { context, page, check } = await open(runtime.browser, runtime.base, device);
  try {
    await fn(page, context);
    check();
  } finally {
    await context.close();
  }
}

async function addTeam(page, personId, value, title = 'Técnico') {
  const editor = await openForm(page, 'Adicionar profissional', 'entry');
  await editor.getByLabel('Profissional do cadastro').selectOption(personId);
  await editor.getByLabel('Função', { exact: true }).fill(title);
  await editor.getByLabel('Remuneração').fill(value);
  await submit(page, editor, 'Salvar profissional', 'Lançamento salvo.');
}

async function addExpense(page, title, value, options = {}) {
  const editor = await openForm(page, 'Adicionar despesa', 'entry');
  await editor.getByLabel('Descrição da despesa').fill(title);
  await editor.getByLabel('Valor da despesa').fill(value);
  if (options.funding) await editor.getByLabel('Situação do pagamento').selectOption(options.funding);
  if (options.recipient) {
    await editor.getByLabel('Destinatário real ou quem será ressarcido').fill(options.recipient);
    await editor.getByLabel('Quem desembolsou, se já ocorreu').fill(options.recipient);
  }
  if (options.proof) await editor.getByLabel('Usar recibo sintético de exemplo').check();
  await submit(page, editor, 'Salvar despesa', 'Lançamento salvo.');
}

test('S67 · confirmação, entrega e Financeiro mantêm o mesmo Show e os mesmos custos', async () => {
  await session(desktop, async page => {
    const id = 'sessao';
    await goto(page, 'show/' + id, 'Sessão Horizonte');
    await page.getByText('Confirmar Show', { exact: true }).click();
    await page.getByRole('button', { name: 'Abrir registro de sinal' }).click();
    const signal = page.locator('[data-form="signal"]');
    await signal.locator('[name="amount"]').fill('500');
    await signal.locator('[name="paidAt"]').fill('01/12/2026');
    await signal.locator('button[type="submit"], button:not([type])').last().click();
    await page.locator('.titleline .confirmed').waitFor();
    await role(page, 'lia');
    await goto(page, 'producao', 'Produção');
    await page.getByRole('link', { name: 'Sessão Horizonte' }).click();
    await heading(page, 'Sessão Horizonte').waitFor();
    assert.equal(page.url().split('/').at(-1), id);
    await addTeam(page, 'ivo', '500');
    await addExpense(page, 'Passagem', '1500', { funding: 'nine' });
    await role(page, 'finance');
    await goto(page, 'financeiro/' + id, 'Sessão Horizonte');
    assert.match(await page.getByText('Sinal informado de', { exact: false }).innerText(), /aguardando conferência/);
    const editor = await openForm(page, 'Registrar desembolso simulado', 'payment');
    await editor.getByLabel('Valor do desembolso').fill('200');
    await editor.getByLabel('Data do desembolso', { exact: true }).fill('02/12/2026');
    await submit(page, editor, 'Registrar pagamento', 'Registro de desembolso salvo.');
    matchMoney(await page.getByText('Saldo conhecido', { exact: false }).innerText(), '300,00');
    await role(page, 'lia');
    await goto(page, 'producao/' + id, 'Sessão Horizonte');
    const delivery = await openForm(page, 'Concluir prestação', 'delivery');
    await submit(page, delivery, 'Entregar ao Financeiro', 'Prestação entregue ao Financeiro.');
    await role(page, 'finance');
    await goto(page, 'financeiro/' + id, 'Sessão Horizonte');
    await addExpense(page, 'Custo tardio do Show', '150');
    await page.reload();
    await heading(page, 'Sessão Horizonte').waitFor();
    const record = (await snapshot(page)).production[id];
    assert.equal(record.delivery.cost, '200000');
    assert.equal(record.delivery.entries.length, 2);
    assert.deepEqual(record.entries.slice(0, 2).map(item => item.id), record.delivery.entries.map(item => item.id));
    assert.equal(record.entries[2].origin.by, 'finance');
    matchMoney(await page.locator('.p02-totals').innerText(), '2.150,00');
  });
});

test('S72 · emulação touch, comprovante, validação contextual, foco e rascunho de despesa', async () => {
  await session(mobile, async page => {
    await role(page, 'lia');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    await page.getByText('Adicionar despesa', { exact: true }).tap();
    let editor = operation(page, 'entry');
    await editor.getByRole('button', { name: 'Salvar despesa' }).tap();
    await editor.getByRole('alert').getByText('Descreva a despesa.').waitFor();
    await editor.getByLabel('Descrição da despesa').fill('Uber de teste');
    await editor.getByLabel('Valor da despesa').fill('60');
    const input = editor.getByLabel('Comprovante fictício (opcional)');
    await input.setInputFiles({ name: 'recibo-teste.txt', mimeType: 'text/plain', buffer: Buffer.from('Recibo fictício') });
    await page.getByRole('link', { name: 'Ver resumo na Agenda' }).tap();
    await heading(page, 'Festival Aurora').waitFor();
    await page.getByRole('link', { name: 'Abrir Produção' }).tap();
    editor = operation(page, 'entry');
    assert.equal(await editor.getByLabel('Descrição da despesa').inputValue(), 'Uber de teste');
    assert.equal(await editor.getByLabel('Valor da despesa').inputValue(), '60,00');
    assert.equal(await editor.getByLabel('Comprovante fictício (opcional)').evaluate(field => field.files[0].name), 'recibo-teste.txt');
    await editor.getByRole('button', { name: 'Salvar despesa' }).tap();
    const receipt = page.getByRole('link', { name: 'recibo-teste.txt' });
    assert.match(await receipt.getAttribute('href'), /^data:text\/plain;base64,/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'p02-expense');
    await fits(page);
  });
});

test('S32/S33/S70 · acesso direto, filtros, artista, Gestão e ADMIN em 320 e 1024 px', async () => {
  await session(narrow, async page => {
    await role(page, 'admin');
    await goto(page, 'show/aurora', 'Festival Aurora');
    await fits(page);
    await page.getByRole('link', { name: 'Abrir Produção' }).tap();
    await page.getByRole('link', { name: 'Abrir Financeiro' }).tap();
    await page.getByRole('heading', { name: 'Termos negociados' }).waitFor();
    await fits(page);
    await role(page, 'ivo');
    await goto(page, 'producao', 'Produção');
    await page.getByLabel('Buscar Show, artista ou cidade').fill('Aurora');
    await page.getByText('Nenhum Show encontrado').waitFor();
    await goto(page, 'producao/aurora', 'Acesso restrito');
    await goto(page, 'resumo/aurora', 'Acesso restrito');
    await goto(page, 'financeiro/aurora', 'Acesso restrito');
    await role(page, 'artist');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    assert.doesNotMatch(await page.locator('main').innerText(), /Destino sintético|Termos negociados|Coletivo Prisma|Adicionar profissional/);
    await goto(page, 'producao/mares', 'Acesso restrito');
    await goto(page, 'show/aurora', 'Acesso restrito');
  });
  await session(medium, async page => {
    await role(page, 'manager');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    const assignment = await openForm(page, 'Alterar responsabilidade', 'assignment');
    await assignment.getByLabel('Responsabilidade de Produção').selectOption('dupla');
    await submit(page, assignment, 'Salvar responsabilidade', 'Responsabilidade salva.');
    await goto(page, 'financeiro/aurora', 'Acesso restrito');
    await role(page, 'dupla');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    await fits(page);
    await goto(page, 'comercial', 'Comercial');
    assert.equal(await page.getByRole('link', { name: 'Festival Aurora' }).count(), 0);
    await goto(page, 'financeiro/aurora', 'Acesso restrito');
    await goto(page, 'producao/amanhecer', 'Acesso restrito');
  });
});

test('dados R4.3 importados com ID e histórico preservados, reset confirmado e isolado', async () => {
  await session(desktop, async page => {
    const legacy = seed();
    const show = legacy.deals[0].shows[0];
    show.title = 'Show persistido da R4.3';
    for (const deal of legacy.deals) for (const item of deal.shows) delete item.productionAssignment;
    await page.evaluate(value => localStorage.setItem('nine-shows-p01-r4-3-state-v1', JSON.stringify(value)), legacy);
    await page.reload();
    await goto(page, 'show/aurora', show.title);
    await role(page, 'admin');
    await goto(page, 'producao/aurora', show.title);
    const assignment = await openForm(page, 'Alterar responsabilidade', 'assignment');
    await assignment.getByLabel('Responsabilidade de Produção').selectOption('lia');
    await submit(page, assignment, 'Salvar responsabilidade', 'Responsabilidade salva.');
    const persisted = (await snapshot(page)).deals[0].shows[0];
    assert.equal(persisted.id, show.id);
    assert.equal(persisted.confirmedWith, show.confirmedWith);
    assert.deepEqual(persisted.history.slice(0, -1), show.history);
    await page.locator('.profile summary').click();
    await page.getByRole('button', { name: 'Reiniciar dados sintéticos' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reiniciar', exact: true }).click();
    await page.getByText('Cenários sintéticos restaurados.', { exact: true }).first().waitFor();
    await goto(page, 'show/aurora', 'Festival Aurora');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nine-shows-p01-r4-3-state-v1'))), legacy);
  });
});

test('Financeiro não sobrescreve um lançamento salvo por outra aba a partir de uma tela desatualizada', async () => {
  await session(desktop, async (page, context) => {
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    const other = await context.newPage();
    await goto(other, 'financeiro/aurora', 'Festival Aurora');
    await addExpense(page, 'Primeiro registro', '150');
    const form = await openForm(other, 'Adicionar despesa', 'entry');
    await form.getByLabel('Descrição da despesa').fill('Segundo registro');
    await form.getByLabel('Valor da despesa').fill('22');
    await form.getByRole('button', { name: 'Salvar despesa' }).click();
    await form.getByRole('alert').getByText('As informações foram salvas em outra aba.', { exact: false }).waitFor();
    assert.equal(await form.getByLabel('Descrição da despesa').inputValue(), 'Segundo registro');
    await other.reload();
    await other.getByRole('heading', { name: 'Primeiro registro' }).waitFor();
    await addExpense(other, 'Segundo registro', '22');
    assert.equal((await snapshot(other)).production.aurora.entries.length, 2);
  });
});

test('HTML autônomo, sem rede, com navegação e persistência após recarregar', async t => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true });
  try {
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url()));
    const path = new URL('../offline/nine-shows-p02.html', import.meta.url);
    const html = await readFile(path, 'utf8');
    assert.doesNotMatch(html, /src="\.\/src\/app\.mjs"|href="\.\/src\/styles\.css"/);
    const virtualUrl = 'http://nine-p02-offline.invalid/';
    try {
      await page.goto(path.href);
      t.diagnostic('Abertura via file://.');
    } catch (error) {
      if (!error.message.includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw error;
      t.diagnostic('file:// bloqueado pela política do Chromium Cloud. Verificação com os bytes do HTML em memória e rede desativada.');
      await context.route('**/*', route => route.request().url() === virtualUrl
        ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : route.abort());
      await page.goto(virtualUrl);
    }
    await role(page, 'lia');
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await page.getByRole('link', { name: 'Festival Aurora' }).click();
    await addExpense(page, 'Despesa local offline', '10,02');
    await page.reload();
    await page.getByRole('heading', { name: 'Despesa local offline' }).waitFor();
    await fits(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests.filter(url => /^https?:/i.test(url) && url !== virtualUrl), []);
  } finally {
    await context.close();
  }
});
