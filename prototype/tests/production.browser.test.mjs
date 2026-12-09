import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { deliver, sampleProof, saveEntry, savePayment } from '../src/production.mjs';
import { reviewSignal, saveReceipt } from '../src/receipts.mjs';

const storage = 'nine-shows-p03-r1-state-v1';
let runtime;
before(async () => { runtime = await setup(); });
after(async () => { await runtime?.close(); });

const narrow = { ...mobile, viewport: { width: 320, height: 740 } };
const medium = { viewport: { width: 1024, height: 900 } };
// A ficha R4 identifica o artista no h1 e o evento logo abaixo. As áreas setoriais conservam o h1 original.
const heading = (page, name) => page.getByRole('heading', {level:page.url().includes('#show/') && name !== 'Acesso restrito' ? 2 : 1, name, exact:true});
const goto = async (page, route, title) => {
  await page.goto(runtime.base + '/#' + route);
  await heading(page, title).waitFor();
};
const operation = (owner, key) => owner.locator(`form[data-operation="${key}"]:visible`).last();
const openForm = async (owner, label, key) => {
  const financial = owner.url?.().includes('#financeiro/') && ['Adicionar profissional','Adicionar despesa'].includes(label);
  if(financial) {
    await owner.getByRole('button',{name:'Pagamentos',exact:true}).click();
    await owner.getByRole('button',{name:label.endsWith('despesa')?'+ Despesa':'+ Profissional',exact:true}).click();
  } else {
    const mapped = label === 'Concluir prestação' ? 'Entregar ao Financeiro' : label;
    const btn = owner.getByRole('button', { name: mapped, exact: true });
    if (await btn.count()) await btn.first().click();
    else await owner.getByText(mapped, { exact: true }).click();
  }
  return operation(owner, key);
};
const submit = async (page, form, name, message) => {
  const submitted = message ? await form.elementHandle() : null;
  await form.getByRole('button', { name, exact: true }).click();
  if (submitted) {
    try {
      await page.waitForFunction(el => !el.isConnected, submitted);
      await page.locator('.flash').getByText(message, { exact: true }).waitFor();
    } finally { await submitted.dispose(); }
  }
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
  if (label === 'Quem deve receber?') {
    const input = editor.locator('[data-receiver-query]');
    await input.fill(name);
    const match = editor.locator('[data-receiver-matches] button[data-action="receiver-select"]').filter({ hasText: name }).first();
    if (await match.count()) {
      await match.click();
    }
    return;
  }
  await editor.getByLabel(label, { exact: true }).fill(name);
  await editor.locator('[data-person-matches] button[data-action="person-select"]').filter({ hasText: name }).first().click();
}

function costRow(page, name) {
  return page.url().includes('#financeiro/') ?
    page.locator('tr.line').filter({has:page.getByText(name,{exact:true})}) :
    page.locator('.p02-entry').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

async function menuAction(row, name) {
  await row.getByRole('button', { name: /Mais ações/ }).click();
  await row.getByRole('menuitem', { name, exact: true }).click();
}

const activeDialog = page => page.getByRole('dialog');

async function payment(page, row, value, options = {}) {
  const primary = row.getByRole('button', { name: 'Registrar pagamento já realizado', exact: true });
  const action = await primary.count() ? primary : row.getByRole('button', { name: 'Registrar com outros dados', exact: true });
  if (await action.count()) await action.click();
  else await menuAction(row, 'Registrar com outros dados');
  const editor = operation(activeDialog(page), 'payment');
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
    assert.match(await page.locator('[data-signal-row]').innerText(), /Aguardando conferência/);
    await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
    await payment(page, costRow(page, 'Ivo Luz'), '200');
    await payment(page, costRow(page, 'Nine Shows'), '1500', { already: true, recipient: 'Companhia Aérea Fictícia' });
    matchMoney(await costRow(page, 'Ivo Luz').locator('[data-label=Saldo]').innerText(), '300,00');
    await role(page, 'lia');
    await goto(page, 'producao/' + id, 'Sessão Horizonte');
    const delivery = await openForm(page, 'Concluir prestação', 'delivery');
    await submit(page, delivery, 'Confirmar entrega', 'Prestação entregue ao Financeiro.');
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
    matchMoney(await page.locator('.composition').innerText(), '2.150,00');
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
    const input = editor.getByLabel('Comprovante da despesa');
    await input.setInputFiles({ name: 'recibo-teste.txt', mimeType: 'text/plain', buffer: Buffer.from('Recibo fictício') });
    await editor.getByRole('button', { name: 'Cancelar', exact: true }).tap();
    await activeDialog(page).getByRole('button', { name: 'Descartar alterações', exact: true }).tap();
    await activeDialog(page).waitFor({ state: 'hidden' });
    await page.getByRole('link', { name: 'Resumo na Agenda' }).tap();
    await heading(page, 'Festival Aurora').waitFor();
    await page.getByRole('link', { name: 'Abrir Produção' }).tap();
    await page.getByText('Adicionar despesa', { exact: true }).tap();
    editor = operation(page, 'entry');
    assert.equal(await editor.getByLabel('Descrição da despesa').inputValue(), 'Uber de teste');
    assert.equal(await editor.getByLabel('Valor da despesa').inputValue(), '60,00');
    assert.equal(await editor.getByLabel('Comprovante da despesa').evaluate(field => field.files[0].name), 'recibo-teste.txt');
    await editor.getByRole('button', { name: 'Salvar despesa' }).tap();
    await page.locator('.flash').getByText('Lançamento salvo.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'p02-expense');
    const row = costRow(page, 'Uber de teste');
    await menuAction(row, 'Histórico do lançamento');
    const receipt = activeDialog(page).getByRole('link', { name: 'recibo-teste.txt' });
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
    await page.getByRole('heading', { name: 'Recebimentos' }).waitFor();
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
    assert.match(await other.locator('tr.line').filter({hasText: 'Primeiro registro'}).textContent(), /Primeiro registro/);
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
    const path = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);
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

test('A4/A5 · cadastro atômico de profissional, cancelar sem órfão, Pix reutilizado e handoff de 543,42', async () => {
  await session(mobile, async page => {
    await role(page, 'ivo');
    await goto(page, 'producao/amanhecer', 'Palco Amanhecer');
    let form = await openForm(page, 'Adicionar profissional', 'entry');
    assert.equal(await form.locator('input:not([type="hidden"])').first().getAttribute('name'), 'personIdQuery');
    await form.getByLabel('Nome do profissional').fill('Dara Fictícia');
    await form.getByLabel('Função', { exact: true }).fill('Luz');
    await form.getByLabel('Remuneração').fill('150');
    await form.getByLabel('Pix ou dados de recebimento').fill('PIX-DEMO-DARA');
    assert.match(await form.locator('[data-person-summary]').first().innerText(), /Novo profissional: o cadastro será criado ao salvar/);
    await fits(page);
    await page.keyboard.press('Escape');
    await activeDialog(page).getByRole('button', { name: 'Descartar alterações', exact: true }).tap();
    await activeDialog(page).waitFor({ state: 'hidden' });
    assert.equal(await snapshot(page), null);
    form = await openForm(page, 'Adicionar profissional', 'entry');
    assert.equal(await form.getByLabel('Nome do profissional').inputValue(), 'Dara Fictícia');
    assert.equal(await form.getByLabel('Função', { exact: true }).inputValue(), 'Luz');
    assert.equal(await form.getByLabel('Pix ou dados de recebimento').inputValue(), 'PIX-DEMO-DARA');
    await submit(page, form, 'Salvar profissional', 'Lançamento salvo.');
    await addTeam(page, 'Ivo Luz', '150');
    await addTeam(page, 'Teo Lima', '150');
    await addExpense(page, 'Uber', '44', { recipient: 'Dara Fictícia', proof: true });
    await addExpense(page, 'Efeitos', '49,42', { recipient: 'Ivo Luz' });
    assert.equal(await page.getByLabel('Situação do pagamento').count(), 0);
    assert.equal(await page.getByText('Recursos disponibilizados', { exact: true }).count(), 0);
    const delivery = await openForm(page, 'Concluir prestação', 'delivery');
    await submit(page, delivery, 'Confirmar entrega', 'Prestação entregue ao Financeiro.');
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
    matchMoney(await page.locator('.composition').innerText(), '543,42');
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
    await menuAction(rui, 'Histórico de pagamentos');
    await activeDialog(page).getByRole('button', { name: 'Desfazer registro' }).click();
    const undo = operation(activeDialog(page), 'payment-undo');
    await undo.getByLabel('Motivo', { exact: true }).fill('O pagamento efetivo foi para Lia');
    await undo.getByLabel('Este pagamento não ocorreu', { exact: false }).check();
    await submit(page, undo, 'Desfazer apenas a anotação', 'Anotação desfeita. Confira o saldo do item.');
    const lia = costRow(page, 'Lia Nascimento');
    await payment(page, lia, null);
    await menuAction(lia, 'Editar lançamento');
    const edit = operation(activeDialog(page), 'entry');
    await edit.getByLabel('Pix ou dados de recebimento').fill('PIX-NOVO-DEMO');
    await edit.getByLabel('Atualizar também o cadastro para próximos Shows').check();
    await submit(page, edit, 'Salvar profissional', 'Lançamento salvo.');
    await page.reload();
    await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
    assert.match(await rui.innerText(), /A pagar/);
    assert.match(await lia.innerText(), /Pago/);
    const record = (await snapshot(page)).production.aurora;
    assert.equal(record.entries[0].payments[0].destination, 'LIA-TESTE');
    assert.equal(record.entries[1].payments[0].voided.by, 'finance');
    matchMoney(await page.locator('.composition').innerText(), '300,00');
    assert.equal(await page.locator('.summary .metric strong').nth(2).innerText().then(x => x.replace(/\s/g, '')), 'R$150,00');
    await payment(page, rui, '50', { recipient: 'Outro Recebedor Fictício' });
    assert.match(await rui.innerText(), /Conferir/);
    await menuAction(rui, 'Histórico de pagamentos');
    assert.equal(await activeDialog(page).getByText('Desfazer registro', { exact: true }).count(), 0);
    assert.match(await activeDialog(page).innerText(), /continua em aberto/);
  });
});

test('A1 · Comercial desatualizado após pagamento e Financeiro desatualizado após edição e sinal', async () => {
  await session(desktop, async (commercial, context) => {
    await goto(commercial, 'show/aurora', 'Festival Aurora');
    await commercial.locator('#edit-identity').click();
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
    const checker = await context.newPage();
    await checker.goto(runtime.base);
    await role(checker, 'finance');
    await goto(checker, 'financeiro/virada', 'Virada no Mirante');
    await checker.getByRole('button', { name: 'Recebimentos', exact: true }).click();
    await menuAction(checker.locator('[data-signal-row]'), 'Não localizado');
    await submit(checker, operation(activeDialog(checker), 'signal-review'), 'Salvar conferência', 'Conferência do sinal registrada.');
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
    const deal = persisted.deals.find(deal => deal.id === 'acordo-virada');
    assert.equal(deal.evidence[0].check, 'pending');
    assert.equal(deal.receiptReviews.at(-1).status, 'missing');
    assert.equal(persisted.production.aurora.entries.length, 2);
  });
});

test('A1 · quota, reset desatualizado e recuperação do popup sem perda de rascunho', async () => {
  await session(desktop, async (page, context) => {
    await goto(page, 'novo/2026-12-03', 'Novo Show');
    await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await page.locator('[data-catalog="client"] [data-action="open-catalog"]').click();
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
        if (key === 'nine-shows-p03-r1-state-v1') throw new DOMException('Limite de teste', 'QuotaExceededError');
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
    await page.locator('.p-fact').filter({ hasText: 'Responsável' }).getByText('A definir', { exact: true }).waitFor();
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

test('B1/B2/B3/B8 · busca por prefixo, eventual com Pix, menu por teclado, cópia e pagamento em um clique', async () => {
  await session(desktop, async (page, context) => {
    await role(page, 'lia');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    const team = await openForm(page, 'Adicionar profissional', 'entry');
    const query = team.getByLabel('Nome do profissional', { exact: true });
    await query.fill('z');
    await team.locator('[data-person-summary]').getByText('Novo profissional: o cadastro será criado ao salvar.', { exact: true }).waitFor();
    await query.fill('luz');
    await query.press('ArrowDown');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Ivo Luz/);
    await page.keyboard.press('Enter');
    assert.equal(await query.inputValue(), 'Ivo Luz');
    await team.getByLabel('Remuneração').fill('150');
    await submit(page, team, 'Salvar profissional', 'Lançamento salvo.');
    const expense = await openForm(page, 'Adicionar despesa', 'entry');
    await expense.getByLabel('Descrição da despesa').fill('Efeitos');
    await expense.getByLabel('Valor da despesa').fill('500');
    await expense.getByLabel('Quem deve receber ou ser ressarcido?', { exact: true }).fill('Fornecedor eventual fictício');
    const key = 'PIX-DEMO-CHAVE-PROPOSITALMENTE-LONGA-123456789';
    await expense.getByLabel('Pix ou dados de recebimento').fill(key);
    await submit(page, expense, 'Salvar despesa', 'Lançamento salvo.');
    const expenseState = await snapshot(page);
    assert.equal(Object.values(expenseState.receivers??{}).some(r=>r.name==='Fornecedor eventual fictício'),false);
    assert.equal(expenseState.production.aurora.entries[1]?.destination, key);
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
    await page.clock.setFixedTime(new Date('2026-12-05T01:30:00Z'));
    const row = costRow(page, 'Fornecedor eventual fictício');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await row.getByRole('button', { name: 'Copiar Pix de Fornecedor eventual fictício' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), key);
    await row.getByText('Copiado.', { exact: true }).waitFor();
    assert.equal((await snapshot(page)).production.aurora.entries[1].payments.length, 0);
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true, value: () => Promise.reject(new Error('Clipboard indisponível no cenário')),
    }));
    await row.getByRole('button', { name: 'Copiar Pix de Fornecedor eventual fictício' }).click();
    await row.getByText('Texto selecionado.', { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => getSelection().toString()), key);
    const trigger = row.getByRole('button', { name: /Mais ações/ });
    await trigger.focus();
    await trigger.press('Enter');
    await row.getByRole('menuitem', { name: 'Editar lançamento' }).waitFor();
    await page.keyboard.press('End');
    await page.keyboard.press('Escape');
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
    await row.getByRole('button', { name: 'Marcar pago' }).evaluate(button => { button.click(); button.click(); });
    await page.locator('.flash').getByText('Pagamento registrado.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
    const history = (await snapshot(page)).production.aurora.entries[1].payments;
    assert.deepEqual(history.map(p => [p.amount, p.date, p.by, p.recipient, p.destination]),
      [[50000, '2026-12-04', 'finance', 'Fornecedor eventual fictício', key]]);
    assert.equal(await row.getByRole('button', { name: 'Marcar pago' }).count(), 0);
    await trigger.click();
    assert.equal(await row.getByRole('menuitem', { name: 'Registrar pagamento adicional ocorrido' }).count(), 1);
    assert.equal(await row.getByRole('menuitem', { name: 'Registrar com outros dados' }).count(), 0);
    await page.keyboard.press('Escape');
    await role(page, 'artist');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    assert.doesNotMatch(await page.locator('main').innerHTML(), /PIX-DEMO-CHAVE/);
  });
});

test('B8/A1 · falha de gravação, destino atualizado em outra aba e pagamento de saldo restante', async () => {
  await session(desktop, async (page, context) => {
    const initial = seed();
    saveEntry(initial, 'aurora', 'lia', 'producao', { requestId: 'cost', kind: 'team', personId: 'lia', amount: '500' });
    savePayment(initial, 'aurora', 'finance', { requestId: 'partial', entryId: 'cost', amount: '200', date: '2026-12-02' });
    await page.evaluate(({ storage, initial }) => localStorage.setItem(storage, JSON.stringify(initial)), { storage, initial });
    await page.reload();
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
    const row = costRow(page, 'Lia Nascimento');
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'nine-shows-p03-r1-state-v1') throw new DOMException('Limite de teste', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    });
    await row.getByRole('button', { name: 'Marcar pago' }).click();
    await row.getByRole('alert').getByText('O navegador não gravou', { exact: false }).waitFor();
    assert.equal((await snapshot(page)).production.aurora.entries[0].payments.length, 1);
    assert.match(await row.innerText(), /Parcial/);
    await page.reload();
    await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
    const another = await context.newPage();
    await goto(another, 'financeiro/aurora', 'Festival Aurora');
    await another.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      data.productionPeople = { lia: { destination: 'PIX-LAB-TROCADO', destinationType: 'pix' } };
      localStorage.setItem(key, JSON.stringify(data));
    }, storage);
    await row.getByRole('button', { name: 'Marcar pago' }).click();
    await row.getByRole('alert').getByText('salvas em outra aba', { exact: false }).waitFor();
    assert.equal((await snapshot(page)).production.aurora.entries[0].payments.length, 1);
    await page.locator('#storage-notice').getByRole('button', { name: 'Carregar dados atuais' }).click();
    await row.getByText('PIX-LAB-TROCADO', { exact: true }).waitFor();
    // PF-C01: divergência de Pix substitui baixa direta por conferência contextual do destino efetivo
    await row.getByRole('button', { name: 'Conferir e pagar', exact: true }).click();
    const confirmPay = activeDialog(page);
    await confirmPay.locator('input[name="destPick"][value="current"]').check();
    await confirmPay.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await page.locator('.flash').getByText('Pagamento registrado.', { exact: true }).waitFor();
    const latest = (await snapshot(page)).production.aurora.entries[0].payments.at(-1);
    assert.equal(latest.amount, 30000);
    assert.equal(latest.destination, 'PIX-LAB-TROCADO');
  });
});

test('B7/B9 · Aurora 1.045,88 e 12.500,00 recebidos com sinal + parcelas; acordo multi-Show com total único', async () => {
  await session(narrow, async page => {
    const data = seed();
    const festival = data.deals.find(deal => deal.shows.some(item => item.id === 'aurora'));
    festival.installments = [{ id: 'first', amount: 500000 }, { id: 'second', amount: 750000, date: '2026-12-15' }];
    festival.evidence.push({ id: 'aurora-sign', type: 'signal', check: 'pending', scope: ['aurora'],
      amount: 200000, paidAt: '2026-12-01', by: 'ana' });
    for (const personId of ['lia', 'ivo', 'bia']) saveEntry(data, 'aurora', 'lia', 'producao', { kind: 'team', personId, description: 'Equipe', amount: '150' });
    for (const [index, amount] of ['37,89', '57,99', '500'].entries()) saveEntry(data, 'aurora', 'lia', 'producao', {
      kind: 'expense', description: 'Despesa ' + (index + 1), receiverIdQuery: 'Fornecedor fictício ' + index,
      costDestination: 'PIX-FICTICIO-' + index, costDestinationType: 'pix', amount,
    });
    const record = data.production.aurora;
    record.delivery = { cost: '104588', by: 'lia', at: '2026-12-03T12:00:00Z', entries: structuredClone(record.entries), unknown: 0 };
    const priorDelivery = structuredClone(record.delivery);
    const packet = data.deals.find(deal => deal.id === 'acordo-brisa');
    packet.installments = [{ id: 'global', amount: packet.total }];
    const other = packet.shows.at(-1);
    other.confirmedWith = 'outro-fato-separado';
    await page.evaluate(({ storage, data }) => localStorage.setItem(storage, JSON.stringify(data)), { storage, data });
    await page.reload();
    await role(page, 'finance');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    matchMoney(await page.locator('.composition').innerText(), '1.045,88');
    await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
    for (let i = 0; i < 6; i++) {
      const mark = page.getByRole('button', { name: 'Marcar pago', exact: true }).first();
      await mark.tap();
      await page.locator('.flash').getByText('Pagamento registrado.', { exact: true }).waitFor();
    }
    const paidData = await snapshot(page);
    assert.equal(paidData.production.aurora.entries.reduce((total, entry) => total + entry.payments[0].amount, 0), 104588);
    assert.deepEqual(paidData.production.aurora.delivery, priorDelivery);
    assert.equal(await page.getByRole('button', { name: 'Marcar pago', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Recebimentos', exact: true }).tap();
    assert.equal(await page.getByRole('button', { name: 'Marcar recebido' }).count(), 0);
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).tap();
    let form = operation(activeDialog(page), 'signal-review');
    await form.getByLabel('Parcela (opcional)', { exact: true }).selectOption('first');
    await submit(page, form, 'Confirmar recebimento do sinal', 'Conferência do sinal registrada.');
    await page.getByRole('button', { name: 'Marcar recebido', exact: true }).first().tap();
    await page.locator('.flash').getByText('Recebimento registrado.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Marcar recebido', exact: true }).tap();
    await page.locator('.flash').getByText('Recebimento registrado.', { exact: true }).waitFor();
    const account = (await snapshot(page)).deals.find(deal => deal.id === festival.id);
    assert.deepEqual(account.receipts.map(row => row.amount), [200000, 300000, 750000]);
    assert.equal(account.receipts.filter(row => row.signalId === 'aurora-sign').length, 1);
    assert.deepEqual(account.installments, festival.installments);
    assert.equal(await page.getByRole('heading', { name: /fechado/i }).count(), 0);
    await fits(page);
    await goto(page, 'financeiro/pacote-a', packet.shows[0].title);
    await page.getByRole('heading', { name: 'Recebimentos do acordo', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Conferir sinal' }).tap();
    form = operation(activeDialog(page), 'signal-review');
    await form.getByLabel('Parcela (opcional)', { exact: true }).selectOption('global');
    await submit(page, form, 'Confirmar recebimento do sinal', 'Conferência do sinal registrada.');
    const first = await page.locator('.r2-receipt-summary').innerText();
    matchMoney(first, '21.000,00');
    await goto(page, 'financeiro/' + other.id, other.title);
    assert.equal(await page.locator('.r2-receipt-summary').innerText(), first);
    const latest = (await snapshot(page)).deals.find(deal => deal.id === packet.id);
    assert.equal(latest.receipts.length, 1);
    assert.deepEqual(latest.evidence[0].scope, packet.evidence[0].scope);
    assert.equal(latest.shows.find(show => show.id === other.id).confirmedWith, 'outro-fato-separado');
    await fits(page);
  });
});

async function prepare(page, data, key = storage) {
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key, data });
  await page.reload();
}

const openReceipts = page => page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
const signalRow = (page, id) => page.locator(`[data-signal-row="${id}"]`);
const expectedSignal = (page, id, label) => page.locator(`[data-signal-status="${id}"]`).getByText(label, { exact: false }).waitFor();

test('B10 · ADMIN no próprio perfil edita Comercial alheio, lança e complementa pelos dois setores', async () => {
  await session(desktop, async page => {
    const data = seed();
    const { shows: [aurora] } = data.deals.find(deal => deal.id === 'acordo-aurora');
    delete aurora.productionAssignment;
    saveEntry(data, 'amanhecer', 'ivo', 'producao', { kind: 'team', personId: 'lia', requestId: 'original', amount: '150' });
    deliver(data, 'amanhecer', 'ivo');
    await prepare(page, data);
    await role(page, 'admin');
    await goto(page, 'show/amanhecer', 'Palco Amanhecer');
    await page.locator('#edit-identity').click();
    const adminName = page.locator('form[data-form="identity"]');
    await adminName.getByLabel('Nome do evento', { exact: true }).fill('Palco Amanhecer · revisão ADMIN');
    await adminName.getByRole('button', { name: 'Salvar nome do evento' }).click();
    await heading(page, 'Palco Amanhecer · revisão ADMIN').waitFor();
    await goto(page, 'producao/aurora', 'Festival Aurora');
    const team = await openForm(page, 'Adicionar profissional', 'entry');
    await team.getByLabel('Nome do profissional', { exact: true }).fill('Vera Teste');
    await team.getByLabel('Remuneração').fill('150');
    await team.getByLabel('Pix ou dados de recebimento').fill('PIX-ADMIN-VERA');
    await submit(page, team, 'Salvar profissional', 'Lançamento salvo.');
    assert.equal(await page.getByText('Entregar ao Financeiro', { exact: true }).count(), 0);
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    const external = await openForm(page, 'Adicionar despesa', 'entry');
    await external.getByLabel('Descrição da despesa').fill('Despesa eventual de ADMIN');
    await external.getByLabel('Valor da despesa').fill('40');
    await external.getByLabel('Quem deve receber ou ser ressarcido?', { exact: true }).fill('Fornecedor fictício ADMIN');
    await external.getByLabel('Pix ou dados de recebimento').fill('PIX-ADMIN-EVENTUAL');
    await submit(page, external, 'Salvar despesa', 'Lançamento salvo.');
    const vera = costRow(page, 'Vera Teste');
    await menuAction(vera, 'Registrar pagamento parcial');
    const partial = operation(activeDialog(page), 'payment');
    await partial.getByLabel('Valor pago', { exact: true }).fill('50');
    await submit(page, partial, 'Confirmar registro', 'Pagamento registrado.');
    await vera.getByRole('button', { name: 'Marcar pago' }).click();
    await vera.locator('td:nth-child(6)').getByText('Pago', { exact: true }).waitFor();
    await goto(page, 'producao/amanhecer', 'Palco Amanhecer · revisão ADMIN');
    await page.getByText('Entregue por Ivo Luz', { exact: false }).waitFor();
    const nextTeam = await openForm(page, 'Adicionar profissional', 'entry');
    await choose(nextTeam, 'Nome do profissional', 'Vera Teste');
    await nextTeam.getByLabel('Remuneração').fill('80');
    await submit(page, nextTeam, 'Salvar profissional', 'Lançamento salvo.');
    await menuAction(costRow(page, 'Vera Teste'), 'Editar');
    const edit = operation(activeDialog(page), 'entry');
    await edit.getByLabel('Remuneração').fill('90');
    await submit(page, edit, 'Salvar profissional', 'Lançamento salvo.');
    await page.getByRole('button', { name: 'Consultar histórico', exact: true }).click();
    await activeDialog(page).getByText('Custo corrigido após a entrega', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByText('Entregar ao Financeiro', { exact: true }).count(), 0);
    const persisted = await snapshot(page);
    const prior = persisted.deals.find(deal => deal.id === 'acordo-amanhecer');
    assert.equal(prior.owner, 'bruno');
    assert.equal(prior.shows[0].productionAssignment, 'ivo');
    assert.equal(prior.shows[0].history.at(-1).by, 'admin');
    assert.equal(persisted.deals.find(deal => deal.id === 'acordo-aurora').shows[0].productionAssignment, undefined);
    assert.deepEqual(persisted.production.amanhecer.delivery, data.production.amanhecer.delivery);
    assert.equal(persisted.production.amanhecer.entries.at(-1).revisions.at(-1).by, 'admin');
    assert.deepEqual(persisted.production.aurora.entries[0].payments.map(p => [p.by, p.amount, p.destination]),
      [['admin', 5000, 'PIX-ADMIN-VERA'], ['admin', 10000, 'PIX-ADMIN-VERA']]);
  });
});

test('B10 · caminho externo explícito e consulta ADMIN de cancelado em 320 px', async () => {
  await session(narrow, async page => {
    const data = seed();
    const { shows: [cancelled] } = data.deals.find(deal => deal.id === 'acordo-aurora');
    cancelled.phase = 'canceled';
    await prepare(page, data);
    await role(page, 'admin');
    await goto(page, 'producao/serra', 'Encontro da Serra');
    let form = await openForm(page, 'Adicionar despesa', 'entry');
    await form.getByLabel('Descrição da despesa').fill('Custo real de teste da Nine');
    await form.getByLabel('Valor da despesa').fill('45,12');
    await submit(page, form, 'Salvar despesa');
    await form.getByRole('alert').getByText(/responsabilidade da Nine/).waitFor();
    await form.getByLabel('A Nine é responsável por este custo específico.').check();
    await submit(page, form, 'Salvar despesa', 'Lançamento salvo.');
    assert.equal(await page.getByText('Entregar ao Financeiro', { exact: true }).count(), 0);
    assert.equal(await page.getByText('Reaproveitar equipe', { exact: true }).count(), 0);
    await goto(page, 'producao/virada', 'Virada no Mirante');
    form = await openForm(page, 'Concluir prestação', 'delivery');
    await submit(page, form, 'Confirmar entrega', 'Prestação entregue ao Financeiro.');
    await goto(page, 'financeiro/aurora', 'Festival Aurora');
    assert.equal(await page.getByText('Adicionar despesa', { exact: true }).count(), 0);
    await openReceipts(page);
    assert.equal(await page.getByRole('button', { name: 'Outro depósito', exact: true }).count(), 0);
    await goto(page, 'producao/aurora', 'Festival Aurora');
    assert.equal(await page.getByText('Adicionar profissional', { exact: true }).count(), 0);
    await goto(page, 'producao/sessao', 'Sessão Horizonte');
    assert.equal(await page.getByText('Adicionar profissional', { exact: true }).count(), 0);
    const persisted = await snapshot(page);
    assert.equal(persisted.production.serra.entries[0].origin.nineCost, true);
    assert.equal(persisted.production.serra.delivery, null);
    assert.equal(persisted.deals.find(deal => deal.id === 'acordo-serra').shows[0].productionAssignment, 'external');
    assert.equal(persisted.production.virada.delivery.by, 'admin');
    await fits(page);
  });
});

test('B11 · sinal comercial e recepção financeira compartilham conferência, vínculo e correções', async () => {
  await session(mobile, async page => {
    await goto(page, 'show/sessao', 'Sessão Horizonte');
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).tap();
    const signal = page.locator('form[data-form="signal"]');
    await signal.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('500');
    await signal.getByLabel('Data do pagamento', { exact: true }).fill('01/12/2026');
    await signal.getByRole('button', { name: 'Registrar sinal' }).tap();
    await page.locator('[data-signal-status]').getByText('Aguardando conferência', { exact: true }).waitFor();
    const deal = async () => (await snapshot(page)).deals.find(item => item.id === 'acordo-sessao');
    const evidence = (await deal()).evidence[0];
    const id = evidence.id;
    assert.equal(await page.locator('[data-action="signal-check"]').count(), 0);
    await role(page, 'finance');
    await goto(page, 'financeiro/sessao', 'Sessão Horizonte');
    await openReceipts(page);
    await menuAction(signalRow(page, id), 'Não localizado');
    await submit(page, operation(activeDialog(page), 'signal-review'), 'Salvar conferência', 'Conferência do sinal registrada.');
    await expectedSignal(page, id, 'Sinal não localizado');
    await role(page, 'ana');
    await goto(page, 'show/sessao', 'Sessão Horizonte');
    await expectedSignal(page, id, 'Sinal não localizado');
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
    await role(page, 'finance');
    await goto(page, 'financeiro/sessao', 'Sessão Horizonte');
    await openReceipts(page);
    await menuAction(signalRow(page, id), 'Manter em conferência');
    await submit(page, operation(activeDialog(page), 'signal-review'), 'Salvar conferência', 'Conferência do sinal registrada.');
    await expectedSignal(page, id, 'Aguardando conferência');
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).tap();
    let form = operation(activeDialog(page), 'receipt');
    await form.getByLabel('Valor recebido', { exact: true }).fill('480');
    await form.getByLabel('Data do recebimento', { exact: true }).fill('02/12/2026');
    await submit(page, form, 'Salvar recebimento', 'Recebimento registrado.');
    const existing = (await deal()).receipts[0];
    await signalRow(page, id).getByRole('button', { name: 'Conferir sinal' }).tap();
    form = operation(activeDialog(page), 'signal-review');
    await form.getByLabel('Recebimento existente').selectOption(existing.id);
    await submit(page, form, 'Confirmar recebimento do sinal', 'Conferência do sinal registrada.');
    await expectedSignal(page, id, 'Recebimento confirmado');
    assert.equal((await deal()).receipts.length, 1);
    assert.equal(await signalRow(page, id).getByRole('button', { name: 'Conferir sinal' }).count(), 0);
    await role(page, 'ana');
    await goto(page, 'show/sessao', 'Sessão Horizonte');
    await expectedSignal(page, id, 'Recebimento confirmado');
    assert.doesNotMatch(await page.locator('.evidence-list').innerText(), /480,00|sem baixa de caixa/);
    assert.deepEqual((await deal()).evidence[0], evidence);
    await role(page, 'admin');
    await goto(page, 'financeiro/sessao', 'Sessão Horizonte');
    await openReceipts(page);
    const row = page.locator(`[data-receipt="${existing.id}"]`);
    await menuAction(row, 'Corrigir recebimento');
    form = operation(activeDialog(page), 'receipt');
    await form.getByLabel('Valor recebido', { exact: true }).fill('490');
    await form.getByLabel('Data do recebimento', { exact: true }).fill('03/12/2026');
    await form.getByLabel('Motivo da correção').fill('Datas e valores do crédito de teste');
    await submit(page, form, 'Salvar correção', 'Recebimento registrado.');
    assert.equal((await deal()).receipts[0].previous.amount, 48000);
    await menuAction(row, 'Desfazer anotação');
    form = operation(activeDialog(page), 'receipt-undo');
    await form.getByLabel('Motivo', { exact: true }).fill('Crédito fictício atribuído à negociação errada');
    await form.getByRole('checkbox').check();
    await submit(page, form, 'Desfazer apenas a anotação', 'Anotação desfeita. Confira o recebimento.');
    await expectedSignal(page, id, 'Devolvido à conferência');
    await role(page, 'ana');
    await goto(page, 'show/sessao', 'Sessão Horizonte');
    await expectedSignal(page, id, 'Devolvido à conferência');
    assert.equal((await deal()).shows[0].confirmedWith, id);
    await role(page, 'finance');
    await goto(page, 'financeiro/sessao', 'Sessão Horizonte');
    await openReceipts(page);
    await signalRow(page, id).getByRole('button', { name: 'Conferir sinal' }).tap();
    await submit(page, operation(activeDialog(page), 'signal-review'), 'Confirmar recebimento do sinal', 'Conferência do sinal registrada.');
    assert.deepEqual((await deal()).receipts.map(item => [item.amount, Boolean(item.voided)]), [[49000, true], [50000, false]]);
    assert.deepEqual((await deal()).evidence[0], evidence);
  });
});

test('R3 importa a R2 de forma repetível, preserva sinais, pagamentos e prestação e isola o reset', async () => {
  await session(desktop, async page => {
    const previous = seed();
    const source = 'nine-shows-p02-r2-state-v1';
    const deal = previous.deals.find(item => item.id === 'acordo-virada');
    deal.evidence[0].check = 'missing';
    const legacy = previous.deals.find(item => item.id === 'acordo-jardim');
    legacy.evidence[0].check = 'missing';
    saveReceipt(previous, 'virada', 'finance', { requestId: 'r2-fato', amount: '400', date: '2026-12-02' });
    reviewSignal(previous, 'virada', 'finance', { signalId: 'sinal-virada', status: 'confirmed', existingId: 'r2-fato' });
    saveEntry(previous, 'aurora', 'lia', 'producao', { kind: 'expense', requestId: 'r2-custo', amount: '90', description: 'Legado com recibo', receiverId: 'lia', proof: sampleProof });
    savePayment(previous, 'aurora', 'finance', { entryId: 'r2-custo', requestId: 'r2-parcial', amount: '35', date: '2026-12-02', destination: 'PIX-R2-LIA' });
    deliver(previous, 'aurora', 'lia');
    await prepare(page, previous, source);
    for (let pass = 0; pass < 2; pass++) {
      await role(page, 'ana');
      await goto(page, 'show/virada', 'Virada no Mirante');
      await expectedSignal(page, 'sinal-virada', 'Recebimento confirmado');
      await page.reload();
    }
    assert.equal(await snapshot(page), null);
    await role(page, 'admin');
    await goto(page, 'show/jardim', 'Som no Jardim');
    await expectedSignal(page, 'sinal-jardim', 'Sinal não localizado');
    await goto(page, 'producao/aurora', 'Festival Aurora');
    await addExpense(page, 'Complemento R3', '11');
    const state = await snapshot(page);
    assert.deepEqual(state.production.aurora.entries[0], previous.production.aurora.entries[0]);
    assert.deepEqual(state.production.aurora.delivery, previous.production.aurora.delivery);
    assert.deepEqual(state.deals.find(item => item.id === deal.id), deal);
    await page.locator('.profile summary').click();
    await page.getByRole('button', { name: 'Reiniciar dados sintéticos' }).click();
    await activeDialog(page).getByRole('button', { name: 'Reiniciar', exact: true }).click();
    await page.getByText('Cenários sintéticos restaurados.', { exact: true }).first().waitFor();
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), source), previous);
  });
});
