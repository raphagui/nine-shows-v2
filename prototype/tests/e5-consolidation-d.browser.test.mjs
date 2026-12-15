import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, mobile, setup } from './browser-support.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';
import { ARTISTS, ROLES, addDeal, addEvidence, blankShow, configureEnvironment, findShow } from '../src/domain.mjs';
import { deliver, productionRecord, saveEntry, savePayment } from '../src/production.mjs';
import { reviewSignal, saveReceipt } from '../src/receipts.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { beginReview, position } from '../src/settlement.mjs';
import { confirmTeamFeePayment, declareTeamFeePayment, overrideShowTeamFee } from '../src/team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const REPO_ROOT = path.resolve(ROOT, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const EVIDENCE_DIR = path.resolve(REPO_ROOT, 'reviews', 'evidence', 'e5-consolidation-reports');

let runtime;
before(async () => {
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

test('Checkpoint D · Upgrade real encadeado do HTML HO05 publicado (0cb8ccd1 -> e5e88de -> aec6c16 -> novo) preservando v4 e reload idempotente', async () => {
  const htmlV3 = gitHtml('0cb8ccd1');
  const htmlContam = gitHtml('e5e88de');
  const htmlIntegrity = gitHtml('aec6c16');
  const htmlNew = await fs.readFile(HO05_HTML, 'utf8');

  const origin = 'http://offline-e5-d-upgrade.test/';
  let currentHtml = htmlV3;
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
    // Etapa 1: Abrir 0cb8ccd1 (v3) e realizar alteração real (como usuário em laboratório) + marcador legítimo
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
      raw.deals[0].terms = (raw.deals[0].terms || '') + ' [UPGRADE-CHAIN-MARKER]';
      const jhow = raw.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show');
      jhow.financeScope = 'external';
      delete jhow.financeTeamId;
      jhow.economicTerms = [];
      delete jhow.confirmedEconomicSnapshot;
      localStorage.setItem(key, JSON.stringify(raw));
    }, HO05_STORAGE.stateKey);

    // Etapa 2: Migrar para e5e88de (v4 contaminado) -> produz contaminação real!
    currentHtml = htmlContam;
    await page.goto(origin + '?v=e5e88de#financeiro', { waitUntil: 'load' });
    await page.locator('main h1').waitFor();
    const afterContam = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    assert.equal(afterContam.ho05SchemaVersion, 4);
    assert.equal(
      afterContam.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show').financeTeamId,
      'team-nine',
      'Contaminação real no bundle e5e88de confirmada',
    );

    // Etapa 3: Migrar para aec6c16 (v4 integridade) -> repara sem reset!
    currentHtml = htmlIntegrity;
    await page.goto(origin + '?v=aec6c16#financeiro/taxas', { waitUntil: 'load' });
    await page.locator('main h1').waitFor();
    const afterIntegrity = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    assert.equal(
      afterIntegrity.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show').financeTeamId,
      null,
      'Integridade aec6c16 repara financeTeamId contaminado para null',
    );

    // Etapa 4: Migrar para NOVO HTML consolidado E5 (sem reset!)
    currentHtml = htmlNew;
    await page.goto(origin + '?v=new#inicio', { waitUntil: 'load' });
    await page.locator('main h1').waitFor();
    const snap1 = await page.evaluate((key) => localStorage.getItem(key), HO05_STORAGE.stateKey);
    assert.ok(snap1, 'Estado preservado após cadeia completa de upgrades');
    const parsed1 = JSON.parse(snap1);
    assert.equal(parsed1.ho05SchemaVersion, 4, 'Schema v4 preservado');
    assert.match(parsed1.deals[0].terms, /UPGRADE-CHAIN-MARKER/, 'Edição pré-existente preservada sem reset');
    assert.equal(
      parsed1.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show').financeTeamId,
      null,
      'Reparo v4 preservado no novo HTML',
    );

    // Etapa 5: Reload idempotente no novo HTML
    await page.reload();
    await page.locator('main h1').waitFor();
    const snap2 = await page.evaluate((key) => localStorage.getItem(key), HO05_STORAGE.stateKey);
    assert.equal(snap2, snap1, 'Reload no novo HTML é 100% idempotente');

    // Rotas novas e existentes funcionam limpas sobre o estado migrado
    for (const hash of ['#inicio', '#relatorios', '#notificacoes', '#equipes', '#pessoas', '#agenda']) {
      await page.goto(origin + '?v=new' + hash);
      await page.locator('main h1').waitFor();
      await assertNoOverflow(page, 'Upgrade ' + hash);
      await runAxe(page, 'Upgrade ' + hash);
    }

    assert.deepEqual(errors, [], `Sem erros durante cadeia de upgrades: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
});

test('Checkpoint D · Jornada integrada representativa ponta a ponta (todos os papéis, R14/R15/H14, UX4-Q01–05, NT01–05, revisão, revogação e mobile)', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const html = await fs.readFile(HO05_HTML, 'utf8');

  // Construir jornada integrada canônica realista sem pagamentos fictícios automáticos
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  let state;
  let soloShowId;
  let pkgAimiId;
  let pkgAlexiaId;
  try {
    state = ho05Seed();
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const samyr = actorWithContext('samyr', NINE_TEAM_ID);
    const gertrudes = actorWithContext('gertrudes', NINE_TEAM_ID);
    const pizza = actorWithContext('pizza', NINE_TEAM_ID);

    updatePersonAccess(state, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance', 'producer'],
      artists: ['DJ Alexia'],
    });
    updatePersonAccess(state, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    const matheusExt = actorWithContext('matheus', 'team-alexia');

    // 1. Vendedor A (Samyr) cria Show avulso (DJ Aimi) e Pacote misto multiartistas (DJ Aimi + DJ Alexia)
    const soloDeal = addDeal(state, samyr, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      terms: 'Jornada integrada D · Show avulso',
      shows: [
        {
          ...blankShow(),
          artist: 'DJ Aimi',
          title: 'Jornada D · Solo Aimi',
          date: '2026-12-20',
          time: '22:00',
          duration: 60,
          city: 'São Paulo',
          pricingMode: 'breakdown',
          fee: '6000,00',
          logistics: '1000,00',
        },
      ],
    });
    soloShowId = soloDeal.shows[0].id;
    addEvidence(state, soloDeal, samyr, {
      type: 'signal',
      amount: '2000,00',
      paidAt: '2026-12-02',
      scope: [soloShowId],
    });

    const pkgDeal = addDeal(state, samyr, {
      owner: 'samyr',
      clientId: state.clients[0].id,
      priceMode: 'individual',
      terms: 'Jornada integrada D · Pacote misto Nine + Externa',
      shows: [
        {
          ...blankShow(),
          artist: 'DJ Aimi',
          title: 'Jornada D · Pacote Aimi',
          date: '2026-12-21',
          time: '21:00',
          duration: 60,
          city: 'Curitiba',
          pricingMode: 'fee',
          fee: '5000,00',
        },
        {
          ...blankShow(),
          artist: 'DJ Alexia',
          title: 'Jornada D · Pacote Alexia',
          date: '2026-12-21',
          time: '23:00',
          duration: 60,
          city: 'Curitiba',
          pricingMode: 'fee',
          fee: '8000,00',
        },
      ],
    });
    pkgAimiId = pkgDeal.shows[0].id;
    pkgAlexiaId = pkgDeal.shows[1].id;
    addEvidence(state, pkgDeal, samyr, {
      type: 'contract',
      file: 'contrato-jornada-d.txt',
      signed: true,
      scope: [pkgAimiId, pkgAlexiaId],
    });

    // 2. Produção entrega custos do Show avulso (Pizza)
    saveEntry(state, soloShowId, pizza, 'producao', {
      kind: 'team',
      personId: 'ho05-pizza',
      description: 'Produção local Jornada D',
      amount: '400,00',
    });
    const costEntry = productionRecord(state, soloShowId).entries.at(-1);
    deliver(state, soloShowId, pizza);

    // 3. Financeiro Nine confere sinal, recebe saldo, paga custo e repasses e fecha Solo Aimi; depois abre revisão pós-fechamento!
    const sigId = soloDeal.evidence[0].id;
    reviewSignal(state, soloShowId, gertrudes, {
      signalId: sigId,
      status: 'confirmed',
      amount: '2000,00',
      date: '2026-12-02',
      book: 'internal',
      holder: 'nine-organization',
    });
    saveReceipt(state, soloShowId, gertrudes, {
      amount: '5000,00',
      date: '2026-12-02',
      holder: 'nine-organization',
      book: 'internal',
    });
    savePayment(state, soloShowId, gertrudes, {
      entryId: costEntry.id,
      amount: '400,00',
      date: '2026-12-02',
    });
    for (const line of position(state, soloShowId, { viewTeamId: NINE_TEAM_ID }).rows.map((r) => r.line)) {
      const p = position(state, soloShowId, { viewTeamId: NINE_TEAM_ID });
      const row = p.rows.find((r) => r.line === line);
      const q = row ? agreedQuote(p, row) : null;
      if (q) payAgreed(state, soloShowId, adminNine, { line, quote: q, date: '2026-12-02' });
    }
    closeAgreed(state, soloShowId, adminNine);
    beginReview(state, soloShowId, adminNine, 'Revisão auditada Jornada D');

    // 4. Externo: Taxa Nine R$ 500 -> Equipe externa informa (H14!) -> Nine confere
    overrideShowTeamFee(state, pkgAlexiaId, adminNine, { mode: 'fixed', amount: '500,00', reason: 'Taxa Jornada D' });
    declareTeamFeePayment(state, pkgAlexiaId, matheusExt, { amount: '500,00', date: '2026-12-02', note: 'Pix taxa D' });
    const feeEntryId = findShow(state, pkgAlexiaId).show.teamFeeObligation.entries[0].id;
    confirmTeamFeePayment(state, pkgAlexiaId, adminNine, {
      entryId: feeEntryId,
      holderId: 'nine-organization',
      date: '2026-12-02',
    });

    // 5. R15: Transferência de Jhow preservando histórico pré-existente
    transferArtistTeam(state, 'admin', 'Jhow', 'team-alexia', {
      reason: 'Transferência Jornada D',
      production: 'external',
      finance: 'external',
    });
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }

  const origin = 'http://offline-e5-d-journey.test/';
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
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    }
    return route.abort();
  });

  const switchRole = async (role, ctx) => {
    await page.goto(origin);
    await page.evaluate(
      ({ keys, payload, r, c }) => {
        localStorage.setItem(keys.stateKey, JSON.stringify(payload));
        localStorage.setItem(keys.roleKey, r);
        localStorage.setItem(keys.roleKey + '-ctx', c);
      },
      { keys: HO05_STORAGE, payload: state, r: role, c: ctx },
    );
    await page.reload();
  };

  try {
    // A) ADMIN Nine em #relatorios (Todas as operações): reflete vendas novas + Taxa Nine R$ 500 confirmada + Fee Nine acertado!
    await switchRole('admin', NINE_TEAM_ID);
    await page.goto(origin + '#relatorios');
    await page.getByRole('heading', { level: 1, name: /Relatórios/i }).waitFor();
    await page.locator('[data-report-filter="scope"]').selectOption('all');
    const repAdminText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(repAdminText, /500,00/, 'Relatórios refletem Taxa Nine confirmada de R$ 500,00');
    assert.match(repAdminText, /Jornada D/, 'Relatórios incluem Shows criados na jornada integrada');
    assert.doesNotMatch(repAdminText, /NaN|undefined/);
    await assertNoOverflow(page, 'D1 Relatórios Integrado 1440');
    await runAxe(page, 'D1 Relatórios Integrado 1440');
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, 'd1-integrated-journey-reports-1440.png'),
      fullPage: true,
    });

    // B) ADMIN Nine em #notificacoes: aviso urgente de revisão pós-fechamento presente!
    await page.goto(origin + '#notificacoes');
    const ntAdminText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(ntAdminText, /Revisão pós-fechamento em aberto/i);
    assert.match(ntAdminText, /Jornada D · Solo Aimi/i);

    // C) Vendedor B (Peterson): NÃO vê Jornada D (carteira de Samyr) nem em #comercial nem em #relatorios!
    await switchRole('peterson', NINE_TEAM_ID);
    await page.goto(origin + '#comercial');
    assert.doesNotMatch(await page.locator('main').innerText(), /Jornada D/);
    await page.goto(origin + '#relatorios');
    assert.doesNotMatch(await page.locator('main').innerText(), /Jornada D/);

    // D) Gestor Externo (Matheus): vê Jornada D · Pacote Alexia, NUNCA vê Solo Aimi ou Pacote Aimi!
    await switchRole('matheus', 'team-alexia');
    await page.goto(origin + '#relatorios');
    const extRepText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(extRepText, /Jornada D · Pacote Alexia/);
    assert.doesNotMatch(extRepText, /Solo Aimi|Pacote Aimi/);

    // E) Artista (DJ Aimi): vê seus Shows em #meus-shows (inclusive Solo Aimi fechado v1 com botão PDF!) e em #relatorios
    await switchRole('artist-aimi', NINE_TEAM_ID);
    await page.goto(origin + '#meus-shows');
    const aimiShowsText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(aimiShowsText, /Jornada D · Solo Aimi/);
    assert.match(aimiShowsText, /PDF v1/);
    await runAxe(page, 'D1 Artista Meus Shows');

    // F) Mobile 390px: #inicio, #relatorios e #notificacoes sem overflow
    await switchRole('admin', NINE_TEAM_ID);
    await page.setViewportSize(mobile.viewport);
    for (const h of ['#inicio', '#relatorios', '#notificacoes']) {
      await page.goto(origin + h);
      await page.locator('main h1').waitFor();
      await assertNoOverflow(page, 'D1 Mobile 390 ' + h);
    }

    assert.deepEqual(errors, [], `Sem erros na jornada integrada: ${errors.join(' | ')}`);
  } finally {
    await context.close();
  }
});
