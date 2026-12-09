import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { desktop, mobile, role, setup } from './browser-support.mjs';
import { HO05_STORAGE } from '../src/ho05-demo.mjs';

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
    base = 'http://ho05-integrated.invalid/';
    const html = await readFile(HO05_URL, 'utf8');
    await context.route(base, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(base);
  }
  await page.evaluate(([sk, rk, r]) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(rk, r);
  }, [HO05_STORAGE.stateKey, HO05_STORAGE.roleKey, actor]);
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
      assert.deepEqual(external.filter((u) => u !== base), [], 'Requisições externas inesperadas no HTML offline');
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
  let guard = 30;
  while ((await payBtns.count()) > 0 && guard-- > 0) {
    const before = await payBtns.count();
    await payBtns.first().click();
    await page.waitForFunction(
      (n) => document.querySelectorAll('[data-action="mark-paid"], [data-action="p03-paid"]').length < n,
      before,
    );
  }
}

async function closeAndDownloadPdf(page) {
  const closing = page.locator('.closing');
  const btn = closing.getByRole('button', { name: 'Concluir fechamento' });
  await btn.waitFor();
  const enabled = await btn.isEnabled();
  assert.equal(enabled, true, 'Concluir fechamento deve estar habilitado · ' + (await closing.innerText()).replace(/\s+/g, ' '));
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

test('J1 · Show unitário Nine criado pela UI (DJ Keevin · R$ 1.500 · sinal 500 + parcela 1.000 · custos 603,26 · 5%/5% · carreira 746,74 -> 373,37 · fechamento + PDF)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;

    // 1) Comercial: criar Show unitário pela interface real Novo Show (ZERO saveTerms / state injection)
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('DJ Keevin');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await form.locator('[name="common-title"]').fill('Festa da Faculdade · Keevin');
    await form.locator('[name="common-date"]').fill('25/08/2026');
    await form.locator('[name="common-venueId"]').selectOption('ho05-ven-lapa');
    await form.locator('[name="s0-time"]').fill('22:00');
    await form.locator('[name="s0-time"]').blur();
    await form.locator('[name="s0-pricingType"]').selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('1500,00');

    // Parcelas: 500,00 e 1.000,00
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(0).locator('[data-parcel-amount]').fill('500,00');
    await form.locator('[data-installment]').nth(0).locator('[name="installmentDate"]').fill('05/08/2026');
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(1).locator('[data-parcel-amount]').fill('1000,00');
    await form.locator('[data-installment]').nth(1).locator('[name="installmentDate"]').fill('20/08/2026');

    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    // Informar sinal R$ 500,00 no Comercial -> confirma o Show naturalmente
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    const sigForm = page.locator('form[data-form="signal"]');
    await sigForm.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('500,00');
    await sigForm.getByLabel('Data do pagamento', { exact: true }).fill('05/08/2026');
    await sigForm.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    // 2) Produção (Fabio): adicionar equipe e despesas = R$ 603,26 (150 + 200 + 150 + 46,98 + 56,28)
    await role(page, 'fabio');
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await page.locator('a.p-showrow').filter({ hasText: 'Festa da Faculdade · Keevin' }).click();
    await page.getByRole('heading', { level: 1, name: 'Festa da Faculdade · Keevin', exact: true }).waitFor();

    for (const [name, fn, val] of [
      ['Fabio', 'Produção de palco', '150,00'],
      ['Lourenço', 'Fotografia e vídeo', '200,00'],
    ]) {
      await page.getByRole('button', { name: 'Adicionar profissional', exact: true }).click();
      const d = activeDialog(page);
      await d.getByLabel('Nome do profissional', { exact: true }).fill(name);
      await d.locator('[data-person-matches] button[data-action="person-select"]').filter({ hasText: name }).first().click();
      await d.getByLabel('Função', { exact: true }).fill(fn);
      await d.getByLabel('Remuneração').fill(val);
      await d.getByRole('button', { name: 'Salvar profissional', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }

    for (const [desc, val, rec, pix] of [
      ['Combustível', '150,00', 'Posto Modelo', 'PIX-POSTO-MODELO'],
      ['Pedágio', '46,98', 'Concessionária Sul', 'PIX-PEDAGIO-SUL'],
      ['Alimentação', '56,28', 'Restaurante Praça', 'PIX-REST-PRACA'],
    ]) {
      await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
      const d = activeDialog(page);
      await d.getByLabel('Descrição da despesa', { exact: true }).fill(desc);
      await d.getByLabel('Valor da despesa').fill(val);
      await d.locator('[data-receiver-query]').fill(rec);
      await d.getByLabel('Pix ou dados de recebimento').fill(pix);
      await d.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }

    await page.getByRole('button', { name: 'Entregar ao Financeiro', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // 3) Financeiro (Bruno): confirmar sinal (abate 1ª parcela!) + 1 clique na 2ª parcela
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Festa da Faculdade · Keevin' }).click();
    await page.getByRole('heading', { level: 1, name: 'Festa da Faculdade · Keevin', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    const sigDlg = activeDialog(page);
    assert.ok((await sigDlg.locator('select[name="installmentId"]').inputValue()) !== '', '1ª parcela deve vir pré-selecionada no sinal');
    await sigDlg.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await sigDlg.waitFor({ state: 'hidden' });

    // Apenas 1 parcela restante (R$ 1.000,00) com botão Marcar recebido
    assert.equal(await page.locator('[data-action="mark-received"]').count(), 1);
    await page.locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);

    // 4) Pagamentos: verificar microtexto H06, Logística R$ 0,00 e ZERO "A classificar" (C11)
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const mainTextBefore = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(mainTextBefore, /Registre os valores já pagos ou acertados\./);
    assert.match(mainTextBefore, /Logística R\$ 0,00/);
    assert.equal(await page.locator('.pill.warn', { hasText: 'A classificar' }).count(), 0);
    assert.equal(mainTextBefore.includes('RF-04'), false);

    // Ajustar Fee e Comissão para 5% (ensaio DJ Keevin -> R$ 75,00 cada)
    for (const rowSel of ['tr.line[data-entry="fee:nine-organization"]', 'tr.line[data-entry="commission:ho05-samyr"]']) {
      await page.locator(rowSel).locator('button.pct').click();
      const rd = activeDialog(page);
      await rd.locator('input[name="percent"]').fill('5');
      await rd.getByRole('button', { name: 'Salvar ajuste', exact: true }).click();
      await rd.waitFor({ state: 'hidden' });
    }

    const mainText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(mainText, /603,26/);
    assert.match(mainText, /75,00/);
    assert.match(mainText, /746,74/);
    assert.match(mainText, /373,37/);

    // Quitar todos os custos, Fee próprio, comissão e divisão da carreira + fechar + PDF
    await settleAllDirectPayments(page);
    const pdfName = await closeAndDownloadPdf(page);
    assert.match(pdfName, /^nine-shows-.*\.pdf$/);
  } finally {
    await s.close();
  }
});

test('J2 · Pacote interno+interno global criado pela UI (DJ Aimi + Jhow R$ 10.000 -> definir 1 vez, distribuir, fechar Aimi com pendência em Jhow, depois fechar Jhow + PDFs)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;

    // 1) Comercial: criar pacote global R$ 10.000 com DJ Aimi + Jhow
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await addArtistInNewShow(page, 'Jhow');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-estacao');
    await form.locator('[name="common-title"]').fill('Noite Dupla Integrada');
    await form.locator('[name="common-date"]').fill('12/09/2026');
    await form.locator('[name="common-venueId"]').selectOption('ho05-ven-estacao');
    await form.locator('[name="total"]').fill('10000,00');

    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(0).locator('[data-parcel-amount]').fill('4000,00');
    await form.locator('[data-installment]').nth(0).locator('[name="installmentDate"]').fill('01/09/2026');
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(1).locator('[data-parcel-amount]').fill('6000,00');
    await form.locator('[data-installment]').nth(1).locator('[name="installmentDate"]').fill('10/09/2026');

    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    // Confirmar ambas apresentações via sinal de R$ 4.000,00
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    const sigForm = page.locator('form[data-form="signal"]');
    await sigForm.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
    await sigForm.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('4000,00');
    await sigForm.getByLabel('Data do pagamento', { exact: true }).fill('01/09/2026');
    await sigForm.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    // 2) Produção (PH): adicionar custo pendente exclusivo em Jhow (R$ 300,00)
    await role(page, 'ph');
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await page.locator('a.p-showrow').filter({ hasText: 'Noite Dupla Integrada' }).click();
    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    const dExp = activeDialog(page);
    await dExp.getByLabel('Descrição da despesa', { exact: true }).fill('Hospedagem Jhow');
    await dExp.getByLabel('Valor da despesa').fill('300,00');
    await dExp.locator('[data-receiver-query]').fill('Hotel Centro');
    await dExp.getByLabel('Pix ou dados de recebimento').fill('PIX-HOTEL-CENTRO');
    await dExp.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
    await dExp.waitFor({ state: 'hidden' });

    // 3) Financeiro (Bruno): definir valores individuais 1 única vez (6.000 Aimi + 4.000 Jhow)
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    const aimiRow = page.locator('button.listrow').filter({ hasText: 'Noite Dupla Integrada' }).filter({ hasText: 'DJ Aimi' });
    assert.match(await aimiRow.innerText(), /Definir valor/);
    await aimiRow.click();

    await page.getByRole('button', { name: 'Definir valores dos Shows', exact: true }).first().click();
    const priceDlg = activeDialog(page);
    const priceInputs = priceDlg.locator('input[name^="value-"]');
    await priceInputs.nth(0).fill('6000,00');
    await priceInputs.nth(1).fill('4000,00');
    assert.match(await priceDlg.locator('[data-split-preview]').innerText(), /Distribuição completa/);
    await priceDlg.getByRole('button', { name: 'Salvar valores', exact: true }).click();
    await priceDlg.waitFor({ state: 'hidden' });

    // Confirmar sinal 4.000 + marcar 2ª parcela 6.000 + distribuir recebimentos em 1 clique
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    await page.locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    await page.getByRole('button', { name: 'Distribuir recebimentos', exact: true }).first().click();
    await page.locator('.flash').getByText('Recebimentos distribuídos entre as apresentações.').waitFor();

    // Informar cachê integral de Aimi (R$ 6.000,00) e quitar + fechar Aimi COM Jhow ainda aberto/pendente!
    await page.getByRole('button', { name: 'Informar cachê e logística', exact: true }).first().click();
    const termsA = activeDialog(page);
    await termsA.locator('select[name="mode"]').selectOption('fee');
    await termsA.locator('input[name="base"]').fill('6000,00');
    await termsA.getByRole('button', { name: /Salvar/ }).click();
    await termsA.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await settleAllDirectPayments(page);
    await closeAndDownloadPdf(page);

    // 4) Abrir Jhow: verificar que continuava aberto com seu custo exclusivo de R$ 300,00, quitar e fechar Jhow + PDF
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Noite Dupla Integrada' }).filter({ hasText: 'Jhow' }).click();
    await page.getByRole('button', { name: 'Informar cachê e logística', exact: true }).first().click();
    const termsB = activeDialog(page);
    await termsB.locator('select[name="mode"]').selectOption('fee');
    await termsB.locator('input[name="base"]').fill('4000,00');
    await termsB.getByRole('button', { name: /Salvar/ }).click();
    await termsB.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await settleAllDirectPayments(page);
    await closeAndDownloadPdf(page);
  } finally {
    await s.close();
  }
});

test('J3 · Pacote misto novo pela UI (DJ Aimi R$ 5.000 Nine + DJ Alexia R$ 8.000 Externa = R$ 13.000 · parcelas 4.000/4.000/5.000 · segregação de caixa Nine e fechamento Aimi)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;

    // 1) Comercial: criar pacote misto Aimi (5.000) + Alexia (8.000) = 13.000, parcelas 4.000 / 4.000 / 5.000
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await addArtistInNewShow(page, 'DJ Alexia');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await form.locator('[name="common-title"]').fill('Festival Misto Aimi e Alexia');
    await form.locator('[name="common-date"]').fill('22/09/2026');
    await form.locator('[name="common-venueId"]').selectOption('ho05-ven-galpao');

    await form.getByLabel('Por apresentação', { exact: true }).check();
    await form.locator('[name="s0-pricingType"]').selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('5000,00');
    await form.locator('[name="s1-pricingType"]').selectOption('fee');
    await form.locator('[name="s1-fee"]').fill('8000,00');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /13\.000,00/);

    for (const [idx, val, dt] of [
      [0, '4000,00', '01/09/2026'],
      [1, '4000,00', '10/09/2026'],
      [2, '5000,00', '20/09/2026'],
    ]) {
      await form.locator('[data-action="add-installment"]').click();
      await form.locator('[data-installment]').nth(idx).locator('[data-parcel-amount]').fill(val);
      await form.locator('[data-installment]').nth(idx).locator('[name="installmentDate"]').fill(dt);
    }

    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    // Confirmar ambas via sinal de R$ 4.000,00
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    const sigForm = page.locator('form[data-form="signal"]');
    await sigForm.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
    await sigForm.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('4000,00');
    await sigForm.getByLabel('Data do pagamento', { exact: true }).fill('01/09/2026');
    await sigForm.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    // 2) Financeiro (Bruno): validar segregação Nine vs Externa
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    const alexiaListRow = page.locator('button.listrow').filter({ hasText: 'Festival Misto Aimi e Alexia' }).filter({ hasText: 'DJ Alexia' });
    assert.match(await alexiaListRow.innerText(), /Gestão externa/);

    await page.locator('button.listrow').filter({ hasText: 'Festival Misto Aimi e Alexia' }).filter({ hasText: 'DJ Aimi' }).click();
    await page.getByRole('heading', { level: 1, name: 'Festival Misto Aimi e Alexia', exact: true }).waitFor();

    // Sinal R$ 4.000 -> Recebido internamente · Nine Shows
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    const sigDlg = activeDialog(page);
    await sigDlg.locator('select[name="book"]').selectOption('internal');
    await sigDlg.locator('select[name="holder"]').selectOption('nine-organization');
    await sigDlg.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await sigDlg.waitFor({ state: 'hidden' });

    // Demais depósitos: R$ 1.000 Nine (completa 5.000 da Aimi) + R$ 3.000 e R$ 5.000 Externos (8.000 da Alexia)
    for (const [val, dt, book, holder] of [
      ['1000,00', '10/09/2026', 'internal', 'nine-organization'],
      ['3000,00', '10/09/2026', 'external', ''],
      ['5000,00', '20/09/2026', 'external', ''],
    ]) {
      await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
      const rd = activeDialog(page);
      await rd.locator('input[name="amount"]').fill(val);
      await rd.locator('input[name="date"]').fill(dt);
      await rd.locator('select[name="book"]').selectOption(book);
      if (holder) await rd.locator('select[name="holder"]').selectOption(holder);
      await rd.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
      await rd.waitFor({ state: 'hidden' });
    }

    // Validar saldo comercial = R$ 0,00 + Caixa Nine = R$ 5.000,00 + Fora do caixa Nine = R$ 8.000,00
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    const segText = (await page.locator('[data-cash-segregation]').innerText()).replace(/\s+/g, ' ');
    assert.match(segText, /Caixa Nine: R\$ 5\.000,00/);
    assert.match(segText, /Recebido fora do caixa Nine: R\$ 8\.000,00/);

    // Distribuir recebimentos em 1 clique respeitando escopo Nine vs Externo
    await page.getByRole('button', { name: 'Distribuir recebimentos', exact: true }).first().click();
    await page.locator('.flash').getByText('Recebimentos distribuídos entre as apresentações.').waitFor();
    assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);

    // Quitar obrigações da Aimi e fechar Aimi + PDF sem exigir fechamento da Alexia
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await settleAllDirectPayments(page);
    await closeAndDownloadPdf(page);

    // Conferir ficha externa da DJ Alexia
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Festival Misto Aimi e Alexia' }).filter({ hasText: 'DJ Alexia' }).click();
    assert.match(await page.locator('main').innerText(), /Este Show não exige fechamento financeiro da Nine\./);
  } finally {
    await s.close();
  }
});

test('J3b · Variante trânsito em pacote misto (depósito no caixa Nine com parcela de artista externa exibe Valor de terceiros em trânsito sem inflar receita Nine)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await addArtistInNewShow(page, 'DJ Alexia');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await form.locator('[name="common-title"]').fill('Show Misto Trânsito');
    await form.locator('[name="common-date"]').fill('26/09/2026');
    await form.locator('[name="common-venueId"]').selectOption('ho05-ven-galpao');
    await form.getByLabel('Por apresentação', { exact: true }).check();
    await form.locator('[name="s0-pricingType"]').selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('5000,00');
    await form.locator('[name="s1-pricingType"]').selectOption('fee');
    await form.locator('[name="s1-fee"]').fill('8000,00');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    // Confirmar por contrato assinado de teste (testa também o 2º caminho de confirmação)
    await page.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).click();
    const ctrForm = page.locator('form[data-form="contract"]');
    await ctrForm.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
    await ctrForm.locator('input[type="file"]').setInputFiles({
      name: 'contrato-misto.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n'),
    });
    await ctrForm.locator('input[name="signed"]').check();
    await ctrForm.getByRole('button', { name: 'Vincular contrato', exact: true }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Show Misto Trânsito' }).filter({ hasText: 'DJ Aimi' }).click();

    // Contratante deposita R$ 7.000,00 no caixa Nine (R$ 5.000 Aimi + R$ 2.000 de terceiros Alexia em trânsito)
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    const rd = activeDialog(page);
    await rd.locator('input[name="amount"]').fill('7000,00');
    await rd.locator('input[name="date"]').fill('20/09/2026');
    await rd.locator('select[name="book"]').selectOption('internal');
    await rd.locator('select[name="holder"]').selectOption('nine-organization');
    await rd.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await rd.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Distribuir recebimento', exact: true }).first().click();
    const attrDlg = activeDialog(page);
    const vals = attrDlg.locator('input[name^="value-"]');
    await vals.nth(0).fill('5000,00');
    await vals.nth(1).fill('2000,00');
    await attrDlg.getByRole('button', { name: 'Confirmar distribuição', exact: true }).click();
    await attrDlg.waitFor({ state: 'hidden' });

    const transitText = (await page.locator('[data-external-transit]').innerText()).replace(/\s+/g, ' ');
    assert.match(transitText, /Valor de terceiros em trânsito no caixa Nine: R\$ 2\.000,00/);
  } finally {
    await s.close();
  }
});

test('J4 · PF-C06 proteção transversal contra perda de preenchimento + PF-C10 busca inteligente de destinatários em Produção e Financeiro', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;

    // 1) C06 em Novo Show + submodal Novo cliente: backdrop NÃO fecha; dirty Cancelar pede confirmação; salvar preserva pai
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await form.locator('[name="common-title"]').fill('Evento Protegido C06');
    await form.locator('[name="common-date"]').fill('28/09/2026');

    await form.locator('[data-catalog="client"] [data-action="open-catalog"]').click();
    const cliDlg = activeDialog(page);
    await cliDlg.locator('#catalog-title').waitFor();
    // Modal limpo fecha imediatamente no Cancelar
    await cliDlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await cliDlg.waitFor({ state: 'hidden' });

    // Reabrir e sujar -> clique fora (backdrop) NÃO fecha; Esc abre .draft-guard; Continuar editando preserva
    await form.locator('[data-catalog="client"] [data-action="open-catalog"]').click();
    const cliDlg2 = activeDialog(page);
    await cliDlg2.locator('[data-catalog-key="name"]').fill('Produtora Protegida C06');
    await page.mouse.click(5, 5);
    assert.equal(await cliDlg2.isVisible(), true, 'Clique no backdrop não pode fechar modal editável');
    assert.equal(await cliDlg2.locator('[data-catalog-key="name"]').inputValue(), 'Produtora Protegida C06');

    // Drag de dentro para fora não fecha
    const box = await cliDlg2.locator('[data-catalog-key="name"]').boundingBox();
    await page.mouse.move(box.x + 10, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    assert.equal(await cliDlg2.isVisible(), true, 'Arrastar para fora não pode fechar modal editável');

    // Escape em formulário sujo exibe alerta inline de descarte
    await page.keyboard.press('Escape');
    await cliDlg2.locator('[data-draft-guard]').waitFor();
    await cliDlg2.getByRole('button', { name: 'Continuar editando', exact: true }).click();
    assert.equal(await cliDlg2.isVisible(), true);
    assert.equal(await cliDlg2.locator('[data-catalog-key="name"]').inputValue(), 'Produtora Protegida C06');

    // Salvar cliente preserva o rascunho do Novo Show pai
    await cliDlg2.getByRole('button', { name: 'Criar e usar cliente', exact: true }).click();
    await cliDlg2.waitFor({ state: 'hidden' });
    assert.equal(await form.locator('[name="common-title"]').inputValue(), 'Evento Protegido C06');

    // 2) C10 busca inteligente de destinatários em Produção + Financeiro (cadastro existente, Pix herdado e avulso)
    await role(page, 'pizza');
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await page.locator('a.p-showrow').filter({ hasText: 'Baile Horizonte (Ensaio)' }).click();
    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    const expDlg = activeDialog(page);
    await expDlg.getByLabel('Descrição da despesa', { exact: true }).fill('Transporte C10');
    await expDlg.getByLabel('Valor da despesa').fill('120,00');

    // Busca incremental encontra Pizza e herda Pix automaticamente
    const recInput = expDlg.locator('[data-receiver-query]');
    await recInput.fill('piz');
    await expDlg.locator('[data-receiver-matches] button[data-action="receiver-select"]').filter({ hasText: 'Pizza' }).first().click();
    assert.match(await expDlg.locator('[data-receiver-summary]').innerText(), /Cadastro selecionado: Pizza/);
    assert.notEqual(await expDlg.getByLabel('Pix ou dados de recebimento').inputValue(), '');

    // Trocar para destinatário avulso limpa vínculo e oferece salvar opcionalmente
    await recInput.fill('Estacionamento Avulso C10');
    assert.equal(await expDlg.locator('[data-save-receiver-box]').isVisible(), true);
    await expDlg.getByLabel('Pix ou dados de recebimento').fill('PIX-AVULSO-C10');
    await expDlg.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
    await expDlg.waitFor({ state: 'hidden' });

    // Confirmar que não criou cadastro órfão no catálogo
    const afterProd = await s.saved();
    assert.equal(
      Object.values(afterProd.receivers ?? {}).some((r) => r.name === 'Estacionamento Avulso C10'),
      false,
      'Destinatário avulso sem marcar salvar não cria cadastro órfão',
    );

    // Mesma busca C10 no Financeiro (+ Despesa)
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Baile Horizonte (Ensaio)' }).click();
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await page.getByRole('button', { name: '+ Despesa', exact: true }).click();
    const finExp = activeDialog(page);
    await finExp.locator('[data-receiver-query]').fill('louren');
    await finExp.locator('[data-receiver-matches] button[data-action="receiver-select"]').filter({ hasText: 'Lourenço' }).first().click();
    assert.match(await finExp.locator('[data-receiver-summary]').innerText(), /Cadastro selecionado: Lourenço/);
    await finExp.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await finExp.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await finExp.waitFor({ state: 'hidden' });
  } finally {
    await s.close();
  }
});
