import assert from 'node:assert/strict';
import { artist, client, key, venue, workspace } from '../scripts/fixture-ids.mjs';

export async function newShow(page, { title, date, time, price, installments = [] }) {
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
  await page.getByRole('link', { name: '+ Novo Show' }).click();
  await page.getByLabel('Artista da negociação').selectOption(artist.nine);
  await page.getByLabel('Cliente contratante *').selectOption(client.seller);
  await page.getByLabel('Nome do evento *').fill(title);
  await page.getByLabel('Local do show (opcional)').selectOption(venue.common);
  const schedule = page.locator('section[aria-labelledby="card-03"]');
  await schedule.locator('input[type="date"]').fill(date);
  await schedule.locator('input[placeholder="A definir"]').fill(time);
  await schedule.getByLabel(/Duração/).fill('90');
  const pricing = page.locator('section[aria-labelledby="card-04"]');
  await pricing.getByLabel(/Só cachê/).check();
  await pricing.getByLabel('Cachê (R$)').fill(price);
  for (const [amount, due] of installments) {
    await pricing.getByRole('button', { name: '+ Adicionar parcela' }).click();
    const row = pricing.locator('.inst-row').last();
    await row.getByLabel('Valor (R$)').fill(amount);
    await row.getByLabel(/Vencimento/).fill(due);
  }
  await page.getByRole('button', { name: 'Salvar negociação' }).click();
  await page.waitForURL(/\/comercial\/[0-9a-f-]+/);
  return { id: new URL(page.url()).pathname.split('/').pop() };
}

export async function signalAndAssign(seller, admin, title, amount, paidAt) {
  await seller.getByRole('button', { name: 'Informar sinal' }).click();
  const signal = seller.locator('dialog[open]');
  await signal.getByLabel(/Sol da Serra/).check();
  await signal.getByLabel('Valor do sinal ocorrido (R$) *').fill(amount);
  await signal.getByLabel('Data em que o sinal ocorreu *').fill(paidAt);
  await signal.getByRole('button', { name: 'Registrar sinal' }).click();
  await signal.waitFor({ state: 'detached' });

  await admin.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Produção' }).click();
  await admin.waitForURL('**/producao');
  await admin.getByLabel('Buscar show').fill(title);
  await admin.getByRole('button', { name: 'Buscar', exact: true }).click();
  await admin.waitForURL(url => url.searchParams.get('q') === title);
  await admin.locator('a.prod-row').filter({ hasText: title }).click();
  for (const [button, label, choice] of [
    ['Alterar produção', 'Produtor ou equipe responsável', 'producer:' + workspace.nine + ':' + key(102)],
    ['Alterar financeiro', 'Equipe responsável pelo financeiro', 'team:' + workspace.nine],
  ]) {
    await admin.getByRole('button', { name: button }).click();
    const modal = admin.locator('dialog[open]');
    await modal.getByLabel(label).selectOption(choice);
    await modal.getByRole('button', { name: 'Salvar responsabilidade' }).click();
    await modal.waitFor({ state: 'detached' });
  }
  const showId = new URL(admin.url()).pathname.split('/').pop();
  assert.match(showId, /^[0-9a-f-]{36}$/);
  return showId;
}

export async function openProduction(page) {
  if (await page.locator('.context-strip strong').textContent() !== 'Equipe Nine') {
    await page.locator('.account summary').click();
    await page.getByLabel('Ambiente de trabalho').selectOption(workspace.nine);
    await page.getByRole('button', { name: 'Abrir ambiente' }).click();
    await page.locator('.context-strip').getByText('Equipe Nine', { exact: true }).waitFor();
  }
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Produção' }).click();
}
