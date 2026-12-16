import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { desktop, fits, mobile, setup } from './browser-support.mjs';
import { impactFixture, withHo05 } from './commercial-impact-support.mjs';
import { externalCommission, packageFixture, scope } from './e5-gemini-focal-support.mjs';
import { addEvidence } from '../src/domain.mjs';
import { HO05_STORAGE } from '../src/ho05-demo.mjs';

const url = 'https://e5-gemini-focal.test/';
const folder = new URL('../../reviews/evidence/e5-gemini-focal/', import.meta.url);
const current = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const baseline = () => execFileSync('git', [
  'show', '2eb1c19199e4fdbf1fe6efdeb0aa0636a3329f17:prototype/offline/nine-shows-demo-ho05.html',
], { cwd: new URL('../../', import.meta.url), maxBuffer: 15 * 1024 * 1024 });
const baselineMode = process.env.E5_FOCAL_BASELINE === '1';
let runtime;
before(async () => {
  runtime = await setup();
  await mkdir(folder, { recursive: true });
});
after(async () => runtime?.close());

async function offlineSession(device, fixture, actor, run, body) {
  const context = await runtime.browser.newContext({ ...device, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  let html = body ?? await readFile(current);
  await context.route('**/*', route => route.request().url() === url
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort());
  try {
    await page.goto(url + '#show/' + fixture.id);
    await page.evaluate(({ key, state, actor }) => {
      localStorage.setItem(key.stateKey, JSON.stringify(state));
      localStorage.setItem(key.roleKey, actor);
      localStorage.setItem(key.roleKey + '-ctx', 'team-nine');
    }, { key: HO05_STORAGE, state: fixture.state, actor });
    await page.reload();
    await run(page, async () => {
      html = await readFile(current);
      await page.reload();
    });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const persisted = page => page.evaluate(key => localStorage.getItem(key), HO05_STORAGE.stateKey);
const editor = page => page.locator('dialog[open] form[data-form="agreement"]');
const warning = page => page.locator('[data-commercial-impact]');
const submit = page => editor(page).getByRole('button', { name: 'Salvar acordo', exact: true });
const price = page => editor(page).locator('[data-quote-part="fee"] input');
const capture = (page, file) => page.screenshot({ path: new URL(file, folder).pathname, animations: 'disabled' });

test('G05 · HO05 a 390 px: digitação, ciência, voltar, cancelar e confirmar por teclado', async () => {
  const fixture = withHo05(state => ({ state, ...impactFixture(state, { payment: true }) }));
  await offlineSession(mobile, fixture, 'samyr', async page => {
    const before = await persisted(page);
    await page.locator('#edit-agreement').focus();
    await page.keyboard.press('Enter');
    await price(page).fill('12000');
    assert.equal(await warning(page).count(), 0);
    await submit(page).click();
    await warning(page).getByText(/10\.000,00.*12\.000,00/).waitFor();
    await fits(page);
    await capture(page, baselineMode ? 'g05-base-390.png' : 'g05-final-390.png');
    await price(page).fill('13000');
    assert.equal(await warning(page).count(), 0);
    await submit(page).click();
    await warning(page).getByText(/10\.000,00.*13\.000,00/).waitFor();
    await warning(page).getByRole('button', { name: 'Voltar à edição' }).press('Enter');
    assert.match(await price(page).inputValue(), /13[. ]?000/);
    assert.equal(await persisted(page), before);
    await submit(page).click();
    await warning(page).waitFor();
    await editor(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
    const discard = page.getByRole('button', { name: /Descartar alterações/ });
    if (await discard.isVisible()) await discard.click();
    await editor(page).waitFor({ state: 'hidden' });
    assert.equal(await persisted(page), before);
    await page.locator('#edit-agreement').click();
    await price(page).fill('12000');
    await submit(page).click();
    await warning(page).getByRole('button', { name: 'Confirmar e salvar' }).press('Enter');
    await editor(page).waitFor({ state: 'hidden' });
    const final = JSON.parse(await persisted(page)).deals.find(d => d.id === fixture.deal.id);
    assert.equal(final.shows[0].composition.fee, 1200000);
    assert.deepEqual(final.receipts, fixture.deal.receipts);
  }, baselineMode ? baseline() : undefined);
});

if (!baselineMode) test('Upgrade HO05 · 2eb1c19 → HTML final preserva os bytes persistidos e a v1', async () => {
  const fixture = withHo05(state => ({ state, ...impactFixture(state, { closure: true }) }));
  for (const payment of fixture.show.economicPayments) delete payment.receiverId;
  for (const closure of fixture.show.closures) {
    for (const row of closure.rows) for (const payment of row.payments) delete payment.receiverId;
  }
  await offlineSession(desktop, fixture, 'samyr', async (page, upgrade) => {
    await page.locator('#edit-agreement').click();
    await editor(page).getByLabel('Condições negociadas (opcional)').fill('Condição registrada no HTML anterior');
    await submit(page).click();
    await editor(page).waitFor({ state: 'hidden' });
    const before = await persisted(page);
    const original = JSON.parse(before).deals.find(d => d.id === fixture.deal.id);
    assert.equal(original.terms, 'Condição registrada no HTML anterior');
    assert.equal(JSON.stringify(original.shows[0].closures), JSON.stringify(fixture.show.closures));
    await upgrade();
    await page.getByRole('heading', { name: fixture.show.title }).waitFor();
    assert.equal(await persisted(page), before);
    await page.reload();
    assert.equal(await persisted(page), before);
  }, baseline());
});

if (!baselineMode) test('G01 · ficha restrita preserva ações locais, inclusive evidência, sem exibir o irmão', async () => {
  const fixture = withHo05(state => {
    const { deal, a, b } = packageFixture(state, { individual: true });
    addEvidence(state, deal, 'samyr', { type: 'contract', scope: [b.id], signed: true, file: 'documento-privativo.pdf' });
    scope(state, a.artist);
    return { state, deal, a, b, id: a.id };
  });
  await offlineSession(desktop, fixture, 'samyr', async page => {
    assert.doesNotMatch(await page.locator('main').innerText(), /Apresentação de ensaio B|documento-privativo|20\.000,00/);
    await page.locator('#edit-agreement').click();
    await page.getByRole('heading', { name: 'Editar valor desta apresentação' }).waitFor();
    assert.doesNotMatch(await editor(page).innerText(), /DJ Alexia|20\.000,00|Ajustar parcelas/);
    await capture(page, 'g01-edicao-local-1440.png');
    await price(page).fill('9500');
    await submit(page).click();
    await editor(page).waitFor({ state: 'hidden' });
    await page.locator('#confirmation').getByRole('button', { name: 'Anexar contrato assinado' }).click();
    const contract = page.locator('dialog[open] form[data-form="contract"]');
    assert.equal(await contract.locator('[name="scope"]').inputValue(), fixture.a.id);
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await contract.getByRole('button', { name: 'Vincular contrato' }).click();
    await contract.waitFor({ state: 'hidden' });
    const saved = JSON.parse(await persisted(page)).deals.find(d => d.id === fixture.deal.id);
    assert.equal(saved.shows[0].composition.fee, 950000);
    assert.deepEqual(saved.shows[1], fixture.b);
    assert.deepEqual(saved.evidence.at(-1).scope, [fixture.a.id]);
  });
});

if (!baselineMode) test('G06/G07 · baixa contextual HO05, credor distinto, identidade e exportação no período', async () => {
  const fixture = withHo05(state => {
    const values = externalCommission(state);
    state.receivers['focal-homonimo'] = { id: 'focal-homonimo', name: 'Samyr' };
    return { state, ...values };
  });
  await offlineSession(desktop, fixture, 'admin', async page => {
    await page.goto(url + '#financeiro/' + fixture.id);
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const commission = page.locator('tr[data-entry="commission:ho05-peterson"]');
    await commission.getByRole('button', { name: /Mais ações/ }).click();
    await commission.getByRole('menuitem', { name: /Registrar com outros dados|Registrar pagamento/ }).click();
    const payment = page.locator('dialog[open]');
    const recipient = payment.getByLabel('Destinatário efetivo');
    assert.equal(await recipient.inputValue(), 'ho05-peterson');
    await recipient.selectOption('ho05-samyr');
    assert.match(await recipient.locator('option:checked').textContent(), /Samyr.*ho05-samyr/);
    await payment.getByLabel('Valor pago').fill('300');
    await payment.getByLabel('Data do pagamento', { exact: true }).fill('20/12/2026');
    await payment.getByLabel('Destino efetivo').fill('Chave fictícia informada');
    await payment.getByLabel(/Conferi o destinatário/).check();
    await capture(page, 'g07-destinatario-1440.png');
    await payment.getByRole('button', { name: 'Salvar', exact: true }).click();
    await payment.waitFor({ state: 'hidden' });
    const saved = JSON.parse(await persisted(page)).deals.find(deal => deal.id === fixture.deal.id);
    assert.equal(saved.shows[0].economicPayments[0].personId, 'ho05-peterson');
    assert.equal(saved.shows[0].economicPayments[0].receiverId, 'ho05-samyr');

    await page.evaluate(key => localStorage.setItem(key, 'samyr'), HO05_STORAGE.roleKey);
    await page.goto(url + '#relatorios');
    await page.reload();
    const paid = page.locator('[data-report-kpi="commPaid"]');
    await paid.locator('[data-action="report-open-source"]').click();
    const body = page.locator('[data-ux04-modal-body]');
    await body.getByText('Comissão em ensaio externo').waitFor();
    assert.doesNotMatch(await body.innerText(), /Peterson|Chave fictícia/);
    await capture(page, 'g06-composicao-1440.png');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('[data-modal-action="export-all"]').click(),
    ]);
    const csv = await readFile(await download.path(), 'utf8');
    assert.match(csv, /Comissão em ensaio externo.*Samyr.*300,00/);
    assert.doesNotMatch(csv, /Peterson|Chave fictícia/);
  });
});
