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
  configureEnvironment,
} from '../src/domain.mjs';
import { saveReceipt } from '../src/receipts.mjs';
import { agreedQuote, payAgreed } from '../src/r1-agreement.mjs';
import { distributeDealReceipts, position } from '../src/settlement.mjs';
import { NINE_TEAM_ID, actorWithContext } from '../src/teams.mjs';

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

test('Checkpoint C Browser 1 (ADV11) · Jornada real na UI #novo: ADMIN Nine registra operação externa apenas acompanhada sem mutação de estado; vendedor comum não vê campo extra', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    return s;
  });

  // 1) Vendedor comum (Samyr) mantém formulário #novo limpo, sem campo commercialOrigin
  const { context: ctxSell, page: pageSell, errors: errSell } = await createPage('https://ho05-adv11-sell.local/', html, desktop);
  try {
    await seedSession(pageSell, 'https://ho05-adv11-sell.local/#novo', state, {
      role: 'samyr',
      ctx: NINE_TEAM_ID,
    });
    await pageSell.waitForSelector('#new-form');
    assert.equal(await pageSell.locator('select[name="commercialOrigin"]').count(), 0, 'Vendedor comum não recebe campo extra em #novo');
    assert.equal(errSell.length, 0);
  } finally {
    await ctxSell.close();
  }

  // 2) ADMIN Nine registra e confirma operação externa acompanhada pela UI real
  const { context, page, errors } = await createPage('https://ho05-adv11-adm.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv11-adm.local/#novo', state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('#new-form');
    await page.selectOption('select[name="s0-artist"]', 'DJ Alexia');
    await page.click('details.owner-context summary');
    await page.selectOption('select[name="commercialOrigin"]', 'external_team');
    await page.selectOption('select[name="originTeamId"]', 'team-alexia');
    await page.selectOption('select[name="clientId"]', state.clients[0].id);
    await page.fill('input[name="common-title"]', 'Show Acompanhado UI');
    await page.fill('input[name="common-date"]', '26/12/2026');
    await page.selectOption('select[name="s0-pricingType"]', 'fee');
    await page.fill('input[name="s0-fee"]', '30000,00');
    await page.fill('textarea[name="terms"]', 'Operação externa acompanhada registrada pela UI');
    await page.click('#new-form .save-menu, #new-form details:has(button[value="contract"]) summary');
    await page.click('#new-form button[type="submit"][value="contract"]');

    // Confirmar com contrato assinado no diálogo aberto automaticamente
    await page.waitForSelector('dialog[open]');
    await page.click('dialog[open] [data-action="sample-contract"]');
    await page.check('dialog[open] input[name="signed"]');
    await page.click('dialog[open] button[type="submit"]');
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');

    await page.goto('https://ho05-adv11-adm.local/#relatorios');
    await page.waitForSelector('[data-reports-root]');
    await page.selectOption('select[name="period"]', 'all');
    await page.selectOption('select[name="scope"]', 'all');
    await page.click('[data-action="report-tab"][data-tab="commercial"]');

    const soldText = await page.locator('[data-report-kpi="sold"]').innerText();
    const extText = await page.locator('[data-report-kpi="external"]').innerText();
    assert.match(soldText, /R\$\s*0,00/, 'Vendido pela Nine permanece R$ 0,00');
    assert.match(extText, /30\.000,00/, 'Vendas externas acompanhadas registra R$ 30.000,00 pela jornada UI');
    await runAxe(page, 'ADV11 Acompanhamento externo UI');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'c11-admin-accompanied-external-sale-1440.png'), fullPage: false });
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});

test('Checkpoint C Browser 2 (ADV12) · Central #notificacoes mantém aviso urgente da 1ª parcela vencida (30/11) mesmo após pagamento vinculado à 2ª parcela futura (10/02/2027)', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const gertrudes = actorWithContext('gertrudes', NINE_TEAM_ID);
    const deal = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      terms: 'ADV12 Browser',
      installments: [
        { id: 'inst-nov', amount: '2500,00', date: '2026-11-30' },
        { id: 'inst-feb', amount: '2500,00', date: '2027-02-10' },
      ],
      shows: [{ ...blankShow(), id: 'b-adv12', artist: 'DJ Aimi', title: 'Festival Parcelas Fora de Ordem', date: '2026-12-20', pricingMode: 'fee', fee: '5000,00' }],
    });
    addEvidence(s, deal, adminNine, { type: 'contract', file: 'b12.pdf', signed: true, scope: ['b-adv12'] });
    saveReceipt(s, 'b-adv12', gertrudes, {
      amount: '2500,00',
      date: '2026-12-01',
      installmentId: 'inst-feb',
      book: 'internal',
      holder: 'nine-organization',
    });
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv12.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv12.local/#notificacoes', state, {
      role: 'gertrudes',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('main');
    const mainText = await page.locator('main').innerText();
    assert.match(mainText, /Parcela vencida sem recebimento confirmado/);
    assert.match(mainText, /30\/11\/2026[\s\S]*2\.500,00/);
    assert.doesNotMatch(mainText, /10\/02\/2027/);
    await runAxe(page, 'ADV12 Notificações parcela fora de ordem');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'c12-out-of-order-installment-notice-1440.png'), fullPage: false });
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});

test('Checkpoint C Browser 3 (ADV13 + ADV15 + UX Polish) · Ranking filtrado por cidade, arredondamento half-up 6.000,01 + cobertura dinâmica no modal/CSV e zero códigos internos D07/UX4 na UI', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const d1 = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      priceMode: 'individual',
      terms: 'SP',
      shows: [
        { ...blankShow(), id: 'c13-sp1', artist: 'DJ Aimi', title: 'SP 1', date: '2026-12-15', venueId: 'ho05-ven-galpao', city: 'São Paulo', pricingMode: 'fee', fee: '6000,01' },
        { ...blankShow(), id: 'c13-sp2', artist: 'DJ Aimi', title: 'SP 2', date: '2026-12-16', venueId: 'ho05-ven-galpao', city: 'São Paulo', pricingMode: 'fee', fee: '6000,01' },
      ],
    });
    const d2 = addDeal(s, adminNine, {
      owner: 'peterson',
      clientId: s.clients.find((c) => c.owner === 'peterson')?.id || s.clients[2].id,
      terms: 'Santos',
      shows: [
        { ...blankShow(), id: 'c13-st1', artist: 'Jhow', title: 'Santos 1', date: '2026-12-17', venueId: 'ho05-ven-costa', city: 'Santos', pricingMode: 'fee', fee: '6000,00' },
      ],
    });
    addEvidence(s, d1, adminNine, { type: 'contract', file: 'c13a.pdf', signed: true, scope: ['c13-sp1', 'c13-sp2'] });
    addEvidence(s, d2, adminNine, { type: 'contract', file: 'c13b.pdf', signed: true, scope: ['c13-st1'] });
    saveReceipt(s, 'c13-sp1', adminNine, { amount: '12000,02', date: '2026-12-01', book: 'internal', holder: 'nine-organization' });
    distributeDealReceipts(s, 'c13-sp1', adminNine);
    const pSp = position(s, 'c13-sp1', { viewTeamId: NINE_TEAM_ID });
    const feeRow = pSp.rows.find((r) => r.kind === 'fee');
    payAgreed(s, 'c13-sp1', adminNine, { line: feeRow.line, quote: agreedQuote(pSp, feeRow), date: '2026-12-01' });
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv13.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv13.local/#relatorios', state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    await page.waitForSelector('[data-reports-root]');

    // Verificar Ticket médio de cachê half-up 18.000,02 / 3 = R$ 6.000,01 e recalculo local no modal + CSV!
    const cacheKpiText = await page.locator('[data-report-kpi="cache"]').innerText();
    assert.match(cacheKpiText, /6\.000,01/, 'KPI Ticket médio de cachê = R$ 6.000,01 (half-up)');
    await page.click('[data-report-kpi="cache"] [data-action="report-open-source"]');
    await page.waitForSelector('[data-ux04-modal-body]');
    await page.selectOption('[data-ux04-modal-body] select[data-local-filter="artist"]', 'Jhow');
    const subtotalText = await page.locator('[data-ux04-modal-body] .ux04-subtotal').innerText();
    assert.match(subtotalText, /6\.000,00[\s\S]*1 registros/);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-modal-action="export-filtered"]'),
    ]);
    const csvFiltered = await fs.readFile(await download.path(), 'utf8');
    assert.match(csvFiltered, /1 de 1 apresentações com base conhecida/);
    assert.doesNotMatch(csvFiltered, /3 de 3/);
    await page.click('[data-ux04-modal-body] [data-action="close-overlay"]');

    // Filtrar por Cidade = Santos na aba Comercial -> Ranking contém somente Peterson e zero códigos técnicos (D07/UX4-Q04/D06.5)
    await page.click('[data-action="report-tab"][data-tab="commercial"]');
    await page.click('button:has-text("Mais filtros")');
    await page.selectOption('select[name="city"]', 'Santos');
    const rankText = await page.locator('.ux04-ranklist').innerText();
    assert.match(rankText, /Peterson/);
    assert.doesNotMatch(rankText, /Samyr/, 'Ranking filtrado por Santos exclui vendas de São Paulo');

    const fullUiText = await page.locator('[data-reports-root]').innerText();
    assert.doesNotMatch(fullUiText, /D07\.|UX4-Q0|D06\.5|ADV-05/, 'Nenhum código interno de especificação visível na UI');
    await page.locator('.ux04-ranklist').scrollIntoViewIfNeeded();
    await runAxe(page, 'ADV13 Ranking filtrado e UX limpa');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'c13-filtered-ranking-clean-ux-1440.png'), fullPage: false });
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});

test('Checkpoint C Browser 4 (ADV16) · Negociação ativa não confirmada anterior a DEMO_DAY expira automaticamente ao carregar/recarregar o HTML e atualiza #comercial e #relatorios de forma idempotente', async () => {
  const html = await fs.readFile(HO05_HTML, 'utf8');
  const state = withHo05Env((s) => {
    s.deals = [];
    const adminNine = actorWithContext('admin', NINE_TEAM_ID);
    const deal = addDeal(s, adminNine, {
      owner: 'samyr',
      clientId: s.clients[0].id,
      terms: 'Negociação passada para expiração no boot',
      shows: [
        { ...blankShow(), id: 'b-exp-past', artist: 'DJ Aimi', title: 'Proposta Novembro Não Confirmada', date: '2026-12-05', pricingMode: 'fee', fee: '8000,00' },
      ],
    });
    // Preparar data anterior a DEMO_DAY (02/12/2026) ainda com phase === 'active' antes de abrir o navegador
    deal.shows[0].date = '2026-11-15';
    assert.equal(deal.shows[0].phase, 'active');
    return s;
  });

  const { context, page, errors } = await createPage('https://ho05-adv16.local/', html, desktop);
  try {
    await seedSession(page, 'https://ho05-adv16.local/#comercial', state, {
      role: 'admin',
      ctx: NINE_TEAM_ID,
    });
    // Recarregar segunda vez para provar idempotência de trilha no storage
    await page.reload();

    const storedAfterBoot = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), HO05_STORAGE.stateKey);
    const showAfter = storedAfterBoot.deals[0].shows[0];
    assert.equal(showAfter.phase, 'expired', 'Ciclo real do app expira automaticamente a negociação passada não confirmada');
    const expHistCount = showAfter.history.filter((h) => /Negociação expirada/i.test(h.label)).length;
    assert.equal(expHistCount, 1, 'Exatamente 1 registro de histórico após reload (idempotente)');

    await page.goto('https://ho05-adv16.local/#relatorios');
    await page.waitForSelector('[data-reports-root]');
    await page.click('[data-action="report-tab"][data-tab="commercial"]');
    const convBoxText = await page.locator('[data-conversion-summary]').innerText();
    assert.match(convBoxText, /0,0%/, 'Conversão contabiliza 0 confirmadas de 1 encerrada (expirada)');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'c16-auto-expired-negotiation-reload-1440.png'), fullPage: false });
    assert.equal(errors.length, 0);
  } finally {
    await context.close();
  }
});
