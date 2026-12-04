import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addEvidence, findShow } from '../src/domain.mjs';
import { seed } from '../src/seed.mjs';
import { deliver, saveEntry } from '../src/production.mjs';
import { reviewSignal } from '../src/receipts.mjs';
import { desktop, fits, mobile, open, role, setup } from './browser-support.mjs';

const output = resolve(process.argv[2] ?? fileURLToPath(new URL('../../reviews/evidence/p02-r3/', import.meta.url)));
await mkdir(output, { recursive: true });
const screens = [['1440', desktop], ['1024', { viewport: { width: 1024, height: 900 } }],
  ['390', mobile], ['320', { ...mobile, viewport: { width: 320, height: 740 } }]];
const frozen = '2026-12-03T15:00:00Z';

const sample = seed();
delete findShow(sample, 'aurora').show.productionAssignment;
saveEntry(sample, 'amanhecer', 'ivo', 'producao', { requestId: 'entrega-original', kind: 'team', personId: 'bia', description: 'Som', amount: '150' });
sample.production.amanhecer.entries[0].origin.at = frozen;
deliver(sample, 'amanhecer', 'ivo');
sample.production.amanhecer.delivery.at = frozen;
for (const event of sample.production.amanhecer.history) event.at = frozen;
reviewSignal(sample, 'virada', 'finance', { signalId: 'sinal-virada', status: 'confirmed' });
const virada = findShow(sample, 'virada').deal;
virada.receiptReviews[0].at = frozen;
virada.receipts[0].at = frozen;
const packet = findShow(sample, 'pacote-a').deal;
addEvidence(sample, packet, 'ana', { type: 'contract', scope: ['pacote-c'], signed: true, file: 'contrato-ficticio.txt' });
packet.installments = [{ id: 'global', amount: 2100000, date: '2026-12-19' }];
reviewSignal(sample, 'pacote-a', 'finance', { signalId: 'sinal-pacote', status: 'confirmed', installmentId: 'global' });
packet.receiptReviews[0].at = frozen;
packet.receipts[0].at = frozen;

async function route(page, base, path, title) {
  await page.goto(base + '/#' + path);
  await page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
}

async function capture(page, filename, anchor) {
  if (anchor) await page.locator(anchor).evaluate(el => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await fits(page);
  await page.screenshot({ path: join(output, filename + '.png'), animations: 'disabled' });
  console.log(filename + '.png');
}

async function addExpense(page, label) {
  await page.getByText('Adicionar despesa', { exact: true }).click();
  const form = page.locator('form[data-operation="entry"]:visible');
  await form.getByLabel('Descrição da despesa').fill(label);
  await form.getByLabel('Valor da despesa').fill('45,12');
  await form.getByLabel('Quem deve receber?', { exact: true }).fill('Fornecedor fictício do teste');
  await form.getByLabel('Pix ou dado de recebimento (opcional)').fill('PIX-LAB-EXEMPLO');
  await form.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
  await page.locator('.flash').getByText('Lançamento salvo.', { exact: true }).waitFor();
}

async function exercise(runtime, version) {
  for (const [width, screen] of screens) {
    const { page, context, check } = await open(runtime.browser, runtime.base, screen);
    const legacy = version === 'r2';
    const key = `nine-shows-p02-${version}-state-v1`;
    const captureCase = (label, anchor) => capture(page, `${version}-${label}-${width}`, anchor);
    try {
      await page.evaluate(({ key, sample }) => localStorage.setItem(key, JSON.stringify(sample)), { key, sample });
      await page.reload();
      await page.clock.setFixedTime(new Date(frozen));
      if (width === '1440' || width === '390') {
        await route(page, runtime.base, 'agenda', 'Agenda');
        await captureCase('agenda');
        await route(page, runtime.base, 'comercial', 'Comercial');
        await captureCase('comercial-lista');
      }
      await route(page, runtime.base, 'show/virada', 'Virada no Mirante');
      assert.match(await page.locator('.evidence-list').innerText(), legacy ? /Aguardando conferência/ : /Recebimento confirmado/);
      await captureCase('sinal-comercial', '#confirmation');
      await role(page, 'admin');
      await route(page, runtime.base, 'producao/aurora', 'Festival Aurora');
      assert.equal(await page.getByText('Adicionar despesa', { exact: true }).count(), legacy ? 0 : 1);
      await captureCase('admin-sem-responsavel', '#p02-team');
      await route(page, runtime.base, 'producao/amanhecer', 'Palco Amanhecer');
      assert.equal(await page.getByText('Adicionar despesa', { exact: true }).count(), legacy ? 0 : 1);
      assert.equal(await page.getByText('Concluir prestação', { exact: true }).count(), 0);
      if (legacy) await captureCase('admin-entregue', '#p02-team');
      if (!legacy) {
        await addExpense(page, 'Complemento na Produção');
        await page.getByText('Histórico do Show', { exact: true }).click();
        await captureCase('admin-complemento-producao', '.r1-stack > .panel:last-child');
        await page.getByText('Ver entrega original', { exact: true }).click();
        await captureCase('admin-entrega-original', '#p02-delivery');
      }
      const expense = 'Complemento no Financeiro';
      await route(page, runtime.base, 'financeiro/amanhecer', 'Palco Amanhecer');
      await addExpense(page, expense);
      const record = await page.evaluate(storage => JSON.parse(localStorage.getItem(storage)).production.amanhecer, key);
      assert.equal(record.entries.at(-1).origin.by, 'admin');
      assert.deepEqual(record.delivery, sample.production.amanhecer.delivery);
      await captureCase('admin-financeiro', '#p02-payments');
      if (!legacy && width === '390') {
        const row = page.locator('.r2-ledger-row').filter({ hasText: expense });
        await row.getByRole('button', { name: /Mais ações/ }).tap();
        await captureCase('mesa-menu');
        await row.getByRole('menuitem', { name: 'Histórico do lançamento' }).tap();
        await captureCase('autoria-admin');
        await page.getByRole('button', { name: 'Fechar', exact: true }).tap();
      }
      await route(page, runtime.base, 'financeiro/virada', 'Virada no Mirante');
      await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
      assert.match(await page.locator('.r2-signal-row').innerText(), legacy ? /Confirmado/ : /Recebimento confirmado/);
      await captureCase('sinal-financeiro', '#p02-receipts');
      if (!legacy && ['390', '1024'].includes(width)) {
        await route(page, runtime.base, 'financeiro/pacote-c', 'Circuito Brisa · encerramento');
        await page.getByRole('heading', { name: 'Recebimentos do acordo', exact: true }).waitFor();
        const signal = page.locator('.r2-signal-row');
        assert.match(await signal.innerText(), /Circuito Brisa · abertura/);
        assert.doesNotMatch(await signal.innerText(), /encerramento/);
        await captureCase('pacote-sinal-parcial', '#p02-receipts');
        await route(page, runtime.base, 'producao/serra', 'Encontro da Serra');
        await page.getByText('Adicionar despesa', { exact: true }).click();
        await captureCase('admin-custo-pontual', 'form[data-operation="entry"]:visible');
      }
      check();
    } finally { await context.close(); }
  }
  console.log(version === 'r2'
    ? 'Reprodução R2 · ADMIN bloqueado sem atribuição ou após entrega na Produção. Inclusão Financeiro ADMIN concluída em Show entregue. Comercial pendente após confirmação no Financeiro.'
    : 'Verificação R3 · ADMIN complementa no próprio perfil e preserva a entrega. Conferência refletida no Comercial e no Financeiro, inclusive escopo do sinal de pacote.');
}

for (const [version, path] of [['r2', process.env.NINE_R2_SERVER], ['r3', undefined]]) {
  if (version === 'r2' && !path) continue;
  const runtime = await setup(path);
  try { await exercise(runtime, version); } finally { await runtime.close(); }
}
