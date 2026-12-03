import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../reviews/evidence/p01-r/', import.meta.url));
await mkdir(output, { recursive: true });
const { browser, base, close } = await setup();

async function capture(page, file) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await fits(page);
  await page.screenshot({ path: join(output, file + '.png'), animations: 'disabled' });
  console.log(file + '.png');
}

try {
  const big = await open(browser, base, desktop);
  const small = await open(browser, base, mobile);
  const medium = await open(browser, base, { viewport: { width: 1024, height: 900 } });
  const wide = big.page;
  const phone = small.page;
  await capture(wide, '01-desktop-agenda');
  await capture(phone, '02-mobile-agenda');
  await capture(medium.page, '03-1024-agenda');

  await role(wide, 'admin');
  await wide.goto(base + '/#comercial');
  await capture(wide, '04-desktop-admin-comercial');
  await phone.goto(base + '/#comercial');
  await capture(phone, '05-mobile-comercial');
  await wide.goto(base + '/#show/virada');
  await capture(wide, '06-desktop-ficha');
  await phone.goto(base + '/#show/virada');
  await capture(phone, '07-mobile-ficha');

  for (const [page, file] of [[wide, '08-desktop-cadastro'], [phone, '09-mobile-cadastro']]) {
    await page.goto(base + '/#novo/2026-12-02');
    await page.getByLabel('Nome do evento').fill('Mostra Tempo Azul');
    await page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
    await page.getByLabel('Cliente da carteira').selectOption('cliente-norte');
    await page.getByLabel('Horário da apresentação').fill('03:15');
    await page.getByLabel('Madrugada seguinte').check();
    await page.locator('.show-editor').evaluate(node => node.scrollIntoView({ block: 'start' }));
    await capture(page, file);
  }

  await wide.goto(base + '/#agenda');
  await wide.locator('[data-date="2026-12-06"]').click();
  await capture(wide, '10-desktop-indisponibilidade');
  await phone.goto(base + '/#show/virada');
  await phone.getByText('Editar data e horário', { exact: true }).tap();
  await phone.locator('[data-form="schedule"]').getByLabel('Horário da apresentação').fill('05:30');
  await phone.getByRole('button', { name: 'Salvar horário' }).tap();
  await phone.evaluate(() => window.scrollTo(0, 0));
  await capture(phone, '11-mobile-radar-atualizado');

  await wide.goto(base + '/#comercial');
  await wide.getByRole('button', { name: 'Histórico', exact: true }).click();
  await capture(wide, '12-desktop-historico');
  await wide.goto(base + '/#show/pacote-b');
  await wide.getByText('Recuperar negociação', { exact: true }).click();
  await wide.locator('.phase-panel').getByLabel('Data comercial').fill('29/11/2026');
  await wide.getByRole('button', { name: 'Salvar recuperação' }).click();
  await wide.locator('.phase-panel').evaluate(node => node.scrollIntoView({ block: 'center' }));
  await capture(wide, '13-desktop-recuperacao');
  await role(phone, 'bruno');
  await phone.goto(base + '/#resumo/aurora');
  await capture(phone, '14-mobile-colega-resumo');
  await role(phone, 'artist');
  await phone.goto(base + '/#resumo/aurora');
  await capture(phone, '15-mobile-artista-valor');

  const gate = await open(browser, base, desktop);
  await gate.page.goto(base + '/#novo/2026-12-06');
  await gate.page.getByLabel('Nome do evento').fill('Mostra de teste indisponível');
  await gate.page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
  await gate.page.getByLabel('Horário da apresentação').fill('18:30');
  await gate.page.getByLabel('Duração em minutos').fill('60');
  await gate.page.getByRole('button', { name: 'Salvar negociação' }).click();
  await gate.page.getByRole('button', { name: 'Informar sinal' }).click();
  const signal = gate.page.locator('[data-form="signal"]');
  await signal.getByLabel('Valor do sinal ocorrido').fill('500');
  await signal.getByLabel('Data do pagamento').fill('02/12/2026');
  await signal.getByRole('button', { name: 'Registrar sinal' }).click();
  await gate.page.locator('#confirmation').evaluate(node => node.scrollIntoView({ block: 'center' }));
  await capture(gate.page, '16-desktop-bloqueio-confirmacao');
  gate.check();

  big.check();
  small.check();
  medium.check();
} finally {
  await close();
}
