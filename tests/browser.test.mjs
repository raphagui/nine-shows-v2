import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { artist, client, deal as fixtureDeal, key, workspace } from '../scripts/fixture-ids.mjs';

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
async function openAdminNav(page, label) {
  const group = page.locator('.nav-group');
  await group.locator('summary').click();
  await group.locator('.nav-group-menu a', { hasText: label }).first().click();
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
    await openAdminNav(admin, 'Pessoas');
    await heading(admin, 'Pessoas e vínculos');
    await capture(admin, 'C03-pessoas-1440');

    const suffix = randomUUID().slice(0, 5);
    const team = 'Equipe Estação ' + suffix;
    const name = 'Núcleo Orvalho ' + suffix;
    const person = 'Rita da Estação ' + suffix;
    await openAdminNav(admin, 'Equipes');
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

    await openAdminNav(admin, 'Pessoas');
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
      await openAdminNav(admin, 'Histórico');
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
    await heading(page, 'Comercial');
    await page.getByRole('navigation', { name: 'Área comercial' }).getByRole('link', { name: 'Locais', exact: true }).click();
    await heading(page, 'Locais');
    await page.getByRole('link', { name: /Teatro Vale Verde/ }).click();
    await heading(page, 'Teatro Vale Verde');
    assert.equal(await page.getByRole('link', { name: 'Editar cadastro' }).count(), 0);

    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await heading(page, 'Comercial');
    await page.getByRole('navigation', { name: 'Área comercial' }).getByRole('link', { name: 'Clientes', exact: true }).click();
    await heading(page, 'Clientes');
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
    await heading(page, 'Clientes');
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

test('E7.1 desktop 1440px: Início, Agenda, Comercial, Novo Show 5 cards, Ficha Harmonia, HARM-H01, sinal/contrato e adiar sem F5', { timeout: 120000 }, async () => {
  const browser = await open();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await login(page, 'vendedor');
    await verifyLayout(page);
    await axe(page);
    await capture(page, 'E71-01-inicio-1440');

    // Agenda R5.2 + E71-R04 (filtro padrão não mistura cancelados/encerrados como pendências sem data)
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Agenda', exact: true }).click();
    await heading(page, 'Agenda');
    assert.equal(await page.getByText('Show Expirável S27').count(), 0, 'E71-R04: cancelado sem data não deve poluir pendências ativas');
    await verifyLayout(page);
    await axe(page);
    await capture(page, 'E71-02-agenda-1440');
    await page.getByRole('button', { name: 'Semana', exact: true }).click();
    await verifyLayout(page);
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await page.getByRole('button', { name: /Noite de Pedra Clara/ }).first().click();
    await page.getByRole('link', { name: 'Abrir ficha comercial' }).waitFor();
    await page.getByRole('button', { name: 'Fechar', exact: true }).click();

    // Comercial R5.2 + E71-R01 (sem botão manual de expiração; encerradas saem das ativas automaticamente)
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await heading(page, 'Comercial');
    assert.equal(await page.getByRole('button', { name: /Encerrar negociações passadas/i }).count(), 0);
    await verifyLayout(page);
    await axe(page);
    await capture(page, 'E71-03-comercial-1440');

    // Novo Show 5 cards + captura no topo (scroll 0 comparável com ref-R52-novo-show-1440) + modais contextuais
    await page.getByRole('link', { name: '+ Novo Show' }).click();
    await heading(page, 'Novo Show');
    await page.getByLabel('Artista da negociação').waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, 'E71-04-novo-show-1440');

    const suffix = randomUUID().slice(0, 5);
    const eventName = 'Festival E71 ' + suffix;
    const inlineClientName = 'Produtora Contextual ' + suffix;
    const inlineVenueName = 'Arena Contextual ' + suffix;

    // Adiciona 2 artistas
    await page.getByLabel('Artista da negociação').selectOption({ value: artist.nine });
    await page.getByLabel('Adicionar outro artista').selectOption({ value: artist.nineSecond });

    // Preenche evento antes de abrir modais contextuais para provar preservação de rascunho
    await page.getByLabel('Nome do evento *').fill(eventName);

    // + Novo cliente contextual sem recarregar nem perder rascunho
    await page.getByRole('button', { name: '+ Novo cliente' }).click();
    const clientDialog = page.locator('dialog[open]');
    const clientName = clientDialog.getByLabel('Nome ou razão social *');
    await clientName.fill('Cadastro descartável');
    page.once('dialog', prompt => prompt.accept());
    await clientDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await clientDialog.waitFor({ state: 'detached' });
    assert.equal(await page.getByLabel('Nome do evento *').inputValue(), eventName);
    await page.getByRole('button', { name: '+ Novo cliente' }).click();
    assert.equal(await clientName.inputValue(), '');
    await clientName.fill(inlineClientName);
    await clientDialog.getByLabel('Cidade').fill('Curitiba');
    await page.route('**/api/foundation/command', route => route.abort('internetdisconnected'), { times: 1 });
    await clientDialog.getByRole('button', { name: 'Salvar e selecionar cliente' }).click();
    await clientDialog.getByRole('alert').filter({ hasText: 'Não foi possível confirmar o envio' }).waitFor();
    assert.equal(await clientName.inputValue(), inlineClientName);
    assert.equal(await clientDialog.getByLabel('Cidade').inputValue(), 'Curitiba');
    assert.equal(await page.getByLabel('Nome do evento *').inputValue(), eventName);
    await capture(page, 'V84-rede-1440');
    await clientDialog.getByRole('button', { name: 'Salvar e selecionar cliente' }).click();
    await clientDialog.waitFor({ state: 'detached' });
    assert.equal(await page.getByLabel('Nome do evento *').inputValue(), eventName);

    // + Novo local contextual sem recarregar nem perder rascunho
    await page.getByRole('button', { name: '+ Novo local' }).click();
    const venueDialog = page.locator('dialog[open]');
    await venueDialog.getByLabel('Nome do local *').fill(inlineVenueName);
    await venueDialog.getByLabel('Cidade').fill('Curitiba');
    await venueDialog.getByLabel('Estado / região').fill('PR');
    await venueDialog.getByRole('button', { name: 'Salvar e selecionar local' }).click();
    await venueDialog.waitFor({ state: 'detached' });
    assert.equal(await page.getByLabel('Nome do evento *').inputValue(), eventName);

    // Etapa 03 · Agenda (Show 1 normal + Show 2 madrugada seguinte D+1 com aviso discreto H94-04)
    const dateInputs = page.locator('section[aria-labelledby="card-03"]').getByLabel('Data comercial');
    const timeInputs = page.locator('section[aria-labelledby="card-03"] input[placeholder="A definir"]');
    const overnightBoxes = page.locator('section[aria-labelledby="card-03"] input[type="checkbox"]');
    await dateInputs.nth(0).fill('2027-07-10');
    await timeInputs.nth(0).fill('22');
    await timeInputs.nth(0).blur();
    assert.equal(await timeInputs.nth(0).inputValue(), '22:00');
    await dateInputs.nth(1).fill('2027-07-10');
    await timeInputs.nth(1).fill('0130');
    await timeInputs.nth(1).blur();
    assert.equal(await timeInputs.nth(1).inputValue(), '01:30');
    await page.locator('.r52-night.night-relevant').waitFor();
    assert.equal(await overnightBoxes.nth(1).isChecked(), false, 'H94-04: madrugada nunca marca automaticamente');
    await overnightBoxes.nth(1).check();
    await page.getByText(/11\/07\/2027/).waitFor();

    // Etapa 04 · Valores individuais + S98 rejeita letras + 2 parcelas 50%/50%
    await page.getByLabel(/Valor individual por artista/).check();
    const valorSection = page.locator('section[aria-labelledby="card-04"]');
    await valorSection.getByLabel('Valor total (R$)').nth(0).fill('abc');
    await valorSection.getByRole('alert').getByText(/apenas números/).waitFor();
    await valorSection.getByLabel('Valor total (R$)').nth(0).fill('40000,00');
    await valorSection.getByLabel('Valor total (R$)').nth(1).fill('20000,00');
    await valorSection.getByText('R$ 60.000,00').first().waitFor();

    await valorSection.getByRole('button', { name: '+ Adicionar parcela' }).click();
    await valorSection.getByRole('button', { name: '+ Adicionar parcela' }).click();
    const pctInputs = valorSection.getByLabel('Percentual (%)');
    await pctInputs.nth(0).fill('50');
    await pctInputs.nth(1).fill('50');

    await verifyLayout(page);
    await axe(page);
    await capture(page, 'E71-04b-novo-show-valores-1440');

    await page.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.waitForURL(/\/comercial\/[0-9a-f-]+/);
    await heading(page, eventName);
    await page.getByText('R$ 60.000,00').first().waitFor();
    await page.getByText(/D\+1 · 11\/07\/2027/).waitFor();
    await verifyLayout(page);
    await axe(page);
    await capture(page, 'E71-05-ficha-1440');

    // HARM-H01 + PF-H07 (backdrop click NÃO descarta rascunho em modal editável)
    await page.getByRole('button', { name: 'Editar negociação' }).click();
    const negDialog = page.locator('dialog[open]');
    const bandaInput = negDialog.locator('.sub-card', { hasText: 'Banda Horizonte' }).getByLabel('Valor total (R$)');
    await bandaInput.fill('10000,00');
    await negDialog.getByText(/ultrapassam o total em R\$ 10\.000,00/).waitFor();
    await capture(page, 'E71-06-modal-negociacao-harm-h01-1440');
    // Clique no backdrop (canto superior esquerdo fora do modal) não deve fechar
    await page.mouse.click(5, 5);
    assert.equal(await negDialog.isVisible(), true, 'PF-H07: modal editável não deve fechar no clique do backdrop');
    assert.equal(await bandaInput.inputValue(), '10000,00');
    for (const close of [
      () => negDialog.getByRole('button', { name: 'Cancelar', exact: true }).click(),
      () => page.keyboard.press('Escape'),
    ]) {
      const question = page.waitForEvent('dialog');
      const closing = close();
      const prompt = await question;
      assert.match(prompt.message(), /Descartar/);
      await prompt.dismiss();
      await closing;
      assert.equal(await bandaInput.inputValue(), '10000,00');
    }
    page.once('dialog', d => d.accept());
    await negDialog.getByRole('button', { name: 'Fechar janela' }).click();
    await negDialog.waitFor({ state: 'detached' });

    // PAR-H04 / PAR-C01: Confirmar parcialmente por sinal (somente Sol da Serra)
    await page.getByRole('button', { name: 'Informar sinal' }).click();
    const sigDialog = page.locator('dialog[open]');
    await sigDialog.getByLabel(/Sol da Serra · Festival E71 .* 10\/07\/2027 · 22:00/).check();
    await sigDialog.getByLabel('Valor do sinal ocorrido (R$) *').fill('15000,00');
    await capture(page, 'E71-07-modal-sinal-c01-1440');
    await sigDialog.getByRole('button', { name: 'Registrar sinal' }).click();
    await sigDialog.waitFor({ state: 'detached' });
    await page.getByText('Parcialmente confirmado').first().waitFor();

    // Estender sinal existente para Banda Horizonte sem F5
    await page.getByRole('button', { name: 'Utilizar sinal em outra apresentação' }).click();
    const extDialog = page.locator('dialog[open]');
    await extDialog.getByLabel(/Banda Horizonte/).check();
    await extDialog.getByRole('button', { name: 'Confirmar extensão' }).click();
    await extDialog.waitFor({ state: 'detached' });
    await page.locator('.heading .pill.confirmed').getByText('Confirmado', { exact: true }).waitFor();

    // Anexar contrato assinado real (PDF) e testar download privado autenticado
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    const ctrDialog = page.locator('dialog[open]');
    await ctrDialog.getByLabel(/Sol da Serra/).check();
    await ctrDialog.getByLabel(/Banda Horizonte/).check();
    const pdfPayload = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf8');
    await ctrDialog.locator('input[type="file"]').setInputFiles({
      name: 'contrato-assinado-ui.pdf',
      mimeType: 'application/pdf',
      buffer: pdfPayload,
    });
    await ctrDialog.getByLabel(/Declaro que este arquivo corresponde ao contrato assinado/).check();
    await ctrDialog.getByRole('button', { name: 'Salvar contrato assinado' }).click();
    await ctrDialog.waitFor({ state: 'detached' });
    const dlLink = page.getByRole('link', { name: /Baixar contrato-assinado-ui\.pdf/ });
    await dlLink.waitFor();
    const dlHref = await dlLink.getAttribute('href');
    const dlRes = await page.request.get(origin + dlHref);
    assert.equal(dlRes.status(), 200);
    assert.deepEqual(Buffer.from(await dlRes.body()), pdfPayload);

    // E71-R04: menu contextual "Mais ações" fecha com Escape devolvendo foco, fecha fora, e adia/remarca sem F5
    const bandaCard = page.locator('.show-card', { hasText: 'Banda Horizonte' }).first();
    const rowMenu = bandaCard.locator('.row-menu');
    const menuTrigger = rowMenu.locator('summary');
    await menuTrigger.click();
    await rowMenu.locator('xpath=self::*[@open]').waitFor({ state: 'attached' });
    await bandaCard.getByRole('button', { name: 'Editar local' }).focus();
    await page.keyboard.press('Escape');
    await rowMenu.locator('xpath=self::*[@open]').waitFor({ state: 'detached' });
    assert(await menuTrigger.evaluate(el => el === document.activeElement), 'E71-R04: Escape deve devolver foco ao gatilho do menu contextual');

    await menuTrigger.click();
    await rowMenu.locator('xpath=self::*[@open]').waitFor({ state: 'attached' });
    await page.locator('h1').click();
    await rowMenu.locator('xpath=self::*[@open]').waitFor({ state: 'detached' });

    await menuTrigger.click();
    await bandaCard.getByRole('button', { name: 'Adiar apresentação', exact: true }).click();
    const phaseDialog = page.locator('dialog[open]');
    await phaseDialog.getByRole('button', { name: 'Confirmar alteração' }).click();
    await phaseDialog.waitFor({ state: 'detached' });
    await bandaCard.getByText('Adiado', { exact: true }).waitFor();
    await bandaCard.getByRole('button', { name: 'Remarcar', exact: true }).click();
    const reschedDialog = page.locator('dialog[open]');
    await reschedDialog.getByLabel('Nova data comercial').fill('2027-07-18');
    await reschedDialog.getByLabel('Novo horário').fill('22:00');
    await reschedDialog.getByRole('button', { name: 'Confirmar alteração' }).click();
    await reschedDialog.waitFor({ state: 'detached' });
    await bandaCard.getByText('Confirmado', { exact: true }).waitFor();

    await ctx.close();
  } finally { await browser.close(); }
});

test('E7.1 mobile 390/320, externo 1024, S82 Artista indisponibilidade, S90 sem ficha e Artista UX-01-A', { timeout: 100000 }, async () => {
  const browser = await open();
  try {
    // 390px mobile: Agenda, Novo Show e Ficha
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const mob = await mobCtx.newPage();
    await login(mob, 'vendedor');
    await mob.goto(origin + '/agenda');
    await heading(mob, 'Agenda');
    await verifyLayout(mob);
    // Verifica que nenhum botão do .view-switch está recortado fora do viewport
    const switchFits = await mob.evaluate(() => {
      const btns = [...document.querySelectorAll('.view-switch button')];
      return btns.every(b => b.getBoundingClientRect().right <= window.innerWidth + 1);
    });
    assert.equal(switchFits, true, '.view-switch não deve cortar botões em 390px');
    await axe(mob);
    await capture(mob, 'E71-08-agenda-390');

    await mob.goto(origin + '/comercial/novo');
    await heading(mob, 'Novo Show');
    await verifyLayout(mob);
    await axe(mob);
    await capture(mob, 'E71-09-novo-show-390');

    await mob.goto(origin + '/comercial/' + fixtureDeal.packageOpen);
    await heading(mob, 'Festival Horizonte');
    await verifyLayout(mob);
    await axe(mob);
    await capture(mob, 'E71-10-ficha-390');

    // 320px estreito: Agenda e Ficha Comercial sem rolagem horizontal (E71-R04)
    await mob.setViewportSize({ width: 320, height: 680 });
    await mob.goto(origin + '/agenda');
    await heading(mob, 'Agenda');
    await verifyLayout(mob);
    await capture(mob, 'E71-12-mobile-320');
    await mob.goto(origin + '/comercial/' + fixtureDeal.packageOpen);
    await heading(mob, 'Festival Horizonte');
    await verifyLayout(mob);
    await mobCtx.close();

    // E71-R03 na UI: gestao (visão parcial só Sol da Serra) abre pacote misto sem ver Banda Horizonte, valores globais ou links indisponíveis
    const mgrCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mgr = await mgrCtx.newPage();
    await login(mgr, 'gestao');
    await mgr.goto(origin + '/comercial/' + fixtureDeal.packageOpen);
    await heading(mgr, 'Festival Horizonte');
    await mgr.getByText(/Visão parcial do pacote/).waitFor();
    assert.equal(await mgr.getByText('Banda Horizonte').count(), 0);
    assert.equal(await mgr.getByRole('link', { name: /Baixar / }).count(), 0);
    await verifyLayout(mgr);
    await axe(mgr);
    await mgrCtx.close();

    // 1024x640 externo: isolamento visual no Comercial
    const extCtx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
    const ext = await extCtx.newPage();
    await login(ext, 'ext-vendas');
    await ext.goto(origin + '/comercial');
    await heading(ext, 'Comercial');
    await ext.getByText('Encontro das Marés').waitFor();
    assert.equal(await ext.getByText('Noite de Pedra Clara').count(), 0);
    await verifyLayout(ext);
    await axe(ext);
    await capture(ext, 'E71-11-externo-1024');
    await extCtx.close();

    // S82 + S90: Artista registra e remove indisponibilidade na Agenda e NÃO vê botão "Abrir ficha comercial"
    const artCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const art = await artCtx.newPage();
    await login(art, 'artista');
    await art.goto(origin + '/agenda');
    await heading(art, 'Agenda');
    await art.getByRole('button', { name: 'Lista', exact: true }).click();
    await art.getByRole('button', { name: /Noite de Pedra Clara/ }).first().click();
    await art.getByText(/Resumo operacional de agenda/).waitFor();
    assert.equal(await art.getByRole('link', { name: 'Abrir ficha comercial' }).count(), 0);
    await art.getByRole('button', { name: 'Fechar', exact: true }).click();

    await art.getByRole('button', { name: 'Informar indisponibilidade' }).click();
    const uDialog = art.locator('dialog[open]');
    await uDialog.getByLabel('Data indisponível').fill('2027-08-22');
    await uDialog.getByLabel(/Motivo/).fill('Agenda pessoal do artista E71');
    await uDialog.getByRole('button', { name: 'Registrar indisponibilidade' }).click();
    await uDialog.waitFor({ state: 'detached' });
    await art.getByText('Agenda pessoal do artista E71').waitFor();
    art.once('dialog', d => d.accept());
    const unavailCard = art.locator('.unavail-row', { hasText: 'Agenda pessoal do artista E71' }).first();
    await unavailCard.getByRole('button', { name: 'Remover', exact: true }).click();
    await art.getByText(/removida/i).waitFor();
    await artCtx.close();

    // UX-01-A: ADMIN visualiza e edita valor mínimo + rider padrão em Artistas
    const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adm = await admCtx.newPage();
    await login(adm, 'admin');
    await adm.goto(origin + '/artistas/' + artist.nine);
    await heading(adm, 'Sol da Serra');
    await adm.getByText('Referência comercial e rider padrão').waitFor();
    await verifyLayout(adm);
    await axe(adm);
    await capture(adm, 'E71-13-artista-1440');
    await admCtx.close();
  } finally { await browser.close(); }
});


for (const openTeam of [false, true]) test(openTeam
  ? 'V81 · venda, ciência, dois produtores, disputa pela UI e revogação'
  : 'V80 H77-01 · venda pela UI, padrão nominal e exceções independentes', { timeout: 180000 }, async () => {
  const browser = await open();
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const sellerCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const producerCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const adminPage = await adminCtx.newPage();
  const sellerPage = await sellerCtx.newPage();
  const producerPage = await producerCtx.newPage();
  const profile = origin + '/artistas/' + artist.nine;
  const original = {};
  async function setScope(enabled) {
    await adminPage.goto(origin + '/pessoas/' + key(104) + '?equipe=' + workspace.nine + '&funcao=PRODUCER');
    const box = adminPage.getByRole('checkbox', { name: 'Sol da Serra' });
    const previous = await box.isChecked();
    if (previous !== enabled) {
      await box.setChecked(enabled);
      await adminPage.getByRole('button', { name: 'Salvar vínculo' }).click();
      await adminPage.getByText('Vínculo salvo.', { exact: true }).waitFor();
    }
    return previous;
  }
  async function edit(area, key) {
    const production = area === 'production';
    await adminPage.getByRole('button', { name: production ? 'Alterar produção' : 'Alterar financeiro' }).click();
    const select = adminPage.getByLabel(production ? 'Produtor ou equipe responsável' : 'Equipe responsável pelo financeiro');
    const prior = await select.inputValue();
    assert(prior, 'Padrão de teste deve estar definido ou A definir');
    await select.selectOption(key);
    await adminPage.getByRole('button', { name: 'Salvar padrão' }).click();
    await adminPage.getByText('Padrão atualizado para novas apresentações.').waitFor();
    await adminPage.reload();
    await adminPage.getByRole('heading', { name: 'Responsabilidades dos novos shows' }).waitFor();
    return prior;
  }
  try {
    await login(adminPage, 'admin');
    await adminPage.goto(profile);
    original.production = await edit('production', openTeam ? 'team:' + workspace.nine : 'producer:' + workspace.nine + ':' + key(102));
    original.finance = await edit('finance', 'team:' + workspace.nine);
    await capture(adminPage, 'V80-artista-responsabilidades-1440');
    await verifyLayout(adminPage);
    await axe(adminPage);

    if (openTeam) original.scope = await setScope(true);
    await login(sellerPage, 'vendedor');
    await sellerPage.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
    await sellerPage.getByRole('link', { name: '+ Novo Show' }).click();
    await sellerPage.getByLabel('Artista da negociação').selectOption(artist.nine);
    await sellerPage.getByLabel('Cliente contratante *').selectOption(client.seller);
    const title = 'V80 Show natural ' + randomUUID().slice(0, 7);
    await sellerPage.getByLabel('Nome do evento *').fill(title);
    await sellerPage.locator('section[aria-labelledby="card-03"]').getByLabel('Data comercial').first().fill('2027-11-22');
    await sellerPage.locator('section[aria-labelledby="card-03"] input[placeholder="A definir"]').first().fill('20:00');
    await sellerPage.locator('section[aria-labelledby="card-04"]').getByLabel('Valor total (R$)').first().fill('12345,67');
    await sellerPage.getByRole('button', { name: 'Salvar negociação' }).click();
    await sellerPage.waitForURL(/\/comercial\/[0-9a-f-]+/);
    const id = new URL(sellerPage.url()).pathname.split('/').pop();
    await sellerPage.getByRole('button', { name: 'Informar sinal' }).click();
    const sig = sellerPage.locator('dialog[open]');
    await sig.getByLabel(/Sol da Serra/).check();
    await sig.getByLabel('Valor do sinal ocorrido (R$) *').fill('2500,00');
    await sig.getByRole('button', { name: 'Registrar sinal' }).click();
    await sig.waitFor({ state: 'detached' });
    // GET é apenas uma asserção do show criado pela interface; nenhuma atribuição via API.
    const dealResponse = await sellerPage.request.get(origin + '/api/foundation/deals/' + id);
    assert.equal(dealResponse.status(), 200);
    const deal = await dealResponse.json();
    assert.equal(deal.shows.length, 1);
    assert.equal(deal.shows[0].confirmed, true);
    const showId = deal.shows[0].id;

    await login(producerPage, 'segunda');
    if (await producerPage.locator('.context-strip strong').textContent() !== 'Equipe Nine') {
      await producerPage.locator('.account summary').click();
      await producerPage.getByLabel('Ambiente de trabalho').selectOption(workspace.nine);
      await producerPage.getByRole('button', { name: 'Abrir ambiente' }).click();
      await producerPage.locator('.context-strip').getByText('Equipe Nine', { exact: true }).waitFor();
    }
    if (openTeam) {
      const other = await browser.newPage({ viewport: { width: 320, height: 780 } });
      const performer = await browser.newPage();
      await login(other, 'producao');
      await login(performer, 'artista');
      const detailUrl = origin + '/api/foundation/production/' + showId;
      const notice = async page => {
        const response = await page.request.get(origin + '/api/foundation/notifications');
        assert.equal(response.status(), 200);
        return (await response.json()).items.find(n => n.eventKey === 'show.confirmed:' + showId);
      };
      assert.equal((await notice(performer)).resolved, true);
      for (const page of [producerPage, other]) {
        const item = await notice(page);
        assert.equal(item.resolved, false);
        assert.equal(item.href, '/producao?focus=' + showId + '#disponivel-' + showId);
        assert.equal((await page.request.get(detailUrl)).status(), 404);
        await page.goto(origin + '/notificacoes');
        await page.locator('a[href="' + item.href + '"]').first().click();
        await page.locator('#disponivel-' + showId).waitFor();
        await verifyLayout(page);
      }
      await capture(other, 'V81-aberta-320');
      const claim = async page => {
        const response = page.waitForResponse(r => r.url().endsWith('/api/foundation/command') && r.request().postDataJSON().action === 'production.claim');
        await page.locator('#disponivel-' + showId).getByRole('button', { name: 'Assumir produção' }).click();
        return (await response).status();
      };
      const statuses = await Promise.all([claim(producerPage), claim(other)]);
      assert.deepEqual([...statuses].sort(), [200, 409]);
      const winner = statuses[0] === 200 ? producerPage : other;
      const loser = winner === other ? producerPage : other;
      await winner.getByRole('button', { name: 'Adicionar profissional' }).waitFor();
      await loser.getByRole('alert').filter({ hasText: 'situação do show mudou' }).waitFor();
      await capture(winner, 'V81-assumida');
      const assigned = await (await winner.request.get(detailUrl)).json();
      assert.equal(assigned.productionResponsiblePersonId, winner === other ? key(104) : key(102));
      assert.equal(assigned.financeTeamId, workspace.nine);
      assert.equal((await notice(winner)).resolved, true);
      assert.equal((await loser.request.get(detailUrl)).status(), 404);
      await adminPage.goto(origin + '/producao/' + showId);
      await adminPage.getByRole('button', { name: 'Alterar produção' }).click();
      const modal = adminPage.locator('dialog[open]');
      await modal.getByLabel('Produtor ou equipe responsável').selectOption('team:' + workspace.nine);
      await modal.getByRole('button', { name: 'Salvar responsabilidade' }).click();
      await modal.waitFor({ state: 'detached' });
      await other.goto(origin + '/producao');
      await other.locator('#disponivel-' + showId).waitFor();
      await setScope(false);
      assert.equal(await claim(other), 403);
      assert.equal(await notice(other), undefined);
      assert.equal((await other.request.get(detailUrl)).status(), 404);
      await other.reload();
      assert.equal(await other.locator('#disponivel-' + showId).count(), 0);
      await sellerPage.getByRole('link', { name: 'Gerar contrato' }).click();
      await sellerPage.getByLabel('Revisão da minuta').waitFor();
      await capture(sellerPage, 'V81-minuta-390');
      return;
    }
    await producerPage.goto(origin + '/producao/' + showId);
    const prodResponse = await producerPage.request.get(origin + '/api/foundation/production/' + showId);
    assert.equal(prodResponse.status(), 200);
    const detail = await prodResponse.json();
    assert.equal(detail.productionResponsiblePersonId, key(102));
    assert.equal(detail.productionTeamId, workspace.nine);
    assert.equal(detail.financeTeamId, workspace.nine);
    assert.equal(detail.canEditProduction, true);
    await producerPage.getByRole('button', { name: 'Adicionar profissional' }).waitFor();
    await verifyLayout(producerPage);
    await capture(producerPage, 'V80-producao-herdada-390');
    // Alterar apenas o padrão financeiro não altera o show já criado nem a produção padrão.
    await adminPage.goto(profile);
    await edit('finance', 'NONE');
    const unchanged = await producerPage.request.get(origin + '/api/foundation/production/' + showId);
    assert.equal(unchanged.status(), 200);
    assert.equal((await unchanged.json()).financeTeamId, workspace.nine);
    // As exceções do Show também salvam uma responsabilidade por vez, pela UI.
    await adminPage.goto(origin + '/producao/' + showId);
    await adminPage.getByRole('button', { name: 'Alterar financeiro' }).click();
    const financeDialog = adminPage.locator('dialog[open]');
    await financeDialog.getByLabel('Equipe responsável pelo financeiro').selectOption('NONE');
    await financeDialog.getByRole('button', { name: 'Salvar responsabilidade' }).click();
    await financeDialog.waitFor({ state: 'detached' });
    const reassigned = await adminPage.request.get(origin + '/api/foundation/production/' + showId);
    assert.equal(reassigned.status(), 200);
    const reassignedData = await reassigned.json();
    assert.equal(reassignedData.financeMode, 'NONE');
    assert.equal(reassignedData.productionResponsiblePersonId, key(102));
    await adminPage.getByRole('button', { name: 'Alterar produção' }).click();
    const productionDialog = adminPage.locator('dialog[open]');
    await productionDialog.getByLabel('Produtor ou equipe responsável').selectOption('team:' + workspace.nine);
    await productionDialog.getByRole('button', { name: 'Salvar responsabilidade' }).click();
    await productionDialog.waitFor({ state: 'detached' });
    const afterProduction = await adminPage.request.get(origin + '/api/foundation/production/' + showId);
    assert.equal(afterProduction.status(), 200);
    const afterProductionData = await afterProduction.json();
    assert.equal(afterProductionData.productionResponsiblePersonId, null);
    assert.equal(afterProductionData.financeMode, 'NONE');

  } finally {
    // Restaura os padrões iniciais do laboratório sintético pela própria UI.
    try {
      await adminPage.goto(profile);
      if (original.production) await edit('production', original.production);
      if (original.finance) await edit('finance', original.finance);
      if (original.scope !== undefined) await setScope(original.scope);
    } finally { await browser.close(); }
  }
});

test('V81 · pacotes Nine e misto, artista externo vendido pela Nine e venda externa pelo Novo Show', { timeout: 150000 }, async () => {
  const browser = await open();
  try {
    const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const outside = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const manager = await browser.newPage({ viewport: { width: 1024, height: 700 } });
    const seller = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await login(seller, 'vendedor');
    await login(admin, 'admin');
    await login(outside, 'ext-vendas');
    await login(manager, 'externo');

    let profile, previousDeal;
    for (const [page, ids, day] of [
      [seller, [artist.nine, artist.nineSecond], '11'],
      [admin, [artist.nine, artist.external], '12'],
      [admin, [artist.external], '13'],
      [outside, [artist.external], '14'],
      [admin, [artist.external], '15'],
    ]) {
      if (day === '12') {
        await openAdminNav(admin, 'Equipes');
        await admin.getByRole('link', { name: /Equipe Nine/ }).first().click();
        await admin.getByText('Vincular artista cadastrado', { exact: true }).click();
        await admin.locator('select[name=artistId]').selectOption(artist.external);
        await admin.getByRole('button', { name: 'Vincular artista', exact: true }).click();
        await admin.getByRole('link', { name: /Maré Alta/ }).first().click();
        await admin.getByText('Alterar gestão', { exact: true }).click();
        assert.equal(await admin.getByLabel('Equipe gestora').inputValue(), workspace.external);
        profile = admin.url();
        await capture(admin, 'A08-perfil');
      }
      if (day === '15') {
        await admin.goto(profile);
        await admin.getByText('Alterar gestão', { exact: true }).click();
        await admin.getByLabel('Equipe gestora').selectOption(workspace.nine);
        await admin.getByRole('button', { name: 'Salvar gestão' }).click();
        await admin.waitForURL(/cadastro/);
        assert.equal((await manager.request.get(previousDeal)).status(), 200);
      }
      const title = 'Encontro das Marés ' + randomUUID().slice(0, 6);
      await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Comercial', exact: true }).click();
      await page.getByRole('link', { name: '+ Novo Show' }).click();
      await page.getByLabel('Artista da negociação').waitFor();
      assert.equal(await page.getByLabel('Equipe do acordo').isVisible(), false);
      if (page === admin && ids.length > 1) {
        for (const width of [1440, 1024, 390, 320]) {
          await page.setViewportSize({ width, height: 900 });
          await verifyLayout(page);
          await capture(page, 'V81-admin-novo-' + width);
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      await page.getByLabel('Artista da negociação').selectOption(ids[0]);
      if (ids.length > 1) await page.getByLabel('Adicionar outro artista').selectOption(ids[1]);
      await page.getByLabel('Nome do evento *').fill(title);
      await page.getByRole('button', { name: '+ Novo cliente' }).click();
      const modal = page.locator('dialog[open]');
      await modal.getByLabel('Nome ou razão social *').fill('Associação ' + title);
      await modal.getByRole('button', { name: 'Salvar e selecionar cliente' }).click();
      await modal.waitFor({ state: 'detached' });
      assert.equal(await page.getByLabel('Nome do evento *').inputValue(), title);
      if (ids.length > 1) await page.getByLabel(/Valor individual por artista/).check();
      for (const [index, id] of ids.entries()) {
        const timing = page.locator('section[aria-labelledby="card-03"]');
        await timing.getByLabel('Data comercial').nth(index).fill('2028-03-' + day);
        await timing.locator('input[placeholder="A definir"]').nth(index).fill(index ? '22:00' : '20:00');
        await page.locator('section[aria-labelledby="card-04"]').getByLabel('Valor total (R$)').nth(index)
          .fill(id === artist.nine ? '9000,00' : '6000,00');
      }
      await page.getByRole('button', { name: 'Salvar negociação' }).click();
      await page.waitForURL(/\/comercial\/[0-9a-f-]+/);
      const dealUrl = origin + '/api/foundation/deals/' + new URL(page.url()).pathname.split('/').pop();
      await page.getByRole('button', { name: 'Informar sinal' }).click();
      await modal.getByLabel(ids.includes(artist.external) ? /Maré Alta/ : /Banda Horizonte/).check();
      if (ids.length > 1) await modal.getByLabel(/Sol da Serra/).check();
      await modal.getByLabel('Valor do sinal ocorrido (R$) *').fill('1000,00');
      await modal.getByRole('button', { name: 'Registrar sinal' }).click();
      await modal.waitFor({ state: 'detached' });
      const deal = await (await page.request.get(dealUrl)).json();
      assert.equal(deal.commercialOrigin, page === outside ? 'EXTERNAL_TEAM' : 'NINE');
      assert.equal(deal.teamId, page === outside ? workspace.external : workspace.nine);
      assert.equal(deal.shows.length, ids.length);
      assert(deal.shows.every(s => s.confirmed));
      if (page === seller) {
        assert.deepEqual(new Set(deal.shows.map(s => s.artistId)), new Set(ids));
        assert(deal.shows.every(s => s.artistTeamId === workspace.nine));
        assert.equal((await manager.request.get(dealUrl)).status(), 404);
        await verifyLayout(page);
        await capture(page, 'V82-pacote-nine-390');
        continue;
      }
      if (day === '15') {
        assert.equal(deal.shows[0].artistTeamId, workspace.nine);
        assert.equal((await manager.request.get(dealUrl)).status(), 404);
        assert.equal((await manager.request.get(previousDeal)).status(), 200);
        await admin.goto(profile);
        await admin.getByText('Alterar gestão', { exact: true }).click();
        await admin.getByLabel('Equipe gestora').selectOption(workspace.external);
        await admin.getByRole('button', { name: 'Salvar gestão' }).click();
        await admin.waitForURL(/cadastro/);
        continue;
      }
      if (day === '13') previousDeal = dealUrl;
      assert.equal(deal.shows.find(s => s.artistId === artist.external).artistTeamId, workspace.external);
      const partner = await (await manager.request.get(dealUrl)).json();
      assert.deepEqual(partner.shows.map(s => s.artistId), [artist.external]);
      if (ids.length > 1) {
        assert.equal(partner.fullDealVisible, false);
        assert(!JSON.stringify(partner).includes('Sol da Serra'));
      }
      await manager.goto(page.url());
      await verifyLayout(manager);
      await capture(manager, 'V81-gestao-' + day);
      if (day === '13') {
        await page.getByRole('link', { name: 'Gerar contrato' }).click();
        await page.getByLabel('Revisão da minuta').waitFor();
        await page.getByRole('button', { name: '+ Adicionar texto livre' }).click();
        await page.getByLabel('Título da condição').fill('Recepção');
        await page.getByLabel('Texto da condição').fill('Entrada pelo portão azul.');
        await page.getByRole('button', { name: 'Aplicar condição' }).click();
        const popup = page.waitForEvent('popup');
        await page.getByRole('link', { name: 'Completar cadastro' }).click();
        const clientPage = await popup;
        await clientPage.locator('summary').filter({ hasText: /^Documento$/ }).click();
        await clientPage.getByLabel('Tipo de documento').fill('Registro de ensaio');
        await clientPage.getByLabel('Número do documento').fill('FICTICIO-81');
        await clientPage.getByRole('button', { name: 'Salvar alterações' }).click();
        await clientPage.getByText('FICTICIO-81', { exact: false }).first().waitFor();
        await clientPage.close();
        await page.getByRole('button', { name: 'Salvar e atualizar dados' }).click();
        await page.getByText('Rascunho atualizado. Confira a prévia.').waitFor();
        assert.equal(await page.getByText(/Documento do contratante, se aplicável/).count(), 0);
        await page.getByRole('button', { name: 'Emitir versão (PDF)' }).click();
        await page.getByText(/Versão v1 emitida em PDF privado/i).waitFor();
        const href = await page.getByRole('link', { name: 'Baixar PDF', exact: true }).first().getAttribute('href');
        assert(href?.startsWith('/api/foundation/documents/'));
        const pdf = await page.request.get(origin + href);
        assert.equal(pdf.status(), 200);
        // O gerador usa escapes octais nos literais WinAnsi do PDF.
        const text = (await pdf.body()).toString('latin1').replace(/\\([0-7]{3})/g,
          (_, octal) => String.fromCharCode(parseInt(octal, 8)));
        assert.match(text, /FICTICIO-81/);
        assert.match(text, /Entrada pelo portão azul/);
      }
    }
  } finally { await browser.close(); }
});

test('V96.1 C · Gestão agrupado (H94-09), calendário pt-BR (H94-03), CEP local com confirmação (H94-08) e filtros na URL (UX90-08)', { timeout: 90000 }, async () => {
  const browser = await open();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1) Não-admin NÃO vê menu Gestão; Seller vê atalho Minhas comissões no Início (UX90-14)
    await login(page, 'vendedor');
    assert.equal(await page.locator('.nav-group').count(), 0, 'H94-09: Gestão oculto para não-admin');
    await page.getByRole('link', { name: /Minhas comissões/ }).waitFor();

    // 2) Comercial: MonthPicker pt-BR (H94-03) + persistência de filtros na URL (UX90-08)
    await page.goto(origin + '/comercial');
    await page.getByLabel('Buscar').fill('Pedra');
    await page.getByRole('button', { name: 'Mês', exact: true }).click();
    await page.getByRole('dialog', { name: 'Escolher mês' }).waitFor();
    await page.getByRole('button', { name: 'Este mês' }).click();
    await page.waitForFunction(() => window.location.search.includes('q=Pedra') && window.location.search.includes('mes='));
    await page.reload();
    assert.equal(await page.getByLabel('Buscar').inputValue(), 'Pedra');

    // 3) Novo Show: calendário visual pt-BR (H94-03) + endereço/CEP local com conflito explícito (H94-08)
    await page.goto(origin + '/comercial/novo');
    await page.getByLabel('Artista da negociação').selectOption(artist.nine);
    const schedule = page.locator('section[aria-labelledby="card-03"]');
    await schedule.getByRole('button', { name: 'Abrir calendário' }).click();
    const calPop = page.getByRole('dialog', { name: 'Escolher data' });
    await calPop.waitFor();
    await calPop.getByRole('button', { name: 'Hoje' }).click();
    await calPop.waitFor({ state: 'detached' });
    assert.match(await schedule.getByLabel('Data comercial').inputValue(), /^\d{2}\/\d{2}\/\d{4}$/);

    // CEP local no modal + Novo local com proteção contra sobrescrita silenciosa
    await page.getByRole('button', { name: '+ Novo local' }).click();
    const vModal = page.locator('dialog[open]');
    await vModal.getByLabel('CEP ou código postal').fill('01310100');
    await vModal.getByRole('button', { name: 'Buscar CEP' }).click();
    assert.equal(await vModal.getByLabel('Cidade').inputValue(), 'São Paulo');
    assert.equal(await vModal.getByLabel('Estado / região').inputValue(), 'SP');
    // Agora tenta outro CEP -> exige confirmação explícita sem sobrescrever silenciosamente!
    await vModal.getByLabel('CEP ou código postal').fill('30130010');
    await vModal.getByRole('button', { name: 'Buscar CEP' }).click();
    await vModal.getByText('Substituir endereço atual?').waitFor();
    assert.equal(await vModal.getByLabel('Cidade').inputValue(), 'São Paulo');
    await vModal.getByRole('button', { name: 'Substituir endereço' }).click();
    assert.equal(await vModal.getByLabel('Cidade').inputValue(), 'Belo Horizonte');
    assert.equal(await vModal.getByLabel('Estado / região').inputValue(), 'MG');
    page.once('dialog', d => d.accept());
    await vModal.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await vModal.waitFor({ state: 'detached' });

    // 4) ADMIN: menu Gestão agrupado com destaque ativo, Escape e troca direta de contexto (H94-09, UX90-11)
    await login(page, 'admin');
    const navGroup = page.locator('.nav-group');
    await navGroup.locator('summary').click();
    assert.equal(await navGroup.evaluate(el => el.open), true);
    await navGroup.locator('.nav-group-menu a', { hasText: 'Modelos de contrato' }).focus();
    await page.keyboard.press('Escape');
    assert.equal(await navGroup.evaluate(el => el.open), false);
    await openAdminNav(page, 'Modelos de contrato');
    await heading(page, 'Modelos de contrato');
    assert.equal(await page.locator('.nav-group').getAttribute('data-active'), 'true');
    await verifyLayout(page);
    await axe(page);

    // Contexto direto no strip (UX90-11)
    await page.goto(origin + '/agenda');
    await page.getByRole('button', { name: 'Trocar ambiente rapidamente' }).click();
    await page.getByRole('dialog', { name: 'Escolher ambiente de trabalho' }).getByRole('button', { name: 'Equipe Nine' }).click();
    await page.locator('.context-strip strong').getByText('Equipe Nine', { exact: true }).waitFor();
    assert.match(page.url(), /\/agenda$/);
    await page.getByRole('button', { name: 'Trocar ambiente rapidamente' }).click();
    await page.getByRole('dialog', { name: 'Escolher ambiente de trabalho' }).getByRole('button', { name: /Nine Shows/ }).click();
    await page.locator('.context-strip strong').getByText('Nine Shows', { exact: true }).waitFor();
    assert.match(page.url(), /\/agenda$/);

    await ctx.close();
  } finally { await browser.close(); }
});
