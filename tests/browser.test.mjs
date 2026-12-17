import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { artist, client, key, workspace } from '../scripts/fixture-ids.mjs';

const origin = process.env.E7_ORIGIN;
const password = process.env.E7_FIXTURE_PASSWORD;
const output = process.env.E7_SCREENSHOTS;
assert(origin && password, 'Use o .env.local sintético.');

async function open() {
  return chromium.launch({ executablePath: process.env.E7_CHROMIUM || undefined, timeout: 12000 });
}
async function capture(page, name) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' });
}
async function login(page, username) {
  await page.goto(origin + '/login');
  await page.getByLabel('E-mail').fill(username + '@nine.example');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL('**/inicio');
}
function heading(page, title) {
  return page.getByRole('heading', { name: title, exact: true, level: 1 }).waitFor();
}
async function verifyLayout(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Página com rolagem horizontal');
}
async function axe(page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  assert.deepEqual(result.violations.map(v => ({ rule: v.id, targets: v.nodes.map(n => n.target) })), []);
}
async function command(page, data) {
  const result = await page.request.post(origin + '/api/foundation/command', { headers: { origin }, data });
  assert.equal(result.status(), 200, await result.text());
}

test('E70-H01: menu da conta fecha fora e com Escape, preserva ações internas', { timeout: 60000 }, async () => {
  const browser = await open();
  try {
    for (const mobile of [false, true]) {
      const ctx = await browser.newContext({
        viewport: { width: mobile ? 390 : 1440, height: 800 },
        hasTouch: mobile, isMobile: mobile,
      });
      try {
        const page = await ctx.newPage();
        await login(page, 'admin');
        const menu = page.locator('.account');
        const summary = menu.locator('summary');
        const outside = page.locator('h1');
        const activate = async locator => mobile ? locator.tap() : locator.click();
        const opened = menu.locator('xpath=self::*[@open]');
        await activate(summary);
        await opened.waitFor({ state: 'attached' });
        const select = page.getByLabel('Ambiente de trabalho');
        const original = await select.inputValue();
        await select.selectOption({ label: 'Brisa Produções' });
        assert.equal(await menu.evaluate(el => el.open), true);
        await activate(outside);
        await opened.waitFor({ state: 'detached' });
        await activate(summary);
        assert.notEqual(await select.inputValue(), original);
        await page.getByRole('button', { name: 'Abrir ambiente' }).focus();
        await page.keyboard.press('Escape');
        await opened.waitFor({ state: 'detached' });
        assert(await summary.evaluate(el => el === document.activeElement));
        await activate(summary);
        await activate(summary);
        await opened.waitFor({ state: 'detached' });
        assert.equal(await page.locator('.context-strip strong').textContent(), 'Nine Shows');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
});

test('ADMIN cadastra equipe, artista e pessoa sem login, ajusta vínculos e revoga sessão em uso', { timeout: 90000 }, async () => {
  const browser = await open();
  try {
    const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await admin.goto(origin + '/login');
    await axe(admin);
    await capture(admin, 'C01-login-1440');
    await admin.keyboard.press('Tab');
    assert.equal(await admin.evaluate(() => document.activeElement?.getAttribute('name')), 'email');
    await login(admin, 'admin');
    await capture(admin, 'C02-inicio-1440');
    await axe(admin);
    await admin.getByRole('link', { name: 'Pessoas', exact: true }).click();
    await heading(admin, 'Pessoas e vínculos');
    await capture(admin, 'C03-pessoas-1440');

    const suffix = randomUUID().slice(0, 5);
    const team = 'Equipe Estação ' + suffix;
    const name = 'Núcleo Orvalho ' + suffix;
    const person = 'Rita da Estação ' + suffix;
    await admin.getByRole('link', { name: 'Equipes', exact: true }).click();
    await admin.getByRole('link', { name: 'Nova equipe' }).click();
    await admin.getByLabel('Nome da equipe').fill(team);
    await admin.getByLabel('Organização').selectOption({ label: 'Circuito Brisa' });
    await admin.getByRole('button', { name: 'Salvar equipe' }).click();
    await heading(admin, team);
    await admin.getByRole('link', { name: 'Novo artista nesta equipe' }).click();
    assert.equal(await admin.getByLabel('Equipe do artista').locator('option:checked').textContent(), team);
    await admin.getByLabel('Nome artístico').fill(name);
    await admin.getByRole('button', { name: 'Salvar artista' }).click();
    await heading(admin, name);

    await admin.getByRole('link', { name: 'Pessoas', exact: true }).click();
    await admin.getByRole('link', { name: 'Nova pessoa' }).click();
    await admin.getByLabel('Nome', { exact: true }).fill(person);
    await admin.getByRole('button', { name: 'Salvar pessoa' }).click();
    await heading(admin, person);
    await admin.getByText('Sem conta', { exact: true }).waitFor();
    await admin.getByLabel('Equipe', { exact: true }).selectOption({ label: team });
    await admin.getByLabel('Função', { exact: true }).selectOption({ label: 'Produção' });
    await admin.getByRole('checkbox', { name, exact: true }).check();
    await admin.getByRole('button', { name: 'Salvar vínculo' }).click();
    await admin.getByText('Vínculo salvo.', { exact: true }).waitFor();
    assert.equal(await admin.getByRole('checkbox', { name, exact: true }).isChecked(), true);

    await admin.locator('.account summary').click();
    await admin.getByLabel('Ambiente de trabalho').selectOption({ label: team });
    await capture(admin, 'C04-contexto-1440');
    await admin.getByRole('button', { name: 'Abrir ambiente' }).click();
    await admin.locator('.context-strip').getByText(team, { exact: true }).waitFor();
    assert.match(await admin.locator('.account summary').textContent(), /Cecília/);
    await admin.locator('.account summary').click();
    await admin.getByLabel('Ambiente de trabalho').selectOption('');
    await admin.getByRole('button', { name: 'Abrir ambiente' }).click();
    await admin.locator('.context-strip').getByText('Nine Shows', { exact: true }).waitFor();

    const beforeRevokeRes = await admin.request.get(origin + '/api/foundation/people/' + key(101));
    assert.equal(beforeRevokeRes.status(), 200);
    const initialSellerArtists = (await beforeRevokeRes.json()).memberships
      .find(m => m.teamId === workspace.nine && m.role === 'SELLER')
      .artists.map(a => a.artistId);
    const seller = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await login(seller, 'vendedor');
    await seller.goto(origin + '/clientes/' + client.seller + '?editar=1');
    await seller.getByLabel('Telefone', { exact: true }).fill('+55 00 0000 7321');
    await admin.goto(origin + '/pessoas/' + key(101) + '?equipe=' + workspace.nine + '&funcao=SELLER');
    try {
      await admin.getByLabel('Situação', { exact: true }).selectOption('false');
      await admin.getByRole('button', { name: 'Salvar vínculo' }).click();
      await admin.getByText('Vínculo salvo.', { exact: true }).waitFor();
      await admin.getByText('Conta ativa · sem vínculo neste ambiente', { exact: true }).waitFor();
      await seller.getByRole('button', { name: 'Salvar alterações' }).click();
      await seller.getByRole('alert').getByText('Seu ambiente mudou. Abra o cadastro novamente.').waitFor();
      assert.equal(await seller.getByLabel('Telefone', { exact: true }).inputValue(), '+55 00 0000 7321');
      await capture(seller, 'C06-revogacao-1440');
      const restricted = await seller.request.get(origin + '/api/foundation/clients/' + client.seller);
      assert.equal(restricted.status(), 403);
      assert(!((await restricted.text()).includes('Festival Pedra Clara')));
      seller.once('dialog', dialog => dialog.accept());
      await seller.goto(origin + '/inicio');
      await seller.getByText(/Seu acesso à equipe anterior mudou/).waitFor();
      assert.equal(await seller.getByRole('link', { name: 'Comercial', exact: true }).count(), 0);
      await admin.getByRole('link', { name: 'Histórico', exact: true }).click();
      await heading(admin, 'Histórico de alterações');
      await admin.getByText('Vínculo ajustado', { exact: true }).first().waitFor();
      await capture(admin, 'C07-historico-1440');
    } finally {
      const response = await admin.request.get(origin + '/api/foundation/people/' + key(101));
      assert.equal(response.status(), 200);
      const person = await response.json();
      const link = person.memberships.find(m => m.teamId === workspace.nine && m.role === 'SELLER');
      await command(admin, { action: 'membership.set', context: null, teamId: workspace.nine, personId: key(101), role: 'SELLER', active: true, artistIds: initialSellerArtists, expectedRevision: link.revision });
    }
  } finally { await browser.close(); }
});

test('Comercial em 390 px reutiliza local e cliente, protege rascunho e salva cadastro internacional', { timeout: 85000 }, async () => {
  const browser = await open();
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage();
    await login(page, 'vendedor');
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await heading(page, 'Comercial');
    await page.getByRole('navigation', { name: 'Área comercial' }).getByRole('link', { name: 'Clientes', exact: true }).click();
    await heading(page, 'Clientes');
    await page.getByRole('searchbox').fill('Circuito');
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.getByText('Nenhum resultado para esta busca.').waitFor();
    await page.getByRole('searchbox').fill('Festival Pedra');
    const suggestions = page.getByRole('list', { name: 'Sugestões de busca' });
    await suggestions.getByRole('link', { name: /Festival Pedra Clara/ }).click();
    await heading(page, 'Festival Pedra Clara');
    await page.getByRole('link', { name: 'Editar cadastro', exact: true }).click();
    const phone = '+55 00 0000 ' + String(Math.floor(1000 + Math.random() * 9000));
    await page.getByLabel('Telefone', { exact: true }).fill(phone);
    const dialog = page.waitForEvent('dialog', { timeout: 8000 });
    const cancel = page.getByRole('link', { name: 'Cancelar', exact: true }).click();
    assert.equal((await dialog).type(), 'confirm');
    await (await dialog).dismiss();
    await cancel.catch(() => {});
    assert.equal(await page.getByLabel('Telefone', { exact: true }).inputValue(), phone);
    await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click();
    await page.getByText('Cadastro salvo.').waitFor();
    await page.getByText(phone, { exact: true }).waitFor();
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await page.getByRole('navigation', { name: 'Área comercial' }).getByRole('link', { name: 'Locais', exact: true }).click();
    await page.getByRole('link', { name: /Teatro Vale Verde/ }).click();
    await heading(page, 'Teatro Vale Verde');
    assert.equal(await page.getByRole('link', { name: 'Editar cadastro' }).count(), 0);

    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await page.getByRole('navigation', { name: 'Área comercial' }).getByRole('link', { name: 'Clientes', exact: true }).click();
    await page.getByRole('link', { name: 'Novo cliente', exact: true }).click();
    await verifyLayout(page);
    const name = 'Cliente móvel E7 ' + randomUUID().slice(0, 5);
    await page.getByLabel('Nome ou razão social').fill(name);
    await page.getByLabel('Telefone', { exact: true }).fill('+351 00 01');
    await page.getByText('Endereço', { exact: true }).click();
    await page.getByLabel('País', { exact: true }).fill('Portugal');
    await page.getByLabel('CEP ou código postal').fill('0010-001');
    await capture(page, 'C05-cadastro-390');
    await axe(page);
    await page.getByRole('button', { name: 'Salvar cadastro' }).click();
    await heading(page, name);
    await page.getByText(/0010-001, Portugal/).waitFor();
    await verifyLayout(page);
  } finally { await browser.close(); }
});

test('externo tem menu equivalente, isolamento de carteiras e layout em 1024×640 e 320 px', { timeout: 70000 }, async () => {
  const browser = await open();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1024, height: 640 } })).newPage();
    await login(page, 'ext-vendas');
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await verifyLayout(page);
    await page.getByRole('navigation', { name: 'Área comercial' }).getByRole('link', { name: 'Clientes', exact: true }).click();
    await page.getByRole('link', { name: /Associação Norte/ }).waitFor();
    await capture(page, 'C08-externo-1024');
    const alheio = await page.request.get(origin + '/api/foundation/clients/' + client.seller);
    assert.equal(alheio.status(), 404);
    assert(!((await alheio.text()).includes('Festival Pedra Clara')));
    await page.setViewportSize({ width: 320, height: 680 });
    await verifyLayout(page);
    await page.goto(origin + '/clientes/novo');
    await heading(page, 'Novo cliente');
    await verifyLayout(page);
    await page.goto(origin + '/clientes/' + client.seller);
    await heading(page, 'Cadastro indisponível');
    await verifyLayout(page);
    await capture(page, 'C09-acesso-direto-320');
    await axe(page);
    await login(page, 'segunda');
    await page.locator('.account summary').click();
    await page.getByLabel('Ambiente de trabalho').selectOption({ label: 'Equipe Nine' });
    await page.getByRole('button', { name: 'Abrir ambiente' }).click();
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).waitFor();
    assert.match(await page.locator('.account summary').textContent(), /Comercial.*Produção/);
    await verifyLayout(page);
  } finally { await browser.close(); }
});
