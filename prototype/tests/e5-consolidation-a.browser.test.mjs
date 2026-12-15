import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, mobile, setup } from './browser-support.mjs';
import { ARTISTS, ROLES, addDeal, addEvidence, blankShow, configureEnvironment, findShow } from '../src/domain.mjs';
import { saveVersion } from '../src/economics.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { position } from '../src/settlement.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { declareTeamFeePayment, markTeamFeeNotLocated, overrideShowTeamFee } from '../src/team-fees.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  registerOrLinkPerson,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';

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

async function seedHo05InPage(page, origin, state, session) {
  await page.goto(origin);
  await page.evaluate(
    ({ keys, payload, sess }) => {
      localStorage.setItem(keys.stateKey, JSON.stringify(payload));
      localStorage.setItem(keys.roleKey, sess.role);
      localStorage.setItem(keys.roleKey + '-ctx', sess.ctx);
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
    `Axe WCAG 2.1 AA em "${label}": ${res.violations.map((v) => v.id + ': ' + v.help).join('; ')}`,
  );
}

async function assertNoOverflow(page, label) {
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(ov <= 1, `Sem overflow horizontal em "${label}" (scrollWidth - innerWidth = ${ov})`);
}

function buildStateWithR14AndH14() {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    const state = ho05Seed();
    // 1. Setup R14: equipe multiartista team-alexia (DJ Alexia + Jhow), gestor restrito a Alexia, profissional só de Jhow
    transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', {
      reason: 'Setup browser R14 equipe multiartista',
      finance: 'external',
      production: 'external',
    });
    const profJhow = registerOrLinkPerson(state, 'admin', {
      name: 'Técnico Som Compartilhado',
      teamId: 'team-alexia',
      artists: ['Jhow'],
      destination: 'PIX-PRIVADO-JHOW',
    });
    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });

    // 2. Setup H14 no Show ho05-alexia-externa: Taxa R$ 50, paga carreira, declara R$ 50, fecha v1, Nine marca Não localizado
    const matheusActor = actorWithContext('matheus', 'team-alexia');
    const adminActor = actorWithContext('admin', NINE_TEAM_ID);
    const { show } = findShow(state, 'ho05-alexia-externa');
    overrideShowTeamFee(state, show.id, adminActor, {
      mode: 'fixed',
      amount: '50,00',
      reason: 'Taxa fixa de ensaio H14',
    });
    saveVersion(state, 'DJ Alexia', 'admin', {
      effective: '2026-01-01',
      artistPayee: 'ho05-alexia',
      shares: [{ personId: 'ho05-alexia', percent: '100' }],
    });
    saveReceipt(state, show.id, matheusActor, {
      amount: '8500,00',
      date: '2026-12-15',
      book: 'external',
      holder: 'org-team-alexia',
      holderTeamId: 'team-alexia',
    });
    const pInit = position(state, show.id, { viewTeamId: 'team-alexia' });
    for (const lineId of pInit.rows.map((r) => r.line)) {
      const cur = position(state, show.id, { viewTeamId: 'team-alexia' });
      const row = cur.rows.find((r) => r.line === lineId);
      if (row) payAgreed(state, show.id, matheusActor, { line: row.line, quote: agreedQuote(cur, row), date: '2026-12-16' });
    }
    const decl = declareTeamFeePayment(state, show.id, matheusActor, {
      amount: '50,00',
      date: '2026-12-16',
      note: 'Pix taxa R$ 50 enviado pela Equipe DJ Alexia',
    });
    closeAgreed(state, show.id, matheusActor);
    markTeamFeeNotLocated(state, show.id, adminActor, {
      entryId: decl.id,
      note: 'Pix de R$ 50 ainda não apareceu no extrato da Nine',
    });

    return { state, profJhowId: profJhow.id, alexiaShowId: show.id };
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

test('Checkpoint A browser · R14 UI + R15 jornada real de transferência + H14 desktop/mobile + axe-core WCAG 2.1 AA', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const origin = 'http://ho05-consolidation-a.invalid/';
  const { state, profJhowId, alexiaShowId } = buildStateWithR14AndH14();

  // =========================================================================
  // 1. R14 + H14 na visão do Gestor Restrito (Matheus · somente DJ Alexia)
  // =========================================================================
  const { context, page, errors } = await createPage(origin, html, desktop);
  try {
    await seedHo05InPage(page, origin, state, { role: 'matheus', ctx: 'team-alexia' });

    // R14: #pessoas não lista profissional vinculado somente a Jhow
    await page.goto(origin + '#pessoas');
    await page.waitForSelector('h1:has-text("Pessoas e vínculos")');
    assert.equal(await page.locator('text=Técnico Som Compartilhado').count(), 0, 'R14: profissional exclusivo de Jhow oculto na lista de pessoas');

    // R14: colaboração legítima pelo modal "Pessoa ou vínculo" preserva Jhow e não duplica identidade
    await page.getByRole('button', { name: /Pessoa ou vínculo/ }).click();
    const linkDialog = page.locator('dialog[open]');
    await linkDialog.locator('select[name="personId"]').selectOption(profJhowId);
    await linkDialog.getByRole('button', { name: 'Salvar vínculo' }).click();
    await linkDialog.waitFor({ state: 'hidden' });

    // Agora o profissional compartilhado aparece para o gestor de Alexia, SEM vazar Jhow!
    await page.getByRole('button', { name: /Técnico Som Compartilhado/ }).click();
    await page.waitForSelector('h1:has-text("Técnico Som Compartilhado")');
    const detailText = await page.locator('main').innerText();
    assert.match(detailText, /DJ Alexia/);
    assert.match(detailText, /Outros vínculos na equipe/);
    assert.doesNotMatch(detailText, /Jhow/, 'R14 UI: ficha não vaza artista fora do escopo');
    await runAxe(page, 'R14 ficha pessoa compartilhada');

    // Gestor de Alexia desmarca DJ Alexia em "Editar vínculos" -> afeta apenas Alexia e PRESERVA Jhow!
    await page.getByRole('button', { name: 'Editar vínculos' }).click();
    const editDialog = page.locator('dialog[open]');
    const editText = await editDialog.innerText();
    assert.match(editText, /preservados automaticamente/i);
    await editDialog.locator('input[name="artists"][value="DJ Alexia"]').uncheck();
    await editDialog.getByRole('button', { name: 'Salvar' }).click();
    await editDialog.waitFor({ state: 'hidden' });

    const persistedAfterR14 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const profLink = persistedAfterR14.people.find((p) => p.id === profJhowId).links.find((l) => l.org === 'team-alexia');
    assert.deepEqual(profLink.artists, ['Jhow'], 'R14 UI: vínculo com Jhow preservado integralmente após gestor de Alexia remover DJ Alexia');

    // H14 desktop (1440×900): visão externa do Show fechado v1 com taxa R$ 50 não localizada
    await page.goto(origin + '#financeiro/' + alexiaShowId);
    await page.waitForSelector('h1:has-text("Festival Costa Fictícia")');
    await page.getByRole('button', { name: 'Pagamentos' }).click();
    await page.waitForSelector('[data-entry="team-fee:' + alexiaShowId + '"]');
    const extBodyText = await page.locator('main').innerText();
    assert.match(extBodyText, /Fechamento concluído/);
    assert.match(extBodyText, /Falta pagar[\s\S]*R\$\s*0,00/, 'H14 desktop: Falta pagar é R$ 0,00 (taxa já informada)');
    assert.match(extBodyText, /Informado:\s*R\$\s*50,00/);
    assert.match(extBodyText, /Conferido Nine:\s*R\$\s*0,00/);
    assert.match(extBodyText, /A conferir Nine:\s*R\$\s*50,00/);
    assert.match(extBodyText, /Complementar/);
    await assertNoOverflow(page, 'H14 externa desktop 1440');
    await runAxe(page, 'H14 externa desktop 1440');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'a3-h14-external-desktop.png'), fullPage: true });

    // =========================================================================
    // 2. H14 central Nine + R15 jornada real de transferência (ADMIN Nine)
    // =========================================================================
    await page.evaluate(
      ({ keys }) => {
        localStorage.setItem(keys.roleKey, 'admin');
        localStorage.setItem(keys.roleKey + '-ctx', 'team-nine');
      },
      { keys: HO05_STORAGE },
    );
    await page.goto(origin + '#financeiro/taxas');
    await page.reload();
    await page.waitForSelector('[data-team-fees-panel]');
    const nineRow = page.locator(`[data-team-fee-show="${alexiaShowId}"]`);
    assert.equal(await nineRow.getByRole('button', { name: 'Conferir recebimento' }).count(), 1);
    assert.equal(
      await nineRow.getByRole('button', { name: 'Registrar recebimento', exact: true }).count(),
      0,
      'H14 Nine central: não compete botão Registrar recebimento lado a lado com Conferir recebimento',
    );
    await assertNoOverflow(page, 'H14 Nine central 1440');
    await runAxe(page, 'H14 Nine central 1440');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'a3-h14-nine-central.png'), fullPage: true });

    // R15: criar Equipe Nova R15 em #equipes (sem usuários)
    await page.goto(origin + '#equipes');
    await page.getByRole('button', { name: /Nova equipe/ }).click();
    const newTeamDlg = page.locator('dialog[open]');
    await newTeamDlg.locator('input[name="name"]').fill('Equipe Nova R15');
    await newTeamDlg.locator('input[name="description"]').fill('Equipe destino transferência R15');
    await newTeamDlg.getByRole('button', { name: 'Criar equipe' }).click();
    await newTeamDlg.waitFor({ state: 'hidden' });

    // R15: abrir perfil de DJ Alexia (#artistas/1), acionar "Transferir gestão", conferir prévia e confirmar
    await page.goto(origin + '#artistas/1');
    await page.waitForSelector('h1:has-text("DJ Alexia")');
    await page.getByRole('button', { name: 'Transferir gestão' }).click();
    const trDialog = page.locator('dialog[open]');
    const trPreviewText = await trDialog.innerText();
    assert.match(trPreviewText, /Novos Shows futuros/);
    assert.match(trPreviewText, /Histórico preservado/);
    await trDialog.locator('select[name="toTeamId"]').selectOption({ label: 'Equipe Nova R15' });
    await trDialog.locator('input[name="reason"]').fill('Mudança contratual de escritório para 2027');
    await runAxe(page, 'R15 modal Transferir gestão');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'a2-r15-transfer-modal.png') });
    await trDialog.getByRole('button', { name: 'Salvar' }).click();
    await trDialog.waitFor({ state: 'hidden' });

    // Perfil agora mostra Equipe Nova R15 e histórico auditável com motivo
    await page.waitForSelector('.subtitle:has-text("Equipe Nova R15")');
    await page.locator('summary:has-text("Histórico de configurações")').click();
    const histText = await page.locator('details.note').innerText();
    assert.match(histText, /Transferência de gestão/);
    assert.match(histText, /Mudança contratual de escritório para 2027/);

    // Verificar anti-bypass na UI "Editar equipe": artista pertencente fica bloqueado contra desmarcação
    await page.goto(origin + '#equipes');
    await page.getByRole('button', { name: /Equipe Nova R15/ }).click();
    await page.waitForSelector('h1:has-text("Equipe Nova R15")');
    // Equipe Nova NÃO herda o Show histórico Festival Costa Fictícia!
    assert.equal(await page.locator('text=Festival Costa Fictícia').count(), 0, 'R15 browser: nova equipe não herda Show histórico');
    await page.getByRole('button', { name: 'Editar equipe' }).click();
    const editTeamDlg = page.locator('dialog[open]');
    assert.equal(
      await editTeamDlg.locator('input[type="checkbox"][value="DJ Alexia"]').isDisabled(),
      true,
      'R15 UI: Editar equipe bloqueia remoção direta de artista pertencente',
    );
    await editTeamDlg.getByRole('button', { name: 'Cancelar' }).click();

    // Equipe anterior (team-alexia) PRESERVA o Show histórico!
    await page.goto(origin + '#equipe/team-alexia');
    await page.waitForSelector('text=Festival Costa Fictícia');

    assert.deepEqual(errors, [], `Sem erros de console/página: ${errors.join('; ')}`);
  } finally {
    await context.close();
  }

  // =========================================================================
  // 3. H14 mobile (390×844) + axe-core + screenshot
  // =========================================================================
  const mob = await createPage(origin, html, mobile);
  try {
    await seedHo05InPage(mob.page, origin, state, { role: 'matheus', ctx: 'team-alexia' });
    await mob.page.goto(origin + '#financeiro/' + alexiaShowId);
    await mob.page.waitForSelector('h1:has-text("Festival Costa Fictícia")');
    await mob.page.getByRole('button', { name: 'Pagamentos' }).click();
    await mob.page.waitForSelector('[data-entry="team-fee:' + alexiaShowId + '"]');
    const mobText = await mob.page.locator('main').innerText();
    assert.match(mobText, /Falta pagar[\s\S]*R\$\s*0,00/);
    assert.match(mobText, /Informado:\s*R\$\s*50,00/);
    assert.match(mobText, /A conferir Nine:\s*R\$\s*50,00/);
    await assertNoOverflow(mob.page, 'H14 externa mobile 390');
    await runAxe(mob.page, 'H14 externa mobile 390');
    await mob.page.screenshot({ path: path.join(EVIDENCE_DIR, 'a3-h14-external-mobile.png'), fullPage: true });
    assert.deepEqual(mob.errors, [], `Sem erros mobile: ${mob.errors.join('; ')}`);
  } finally {
    await mob.context.close();
  }
});
