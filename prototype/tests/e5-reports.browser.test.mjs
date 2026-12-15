import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, mobile, setup } from './browser-support.mjs';
import {
  HO05_ARTISTS as HO05_ARTISTS_SAFE,
  HO05_ROLES as HO05_ROLES_SAFE,
  HO05_STORAGE,
  ho05Seed,
} from '../src/ho05-demo.mjs';
import { ARTISTS, ROLES, configureEnvironment } from '../src/domain.mjs';
import { NINE_TEAM_ID, updatePersonAccess } from '../src/teams.mjs';

const tablet = { viewport: { width: 1024, height: 900 } };
const compact = { viewport: { width: 320, height: 740 } };

const ROOT = path.resolve(import.meta.dirname, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const TECH_HTML = path.join(ROOT, 'offline', 'nine-shows-p03-r1.html');
const EVIDENCE_DIR = path.resolve(ROOT, '..', 'reviews', 'evidence', 'e5-consolidation-reports');

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

async function createPage(origin, html, viewport = desktop) {
  const context = await runtime.browser.newContext({
    ...viewport,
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
      if (keys.draftKey) localStorage.removeItem(keys.draftKey);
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
    `Axe WCAG 2.1 AA em "${label}": ${res.violations.map((v) => v.id + ': ' + v.help + ' (' + v.nodes.length + ')').join('; ')}`,
  );
}

async function assertNoOverflow(page, label) {
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(ov <= 1, `Sem overflow horizontal em "${label}" (scrollWidth - innerWidth = ${ov}px)`);
}

function makeHo05StateWithActiveExternalAndArtist() {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES_SAFE, artists: HO05_ARTISTS_SAFE });
  try {
    const state = ho05Seed();
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'seller'],
      artists: ['DJ Alexia'],
    });
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    return state;
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

test('Checkpoint B · UX-04 R3 no navegador offline (ADMIN, UX4-Q01–05, modal, drill-down, CSV, 1440/1024/390/320 e axe)', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const origin = 'http://offline-e5-b-admin.test/';
  const { context, page, errors } = await createPage(origin, html, desktop);

  try {
    const state = makeHo05StateWithActiveExternalAndArtist();
    await seedHo05Session(page, origin, state, { role: 'admin', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();

    // 1. Default scope = full ('Artistas full · Nine'), 5 abas fiéis ao UX-04 R3, remuneração própria Nine separada
    const bodyText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(bodyText, /Artistas full · Nine/i);
    assert.match(bodyText, /Visão geral/);
    assert.match(bodyText, /Comercial/);
    assert.match(bodyText, /Artistas/);
    assert.match(bodyText, /Financeiro/);
    assert.match(bodyText, /Custos e distribuição/);
    assert.match(bodyText, /Remuneração própria Nine/i);
    assert.doesNotMatch(bodyText, /NaN|undefined|\[object Object\]/);

    // Alternador de visão multipapel (ADMIN Guilherme também é vendedor!)
    assert.equal(await page.locator('[data-report-filter="viewMode"]').count(), 1, 'Multipapel deve exibir alternador de visão');

    await assertNoOverflow(page, 'B1 Admin Relatórios 1440');
    await runAxe(page, 'B1 Admin Relatórios 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'b1-reports-admin-1440.png'),
      fullPage: true,
    });

    // 2. Clicar no KPI seleciona série no gráfico SEM abrir modal
    const kpis = page.locator('[data-action="report-select-metric"]');
    assert.ok((await kpis.count()) >= 4, 'Deve exibir cards de KPI clicáveis');
    await kpis.nth(1).click();
    assert.equal(await page.locator('dialog[open]').count(), 0, 'Clique no KPI não deve abrir modal');

    // 3. Trocar tipo de gráfico Linhas -> Barras e distribuição Rosca (desabilitada em ticket médio!)
    await page.locator('[data-action="report-set"][data-key="graph"][data-value="bars"]').click();
    assert.equal(
      await page.locator('[data-action="report-set"][data-key="graph"][data-value="bars"]').getAttribute('aria-pressed'),
      'true',
    );
    await page.locator('[data-action="report-set"][data-key="distribution"][data-value="donut"]').click();
    assert.equal(await page.locator('.ux04-donut').count(), 1, 'Rosca deve renderizar em métrica somável');

    // Selecionar ticket médio (cache): Rosca deve ficar desabilitada!
    await page.locator('[data-action="report-select-metric"][data-key="cache"]').click();
    const donutDisabled = await page.locator('[data-action="report-set"][data-key="distribution"][data-value="donut"]').isDisabled();
    assert.equal(donutDisabled, true, 'Rosca deve desabilitar em média (ticket médio de cachê)');

    // 4. UX4-Q01 · Trocar escopo full -> external em Financeiro cai para métrica válida e marca Fee Nine como Não se aplica
    await page.locator('[data-action="report-tab"][data-tab="finance"]').click();
    await page.locator('[data-action="report-select-metric"][data-key="feePaid"]').click();
    await page.locator('[data-report-filter="scope"]').selectOption('external');
    const finExtText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(finExtText, /Não se aplica/i, 'UX4-Q01: Fee Nine deve exibir Não se aplica em escopo externo');
    assert.doesNotMatch(finExtText, /NaN|undefined/);
    await page.locator('[data-report-filter="scope"]').selectOption('full');

    // 5. UX4-Q04 · Horizonte futuro (Próximos 12 meses) + Comparação
    await page.locator('[data-report-filter="period"]').selectOption('next365');
    await page.locator('[data-report-filter="compare"]').selectOption('prev');
    const futureText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.doesNotMatch(futureText, /NaN|undefined/);
    await page.locator('[data-report-filter="compare"]').selectOption('none');
    await page.locator('[data-report-filter="period"]').selectOption('all');

    // 6. Modal de composição: abrir via "Ver registros", screenshot comparativo, agrupar, exportar CSV e drill-down canônico preservando filtros!
    await page.locator('[data-action="report-tab"][data-tab="overview"]').click();
    await page.locator('[data-action="report-open-source"]').first().click();
    await page.locator('dialog[open]').waitFor();
    const modalText = (await page.locator('dialog[open]').innerText()).replace(/\s+/g, ' ');
    assert.match(modalText, /ORIGEM DO INDICADOR/i);
    assert.doesNotMatch(modalText, /NaN|undefined/);
    await runAxe(page, 'B2 Modal Composição 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'b2-reports-modal-1440.png'),
      fullPage: false,
    });

    // Agrupamento dentro do modal
    const groupSel = page.locator('dialog[open] [data-local-filter="group"]');
    await groupSel.selectOption('artist');
    await page.locator('dialog[open] [data-modal-action="drill-group"]').first().click();
    await page.locator('dialog[open] [data-modal-action="back-group"]').click();
    await groupSel.selectOption('none');

    // Exportar CSV dentro do modal
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('dialog[open] [data-modal-action="export-all"]').click(),
    ]);
    assert.match(dl.suggestedFilename(), /\.csv$/i);
    const dlPath = await dl.path();
    const csvContent = await fs.readFile(dlPath, 'utf8');
    assert.ok(csvContent.length > 20, 'CSV do modal deve ter conteúdo real');

    // Abrir registro de origem e navegar para a ficha canônica preservando filtros
    await page.locator('dialog[open] [data-modal-action="open-origin"]').first().click();
    await page.locator('dialog[open] [data-modal-action="go-origin"]').click();
    await page.locator('main h1').waitFor();
    assert.match(page.url(), /#show\//, 'Drill-down deve navegar para a ficha canônica #show/<id>');

    // Voltar para #relatorios e confirmar período 'all' preservado
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    assert.equal(
      await page.locator('[data-report-filter="period"]').inputValue(),
      'all',
      'Filtros do relatório devem permanecer preservados ao retornar da ficha canônica',
    );

    // Exportar CSV da tabela principal
    const [dlMain] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-action="report-export-table"]').click(),
    ]);
    assert.match(dlMain.suggestedFilename(), /\.csv$/i);

    // 7. Responsividade 1024 / 390 / 320 + screenshot 390px + axe mobile
    for (const [label, vp] of [
      ['1024', tablet],
      ['390', mobile],
      ['320', compact],
    ]) {
      await page.setViewportSize(vp.viewport);
      await page.waitForTimeout(100);
      await assertNoOverflow(page, `B3 Relatórios ${label}px`);
      if (label === '390') {
        await runAxe(page, 'B3 Relatórios Mobile 390px');
        await page.screenshot({
          path: path.join(EVIDENCE_DIR, 'b3-reports-mobile-390.png'),
          fullPage: true,
        });
      }
    }

    assert.deepEqual(errors, [], `Sem erros de console/página: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
});

test('Checkpoint B · D07.6 isolamento por função no navegador (Gestor Externo, Vendedor + toggle ranking, Artista, Produtor, Financeiro e revogado)', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const origin = 'http://offline-e5-b-roles.test/';
  const { context, page, errors } = await createPage(origin, html, desktop);

  try {
    const state = makeHo05StateWithActiveExternalAndArtist();

    // 1. Gestor Externo (Matheus / Equipe DJ Alexia): escopo restrito à própria equipe
    await seedHo05Session(page, origin, state, { role: 'matheus', ctx: 'team-alexia' });
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    const extText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(extText, /Equipe DJ Alexia|Minha equipe/i);
    assert.doesNotMatch(extText, /Artistas full · Nine|Remuneração própria Nine|Jhow|DJ Aimi/i, 'Gestor externo não pode ver dados de artistas Nine');
    await assertNoOverflow(page, 'B4 Gestor Externo 1440');
    await runAxe(page, 'B4 Gestor Externo 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'b4-reports-external-manager-1440.png'),
      fullPage: true,
    });

    // 2. Vendedor (Samyr): carteira própria; ranking privado por padrão!
    await seedHo05Session(page, origin, state, { role: 'samyr', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    await page.locator('[data-action="report-tab"][data-tab="commercial"]').click();
    const sellerPrivText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(sellerPrivText, /Minha visão · Vendedor|Vendas vigentes/i);
    assert.doesNotMatch(sellerPrivText, /Ranking comercial/i, 'Ranking comercial deve permanecer privado por padrão');
    await assertNoOverflow(page, 'B5 Vendedor Privado 1440');
    await runAxe(page, 'B5 Vendedor Privado 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'b5-reports-seller-personal-1440.png'),
      fullPage: true,
    });

    // 3. ADMIN liga toggle experimental de ranking compartilhado -> Samyr passa a ver agregado SEM drill-down de colegas
    await seedHo05Session(page, origin, state, { role: 'admin', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    await page.locator('[data-action="report-tab"][data-tab="commercial"]').click();
    const toggle = page.locator('[data-action-change="report-toggle-ranking-share"]');
    assert.equal(await toggle.count(), 1, 'ADMIN deve ver toggle experimental de compartilhamento do ranking');
    await toggle.check();
    await page.waitForTimeout(100);
    // Trocar sessão para Samyr mantendo estado atualizado no localStorage
    await page.evaluate((keys) => {
      localStorage.setItem(keys.roleKey, 'samyr');
      localStorage.setItem(keys.roleKey + '-ctx', 'team-nine');
    }, HO05_STORAGE);
    await page.reload();
    await page.goto(origin + '#relatorios');
    await page.locator('[data-action="report-tab"][data-tab="commercial"]').click();
    const sellerSharedText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(sellerSharedText, /Ranking comercial/i, 'Com toggle ligado, vendedor vê ranking agregado');
    assert.equal(await page.locator('.ux04-rankline.is-clickable').count(), 0, 'Ranking compartilhado com vendedor nunca permite drill-down em colegas');

    // 4. Artista (DJ Aimi): vê apenas próprios Shows, distinguindo fechado vs provisório, sem Fee/Taxa ou outros artistas
    await seedHo05Session(page, origin, state, { role: 'artist-aimi', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    const artistText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(artistText, /Minha visão · Artista/i);
    assert.doesNotMatch(artistText, /Fee Nine|Taxa Nine|DJ Alexia|Jhow/i, 'Artista não vê Fee Nine, Taxa Nine ou outros artistas');
    await runAxe(page, 'B6 Artista Relatório Pessoal');

    // 5. Produtor (Pizza - apenas DJ Aimi): vê apenas sua agenda/produção operacional
    await seedHo05Session(page, origin, state, { role: 'pizza', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    const prodText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(prodText, /Minha visão · Produtor/i);
    assert.doesNotMatch(prodText, /Remuneração própria Nine|Fee Nine acertado|DJ Alexia/i, 'Produtor não vê receitas/fees Nine nem artistas fora do escopo');

    // 6. Financeiro Nine (Gertrudes): vê visão financeira consolidada
    await seedHo05Session(page, origin, state, { role: 'gertrudes', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    const finText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(finText, /Visão operacional · Financeiro/i);
    assert.match(finText, /Evolução · Recebido · todos titulares/i);

    // 7. Acesso revogado -> não acessa dados de Relatórios
    const revokedState = makeHo05StateWithActiveExternalAndArtist();
    updatePersonAccess(revokedState, 'admin', 'samyr', NINE_TEAM_ID, { active: false });
    await seedHo05Session(page, origin, revokedState, { role: 'samyr', ctx: NINE_TEAM_ID });
    await page.goto(origin + '#relatorios');
    const revText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.doesNotMatch(revText, /Remuneração própria Nine|Vendido pela Nine/i, 'Usuário revogado não vê dados de Relatórios');

    assert.deepEqual(errors, [], `Sem erros de console/página: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
});

test('Checkpoint B · HTML técnico offline (nine-shows-p03-r1.html) renderiza Relatórios sem vazamento HO05', async () => {
  const html = await fs.readFile(TECH_HTML, 'utf8');
  assert.doesNotMatch(html, /DJ Alexia|DJ Aimi|Samyr|HO05_DEMO/i, 'HTML técnico não pode vazar fixtures HO05');
  const origin = 'http://offline-e5-b-tech.test/';
  const { context, page, errors } = await createPage(origin, html, desktop);
  try {
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    const txt = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(txt, /Visão geral/);
    assert.doesNotMatch(txt, /NaN|undefined/);
    await assertNoOverflow(page, 'B7 Técnico Relatórios 1440');
    await runAxe(page, 'B7 Técnico Relatórios 1440');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
