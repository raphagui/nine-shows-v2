import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { desktop, fits, mobile, setup } from './browser-support.mjs';
import { impactFixture, withHo05 } from './commercial-impact-support.mjs';
import { HO05_STORAGE } from '../src/ho05-demo.mjs';

const base = 'https://e5-microprotections.local/';
const evidence = new URL('../../reviews/evidence/e5-microprotections/', import.meta.url);
const offline = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const previousHtml = process.env.E5_PREVIOUS_HTML;
let runtime;
before(async () => {
  runtime = await setup();
  await mkdir(evidence, { recursive: true });
});
after(async () => runtime?.close());

async function session(device, options, role, run, { html = offline, upgradeFrom } = {}) {
  const fixture = withHo05(state => ({ state, ...impactFixture(state, options) }));
  const context = await runtime.browser.newContext({ ...device, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let body = upgradeFrom ?? await readFile(html);
  await context.route('**/*', route => route.request().url() === base
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body })
    : route.abort());
  try {
    const href = base + '#show/' + fixture.id;
    await page.goto(href);
    await page.evaluate(({ key, state, role }) => {
      localStorage.setItem(key.stateKey, JSON.stringify(state));
      localStorage.setItem(key.roleKey, role);
      localStorage.setItem(key.roleKey + '-ctx', 'team-nine');
    }, { key: HO05_STORAGE, state: fixture.state, role });
    await page.reload();
    await run(page, fixture, async () => {
      body = await readFile(offline);
      await page.reload();
    });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const editor = page => page.locator('dialog[open] form[data-form="agreement"]');
const review = page => page.locator('dialog[open]').filter({ hasText: 'Abrir revisão financeira' });
const warning = page => page.locator('[data-commercial-impact]');
const persisted = page => page.evaluate(key => localStorage.getItem(key), HO05_STORAGE.stateKey);
const savedShow = (raw, id) => JSON.parse(raw).deals.flatMap(deal => deal.shows).find(show => show.id === id);
const submit = page => editor(page).getByRole('button', { name: 'Salvar acordo', exact: true });

async function quote(page, amount) {
  await page.locator('#edit-agreement').click();
  await editor(page).locator('[data-quote-part="fee"] input').fill(amount);
  await submit(page).click();
}

async function screenshot(page, file) {
  await page.screenshot({ path: new URL(file, evidence).pathname, animations: 'disabled' });
}

if (previousHtml) {
  test('BASE d93ed75 · o bundle HO05 aceita 10k→12k por vendedor e atribui a ele a revisão automática', async () => {
    await session(desktop, { closure: true }, 'samyr', async (page, { id, show }) => {
      await quote(page, '12000');
      await editor(page).waitFor({ state: 'hidden' });
      const current = savedShow(await persisted(page), id);
      assert.equal(current.composition.fee, 1200000);
      assert.equal(current.financialReview.by, 'samyr');
      assert.equal(JSON.stringify(current.closures), JSON.stringify(show.closures));
      console.log('HO05 publicado: valor 1200000, revisão gravada por samyr sem diálogo de impacto nem autorização de Financeiro, snapshot intacto.');
    }, { html: previousHtml });
  });
} else {
  test('COM-FIN-01 · percurso comum no HO05 mantém um único salvamento sem fatos', async () => {
    await session(desktop, {}, 'samyr', async (page, { id }) => {
      await quote(page, '11000');
      await editor(page).waitFor({ state: 'hidden' });
      assert.equal(savedShow(await persisted(page), id).composition.fee, 1100000);
      assert.equal(await warning(page).count(), 0);
    });
  });

  test('COM-FIN-01 · mobile, aviso antes da gravação, cancelamento e recarga', async () => {
    await session(mobile, { payment: true }, 'samyr', async (page, { id, deal }) => {
      const before = await persisted(page);
      await quote(page, '12000');
      await warning(page).waitFor();
      assert.match(await warning(page).innerText(), /10\.000,00.*12\.000,00/);
      assert.doesNotMatch(await warning(page).innerText(), /saldo confirmado|titular/i);
      assert.equal(await persisted(page), before);
      await fits(page);
      await screenshot(page, 'aviso-mobile-390.png');
      await warning(page).getByRole('button', { name: 'Voltar à edição' }).click();
      assert.equal(await persisted(page), before);
      assert.equal(await warning(page).count(), 0);
      await submit(page).click();
      await warning(page).getByRole('button', { name: 'Confirmar e salvar' }).click();
      await editor(page).waitFor({ state: 'hidden' });
      await page.reload();
      const after = await persisted(page);
      assert.deepEqual(JSON.parse(after).deals.find(item => item.id === deal.id).receipts, deal.receipts);
      assert.equal(savedShow(after, id).composition.fee, 1200000);
    });
  });

  test('COM-FIN-01 · bloqueio ao vendedor, revisão real pelo Financeiro e conciliação pendente', async () => {
    await session(desktop, { closure: true }, 'samyr', async (page, { id, show }) => {
      const before = await persisted(page);
      await quote(page, '12000');
      await warning(page).waitFor();
      assert.match(await warning(page).innerText(), /revisão do fechamento/);
      assert.equal(await warning(page).getByRole('link').count(), 0);
      assert.equal(await persisted(page), before);
      await screenshot(page, 'revisao-necessaria-desktop-1440.png');
      await page.evaluate(key => localStorage.setItem(key, 'gertrudes'), HO05_STORAGE.roleKey);
      await page.goto(base + '#financeiro/' + id);
      await page.reload();
      await page.locator('details.note summary').filter({ hasText: 'Condições, pendências e histórico' }).click();
      await page.getByRole('button', { name: 'Abrir revisão', exact: true }).click();
      await review(page).getByLabel('Erro ou fato novo').fill('Renegociação informada pelo Comercial');
      await screenshot(page, 'abrir-revisao-desktop-1440.png');
      await review(page).getByRole('button', { name: 'Abrir revisão', exact: true }).click();
      await review(page).waitFor({ state: 'hidden' });
      const reviewed = savedShow(await persisted(page), id);
      assert.equal(reviewed.financialReview.by, 'gertrudes');
      assert.equal(JSON.stringify(reviewed.closures), JSON.stringify(show.closures));
      await page.evaluate(key => localStorage.setItem(key, 'samyr'), HO05_STORAGE.roleKey);
      await page.goto(base + '#show/' + id);
      await page.reload();
      await quote(page, '12000');
      await warning(page).getByRole('button', { name: 'Confirmar e salvar' }).click();
      await editor(page).waitFor({ state: 'hidden' });
      await page.reload();
      const saved = savedShow(await persisted(page), id);
      assert.equal(saved.composition.fee, 1200000);
      assert.deepEqual(saved.financialReview, reviewed.financialReview);
      assert.equal(JSON.stringify(saved.closures), JSON.stringify(show.closures));
    });
  });

  test('COM-FIN-01 · ADMIN vê excedente autorizado na edição e pode voltar sem gravar', async () => {
    await session(desktop, { payment: true }, 'admin', async (page, { id, deal }) => {
      await quote(page, '8000');
      await warning(page).waitFor();
      assert.match(await warning(page).innerText(), /Excedente confirmado.*2\.000,00/i);
      await warning(page).getByRole('button', { name: 'Voltar à edição' }).click();
      assert.deepEqual(JSON.parse(await persisted(page)).deals.find(item => item.id === deal.id).receipts, deal.receipts);
      assert.equal(savedShow(await persisted(page), id).composition.fee, 1000000);
    });
  });

  test('COM-FIN-01 · troca do HTML d93ed75 para o atual conserva o armazenamento publicado', async () => {
    const old = execFileSync('git', [
      'show', 'd93ed7508c8b02f2c4eeecb8a4d68c125ea8058a:prototype/offline/nine-shows-demo-ho05.html',
    ], { cwd: new URL('../../', import.meta.url), maxBuffer: 15 * 1024 * 1024 });
    await session(desktop, { closure: true }, 'samyr', async (page, { id, show }, upgrade) => {
      await page.locator('#edit-agreement').click();
      await editor(page).getByLabel('Condições negociadas (opcional)').fill('Ajuste textual no HTML anterior');
      await submit(page).click();
      await editor(page).waitFor({ state: 'hidden' });
      const before = await persisted(page);
      const saved = savedShow(before, id);
      assert.equal(saved.financialReview.by, 'samyr');
      assert.equal(JSON.stringify(saved.closures), JSON.stringify(show.closures));
      await upgrade();
      assert.equal(await persisted(page), before);
      await page.reload();
      assert.equal(await persisted(page), before);
    }, { upgradeFrom: old });
  });
}
