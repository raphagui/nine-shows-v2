import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, setup } from './browser-support.mjs';
import { ARTISTS, ROLES, addDeal, addEvidence, blankShow, configureEnvironment } from '../src/domain.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';
import { transferArtistTeam } from '../src/teams.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const EVIDENCE_DIR = path.resolve(ROOT, '..', 'reviews', 'evidence', 'ux03b-integrity');

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

function buildMultiArtistHo05State() {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    const state = ho05Seed();
    transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', {
      reason: 'Ensaio equipe multiartista R10-R13',
    });
    const dealJhowExt = addDeal(state, 'samyr', {
      clientId: state.clients[0].id,
      terms: 'Show Jhow na Equipe DJ Alexia',
      shows: [
        {
          ...blankShow(),
          artist: 'Jhow',
          title: 'Show Jhow Equipe Multi',
          date: '2026-12-26',
          time: '22:00',
          pricingMode: 'fee',
          price: '6000,00',
          fee: '6000,00',
        },
      ],
    });
    addEvidence(state, dealJhowExt, 'samyr', {
      type: 'contract',
      scope: [dealJhowExt.shows[0].id],
      signed: true,
      file: 'ctr-jhow-multi.pdf',
    });
    return { state, jhowExtShowId: dealJhowExt.shows[0].id };
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

async function createPage(origin, html, viewport = desktop) {
  const context = await runtime.browser.newContext({ ...viewport, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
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
  return { context, page, errors };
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

test('Checkpoint B browser · R10/R11/R12/R13 UI + URLs diretas + H13 desktop/mobile + axe-core WCAG 2.1 AA', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const { state, jhowExtShowId } = buildMultiArtistHo05State();
  const origin = 'http://ho05-integrity-b.invalid/';

  const { context, page, errors } = await createPage(origin, html);
  try {
    await page.addInitScript(
      ({ keys, initial }) => {
        if (!localStorage.getItem(keys.stateKey)) {
          localStorage.setItem(keys.stateKey, JSON.stringify(initial));
          localStorage.setItem(keys.roleKey, 'admin');
          localStorage.setItem(keys.roleKey + '-ctx', 'team-nine');
        }
      },
      { keys: HO05_STORAGE, initial: state },
    );

    // 1. R12 UI: ADMIN Nine abre "Nova equipe" -> artistas já pertencentes a outra equipe aparecem bloqueados!
    await page.goto(origin + '#equipes', { waitUntil: 'load' });
    await page.getByRole('button', { name: /Nova equipe/i }).click();
    const teamDlg = page.getByRole('dialog').last();
    const alexiaChk = teamDlg.locator('input[name="artists"][value="DJ Alexia"]');
    assert.equal(await alexiaChk.isDisabled(), true, 'R12 UI: DJ Alexia já vinculada à Equipe DJ Alexia aparece bloqueada');
    await teamDlg.getByRole('button', { name: 'Cancelar' }).click();
    await teamDlg.waitFor({ state: 'hidden' });

    // 2. R11 UI: ADMIN Nine abre #pessoa/matheus -> concede acesso com 0 artistas -> confirma "Nenhum artista vinculado"
    await page.goto(origin + '#pessoa/matheus', { waitUntil: 'load' });
    await page.getByRole('button', { name: /Conceder acesso/i }).click();
    const accDlg = page.getByRole('dialog').last();
    await accDlg.locator('input[name="active"]').check();
    await accDlg.locator('input[name="roles"][value="manager"]').check();
    await accDlg.locator('input[name="roles"][value="finance"]').check();
    await accDlg.locator('input[name="roles"][value="producer"]').check();
    await accDlg.locator('input[name="artistScopeMode"][value="selected"]').check();
    // Desmarcar todos os artistas -> lista vazia []
    for (const cb of await accDlg.locator('input[name="artists"]').all()) {
      if (await cb.isChecked()) await cb.uncheck();
    }
    await accDlg.getByRole('button', { name: 'Salvar acesso' }).click();
    await accDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('main').innerText(), /Nenhum artista vinculado/);

    // Agora conceder apenas Jhow (gestor restrito a Jhow na equipe com DJ Alexia + Jhow)
    await page.getByRole('button', { name: /Gerenciar acesso/i }).click();
    const accDlg2 = page.getByRole('dialog').last();
    await accDlg2.locator('input[name="artistScopeMode"][value="selected"]').check();
    await accDlg2.locator('input[name="artists"][value="Jhow"]').check();
    await accDlg2.getByRole('button', { name: 'Salvar acesso' }).click();
    await accDlg2.waitFor({ state: 'hidden' });
    await runAxe(page, 'ADMIN #pessoa/matheus (R11)');

    // 3. R10 + R13 UI como Matheus (gestor restrito APENAS a Jhow na equipe multiartista):
    await page.evaluate((k) => {
      localStorage.setItem(k, 'matheus');
      localStorage.setItem(k + '-ctx', 'team-alexia');
    }, HO05_STORAGE.roleKey);
    await page.goto(origin + '?as=matheus#pessoa/matheus', { waitUntil: 'load' });
    await page.waitForSelector('main');
    // R10 UI: Gestor NÃO vê botão "Editar vínculos" no próprio acesso ativo!
    assert.equal(await page.locator('[data-kind="edit-links"]').count(), 0);
    assert.match(await page.locator('main').innerText(), /Escopo gerido por ADMIN Nine/);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-pessoa-escopo-gestor-restrito-r10-r11.png'), fullPage: true });
    await runAxe(page, 'Gestor restrito #pessoa/matheus (R10)');

    // R10 UI autonomia: em #pessoas, diálogo "Pessoa ou vínculo" oferece APENAS Jhow (não DJ Alexia!) e cria profissional sem login
    await page.goto(origin + '?as=matheus#pessoas', { waitUntil: 'load' });
    await page.getByRole('button', { name: /Pessoa ou vínculo/i }).click();
    const linkDlg = page.getByRole('dialog').last();
    assert.equal(await linkDlg.locator('input[name="artists"][value="Jhow"]').count(), 1);
    assert.equal(await linkDlg.locator('input[name="artists"][value="DJ Alexia"]').count(), 0, 'R10 UI: gestor restrito não vê DJ Alexia no cadastro de vínculo');
    await linkDlg.locator('input[name="name"]').fill('Roadie Jhow UI');
    await linkDlg.getByRole('button', { name: 'Salvar vínculo' }).click();
    await linkDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('main').innerText(), /Roadie Jhow UI/);

    // R13 UI: Comercial externo mostra Jhow e NUNCA vaza DJ Alexia!
    await page.goto(origin + '?as=matheus#comercial', { waitUntil: 'load' });
    await page.waitForSelector('main');
    const commText = await page.locator('main').innerText();
    assert.match(commText, /Show Jhow Equipe Multi/);
    assert.doesNotMatch(commText, /Festival Costa Fictícia/);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-comercial-escopo-restrito-r13.png'), fullPage: true });
    await runAxe(page, 'Gestor restrito #comercial (R13)');

    // R13 URLs diretas bloqueadas para DJ Alexia (mesma equipe!) em Comercial, Financeiro e Produção:
    for (const deniedHash of [
      '#show/ho05-alexia-externa',
      '#financeiro/ho05-alexia-externa',
      '#producao/ho05-alexia-externa',
    ]) {
      await page.goto(origin + '?as=matheus' + deniedHash, { waitUntil: 'load' });
      await page.waitForSelector('main');
      const txt = await page.locator('main').innerText();
      assert.match(txt, /fora do escopo|indisponível/i, `URL direta ${deniedHash} deve negar DJ Alexia para gestor restrito a Jhow`);
      assert.doesNotMatch(txt, /Festival Costa Fictícia/);
    }

    // R13: Não esconder módulo autorizado — ficha do Jhow abre normalmente no Comercial e Financeiro!
    await page.goto(origin + '?as=matheus#financeiro/' + jhowExtShowId, { waitUntil: 'load' });
    await page.waitForSelector('main');
    assert.match(await page.locator('main').innerText(), /Show Jhow Equipe Multi/);

    // 4. H13 visual (desktop + mobile) e axe-core em Show sem despesas (Equipe e despesas -> R$ 0,00 · Sem despesas registradas)
    await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k));
      s.production = s.production || {};
      s.production['ho05-aimi-noite'] = { entries: [], receipts: [], resources: [], history: [], delivery: null };
      localStorage.setItem(k, JSON.stringify(s));
      localStorage.setItem(k.replace('-state-v1', '-role-v1'), 'admin');
      localStorage.setItem(k.replace('-state-v1', '-role-v1') + '-ctx', 'team-nine');
    }, HO05_STORAGE.stateKey);
    await page.goto(origin + '?as=admin-h13#financeiro/ho05-aimi-noite', { waitUntil: 'load' });
    await page.waitForSelector('main');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const expGroupText = await page.locator('tr.group').nth(1).innerText();
    assert.match(expGroupText, /EQUIPE E DESPESAS/i);
    assert.match(expGroupText, /Sem despesas registradas/i);
    assert.match(expGroupText, /R\$\s*0,00/);
    assert.doesNotMatch(expGroupText, /A definir/i);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-h13-despesas-vazias-desktop.png'), fullPage: true });
    await runAxe(page, 'H13 pagamentos sem despesas desktop');

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06-h13-despesas-vazias-mobile.png'), fullPage: true });

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
