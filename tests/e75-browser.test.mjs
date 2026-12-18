import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const origin = process.env.E7_ORIGIN;
const target = process.env.E7_HTTP_TEST_TARGET ?? origin;
const password = process.env.E7_FIXTURE_PASSWORD;
const executablePath = process.env.E7_CHROMIUM || undefined;
const shotDir = process.env.E7_SHOT_DIR ?? join(process.cwd(), 'reviews/evidence/e7-5');
assert(origin && password, 'Execute com .env.local sintético.');
mkdirSync(shotDir, { recursive: true });

async function loginUi(page, email) {
  await page.goto(`${target}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await Promise.all([
    page.waitForURL('**/inicio'),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState('networkidle');
}

async function checkAxe(page, label) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
  assert.equal(
    severe.length,
    0,
    `Axe (${label}) encontrou ${severe.length} violações graves: ${JSON.stringify(severe.map(v => ({ id: v.id, nodes: v.nodes.length })))}`,
  );
}

async function assertNoOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert(overflow <= 2, `Overflow horizontal (${label}): ${overflow}px`);
}

test('E7.5 Browser/Axe · sino, /inicio integrado e /notificacoes (1440/1024/390/320)', async () => {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // Desktop 1440 · Financeiro (tem ações pendentes reais criadas pelo E7.5 HTTP!)
    await loginUi(page, 'financeiro@nine.example');
    await assertNoOverflow(page, 'inicio-1440');
    await checkAxe(page, 'inicio-1440');
    const bellLink = page.locator('a[href="/notificacoes"]').first();
    await bellLink.waitFor({ state: 'visible' });
    await page.screenshot({ path: join(shotDir, 'E75-inicio-financeiro-1440.png'), fullPage: true });

    await Promise.all([
      page.waitForURL('**/notificacoes'),
      bellLink.click(),
    ]);
    await page.waitForLoadState('networkidle');
    await assertNoOverflow(page, 'notificacoes-1440');
    await checkAxe(page, 'notificacoes-1440');
    await page.screenshot({ path: join(shotDir, 'E75-notificacoes-1440.png'), fullPage: true });

    // Interação real: Marcar lida (sem remover pendência!) + sincronizar outbox mock
    const readBtn = page.getByRole('button', { name: 'Marcar lida' }).first();
    if (await readBtn.isVisible().catch(() => false)) {
      await readBtn.click();
      await page.waitForTimeout(400);
      await page.waitForLoadState('networkidle');
    }

    // Tablet 1024
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.reload({ waitUntil: 'networkidle' });
    await assertNoOverflow(page, 'notificacoes-1024');
    await checkAxe(page, 'notificacoes-1024');

    // Mobile 390
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    await assertNoOverflow(page, 'notificacoes-390');
    await checkAxe(page, 'notificacoes-390');
    await page.screenshot({ path: join(shotDir, 'E75-notificacoes-390.png'), fullPage: true });

    // Ultra-estreito 320
    await page.setViewportSize({ width: 320, height: 740 });
    await page.reload({ waitUntil: 'networkidle' });
    await assertNoOverflow(page, 'notificacoes-320');
    await checkAxe(page, 'notificacoes-320');

    // ADMIN 1440
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginUi(page, 'admin@nine.example');
    await page.goto(`${target}/notificacoes`, { waitUntil: 'networkidle' });
    await assertNoOverflow(page, 'notificacoes-admin-1440');
    await checkAxe(page, 'notificacoes-admin-1440');
    await page.screenshot({ path: join(shotDir, 'E75-notificacoes-admin-1440.png'), fullPage: true });

    await ctx.close();
  } finally {
    await browser.close();
  }
});
