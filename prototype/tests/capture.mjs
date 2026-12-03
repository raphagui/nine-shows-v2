import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../reviews/evidence/p01-r4-1/', import.meta.url));
await mkdir(output, { recursive: true });
const { browser, base, close } = await setup();

async function capture(page, file, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await fits(page);
  const viewport = page.viewportSize();
  if (fullPage) await page.setViewportSize({ width: viewport.width,
    height: await page.evaluate(() => document.documentElement.scrollHeight) });
  await page.screenshot({ path: join(output, file + '.png'), animations: 'disabled',
    style: '* { -webkit-tap-highlight-color: transparent; }' });
  if (fullPage) await page.setViewportSize(viewport);
  console.log(file + '.png');
}

async function at(locator, block = 'start') {
  await locator.evaluate((element, align) => element.scrollIntoView({ block: align }), block);
}

try {
  const big = await open(browser, base, desktop);
  const small = await open(browser, base, mobile);
  const medium = await open(browser, base, { viewport: { width: 1024, height: 900 } });
  const narrow = await open(browser, base, { ...mobile, viewport: { width: 320, height: 740 } });
  const wide = big.page;
  const phone = small.page;
  for (const target of [big, small, medium, narrow]) {
    await target.page.clock.setFixedTime(new Date('2026-12-03T15:00:00Z'));
  }

  await wide.goto(base + '/#show/virada');
  await wide.getByText('Adiar apresentação', { exact: true }).click();
  await wide.getByRole('button', { name: 'Confirmar adiamento' }).click();
  await at(wide.locator('.phase-panel'), 'center');
  await capture(wide, '01-reagendamento-automatico-desktop');
  const phase = wide.locator('[data-form="phase"]');
  await phase.getByLabel('Data comercial', { exact: true }).fill('16/12/2026');
  await phase.getByLabel('Horário da apresentação').fill('02');
  await phase.getByLabel('Madrugada seguinte').check();
  await phase.getByRole('button', { name: 'Salvar reagendamento' }).click();
  await at(wide.locator('.detail-intro'));
  await capture(wide, '02-reagendado-valor-e-historico');

  await role(phone, 'admin');
  await phone.goto(base + '/#show/sessao');
  await phone.getByText('Adiar apresentação', { exact: true }).tap();
  await phone.getByRole('button', { name: 'Confirmar adiamento' }).tap();
  await at(phone.locator('.phase-panel'), 'center');
  await capture(phone, '03-reagendamento-automatico-mobile');

  const initial = base + '/#novo/2026-12-02';
  await wide.goto(initial);
  await capture(wide, '04-nova-ordem-desktop', true);
  await medium.page.goto(initial);
  await at(medium.page.locator('.special-editor'), 'center');
  await capture(medium.page, '05-rider-e-alinhamento-1024');
  await narrow.page.goto(initial);
  await capture(narrow.page, '06-nova-ordem-320', true);

  const trigger = phone.getByRole('button', { name: 'Abrir calendário: data comercial', exact: true });
  await phone.goto(initial);
  await trigger.tap();
  await capture(phone, '07-hoje-e-selecao-mobile');
  await phone.getByRole('button', { name: 'Limpar data' }).tap();
  await trigger.tap();
  await capture(phone, '08-hoje-sem-data-selecionada-mobile');

  await wide.goto(base + '/#agenda');
  await capture(wide, '09-hoje-e-dia-de-teste-na-agenda');
  await wide.getByRole('link', { name: 'Festival Aurora' }).click();
  await capture(wide, '10-artista-no-resumo-desktop');
  await phone.getByRole('button', { name: 'Fechar calendário' }).tap();
  await role(phone, 'artist');
  await phone.getByRole('link', { name: 'Festival Aurora' }).tap();
  await capture(phone, '11-artista-no-resumo-mobile');

  for (const target of [big, small, medium, narrow]) target.check();
} finally {
  await close();
}
