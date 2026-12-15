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
import { r1Seed } from '../src/r1-demo.mjs';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  configureEnvironment,
} from '../src/domain.mjs';
import { saveEntry, savePayment } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { agreedQuote, payAgreed } from '../src/r1-agreement.mjs';
import { distributeDealReceipts, position, saveTeamTransfer } from '../src/settlement.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  createTeam,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const TECH_HTML = path.join(ROOT, 'offline', 'nine-shows-p03-r1.html');
const EVIDENCE_DIR = path.resolve(ROOT, '..', 'reviews', 'evidence', 'e5-consolidation-integrity');

let runtime;
before(async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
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

async function seedSession(page, origin, keys, state, session) {
  await page.goto(origin);
  await page.evaluate(
    ({ k, payload, sess }) => {
      localStorage.setItem(k.stateKey, JSON.stringify(payload));
      localStorage.setItem(k.roleKey, sess.role);
      if (sess.ctx != null) localStorage.setItem(k.roleKey + '-ctx', sess.ctx);
      else localStorage.removeItem(k.roleKey + '-ctx');
    },
    { k: keys, payload: state, sess: session },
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
  assert.ok(ov <= 1, `Sem overflow horizontal em "${label}" (${ov}px)`);
}

function withHo05Env(fn) {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES_SAFE, artists: HO05_ARTISTS_SAFE });
  try {
    return fn(ho05Seed());
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

test('Checkpoint A Browser 1 (ADV01 + ADV10) · Financeiro externo isolado em pacote 3 equipes e custo interno Nine oculto em Relatórios, modal, CSV e ficha Financeira', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const teamC = createTeam(s, 'admin', { name: 'Equipe Litoral C', artists: [] });
    transferArtistTeam(s, 'admin', 'DJ Keevin', teamC.id, {
      reason: 'Setup browser ADV01',
      production: 'external',
      finance: 'external',
    });
    updatePersonAccess(s, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['finance'],
      artistScopeMode: 'selected',
      artists: ['DJ Alexia'],
    });
    const deal = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      priceMode: 'individual',
      terms: 'Pacote 3 equipes Browser',
      installments: [{ id: 'inst-30k-b', amount: '30000,00', date: '2026-12-10' }],
      shows: [
        { ...blankShow(), id: 'b-adv1-aimi', artist: 'DJ Aimi', title: 'B-ADV01 Aimi', date: '2026-12-20', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), id: 'b-adv1-alexia', artist: 'DJ Alexia', title: 'B-ADV01 Alexia', date: '2026-12-20', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), id: 'b-adv1-keevin', artist: 'DJ Keevin', title: 'B-ADV01 Keevin', date: '2026-12-20', pricingMode: 'fee', fee: '15000,00' },
      ],
    });
    addEvidence(s, deal, adminNine, {
      type: 'contract',
      file: 'b-adv01.pdf',
      signed: true,
      scope: ['b-adv1-aimi', 'b-adv1-alexia', 'b-adv1-keevin'],
    });
    saveReceipt(s, 'b-adv1-aimi', adminNine, {
      amount: '30000,00',
      date: '2026-12-02',
      book: 'internal',
      holder: 'nine-organization',
    });
    distributeDealReceipts(s, 'b-adv1-aimi', adminNine);
    saveTeamTransfer(s, 'b-adv1-aimi', adminNine, {
      fromTeamId: NINE_TEAM_ID,
      toTeamId: teamC.id,
      amount: '15000,00',
      date: '2026-12-02',
      payer: 'nine-organization',
      recipient: 'Equipe Litoral C',
      destination: 'PIX-LITORAL-C',
      destinationType: 'pix',
    });
    // Despesa interna Nine de R$ 300 em Show externo de DJ Alexia (ADV10)
    saveEntry(s, 'ho05-alexia-externa', adminNine, 'financeiro', {
      requestId: 'b-adv10-300',
      nineCost: true,
      kind: 'expense',
      description: 'Custo sigiloso Nine Browser',
      amount: '300,00',
      otherReceiver: true,
      receiverIdQuery: 'Fornecedor Sigiloso Nine',
      costDestination: 'PIX-SIG-NINE',
      costDestinationType: 'pix',
    });
    savePayment(s, 'ho05-alexia-externa', adminNine, {
      entryId: 'b-adv10-300',
      amount: '300,00',
      date: '2026-12-02',
      recipient: 'Fornecedor Sigiloso Nine',
      destination: 'PIX-SIG-NINE',
      destinationType: 'pix',
    });
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv01.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv01.local/#relatorios', HO05_STORAGE, state, {
      role: 'matheus',
      ctx: 'team-alexia',
    });
    await page.waitForSelector('[data-reports-root]');
    await page.click('[data-action="report-tab"][data-tab="finance"]');

    const finText = await page.locator('[data-reports-root]').innerText();
    assert.doesNotMatch(finText, /Equipe Litoral C|30\.000,00|15\.000,00/, 'UI Financeiro externo nunca expõe 30k, 15k ou Equipe Litoral C');
    assert.match(finText, /10\.000,00/, 'Exibe corretamente os R$ 10.000,00 pendentes em trânsito para Equipe DJ Alexia');
    await assertNoOverflow(page, 'ADV01 Financeiro externo 1440px');
    await runAxe(page, 'ADV01 Financeiro externo');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'a01-external-finance-isolation-1440.png'), fullPage: false });

    // Abrir modal de Repasses entre equipes e baixar CSV real
    await page.click('[data-report-kpi="rep"] [data-action="report-open-source"]');
    await page.waitForSelector('[data-ux04-modal-body]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-modal-action="export-all"]'),
    ]);
    const csvPath = await download.path();
    const csvText = await fs.readFile(csvPath, 'utf8');
    assert.doesNotMatch(csvText, /Equipe Litoral C|15000/, 'CSV baixado nunca vaza repasse Nine -> Equipe Litoral C');
    await page.click('[data-ux04-modal-body] [data-action="close-overlay"]');

    // Aba Custos e ficha direta #financeiro/ho05-alexia-externa nunca exibem Fornecedor Sigiloso Nine (ADV10)
    await page.click('[data-action="report-tab"][data-tab="costs"]');
    const costsText = await page.locator('[data-reports-root]').innerText();
    assert.doesNotMatch(costsText, /Fornecedor Sigiloso Nine|Custo sigiloso Nine Browser|300,00/);

    await page.goto('https://ho05-adv01.local/#financeiro/ho05-alexia-externa');
    const fichaText = await page.locator('main').innerText();
    assert.doesNotMatch(fichaText, /Fornecedor Sigiloso Nine|Custo sigiloso Nine Browser/, 'Ficha financeira externa também não vaza custo interno Nine');
    assert.equal(errors.length, 0, 'Zero erros de console');
  } finally {
    await context.close();
  }
});

test('Checkpoint A Browser 2 (ADV02) · Escopo vazio ([]) do Financeiro Nine bloqueia Shows em #financeiro, URL direta, #relatorios e CSV', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    updatePersonAccess(s, 'admin', 'gertrudes', NINE_TEAM_ID, {
      active: true,
      roles: ['finance'],
      artistScopeMode: 'selected',
      artists: [],
    });
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv02.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv02.local/#relatorios', HO05_STORAGE, state, {
      role: 'gertrudes',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('[data-reports-root]');
    const repText = await page.locator('[data-reports-root]').innerText();
    assert.doesNotMatch(repText, /DJ Aimi|Jhow|DJ Keevin|DJ Alexia/, 'Escopo vazio [] não revela nenhum artista em Relatórios');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'a02-nine-finance-empty-scope-1440.png'), fullPage: false });

    // Download CSV da tabela principal -> zero linhas de Shows!
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-action="report-export-table"]'),
    ]);
    const csvText = await fs.readFile(await download.path(), 'utf8');
    assert.doesNotMatch(csvText, /DJ Aimi|Jhow|DJ Keevin|DJ Alexia/, 'CSV de escopo vazio não contém nenhum Show');

    // Tentativa de URL direta #financeiro/ho05-aimi-passado bloqueada
    await page.goto('https://ho05-adv02.local/#financeiro/ho05-aimi-passado');
    const directText = await page.locator('main').innerText();
    assert.doesNotMatch(directText, /Mesa financeira|Marque como pago/, 'URL direta #financeiro/<id> bloqueada para escopo vazio');
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});

test('Checkpoint A Browser 3 (ADV04 / RP01) · Pacote global R$ 30.000 (Aimi + Jhow): mobile 390px login Aimi + CSV Sem base, e filtro ADMIN por artista sem atribuir 30k', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    updatePersonAccess(s, 'admin', 'artist-aimi', NINE_TEAM_ID, {
      active: true,
      roles: ['artist'],
      artists: ['DJ Aimi'],
    });
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      priceMode: 'package',
      total: '30000,00',
      terms: 'Pacote Global 30k Browser',
      shows: [
        { ...blankShow(), id: 'b-pkg-aimi', artist: 'DJ Aimi', title: 'Global Aimi', date: '2026-12-20' },
        { ...blankShow(), id: 'b-pkg-jhow', artist: 'Jhow', title: 'Global Jhow', date: '2026-12-21' },
      ],
    });
    addEvidence(s, deal, adminNine, {
      type: 'contract',
      file: 'pkg30k.pdf',
      signed: true,
      scope: ['b-pkg-aimi', 'b-pkg-jhow'],
    });
    return s;
  });

  // 1) Visão pessoal mobile 390px da artista DJ Aimi
  const { context: ctxArt, page: pageArt, errors: errArt } = await createPage('https://ho05-adv04-art.local/', html, mobile);
  try {
    await seedSession(pageArt, 'https://ho05-adv04-art.local/#relatorios', HO05_STORAGE, state, {
      role: 'artist-aimi',
      ctx: NINE_TEAM_ID,
    });
    await pageArt.waitForSelector('[data-reports-root]');
    await pageArt.click('[data-action="report-tab"][data-tab="artists"]');
    const artText = await pageArt.locator('[data-reports-root]').innerText();
    assert.doesNotMatch(artText, /30\.000,00|Jhow/, 'Visão pessoal mobile de Aimi nunca expõe R$ 30.000 nem Jhow');
    assert.match(artText, /Sem base/);
    await assertNoOverflow(pageArt, 'ADV04 Artista 390px');
    await runAxe(pageArt, 'ADV04 Artista 390px');
    await pageArt.screenshot({ path: path.join(EVIDENCE_DIR, 'a04-artist-global-package-390.png'), fullPage: false });

    await pageArt.click('[data-action="report-tab"][data-tab="overview"]');
    await pageArt.click('button:has-text("Volume dos meus Shows")');
    await pageArt.waitForSelector('[data-ux04-modal-body]');
    const [download] = await Promise.all([
      pageArt.waitForEvent('download'),
      pageArt.click('[data-modal-action="export-all"]'),
    ]);
    const csvArt = await fs.readFile(await download.path(), 'utf8');
    assert.doesNotMatch(csvArt, /30000|Jhow/, 'CSV da artista em 390px não vaza R$ 30.000 nem Jhow');
    assert.match(csvArt, /Sem base/);
    assert.equal(errArt.length, 0);
  } finally {
    await ctxArt.close();
  }

  // 2) Visão ADMIN 1440px: universo completo = R$ 30.000,00 em grupo explícito; filtro DJ Aimi = Sem base!
  const { context: ctxAdm, page: pageAdm, errors: errAdm } = await createPage('https://ho05-adv04-adm.local/', html, desktop);
  try {
    await seedSession(pageAdm, 'https://ho05-adv04-adm.local/#relatorios', HO05_STORAGE, state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    await pageAdm.waitForSelector('[data-reports-root]');
    const soldAllText = await pageAdm.locator('[data-report-kpi="sold"]').innerText();
    assert.match(soldAllText, /30\.000,00/);
    const distText = await pageAdm.locator('[data-report-dist]').innerText();
    assert.match(distText, /Pacote global \(sem divisão por artista\)/);

    await pageAdm.selectOption('select[name="artist"]', 'DJ Aimi');
    const soldAimiText = await pageAdm.locator('[data-report-kpi="sold"]').innerText();
    assert.match(soldAimiText, /Sem base/, 'Filtro DJ Aimi em pacote global exibe Sem base');
    assert.doesNotMatch(soldAimiText, /30\.000,00/);
    assert.equal(errAdm.length, 0);
  } finally {
    await ctxAdm.close();
  }
});

test('Checkpoint A Browser 4 (ADV03 / RP06) · Bundle técnico p03-palco: Ana vê venda própria mas NUNCA comissão de R$ 700 paga a Bia Passo (UI, modal e CSV)', async () => {
  const techHtml = await fs.readFile(TECH_HTML, 'utf8');
  const techState = r1Seed();
  const pos = position(techState, 'p03-palco');
  const commRow = pos.rows.find((r) => r.kind === 'commission');
  payAgreed(techState, 'p03-palco', 'finance', {
    line: commRow.line,
    quote: agreedQuote(pos, commRow),
    date: '2026-12-02',
  });

  const TECH_KEYS = {
    stateKey: 'nine-shows-p03-r1-state-v1',
    roleKey: 'nine-shows-p03-r1-role-v1',
  };
  const { context, page, errors } = await createPage('https://p03-adv03.local/', techHtml, desktop);
  try {
    await seedSession(page, 'https://p03-adv03.local/#relatorios', TECH_KEYS, techState, {
      role: 'ana',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('[data-reports-root]');
    const commPaidKpi = await page.locator('[data-report-kpi="commPaid"]').innerText();
    assert.match(commPaidKpi, /R\$\s*0,00/, 'Minhas comissões pagas de Ana é R$ 0,00');
    assert.doesNotMatch(commPaidKpi, /700,00/);
    const allRepText = await page.locator('[data-reports-root]').innerText();
    assert.doesNotMatch(allRepText, /Bia Passo|700,00/, 'Relatório de Ana não expõe Bia Passo nem R$ 700,00');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'a03-seller-ana-no-third-party-comm-1440.png'), fullPage: false });

    await page.click('[data-report-kpi="commPaid"] [data-action="report-open-source"]');
    await page.waitForSelector('[data-ux04-modal-body]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-modal-action="export-all"]'),
    ]);
    const csvAna = await fs.readFile(await download.path(), 'utf8');
    assert.doesNotMatch(csvAna, /Bia Passo|700/, 'CSV de comissões de Ana nunca vaza Bia Passo');
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});
