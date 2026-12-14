import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { desktop, role, setup } from './browser-support.mjs';
import { ARTISTS, ROLES, configureEnvironment } from '../src/domain.mjs';
import { HO05_ARTISTS, HO05_ROLES, HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const HO05_HTML = path.join(ROOT, 'offline', 'nine-shows-demo-ho05.html');
const EVIDENCE_DIR = path.resolve(ROOT, '..', 'reviews', 'evidence', 'ux03b-integrity');
const V3_COMMIT = '0cb8ccd1599577480ecc91ab6ff4aaa25e5d2ff7';
const OLD_V4_COMMIT = 'e5e88dee23b77577ec5cbd35881fedfea44c3bed';

let runtime;
before(async () => {
  runtime = await setup();
});
after(async () => runtime?.close());

function makeHo05Seed() {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  try {
    return ho05Seed();
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }
}

async function createOfflinePage(origin, getHtml) {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR', acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await context.route('**/*', (route) => {
    if (route.request().url().startsWith(origin)) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: getHtml() });
    }
    return route.abort();
  });
  return { context, page, errors };
}

test('R09 browser · upgrade REAL v3 (0cb8ccd1) -> v4 contaminado (e5e88de) -> novo HTML offline repara raw team-nine sem reset e com idempotência', async () => {
  const newHtml = await fs.readFile(HO05_HTML, 'utf8');
  const v3Html = execFileSync('git', ['show', `${V3_COMMIT}:prototype/offline/nine-shows-demo-ho05.html`], {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });
  const oldV4Html = execFileSync('git', ['show', `${OLD_V4_COMMIT}:prototype/offline/nine-shows-demo-ho05.html`], {
    encoding: 'utf8',
    maxBuffer: 25 * 1024 * 1024,
  });

  const origin = 'http://ho05-integrity-r09.invalid/';
  let activeHtml = v3Html;
  const { context, page, errors } = await createOfflinePage(origin, () => activeHtml);

  try {
    // 1. Abrir HTML v3 real (0cb8ccd1), gravar schema v3 real (criando Show ou alterando escopo de Jhow para externo na v3)
    await page.goto(origin + '#financeiro/ho05-jhow-show', { waitUntil: 'load' });
    await page.waitForSelector('main');
    await role(page, 'bruno');
    await page.goto(origin + '#financeiro/ho05-jhow-show', { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Responsabilidades do Show' }).click();
    const scopeDlg = page.getByRole('dialog').last();
    await scopeDlg.locator('select[name="finance"]').selectOption('external');
    await scopeDlg.getByRole('button', { name: 'Salvar' }).click();
    await scopeDlg.waitFor({ state: 'hidden' });
    // Limpar termos para simular Show externo v3 anterior à criação de equipes
    await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k));
      const jhow = s.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show');
      jhow.financeScope = 'external';
      delete jhow.financeTeamId;
      jhow.economicTerms = [];
      delete jhow.confirmedEconomicSnapshot;
      localStorage.setItem(k, JSON.stringify(s));
    }, HO05_STORAGE.stateKey);

    // 2. Reabrir no HTML v4 ANTIGO (e5e88de) -> reproduz contaminação REAL (financeTeamId === 'team-nine' com financeScope === 'external')!
    activeHtml = oldV4Html;
    await page.goto(origin + '?v=oldv4#financeiro', { waitUntil: 'load' });
    await page.waitForSelector('main');
    const afterOldV4 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const contamJhow = afterOldV4.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show');
    assert.equal(afterOldV4.ho05SchemaVersion, 4);
    assert.equal(contamJhow.financeScope, 'external');
    assert.equal(contamJhow.financeTeamId, 'team-nine', 'Contaminação real produzida pelo bundle antigo e5e88de confirmada');

    // 3. Reabrir no NOVO HTML offline -> repara raw team-nine para null sem reset, preserva demais IDs/equipes!
    activeHtml = newHtml;
    await page.goto(origin + '?v=newv4#financeiro/taxas', { waitUntil: 'load' });
    assert.deepEqual(errors, [], 'Sem erros de JS ao abrir novo HTML sobre v4 contaminado');
    await page.waitForSelector('main');
    const afterNew = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const repJhow = afterNew.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-jhow-show');
    const repAlexia = afterNew.deals.flatMap((d) => d.shows).find((sh) => sh.id === 'ho05-alexia-externa');
    assert.equal(repJhow.financeTeamId, null, 'Novo HTML repara raw team-nine contaminado para null');
    assert.equal(repAlexia.financeTeamId, 'team-alexia', 'Vínculo explícito da DJ Alexia preservado');
    await page.waitForSelector('[data-team-fee-show="ho05-jhow-show"]');
    assert.equal(await page.locator('[data-team-fee-show="ho05-jhow-show"]').getAttribute('data-team-fee-status'), 'unknown_team');

    // 4. Recarregar prova idempotência absoluta
    const raw1 = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-team-fee-show="ho05-jhow-show"]');
    const raw2 = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.stateKey);
    assert.equal(raw2, raw1, 'Reabertura pós-reparo estritamente idempotente');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('R05 + R08/D05.5 browser · bloqueio de fornecedor no seletor/domínio, fechamento externo autônomo -> Não localizado -> complementar -> confirmar exato sem novo fechamento', async () => {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });
  const newHtml = await fs.readFile(HO05_HTML, 'utf8');
  const origin = 'http://ho05-integrity-r05-r08.invalid/';

  const base = makeHo05Seed();
  const matheus = base.people.find((p) => p.id === 'matheus');
  matheus.professional = false;
  matheus.links = [{ org: 'team-alexia', roles: ['manager', 'finance', 'producer'], artists: ['DJ Alexia'], active: true }];
  const dealAlexia = base.deals.find((d) => d.shows.some((s) => s.id === 'ho05-alexia-externa'));
  const showAlexia = dealAlexia.shows.find((s) => s.id === 'ho05-alexia-externa');
  base.artistRules['DJ Alexia'] = [
    {
      id: 'rule-alexia-r08',
      effective: '2026-01-01',
      artistPayee: 'ho05-alexia',
      shares: [{ personId: 'ho05-alexia', units: 1000000 }],
      by: 'admin',
      at: '2026-01-01T00:00:00Z',
    },
  ];
  showAlexia.teamFeeRule = {
    mode: 'fixed',
    fixedAmount: 5000,
    percentUnits: null,
    baseType: 'cache_original',
    source: 'show-exception',
    effective: '2026-12-01',
    reason: 'Taxa R$ 50 teste R08',
    by: 'admin',
    at: '2026-12-01T10:00:00Z',
  };
  showAlexia.teamFeeObligation = {
    id: 'team-fee:' + showAlexia.id,
    showId: showAlexia.id,
    dealId: dealAlexia.id,
    artist: 'DJ Alexia',
    debtorTeamId: 'team-alexia',
    creditorId: 'nine-organization',
    mode: 'fixed',
    fixedAmount: 5000,
    percentUnits: null,
    baseType: 'cache_original',
    dueAmount: 5000,
    source: 'show-exception',
    effective: '2026-12-01',
    entries: [],
    history: [{ id: 'h-init', action: 'Taxa definida', detail: 'Fixo R$ 50,00', by: 'admin', at: '2026-12-01T10:00:00Z' }],
  };
  dealAlexia.receipts = [
    {
      id: 'rec-alexia-8500',
      amount: 850000,
      date: '2026-12-15',
      book: 'external',
      holder: 'org-team-alexia',
      holderTeamId: 'team-alexia',
      by: 'matheus',
      at: '2026-12-15T12:00:00Z',
    },
  ];

  const { context, page, errors } = await createOfflinePage(origin, () => newHtml);
  try {
    await page.addInitScript(
      ({ keys, initial }) => {
        if (!localStorage.getItem(keys.stateKey)) {
          localStorage.setItem(keys.stateKey, JSON.stringify(initial));
          localStorage.setItem(keys.roleKey, 'matheus');
          localStorage.setItem(keys.roleKey + '-ctx', 'team-alexia');
        }
      },
      { keys: HO05_STORAGE, initial: base },
    );

    // 1. Matheus (Equipe DJ Alexia) paga carreira, declara R$ 50 e fecha v1 autonomamente (D05.5)!
    await page.goto(origin + '#financeiro/ho05-alexia-externa', { waitUntil: 'load' });
    await page.waitForSelector('main');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await page.locator('[data-entry="share:ho05-alexia"] button[data-action="p03-paid"]').click();
    await page.locator('[data-entry="team-fee:ho05-alexia-externa"] button[data-command="team-fee-declare"]').click();
    const declDlg = page.getByRole('dialog').last();
    await declDlg.locator('input[name="note"]').fill('Pix R$ 50 enviado pela Equipe Alexia');
    await declDlg.locator('button.primary').click();
    await declDlg.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Concluir fechamento' }).click();
    const closeDlg = page.getByRole('dialog').last();
    await closeDlg.locator('button.primary').click();
    await closeDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.closing').innerText(), /Fechamento concluído/);

    // 2. ADMIN Nine abre central Taxas de equipes -> testa R05 bloqueio fornecedor e sinaliza Não localizado
    await page.evaluate((k) => {
      localStorage.setItem(k, 'admin');
      localStorage.setItem(k + '-ctx', 'team-nine');
    }, HO05_STORAGE.roleKey);
    await page.goto(origin + '?as=admin1#financeiro/taxas', { waitUntil: 'load' });
    await page.waitForSelector('[data-team-fee-show="ho05-alexia-externa"]');

    // R05 UI: contas autorizadas separadas de fornecedores; ho05-forn-luz rejeitado sem flag divergente!
    await page.locator('[data-team-fee-show="ho05-alexia-externa"] button[data-command="team-fee-confirm"]').click();
    const confDlg = page.getByRole('dialog').last();
    assert.equal(await confDlg.locator('optgroup[label="Contas autorizadas Nine Shows"] option[value="ho05-guilherme"]').count(), 1);
    assert.equal(await confDlg.locator('optgroup[label="Contas autorizadas Nine Shows"] option[value="ho05-forn-luz"]').count(), 0);
    await confDlg.locator('select[name="holder"]').selectOption('ho05-forn-luz');
    await confDlg.locator('input[name="reason"]').fill('Teste bloqueio fornecedor');
    await confDlg.locator('button.primary').click();
    await confDlg.locator('[role="alert"]').waitFor({ state: 'visible' });
    assert.match(await confDlg.locator('[role="alert"]').innerText(), /divergente|autorizado/i);
    await confDlg.getByRole('button', { name: 'Fechar' }).click();
    const discardBtn = page.getByRole('button', { name: /Descartar/i });
    if (await discardBtn.isVisible().catch(() => false)) await discardBtn.click();
    await page.locator('dialog[open]').waitFor({ state: 'detached' });

    // R08 UI: marcar Não localizado na central
    await page.locator('[data-team-fee-show="ho05-alexia-externa"] button[data-command="team-fee-not-located"]').first().click();
    const nlDlg = page.getByRole('dialog').last();
    await nlDlg.locator('input[name="note"]').fill('Pix de R$ 50 ainda não apareceu no extrato');
    await nlDlg.locator('button.primary').click();
    await nlDlg.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-team-fee-show="ho05-alexia-externa"]').getAttribute('data-team-fee-status'), 'not_located');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-taxas-nao-localizado-nine.png'), fullPage: true });

    // 3. Matheus vê aviso em #notificacoes, abre ficha com v1 preservado e complementa evidência
    await page.evaluate((k) => {
      localStorage.setItem(k, 'matheus');
      localStorage.setItem(k + '-ctx', 'team-alexia');
    }, HO05_STORAGE.roleKey);
    await page.goto(origin + '?as=matheus2#notificacoes', { waitUntil: 'load' });
    await page.waitForSelector('[data-notice-id="fee-not-located-ext:ho05-alexia-externa"]');
    await page.locator('[data-notice-id="fee-not-located-ext:ho05-alexia-externa"] button.ux3-notice-cta').click();
    await page.waitForSelector('[data-team-fee-not-located-notice]');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-fechamento-externo-nao-localizado-preservado.png'), fullPage: true });

    await page.locator('[data-team-fee-not-located-notice] button[data-command="team-fee-complement"]').click();
    const compDlg = page.getByRole('dialog').last();
    await compDlg.locator('input[name="proofName"]').fill('comprovante-pix-50.pdf');
    await compDlg.locator('input[name="note"]').fill('Enviado às 14h20 pelo titular');
    await compDlg.locator('button.primary').click();
    await compDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.closing').innerText(), /Fechamento concluído/);

    // 4. Nine confirma R$ 50 exato -> resolve pendência sem exigir novo fechamento!
    await page.evaluate((k) => {
      localStorage.setItem(k, 'admin');
      localStorage.setItem(k + '-ctx', 'team-nine');
    }, HO05_STORAGE.roleKey);
    await page.goto(origin + '?as=admin2#financeiro/taxas', { waitUntil: 'load' });
    await page.locator('[data-team-fee-show="ho05-alexia-externa"] button[data-command="team-fee-confirm"]').click();
    const confOk = page.getByRole('dialog').last();
    await confOk.locator('button.primary').click();
    await confOk.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-team-fee-show="ho05-alexia-externa"]').getAttribute('data-team-fee-status'), 'paid');

    const finalState = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const finalShow = finalState.deals.flatMap((d) => d.shows).find((s) => s.id === 'ho05-alexia-externa');
    assert.equal(finalShow.teamClosures['team-alexia'].length, 1, 'v1 mantido sem forçar v2');
    assert.equal(finalShow.teamFinancialReviews?.['team-alexia'] ?? null, null, 'Sem revisão forçada na confirmação exata');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
