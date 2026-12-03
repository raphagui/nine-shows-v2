import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, fits, mobile, open, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { allocate, deliver, sampleProof, saveEntry, savePayment } from '../src/production.mjs';

const basePath = process.env.NINE_P01_SERVER;
const output = resolve(process.argv[2] ?? fileURLToPath(new URL('../../reviews/evidence/p02/', import.meta.url)));
await mkdir(output, { recursive: true });

const demo = seed();
for (const [personId, description, amount] of [
  ['lia', 'Produção', '300'], ['ivo', 'Mídia', '200'], ['bia', 'Dança', '150'], ['rui', 'Dança', '150'], ['noa', 'Iluminação', '250'],
]) saveEntry(demo, 'aurora', 'lia', 'producao', { requestId: personId, kind: 'team', personId, description, amount, funding: 'due' });
saveEntry(demo, 'aurora', 'lia', 'producao', { requestId: 'uber', kind: 'expense', description: 'Uber', amount: '60',
  payer: 'Lia Nascimento', recipient: 'Lia Nascimento', funding: 'refund', proof: sampleProof });
saveEntry(demo, 'aurora', 'lia', 'producao', { requestId: 'efeitos', kind: 'expense', description: 'Efeitos', amount: '90',
  payer: 'Bia Passo', recipient: 'Bia Passo', funding: 'refund' });
savePayment(demo, 'aurora', 'finance', { entryId: 'lia', date: '2026-12-02', amount: '200', destination: 'LIA-TESTE' });
deliver(demo, 'aurora', 'lia');
saveEntry(demo, 'aurora', 'finance', 'financeiro', { requestId: 'transporte', kind: 'expense', description: 'Transporte comum', amount: '100' });
allocate(demo, 'aurora', 'finance', { entryId: 'transporte', shared: true, target: 'virada', own: '60', other: '40' });
for (const record of Object.values(demo.production)) {
  for (const entry of record.entries) {
    entry.origin.at = '2026-12-03T15:00:00Z';
    for (const payment of entry.payments) payment.at = '2026-12-03T15:30:00Z';
  }
  record.delivery.at = '2026-12-03T16:00:00Z';
  for (const entry of record.delivery.entries) entry.origin.at = '2026-12-03T15:00:00Z';
  for (const item of record.history) item.at = '2026-12-03T16:30:00Z';
}

async function capture(page, name, route, base, section = '') {
  await page.goto(base + '/#' + route);
  await page.evaluate(() => document.fonts.ready);
  if (section) await page.locator(section).evaluate(element => element.scrollIntoView({ block: 'start' }));
  await page.mouse.move(0, 0);
  await fits(page);
  await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
  console.log(name + '.png');
}

async function legacyPair(runtime, tag) {
  for (const [label, device] of [['desktop', desktop], ['390', mobile]]) {
    const { context, page, check } = await open(runtime.browser, runtime.base, device);
    await page.clock.setFixedTime(new Date('2026-12-03T15:00:00Z'));
    for (const area of ['agenda', 'comercial']) await capture(page, tag + '-' + area + '-' + label, area, runtime.base);
    check();
    await context.close();
  }
}

if (basePath) {
  const before = await setup(basePath);
  try { await legacyPair(before, 'r43'); } finally { await before.close(); }
}

const runtime = await setup();
try {
  await legacyPair(runtime, 'p02');
  for (const [label, device] of [
    ['desktop', desktop], ['390', mobile],
    ['320', { ...mobile, viewport: { width: 320, height: 740 } }],
    ['1024', { viewport: { width: 1024, height: 900 } }],
  ]) {
    const { context, page, check } = await open(runtime.browser, runtime.base, device);
    await page.evaluate(value => localStorage.setItem('nine-shows-p02-state-v1', JSON.stringify(value)), demo);
    await page.reload();
    await role(page, 'lia');
    if (['desktop', '390'].includes(label)) await capture(page, 'producao-lista-' + label, 'producao', runtime.base);
    await capture(page, 'producao-ficha-' + label, 'producao/aurora', runtime.base);
    if (label === '390') await capture(page, 'producao-despesas-390', 'producao/aurora', runtime.base, '#p02-expense');
    await role(page, 'finance');
    if (['desktop', '390'].includes(label)) await capture(page, 'financeiro-lista-' + label, 'financeiro', runtime.base);
    await capture(page, 'financeiro-ficha-' + label, 'financeiro/aurora', runtime.base);
    if (label === '390') await capture(page, 'financeiro-prestacao-390', 'financeiro/aurora', runtime.base, '#p02-delivery');
    check();
    await context.close();
  }
} finally {
  await runtime.close();
}
