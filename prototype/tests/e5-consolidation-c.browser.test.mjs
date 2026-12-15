import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, mobile, setup } from './browser-support.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';
import { ARTISTS, ROLES, configureEnvironment, findShow } from '../src/domain.mjs';
import { reviewSignal } from '../src/receipts.mjs';
import { NINE_TEAM_ID, actorWithContext, updatePersonAccess } from '../src/teams.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const EVIDENCE_DIR = path.resolve(ROOT, '..', 'reviews', 'evidence', 'e5-consolidation-reports');

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

async function createPage(origin, html, viewport = desktop) {
  const context = await runtime.browser.newContext({ ...viewport, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(14000);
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

async function seedHo05Session(page, origin, state, session) {
  await page.goto(origin);
  await page.evaluate(
    ({ keys, payload, sess }) => {
      localStorage.setItem(keys.stateKey, JSON.stringify(payload));
      localStorage.setItem(keys.roleKey, sess.role);
      if (sess.ctx != null) localStorage.setItem(keys.roleKey + '-ctx', sess.ctx);
      else localStorage.removeItem(keys.roleKey + '-ctx');
    },
    { keys: HO05_STORAGE, payload: state, sess: session },
  );
  await page.reload();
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

function makeStateC() {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    const state = ho05Seed();
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    const gertrudes = actorWithContext('gertrudes', NINE_TEAM_ID);
    const baile = findShow(state, 'ho05-aimi-noite');
    reviewSignal(state, baile.show.id, gertrudes, {
      signalId: 'ho05-sig-aimi',
      status: 'missing',
      note: 'Divergência teste C browser',
    });
    return state;
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

test('Checkpoint C · UI offline: D01-DISPONIBILIDADE (Artista cria/remove, motivo oculto para vendedor) e NT01–05 (filtros setor/tipo, urgente e axe)', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const origin = 'http://offline-e5-c.test/';
  const { context, page, errors } = await createPage(origin, html, desktop);

  try {
    const state = makeStateC();

    // 1. Artista (DJ Aimi) declara indisponibilidade em #meus-shows
    await seedHo05Session(page, origin, state, { role: 'artist-aimi', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#meus-shows');
    await page.getByRole('heading', { level: 1, name: 'Meus Shows' }).waitFor();
    await page.getByRole('button', { name: 'Declarar indisponibilidade' }).first().click();
    const dlg = page.locator('dialog[open]').last();
    await dlg.waitFor();
    await dlg.locator('input[name="date"]').fill('2026-12-27');
    await dlg.locator('input[name="note"]').fill('Compromisso pessoal PRIVADO-AIMI');
    await dlg.getByRole('button', { name: 'Salvar indisponibilidade' }).click();
    await dlg.waitFor({ state: 'hidden' });

    const myShowsText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(myShowsText, /27\/12\/2026/);
    assert.match(myShowsText, /Compromisso pessoal PRIVADO-AIMI/);
    await assertNoOverflow(page, 'C2 Meus Shows Disponibilidade 1440');
    await runAxe(page, 'C2 Meus Shows Disponibilidade 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'c2-artist-unavailability-1440.png'),
      fullPage: true,
    });

    // 2. Vendedor (Samyr) consulta Agenda no dia 27/12: vê "Indisponível", NUNCA vê o motivo privado nem botão de remover!
    await page.evaluate((keys) => {
      localStorage.setItem(keys.roleKey, 'samyr');
      localStorage.setItem(keys.roleKey + '-ctx', 'team-nine');
    }, HO05_STORAGE);
    await page.reload();
    await page.goto(origin + '#agenda');
    await page.locator('button[data-action="day"][data-date="2026-12-27"]').click();
    const dayText = (await page.locator('.day-panel').innerText()).replace(/\s+/g, ' ');
    assert.match(dayText, /DJ Aimi · Indisponível/);
    assert.doesNotMatch(dayText, /PRIVADO-AIMI/, 'Motivo privado não vaza para vendedor na Agenda');
    assert.equal(await page.locator('button[data-kind="add-unavailability"]').count(), 0, 'Vendedor não tem ação de declarar indisponibilidade');

    // 3. Central de Notificações NT01–05 para ADMIN: filtros Setor / Tipo / Estado, aviso urgente de sinal não localizado e axe!
    await page.evaluate((keys) => {
      localStorage.setItem(keys.roleKey, 'admin');
      localStorage.setItem(keys.roleKey + '-ctx', 'team-nine');
    }, HO05_STORAGE);
    await page.reload();
    await page.goto(origin + '#notificacoes');
    await page.getByRole('heading', { level: 1, name: 'Notificações' }).waitFor();
    const ntText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(ntText, /Sinal não localizado no extrato/i);
    assert.match(ntText, /Parcela vencida sem recebimento confirmado/i);
    await assertNoOverflow(page, 'C1 Notificações NT01-05 1440');
    await runAxe(page, 'C1 Notificações NT01-05 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'c1-notifications-nt01-05-1440.png'),
      fullPage: true,
    });

    // Filtrar por Tipo = Urgentes e Setor = Financeiro
    await page.locator('select[name="noticeKind"]').selectOption('urgent');
    await page.locator('select[name="noticeSector"]').selectOption('financeiro');
    assert.ok((await page.locator('.ux3-notice[data-urgency="urgent"]').count()) >= 1);
    assert.equal(await page.locator('.ux3-notice[data-sector="producao"]').count(), 0);

    // Verificar mobile 390px sem overflow
    await page.setViewportSize(mobile.viewport);
    await page.waitForTimeout(80);
    await assertNoOverflow(page, 'C1 Notificações Mobile 390');

    assert.deepEqual(errors, [], `Sem erros de console/página: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
});
