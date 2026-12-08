import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import axe from 'axe-core';
import { setup, role, desktop, mobile, fits } from './browser-support.mjs';
import { findShow } from '../src/domain.mjs';

const tablet = { ...desktop, viewport: { width: 1024, height: 900 } };
const compact = { ...mobile, viewport: { width: 320, height: 740 } };
const OFFLINE_URL = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);
const STATE_KEY = 'nine-shows-p03-r1-state-v1';
const ROLE_KEY = 'nine-shows-p03-r1-role-v1';

let runtime;
before(async () => { runtime = await setup(); });
after(async () => runtime?.close());

async function openOffline(device, { hash = 'novo', actor = 'ana', state = null } = {}) {
  const context = await runtime.browser.newContext({ ...device, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  const external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().startsWith('http')) external.push(r.url()); });

  let base = OFFLINE_URL.href;
  try {
    await page.goto(base);
  } catch (e) {
    assert.match(e.message, /ERR_BLOCKED_BY_ADMINISTRATOR/);
    base = 'http://parity-offline.invalid/';
    const html = await readFile(OFFLINE_URL, 'utf8');
    await context.route(base, r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(base);
  }
  await page.evaluate(([stateKey, roleKey, initialState, initialRole]) => {
    localStorage.clear();
    sessionStorage.clear();
    if (initialState) localStorage.setItem(stateKey, JSON.stringify(initialState));
    localStorage.setItem(roleKey, initialRole);
  }, [STATE_KEY, ROLE_KEY, state, actor]);
  await page.goto(base + '#' + hash);
  await page.reload();
  await page.locator('main h1').waitFor();
  return {
    page,
    base,
    context,
    saved: () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), STATE_KEY),
    close: async () => {
      assert.deepEqual(errors, [], 'Erros de runtime inesperados');
      assert.deepEqual(external.filter(u => u !== base), [], 'Requisições externas inesperadas no HTML offline');
      await context.close();
    },
  };
}

const dialog = page => page.getByRole('dialog').last();

async function addArtist(page, name) {
  await page.locator('#new-form [data-action="open-add-artist"]').click();
  const d = dialog(page);
  await d.locator('#add-artist-title').waitFor();
  await d.locator('select[name="artist"]').selectOption(name);
  await d.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await d.waitFor({ state: 'hidden' });
}

test('T01 (P01, P02, P03) · Vendedora Ana abre Novo Show vazio, 5 seções, cartões/previews, modal cliente/local cancelar e criar', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page } = s;
    const form = page.locator('#new-form');

    // P01: 5 seções em ordem
    const eyebrows = await form.locator('.formsection > .eyebrow').allInnerTexts();
    assert.deepEqual(eyebrows, ['01 · IDENTIFICAÇÃO', '02 · EVENTO', '03 · AGENDA', '04 · VALORES', '05 · COMPLEMENTOS']);
    assert.equal(await form.locator('.r5-extra-card').count(), 1, 'Card Outra data no mesmo acordo presente');
    assert.equal(await page.locator('.r5-aside .r4-preview').count(), 1, 'Resumo lateral presente');
    assert.equal(await page.locator('.r5-aside .r5-draft-note').count(), 1, 'Card Rascunho lateral presente');

    // P02: Artista inicial selecionado uma vez vira cartão vertical sem repetir seletor
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    assert.equal(await form.locator('[name="s0-artist"]').count(), 0, 'Seletor inicial não deve repetir após seleção');
    assert.equal(await form.locator('.member-card').count(), 1);
    assert.match(await form.locator('.member-card').innerText(), /Luna Vale/);

    // P03: Cliente autorizado + preview sem redigitar; cancelar Novo cliente preserva rascunho e foco
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    assert.match(await form.locator('[data-client-contact]').innerText(), /Coletivo Prisma|Norte Eventos/);
    assert.match(await form.locator('[data-client-contact]').innerText(), /Selecionado/);
    const newClientBtn = form.locator('[data-catalog="client"] [data-action="open-catalog"]');
    await newClientBtn.click();
    await dialog(page).locator('#catalog-title').waitFor();
    await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog(page).waitFor({ state: 'hidden' });
    assert.equal(await form.locator('[name="clientId"]').inputValue(), 'cliente-norte');

    // Evento, data e local compartilhado (preview sem repetir cidade/endereço expandidos)
    await form.locator('[name="common-title"]').fill('Noite T01');
    await form.locator('[name="common-date"]').fill('17/12/2026');
    await form.locator('[name="common-venueId"]').selectOption('aurora');
    assert.match(await form.locator('[data-venue-preview]').innerText(), /Pavilhão Aurora/);
    assert.equal(await form.locator('.r5-venue-override').evaluate(el => el.open), false, 'Override de cidade/endereço começa recolhido ao usar local conhecido');

    // Override de endereço específico do Show não altera o cadastro do local compartilhado
    await form.locator('.r5-venue-override > summary').click();
    await form.locator('[name="common-address"]').fill('Portão B · endereço específico do Show');
    await form.locator('[name="s0-time"]').fill('21:00');
    await form.locator('[name="s0-time"]').blur();

    // Resumo lateral coerente
    assert.match(await page.locator('[data-preview-title]').innerText(), /Luna Vale/);
    assert.match(await page.locator('[data-preview-date]').innerText(), /17\/12\/2026/);
    assert.match(await page.locator('[data-preview-venue]').innerText(), /Pavilhão Aurora/);
  } finally {
    await s.close();
  }
});

test('T02 (P02, P04, P05) · Adicionar artista sem repetir, herança vs override, madrugada 01:00 D+1, Outra data do mesmo artista e remoção', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page } = s;
    const form = page.locator('#new-form');

    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Festival T02');
    await form.locator('[name="common-date"]').fill('17/12/2026');
    await form.locator('[name="common-venueId"]').selectOption('aurora');
    await form.locator('[name="s0-time"]').fill('21:00');
    await form.locator('[name="s0-time"]').blur();

    // Abrir modal + Adicionar artista: sem pré-seleção e EXCLUINDO Luna Vale
    await form.locator('[data-action="open-add-artist"]').click();
    const d = dialog(page);
    assert.equal(await d.locator('select[name="artist"]').inputValue(), '', 'Modal não deve vir pré-selecionado');
    const opts = await d.locator('select[name="artist"] option').allInnerTexts();
    assert.equal(opts.includes('Luna Vale'), false, 'Artista já presente deve ser excluído do seletor normal');
    assert.ok(opts.includes('Banda Horizonte'));
    // Cancelar não altera nada
    await d.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    assert.equal(await form.locator('.member-card').count(), 1);

    // Adicionar Banda Horizonte: herda evento/data/local comuns, SEM copiar horário 21:00
    await addArtist(page, 'Banda Horizonte');
    assert.equal(await form.locator('.member-card').count(), 2);
    assert.equal(await form.locator('[name="common-title"]').count(), 1, 'Evento comum informado uma única vez');
    assert.equal(await form.locator('[name="s1-time"]').inputValue(), '', 'Não deve copiar horário do irmão');

    // Banda Horizonte: 01:00 e D+1 -> data efetiva 18/12/2026 sem alterar data comercial 17/12/2026
    await form.locator('[name="s1-time"]').fill('01:00');
    await form.locator('[name="s1-time"]').blur();
    const night1 = form.locator('.show-editor').nth(1).locator('.r52-night');
    assert.equal(await night1.evaluate(el => el.classList.contains('night-relevant')), true);
    await night1.locator('input[type="checkbox"]').check();
    const nightText = await night1.innerText();
    assert.match(nightText, /18\/12\/2026 às 01:00/);
    assert.equal((nightText.match(/Data efetiva/g) || []).length, 1, 'Data efetiva não pode duplicar');
    assert.equal(await form.locator('[name="common-date"]').inputValue(), '17/12/2026');

    // Adicionar Duo Maré e criar exceção de data/local (override)
    await addArtist(page, 'Duo Maré');
    assert.equal(await form.locator('.member-card').count(), 3);
    await form.locator('[data-action="toggle-override"][data-index="2"]').click();
    await form.locator('[name="s2-title"]').fill('Duo Maré · Palco Externo');
    await form.locator('[name="s2-date"]').fill('19/12/2026');
    await form.locator('[name="s2-venueId"]').selectOption('estacao');

    // Editar evento comum: atualiza vinculados (0 e 1), NÃO sobrescreve override de Duo Maré (2)
    await form.locator('[name="common-title"]').fill('Festival T02 Atualizado');
    assert.match(await form.locator('.show-editor').nth(0).locator('.member-head').innerText(), /Festival T02 Atualizado/);
    assert.match(await form.locator('.show-editor').nth(1).locator('.member-head').innerText(), /Festival T02 Atualizado/);
    assert.equal(await form.locator('[name="s2-title"]').inputValue(), 'Duo Maré · Palco Externo');
    assert.equal(await form.locator('[name="s2-date"]').inputValue(), '19/12/2026');

    // + Outra data permite segunda apresentação real do MESMO artista (Luna Vale)
    await form.locator('[data-action="open-add-presentation"]').click();
    const pd = dialog(page);
    await pd.locator('select[name="artist"]').selectOption('Luna Vale');
    await pd.locator('input[name="title"]').fill('Luna Vale · Encore');
    await pd.locator('input[name="date"]').fill('20/12/2026');
    await pd.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await pd.waitFor({ state: 'hidden' });
    assert.equal(await form.locator('.member-card').count(), 4);

    // Remover apresentação adicionada
    await form.locator('.member-card').last().getByRole('button', { name: /Remover/ }).click();
    assert.equal(await form.locator('.member-card').count(), 3);
  } finally {
    await s.close();
  }
});

test('T03 (P06) · Solo: quatro caminhos no único seletor (sem Forma do valor), vazio, zero legítimo, split 7000+3000 e global parcial', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page, saved } = s;
    const form = page.locator('#new-form');

    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Solo T03');
    await form.locator('[name="common-date"]').fill('17/12/2026');

    // P06: exatamente 4 opções no único seletor, sem segundo seletor "Forma do valor"
    assert.equal(await form.locator('[data-pricing-form]').count(), 0, 'Não deve existir segundo seletor Forma do valor');
    const modeSelect = form.locator('[name="s0-pricingType"]');
    const modeOpts = await modeSelect.locator('option').allInnerTexts();
    assert.equal(modeOpts.length, 4);

    // Vazio -> A definir
    assert.match(await form.locator('[data-agreement-total]').innerText(), /A definir/);
    // Zero legítimo -> R$ 0,00
    await form.locator('[name="s0-fee"]').fill('0,00');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /0,00/);

    // Split 7000 + vazio -> incompleto (A definir), depois + 3000 -> 10.000,00
    await modeSelect.selectOption('breakdown');
    await form.locator('[name="s0-fee"]').fill('7000');
    await form.locator('[name="s0-logistics"]').fill('');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /A definir/);
    await form.locator('[name="s0-logistics"]').fill('3000');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /10\.000,00/);

    // Logística por conta do contratante
    await modeSelect.selectOption('client');
    assert.equal(await form.locator('[name="s0-logistics"]').isVisible(), false);
    assert.match(await form.locator('[data-agreement-total]').innerText(), /7\.000,00/);

    // Global conhecido 10.000 com componente parcial real Cachê conhecido 7.000 (sem inventar logística)
    await modeSelect.selectOption('global');
    await form.locator('[name="s0-price"]').fill('10000');
    await form.locator('[data-quote-partial] > summary').click();
    await form.locator('[name="s0-globalFee"]').fill('7000');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /10\.000,00/);

    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    const data = await saved();
    const deal = data.deals.find(d => d.shows.some(x => x.title === 'Solo T03'));
    assert.equal(deal.shows[0].price, 1000000);
    assert.equal(deal.shows[0].composition.mode, 'global');
    assert.equal(deal.shows[0].composition.fee, 700000);
    assert.equal(deal.shows[0].composition.logistics, null);
  } finally {
    await s.close();
  }
});

test('T04 + R52-C01 E2E (P07) · alternância 3000<->3500, pacote split/incompleto, detalhe opcional e validação estrita de ativo vs inativo', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page, base, saved } = s;
    const form = page.locator('#new-form');

    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Pacote T04');
    await form.locator('[name="common-date"]').fill('18/12/2026');
    await addArtist(page, 'Banda Horizonte');

    // 1. Pacote split completo (7000+3000=10000) e incompleto (7000+vazio = A definir)
    await form.locator('[name="packageMode"]').selectOption('breakdown');
    await form.locator('[name="packageFee"]').fill('7000');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /A definir/);
    await form.locator('[name="packageLogistics"]').fill('3000');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /10\.000,00/);

    // 2. Volta para global 3000 -> Por apresentação 2000+1500=3500 -> volta 3000 -> recarrega -> salva 3500
    await form.locator('[name="packageMode"]').selectOption('global');
    await form.locator('[name="total"]').fill('3000');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /3\.000,00/);

    await form.getByLabel('Por apresentação', { exact: true }).check();
    await form.locator('[name="s0-price"]').fill('2000');
    await form.locator('[name="s1-price"]').fill('1500');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /3\.500,00/);

    await form.getByLabel('Preço do pacote', { exact: true }).check();
    assert.equal(await form.locator('[name="total"]').inputValue(), '3.000,00');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /3\.000,00/);

    await form.getByLabel('Por apresentação', { exact: true }).check();
    await page.reload();
    await page.locator('#new-form').waitFor();
    assert.equal(await page.locator('#new-form').getByLabel('Por apresentação', { exact: true }).isChecked(), true);
    assert.match(await page.locator('#new-form [data-agreement-total]').innerText(), /3\.500,00/);

    await page.locator('#new-form').getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    let data = await saved();
    const created3500 = data.deals.find(d => d.shows.some(x => x.title === 'Pacote T04'));
    assert.equal(created3500.total, 350000);
    assert.equal(created3500.explicitTotal, null);

    // 3. R52-C01 E2E obrigatório: pacote 3000, por apresentação 150,009 (inválido), volta pacote (detalhe fechado), SALVA 3000 sem bloquear!
    await page.goto(base + '#novo');
    await page.locator('#new-form').waitFor();
    const f2 = page.locator('#new-form');
    await f2.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await f2.locator('[name="clientId"]').selectOption('cliente-norte');
    await f2.locator('[name="common-title"]').fill('R52-C01 Pacote');
    await f2.locator('[name="common-date"]').fill('19/12/2026');
    await addArtist(page, 'Banda Horizonte');

    await f2.locator('[name="total"]').fill('3000');
    await f2.getByLabel('Por apresentação', { exact: true }).check();
    await f2.locator('[name="s0-price"]').fill('150,009');
    await f2.locator('[name="s0-price"]').blur();

    // Inválido no modo ATIVO deve bloquear!
    await f2.getByRole('button', { name: 'Salvar negociação' }).click();
    assert.match(page.url(), /#novo/);
    assert.equal(await f2.locator('[name="s0-price"]').getAttribute('aria-invalid'), 'true');

    // Volta para Preço do pacote (detalhe fechado): inválido agora está INATIVO -> deve salvar 3000 limpo!
    await f2.getByLabel('Preço do pacote', { exact: true }).check();
    // Mas se abrir explicitamente o detalhe individual com 150,009 -> deve bloquear!
    await f2.locator('[data-action="toggle-package-details"]').click();
    await f2.getByRole('button', { name: 'Salvar negociação' }).click();
    assert.match(page.url(), /#novo/);
    assert.equal(await f2.locator('[name="s0-price"]').getAttribute('aria-invalid'), 'true');

    // Recolhe o detalhe individual e salva -> sucesso com 3000 e sem persistir s0-price inválido!
    await f2.locator('[data-action="toggle-package-details"]').click();
    await f2.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    data = await saved();
    const c01Deal = data.deals.find(d => d.shows.some(x => x.title === 'R52-C01 Pacote'));
    assert.equal(c01Deal.total, 300000);
    assert.equal(c01Deal.explicitTotal, 300000);
    assert.deepEqual(c01Deal.shows.map(x => x.price), [null, null]);

    // 4. R52-C01 caminho inverso: inválido no pacote (3000,009), muda para Por apresentação válido (2000+1500) -> salva 3500!
    await page.goto(base + '#novo');
    await page.locator('#new-form').waitFor();
    const f3 = page.locator('#new-form');
    await f3.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await f3.locator('[name="clientId"]').selectOption('cliente-norte');
    await f3.locator('[name="common-title"]').fill('R52-C01 Inverso');
    await f3.locator('[name="common-date"]').fill('20/12/2026');
    await addArtist(page, 'Duo Maré');
    await f3.locator('[name="total"]').fill('3000,009');
    await f3.locator('[name="total"]').blur();
    await f3.getByLabel('Por apresentação', { exact: true }).check();
    await f3.locator('[name="s0-price"]').fill('2000');
    await f3.locator('[name="s1-price"]').fill('1500');
    await f3.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    data = await saved();
    const invDeal = data.deals.find(d => d.shows.some(x => x.title === 'R52-C01 Inverso'));
    assert.equal(invDeal.total, 350000);
    assert.equal(invDeal.explicitTotal, null);
  } finally {
    await s.close();
  }
});

test('T05 (P08) · Parcelas por valor e percentual, base 5500, teto exato 5500,00 vs excesso 5500,01 e barra lateral', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page, saved } = s;
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Parcelas T05');
    await form.locator('[name="common-date"]').fill('19/12/2026');
    await form.locator('[name="s0-fee"]').fill('5500');

    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-parcel-percent]').fill('50');
    assert.equal(await form.locator('[data-parcel-amount]').inputValue(), '2.750,00');
    assert.equal(await page.locator('[data-preview-bar]').isVisible(), true);

    await form.locator('[data-parcel-amount]').fill('5500,01');
    await form.locator('[name="installmentDate"]').fill('15/12/2026');
    assert.match(await form.locator('[data-installment-status]').innerText(), /Excedem R\$\s*0,01/);
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await form.locator('.form-error').waitFor();
    assert.match(await form.locator('.form-error').innerText(), /ultrapassam/);

    await form.locator('[data-parcel-amount]').fill('5500,00');
    assert.equal(await form.locator('[data-parcel-percent]').inputValue(), '100');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    const data = await saved();
    const deal = data.deals.find(d => d.shows.some(x => x.title === 'Parcelas T05'));
    assert.equal(deal.installments[0].amount, 550000);
    assert.equal((deal.receipts ?? []).length, 0, 'Cadastrar parcela não cria recebimento');
  } finally {
    await s.close();
  }
});

test('T06 (P05) · Horários 1, 0130, 00:00, 06:59, 07:00, 25:70, limpar e D+1 independente por apresentação', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page } = s;
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="common-date"]').fill('06/12/2026');
    // Radar/Indisponibilidade: Luna Vale tem indisponibilidade expressa em 06/12/2026
    assert.match(await form.locator('[data-radar]').first().innerText(), /Indisponibilidade expressa/);

    await form.locator('[name="common-date"]').fill('18/12/2026');
    await addArtist(page, 'Banda Horizonte');

    const t0 = form.locator('[name="s0-time"]');
    const n0 = form.locator('.show-editor').nth(0).locator('.r52-night');
    const n1 = form.locator('.show-editor').nth(1).locator('.r52-night');

    await t0.fill('1');
    await t0.blur();
    assert.equal(await t0.inputValue(), '01:00');
    assert.equal(await n0.evaluate(e => e.classList.contains('night-relevant')), true);
    assert.equal(await n1.evaluate(e => e.classList.contains('night-relevant')), false, 'Destaque da 1ª não afeta a 2ª');

    await t0.fill('0130');
    await t0.blur();
    assert.equal(await t0.inputValue(), '01:30');

    await t0.fill('00:00');
    assert.equal(await n0.evaluate(e => e.classList.contains('night-relevant')), true);
    await t0.fill('06:59');
    assert.equal(await n0.evaluate(e => e.classList.contains('night-relevant')), true);

    await t0.fill('07:00');
    assert.equal(await n0.evaluate(e => e.classList.contains('night-relevant')), false);

    // Inválido 25:70
    await t0.fill('25:70');
    await t0.blur();
    assert.equal(await t0.getAttribute('aria-invalid'), 'true');
    assert.equal(await n0.evaluate(e => e.classList.contains('night-relevant')), false);

    // Limpar e testar D+1 na segunda apresentação
    await t0.fill('');
    await t0.blur();
    assert.equal(await t0.getAttribute('aria-invalid'), null);
    const t1 = form.locator('[name="s1-time"]');
    await t1.fill('02:00');
    await t1.blur();
    await n1.locator('input[type="checkbox"]').check();
    const txt1 = await n1.innerText();
    assert.match(txt1, /19\/12\/2026 às 02:00/);
    assert.equal((txt1.match(/Data efetiva/g) || []).length, 1);
    assert.equal(await form.locator('[name="common-date"]').inputValue(), '18/12/2026');
  } finally {
    await s.close();
  }
});

test('T07 (P09, P10) · Condições contextuais preservadas ao desmarcar, Rider modal/visualizar, navegação preservando rascunho e Descartar', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page, base } = s;
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="common-title"]').fill('Rascunho T07');

    // Rider: Luna Vale recebe referência padrão -> Visualizar nunca vazio + Personalizar
    await form.locator('[data-action="view-rider"][data-index="0"]').click();
    assert.match(await dialog(page).locator('.rider-preview').innerText(), /Rider técnico padrão/);
    await dialog(page).getByRole('button', { name: 'Fechar', exact: true }).click();

    await form.locator('[data-action="open-rider"][data-index="0"]').click();
    await dialog(page).locator('textarea[name="rider"]').fill('Rider personalizado T07');
    await dialog(page).getByRole('button', { name: 'Aplicar', exact: true }).click();
    assert.match(await form.locator('[data-condition-card="0"]').innerText(), /Rider personalizado T07/);

    // Condições começam recolhidas; marcar abre, digitar, desmarcar NÃO apaga silenciosamente!
    assert.equal(await form.locator('[name="s0-exclusivityScope"]').isVisible(), false);
    await form.locator('[name="s0-exclusiveOn"]').check();
    await form.locator('[name="s0-exclusivityScope"]').fill('Raio 100km');
    await form.locator('[name="s0-exclusiveOn"]').uncheck();
    assert.match(await form.locator('[data-condition-card="0"]').innerText(), /Dados mantidos no rascunho/);
    await form.locator('[name="s0-exclusiveOn"]').check();
    assert.equal(await form.locator('[name="s0-exclusivityScope"]').inputValue(), 'Raio 100km');

    // Navegar para Comercial e voltar ao Novo Show: rascunho preservado!
    await page.goto(base + '#comercial');
    await page.locator('.r5-list').waitFor();
    await page.goto(base + '#novo');
    await page.locator('#new-form').waitFor();
    assert.equal(await page.locator('[name="common-title"]').inputValue(), 'Rascunho T07');
    assert.equal(await page.locator('[name="s0-exclusivityScope"]').inputValue(), 'Raio 100km');

    // Descartar rascunho: Cancelar mantém tudo; Confirmar limpa rascunho
    await page.locator('[data-action="discard-draft"]').click();
    await dialog(page).getByRole('button', { name: 'Continuar editando' }).click();
    assert.equal(await page.locator('[name="common-title"]').inputValue(), 'Rascunho T07');

    await page.locator('[data-action="discard-draft"]').click();
    await dialog(page).locator('[data-action="confirm-discard"]').click();
    await page.locator('.r5-list').waitFor();
    await page.goto(base + '#novo');
    assert.equal(await page.locator('[name="common-title"]').inputValue(), '');
  } finally {
    await s.close();
  }
});

test('T08 (P11) · ADMIN cria próprio cliente e venda própria, usa cliente de Ana sem transferir, atribui a Ana e isola demais perfis', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'admin' });
  try {
    const { page, base, saved } = s;
    const form = page.locator('#new-form');

    // ADMIN default é Marina Costa (venda própria) — NÃO força selecionar Ana!
    assert.match(await form.locator('.owner-context > summary').innerText(), /Marina Costa.*ADMIN/);
    assert.equal(await form.locator('.owner-context').evaluate(el => el.open), false);

    // 1. ADMIN cria cliente próprio e salva venda própria
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[data-catalog="client"] [data-action="open-catalog"]').click();
    await dialog(page).locator('[data-catalog-key="name"]').fill('Cliente Próprio ADMIN');
    await dialog(page).getByRole('button', { name: 'Criar e usar cliente' }).click();
    await dialog(page).waitFor({ state: 'hidden' });
    await form.locator('[name="common-title"]').fill('Venda Própria ADMIN T08');
    await form.locator('[name="common-date"]').fill('21/12/2026');
    await form.locator('[name="s0-fee"]').fill('8000');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    let data = await saved();
    const ownClient = data.clients.find(c => c.name === 'Cliente Próprio ADMIN');
    assert.equal(ownClient.owner, 'admin');
    const ownDeal = data.deals.find(d => d.shows.some(x => x.title === 'Venda Própria ADMIN T08'));
    assert.equal(ownDeal.owner, 'admin');
    assert.equal(ownDeal.shows[0].history[0].by, 'admin');

    // 2. ADMIN usa cliente de Ana em venda própria sem transferir carteira de Ana
    await page.goto(base + '#novo');
    const f2 = page.locator('#new-form');
    await f2.locator('[name="s0-artist"]').selectOption('Banda Horizonte');
    await f2.locator('[name="clientId"]').selectOption('cliente-norte');
    assert.match(await f2.locator('[data-client-contact]').innerText(), /Carteira de Ana Torres/);
    await f2.locator('[name="common-title"]').fill('Venda Institucional Cliente Ana T08');
    await f2.locator('[name="common-date"]').fill('22/12/2026');
    await f2.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    data = await saved();
    const instDeal = data.deals.find(d => d.shows.some(x => x.title === 'Venda Institucional Cliente Ana T08'));
    assert.equal(instDeal.owner, 'admin');
    assert.equal(data.clients.find(c => c.id === 'cliente-norte').owner, 'ana');

    // 3. ADMIN atribui explicitamente venda a Ana -> owner 'ana', autoria 'admin'
    await page.goto(base + '#novo');
    const f3 = page.locator('#new-form');
    await f3.locator('.owner-context > summary').click();
    await f3.locator('[name="owner"]').selectOption('ana');
    await f3.locator('[name="s0-artist"]').selectOption('Duo Maré');
    await f3.locator('[name="clientId"]').selectOption('cliente-norte');
    await f3.locator('[name="common-title"]').fill('Venda Atribuída Ana T08');
    await f3.locator('[name="common-date"]').fill('23/12/2026');
    await f3.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    data = await saved();
    const delDeal = data.deals.find(d => d.shows.some(x => x.title === 'Venda Atribuída Ana T08'));
    assert.equal(delDeal.owner, 'ana');
    assert.equal(delDeal.shows[0].history[0].by, 'admin');

    // 4. Ana e Bruno NÃO veem venda própria de ADMIN nem cliente privado de ADMIN
    for (const actor of ['ana', 'bruno', 'manager', 'artist', 'lia']) {
      await role(page, actor);
      await page.goto(base + '#show/' + ownDeal.shows[0].id);
      await page.locator('main h1').waitFor();
      assert.doesNotMatch(await page.locator('main').innerText(), /Cliente Próprio ADMIN|8\.000,00/);
    }
  } finally {
    await s.close();
  }
});

test('T09 (P10, P12) · Salvar sem sinal mantém negociação; Salvar e confirmar por sinal com escopo parcial confirma só abrangida', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page, saved } = s;
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Confirmação T09');
    await form.locator('[name="common-date"]').fill('21/12/2026');
    await addArtist(page, 'Banda Horizonte');
    await form.locator('[name="total"]').fill('6000');

    // Salvar e confirmar -> Informar sinal abre painel de sinal na ficha
    await form.locator('.save-options > summary').click();
    await form.locator('.save-menu button[value="signal"]').click();
    await page.locator('.detail-body').waitFor();
    const sigForm = page.locator('[data-form="signal"]');
    await sigForm.waitFor();

    // Confirma SOMENTE a primeira apresentação (escopo parcial)
    const scopes = sigForm.locator('input[name="scope"]');
    assert.equal(await scopes.count(), 2);
    await scopes.nth(0).check();
    await scopes.nth(1).uncheck();
    await sigForm.getByLabel('Valor do sinal ocorrido').fill('2000');
    await sigForm.getByLabel('Data do pagamento', { exact: true }).fill('08/12/2026');
    await sigForm.getByRole('button', { name: 'Registrar sinal' }).click();
    await page.locator('.evidence-list').waitFor();

    const data = await saved();
    const deal = data.deals.find(d => d.shows.some(x => x.title === 'Confirmação T09'));
    assert.equal(Boolean(deal.shows[0].confirmedWith), true);
    assert.equal(Boolean(deal.shows[1].confirmedWith), false, 'Segunda apresentação não abrangida permanece em negociação');
    assert.equal(deal.evidence.length, 1);
  } finally {
    await s.close();
  }
});

test('P01 / P12 · Novo Show sem overflow horizontal e 0 violações axe WCAG 2.1 AA em 1440, 1024, 390 e 320px', async () => {
  for (const [label, device] of [['1440', desktop], ['1024', tablet], ['390', mobile], ['320', compact]]) {
    const s = await openOffline(device, { hash: 'novo', actor: 'ana' });
    try {
      const { page } = s;
      const form = page.locator('#new-form');
      await fits(page);
      await page.addScriptTag({ content: axe.source });
      const checkAxe = async (stage) => {
        const res = await page.evaluate(() => window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        }));
        assert.deepEqual(res.violations.map(v => [v.id, v.nodes.map(n => n.target)]), [], `Violações axe em ${label}px (${stage})`);
      };
      await checkAxe('vazio');

      await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
      await form.locator('[name="clientId"]').selectOption('cliente-norte');
      await form.locator('[name="common-title"]').fill('Auditoria Responsiva');
      await form.locator('[name="common-date"]').fill('17/12/2026');
      await form.locator('[name="common-venueId"]').selectOption('aurora');
      await addArtist(page, 'Banda Horizonte');
      await form.locator('[name="s1-time"]').fill('01:00');
      await form.locator('[name="s1-time"]').blur();
      await fits(page);
      await checkAxe('preenchido-pacote-madrugada');
    } finally {
      await s.close();
    }
  }
});
