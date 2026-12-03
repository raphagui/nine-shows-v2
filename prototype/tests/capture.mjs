import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, setup } from './browser-support.mjs';

const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../reviews/evidence/p01-r3/', import.meta.url));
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
  await capture(wide, '02-sequencia-completa-desktop', true);
  await phone.goto(initial);
  await capture(phone, '03-cadastro-mobile');
  await capture(phone, '04-sequencia-completa-mobile', true);
  await medium.page.goto(initial);
  await capture(medium.page, '05-cadastro-1024');
  await narrow.page.goto(initial);
  await capture(narrow.page, '06-cadastro-320');

  await wide.getByLabel('Artista', { exact: true }).selectOption('Caio Nuvem');
  await wide.getByLabel('Nome do evento').fill('Mostra Nove de Teste');
  await wide.getByLabel('Valor negociado').fill('5.000,00');
  await wide.getByRole('button', { name: 'Salvar negociação' }).click();
  await at(wide.locator('[data-catalog="client"]'), 'center');
  await capture(wide, '07-cliente-obrigatorio');
  await wide.getByText('Novo cliente', { exact: true }).click();
  await wide.getByLabel('Nome do cliente sintético').fill('Coletivo Nove');
  await wide.getByLabel('Contato comercial privado').fill('contato-nove@example.test');
  await at(wide.locator('[data-catalog="client"]'), 'center');
  await capture(wide, '08-criar-cliente-sem-perder-rascunho');
  await wide.getByRole('button', { name: 'Criar e usar cliente' }).click();

  await wide.getByText('Detalhar cachê e logística', { exact: true }).click();
  await wide.getByLabel('Como foi negociado').selectOption('breakdown');
  await wide.getByLabel('Cachê acordado').fill('4.000,00');
  await wide.getByLabel('Logística acordada').fill('1.000,00');
  await wide.getByText('Parcelas acordadas', { exact: true }).click();
  await wide.getByRole('button', { name: 'Adicionar parcela' }).click();
  await wide.getByLabel('Valor da parcela').fill('2.000,00');
  await wide.getByLabel('Data da parcela').fill('02/12/2026');
  await at(wide.locator('.pricing-fields'), 'center');
  await capture(wide, '09-composicao-e-parcelas');
  await wide.getByText('Salvar e confirmar', { exact: true }).click();
  await wide.getByRole('button', { name: 'Informar sinal', exact: true }).click();
  const signal = wide.locator('[data-form="signal"]');
  await signal.getByLabel('Valor do sinal ocorrido').fill('500,00');
  await signal.getByLabel('Data do pagamento').fill('02/12/2026');
  await signal.getByRole('button', { name: 'Registrar sinal' }).click();
  await at(wide.locator('#confirmation'), 'center');
  await capture(wide, '10-sinal-confirmado');
  await wide.getByRole('button', { name: 'Trocar cliente' }).click();
  await wide.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
  await at(wide.locator('.client-section'), 'center');
  await capture(wide, '11-troca-apos-sinal-desktop');
  await wide.getByRole('button', { name: 'Salvar troca de cliente' }).click();
  await at(wide.locator('.timeline'), 'center');
  await capture(wide, '12-historico-da-troca-desktop');

  await phone.goto(base + '/#show/aurora');
  await phone.getByRole('button', { name: 'Trocar cliente' }).tap();
  await phone.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
  await at(phone.locator('.client-section'), 'center');
  await capture(phone, '13-troca-apos-contrato-mobile');
  await phone.getByRole('button', { name: 'Salvar troca de cliente' }).tap();
  await at(phone.locator('.evidence-list'), 'center');
  await capture(phone, '14-contrato-original-mobile');
  await at(phone.locator('.timeline'), 'start');
  await capture(phone, '15-historico-da-troca-mobile');

  await wide.goto(base + '/#show/pacote-a');
  await wide.getByRole('button', { name: 'Trocar cliente' }).click();
  await wide.getByLabel('Cliente da carteira').selectOption('cliente-norte');
  await at(wide.locator('.client-section'), 'center');
  await capture(wide, '16-escopo-do-pacote');
  await wide.getByRole('button', { name: 'Salvar troca de cliente' }).click();
  await at(wide.locator('.deal-panel'), 'center');
  await capture(wide, '17-irmaos-preservados');

  for (const target of [big, small, medium, narrow]) target.check();
} finally {
  await close();
}
