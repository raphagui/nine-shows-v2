import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../reviews/evidence/p01-r4-3/', import.meta.url));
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
  const initial = base + '/#novo/2026-12-11';
  await wide.goto(initial);
  await capture(wide, '01-cadastro-desktop');
  await narrow.page.goto(initial);
  await capture(narrow.page, '02-sequencia-320', true);

  await phone.goto(initial);
  await phone.getByLabel('Artista', { exact: true }).selectOption('Caio Nuvem');
  await phone.getByText('Novo cliente', { exact: true }).tap();
  const client = phone.getByRole('dialog', { name: 'Novo cliente' });
  await client.getByLabel('Nome ou razão social do cliente').fill('Associação Sintética');
  await client.getByLabel('Telefone comercial com código do país').fill('+351 210 000 000');
  await client.getByLabel('E-mail comercial privado').fill('catalogo@example.test');
  await client.getByLabel('CEP', { exact: true }).fill('00000-001');
  await client.getByText('Endereço sugerido aplicado.', { exact: false }).waitFor();
  await at(client.getByLabel('CEP', { exact: true }), 'center');
  await capture(phone, '03-cliente-cep-mobile');
  await client.getByRole('button', { name: 'Criar e usar cliente' }).tap();

  await medium.page.goto(initial);
  await medium.page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
  await medium.page.getByRole('button', { name: 'Adicionar outra apresentação' }).click();
  const second = medium.page.locator('[data-catalog="venue"]').last();
  await second.getByText('Novo local', { exact: true }).click();
  const venue = medium.page.getByRole('dialog', { name: 'Novo local' });
  await venue.getByLabel('Nome do local').fill('Teatro Sintético');
  await venue.getByLabel('País', { exact: true }).fill('Reino Unido');
  await venue.getByLabel('Código postal').fill('AB1 2CD');
  await venue.getByLabel('Endereço do local').fill('Rua de Ensaio');
  await capture(medium.page, '04-local-modal-1024');
  await venue.getByRole('button', { name: 'Criar e usar local' }).click();
  await at(second, 'center');
  await capture(medium.page, '05-local-selecionado-no-pacote');

  await wide.getByLabel('Como foi negociado').selectOption('mix');
  await wide.getByLabel('Cachê acordado').fill('5000');
  await wide.getByRole('button', { name: 'Adicionar parcela' }).click();
  await wide.getByLabel('Valor da parcela').fill('6000');
  await at(wide.locator('.pricing-fields'), 'start');
  await capture(wide, '06-composicao-incompleta');
  await wide.getByLabel('Logística acordada').fill('1000');
  await wide.getByLabel('Valor da parcela').fill('6000,01');
  await at(wide.locator('.installment-editor'), 'center');
  await capture(wide, '12-excesso-de-um-centavo');

  const payments = phone.locator('.installment-editor');
  await phone.getByLabel('Nome do evento').fill('Mostra Sintética');
  const total = phone.getByLabel('Valor negociado');
  await total.fill('8000');
  for (const [index, share] of ['30', '30', '40'].entries()) {
    await phone.getByRole('button', { name: 'Adicionar parcela' }).tap();
    await phone.getByLabel('Percentual da parcela').nth(index).fill(share);
  }
  await at(payments, 'start');
  await capture(phone, '07-parcelas-percentuais-mobile');
  await phone.getByRole('button', { name: 'Salvar negociação' }).tap();
  await at(phone.locator('.agreed-payments'), 'center');
  await capture(phone, '13-ficha-percentuais-mobile');
  await phone.getByText('Editar acordo', { exact: true }).tap();
  await phone.getByLabel('Valor negociado').fill('9000');
  await at(phone.locator('.installment-editor'), 'end');
  await capture(phone, '08-parcelas-pactuadas-preservadas');

  await wide.getByLabel('Cachê acordado').fill('50');
  await wide.getByLabel('Logística acordada').fill('50');
  await wide.getByLabel('Percentual da parcela').fill('33,3333');
  for (const [index, share] of ['33,3333', '33,3334'].entries()) {
    await wide.getByRole('button', { name: 'Adicionar parcela' }).click();
    await wide.getByLabel('Percentual da parcela').nth(index + 1).fill(share);
  }
  await at(wide.locator('.installment-editor'), 'center');
  await capture(wide, '09-residuo-de-um-centavo');

  await wide.getByLabel('Forma do valor').selectOption('mixed');
  await wide.getByLabel('Valor negociado').fill('8000');
  await wide.getByText('Componentes já conhecidos', { exact: true }).click();
  await wide.getByLabel('Cachê conhecido').fill('4500');
  await at(wide.locator('.pricing-fields'), 'center');
  await capture(wide, '10-global-parcial-sem-rateio');

  await role(phone, 'bruno');
  await phone.getByRole('link', { name: 'Festival Aurora' }).tap();
  await capture(phone, '11-agenda-privacidade-mobile');

  for (const target of [big, small, medium, narrow]) target.check();
} finally {
  await close();
}
