import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { desktop, fits, mobile, open, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { deliver, registerPerson, sampleProof, saveEntry, savePayment, undoPayment } from '../src/production.mjs';

const output = resolve(process.argv[2] ?? fileURLToPath(new URL('../../reviews/evidence/p02-r1/', import.meta.url)));
await mkdir(output, { recursive: true });
const frozen = '2026-12-03T15:00:00Z';
const demo = seed();
for (let i = 1; i <= 15; i++) {
  const member = registerPerson(demo, 'aurora', 'lia', 'producao', {
    requestId: 'profissional-' + i, name: 'Profissional de teste ' + String(i).padStart(2, '0'),
    destination: i < 4 ? 'PIX-DEMO-' + i : '', destinationType: 'pix',
  });
  saveEntry(demo, 'aurora', 'lia', 'producao', { requestId: 'equipe-' + i, kind: 'team',
    personId: member.id, description: i % 2 ? 'Assistência' : 'Iluminação', amount: '150' });
}
for (let i = 1; i <= 20; i++) {
  saveEntry(demo, 'aurora', 'lia', 'producao', { requestId: 'despesa-' + i, kind: 'expense',
    description: 'Despesa de teste ' + String(i).padStart(2, '0'), receiverId: i % 3 ? 'lia' : '',
    amount: i % 4 ? '44' : '', proof: i === 1 ? sampleProof : '' });
}
savePayment(demo, 'aurora', 'finance', { requestId: 'pago-1', entryId: 'equipe-1', date: '2026-12-02',
  amount: '150', destination: 'PIX-DEMO-1' });
savePayment(demo, 'aurora', 'finance', { requestId: 'id-equivocado', entryId: 'equipe-2', date: '2026-12-02', amount: '150' });
undoPayment(demo, 'aurora', 'finance', { entryId: 'equipe-2', paymentId: 'id-equivocado', onlyWrongRecord: true, note: 'O pagamento desta pessoa ainda não ocorreu.' });
savePayment(demo, 'aurora', 'finance', { requestId: 'pago-3', entryId: 'equipe-3', date: '2026-12-02', amount: '50',
  destination: 'PIX-DEMO-3' });
deliver(demo, 'aurora', 'lia');
const record = demo.production.aurora;
record.entries.find(entry => entry.id === 'despesa-1').shared = { target: 'virada', own: 3000, other: 1400 };
record.resources.push({ amount: 10000, date: '2026-12-02', note: 'Recurso de exemplo da P02', by: 'lia' });
for (const entry of record.entries) {
  entry.origin.at = frozen;
  for (const payment of entry.payments) {
    payment.at = frozen;
    if (payment.voided) payment.voided.at = frozen;
  }
}
record.delivery.at = frozen;
for (const entry of record.delivery.entries) entry.origin.at = frozen;
for (const item of record.history) item.at = frozen;

async function screenshot(page, name, locator) {
  if (locator) await locator.evaluate(el => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await fits(page);
  await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
  console.log(name + '.png');
}

async function goto(page, base, route, title) {
  await page.goto(base + '/#' + route);
  await page.getByRole('heading', { name: title, level: 1 }).waitFor();
}

async function legacyPair(runtime, tag) {
  for (const [label, device] of [['desktop', desktop], ['390', mobile]]) {
    const { context, page, check } = await open(runtime.browser, runtime.base, device);
    await page.clock.setFixedTime(new Date(frozen));
    for (const [route, title] of [['agenda', 'Agenda'], ['comercial', 'Comercial']]) {
      await goto(page, runtime.base, route, title);
      await screenshot(page, tag + '-' + route + '-' + label);
    }
    check();
    await context.close();
  }
}

async function paymentMeasurement(runtime, version) {
  const { context, page, check } = await open(runtime.browser, runtime.base, desktop);
  const r1 = version === 'r1';
  const data = seed();
  saveEntry(data, 'aurora', 'lia', 'producao', { requestId: 'comparado', kind: 'team', personId: 'lia', description: 'Técnico', amount: '500' });
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: r1 ? 'nine-shows-p02-r1-state-v1' : 'nine-shows-p02-state-v1', data });
  await page.reload();
  await role(page, 'finance');
  await goto(page, runtime.base, 'financeiro/aurora', 'Festival Aurora');
  const start = performance.now();
  await page.getByText(r1 ? 'Registrar pagamento' : 'Registrar desembolso simulado', { exact: true }).click();
  const form = page.locator('form[data-operation="payment"]:visible');
  await form.getByLabel(r1 ? 'Valor pago' : 'Valor do desembolso', { exact: true }).fill('200');
  await form.getByLabel(r1 ? 'Data do pagamento' : 'Data do desembolso', { exact: true }).fill('02/12/2026');
  await form.getByRole('button', { name: r1 ? 'Confirmar registro' : 'Registrar pagamento', exact: true }).click();
  await page.locator('.flash').getByText(r1 ? 'Pagamento registrado.' : 'Registro de desembolso salvo.', { exact: true }).waitFor();
  console.log(version + ' · tarefa parcial de 200/500: 2 cliques de ação, 2 campos preenchidos, ' +
    Math.round(performance.now() - start) + ' ms automatizados (amostra única, sem tempo humano)');
  check();
  await context.close();
}

for (const [tag, path] of [['r43', process.env.NINE_P01_SERVER], ['p02', process.env.NINE_P02_SERVER]]) {
  if (!path) continue;
  const runtime = await setup(path);
  try {
    await legacyPair(runtime, tag);
    if (tag === 'p02') await paymentMeasurement(runtime, tag);
  } finally { await runtime.close(); }
}

const runtime = await setup();
try {
  await legacyPair(runtime, 'r1');
  for (const [label, device] of [
    ['desktop', desktop], ['390', mobile],
    ['320', { ...mobile, viewport: { width: 320, height: 740 } }],
    ['1024', { viewport: { width: 1024, height: 900 } }],
  ]) {
    const { context, page, check } = await open(runtime.browser, runtime.base, device);
    await page.evaluate(value => localStorage.setItem('nine-shows-p02-r1-state-v1', JSON.stringify(value)), demo);
    await page.reload();
    await role(page, 'lia');
    await goto(page, runtime.base, 'producao', 'Produção');
    if (['desktop', '390'].includes(label)) await screenshot(page, 'producao-lista-' + label);
    await goto(page, runtime.base, 'producao/aurora', 'Festival Aurora');
    assert.equal(await page.locator('.r1-cost-row').count(), 35);
    await screenshot(page, 'producao-ficha-' + label);
    if (['desktop', '390'].includes(label)) {
      await screenshot(page, 'producao-despesas-' + label, page.locator('#p02-expense'));
      await goto(page, runtime.base, 'producao/virada', 'Virada no Mirante');
      await page.getByText('Adicionar profissional', { exact: true }).click();
      const editor = page.locator('form[data-operation="entry"]:visible');
      await editor.getByLabel('Nome do profissional').fill('Profissional Novo de Teste');
      await editor.getByRole('button', { name: 'Cadastrar novo profissional', exact: true }).click();
      const modal = page.getByRole('dialog', { name: 'Cadastrar novo profissional' });
      await modal.getByLabel('Chave Pix ou dado de recebimento (opcional)').fill('PIX-DEMO-EXEMPLO');
      await screenshot(page, 'popup-profissional-' + label);
      await modal.getByRole('button', { name: 'Cancelar', exact: true }).click();
    }
    await role(page, 'finance');
    await goto(page, runtime.base, 'financeiro', 'Financeiro');
    if (['desktop', '390'].includes(label)) await screenshot(page, 'financeiro-lista-' + label);
    await goto(page, runtime.base, 'financeiro/aurora', 'Festival Aurora');
    assert.equal(await page.locator('.r1-ledger-row').count(), 35);
    await screenshot(page, 'financeiro-ficha-' + label);
    if (['desktop', '390'].includes(label)) {
      const row = page.locator('[data-entry="equipe-2"]');
      await row.getByText('Mais ações', { exact: true }).click();
      await row.getByText('Histórico de pagamentos', { exact: true }).click();
      await screenshot(page, 'financeiro-anotacao-corrigida-' + label, row);
      await goto(page, runtime.base, 'financeiro/virada', 'Virada no Mirante');
      await page.getByText('Ver registros da P02', { exact: true }).click();
      await screenshot(page, 'financeiro-legado-' + label, page.getByRole('heading', { name: 'Conciliação de registros anteriores' }));
    }
    check();
    await context.close();
  }
  await paymentMeasurement(runtime, 'r1');
} finally {
  await runtime.close();
}
