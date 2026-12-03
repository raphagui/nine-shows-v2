import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const output = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../reviews/evidence/p01-r4/', import.meta.url));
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
  await wide.getByLabel('Nome ou razão social do cliente sintético').fill('Coletivo Nove');
  await wide.getByLabel('E-mail comercial privado').fill('contato-nove@example.test');
  await at(wide.locator('[data-catalog="client"]'), 'center');
  await capture(wide, '08-criar-cliente-sem-perder-rascunho');
  await wide.getByRole('button', { name: 'Criar e usar cliente' }).click();

  await wide.getByLabel('Como foi negociado').selectOption('breakdown');
  await wide.getByLabel('Cachê acordado').fill('4.000,00');
  await wide.getByLabel('Logística acordada').fill('1.000,00');
  await wide.getByRole('button', { name: 'Adicionar parcela' }).click();
  await wide.getByLabel('Valor da parcela').fill('2.000,00');
  await wide.getByLabel('Data da parcela', { exact: true }).fill('02/12/2026');
  await at(wide.locator('.pricing-fields'), 'center');
  await capture(wide, '09-composicao-e-parcelas');
  await wide.getByText('Salvar e confirmar', { exact: true }).click();
  await wide.getByRole('button', { name: 'Informar sinal', exact: true }).click();
  const signal = wide.locator('[data-form="signal"]');
  await signal.getByLabel('Valor do sinal ocorrido').fill('500,00');
  await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
  await signal.getByRole('button', { name: 'Registrar sinal' }).click();
  await at(wide.locator('#confirmation'), 'center');
  await capture(wide, '10-sinal-confirmado');
  await medium.page.goto(initial);
  const packageForm = medium.page.locator('#new-form');
  await packageForm.getByLabel('Artista', { exact: true }).selectOption('Caio Nuvem');
  await packageForm.getByRole('button', { name: 'Adicionar outra apresentação' }).click();
  await packageForm.getByLabel('Artista da apresentação 2').selectOption('Banda Horizonte');
  await packageForm.getByLabel('Cliente da carteira').selectOption('cliente-norte');
  await packageForm.getByLabel('Valor negociado').last().fill('2.000,15');
  await at(medium.page.locator('.registration'), 'start');
  await capture(medium.page, '11-artistas-e-negociacao-em-pacote');
  await at(medium.page.locator('.registration-section').nth(3), 'center');
  await capture(medium.page, '12-artistas-na-apresentacao');

  await phone.getByText('Novo cliente', { exact: true }).tap();
  const client = phone.locator('[data-catalog="client"]');
  await client.getByLabel('Nome ou razão social do cliente sintético').fill('Associação Sintética');
  await client.getByLabel('Telefone comercial com código do país').fill('+55 00 00000-0000');
  await client.getByLabel('E-mail comercial privado').fill('associacao@example.test');
  await client.getByLabel('País', { exact: true }).fill('Brasil');
  await client.getByLabel('Tipo de documento').fill('CNPJ de teste');
  await client.getByLabel('Número do documento').fill('CNPJ-SINT-001');
  await client.getByLabel('País emissor do documento').fill('Brasil');
  await client.getByLabel('CEP', { exact: true }).fill('01234-000');
  await client.getByLabel('Estado (UF)', { exact: true }).fill('SP');
  await at(client.locator('.catalog-controls'), 'center');
  await capture(phone, '13-cliente-brasil-mobile');
  await client.getByRole('button', { name: 'Criar e usar cliente' }).tap();
  await phone.getByText('Novo local', { exact: true }).tap();
  const venue = phone.locator('[data-catalog="venue"]');
  await venue.getByLabel('Nome do local sintético').fill('Palco de Intercâmbio');
  await venue.getByLabel('País', { exact: true }).fill('Canadá');
  await venue.getByLabel('Código postal').fill('H0H 0H0');
  await venue.getByLabel('Cidade do local').fill('Montréal');
  await venue.getByLabel('Estado ou região').fill('Québec');
  await venue.getByLabel('Endereço do local').fill('Rue Synthétique');
  await venue.getByLabel('Número do endereço').fill('003B');
  await venue.getByLabel('Telefone operacional com código do país').fill('+1 (202) 555-0143');
  await at(venue.locator('.catalog-controls'), 'center');
  await capture(phone, '14-local-internacional-mobile');
  await venue.getByRole('button', { name: 'Criar e usar local' }).tap();

  await phone.getByRole('button', { name: 'Abrir calendário: data comercial', exact: true }).tap();
  await capture(phone, '15-calendario-mobile');
  await phone.getByRole('dialog').getByRole('button', { name: '31/12/2026', exact: true }).tap();
  await phone.getByLabel('Horário da apresentação').fill('01');
  await phone.getByLabel('Horário da apresentação').press('Tab');
  await phone.getByLabel('Madrugada seguinte').check();
  await at(phone.locator('.night-settings'), 'center');
  await capture(phone, '16-madrugada-virada-de-ano');
  await phone.getByLabel('Abrangência da exclusividade').fill('Local sintético');
  await phone.getByLabel('Origem do rider').selectOption('Personalizado neste acordo');
  await phone.getByLabel('Hora da passagem de som').fill('18:30');
  await phone.getByLabel('Contexto do ensaio').fill('Ensaio de roteiro');
  await at(phone.locator('.special-editor'), 'start');
  await capture(phone, '17-condicoes-especiais-mobile');

  await wide.goto(base + '/#agenda');
  await wide.getByRole('link', { name: 'Virada no Mirante' }).click();
  await capture(wide, '18-resumo-da-agenda-desktop');
  await phone.goto(base + '/#agenda');
  await role(phone, 'artist');
  await phone.getByRole('link', { name: 'Festival Aurora' }).tap();
  await capture(phone, '19-resumo-da-agenda-artista-mobile');
  await phone.getByRole('button', { name: 'Fechar resumo' }).tap();
  await role(phone, 'bruno');
  await phone.getByRole('link', { name: 'Festival Aurora' }).tap();
  await capture(phone, '20-resumo-da-agenda-colega-mobile');

  for (const target of [big, small, medium, narrow]) target.check();
} finally {
  await close();
}
