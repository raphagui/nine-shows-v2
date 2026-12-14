import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { desktop, role, setup } from './browser-support.mjs';
import { HO05_SCHEMA_VERSION, HO05_STORAGE } from '../src/ho05-demo.mjs';

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

const HO05_URL = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const activeDialog = (page) => page.getByRole('dialog').last();

async function openHo05(device = { ...desktop, viewport: { width: 1366, height: 768 } }, actor = 'admin') {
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
    base = 'http://ho05-team-settlement.invalid/';
    const html = await readFile(HO05_URL, 'utf8');
    await context.route(base, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(base);
  }
  await page.evaluate(([rk, r]) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(rk, r);
  }, [HO05_STORAGE.roleKey, actor]);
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

async function createGlobalMixed20k(page, title) {
  await page.getByRole('link', { name: 'Comercial', exact: true }).click();
  await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
  const form = page.locator('#new-form');
  await form.locator('[name="s0-artist"]').selectOption('Jhow');
  await addArtistInNewShow(page, 'DJ Alexia');
  await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
  await form.locator('[name="common-title"]').fill(title);
  await form.locator('[name="common-date"]').fill('31/12/2026');
  await form.locator('[name="common-venueId"]').selectOption('ho05-ven-galpao');
  // Venda GLOBAL R$ 20.000 sem discriminação individual inicial nem parcelas!
  await form.locator('[name="total"]').fill('20000,00');
  await form.getByRole('button', { name: 'Salvar negociação' }).click();
  await page.locator('.detail-body').waitFor();

  // Confirmar com sinal de R$ 5.000 abrangendo ambas as apresentações
  await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
  const sf = page.locator('form[data-form="signal"]');
  await sf.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
  await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('5000,00');
  await sf.getByLabel('Data do pagamento', { exact: true }).fill('01/12/2026');
  await sf.getByRole('button', { name: 'Registrar sinal' }).click();
  await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();
}

// =========================================================================
// JORNADA A · Prêmio Multishow (DJ Aimi R$ 2.500 · 800+700+1.000 · custos 433)
// + PF-I12 Pix contextual no vendedor (Guilherme Duarte sem Pix) + reuso + outro meio
// + PF-I13 modal sinal limpo e subtotais na lista Financeiro
// =========================================================================
test('Jornada A + PF-I12/I13 · Prêmio Multishow (Aimi R$ 2.500, 800+700+1000, custos 433, carreira 1567 -> 940,20/313,40/313,40) com Pix contextual e reuso', async () => {
  // Guilherme Duarte (admin) inicia sem Pix no seed HO05!
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'admin');
  try {
    const { page } = s;
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await form.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await form.locator('[name="common-title"]').fill('Prêmio Multishow');
    await form.locator('[name="common-date"]').fill('18/12/2026');
    await form.locator('[name="common-venueId"]').selectOption('ho05-ven-galpao');
    await form.locator('[name="s0-pricingType"]').selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('2500,00');

    // Parcelas previstas: 1.500 e 1.000
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(0).locator('[data-parcel-amount]').fill('1500,00');
    await form.locator('[data-installment]').nth(0).locator('[name="installmentDate"]').fill('05/12/2026');
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-installment]').nth(1).locator('[data-parcel-amount]').fill('1000,00');
    await form.locator('[data-installment]').nth(1).locator('[name="installmentDate"]').fill('15/12/2026');

    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    // Sinal R$ 800,00
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    const sf = page.locator('form[data-form="signal"]');
    await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('800,00');
    await sf.getByLabel('Data do pagamento', { exact: true }).fill('05/12/2026');
    await sf.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

    // Produção: custos = R$ 433,00 (150 + 150 + 100 + 33)
    await role(page, 'pizza');
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await page.locator('a.p-showrow').filter({ hasText: 'Prêmio Multishow' }).click();
    for (const [name, fn, val] of [
      ['Pizza', 'Produção de palco', '150,00'],
      ['Lourenço', 'Filmagem', '150,00'],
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
    // 1 despesa com Pix (100) + 1 despesa para Gertrudes SEM Pix (33) para testar pagamento por outro meio sem Pix!
    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    let dExp = activeDialog(page);
    await dExp.locator('input[name="description"]').fill('Transporte');
    await dExp.locator('input[name="amount"]').fill('100,00');
    await dExp.locator('[data-receiver-query]').fill('Translado Ensaio Norte');
    await dExp.locator('[data-receiver-matches] button').first().click();
    await dExp.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
    await dExp.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    dExp = activeDialog(page);
    await dExp.locator('input[name="description"]').fill('Estacionamento');
    await dExp.locator('input[name="amount"]').fill('33,00');
    await dExp.locator('[data-receiver-query]').fill('Gertrudes');
    await dExp.locator('[data-receiver-matches] button').first().click();
    await dExp.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
    await dExp.waitFor({ state: 'hidden' });

    // Financeiro (Bruno): conferir PF-I13 subtotais legítimos na lista Financeiro
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    const indexText = (await page.locator('.summary').innerText()).replace(/\s+/g, ' ');
    assert.match(indexText, /Subtotal de \d+ Shows · \d+ sem valor individual/);
    assert.doesNotMatch(indexText, /Valor contratado A definir/);

    await page.locator('button.listrow').filter({ hasText: 'Prêmio Multishow' }).click();

    // Recebimentos: sinal 800 (PF-I13: detalhes manuais ocultos enquanto "Na Nine Shows" selecionado!)
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    const sigDlg = activeDialog(page);
    assert.equal(await sigDlg.locator('[data-other-account-details]').isVisible(), false, 'PF-I13: detalhes manuais ocultos quando Nine selecionado');
    await sigDlg.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await sigDlg.waitFor({ state: 'hidden' });

    // Parcela 1 restante R$ 700 + Parcela 2 R$ 1.000 = R$ 2.500,00
    assert.match(await page.locator('.r2-installment').filter({ hasText: 'Parcela 1' }).innerText(), /700,00/);
    await page.locator('.r2-installment').filter({ hasText: 'Parcela 1' }).locator('[data-action="mark-received"]').click();
    await page.locator('.r2-installment').filter({ hasText: 'Parcela 2' }).locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    // Pagamentos: conferir composição 433 / 250 / 250 / 1.567 e partilha 940,20 / 313,40 / 313,40
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const compText = (await page.locator('.composition').innerText()).replace(/\s+/g, ' ');
    assert.match(compText, /1\.567,00/);
    assert.match(compText, /433,00/);
    assert.match(compText, /250,00/);
    const tblText = (await page.locator('table').first().innerText()).replace(/\s+/g, ' ');
    assert.match(tblText, /DJ Aimi.*940,20/);
    assert.match(tblText, /Bruno Cardoso.*313,40/);
    assert.match(tblText, /Nine Music.*313,40/);

    // PF-I12: Guilherme Duarte (vendedor sem Pix) exibe botão visível "Cadastrar Pix" diretamente na linha!
    const commRow = page.locator('tr.line').filter({ hasText: 'Guilherme Duarte' });
    await commRow.getByRole('button', { name: 'Cadastrar Pix', exact: true }).click();
    const pixDlg = activeDialog(page);
    await pixDlg.locator('input[name="destination"]').fill('GUILHERME-PIX-ENSAIO');
    // 1) Salvar Pix sozinho NÃO baixa pagamento!
    await pixDlg.getByRole('button', { name: 'Salvar Pix', exact: true }).click();
    await pixDlg.waitFor({ state: 'hidden' });
    assert.match(await commRow.innerText(), /GUILHERME-PIX-ENSAIO/);
    assert.match(await commRow.innerText(), /A pagar/);
    assert.equal(await commRow.getByRole('button', { name: 'Marcar pago', exact: true }).count(), 1);

    // PF-I12: Despesa de R$ 33 (Gertrudes sem Pix) paga por OUTRO MEIO sem precisar cadastrar Pix!
    const gerRow = page.locator('tr.line').filter({ hasText: 'Gertrudes' });
    assert.equal(await gerRow.getByRole('button', { name: 'Cadastrar Pix', exact: true }).count(), 1);
    await gerRow.getByRole('button', { name: /Mais ações/ }).click();
    await page.getByRole('menuitem', { name: 'Registrar com outros dados' }).click();
    const cashDlg = activeDialog(page);
    await cashDlg.locator('select[name="destinationType"]').selectOption('other');
    await cashDlg.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await cashDlg.waitFor({ state: 'hidden' });

    // Baixar todos os demais itens diretamente (1 clique cada) e concluir fechamento + PDF
    await settleAllDirectPayments(page);
    const pdfName = await closeAndDownloadPdf(page);
    assert.match(pdfName, /\.pdf$/i);

    // Verificar REUSO do Pix cadastrado no próximo Show de Guilherme Duarte
    await role(page, 'admin');
    await page.getByRole('link', { name: 'Comercial', exact: true }).click();
    await page.getByRole('link', { name: 'Novo Show', exact: true }).click();
    const f2 = page.locator('#new-form');
    await f2.locator('[name="s0-artist"]').selectOption('DJ Aimi');
    await f2.locator('[name="clientId"]').selectOption('ho05-cli-sul');
    await f2.locator('[name="common-title"]').fill('Show Reuso Pix Guilherme');
    await f2.locator('[name="common-date"]').fill('20/12/2026');
    await f2.locator('[name="s0-pricingType"]').selectOption('fee');
    await f2.locator('[name="s0-fee"]').fill('2500,00');
    await f2.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
    const sf2 = page.locator('form[data-form="signal"]');
    await sf2.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('2500,00');
    await sf2.getByLabel('Data do pagamento', { exact: true }).fill('19/12/2026');
    await sf2.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();
    await page.getByRole('link', { name: 'Abrir Financeiro', exact: true }).click();
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    assert.match(await page.locator('tr.line').filter({ hasText: 'Guilherme Duarte' }).innerText(), /GUILHERME-PIX-ENSAIO/);
  } finally {
    await s.close();
  }
});

// =========================================================================
// JORNADA B1 · Ordem exata do teste humano H15 (global 20k -> externo 5k+15k -> define 5k/15k
// -> Sim, tudo é cachê -> custos 1.073,29 -> repasse 5k -> Fee/Comm/Carreira -> fecha Jhow + PDF)
// =========================================================================
test('Jornada B1 · Pacote global R$ 20k Jhow 5k / Alexia 15k (externa recebe 5k+15k antes dos preços -> repasse 5k -> fecha Jhow + PDF, comercial=20k)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;
    await createGlobalMixed20k(page, 'Réveillon Central SP');

    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Réveillon Central SP' }).filter({ hasText: 'Jhow' }).click();

    // 1) Confirmar sinal 5.000 como externo (PF-I13: sem select vazio de Parcela!)
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    let d = activeDialog(page);
    assert.equal(await d.locator('select[name="installmentId"]').count(), 0, 'PF-I13: sem select Parcela quando acordo não tem parcelas');
    await d.locator('input[name="destChoice"][value="external"]').check();
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // 2) Outro depósito 15.000 como externo (total 20.000 ANTES de definir valores!)
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('15000,00');
    await d.locator('input[name="date"]').fill('05/12/2026');
    await d.locator('input[name="destChoice"][value="external"]').check();
    await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    // 3) Somente DEPOIS definir valores individuais: Jhow 5.000 / Alexia 15.000
    await page.getByRole('button', { name: 'Definir valores dos Shows', exact: true }).first().click();
    d = activeDialog(page);
    const vals = d.locator('input[name^="value-"]');
    await vals.nth(0).fill('5000,00');
    await vals.nth(1).fill('15000,00');
    await d.getByRole('button', { name: 'Salvar valores', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // ZERO botão de "Distribuir recebimentos" nem "Conferir onde foi recebido" nos depósitos externos!
    assert.equal(await page.getByRole('button', { name: 'Distribuir recebimentos', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);

    // 4) Composição contextual 1 clique: "R$ 5.000,00 é tudo cachê?" -> "Sim, tudo é cachê"
    assert.match(await page.locator('[data-composition-prompt]').innerText(), /5\.000,00 é tudo cachê/);
    await page.getByRole('button', { name: 'Sim, tudo é cachê', exact: true }).click();
    await page.locator('[data-composition-prompt]').waitFor({ state: 'hidden' });

    // 5) Lançar custos de ensaio do Jhow = R$ 1.073,29 (300+300+300+68,92+71,37+33)
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    for (const [desc, val, rec] of [
      ['Produção', '300,00', 'PH'],
      ['Filmagem', '300,00', 'Lourenço'],
      ['Apoio técnico', '300,00', 'Pizza'],
      ['Combustível', '68,92', 'Translado Ensaio Norte'],
      ['Pedágio', '71,37', 'Luz & Palco Ensaio'],
      ['Alimentação', '33,00', 'PH'],
    ]) {
      await page.getByRole('button', { name: '+ Despesa', exact: true }).click();
      d = activeDialog(page);
      await d.locator('input[name="description"]').fill(desc);
      await d.locator('input[name="amount"]').fill(val);
      await d.locator('[data-receiver-query]').fill(rec);
      await d.locator('[data-receiver-matches] button').first().click();
      await d.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }

    // Conferir composição exata: Custos 1.073,29 · Fee 500 · Comissão 500 · Carreira 2.926,71
    const comp = (await page.locator('.composition').innerText()).replace(/\s+/g, ' ');
    assert.match(comp, /2\.926,71/);
    assert.match(comp, /1\.073,29/);
    assert.match(comp, /500,00/);

    // Antes do repasse: Fee próprio bloqueado ("Aguarda repasse da equipe externa") e fechamento orienta repasse
    const feeRow = page.locator('tr.line').filter({ hasText: 'Nine Shows' });
    assert.match(await feeRow.innerText(), /Aguarda repasse da equipe externa/);
    assert.match((await page.locator('.closing').innerText()).replace(/\s+/g, ' '), /Confirme o repasse recebido da equipe externa.*5\.000,00/);

    // 6) Voltar a Recebimentos e confirmar entrada recebida de R$ 5.000,00 (parcial 2k + restante 3k) · B1 H06/H08 rótulos explícitos
    await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
    const transferCard = page.locator('[data-team-transfers]');
    assert.match((await transferCard.innerText()).replace(/\s+/g, ' '), /Entrada de .*Saldo: R\$\s*5\.000,00/);

    await transferCard.getByRole('button', { name: 'Registrar entrada recebida', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('2000,00');
    await d.locator('input[name="paidDate"]').fill('07/12/2026');
    await d.getByRole('button', { name: 'Confirmar repasse', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    assert.match((await transferCard.innerText()).replace(/\s+/g, ' '), /Saldo: R\$\s*3\.000,00/);

    await transferCard.getByRole('button', { name: 'Registrar entrada recebida', exact: true }).click();
    d = activeDialog(page);
    assert.equal(await d.locator('input[name="amount"]').inputValue(), '3.000,00');
    await d.locator('input[name="paidDate"]').fill('08/12/2026');
    await d.getByRole('button', { name: 'Confirmar repasse', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // Total comercial recebido PERMANECE R$ 20.000,00 (NÃO R$ 25.000,00!)
    const recSummary = (await page.locator('.r2-receipt-summary').innerText()).replace(/\s+/g, ' ');
    assert.match(recSummary, /Recebido do contratante R\$\s*20\.000,00/);
    assert.doesNotMatch(recSummary, /25\.000,00/);
    assert.match((await transferCard.innerText()).replace(/\s+/g, ' '), /Entrada recebida integralmente/);

    // 7) Quitar todos os pagamentos (incluindo Fee 500 agora liberado!) e concluir fechamento + PDF
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const tbl = (await page.locator('table').first().innerText()).replace(/\s+/g, ' ');
    assert.match(tbl, /Nine Music.*1\.463,36/);
    assert.match(tbl, /Jhow.*1\.170,68/);
    assert.match(tbl, /GP da ZL.*292,67/);
    await settleAllDirectPayments(page);
    const pdfName = await closeAndDownloadPdf(page);
    assert.match(pdfName, /\.pdf$/i);
  } finally {
    await s.close();
  }
});

// =========================================================================
// JORNADA B2 & B3 · Inverso (Nine recebe 20k -> repasse 15k + D05.5) e Separado (0 repasse)
// =========================================================================
test('Jornada B2 & B3 · Nine recebe R$ 20k (repasse R$ 15k + D05.5 visível após fechamento) e Separado (5k/15k sem etapa extra)', async () => {
  const s = await openHo05({ ...desktop, viewport: { width: 1366, height: 768 } }, 'samyr');
  try {
    const { page } = s;
    await createGlobalMixed20k(page, 'Réveillon Inverso Nine');

    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Réveillon Inverso Nine' }).filter({ hasText: 'Jhow' }).click();

    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    let d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="nine"]').check();
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('15000,00');
    await d.locator('input[name="date"]').fill('05/12/2026');
    await d.locator('input[name="destChoice"][value="nine"]').check();
    await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Definir valores dos Shows', exact: true }).first().click();
    d = activeDialog(page);
    const vals = d.locator('input[name^="value-"]');
    await vals.nth(0).fill('5000,00');
    await vals.nth(1).fill('15000,00');
    await d.getByRole('button', { name: 'Salvar valores', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Sim, tudo é cachê', exact: true }).click();
    await page.locator('[data-composition-prompt]').waitFor({ state: 'hidden' });

    assert.match((await page.locator('[data-external-transit]').innerText()).replace(/\s+/g, ' '), /15\.000,00/);
    assert.match((await page.locator('.summary .metric').nth(1).innerText()).replace(/\s+/g, ' '), /R\$\s*5\.000,00/);

    // Fechar Jhow individualmente e verificar D05.5: pendência de repasse R$ 15k permanece visível!
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await settleAllDirectPayments(page);
    await closeAndDownloadPdf(page);

    const outboundNotice = page.locator('[data-deal-outbound-notice]');
    await outboundNotice.waitFor();
    assert.match((await outboundNotice.innerText()).replace(/\s+/g, ' '), /15\.000,00/);

    // Registrar saída realizada à equipe externa (15.000) -> notice some e Jhow continua fechado! (B1 H06/H08)
    await outboundNotice.getByRole('button', { name: 'Registrar saída realizada', exact: true }).click();
    d = activeDialog(page);
    assert.equal(await d.locator('input[name="amount"]').inputValue(), '15.000,00');
    await d.getByRole('button', { name: 'Registrar repasse', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    assert.equal(await outboundNotice.count(), 0);
    assert.match(await page.locator('.statusline').innerText(), /Fechado/);

    // Cenário B3 Separado: Nine 5k + Externa 15k -> ZERO etapa de repasse!
    await role(page, 'samyr');
    await createGlobalMixed20k(page, 'Réveillon Separado B3');
    await role(page, 'bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Réveillon Separado B3' }).filter({ hasText: 'Jhow' }).click();

    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="destChoice"][value="nine"]').check();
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

    assert.equal(await page.locator('[data-team-transfers]').count(), 0, 'Separado não deve criar etapa de repasse');
  } finally {
    await s.close();
  }
});

// =========================================================================
// JORNADA C · PF-I09 Upgrade real retomando Show CONFIRMADO anterior sem reset até PDF
// =========================================================================
for (const [label, commit] of [
  ['PF-guards (011dc43)', '011dc43d3b01642cfd872d8fa64e8a593728b2d0'],
  ['PF-integrated (a9e96c5)', 'a9e96c573a0d85a814a0375fce24fd966082eecf'],
]) {
  test(`Jornada C · PF-I09 atualização real de ${label} retoma Show CONFIRMADO anterior com custo pago e fecha até PDF sem reset`, async () => {
    const newHtml = await readFile(HO05_URL, 'utf8');
    const oldHtml = execFileSync('git', ['show', `${commit}:prototype/offline/nine-shows-demo-ho05.html`], {
      encoding: 'utf8',
      maxBuffer: 25 * 1024 * 1024,
    });
    assert.ok(oldHtml.length > 100000);
    console.log(`[PF-I09-RESUME] Carregado ${commit} (${oldHtml.length} bytes) -> novo (${newHtml.length} bytes)`);

    const origin = `http://ho05-resume-${commit.slice(0, 7)}.invalid/`;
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
      // 1) Criar, CONFIRMAR e lançar custo pago em um Show na versão ANTERIOR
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
      const f = page.locator('#new-form');
      await f.locator('[name="s0-artist"]').selectOption('Jhow');
      await f.locator('[name="clientId"]').selectOption('ho05-cli-sul');
      await f.locator('[name="common-title"]').fill('Show Confirmado Antigo ' + commit.slice(0, 7));
      await f.locator('[name="common-date"]').fill('26/12/2026');
      await f.locator('[name="s0-pricingType"]').selectOption('fee');
      await f.locator('[name="s0-fee"]').fill('2000,00');
      await f.getByRole('button', { name: 'Salvar negociação' }).click();
      await page.locator('.detail-body').waitFor();

      await page.getByRole('button', { name: 'Informar sinal', exact: true }).click();
      const sf = page.locator('form[data-form="signal"]');
      await sf.getByLabel('Valor do sinal ocorrido', { exact: false }).fill('2000,00');
      await sf.getByLabel('Data do pagamento', { exact: true }).fill('05/12/2026');
      await sf.getByRole('button', { name: 'Registrar sinal' }).click();
      await page.locator('.titleline .badge', { hasText: 'Confirmado' }).waitFor();

      // Abrir Financeiro ainda na versão anterior, lançar e pagar um custo de R$ 200
      await page.getByRole('link', { name: 'Abrir Financeiro', exact: true }).click();
      await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
      await page.getByRole('button', { name: '+ Despesa', exact: true }).click();
      let d = activeDialog(page);
      await d.locator('input[name="description"]').fill('Transporte pré-upgrade');
      await d.locator('input[name="amount"]').fill('200,00');
      await d.locator('[data-receiver-query]').fill('Translado Ensaio Norte');
      await d.locator('[data-receiver-matches] button').first().click();
      await d.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
      await page.locator('[data-action="mark-paid"]').first().click();
      await page.locator('.pill.ok', { hasText: 'Pago' }).first().waitFor();

      // 2) Atualizar para o NOVO HTML na mesma origem SEM limpar localStorage
      currentHtml = newHtml;
      await page.goto(origin + '#financeiro');
      await page.reload();
      await page.locator('main h1').waitFor();
      // Reabrir 2x para provar idempotência
      await page.reload();
      await page.locator('main h1').waitFor();
      const st = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
      assert.equal(st.ho05SchemaVersion, HO05_SCHEMA_VERSION);

      // 3) RETOMAR o Show confirmado antigo, confirmar sinal, conferir custo pago preservado e FECHAR até PDF!
      await page.locator('button.listrow').filter({ hasText: 'Show Confirmado Antigo ' + commit.slice(0, 7) }).click();
      await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
      d = activeDialog(page);
      await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
      await d.waitFor({ state: 'hidden' });

      await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
      // Custo de R$ 200 pago antes do upgrade permanece Pago!
      assert.match(await page.locator('tr.line').filter({ hasText: 'Transporte pré-upgrade' }).innerText(), /Pago/);

      await settleAllDirectPayments(page);
      const pdf = await closeAndDownloadPdf(page);
      assert.match(pdf, /\.pdf$/i);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}
