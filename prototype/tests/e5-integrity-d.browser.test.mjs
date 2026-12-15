import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, mobile, setup } from './browser-support.mjs';
import { HO05_STORAGE } from '../src/ho05-demo.mjs';
import { NINE_TEAM_ID } from '../src/teams.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const REPO_ROOT = path.resolve(ROOT, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const EVIDENCE_DIR = path.resolve(REPO_ROOT, 'reviews', 'evidence', 'e5-consolidation-integrity');

const BASE_6E1C04C = '6e1c04c268901919ec4568b4cf0abde3efc71c95';

let runtime;
before(async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  runtime = await setup();
});
after(async () => runtime?.close());

function gitHtml(commit) {
  return execFileSync('git', ['show', `${commit}:prototype/offline/nine-shows-demo-ho05.html`], {
    cwd: REPO_ROOT,
    maxBuffer: 40 * 1024 * 1024,
    encoding: 'utf8',
  });
}

async function runAxe(page, label) {
  await page.addScriptTag({ content: axe.source });
  const res = await page.evaluate(async () =>
    window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }),
  );
  assert.equal(
    res.violations.length,
    0,
    `Axe WCAG 2.1 AA em "${label}": ${res.violations.map((v) => v.id + ': ' + v.help).join('; ')}`,
  );
}

async function assertNoOverflow(page, label) {
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(ov <= 1, `Sem overflow horizontal em "${label}" (scrollWidth - innerWidth = ${ov}px)`);
}

test('Checkpoint D Browser 1 · Upgrade real do HTML HO05 publicado em 6e1c04c para o atual (+ cadeia 0cb8ccd1->e5e88de->aec6c16->6e1c04c->novo) preservando estado e reload idempotente', async () => {
  const htmlV3 = gitHtml('0cb8ccd1');
  const htmlContam = gitHtml('e5e88de');
  const htmlAec = gitHtml('aec6c16');
  const htmlBase = gitHtml(BASE_6E1C04C);
  const htmlNew = await fs.readFile(HO05_HTML, 'utf8');

  assert.ok(htmlBase.length > 500000, 'HTML publicado em 6e1c04c carregado integralmente');
  assert.notEqual(htmlBase, htmlNew, 'HTML novo difere da base 6e1c04c');

  // 1) Upgrade direto real 6e1c04c -> novo com interação pela UI antes do upgrade
  {
    const origin = 'http://offline-e5-int-d-6e1c04c.test/';
    let currentHtml = htmlBase;
    const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await context.route('**/*', (route) => {
      if (route.request().url().startsWith(origin)) {
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: currentHtml });
      }
      return route.abort();
    });

    try {
      await page.goto(origin + '#comercial', { waitUntil: 'load' });
      await page.waitForSelector('main');
      await page.evaluate(
        ({ rk, ctx }) => {
          localStorage.setItem(rk, 'admin');
          localStorage.setItem(rk + '-ctx', ctx);
        },
        { rk: HO05_STORAGE.roleKey, ctx: NINE_TEAM_ID },
      );
      await page.goto(origin + '?step=base#novo', { waitUntil: 'load' });
      await page.waitForSelector('#new-form');

      // Criar negociação futura legítima pela UI no bundle 6e1c04c
      await page.selectOption('select[name="s0-artist"]', 'DJ Aimi');
      await page.selectOption('select[name="clientId"]', 'ho05-cli-sul');
      await page.fill('input[name="common-title"]', 'Show Criado em 6e1c04c');
      await page.fill('input[name="common-date"]', '27/12/2026');
      await page.selectOption('select[name="s0-pricingType"]', 'fee');
      await page.fill('input[name="s0-fee"]', '9500,00');
      await page.click('#new-form button[type="submit"]:not([value])');
      await page.waitForSelector('.detail-body');

      // Inserir marcador de negociação passada não confirmada (15/11/2026) no estado de 6e1c04c (onde ADV16 ainda não expirava no boot)
      await page.goto(origin + '?step=base2#novo', { waitUntil: 'load' });
      await page.waitForSelector('#new-form');
      await page.selectOption('select[name="s0-artist"]', 'Jhow');
      await page.selectOption('select[name="clientId"]', 'ho05-cli-sul');
      await page.fill('input[name="common-title"]', 'Negociacao Passada 6e1c04c');
      await page.fill('input[name="common-date"]', '15/11/2026');
      await page.click('#new-form button[type="submit"]:not([value])');
      await page.waitForSelector('.detail-body');

      const beforeUpgrade = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
      const pastBefore = beforeUpgrade.deals.flatMap((d) => d.shows).find((s) => s.title === 'Negociacao Passada 6e1c04c');
      assert.equal(pastBefore.phase, 'active', 'Em 6e1c04c a negociação passada permanecia ativa antes do upgrade');

      // Trocar para o NOVO HTML da branch prototype/e5-consolidation-integrity SEM limpar localStorage!
      currentHtml = htmlNew;
      await page.goto(origin + '?step=new#inicio', { waitUntil: 'load' });
      await page.locator('main h1').waitFor();

      const snap1 = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
      const parsed1 = JSON.parse(snap1);
      assert.equal(parsed1.ho05SchemaVersion, 4, 'Schema v4 preservado após upgrade 6e1c04c -> novo');

      const futureAfter = parsed1.deals.flatMap((d) => d.shows).find((s) => s.title === 'Show Criado em 6e1c04c');
      const pastAfter = parsed1.deals.flatMap((d) => d.shows).find((s) => s.title === 'Negociacao Passada 6e1c04c');
      assert.ok(futureAfter, 'Show criado em 6e1c04c preservado sem reset');
      assert.equal(futureAfter.phase, 'active', 'Negociação futura permanece ativa após upgrade');
      assert.ok(pastAfter, 'Negociação passada preservada sem perda');
      assert.equal(pastAfter.phase, 'expired', 'ADV16: negociação passada de 15/11/2026 expira automaticamente ao subir o novo HTML');

      // Reload 100% idempotente
      await page.reload();
      await page.locator('main h1').waitFor();
      const snap2 = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
      assert.equal(snap2, snap1, 'Reload após upgrade 6e1c04c -> novo é 100% idempotente');

      // Rotas principais sem erro, sem overflow e com axe limpo
      for (const hash of ['#inicio', '#comercial', '#financeiro', '#notificacoes', '#relatorios']) {
        await page.goto(origin + '?step=new' + hash);
        await page.locator('main h1').waitFor();
        await assertNoOverflow(page, 'Upgrade 6e1c04c ' + hash);
        await runAxe(page, 'Upgrade 6e1c04c ' + hash);
      }

      await page.screenshot({
        path: path.join(EVIDENCE_DIR, 'd01-upgrade-6e1c04c-reports-1440.png'),
        fullPage: false,
      });
      assert.deepEqual(errors, [], `Sem erros durante upgrade 6e1c04c -> novo: ${errors.join(' | ')}`);
    } finally {
      await context.close();
    }
  }

  // 2) Cadeia histórica completa 0cb8ccd1 -> e5e88de -> aec6c16 -> 6e1c04c -> novo
  {
    const origin = 'http://offline-e5-int-d-chain.test/';
    let currentHtml = htmlV3;
    const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await context.route('**/*', (route) => {
      if (route.request().url().startsWith(origin)) {
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: currentHtml });
      }
      return route.abort();
    });

    try {
      await page.goto(origin + '#financeiro/ho05-jhow-show', { waitUntil: 'load' });
      await page.waitForSelector('main');
      await page.evaluate((key) => { localStorage.setItem(key, 'bruno'); }, HO05_STORAGE.roleKey);
      await page.goto(origin + '?v=v3#financeiro/ho05-jhow-show', { waitUntil: 'load' });
      await page.getByRole('button', { name: 'Responsabilidades do Show' }).click();
      const scopeDlg = page.getByRole('dialog').last();
      await scopeDlg.locator('select[name="finance"]').selectOption('external');
      await scopeDlg.getByRole('button', { name: 'Salvar' }).click();
      await scopeDlg.waitFor({ state: 'hidden' });
      await page.evaluate((key) => {
        const raw = JSON.parse(localStorage.getItem(key));
        raw.deals[0].terms = (raw.deals[0].terms || '') + ' [CHAIN-D-MARKER]';
        const jhow = raw.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show');
        jhow.financeScope = 'external';
        delete jhow.financeTeamId;
        jhow.economicTerms = [];
        delete jhow.confirmedEconomicSnapshot;
        localStorage.setItem(key, JSON.stringify(raw));
      }, HO05_STORAGE.stateKey);

      currentHtml = htmlContam;
      await page.goto(origin + '?v=e5e88de#financeiro', { waitUntil: 'load' });
      await page.locator('main h1').waitFor();

      currentHtml = htmlAec;
      await page.goto(origin + '?v=aec6c16#financeiro/taxas', { waitUntil: 'load' });
      await page.locator('main h1').waitFor();

      currentHtml = htmlBase;
      await page.goto(origin + '?v=6e1c04c#relatorios', { waitUntil: 'load' });
      await page.locator('main h1').waitFor();

      currentHtml = htmlNew;
      await page.goto(origin + '?v=new#relatorios', { waitUntil: 'load' });
      await page.locator('main h1').waitFor();

      const snapA = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
      const parsedA = JSON.parse(snapA);
      assert.equal(parsedA.ho05SchemaVersion, 4);
      assert.match(parsedA.deals[0].terms, /CHAIN-D-MARKER/);
      assert.equal(
        parsedA.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show').financeTeamId,
        null,
        'Reparo v4 preservado ao atravessar 0cb8ccd1 -> e5e88de -> aec6c16 -> 6e1c04c -> novo',
      );

      await page.reload();
      await page.locator('main h1').waitFor();
      const snapB = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
      assert.equal(snapB, snapA, 'Cadeia completa é idempotente após reload');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('Checkpoint D Browser 2 · Validação visual desktop (1440/1024) e mobile (390/320), teclado, modal, CSV real e jornada com dados novos pela UI (incluindo criação de cliente por vendedor)', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const origin = 'http://offline-e5-int-d-visual.test/';
  const context = await runtime.browser.newContext({
    ...desktop,
    offline: true,
    locale: 'pt-BR',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await context.route('**/*', (route) => {
    if (route.request().url().startsWith(origin)) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    }
    return route.abort();
  });

  try {
    // 1) Jornada com dados novos pela UI como vendedor comum (Samyr): criar NOVO CLIENTE via modal (regressão corrigida!) + novo Show + confirmar contrato!
    await page.goto(origin + '#novo', { waitUntil: 'load' });
    await page.evaluate(
      ({ rk, ctx }) => {
        localStorage.setItem(rk, 'samyr');
        localStorage.setItem(rk + '-ctx', ctx);
      },
      { rk: HO05_STORAGE.roleKey, ctx: NINE_TEAM_ID },
    );
    await page.reload();
    await page.waitForSelector('#new-form');

    await page.click('[data-catalog="client"] [data-action="open-catalog"]');
    const cliDlg = page.locator('dialog[open].catalog-modal');
    await cliDlg.waitFor();
    await cliDlg.locator('[data-catalog-key="name"]').fill('Produtora Nova UI Checkpoint D');
    await cliDlg.locator('[data-catalog-key="telephone"]').fill('+55 11 97777-4321');
    await cliDlg.getByRole('button', { name: 'Criar e usar cliente' }).click();
    await cliDlg.waitFor({ state: 'hidden' });

    await page.selectOption('select[name="s0-artist"]', 'DJ Aimi');
    await page.fill('input[name="common-title"]', 'Festival UI Checkpoint D');
    await page.fill('input[name="common-date"]', '28/12/2026');
    await page.selectOption('select[name="s0-pricingType"]', 'breakdown');
    await page.fill('input[name="s0-fee"]', '12000,00');
    await page.fill('input[name="s0-logistics"]', '2000,00');
    await page.click('#new-form details:has(button[value="contract"]) summary');
    await page.click('#new-form button[type="submit"][value="contract"]');

    await page.waitForSelector('dialog[open]');
    await page.click('dialog[open] [data-action="sample-contract"]');
    await page.check('dialog[open] input[name="signed"]');
    await page.click('dialog[open] button[type="submit"]');
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');

    // 2) Como ADMIN Nine em #relatorios: teclado em abas/KPIs, modal de composição e exportação CSV real!
    await page.evaluate(
      ({ rk, ctx }) => {
        localStorage.setItem(rk, 'admin');
        localStorage.setItem(rk + '-ctx', ctx);
      },
      { rk: HO05_STORAGE.roleKey, ctx: NINE_TEAM_ID },
    );
    await page.goto(origin + '?as=admin#relatorios', { waitUntil: 'load' });
    await page.waitForSelector('[data-reports-root]');
    await page.selectOption('select[name="period"]', 'all');
    await page.selectOption('select[name="scope"]', 'all');

    // Navegação por teclado na aba Comercial e abertura de modal de composição
    const comTab = page.locator('[data-action="report-tab"][data-tab="commercial"]');
    await comTab.focus();
    await page.keyboard.press('Enter');
    assert.equal(await comTab.getAttribute('aria-selected'), 'true');

    const detailBtn = page.locator('[data-report-kpi="sold"] [data-action="report-open-source"]');
    await detailBtn.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-ux04-modal-body]');
    assert.match(await page.locator('[data-ux04-modal-body]').innerText(), /Festival UI Checkpoint D/);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-modal-action="export-all"]'),
    ]);
    const csvText = await fs.readFile(await download.path(), 'utf8');
    assert.match(csvText, /Festival UI Checkpoint D/);
    assert.match(csvText, /14000,00/);

    await page.keyboard.press('Escape');
    await page.locator('[data-ux04-modal-body]').waitFor({ state: 'hidden' });

    // 3) Validação visual & a11y em 1024, 390 e 320 px (1440 já coberto no teste D1)
    for (const [label, vp, file] of [
      ['Desktop 1024', { width: 1024, height: 900 }, 'd02-reports-desktop-1024.png'],
      ['Mobile 390', mobile.viewport, 'd03-reports-mobile-390.png'],
      ['Mobile 320', { width: 320, height: 740 }, 'd04-reports-mobile-320.png'],
    ]) {
      await page.setViewportSize(vp);
      await page.goto(origin + '#relatorios');
      await page.waitForSelector('[data-reports-root]');
      await assertNoOverflow(page, label + ' #relatorios');
      await runAxe(page, label + ' #relatorios');
      await page.screenshot({ path: path.join(EVIDENCE_DIR, file), fullPage: false });
    }

    assert.deepEqual(errors, [], `Sem erros durante validação visual/teclado/CSV: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
});
