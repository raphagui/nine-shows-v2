import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../reviews/evidence/p01-r2/', import.meta.url));
await mkdir(output, { recursive: true });
const { browser, base, close } = await setup();

async function capture(page, file, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await fits(page);
  const viewport = page.viewportSize();
  if (fullPage) await page.setViewportSize({ width: viewport.width,
    height: await page.evaluate(() => document.documentElement.scrollHeight) });
  await page.screenshot({ path: join(output, file + '.png'), animations: 'disabled' });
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
  const wide = big.page;
  const phone = small.page;
  await capture(wide, '01-agenda-desktop');
  await capture(phone, '02-agenda-mobile');
  await capture(medium.page, '03-agenda-1024');

  await phone.goto(base + '/#comercial');
  await phone.locator('[data-filters="commercial"]').tap();
  await phone.getByLabel('Filtrar situação comercial').selectOption('confirmed');
  await phone.locator('[data-filters="commercial"]').tap();
  await capture(phone, '04-comercial-mobile');
  await wide.goto(base + '/#comercial');
  await capture(wide, '05-comercial-desktop');

  await wide.goto(base + '/#novo/2026-12-02');
  await capture(wide, '06-cadastro-inicial', true);
  await wide.getByLabel('Nome do evento').fill('Mostra Nove de Teste');
  await wide.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
  await wide.getByLabel('Horário da apresentação').fill('03:15');
  await wide.getByLabel('Madrugada seguinte').check();
  await wide.getByText('Novo local', { exact: true }).click();
  await wide.getByLabel('Nome do local sintético').fill('Palco Ensaio');
  await wide.getByLabel('Cidade do local').fill('Campinas · SP');
  await wide.getByLabel('Endereço do local').fill('Praça Laboratório, 10');
  await at(wide.locator('[data-catalog="venue"]'), 'center');
  await capture(wide, '07-criar-local-no-show');
  await wide.getByRole('button', { name: 'Criar e usar local' }).click();
  await wide.getByText('Novo cliente', { exact: true }).click();
  await wide.getByLabel('Nome do cliente sintético').fill('Coletivo Nove');
  await wide.getByLabel('Contato comercial privado').fill('contato-nove@example.test');
  await at(wide.locator('[data-catalog="client"]'), 'center');
  await capture(wide, '08-criar-cliente-na-carteira');
  await wide.getByRole('button', { name: 'Criar e usar cliente' }).click();

  await wide.getByLabel('Valor comercial individual').fill('5.000,00');
  await wide.getByText('Parcelas acordadas', { exact: true }).click();
  await wide.getByRole('button', { name: 'Adicionar parcela' }).click();
  await wide.getByLabel('Valor da parcela').fill('2.000,00');
  await wide.getByLabel('Data da parcela').fill('02/12/2026');
  await wide.getByRole('button', { name: 'Adicionar parcela' }).click();
  await wide.getByLabel('Valor da parcela').last().fill('3.000,00');
  await wide.getByText('Salvar e confirmar', { exact: true }).click();
  await capture(wide, '09-parcelas-e-atalho');
  await wide.getByRole('button', { name: 'Informar sinal', exact: true }).click();
  const signal = wide.locator('[data-form="signal"]');
  await signal.getByLabel('Valor do sinal ocorrido').fill('500,00');
  await signal.getByLabel('Data do pagamento').fill('02/12/2026');
  await signal.getByRole('button', { name: 'Registrar sinal' }).click();
  await at(wide.locator('#confirmation'), 'center');
  await capture(wide, '10-sinal-confirmado');

  await phone.goto(base + '/#novo/2026-12-11');
  await phone.getByLabel('Nome do evento').fill('Estúdio de Ensaio');
  await phone.getByLabel('Artista', { exact: true }).selectOption('Caio Nuvem');
  await phone.getByLabel('Composição comercial').selectOption('breakdown');
  await phone.getByLabel('Cachê acordado').fill('7.000,00');
  await phone.getByLabel('Logística acordada').fill('3.000,00');
  await phone.getByLabel('Valor comercial individual').fill('9.999,99');
  await at(phone.locator('.pricing-fields'), 'start');
  await capture(phone, '11-composicao-mobile');
  await phone.getByText('Salvar e confirmar', { exact: true }).tap();
  await phone.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).tap();
  const contract = phone.locator('[data-form="contract"]');
  await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).tap();
  await at(contract, 'center');
  await capture(phone, '12-contrato-mobile');

  await wide.goto(base + '/#show/virada');
  await capture(wide, '13-ficha-e-radar-desktop');
  await wide.getByText('Editar data e horário', { exact: true }).click();
  const schedule = wide.locator('[data-form="schedule"]');
  await schedule.getByLabel('Data comercial').fill('06/12/2026');
  await schedule.getByLabel('Horário da apresentação').fill('18:00');
  await schedule.getByLabel('Madrugada seguinte').uncheck();
  await schedule.getByRole('button', { name: 'Salvar horário' }).click();
  await at(schedule, 'center');
  await capture(wide, '14-restricao-em-edicao');
  await wide.goto(base + '/#show/pacote-b');
  await wide.getByText('Recuperar negociação', { exact: true }).click();
  await at(wide.locator('.phase-panel'), 'center');
  await capture(wide, '15-recuperacao-no-painel-principal');
  await phone.goto(base + '/#show/virada');
  await phone.getByText('Editar data e horário', { exact: true }).tap();
  await phone.locator('[data-form="schedule"]').getByLabel('Horário da apresentação').fill('05:30');
  await phone.getByRole('button', { name: 'Salvar horário' }).tap();
  await phone.evaluate(() => window.scrollTo(0, 0));
  await capture(phone, '16-dmais1-radar-atualizado');
  await role(phone, 'bruno');
  await phone.goto(base + '/#resumo/aurora');
  await capture(phone, '17-colega-resumo-mobile');
  await role(phone, 'artist');
  await phone.goto(base + '/#resumo/aurora');
  await capture(phone, '18-artista-valor-proprio');

  big.check();
  small.check();
  medium.check();
} finally {
  await close();
}
