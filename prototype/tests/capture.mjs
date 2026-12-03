import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const output = process.argv[2] ?? fileURLToPath(new URL('../../reviews/evidence/p01/', import.meta.url));
await mkdir(output, { recursive: true });
const { browser, base, close } = await setup();

async function capture(page, file) {
  await page.evaluate(() => document.fonts.ready);
  await fits(page);
  await page.screenshot({ path: join(output, file + '.png'), animations: 'disabled' });
  console.log(file + '.png');
}

try {
  const big = await open(browser, base, desktop);
  const small = await open(browser, base, mobile);
  const wide = big.page;
  const phone = small.page;
  await capture(wide, '01-desktop-agenda');
  await capture(phone, '02-mobile-agenda');

  await wide.goto(base + '/#comercial');
  await capture(wide, '03-desktop-comercial');

  for (const [page, file] of [[wide, '04-desktop-cadastro-radar'], [phone, '05-mobile-cadastro-madrugada']]) {
    await page.goto(base + '/#novo/2026-12-02');
    await page.getByLabel('Nome do evento').fill('Mostra Tempo Azul');
    await page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
    await page.getByLabel('Cliente da carteira').selectOption('cliente-norte');
    await page.getByLabel('Horário da apresentação').fill('03:15');
    await page.getByLabel('Madrugada seguinte').check();
    await page.locator('.show-editor').evaluate(node => node.scrollIntoView({ block: 'start' }));
    await capture(page, file);
  }

  await wide.goto(base + '/#show/virada');
  await capture(wide, '06-desktop-ficha-conflito');
  await phone.goto(base + '/#show/virada');
  await phone.getByText('Editar data e horário', { exact: true }).tap();
  await phone.locator('[data-form="schedule"]').getByLabel('Horário da apresentação').fill('05:30');
  await phone.getByRole('button', { name: 'Salvar horário' }).tap();
  await phone.evaluate(() => window.scrollTo(0, 0));
  await capture(phone, '07-mobile-ficha-ajuste');

  await phone.getByRole('button', { name: 'Simular sinal não localizado' }).tap();
  await phone.locator('#confirmation').evaluate(node => node.scrollIntoView({ block: 'start' }));
  await capture(phone, '12-mobile-sinal-nao-localizado');

  await wide.goto(base + '/#show/sessao');
  await wide.getByRole('button', { name: 'Confirmar Show' }).click();
  await wide.getByRole('button', { name: 'Anexar contrato assinado' }).click();
  await wide.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
  await wide.getByText('Arquivo de teste anexado.', { exact: true }).waitFor();
  await capture(wide, '13-desktop-contrato-assinado');

  await role(wide, 'admin');
  await wide.goto(base + '/#show/pacote-a');
  await capture(wide, '08-desktop-admin-pacote');
  await role(wide, 'manager');
  await capture(wide, '09-desktop-gestor-agenda');

  await role(phone, 'bruno');
  await phone.goto(base + '/#resumo/aurora');
  await capture(phone, '10-mobile-colega-resumo');
  await role(phone, 'artist');
  await phone.goto(base + '/#resumo/aurora');
  await capture(phone, '11-mobile-artista-valor');

  big.check();
  small.check();
} finally {
  await close();
}
