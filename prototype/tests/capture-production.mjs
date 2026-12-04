import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { desktop, fits, mobile, open, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { deliver, registerPerson, sampleProof, saveEntry, savePayment, undoPayment } from '../src/production.mjs';

const output = resolve(process.argv[2] ?? fileURLToPath(new URL('../../reviews/evidence/p02-r2/', import.meta.url)));
await mkdir(output, { recursive: true });
const frozen = '2026-12-03T15:00:00Z';
const demo = seed();
for (let i = 1; i <= 15; i++) {
  const member = registerPerson(demo, 'aurora', 'lia', 'producao', {
    requestId: 'profissional-' + i, name: i === 3 ? 'Profissional fictício com nome comprido para teste' : 'Profissional de teste ' + String(i).padStart(2, '0'),
    destination: i === 3 ? 'CHAVE-PIX-FICTICIA-EXTENSA-874500011125003314-TESTE' : i < 6 ? 'PIX-DEMO-' + i : '', destinationType: 'pix',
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
const deal = demo.deals.find(item => item.id === 'acordo-aurora');
deal.installments = [{ id: 'aurora-p1', amount: 500000, date: '2026-12-02' }, { id: 'aurora-p2', amount: 750000, date: '2026-12-15' }];
deal.evidence.push({ id: 'aurora-sign', type: 'signal', scope: ['aurora'], amount: 200000, paidAt: '2026-12-01', check: 'pending' });
const packet = demo.deals.find(item => item.id === 'acordo-brisa');
packet.installments = [{ id: 'brisa-global', amount: packet.total, date: '2026-12-12' }];
packet.shows.at(-1).confirmedWith = 'segundo-show-confirmado';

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
    { key: r1 ? 'nine-shows-p02-r1-state-v1' : 'nine-shows-p02-r2-state-v1', data });
  await page.reload();
  await role(page, 'finance');
  await goto(page, runtime.base, 'financeiro/aurora', 'Festival Aurora');
  const start = performance.now();
  if (r1) {
    await page.getByText('Registrar pagamento', { exact: true }).click();
    const form = page.locator('form[data-operation="payment"]:visible');
    await form.getByLabel('Valor pago', { exact: true }).fill('500');
    await form.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
    await form.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Marcar como pago', exact: true }).click();
  }
  await page.locator('.flash').getByText('Pagamento registrado.', { exact: true }).waitFor();
  console.log(version + ' · saldo integral de 500: ' + (r1 ? '2 cliques de ação, 2 campos preenchidos, ' : '1 clique de ação, 0 campos preenchidos, ') +
    Math.round(performance.now() - start) + ' ms automatizados (amostra única, sem tempo humano)');
  check();
  await context.close();
}

for (const [tag, path] of [['r43', process.env.NINE_P01_SERVER], ['r1', process.env.NINE_R1_SERVER]]) {
  if (!path) continue;
  const runtime = await setup(path);
  try {
    await legacyPair(runtime, tag);
    if (tag === 'r1') await paymentMeasurement(runtime, tag);
  } finally { await runtime.close(); }
}

const runtime = await setup();
try {
  await legacyPair(runtime, 'r2');
  for (const [label, device] of [
    ['desktop', desktop], ['390', mobile],
    ['320', { ...mobile, viewport: { width: 320, height: 740 } }],
    ['1024', { viewport: { width: 1024, height: 900 } }],
  ]) {
    const { context, page, check } = await open(runtime.browser, runtime.base, device);
    await page.evaluate(value => localStorage.setItem('nine-shows-p02-r2-state-v1', JSON.stringify(value)), demo);
    await page.reload();
    await page.clock.setFixedTime(new Date(frozen));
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
      await editor.getByLabel('Nome do profissional').fill('Prof');
      await screenshot(page, 'busca-profissional-' + label, editor);
      await editor.getByLabel('Nome do profissional').fill('Profissional Novo de Teste');
      await editor.getByRole('button', { name: 'Cadastrar Profissional Novo de Teste', exact: true }).click();
      const modal = page.getByRole('dialog', { name: 'Cadastrar novo profissional' });
      await modal.getByLabel('Chave Pix ou dado de recebimento (opcional)').fill('PIX-DEMO-EXEMPLO');
      await screenshot(page, 'popup-profissional-' + label);
      await modal.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await modal.waitFor({ state: 'hidden' });
      const expenses = page.locator('.r1-costs').filter({ has: page.getByRole('heading', { name: 'Despesas', exact: true }) });
      await expenses.getByText('Adicionar despesa', { exact: true }).click();
      const expense = expenses.locator('form[data-operation="entry"]:visible');
      await expense.getByLabel('Descrição da despesa').fill('Despesa eventual');
      await expense.getByLabel('Quem deve receber?', { exact: true }).fill('Fornecedor de Demonstração');
      await expense.getByLabel('Valor da despesa').fill('500');
      await expense.getByLabel('Pix ou dado de recebimento (opcional)').fill('PIX-DEMO-EVENTUAL');
      await screenshot(page, 'despesa-eventual-' + label, expense);
    }
    await role(page, 'finance');
    await goto(page, runtime.base, 'financeiro', 'Financeiro');
    if (['desktop', '390'].includes(label)) await screenshot(page, 'financeiro-lista-' + label);
    await goto(page, runtime.base, 'financeiro/aurora', 'Festival Aurora');
    assert.equal(await page.locator('.r2-ledger-row').count(), 35);
    await screenshot(page, 'financeiro-ficha-' + label);
    if (label === '320') {
      const last = page.locator('.r2-ledger-row').last();
      await last.getByRole('button', { name: /Mais ações/ }).tap();
      const menu = last.getByRole('menu');
      await menu.waitFor();
      const box = await menu.boundingBox();
      assert.ok(box.x >= 0 && box.y >= 0 && box.y + box.height <= 740 && box.x + box.width <= 320);
      await screenshot(page, 'financeiro-menu-ultima-linha-320');
      await page.keyboard.press('Escape');
    }
    if (['desktop', '390'].includes(label)) {
      const row = page.locator('[data-entry="equipe-2"]');
      await row.getByRole('button', { name: /Mais ações/ }).click();
      await screenshot(page, 'financeiro-menu-' + label);
      await row.getByRole('menuitem', { name: 'Histórico de pagamentos' }).click();
      await screenshot(page, 'financeiro-anotacao-corrigida-' + label, page.getByRole('dialog'));
      await page.getByRole('button', { name: 'Fechar', exact: true }).click();
      const partial = page.locator('[data-entry="equipe-3"]');
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await partial.getByRole('button', { name: /Copiar Pix/ }).click();
      await partial.getByText('Copiado.', { exact: true }).waitFor();
      await screenshot(page, 'financeiro-pix-copiado-' + label, partial);
      await partial.getByRole('button', { name: /Mais ações/ }).click();
      await partial.getByRole('menuitem', { name: 'Registrar pagamento parcial' }).click();
      await page.getByLabel('Valor pago').fill('25');
      await screenshot(page, 'financeiro-parcial-' + label);
      await page.getByRole('button', { name: 'Fechar', exact: true }).click();
      await screenshot(page, 'baixa-direta-antes-' + label, partial);
      await partial.getByRole('button', { name: 'Marcar como pago' }).click();
      await page.locator('.flash').getByText('Pagamento registrado.', { exact: true }).waitFor();
      await screenshot(page, 'baixa-direta-depois-' + label, partial);
      await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
      await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
      await page.getByLabel('Parcela (opcional)', { exact: true }).selectOption('aurora-p1');
      await page.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
      await page.locator('.flash').getByText('Conferência do sinal registrada.', { exact: true }).waitFor();
      await screenshot(page, 'recebimentos-parcial-' + label, page.locator('#p02-receipts'));
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: 'Marcar como recebido', exact: true }).first().click();
        await page.locator('.flash').getByText('Recebimento registrado.', { exact: true }).waitFor();
      }
      await screenshot(page, 'recebimentos-confirmados-' + label, page.locator('#p02-receipts'));
      await goto(page, runtime.base, 'financeiro/pacote-a', packet.shows[0].title);
      await screenshot(page, 'recebimentos-pacote-' + label, page.locator('#p02-receipts'));
      await goto(page, runtime.base, 'financeiro/virada', 'Virada no Mirante');
      await page.getByText('Ver registros da P02', { exact: true }).click();
      await screenshot(page, 'financeiro-legado-' + label, page.getByRole('heading', { name: 'Conciliação de registros anteriores' }));
    }
    check();
    await context.close();
  }
  await paymentMeasurement(runtime, 'r2');
} finally {
  await runtime.close();
}
