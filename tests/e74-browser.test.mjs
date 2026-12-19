import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const origin = process.env.E7_ORIGIN;
const password = process.env.E7_FIXTURE_PASSWORD;
const executablePath = process.env.E7_CHROMIUM || undefined;
const shotDir = process.env.E7_SCREENSHOTS || null;
assert(origin && password, 'Execute com o .env.local sintético.');

async function saveShot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, name), fullPage: true });
}

async function assertCleanA11yAndOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, `Sem overflow horizontal em ${label}`);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  assert.equal(axe.violations.length, 0, `Axe em ${label}: ${JSON.stringify(axe.violations.map(v => v.id))}`);
}

async function uiLogin(page, email) {
  await page.goto(origin + '/login', { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await Promise.all([
    page.waitForURL(url => !url.pathname.startsWith('/login')),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState('networkidle');
}

test('E7.4 Relatórios Browser E2E · UX-04 R3, gráficos sincronizados, modal, V55, Minhas comissões, Axe 0 e responsividade 1440/1024/390/320', async () => {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    // 1. ADMIN 1440×900
    const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctxAdmin.newPage();
    await uiLogin(page, 'admin@nine.example');
    await page.goto(origin + '/relatorios?period=all&scope=all', { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Relatórios' }).waitFor();
    await assertCleanA11yAndOverflow(page, 'E74 admin overview 1440');
    await saveShot(page, 'E74-01-relatorios-geral-1440.png');

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Exportar CSV', exact: true }).click();
    const csv = fs.readFileSync(await (await download).path(), 'utf8');
    assert(csv.startsWith('\uFEFFIndicador;Catálogo;Registro;Detalhe;Data pertinente;'));
    assert(csv.trim().split('\r\n').length > 1);
    assert.match(csv, /R\$\s*[0-9.]+,\d{2}/);
    assert.doesNotMatch(csv, /@pix\.example|FICTICIO-81/i);

    // G71-02 · o mesmo recorte em tela e no arquivo, incluindo as linhas sem cachê conhecido.
    await page.getByRole('tab', { name: 'Artistas' }).click();
    const ticket = page.locator('.rep-kpi').filter({ hasText: 'Ticket cachê' }).first();
    await ticket.locator('.rep-kpi-btn').click();
    await page.getByRole('tab', { name: 'Artistas', selected: true }).waitFor();
    await page.locator('.rep-kpi.selected').filter({ hasText: 'Ticket cachê' }).waitFor();
    await page.getByText('Atualizando…').waitFor({ state: 'hidden' });
    await page.evaluate(() => window.scrollTo(0, 0));
    if (shotDir) await page.screenshot({ path: path.join(shotDir, 'V82-ticket-1440.png') });
    const exported = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Exportar CSV', exact: true }).click();
    const rows = fs.readFileSync(await (await exported).path(), 'utf8').trim().split('\r\n').slice(1);
    assert(rows.length && rows.every(row => row.startsWith('Ticket médio de cachê;M10;')));
    const cents = value => BigInt(value.replace(/[^0-9]/g, ''));
    const known = rows.filter(row => /;"R\$\s*[\d.]+,\d{2}"$/.test(row))
      .map(row => cents(row.slice(row.lastIndexOf(';') + 1)));
    assert(known.length > 0);
    const total = known.reduce((sum, value) => sum + value, 0n);
    const count = BigInt(known.length);
    assert.equal(cents(await ticket.locator('strong').innerText()), (2n * total + count) / (2n * count));
    const drill = ticket.locator('.rep-kpi-detail');
    assert((await drill.innerText()).includes('(' + rows.length + ')'));
    await drill.click();
    await page.locator('dialog[open]').waitFor();
    await page.getByRole('button', { name: 'Voltar aos filtros' }).click();
    await page.locator('dialog[open]').waitFor({ state: 'detached' });
    await page.getByRole('tab', { name: 'Visão geral' }).click();
    await page.getByRole('tab', { name: 'Visão geral', selected: true }).waitFor();
    await page.getByText('Atualizando…').waitFor({ state: 'hidden' });

    // Clique em cartão KPI seleciona gráfico SEM abrir modal!
    await page.getByRole('button', { name: /Recebimentos/i }).first().click();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('dialog[open]').count(), 0, 'Clique no KPI não deve abrir modal');

    // Alterna Barras e abre modal contextual Ver registros
    await page.getByRole('button', { name: 'Barras' }).first().click();
    await page.getByRole('button', { name: /Ver registros/i }).first().click();
    await page.locator('dialog[open]').waitFor();
    await saveShot(page, 'E74-03-relatorios-modal-1440.png');
    await page.getByRole('button', { name: 'Voltar aos filtros' }).click();
    await page.locator('dialog[open]').waitFor({ state: 'detached' });

    // Aba Comercial (Ranking V55)
    await page.getByRole('tab', { name: 'Comercial' }).click();
    await page.getByRole('heading', { name: 'Ranking comercial' }).waitFor();
    await page.getByText('Atualizando…').waitFor({ state: 'hidden' });
    await saveShot(page, 'E74-02-relatorios-comercial-1440.png');

    // Aba Financeiro
    await page.getByRole('tab', { name: 'Financeiro' }).click();
    await page.getByRole('heading', { name: /Recebido do contratante/i }).waitFor();
    await page.getByText('Atualizando…').waitFor({ state: 'hidden' });
    await saveShot(page, 'E74-04-relatorios-financeiro-1440.png');

    // Aba Custos e distribuição
    await page.getByRole('tab', { name: 'Custos e distribuição' }).click();
    await page.getByRole('heading', { name: /Despesas e custos pagos/i }).waitFor();
    await page.getByText('Atualizando…').waitFor({ state: 'hidden' });
    await saveShot(page, 'E74-05-relatorios-custos-1440.png');

    // Responsivo 1024×640
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.getByRole('tab', { name: 'Comercial' }).click();
    await page.waitForLoadState('networkidle');
    await assertCleanA11yAndOverflow(page, 'E74 admin commercial 1024');
    await saveShot(page, 'E74-08-relatorios-comercial-1024.png');

    // Mobile 390×844 e 320×568
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('tab', { name: 'Visão geral' }).click();
    await page.getByRole('tab', { name: 'Visão geral', selected: true }).waitFor();
    await page.waitForLoadState('networkidle');
    await assertCleanA11yAndOverflow(page, 'E74 admin overview 390');
    await saveShot(page, 'E74-07-relatorios-geral-390.png');

    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForLoadState('networkidle');
    await assertCleanA11yAndOverflow(page, 'E74 admin overview 320');
    await ctxAdmin.close();

    // 2. Vendedor (UX4-COM-01 Minhas comissões)
    const ctxSeller = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const sPage = await ctxSeller.newPage();
    await uiLogin(sPage, 'vendedor@nine.example');
    await sPage.goto(origin + '/relatorios?period=all&tab=commissions', { waitUntil: 'networkidle' });
    await sPage.getByRole('heading', { name: 'Extrato pessoal de comissões' }).waitFor();
    await assertCleanA11yAndOverflow(sPage, 'E74 seller commissions 1440');
    await saveShot(sPage, 'E74-06-relatorios-vendedor-comissoes-1440.png');
    await ctxSeller.close();
  } finally {
    await browser.close();
  }
});
