import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { desktop, role, setup } from './browser-support.mjs';
import { HO05_STORAGE, HO05_SCHEMA_VERSION } from '../src/ho05-demo.mjs';

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

const HO05_URL = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const activeDialog = (page) => page.getByRole('dialog').last();

async function openHo05(device = { ...desktop, viewport: { width: 1366, height: 768 } }, actor = 'samyr') {
  const context = await runtime.browser.newContext({ ...device, offline: true, locale: 'pt-BR', acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.url().startsWith('http')) external.push(r.url());
  });
  let base = HO05_URL.href;
  try {
    await page.goto(base);
  } catch (err) {
    assert.match(err.message, /ERR_BLOCKED_BY_ADMINISTRATOR/);
    base = 'http://ho05-guards.invalid/';
    const html = await readFile(HO05_URL, 'utf8');
    await context.route(base, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(base);
  }
  await page.evaluate(([sk, rk, bk, r]) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(rk, r);
  }, [HO05_STORAGE.stateKey, HO05_STORAGE.roleKey, HO05_STORAGE.backupKey, actor]);
  await page.goto(base + '#comercial');
  await page.reload();
  await page.locator('main h1').waitFor();
  return {
    context,
    page,
    base,
    saved: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey),
    close: async () => {
      assert.deepEqual(errors, [], 'Erros de runtime inesperados');
      assert.deepEqual(external.filter((u) => u !== base), [], 'Requisições externas inesperadas');
      await context.close();
    },
  };
}

async function addArtistInNewShow(page, artistName) {
  await page.locator('#new-form [data-action="open-add-artist"]').click();
  const d = activeDialog(page);
  await d.locator('#add-artist-title').waitFor();
  await d.locator('select[name="artist"]').selectOption(artistName);
  await d.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await d.waitFor({ state: 'hidden' });
}

async function settleAllDirectPayments(page) {
  const payBtns = page.locator('[data-action="mark-paid"], [data-action="p03-paid"]');
  let clicks = 0;
  let guard = 30;
  while ((await payBtns.count()) > 0 && guard-- > 0) {
    const before = await payBtns.count();
    await payBtns.first().click();
    clicks++;
    await page.waitForFunction(
      (n) => document.querySelectorAll('[data-action="mark-paid"], [data-action="p03-paid"]').length < n,
      before,
    );
  }
  return clicks;
}

async function closeAndDownloadPdf(page) {
  const closing = page.locator('.closing');
  const btn = closing.getByRole('button', { name: 'Concluir fechamento' });
  await btn.waitFor();
  assert.equal(
    await btn.isEnabled(),
    true,
    'Concluir fechamento deve estar habilitado · ' + (await closing.innerText()).replace(/\s+/g, ' '),
  );
  await btn.click();
  const dlg = activeDialog(page);
  await dlg.getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
  await dlg.waitFor({ state: 'hidden' });
  const pdfBtn = page.getByRole('button', { name: /Demonstrativo PDF|Ver demonstrativo PDF/i }).first();
  await pdfBtn.waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), pdfBtn.click()]);
  const path = await download.path();
  const bytes = await readFile(path);
  assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
  return download.suggestedFilename();
}

async function createMixedAimiAlexia(page, title) {
  await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
  const form = page.locator('#new-form');
  await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
  await addArtistInNewShow(page, 'DJ Alexia');
  await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
  await form.locator('[name="common-title"]').fill(title);
  await form.locator('[name="common-date"]').fill('22/10/2026');
  await form.locator('[name="common-venueId"]').selectOption('ho05-ven-galpao');

  await form.getByLabel('Por apresentação', { exact: true }).check();
  await form.locator('[name="s0-pricingType"]').selectOption('fee');
  await form.locator('[name="s0-fee"]').fill('5000,00');
  await form.locator('[name="s1-pricingType"]').selectOption('fee');
  await form.locator('[name="s1-fee"]').fill('7000,00');

  for (const [idx, val, dt] of [
    [0, '3000,00', '01/10/2026'],
    [1, '3000,00', '10/10/2026'],
    [2, '6000,00', '20/10/2026'],
  ]) {
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(idx).locator('[data-parcel-amount]').fill(val);
    await form.locator('[data-installment]').nth(idx).locator('[name="installmentDate"]').fill(dt);
  }
  await form.getByRole('button', { name: 'Salvar negociação' }).click();
  await page.locator('.detail-body').waitFor();

  // Confirmar pacote com sinal de R$ 3.000,00
  await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
  const sigForm = page.locator('form[data-form="signal"]');
  await sigForm.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
  await sigForm.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('3000,00');
  await sigForm.getByLabel('Data do pagamento', { exact: true }).fill('01/10/2026');
  await sigForm.getByRole('button', { name: 'Registrar sinal' }).click();
  await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();
}

// =========================================================================
// PF-I04 E2E · Upgrade real sem reset a partir de PF-ordinary (0d30cef) e PF-integrated (a9e96c5)
// =========================================================================
for (const [label, commit] of [
  ['PF-ordinary (0d30cef)', '0d30cef1329a1a46f552c6f3bfefa11452d4926f'],
  ['PF-integrated (a9e96c5)', 'a9e96c573a0d85a814a0375fce24fd966082eecf'],
]) {
  test(`PF-I04 E2E · atualização sem reset a partir da versão real ${label} preserva dados, grava backup 1x, é idempotente e fecha novo Show`, async () => {
    const newHtml = await readFile(HO05_URL, 'utf8');
    // PF-I09: nunca passar silenciosamente se git show falhar; validar commit exato e bytes reais lidos.
    const oldHtml = execFileSync('git', ['show', `${commit}:prototype/offline/nine-shows-demo-ho05.html`], {
      encoding: 'utf8',
      maxBuffer: 25 * 1024 * 1024,
    });
    assert.ok(oldHtml.length > 100000, `HTML histórico ${commit} deve conter artefato real (>100KB), obtido ${oldHtml.length}`);
    assert.notEqual(oldHtml, newHtml, `HTML histórico ${commit} deve diferir do novo artefato`);
    console.log(`[PF-I09] Upgrade real carregado de ${commit} (${oldHtml.length} bytes) -> novo (${newHtml.length} bytes)`);

    const origin = `http://ho05-upgrade-${commit.slice(0, 7)}.invalid/`;
    let currentHtml = oldHtml;
    const context = await runtime.browser.newContext({
      ...desktop,
      viewport: { width: 1366, height: 768 },
      offline: true,
      locale: 'pt-BR',
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await context.route(origin, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: currentHtml }));

    try {
      // 1) Abrir versão ANTIGA pela UI real e criar um Show de ensaio nela
      await page.goto(origin);
      await page.evaluate(([rk]) => {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem(rk, 'bruno');
      }, [HO05_STORAGE.roleKey]);
      await page.goto(origin + '#comercial');
      await page.reload();
      await page.locator('main h1').waitFor();

      await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
      const oldForm = page.locator('#new-form');
      await oldForm.locator('[name="s0-artist"]').selectOption('Jhow');
      await oldForm.locator('[name="clientId"]').selectOption('ho05-cli-sul');
      await oldForm.locator('[name="common-title"]').fill('Show Preservado ' + commit.slice(0, 7));
      await oldForm.locator('[name="common-date"]').fill('14/11/2026');
      await oldForm.locator('[name="s0-pricingType"]').selectOption('fee');
      await oldForm.locator('[name="s0-fee"]').fill('2000,00');
      await oldForm.getByRole('button', { name: 'Salvar negociação' }).click();
      await page.locator('.detail-body').waitFor();

      // 2) Trocar para o HTML NOVO na mesma origem SEM limpar localStorage
      currentHtml = newHtml;
      await page.goto(origin + '#comercial');
      await page.reload();
      await page.locator('main h1').waitFor();

      // Verificar Show antigo preservado (negociação de 14/11/2026 < DEMO_DAY 02/12/2026 migra para Expiradas/Histórico conforme S27/ADV16 sem perda), schema atualizado e backup gravado
      await page.locator('button[data-action="commercial-group"][data-group="history"]').click();
      assert.match(await page.locator('main').innerText(), new RegExp('Show Preservado ' + commit.slice(0, 7)));
      const after1 = await page.evaluate(([sk, bk]) => ({
        state: JSON.parse(localStorage.getItem(sk)),
        backup: localStorage.getItem(bk),
      }), [HO05_STORAGE.stateKey, HO05_STORAGE.backupKey]);
      assert.equal(after1.state.ho05SchemaVersion, HO05_SCHEMA_VERSION);
      assert.ok(after1.backup, 'Backup pré-upgrade deve ter sido gravado');
      assert.equal(after1.state.artistProfiles.Jhow.at(-1).defaultHolder, 'nine-organization');
      assert.equal(after1.state.artistProfiles.Jhow.at(-1).defaultFee, '10');

      // 3) Reabrir 2 vezes para provar idempotência (sem duplicação e backup preservado)
      await page.reload();
      await page.locator('main h1').waitFor();
      await page.reload();
      await page.locator('main h1').waitFor();
      const after3 = await page.evaluate(([sk, bk]) => ({
        state: JSON.parse(localStorage.getItem(sk)),
        backup: localStorage.getItem(bk),
      }), [HO05_STORAGE.stateKey, HO05_STORAGE.backupKey]);
      assert.equal(after3.backup, after1.backup, 'Backup não é sobrescrito em reaberturas');
      assert.deepEqual(after3.state.artistProfiles.Jhow, after1.state.artistProfiles.Jhow);

      // 4) Criar um NOVO Show no armazenamento atualizado (sem reset!) e fechar até PDF
      await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
      const newForm = page.locator('#new-form');
      await newForm.locator('[name="s0-artist"]').selectOption('Jhow');
      await newForm.locator('[name="clientId"]').selectOption('ho05-cli-sul');
      await newForm.locator('[name="common-title"]').fill('Show Novo Pós-Upgrade ' + commit.slice(0, 7));
      await newForm.locator('[name="common-date"]').fill('18/11/2026');
      await newForm.locator('[name="s0-pricingType"]').selectOption('fee');
      await newForm.locator('[name="s0-fee"]').fill('2000,00');
      await newForm.locator('[data-action="add-installment"]').click();
      await newForm.locator('[data-installment]').nth(0).locator('[data-parcel-amount]').fill('2000,00');
      await newForm.locator('[data-installment]').nth(0).locator('[name="installmentDate"]').fill('10/11/2026');
      await newForm.getByRole('button', { name: 'Salvar negociação' }).click();
      await page.locator('.detail-body').waitFor();

      await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
      const sf = page.locator('form[data-form="signal"]');
      await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('2000,00');
      await sf.getByLabel('Data do pagamento', { exact: true }).fill('10/11/2026');
      await sf.getByRole('button', { name: 'Registrar sinal' }).click();
      await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

      await page.getByRole('link', { name: 'Abrir Financeiro', exact: true }).click();
      await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
      const sd = activeDialog(page);
      // Nine Shows já pré-selecionada, 1 clique para confirmar
      assert.equal(await sd.locator('input[name="destChoice"][value="nine"]').isChecked(), true);
      await sd.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
      await sd.waitFor({ state: 'hidden' });

      assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);
      await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
      await settleAllDirectPayments(page);
      await closeAndDownloadPdf(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

// =========================================================================
// JORNADA A · Show unitário Jhow (ADMIN + variante vendedor)
// 2.000 · sinal 1.000 + parcela 1.000 · custos 702,30 · Fee 5% (100) · Comissão 10% (200)
// Carreira 997,70 (GP da ZL 99,77 · Jhow 399,08 · Nine Music 498,85) · PDF
// =========================================================================
for (const [variant, sellerRole, expectedSellerName] of [
  ['ADMIN (Bruno Cardoso)', 'bruno', 'Bruno Cardoso'],
  ['Vendedor (Samyr)', 'samyr', 'Samyr'],
]) {
  test(`Jornada A · Show unitário Jhow criado por ${variant} (R$ 2.000 · custos 702,30 · Fee 5% 100 · Comissão 10% 200 · Carreira 997,70 · 0 rituais)`, async () => {
    const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'bruno');
    try {
      const { page } = s;

      // 0) Ajustar taxa de ensaio do perfil do artista Jhow para Fee 5% / Comissão 10% via #artistas (I03)
      await page.getByRole('link', { name: 'Artistas', exact: true }).click();
      await page.getByRole('button', { name: /Jhow/ }).first().click();
      await page.locator('[data-action="r1-profile"][data-section="responsibility"]').click();
      const profDlg = activeDialog(page);
      await profDlg.locator('input[name="defaultFee"]').fill('5');
      await profDlg.locator('input[name="defaultCommission"]').fill('10');
      await profDlg.getByRole('button', { name: 'Salvar', exact: true }).click();
      await profDlg.waitFor({ state: 'hidden' });

      // 1) Criar Show unitário Jhow pela interface real Novo Show
      if (sellerRole !== 'bruno') await role(page, sellerRole);
      await page.getByRole('link', { name: 'Comercial', exact: true }).click();
      await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
      const form = page.locator('#new-form');
      await form.locator('[name="s0-artist"]').selectOption('Jhow');
      await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
      await form.locator('[name="common-title"]').fill('Baile da ZL · Jhow');
      await form.locator('[name="common-date"]').fill('28/10/2026');
      await form.locator('[name="common-venueId"]').selectOption('ho05-ven-galpao');
      await form.locator('[name="s0-time"]').fill('23:00');
      await form.locator('[name="s0-time"]').blur();
      await form.locator('[name="s0-pricingType"]').selectOption('fee');
      await form.locator('[name="s0-fee"]').fill('2000,00');

      await form.locator('[data-action="add-installment"]').click();
      await form.locator('[data-installment]').nth(0).locator('[data-parcel-amount]').fill('1000,00');
      await form.locator('[data-installment]').nth(0).locator('[name="installmentDate"]').fill('10/10/2026');
      await form.locator('[data-action="add-installment"]').click();
      await form.locator('[data-installment]').nth(1).locator('[data-parcel-amount]').fill('1000,00');
      await form.locator('[data-installment]').nth(1).locator('[name="installmentDate"]').fill('25/10/2026');

      await form.getByRole('button', { name: 'Salvar negociação' }).click();
      await page.locator('.detail-body').waitFor();

      // Confirmar por sinal R$ 1.000,00
      await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
      const sf = page.locator('form[data-form="signal"]');
      await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('1000,00');
      await sf.getByLabel('Data do pagamento', { exact: true }).fill('10/10/2026');
      await sf.getByRole('button', { name: 'Registrar sinal' }).click();
      await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

      // 2) Produção (PH): custos exatos = R$ 702,30 (150 + 150 + 150 + 57,98 + 44,32 + 150)
      await role(page, 'ph');
      await page.getByRole('link', { name: 'Produção', exact: true }).click();
      await page.locator('a.p-showrow').filter({ hasText: 'Baile da ZL · Jhow' }).click();
      await page.getByRole('heading', { level: 1, name: 'Baile da ZL · Jhow', exact: true }).waitFor();

      for (const [name, fn, val] of [
        ['PH', 'Produção de palco', '150,00'],
        ['Lourenço', 'Fotografia e vídeo', '150,00'],
        ['Pizza', 'Apoio técnico', '150,00'],
      ]) {
        await page.getByRole('button', { name: 'Adicionar profissional', exact: true }).click();
        const d = activeDialog(page);
        await d.locator('[data-person-query]').fill(name);
        await d.locator('[data-person-matches] button').first().click();
        await d.locator('input[name="description"]').fill(fn);
        await d.locator('input[name="amount"]').fill(val);
        await d.getByRole('button', { name: 'Salvar profissional', exact: true }).click();
        await d.waitFor({ state: 'hidden' });
      }
      for (const [desc, val, rec, pix] of [
        ['Combustível', '57,98', 'Posto ZL', 'POSTOZL-ENSAIO'],
        ['Pedágio', '44,32', 'Concessionária Sul', 'PEDAGIO-ENSAIO'],
        ['Translado equipe', '150,00', 'Translado Ensaio Norte', ''],
      ]) {
        await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
        const d = activeDialog(page);
        await d.locator('input[name="description"]').fill(desc);
        await d.locator('input[name="amount"]').fill(val);
        await d.locator('[data-receiver-query]').fill(rec);
        const matchBtn = d.locator('[data-receiver-matches] button');
        if ((await matchBtn.count()) > 0) await matchBtn.first().click();
        else if (pix) await d.getByLabel('Pix ou dados de recebimento').fill(pix);
        await d.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
        await d.waitFor({ state: 'hidden' });
      }

      // 3) Financeiro (Bruno): confirmar recebimentos com ZERO rituais de titular/termos/motivos
      await role(page, 'bruno');
      await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
      await page.locator('button.listrow').filter({ hasText: 'Baile da ZL · Jhow' }).click();
      await page.getByRole('heading', { level: 1, name: 'Baile da ZL · Jhow', exact: true }).waitFor();

      // Sinal R$ 1.000: destino Nine Shows já pré-selecionado, 1 clique para confirmar
      assert.match(await page.locator('[data-signal-row]').innerText(), /Destino previsto: Nine Shows/);
      await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
      const sigDlg = activeDialog(page);
      assert.equal(await sigDlg.locator('input[name="destChoice"][value="nine"]').isChecked(), true);
      await sigDlg.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
      await sigDlg.waitFor({ state: 'hidden' });

      // Parcela restante R$ 1.000: 1 clique direto (sem modal!)
      await page.locator('[data-action="mark-received"]').click();
      await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

      // ZERO botão de "Conferir onde foi recebido" nem "Condições financeiras"
      assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);
      assert.equal(await page.getByRole('button', { name: /Revisar condições/ }).count(), 0);

      // Validar composição exata: Custos 702,30 · Fee 100,00 · Comissão 200,00 · Carreira 997,70
      const compText = (await page.locator('.composition').innerText()).replace(/\s+/g, ' ');
      assert.match(compText, /R\$\s*997,70/);
      assert.match(compText, /702,30/);
      assert.match(compText, /100,00/);
      assert.match(compText, /200,00/);

      // Validar mesa de pagamentos e valores da carreira (99,77 / 399,08 / 498,85) e vendedor correto
      await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
      const payText = (await page.locator('table').first().innerText()).replace(/\s+/g, ' ');
      assert.match(payText, new RegExp(expectedSellerName + '.*200,00'));
      assert.match(payText, /GP da ZL.*99,77/);
      assert.match(payText, /Jhow.*399,08/);
      assert.match(payText, /Nine Music.*498,85/);

      // Pendências de fechamento agrupadas em linguagem operacional (I06)
      const closingBefore = (await page.locator('.closing').innerText()).replace(/\s+/g, ' ');
      assert.match(closingBefore, /Ainda existem \d+ pagamentos pendentes/);
      assert.doesNotMatch(closingBefore, /prévia, direito e fatos/);

      // Dar baixa direta em cada pagamento (6 custos + Fee + Comissão + 3 carreira = 11 cliques)
      const payClicks = await settleAllDirectPayments(page);
      assert.equal(payClicks, 11, 'Exatamente 1 ação por pagamento apto (6 custos + Fee + Comissão + 3 carreira)');

      // Fechamento + PDF em 1 ação
      const pdfName = await closeAndDownloadPdf(page);
      assert.match(pdfName, /\.pdf$/i);
    } finally {
      await s.close();
    }
  });
}

// =========================================================================
// JORNADA B · Pacote misto Aimi (5.000) + Alexia (7.000) = 12.000 (3.000 / 3.000 / 6.000)
// Variantes: B1 Direto+Dividido+I07 · B2 Tudo na Nine (trânsito) · B3 Destino desconhecido + lote
// =========================================================================
test('Jornada B1 + I07 · Pacote misto Aimi 5.000 / Alexia 7.000 (direto + dividido 2.000/1.000 + externa 6.000 -> fecha Aimi sem Alexia; I07 mínimo e Artistas)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;
    await createMixedAimiAlexia(page, 'Noite Mista B1');

    // I07: abrir ficha comercial da DJ Alexia (7.000 < mínimo 8.000) -> aviso deve estar dentro de .deal-panel (Negociação), não em .r1-settings
    await page.locator('.siblings a', { hasText: 'DJ Alexia' }).click();
    await page.getByRole('heading', { level: 1, name: 'DJ Alexia' }).waitFor();
    await page.locator('.deal-panel').waitFor();
    const dealPanelText = (await page.locator('.deal-panel').innerText()).replace(/\s+/g, ' ');
    assert.match(dealPanelText, /7\.000,00.*abaixo do mínimo.*8\.000,00/);
    const footerSettings = page.locator('.r1-settings');
    if ((await footerSettings.count()) > 0) {
      assert.doesNotMatch(await footerSettings.innerText(), /abaixo do mínimo/);
    }

    // I07: em Artistas -> DJ Aimi, pacote já precificado NÃO exibe botão proeminente "Atribuir preço"
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Artistas', exact: true }).click();
    await page.getByRole('button', { name: /DJ Aimi/ }).first().click();
    const aimiRow = page.locator('.panel .item').filter({ hasText: 'Noite Mista B1' });
    await aimiRow.waitFor();
    assert.equal(await aimiRow.getByRole('button', { name: 'Atribuir preço', exact: true }).count(), 0);

    // Abrir Financeiro da DJ Aimi
    await aimiRow.getByRole('button', { name: /Ficha financeira/ }).click();
    await page.getByRole('heading', { level: 1, name: 'Noite Mista B1', exact: true }).waitFor();

    // Parcela 1 (Sinal R$ 3.000): Nine NÃO vem pré-selecionada em pacote misto -> escolher "Na Nine Shows"
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    const sigDlg = activeDialog(page);
    assert.equal(await sigDlg.locator('input[name="destChoice"][value="nine"]').isChecked(), false, 'Não pré-selecionar Nine em pacote misto');
    await sigDlg.locator('input[name="destChoice"][value="nine"]').check();
    await sigDlg.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await sigDlg.waitFor({ state: 'hidden' });

    // Parcela 2 (R$ 3.000): Dividido entre as equipes (2.000 Nine + 1.000 externa)
    await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).first().click();
    const p2Dlg = activeDialog(page);
    await p2Dlg.locator('input[name="destChoice"][value="split"]').check();
    await p2Dlg.locator('input[name="splitNine"]').fill('2000,00');
    await p2Dlg.locator('input[name="splitExternal"]').fill('1000,00');
    await p2Dlg.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await p2Dlg.waitFor({ state: 'hidden' });

    // Parcela 3 (R$ 6.000): Na equipe externa (DJ Alexia)
    await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).first().click();
    const p3Dlg = activeDialog(page);
    await p3Dlg.locator('input[name="destChoice"][value="external"]').check();
    await p3Dlg.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await p3Dlg.waitFor({ state: 'hidden' });

    // Conferir totais: Comercial 12.000 (saldo 0) · Recebido na Nine 5.000 · Recebido pela equipe externa 7.000 · zero duplicidade
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    const summaryText = (await page.locator('.r2-receipt-summary').innerText()).replace(/\s+/g, ' ');
    assert.match(summaryText, /Contratado no acordo R\$ 12\.000,00 · Recebido do contratante R\$ 12\.000,00/);
    assert.match(summaryText, /Recebido na Nine: R\$ 5\.000,00/);
    assert.match(summaryText, /Recebido pela equipe externa: R\$ 7\.000,00/);
    assert.doesNotMatch(summaryText, /A confirmar:/);

    // Fechar DJ Aimi + PDF sem exigir fechamento da DJ Alexia
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await settleAllDirectPayments(page);
    await closeAndDownloadPdf(page);
  } finally {
    await s.close();
  }
});

test('Jornada B2 · Pacote misto com entrada integral R$ 12.000 na Nine segrega R$ 7.000 de terceiros em trânsito sem inflar receita da Aimi', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;
    await createMixedAimiAlexia(page, 'Noite Mista Trânsito B2');

    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Noite Mista Trânsito B2' }).filter({ hasText: 'DJ Aimi' }).click();

    // Confirmar sinal 3.000 + parcela 2 3.000 + parcela 3 6.000 todos na Nine Shows
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    let d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="nine"]').check();
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).first().click();
      d = activeDialog(page);
      await d.locator('input[name="destChoice"][value="nine"]').check();
      await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }

    const seg = (await page.locator('[data-cash-segregation]').innerText()).replace(/\s+/g, ' ');
    assert.match(seg, /Recebido na Nine: R\$ 12\.000,00/);
    const transit = (await page.locator('[data-external-transit]').innerText()).replace(/\s+/g, ' ');
    assert.match(transit, /Valor de terceiros em trânsito no caixa Nine: R\$ 7\.000,00/);
    // Card de Recebido da Aimi permanece R$ 5.000,00 (não infla para 12.000!)
    const aimiReceivedCard = (await page.locator('.summary .metric').nth(1).innerText()).replace(/\s+/g, ' ');
    assert.match(aimiReceivedCard, /R\$ 5\.000,00/);
  } finally {
    await s.close();
  }
});

test('Jornada B3 · Destino desconhecido ("Ainda não sei") não conta no caixa Nine e resolve em conferência agrupada única', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;
    await createMixedAimiAlexia(page, 'Noite Mista Pendente B3');

    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Noite Mista Pendente B3' }).filter({ hasText: 'DJ Aimi' }).click();

    // Confirmar sinal 3.000 e parcela 2 3.000 como "Ainda não sei"
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    let d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="unknown"]').check();
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).first().click();
    d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="unknown"]').check();
    await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // Caixa Nine = R$ 0,00 · A confirmar = R$ 6.000,00
    const segBefore = (await page.locator('[data-cash-segregation]').innerText()).replace(/\s+/g, ' ');
    assert.match(segBefore, /Recebido na Nine: R\$ 0,00/);
    assert.match(segBefore, /A confirmar: R\$ 6\.000,00/);

    // Fechamento agrupa causa operacional única
    const closingText = (await page.locator('.closing').innerText()).replace(/\s+/g, ' ');
    assert.match(closingText, /Confirme onde o dinheiro entrou/);

    // Conferência agrupada em 1 modal (sem exigir motivo)
    await page.getByRole('button', { name: 'Confirmar onde foram recebidos', exact: true }).first().click();
    d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="external"]').check();
    await d.getByRole('button', { name: 'Confirmar destino dos selecionados', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    const segAfter = (await page.locator('[data-cash-segregation]').innerText()).replace(/\s+/g, ' ');
    assert.match(segAfter, /Recebido pela equipe externa: R\$ 6\.000,00/);
    assert.doesNotMatch(segAfter, /A confirmar:/);
  } finally {
    await s.close();
  }
});

// =========================================================================
// JORNADA C · Integridade I01 (sinal 700 em 500/1.000) e I03 (10% -> 20% sem retroagir)
// =========================================================================
test('Jornada C · I01 sinal R$ 700 em plano 500/1.000 gera baixa ordinária de R$ 800 e I03 mudança 10%->20% não altera Show já confirmado', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'bruno');
  try {
    const { page } = s;

    // 1) Criar Show Jhow R$ 1.500 (parcelas 500 + 1.000) e confirmar com sinal de R$ 700 (I01 + I03 baseline 10%)
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    let form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Jhow');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await form.locator('[name="common-title"]').fill('Jhow I01-I03 Antigo');
    await form.locator('[name="common-date"]').fill('12/11/2026');
    await form.locator('[name="s0-pricingType"]').selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('1500,00');
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(0).locator('[data-parcel-amount]').fill('500,00');
    await form.locator('[data-installment]').nth(0).locator('[name="installmentDate"]').fill('01/11/2026');
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(1).locator('[data-parcel-amount]').fill('1000,00');
    await form.locator('[data-installment]').nth(1).locator('[name="installmentDate"]').fill('10/11/2026');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    let sf = page.locator('form[data-form="signal"]');
    await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('700,00');
    await sf.getByLabel('Data do pagamento', { exact: true }).fill('01/11/2026');
    await sf.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    // Confirmar sinal de 700 -> parcela 2 deve ter saldo 800,00 e baixa ordinária quita exatamente 1.500,00
    await page.getByRole('link', { name: 'Abrir Financeiro', exact: true }).click();
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    const sd = activeDialog(page);
    await sd.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await sd.waitFor({ state: 'hidden' });

    const p2Row = page.locator('.r2-installment').filter({ hasText: 'Parcela 2' });
    assert.match(await p2Row.innerText(), /800,00/);
    await p2Row.locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    assert.match(await page.locator('.r2-receipt-summary').innerText(), /Recebido do contratante R\$\s*1\.500,00/);

    // 2) I03: alterar Fee padrão de Jhow de 10% para 20% em Artistas
    await page.getByRole('link', { name: 'Artistas', exact: true }).click();
    await page.getByRole('button', { name: /Jhow/ }).first().click();
    await page.locator('[data-action="r1-profile"][data-section="responsibility"]').click();
    const profDlg = activeDialog(page);
    await profDlg.locator('input[name="defaultFee"]').fill('20');
    await profDlg.getByRole('button', { name: 'Salvar', exact: true }).click();
    await profDlg.waitFor({ state: 'hidden' });

    // Show antigo continua com Fee 10% (R$ 150,00), NÃO virou 20% (R$ 300,00)
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Jhow I01-I03 Antigo' }).click();
    assert.match((await page.locator('.composition').innerText()).replace(/\s+/g, ' '), /Fee.*150,00/);

    // Show novo criado depois da mudança herda 20% (R$ 400,00 sobre R$ 2.000,00)
    await page.getByRole('link', { name: 'Comercial', exact: true }).click();
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Jhow');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await form.locator('[name="common-title"]').fill('Jhow I03 Novo 20pct');
    await form.locator('[name="common-date"]').fill('20/11/2026');
    await form.locator('[name="s0-pricingType"]').selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('2000,00');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    sf = page.locator('form[data-form="signal"]');
    await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('500,00');
    await sf.getByLabel('Data do pagamento', { exact: true }).fill('15/11/2026');
    await sf.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    await page.getByRole('link', { name: 'Abrir Financeiro', exact: true }).click();
    assert.match((await page.locator('.composition').innerText()).replace(/\s+/g, ' '), /Fee.*400,00/);
  } finally {
    await s.close();
  }
});
