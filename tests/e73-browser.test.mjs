import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { artist, client, key, venue, workspace } from '../scripts/fixture-ids.mjs';

const origin = process.env.E7_ORIGIN;
const password = process.env.E7_FIXTURE_PASSWORD;
const output = process.env.E7_SCREENSHOTS;
assert(origin && password, 'Use o .env.local sintético.');

async function openBrowser() {
  return chromium.launch({ executablePath: process.env.E7_CHROMIUM || undefined, timeout: 15000 });
}

async function signIn(page, user) {
  await page.goto(origin + '/login');
  await page.getByLabel('E-mail').fill(user + '@nine.example');
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(origin + '/inicio');
}

async function checkAccessibilityAndLayout(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `${label}: overflow horizontal detectado (${overflow}px)`);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  assert.equal(
    axe.violations.length,
    0,
    `${label}: violações Axe encontradas: ${JSON.stringify(axe.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))}`,
  );
}

async function shot(page, file) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: `${output}/${file}`, fullPage: true });
}

async function apiPost(path, payload, cookie) {
  const res = await fetch(origin + '/api/foundation/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(payload),
  });
  const body = await res.json();
  assert.equal(res.status, 200, `${path}: ${res.status} ${JSON.stringify(body)}`);
  return { res, body };
}

async function apiLogin(user) {
  const { res } = await apiPost('login', { email: user + '@nine.example', password });
  return res.headers.get('set-cookie').split(';')[0];
}

test('E7.3 Browser E2E · Mesa Financeiro (UX-01-A), Conferência de Sinal, Baixa de Obrigações, Fechamento v1, PDF do Artista, Taxas de equipes, Axe 0 e Mobile 390/320/1024', async () => {
  // Prepara 1 Show novo confirmado (1.500 cachê, sinal 500, parcela 1.000, custo 300) para percorrer UI de ponta a ponta
  const adminCookie = await apiLogin('admin');
  const sellerCookie = await apiLogin('vendedor');
  const elisaCookie = await apiLogin('segunda');
  await apiPost('command', { action: 'context', teamId: null }, adminCookie);
  await apiPost('command', { action: 'context', teamId: workspace.nine }, elisaCookie);

  const showTitle = 'Festival Financeiro E2E ' + randomUUID().slice(0, 4);
  const { body: dealCreated } = await apiPost('command', {
    action: 'deal.create',
    context: workspace.nine,
    teamId: workspace.nine,
    clientId: client.seller,
    priceMode: 'INDIVIDUAL',
    installments: [
      { source: 'amount', amount: '500,00', dueDate: '2027-10-01' },
      { source: 'amount', amount: '1000,00', dueDate: '2027-10-10' },
    ],
    shows: [
      {
        artistId: artist.nine,
        title: showTitle,
        venueId: venue.common,
        commercialDate: '2027-10-15',
        clockTime: '21:00',
        pricingComposition: 'FEE',
        fee: '1500,00',
      },
    ],
  }, sellerCookie);

  const dealRes = await fetch(origin + '/api/foundation/deals/' + dealCreated.id, { headers: { cookie: sellerCookie } });
  const deal = await dealRes.json();
  const showId = deal.shows[0].id;

  await apiPost('command', {
    action: 'evidence.signal.record',
    context: workspace.nine,
    dealId: dealCreated.id,
    dealRevision: deal.revision,
    requestId: 'e2e-sig-' + randomUUID().slice(0, 8),
    showIds: [showId],
    amount: '500,00',
    paidAt: '2027-10-01',
  }, sellerCookie);

  const dealAfter = await (await fetch(origin + '/api/foundation/deals/' + dealCreated.id, { headers: { cookie: adminCookie } })).json();
  await apiPost('command', {
    action: 'production.assign',
    context: null,
    showId,
    showRevision: dealAfter.shows[0].revision,
    productionMode: 'INTERNAL',
    productionTeamId: workspace.nine,
    productionResponsiblePersonId: key(102),
    financeMode: 'INTERNAL',
    financeTeamId: workspace.nine,
  }, adminCookie);

  await apiPost('command', {
    action: 'production.entry.save',
    context: workspace.nine,
    showId,
    area: 'producao',
    kind: 'EXPENSE',
    description: 'Equipe de palco',
    amount: '300,00',
    receiverId: key(102),
  }, elisaCookie);

  const browser = await openBrowser();
  try {
    // 1) Desktop 1440px · Financeiro lista + Aba Taxas de equipes + Mesa do Show -> Fechamento v1
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await signIn(page, 'financeiro');

    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.waitForURL(origin + '/financeiro');
    await page.getByRole('heading', { name: 'Financeiro' }).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Financeiro lista 1440');
    await shot(page, 'E73-01-financeiro-lista-1440.png');

    // Aba Taxas de equipes
    const tabFees = page.getByRole('tab', { name: /Taxas de equipes/i });
    await tabFees.click();
    await page.getByRole('region', { name: /Conferência consolidada de Taxas de equipes/i }).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Taxas de equipes 1440');
    await shot(page, 'E73-02-taxas-equipes-1440.png');

    // Volta para aba Shows e abre o Show criado
    await page.getByRole('tab', { name: /Shows/i }).click();
    await page.getByRole('link', { name: new RegExp(showTitle) }).click();
    await page.waitForURL(origin + '/financeiro/' + showId);
    await page.getByRole('heading', { name: showTitle }).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Financeiro Show aberto 1440');
    await shot(page, 'E73-03-financeiro-show-1440.png');

    // Confirma sinal 500 -> Parcela 2 libera "Marcar recebido" (1.000) -> clica "Marcar recebido"
    await page.getByRole('button', { name: 'Confirmar sinal' }).click();
    await page.getByText(/Sinal confirmado/).waitFor();
    await page.getByRole('button', { name: 'Marcar recebido' }).click();
    await page.getByText(/Parcela 2 marcada como recebida/).waitFor();

    // Paga custo da Produção (300,00) via modal nativo <dialog>
    await page.getByRole('tab', { name: 'Pagamentos', exact: true }).click();
    await page.getByRole('button', { name: 'Pagar', exact: true }).click();
    const dlg = page.locator('dialog[open]');
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(/Pagamento de custo registrado/).waitFor();

    // Edita condições econômicas: Fee 5% (75) e Comissão 5% (75) -> carreira 1.050 (525 cada)
    await page.getByRole('button', { name: 'Editar condições econômicas' }).click();
    await dlg.waitFor();
    await dlg.getByLabel('Fee Nine (%)').fill('5');
    await dlg.getByLabel('Comissão (%)').fill('5');
    await dlg.getByRole('button', { name: 'Confirmar' }).click();
    await page.getByText(/Condições econômicas do Show atualizadas/).waitFor();

    // Acerta Fee próprio (PF-C05) + paga Comissão e ambas participações da carreira via ação direta!
    await page.getByRole('button', { name: 'Acertar Fee próprio' }).click();
    await page.getByText(/Fee próprio acertado/).waitFor();
    for (let i = 0; i < 3; i++) {
      const btn = page.getByRole('button', { name: 'Marcar como pago' }).first();
      await btn.waitFor();
      await btn.click();
      await page.waitForTimeout(350);
    }

    // Fecha apresentação v1 e gera PDF privado do Artista!
    const closeBtn = page.getByRole('button', { name: /Fechar apresentação/i }).first();
    await closeBtn.waitFor();
    await closeBtn.click();
    await page.getByText(/Fechamento v1 concluído/).waitFor();
    await checkAccessibilityAndLayout(page, 'E73 Financeiro Show fechado 1440');
    await shot(page, 'E73-04-financeiro-fechado-1440.png');
    await ctx.close();

    // 2) Artista (Sol da Serra) vê "Meus demonstrativos fechados" no /inicio e baixa seu próprio PDF!
    const artistCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const artistPage = await artistCtx.newPage();
    await signIn(artistPage, 'artista');
    await artistPage.getByRole('heading', { name: 'Meus demonstrativos fechados' }).waitFor();
    assert.equal(await artistPage.getByRole('link', { name: 'Financeiro', exact: true }).count(), 0, 'Artista não vê menu Financeiro');
    await checkAccessibilityAndLayout(artistPage, 'E73 Artista Home PDF 1440');
    await shot(artistPage, 'E73-05-artista-home-pdf-1440.png');
    await artistCtx.close();

    // 3) Mobile 390px + 320px + Tablet 1024px (0 overflow horizontal, Axe 0)
    for (const [w, h, shotList, shotShow] of [
      [390, 844, 'E73-06-financeiro-lista-390.png', 'E73-07-financeiro-show-390.png'],
      [320, 700, null, null],
      [1024, 680, null, null],
    ]) {
      const mCtx = await browser.newContext({ viewport: { width: w, height: h } });
      const mPage = await mCtx.newPage();
      await signIn(mPage, 'financeiro');
      await mPage.goto(origin + '/financeiro');
      await mPage.getByRole('heading', { name: 'Financeiro' }).waitFor();
      await checkAccessibilityAndLayout(mPage, `E73 Financeiro lista ${w}px`);
      if (shotList) await shot(mPage, shotList);
      await mPage.goto(origin + '/financeiro/' + showId);
      await mPage.getByRole('heading', { name: showTitle }).waitFor();
      await checkAccessibilityAndLayout(mPage, `E73 Financeiro show ${w}px`);
      if (shotShow) await shot(mPage, shotShow);
      await mPage.getByRole('tab', { name: 'Pagamentos', exact: true }).click();
      await checkAccessibilityAndLayout(mPage, `V80 Financeiro pagamentos ${w}px`);
      await mCtx.close();
    }
  } finally {
    await browser.close();
  }
});
