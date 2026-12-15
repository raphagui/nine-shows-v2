import { acknowledgeImpact } from './commercial-impact-support.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, setup } from './browser-support.mjs';
import {
  HO05_ARTISTS as HO05_ARTISTS_SAFE,
  HO05_ROLES as HO05_ROLES_SAFE,
  HO05_STORAGE,
  ho05Seed,
} from '../src/ho05-demo.mjs';
import {
  ARTISTS,
  ROLES,
  addDeal,
  addEvidence,
  blankShow,
  changePhase,
  configureEnvironment,
} from '../src/domain.mjs';
import { deliver, productionRecord, saveEntry, savePayment } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';
import { beginReview, position, recordRights } from '../src/settlement.mjs';
import {
  confirmTeamFeePayment,
  declareTeamFeePayment,
  markTeamFeeNotLocated,
  overrideShowTeamFee,
} from '../src/team-fees.mjs';
import {
  NINE_TEAM_ID,
  actorWithContext,
  createTeam,
  transferArtistTeam,
  updatePersonAccess,
} from '../src/teams.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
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

async function seedSession(page, origin, state, session) {
  await page.goto(origin);
  await page.evaluate(
    ({ k, payload, sess }) => {
      localStorage.setItem(k.stateKey, JSON.stringify(payload));
      localStorage.setItem(k.roleKey, sess.role);
      if (sess.ctx != null) localStorage.setItem(k.roleKey + '-ctx', sess.ctx);
      else localStorage.removeItem(k.roleKey + '-ctx');
    },
    { k: HO05_STORAGE, payload: state, sess: session },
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

test('Checkpoint B Browser 1 (ADV07) · Fechamento v1 congelado na UI enquanto revisão pós-fechamento aberta aparece separadamente como provisória', async () => {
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
      terms: 'ADV07 Browser v1',
      shows: [{ ...blankShow(), id: 'b-adv7', artist: 'DJ Aimi', title: 'Show Fechado v1', date: '2026-12-10', pricingMode: 'fee', fee: '10000,00' }],
    });
    addEvidence(s, deal, adminNine, { type: 'contract', file: 'b7.pdf', signed: true, scope: ['b-adv7'] });
    saveReceipt(s, 'b-adv7', adminNine, { amount: '10000,00', date: '2026-11-20', book: 'internal', holder: 'nine-organization' });
    deliver(s, 'b-adv7', adminNine);
    for (const line of position(s, 'b-adv7', { viewTeamId: NINE_TEAM_ID }).rows.map((r) => r.line)) {
      const p = position(s, 'b-adv7', { viewTeamId: NINE_TEAM_ID });
      const row = p.rows.find((r) => r.line === line);
      const q = row ? agreedQuote(p, row) : null;
      if (q) payAgreed(s, 'b-adv7', adminNine, { line, quote: q, date: '2026-11-21' });
    }
    closeAgreed(s, 'b-adv7', adminNine); // v1 net result = R$ 8.000,00

    beginReview(s, 'b-adv7', adminNine, 'Revisão aberta ADV07');
    saveEntry(s, 'b-adv7', adminNine, 'financeiro', {
      kind: 'expense',
      description: 'Despesa extra R$ 700 em revisão',
      amount: '700,00',
      receiverIdQuery: 'Fornecedor Revisão',
      costDestination: 'PIX-REV',
      costDestinationType: 'pix',
    });
    recordRights(s, 'b-adv7', adminNine, { reagreed: true, reason: 'Direitos revisados provisórios' }); // provisional = R$ 7.300,00
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv07.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv07.local/#relatorios', state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('[data-reports-root]');
    await page.click('[data-action="report-tab"][data-tab="finance"]');

    const closedBtn = await page.locator('button.ux04-amountrow:has-text("Resultado carreira fechado")').innerText();
    const provBtn = await page.locator('button.ux04-amountrow:has-text("Carreira provisória")').innerText();
    assert.match(closedBtn, /8\.000,00/, 'Resultado fechado mantém snapshot v1 (R$ 8.000,00)');
    assert.match(provBtn, /7\.300,00/, 'Revisão aberta aparece separada em provisório (R$ 7.300,00)');
    await runAxe(page, 'ADV07 Fechamento v1 vs revisão aberta');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'b07-closure-v1-vs-open-review-1440.png'), fullPage: false });
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});

test('Checkpoint B Browser 2 (ADV08) · Beneficiários por ID canônico (Samyr 750 único) e pagamento redirecionado separado de Bruno no modal e CSV', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      terms: 'ADV08 Browser',
      shows: [{ ...blankShow(), id: 'b-adv8', artist: 'DJ Aimi', title: 'ADV08 Show', date: '2026-12-12', pricingMode: 'fee', fee: '5000,00' }],
    });
    addEvidence(s, deal, adminNine, { type: 'contract', file: 'b8.pdf', signed: true, scope: ['b-adv8'] });
    saveReceipt(s, 'b-adv8', adminNine, { amount: '5000,00', date: '2026-11-25', book: 'internal', holder: 'nine-organization' });

    saveEntry(s, 'b-adv8', adminNine, 'producao', {
      kind: 'team',
      personId: 'ho05-samyr',
      description: 'Apoio Samyr',
      amount: '250,00',
    });
    const samyrEntry = productionRecord(s, 'b-adv8').entries.at(-1);
    savePayment(s, 'b-adv8', adminNine, { entryId: samyrEntry.id, amount: '250,00', date: '2026-11-26' });

    const p = position(s, 'b-adv8', { viewTeamId: NINE_TEAM_ID });
    const commRow = p.rows.find((r) => r.kind === 'commission');
    payAgreed(s, 'b-adv8', adminNine, { line: commRow.line, quote: agreedQuote(p, commRow), date: '2026-11-26' });

    saveEntry(s, 'b-adv8', adminNine, 'producao', {
      kind: 'team',
      personId: 'ho05-bruno',
      description: 'Coordenação Bruno',
      amount: '500,00',
    });
    const brunoEntry = productionRecord(s, 'b-adv8').entries.at(-1);
    savePayment(s, 'b-adv8', adminNine, { entryId: brunoEntry.id, amount: '300,00', date: '2026-11-26' });
    const payId = productionRecord(s, 'b-adv8').entries.at(-1).payments[0].id;
    savePayment(s, 'b-adv8', adminNine, {
      entryId: brunoEntry.id,
      paymentId: payId,
      amount: '200,00',
      date: '2026-11-26',
      recipient: 'Fornecedor Substituto',
      destination: 'PIX-SUB',
      destinationType: 'pix',
      note: 'Redirecionado',
    });
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv08.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv08.local/#relatorios', state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('[data-reports-root]');
    await page.click('[data-action="report-tab"][data-tab="costs"]');

    const rows = page.locator('button.ux04-tablerow');
    const allRowsText = await rows.allInnerTexts();
    const samyrMatches = allRowsText.filter((t) => /Samyr/i.test(t));
    assert.equal(samyrMatches.length, 1, 'Samyr consolidado em uma única linha');
    assert.match(samyrMatches[0], /750,00/);

    const substMatches = allRowsText.filter((t) => /Fornecedor Substituto/i.test(t));
    assert.equal(substMatches.length, 1);
    assert.match(substMatches[0], /200,00/);

    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'b08-beneficiaries-canonical-identity-1440.png'), fullPage: false });

    // Abrir modal de Bruno Cardoso -> 0 pagos, 500 em aberto (nunca soma 200 + 500 = 700!)
    await page.click('button.ux04-tablerow:has-text("Bruno Cardoso")');
    await page.waitForSelector('[data-ux04-modal-body]');
    const modalText = await page.locator('[data-ux04-modal-body]').innerText();
    assert.match(modalText, /Obrigações em aberto/);
    assert.doesNotMatch(modalText, /700,00|200,00/);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-modal-action="export-all"]'),
    ]);
    const csvBruno = await fs.readFile(await download.path(), 'utf8');
    assert.doesNotMatch(csvBruno, /200,00|700,00|Fornecedor Substituto/);
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});

test('Checkpoint B Browser 3 (ADV06 + ADV09 / RP03 + RP04) · Cobertura externa Sem base (nunca R$ 0 confirmado), titular externo indefinido R$ 1.800 e excedente/não localizada preservados em cancelamento', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    updatePersonAccess(s, 'admin', 'matheus', 'team-alexia', {
      active: true,
      roles: ['manager', 'finance'],
      artists: ['DJ Alexia'],
    });
    const matheusExt = actorWithContext('matheus', 'team-alexia');
    const teamC = createTeam(s, 'admin', { name: 'Equipe C Browser', artists: [] });
    transferArtistTeam(s, 'admin', 'DJ Keevin', teamC.id, {
      reason: 'ADV09 2 ext browser',
      production: 'external',
      finance: 'external',
    });

    const d = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      priceMode: 'individual',
      terms: 'ADV06+09 Browser',
      shows: [
        { ...blankShow(), id: 'b9-e1', artist: 'DJ Alexia', title: 'Ext Ativo 1', date: '2026-12-20', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), id: 'b9-e2', artist: 'DJ Keevin', title: 'Ext Ativo 2', date: '2026-12-21', pricingMode: 'fee', fee: '5000,00' },
        { ...blankShow(), id: 'b6-exc', artist: 'DJ Alexia', title: 'Ext Cancel Exc', date: '2026-12-22', pricingMode: 'fee', fee: '10000,00' },
        { ...blankShow(), id: 'b6-nl', artist: 'DJ Alexia', title: 'Ext Cancel NotLoc', date: '2026-12-23', pricingMode: 'fee', fee: '5000,00' },
      ],
    });
    addEvidence(s, d, adminNine, { type: 'contract', file: 'b9.pdf', signed: true, scope: ['b9-e1', 'b9-e2', 'b6-exc', 'b6-nl'] });

    // Depósito externo de R$ 1.800 sem equipe titular identificada entre 2 equipes externas
    saveReceipt(s, 'b9-e1', adminNine, { amount: '1800,00', date: '2026-12-01', book: 'external' });

    // Excedente R$ 200 e Não localizada R$ 50 preservados após cancelamento (ADV06)
    overrideShowTeamFee(s, 'b6-exc', adminNine, { mode: 'fixed', amount: '1000,00', reason: 'Taxa 1000' });
    const dec1 = declareTeamFeePayment(s, 'b6-exc', matheusExt, { amount: '1000,00', date: '2026-11-18' });
    confirmTeamFeePayment(s, 'b6-exc', adminNine, { entryId: dec1.id, holderId: 'nine-organization', date: '2026-11-18' });
    overrideShowTeamFee(s, 'b6-exc', adminNine, { mode: 'fixed', amount: '800,00', reason: 'Redução 800' });
    acknowledgeImpact(token => changePhase(s, d, d.shows[2], adminNine, 'canceled', 'Cancelado com excedente', null, token));

    overrideShowTeamFee(s, 'b6-nl', adminNine, { mode: 'fixed', amount: '50,00', reason: 'Taxa 50' });
    const dec2 = declareTeamFeePayment(s, 'b6-nl', matheusExt, { amount: '50,00', date: '2026-11-19' });
    markTeamFeeNotLocated(s, 'b6-nl', adminNine, { entryId: dec2.id, note: 'Não localizado' });
    acknowledgeImpact(token => changePhase(s, d, d.shows[3], adminNine, 'canceled', 'Cancelado com não localizada', null, token));
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv09.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv09.local/#relatorios', state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('[data-reports-root]');
    await page.selectOption('select[name="scope"]', 'external');

    await page.click('[data-action="report-tab"][data-tab="costs"]');
    const expPaidKpi = await page.locator('[data-report-kpi="expensesPaid"]').innerText();
    const sharesPaidKpi = await page.locator('[data-report-kpi="sharesPaid"]').innerText();
    assert.match(expPaidKpi, /Sem base/, 'Custos externos sem livro interno exibem Sem base (nunca R$ 0,00)');
    assert.match(sharesPaidKpi, /Sem base/, 'Carreira externa sem livro interno exibe Sem base (nunca R$ 0,00)');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'b09-external-coverage-unknown-vs-zero-1440.png'), fullPage: false });

    await page.click('[data-action="report-tab"][data-tab="finance"]');
    const finText = await page.locator('[data-reports-root]').innerText();
    assert.match(finText, /Recebido · titular não identificado[\s\S]*1\.800,00/);
    assert.match(finText, /Excedente em taxas[\s\S]*200,00/);
    assert.match(finText, /Taxas não localizadas[\s\S]*50,00/);
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});
