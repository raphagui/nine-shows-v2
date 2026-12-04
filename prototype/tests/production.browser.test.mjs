import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { sampleProof } from '../src/production.mjs';

const storage = 'nine-shows-p02-r1-state-v1';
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
  page.setDefaultTimeout(10000);
  try {
    await fn(page, context);
    check();
  } finally {
    await context.close();
  }
}

async function choose(editor, label, name) {
  await editor.getByLabel(label, { exact: true }).fill(name);
  await editor.getByRole('button', { name, exact: true }).click();
}

function costRow(page, name) {
  return page.locator('.p02-entry').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

async function payment(page, row, value, options = {}) {
  if (options.already && !await row.getByText('Registrar pagamento já realizado', { exact: true }).isVisible()) {
    await row.getByText('Mais ações', { exact: true }).click();
  }
  const editor = await openForm(row, options.already ? 'Registrar pagamento já realizado' : 'Registrar pagamento', 'payment');
  if (value != null) await editor.getByLabel('Valor pago').fill(value);
  if (options.recipient) await editor.getByLabel('Quem recebeu o pagamento?').fill(options.recipient);
  await editor.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
  await submit(page, editor, 'Confirmar registro', 'Pagamento registrado.');
}

async function addTeam(page, personName, value, title = 'Técnico') {
  const editor = await openForm(page, 'Adicionar profissional', 'entry');
  await choose(editor, 'Nome do profissional', personName);
  await editor.getByLabel('Função', { exact: true }).fill(title);
  await editor.getByLabel('Remuneração').fill(value);
  await submit(page, editor, 'Salvar profissional', 'Lançamento salvo.');
}

async function addExpense(page, title, value, options = {}) {
  const editor = await openForm(page, 'Adicionar despesa', 'entry');
  await editor.getByLabel('Descrição da despesa').fill(title);
  await editor.getByLabel('Valor da despesa').fill(value);
  if (options.recipient) await choose(editor, 'Quem deve receber?', options.recipient);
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
    await addTeam(page, 'Ivo Luz', '500');
    await addExpense(page, 'Passagem', '1500', { recipient: 'Nine Shows' });
    await role(page, 'finance');
    await goto(page, 'financeiro/' + id, 'Sessão Horizonte');
    assert.match(await page.getByText('Sinal informado de', { exact: false }).innerText(), /aguardando conferência/);
    await payment(page, costRow(page, 'Ivo Luz'), '200');
    await payment(page, costRow(page, 'Nine Shows'), '1500', { already: true, recipient: 'Companhia Aérea Fictícia' });
    matchMoney(await costRow(page, 'Ivo Luz').locator('.r1-amounts').innerText(), '300,00');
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
    await page.locator('.flash').getByText('Lançamento salvo.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'p02-expense');
    const row = costRow(page, 'Uber de teste');
    await row.getByText('Mais ações', { exact: true }).tap();
    await row.getByText('Histórico do lançamento', { exact: true }).tap();
    const receipt = page.getByRole('link', { name: 'recibo-teste.txt' });
    assert.match(await receipt.getAttribute('href'), /^data:text\/plain;base64,/);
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
    await form.getByRole('button', { name: 'Carregar dados atuais' }).click();
    const restored = operation(other, 'entry');
    assert.equal(await restored.getByLabel('Descrição da despesa').inputValue(), 'Segundo registro');
    await other.getByRole('heading', { name: 'Quem recebe a definir', exact: true }).waitFor();
    await submit(other, restored, 'Salvar despesa', 'Lançamento salvo.');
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
    const path = new URL('../offline/nine-shows-p02-r1.html', import.meta.url);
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

test('A4/A5 · popup de profissional, cancelar e retornar ao foco, Pix reutilizado e handoff de 543,42', async () => {
  await session(mobile, async page => {
    await role(page, 'ivo');
    await goto(page, 'producao/amanhecer', 'Palco Amanhecer');
    const form = await openForm(page, 'Adicionar profissional', 'entry');
    assert.equal(await form.locator('input:not([type="hidden"])').first().getAttribute('name'), 'personIdQuery');
    await form.getByLabel('Nome do profissional').fill('Dara Fictícia');
    await form.getByLabel('Função', { exact: true }).fill('Luz');
    await form.getByLabel('Remuneração').fill('150');
    const trigger = form.getByRole('button', { name: 'Cadastrar novo profissional', exact: true }).first();
    await trigger.tap();
    let dialog = page.getByRole('dialog', { name: 'Cadastrar novo profissional' });
    await dialog.getByLabel('Chave Pix ou dado de recebimento (opcional)').fill('PIX-DEMO-DARA');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
    assert.equal(await form.getByLabel('Função', { exact: true }).inputValue(), 'Luz');
    assert.equal(await snapshot(page), null);
    await trigger.tap();
    dialog = page.getByRole('dialog', { name: 'Cadastrar novo profissional' });
    assert.equal(await dialog.getByLabel('Nome da pessoa ou empresa').inputValue(), 'Dara Fictícia');
    await dialog.getByLabel('Chave Pix ou dado de recebimento (opcional)').fill('PIX-DEMO-DARA');
    await fits(page);
    await dialog.getByRole('button', { name: 'Salvar e selecionar' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.match(await form.locator('[data-person-summary]').first().innerText(), /Selecionado: Dara Fictícia.*PIX-DEMO-DARA/);
    await submit(page, form, 'Salvar profissional', 'Lançamento salvo.');
    await addTeam(page, 'Ivo Luz', '150');
    await addTeam(page, 'Teo Lima', '150');
    await addExpense(page, 'Uber', '44', { recipient: 'Dara Fictícia', proof: true });
    await addExpense(page, 'Efeitos', '49,42', { recipient: 'Ivo Luz' });
    assert.equal(await page.getByLabel('Situação do pagamento').count(), 0);
    assert.equal(await page.getByText('Recursos disponibilizados', { exact: true }).count(), 0);
    const delivery = await openForm(page, 'Concluir prestação', 'delivery');
    await submit(page, delivery, 'Entregar ao Financeiro', 'Prestação entregue ao Financeiro.');
    await goto(page, 'producao/mares', 'Encontro das Marés');
    await addExpense(page, 'Frete reutilizado', '0', { recipient: 'Dara Fictícia' });
    await page.reload();
    const data = await snapshot(page);
    const id = Object.values(data.receivers).find(item => item.name === 'Dara Fictícia').id;
    assert.equal(data.production.amanhecer.delivery.cost, '54342');
    assert.equal(data.production.amanhecer.entries.find(item => item.description === 'Uber').receiverId, id);
    assert.equal(data.production.mares.entries[0].receiverId, id);
    await role(page, 'finance');
    await goto(page, 'financeiro/amanhecer', 'Palco Amanhecer');
    matchMoney(await page.locator('.p02-totals').innerText(), '543,42');
    assert.equal(await page.getByText('Alocação entre Shows', { exact: true }).count(), 0);
    await role(page, 'ana');
    await goto(page, 'resumo/amanhecer', 'Palco Amanhecer');
    assert.doesNotMatch(await page.locator('main').innerHTML(), /PIX-DEMO-DARA/);
  });
});

test('A6 · desfazer anotação em Rui e registrar Lia no Financeiro; destino histórico preservado', async () => {
  await session(desktop, async page => {
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    await addTeam(page, 'Lia Nascimento', '150');
    await addTeam(page, 'Rui Cena', '150');
    await payment(page, costRow(page, 'Rui Cena'), null);
    const rui = costRow(page, 'Rui Cena');
    await rui.getByText('Mais ações', { exact: true }).click();
    await rui.getByText('Histórico de pagamentos', { exact: true }).click();
    const undo = await openForm(rui, 'Desfazer registro', 'payment-undo');
    await undo.getByLabel('Motivo', { exact: true }).fill('O pagamento efetivo foi para Lia');
    await undo.getByLabel('Este pagamento não ocorreu', { exact: false }).check();
    await submit(page, undo, 'Desfazer apenas a anotação', 'Anotação desfeita. Confira o saldo do item.');
    const lia = costRow(page, 'Lia Nascimento');
    await payment(page, lia, null);
    await lia.getByText('Mais ações', { exact: true }).click();
    const edit = await openForm(lia, 'Editar', 'entry');
    await edit.getByRole('button', { name: 'Editar recebimento', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Editar recebimento' });
    await dialog.getByLabel('Chave Pix ou dado de recebimento (opcional)').fill('PIX-NOVO-DEMO');
    await dialog.getByRole('button', { name: 'Salvar recebimento' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.reload();
    assert.match(await rui.innerText(), /A pagar/);
    assert.match(await lia.innerText(), /Pago/);
    const record = (await snapshot(page)).production.aurora;
    assert.equal(record.entries[0].payments[0].destination, 'LIA-TESTE');
    assert.equal(record.entries[1].payments[0].voided.by, 'finance');
    matchMoney(await page.locator('.p02-totals').innerText(), '300,00');
    assert.equal(await page.locator('.p02-totals dd').nth(1).innerText().then(x => x.replace(/\s/g, '')), 'R$150,00');
    await payment(page, rui, '50', { recipient: 'Outro Recebedor Fictício' });
    assert.match(await rui.innerText(), /Diferença a conferir/);
    await rui.getByText('Mais ações', { exact: true }).click();
    await rui.getByText('Histórico de pagamentos', { exact: true }).click();
    assert.equal(await rui.getByText('Desfazer registro', { exact: true }).count(), 0);
    assert.match(await rui.innerText(), /continua em aberto/);
  });
});

test('A1 · Comercial desatualizado após pagamento e Financeiro desatualizado após edição e sinal', async () => {
  await session(desktop, async (commercial, context) => {
    await goto(commercial, 'show/aurora', 'Festival Aurora');
    await commercial.getByText('Editar nome do evento', { exact: true }).click();
    await commercial.getByLabel('Nome do evento', { exact: true }).fill('Aurora · revisão concorrente');
    const finance = await context.newPage();
    await finance.goto(runtime.base);
    await role(finance, 'finance');
    await goto(finance, 'financeiro/aurora', 'Festival Aurora');
    await addTeam(finance, 'Rui Cena', '150');
    await payment(finance, costRow(finance, 'Rui Cena'), '50');
    const staleCommercial = commercial.locator('form[data-form="identity"]');
    await staleCommercial.getByRole('button', { name: 'Salvar nome do evento' }).click();
    await staleCommercial.getByRole('alert').getByText('As informações foram salvas em outra aba.', { exact: false }).waitFor();
    await staleCommercial.getByRole('button', { name: 'Carregar dados atuais' }).click();
    assert.equal(await staleCommercial.getByLabel('Nome do evento', { exact: true }).inputValue(), 'Aurora · revisão concorrente');
    await staleCommercial.getByRole('button', { name: 'Salvar nome do evento' }).click();
    await heading(commercial, 'Aurora · revisão concorrente').waitFor();
    assert.equal((await snapshot(finance)).production.aurora.entries[0].payments[0].amount, 5000);
    await goto(commercial, 'show/virada', 'Virada no Mirante');
    await commercial.getByRole('button', { name: 'Simular sinal não localizado' }).click();
    await commercial.getByText('Sinal não localizado · compromisso preservado', { exact: false }).waitFor();
    const staleFinance = await openForm(finance, 'Adicionar despesa', 'entry');
    await staleFinance.getByLabel('Descrição da despesa').fill('Ajuste financeiro');
    await staleFinance.getByLabel('Valor da despesa').fill('22');
    await staleFinance.getByRole('button', { name: 'Salvar despesa' }).click();
    await staleFinance.getByRole('alert').getByText('As informações foram salvas em outra aba.', { exact: false }).waitFor();
    await staleFinance.getByRole('button', { name: 'Carregar dados atuais' }).click();
    const restored = operation(finance, 'entry');
    assert.equal(await restored.getByLabel('Descrição da despesa').inputValue(), 'Ajuste financeiro');
    await submit(finance, restored, 'Salvar despesa', 'Lançamento salvo.');
    const persisted = await snapshot(finance);
    assert.equal(persisted.deals.find(deal => deal.id === 'acordo-virada').evidence[0].check, 'missing');
    assert.equal(persisted.production.aurora.entries.length, 2);
  });
});

test('A1 · quota, reset desatualizado e recuperação do popup sem perda de rascunho', async () => {
  await session(desktop, async (page, context) => {
    await goto(page, 'novo/2026-12-03', 'Nova negociação');
    await page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
    await page.getByText('Novo cliente', { exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Novo cliente' });
    await dialog.getByLabel('Nome ou razão social do cliente').fill('Clientela Fictícia');
    const other = await context.newPage();
    await other.goto(runtime.base);
    await role(other, 'finance');
    await goto(other, 'financeiro/aurora', 'Festival Aurora');
    await addExpense(other, 'Custo antes do cadastro', '20');
    await dialog.getByRole('button', { name: 'Criar e usar cliente' }).click();
    await dialog.getByText('As informações foram salvas em outra aba.', { exact: false }).waitFor();
    await dialog.getByRole('button', { name: 'Carregar dados atuais' }).click();
    dialog = page.getByRole('dialog', { name: 'Novo cliente' });
    assert.equal(await dialog.getByLabel('Nome ou razão social do cliente').inputValue(), 'Clientela Fictícia');
    await dialog.getByRole('button', { name: 'Criar e usar cliente' }).click();
    await dialog.waitFor({ state: 'hidden' });
    const before = await snapshot(page);
    assert.ok(before.clients.some(client => client.name === 'Clientela Fictícia'));
    assert.equal(before.production.aurora.entries[0].amount, 2000);
    await other.locator('.profile summary').click();
    await other.getByRole('button', { name: 'Reiniciar dados sintéticos' }).click();
    await other.getByRole('dialog').getByRole('button', { name: 'Reiniciar', exact: true }).click();
    await other.locator('#storage-notice').getByText('As informações foram salvas em outra aba.', { exact: false }).waitFor();
    assert.deepEqual(await snapshot(other), before);
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'nine-shows-p02-r1-state-v1') throw new DOMException('Limite de teste', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    });
    const form = await openForm(page, 'Adicionar despesa', 'entry');
    await form.getByLabel('Descrição da despesa').fill('Teste de quota');
    await form.getByLabel('Valor da despesa').fill('10');
    await form.getByRole('button', { name: 'Salvar despesa' }).click();
    await form.getByRole('alert').getByText('O navegador não gravou a alteração.', { exact: false }).waitFor();
    assert.equal(await form.getByLabel('Descrição da despesa').inputValue(), 'Teste de quota');
    await page.reload();
    assert.deepEqual(await snapshot(page), before);
  });
});

test('A3/A7 · migração da P02 preserva pagamento, comprovante, recursos e parcelas antigas', async () => {
  await session(desktop, async page => {
    const legacy = seed();
    const original = {
      id: 'legacy', kind: 'expense', personId: '', recipient: 'Lia Nascimento', description: 'Transporte anterior',
      amount: 10000, proof: sampleProof, funding: 'refund', payer: 'Lia Nascimento',
      origin: { by: 'lia', area: 'producao', at: '2026-12-03T11:00:00Z' }, revisions: [],
      shared: { target: 'virada', own: 6000, other: 4000 },
      allocations: [{ by: 'finance', at: '2026-12-03T11:00:00Z', previous: null }],
    };
    const record = {
      entries: [{ ...original, payments: [{ id: 'legacy-paid', amount: 2500, date: '2026-12-02',
        recipient: 'Lia Nascimento', destination: 'LEGADO-DEMO', by: 'finance', at: '2026-12-03T12:00:00Z', note: '', previous: null }] }],
      delivery: { by: 'lia', at: '2026-12-03T13:00:00Z', cost: '10000', unknown: 0, entries: [original] },
      resources: [{ id: 'recurso', amount: 5000, date: '2026-12-01', note: 'Dado anterior fictício', by: 'lia', at: '2026-12-02T13:00:00Z' }],
      history: [{ by: 'lia', label: 'Prestação entregue ao Financeiro', at: '2026-12-03T13:00:00Z', detail: '' }], receipts: [],
    };
    legacy.production = { aurora: record };
    delete legacy.deals[0].shows[0].productionAssignment;
    await page.evaluate(value => localStorage.setItem('nine-shows-p02-state-v1', JSON.stringify(value)), legacy);
    await page.reload();
    await role(page, 'manager');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    await page.getByText('Produção sem responsável.', { exact: false }).waitFor();
    const assignment = await openForm(page, 'Alterar responsabilidade', 'assignment');
    await assignment.getByLabel('Responsabilidade de Produção').selectOption('lia');
    await submit(page, assignment, 'Salvar responsabilidade', 'Responsabilidade salva.');
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    await page.getByText('Ver registros da P02', { exact: true }).click();
    await page.getByText('Transporte anterior', { exact: false }).filter({ visible: true }).first().waitFor();
    assert.match(await page.locator('main').innerText(), /60,00.*40,00/);
    assert.equal(await page.getByText('Alocação entre Shows', { exact: true }).count(), 0);
    assert.deepEqual((await snapshot(page)).production.aurora, record);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('nine-shows-p02-state-v1'))), legacy);
    await goto(page, 'financeiro/virada', 'Virada no Mirante');
    await page.getByText('Ver registros da P02', { exact: true }).click();
    assert.match(await page.locator('main').innerText(), /Transporte anterior/);
    assert.equal((await snapshot(page)).production.virada, undefined);
  });
});
