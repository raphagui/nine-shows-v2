import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { desktop, role, setup, openOfflineHtml } from './browser-support.mjs';
import { HO05_STORAGE } from '../src/ho05-demo.mjs';

const HO05_URL = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const V3_COMMIT = '0cb8ccd1599577480ecc91ab6ff4aaa25e5d2ff7';
const V4_BASE_COMMIT = 'e5e88dee23b77577ec5cbd35881fedfea44c3bed';

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

const activeDialog = (page) => page.getByRole('dialog').last();
const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex').toUpperCase();

test('A3 R03 · Upgrade real a partir do HTML HO05 v3 publicado em 0cb8ccd1 -> novo v4 sem reset (Show novo, aberto/fechado, pagamento, PDF, backup e idempotência)', async () => {
  const newHtml = await readFile(HO05_URL, 'utf8');
  const v3Html = execFileSync('git', ['show', `${V3_COMMIT}:prototype/offline/nine-shows-demo-ho05.html`], {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
  assert.ok(v3Html.length > 500000, `HTML v3 real (0cb8ccd1) deve ter >500KB, lido ${v3Html.length}`);
  assert.notEqual(v3Html, newHtml);
  console.log(`[R03] v3 (${V3_COMMIT.slice(0, 7)}): ${v3Html.length} bytes SHA256=${sha256(v3Html)}`);
  console.log(`[R03] new v4: ${newHtml.length} bytes SHA256=${sha256(newHtml)}`);

  const origin = 'http://ho05-r03-real-v3-upgrade.invalid/';
  let currentHtml = v3Html;
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR', acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await context.route('**/*', (route) => {
    if (route.request().url().startsWith(origin)) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: currentHtml });
    }
    return route.abort();
  });

  try {
    // 1) Abrir HTML v3 REAL publicado em 0cb8ccd1 e operar nele!
    await page.goto(origin);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.locator('main h1').waitFor();

    // Criar um NOVO Show na v3 (DJ Aimi) — dispara a gravação real do schema v3 no localStorage!
    await role(page, 'bruno');
    await page.goto(origin + '#novo/2026-12-27');
    const newForm = page.locator('#new-form');
    await newForm.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await newForm.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await newForm.locator('[name="common-title"]').fill('Show Criado na V3 Real');
    await newForm.locator('[name="s0-pricingType"]').selectOption('fee');
    await newForm.locator('[name="s0-fee"]').fill('3000,00');
    await page.locator('.save-options summary').click();
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    await page.getByRole('heading', { level: 1, name: 'DJ Aimi' }).waitFor();
    const v3NewShowId = new URL(page.url()).hash.split('/')[1];
    assert.ok(v3NewShowId);
    await activeDialog(page).getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await activeDialog(page).getByRole('button', { name: 'Vincular contrato' }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // Confirmar versão v3 efetiva gravada pelo próprio artefato 0cb8ccd1
    const v3Initial = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    assert.equal(v3Initial.ho05SchemaVersion, 3, 'Artefato 0cb8ccd1 deve gravar schema v3');
    assert.equal(v3Initial.teams, undefined, 'v3 ainda não possui state.teams');

    // Registrar recebimento parcial R$ 1.000 no Show novo na v3
    await page.goto(origin + '#financeiro/' + v3NewShowId);
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    let dlg = activeDialog(page);
    await dlg.locator('input[name="amount"]').fill('1000,00');
    await dlg.locator('input[name="date"]').fill('10/12/2026');
    await dlg.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await dlg.waitFor({ state: 'hidden' });

    // Fechar integralmente DJ Keevin (ho05-keevin-centavos) na v3 até PDF!
    await page.goto(origin + '#financeiro/ho05-keevin-centavos');
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    dlg = activeDialog(page);
    await dlg.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await dlg.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const payBtns = page.locator('[data-action="p03-paid"]');
    const cnt = await payBtns.count();
    assert.equal(cnt, 2);
    for (let i = cnt; i > 0; i--) {
      await payBtns.first().click();
      await page.waitForFunction((n) => document.querySelectorAll('[data-action="p03-paid"]').length < n, i);
    }
    await page.getByRole('button', { name: 'Concluir fechamento', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    const [v3PdfDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Demonstrativo PDF|Ver demonstrativo PDF/i }).first().click(),
    ]);
    const v3PdfBytes = await readFile(await v3PdfDl.path());
    assert.equal(v3PdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

    const beforeUpgrade = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const v3CloseId = beforeUpgrade.deals.find((d) => d.id === 'ho05-deal-keevin').shows[0].closures[0].id;

    // 2) Trocar para o NOVO HTML v4 NA MESMA ORIGEM sem limpar localStorage!
    // Usar URL com query ou reload() real para garantir requisição HTTP ao novo documento HTML (não só hashchange).
    currentHtml = newHtml;
    await page.goto(origin + '?v=4#inicio');
    await page.getByRole('heading', { level: 1, name: /Olá,/i }).waitFor();

    const upgraded1 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const backup1 = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.backupKey);
    assert.equal(upgraded1.ho05SchemaVersion, 4, 'Deve atualizar automaticamente v3 -> v4');
    assert.ok(backup1, 'Backup pré-upgrade deve ser gravado');
    assert.ok(upgraded1.teams.some((t) => t.id === 'team-alexia'));
    assert.equal(upgraded1.people.find((p) => p.id === 'matheus').links[0].active, false);

    // Show fechado na v3 preservado 100% intacto com mesmo ID e PDF rebaixável!
    const upKeevin = upgraded1.deals.find((d) => d.id === 'ho05-deal-keevin').shows[0];
    assert.equal(upKeevin.closures.length, 1);
    assert.equal(upKeevin.closures[0].id, v3CloseId);
    assert.equal(upKeevin.financialReview ?? null, null);
    await page.goto(origin + '#financeiro/ho05-keevin-centavos');
    await page.getByText('Fechado', { exact: true }).first().waitFor();
    const [v4PdfDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Demonstrativo PDF|Ver demonstrativo PDF/i }).first().click(),
    ]);
    assert.equal((await readFile(await v4PdfDl.path())).subarray(0, 5).toString('ascii'), '%PDF-');

    // Show novo criado na v3 preservado com recebimento R$ 1.000!
    await page.goto(origin + '#financeiro/' + v3NewShowId);
    assert.match(await page.locator('main').innerText(), /Show Criado na V3 Real/);
    assert.match(await page.locator('main').innerText(), /1\.000,00/);

    // 3) Reabertura idempotente: recarregar não altera backup nem regrava dados
    await page.reload();
    await page.locator('main h1').waitFor();
    const backup2 = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.backupKey);
    assert.equal(backup2, backup1, 'Backup não pode ser sobrescrito na reabertura idempotente');

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('A3 R03 · Reabertura idempotente a partir do HTML v4 publicado em e5e88de sem perda de dados', async () => {
  const newHtml = await readFile(HO05_URL, 'utf8');
  const v4BaseHtml = execFileSync('git', ['show', `${V4_BASE_COMMIT}:prototype/offline/nine-shows-demo-ho05.html`], {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
  assert.ok(v4BaseHtml.length > 500000);
  const origin = 'http://ho05-r03-v4-base.invalid/';
  let currentHtml = v4BaseHtml;
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await context.route('**/*', (route) => {
    if (route.request().url().startsWith(origin)) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: currentHtml });
    }
    return route.abort();
  });
  try {
    await page.goto(origin);
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();
    // Executar uma ação real no artefato v4 (e5e88de) para persistir no localStorage
    await page.goto(origin + '#financeiro/ho05-keevin-centavos');
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    let d = activeDialog(page);
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    const stateBefore = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
    assert.ok(stateBefore, 'Artefato v4 base (e5e88de) deve persistir estado após mutação');
    assert.equal(JSON.parse(stateBefore).ho05SchemaVersion, 4);

    currentHtml = newHtml;
    await page.goto(origin + '?v=4new#inicio');
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();
    const stateAfter = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    assert.equal(stateAfter.ho05SchemaVersion, 4);
    assert.equal(stateAfter.deals.length, JSON.parse(stateBefore).deals.length);
    await page.goto(origin + '#financeiro/ho05-keevin-centavos');
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('A4 H07 · UI real: novo Show Aimi 5.000 (4.000 cachê / 1.000 logística), custos 2.692,56, ZERO Definir tipo, carreira 1.507,44 (904,46/602,98) até PDF', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR', acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOfflineHtml(page, HO05_URL);
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();
    await page.locator('[data-ux3-new-show]').click();
    const form = page.locator('#new-form');
    const initArtist = form.locator('[data-initial-artist]');
    if (await initArtist.count()) await initArtist.selectOption('DJ Aimi');
    else await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await form.locator('[name="clientId"]').selectOption({ index: 1 });
    await form.locator('[name="common-title"]').fill('Show Aimi H07 5k');
    await form.locator('[name="common-date"]').fill('28/12/2026');
    await form.locator('[name="s0-pricingType"]').selectOption('breakdown');
    await form.locator('[name="s0-fee"]').fill('4000,00');
    await form.locator('[name="s0-logistics"]').fill('1000,00');
    await page.locator('.save-options summary').click();
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    await page.getByRole('heading', { level: 1, name: 'DJ Aimi' }).waitFor();
    const showId = new URL(page.url()).hash.split('/')[1];
    await activeDialog(page).getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await activeDialog(page).getByRole('button', { name: 'Vincular contrato' }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // Recebimentos 2.000 + 3.000
    await openOfflineHtml(page, HO05_URL, '#financeiro/' + showId);
    for (const [val, dt] of [['2000,00', '10/12/2026'], ['3000,00', '12/12/2026']]) {
      await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
      const d = activeDialog(page);
      await d.locator('input[name="amount"]').fill(val);
      await d.locator('input[name="date"]').fill(dt);
      await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    // Lançar 4 custos somando R$ 2.692,56 (200 + 150 + 89,44 + 2.253,12) — verificar ZERO dropdown Finalidade/Contratante!
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    for (const [desc, val, rec, pix] of [
      ['Produção', '200,00', 'Pizza', ''],
      ['Mídia', '150,00', 'Lourenço', ''],
      ['Alimentação', '89,44', 'Fornecedor A', 'PIX-ALIM-H07'],
      ['Aéreo e hotel', '2253,12', 'Agência Viagem H07', 'PIX-VIAGEM-H07'],
    ]) {
      await page.getByRole('button', { name: '+ Despesa', exact: true }).click();
      const d = activeDialog(page);
      assert.equal(await d.locator('select[name="costCategory"]').count(), 0, 'H07: sem dropdown Finalidade no Show');
      assert.doesNotMatch(await d.innerText(), /Pago diretamente pelo contratante/);
      await d.locator('input[name="description"]').fill(desc);
      await d.locator('input[name="amount"]').fill(val);
      await d.locator('[data-receiver-query]').fill(rec);
      const matchBtn = d.locator('[data-receiver-matches] button');
      if ((await matchBtn.count()) > 0) await matchBtn.first().click();
      else await d.getByLabel('Pix ou dados de recebimento').fill(pix);
      await d.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }

    // ZERO botão "Definir tipo" em toda a ficha!
    assert.equal(await page.getByRole('button', { name: /Definir tipo/ }).count(), 0, 'H07: ZERO Definir tipo');
    const mainText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(mainText, /1\.507,44/, 'Carreira exata R$ 1.507,44');
    assert.match(mainText, /904,46/, 'Artista 60% = R$ 904,46');
    assert.match(mainText, /400,00/, 'Fee e Comissão R$ 400,00');

    // Cadastrar Pix contextual se algum credor (ex.: Guilherme vendedor) estiver sem Pix cadastrado
    while ((await page.getByRole('button', { name: 'Cadastrar Pix', exact: true }).count()) > 0) {
      await page.getByRole('button', { name: 'Cadastrar Pix', exact: true }).first().click();
      const d = activeDialog(page);
      await d.locator('input[name="destination"]').fill('PIX-CREDOR-H07');
      await d.getByRole('button', { name: /Salvar Pix|Salvar/ }).first().click();
      await d.waitFor({ state: 'hidden' });
    }

    // Quitar todos os pagamentos e fechar até PDF
    const payBtns = page.locator('[data-action="mark-paid"], [data-action="p03-paid"]');
    let guard = 20;
    while ((await payBtns.count()) > 0 && guard-- > 0) {
      const before = await payBtns.count();
      await payBtns.first().click();
      await page.waitForFunction(
        (n) => document.querySelectorAll('[data-action="mark-paid"], [data-action="p03-paid"]').length < n,
        before,
      );
    }
    const closeBtn = page.getByRole('button', { name: 'Concluir fechamento', exact: true });
    assert.equal(
      await closeBtn.isEnabled(),
      true,
      'Concluir fechamento deve habilitar após pagar tudo · ' + (await page.locator('.closing').innerText()).replace(/\s+/g, ' '),
    );
    await closeBtn.click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Demonstrativo PDF|Ver demonstrativo PDF/i }).first().click(),
    ]);
    assert.equal((await readFile(await dl.path())).subarray(0, 5).toString('ascii'), '%PDF-');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('A5 H08 · UI real: pacote misto 20k (Jhow 5k / Alexia 15k) após corrigir 5k Externa->Nine NÃO pede repasses cruzados 5k/5k', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOfflineHtml(page, HO05_URL, '#novo/2026-12-29');
    const form = page.locator('#new-form');
    const initArtist = form.locator('[data-initial-artist]');
    if (await initArtist.count()) await initArtist.selectOption('Jhow');
    else await form.locator('[name="s0-artist"]').selectOption('Jhow');
    await form.locator('[data-action="open-add-artist"]').click();
    let addDlg = activeDialog(page);
    await addDlg.locator('[name="artist"]').selectOption('DJ Alexia');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'hidden' });
    await form.locator('[name="clientId"]').selectOption({ index: 1 });
    await form.locator('[name="common-title"]').fill('Pacote H08 UI 20k');
    await form.locator('[name="total"]').fill('20000,00');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    const jhowId = new URL(page.url()).hash.split('/')[1];

    // Confirmar pacote com sinal de 5k
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    const sigForm = page.locator('form[data-form="signal"]');
    await sigForm.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
    await sigForm.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('5000,00');
    await sigForm.getByLabel('Data do pagamento', { exact: true }).fill('01/12/2026');
    await sigForm.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    // No Financeiro: confirmar 5k inicialmente como EXTERNO + 15k como EXTERNO -> definir preços 5k / 15k
    await openOfflineHtml(page, HO05_URL, '#financeiro/' + jhowId);
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    let d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="external"]').check();
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('15000,00');
    await d.locator('input[name="date"]').fill('05/12/2026');
    await d.locator('input[name="destChoice"][value="external"]').check();
    await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Definir valores dos Shows', exact: true }).first().click();
    d = activeDialog(page);
    await d.locator('input[name^="value-"]').nth(0).fill('5000,00');
    await d.locator('input[name^="value-"]').nth(1).fill('15000,00');
    await d.getByRole('button', { name: 'Salvar valores', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    await page.locator('[data-team-transfers]').waitFor();

    // Corrigir o destino do depósito de R$ 5.000 de Externa -> Nine Shows!
    const rec5Row = page.locator('[data-receipt]').filter({ hasText: '5.000,00' }).first();
    await rec5Row.getByRole('button', { name: /Mais ações/ }).click();
    await page.getByRole('menuitem', { name: 'Conferir onde foi recebido' }).click();
    d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="nine"]').check();
    await d.locator('input[name="reason"]').fill('Valor de R$ 5.000 entrou na Nine Shows');
    await d.getByRole('button', { name: 'Confirmar origem', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // Confirmar: Nine 5k, Externa 15k -> ZERO repasses cruzados!
    const cashSeg = await page.locator('[data-cash-segregation]').innerText();
    assert.match(cashSeg, /Recebido na Nine: R\$\s*5\.000,00/);
    assert.match(cashSeg, /Recebido pela equipe externa: R\$\s*15\.000,00/);
    assert.equal(await page.locator('[data-team-transfers] [data-command="team-transfer"]').count(), 0, 'H08: ZERO botão de repasse cruzado quando Nine=5k e Externa=15k');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
