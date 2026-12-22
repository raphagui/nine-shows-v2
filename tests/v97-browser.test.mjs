import assert from 'node:assert/strict';
import { test } from 'node:test';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const origin = process.env.E7_ORIGIN;
const target = process.env.E7_HTTP_TEST_TARGET ?? origin;
const password = process.env.E7_FIXTURE_PASSWORD;
const executablePath = process.env.E7_CHROMIUM || undefined;
assert(origin && password, 'Execute com .env.local sintético.');

async function loginUi(page, email) {
  await page.goto(`${target}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await Promise.all([
    page.waitForURL('**/inicio'),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState('networkidle');
}

test('V97 R02 · DatePickerInput bloqueia submit e Enter em data inválida sem persistir valor antigo, com recuperação explícita', async () => {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1) Novo Show (<form noValidate>): preencher data válida, depois editar para 31/02/2027 e tentar Enter + Salvar
    await loginUi(page, 'vendedor@nine.example');
    await page.goto(`${target}/comercial/novo`, { waitUntil: 'networkidle' });

    // Garante ausência de <input type="date"> nativo em /comercial/novo
    assert.equal(await page.locator('input[type="date"]').count(), 0, 'R02: zero input[type=date] em Novo Show');

    // Seleciona artista e cliente + título para que o único impedimento seja a data inválida
    const artistSelect = page.locator('label:has-text("Artista da negociação") select').first();
    const artistValues = await artistSelect.locator('option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));
    assert(artistValues.length > 0, 'Deve haver artista disponível');
    await artistSelect.selectOption(artistValues[0]);

    const clientSelect = page.locator('label:has-text("Cliente contratante") select').first();
    const clientValues = await clientSelect.locator('option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));
    assert(clientValues.length > 0, 'Deve haver cliente disponível');
    await clientSelect.selectOption(clientValues[0]);

    await page.fill('input[placeholder*="Festival"]', 'Show Teste R02 Data Inválida');

    const dateInput = page.locator('input.dp-input').first();
    await dateInput.fill('15/08/2027');
    await dateInput.blur();
    assert.equal(await dateInput.getAttribute('data-iso-value'), '2027-08-15');

    // Digita data inexistente 31/02/2027 sobre uma data previamente válida
    await dateInput.fill('31/02/2027');
    // Pressionar Enter NÃO pode submeter
    await dateInput.press('Enter');
    await page.waitForTimeout(250);
    assert.match(page.url(), /\/comercial\/novo$/, 'R02: Enter em data inválida não submete formulário');
    await page.locator('.dp-error-row[role="alert"]').first().waitFor({ state: 'visible' });
    assert.equal(await dateInput.getAttribute('data-date-invalid'), 'true');

    // Clicar no botão de submit do <form noValidate> NÃO pode submeter nem gravar 15/08/2027
    const submitBtn = page.locator('button[type="submit"]:has-text("Salvar negociação")').first();
    await submitBtn.click();
    await page.waitForTimeout(350);
    assert.match(page.url(), /\/comercial\/novo$/, 'R02: clique em submit com noValidate não grava data antiga');

    // Recuperação explícita via botão "Restaurar (15/08/2027)"
    const restoreBtn = page.locator('.dp-error-row button:has-text("Restaurar")').first();
    await restoreBtn.click();
    assert.equal(await dateInput.inputValue(), '15/08/2027', 'R02: botão Restaurar recupera a data anterior válida');
    assert.equal(await dateInput.getAttribute('data-date-invalid'), null);

    // 2) Modal de Parcelas no detalhe do Deal (onde havia <input type="date"> residual!)
    await page.goto(`${target}/comercial/e7100000-0000-4000-8000-000000000081`, { waitUntil: 'networkidle' });
    const editInstBtn = page.locator('button:has-text("Editar parcelas"), button:has-text("Definir parcelas")').first();
    if (await editInstBtn.isVisible().catch(() => false)) {
      await editInstBtn.click();
      await page.waitForTimeout(200);
      assert.equal(await page.locator('input[type="date"]').count(), 0, 'R02: zero input[type=date] no modal de parcelas');
      const addInst = page.locator('button:has-text("Adicionar parcela")').first();
      if (await addInst.isVisible().catch(() => false)) {
        await addInst.click();
        const modalDate = page.locator('dialog input.dp-input, [role="dialog"] input.dp-input').last();
        await modalDate.fill('31/02/2027');
        await modalDate.blur();
        assert.equal(await modalDate.getAttribute('data-date-invalid'), 'true');
        const saveInst = page.locator('button[form="m-inst"][type="submit"]').first();
        await saveInst.click();
        await page.waitForTimeout(250);
        // Modal deve continuar aberto com alerta visível
        await page.locator('.dp-error-row[role="alert"]').first().waitFor({ state: 'visible' });
      }
    }

    await ctx.close();
  } finally {
    await browser.close();
  }
});

test('V97 R06 + R07 · AddressFields auto-CEP, troca de UF/país limpa dependentes e ContextSwitcher em rota de detalhe', async () => {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1) R06 em /clientes/novo: CEP automático offline (8 dígitos), conflito não destrutivo, troca de UF e troca para exterior
    await loginUi(page, 'vendedor@nine.example');
    await page.goto(`${target}/clientes/novo`, { waitUntil: 'networkidle' });

    const addrDetails = page.locator('details:has(input[name="postalCode"]) > summary').first();
    if (await addrDetails.isVisible().catch(() => false)) {
      await addrDetails.click();
    }

    const cepInput = page.locator('input[name="postalCode"]').first();
    const regionInput = page.locator('input[name="region"]').first();
    const cityInput = page.locator('input[name="city"]').first();
    const streetInput = page.locator('input[name="street"]').first();
    const countryInput = page.locator('input[name="country"]').first();

    // Digitar 8 dígitos de CEP sintético conhecido preenche automaticamente sem clicar no botão!
    await cepInput.fill('01310100');
    assert.equal(await regionInput.inputValue(), 'SP', 'R06: auto-CEP preenche UF SP');
    assert.equal(await cityInput.inputValue(), 'São Paulo', 'R06: auto-CEP preenche cidade São Paulo');
    assert.equal(await streetInput.inputValue(), 'Avenida Paulista', 'R06: auto-CEP preenche logradouro');

    // Digitar outro CEP conhecido sobre endereço já preenchido pede confirmação explícita sem sobrescrever à força
    await cepInput.fill('30130010');
    await page.locator('.addr-cep-conflict').first().waitFor({ state: 'visible' });
    assert.equal(await cityInput.inputValue(), 'São Paulo', 'R06: conflito de CEP não sobrescreve sem confirmação');
    await page.locator('.addr-cep-conflict button:has-text("Substituir endereço")').click();
    assert.equal(await regionInput.inputValue(), 'MG');
    assert.equal(await cityInput.inputValue(), 'Belo Horizonte');

    // Trocar UF de MG para RS limpa cidade anterior (Belo Horizonte) com aviso claro
    await regionInput.fill('RS');
    assert.equal(await cityInput.inputValue(), '', 'R06: trocar UF limpa cidade inconsistente');

    // Trocar país de Brasil para Portugal limpa UF/cidade e permite entrada internacional livre
    await cityInput.fill('Santa Maria');
    await countryInput.fill('Portugal');
    assert.equal(await regionInput.inputValue(), '', 'R06: trocar país limpa UF brasileira anterior');
    assert.equal(await cityInput.inputValue(), '', 'R06: trocar país limpa cidade anterior');
    await regionInput.fill('Lisboa');
    await cityInput.fill('Lisboa');
    assert.equal(await cityInput.inputValue(), 'Lisboa');

    // 2) R07 ContextSwitcher em rota de detalhe: ADMIN abre detalhe Financeiro Nine, troca para Brisa Produções -> vai para /financeiro?contexto=ajustado (sem vazar Nine e sem cair cegamente no /inicio!)
    await loginUi(page, 'admin@nine.example');
    await page.goto(`${target}/financeiro/e7100000-0000-4000-8000-000000000091`, { waitUntil: 'networkidle' });
    const switchBtn = page.locator('button[aria-label="Trocar ambiente rapidamente"]').first();
    await switchBtn.click();
    await Promise.all([
      page.waitForURL('**/financeiro?contexto=ajustado'),
      page.locator('.context-quick-opt:has-text("Brisa Produções")').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await page.locator('p.notice:has-text("O registro anterior não está disponível")').first().waitFor({ state: 'visible' });

    // Restaura contexto global da ADMIN Nine
    await page.locator('button[aria-label="Trocar ambiente rapidamente"]').first().click();
    await page.locator('.context-quick-opt:has-text("Nine Shows · todas as equipes")').click();
    await page.waitForLoadState('networkidle');

    await ctx.close();
  } finally {
    await browser.close();
  }
});

test('V97.1 R09-R14 Browser/Axe · /perfil, /pessoas, /historico, /documentos, /relatos e /equipes em 1440/1024/390/320', async () => {
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    async function assertClean(label) {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert(overflow <= 2, `Overflow horizontal (${label}): ${overflow}px`);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const severe = axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
      assert.equal(
        severe.length,
        0,
        `Axe (${label}) encontrou ${severe.length} violações graves: ${JSON.stringify(severe.map(v => ({ id: v.id, nodes: v.nodes.length })))}`,
      );
    }

    await loginUi(page, 'admin@nine.example');

    const adminRoutes = [
      ['/perfil', 'perfil-1440'],
      ['/pessoas', 'pessoas-1440'],
      ['/historico', 'historico-1440'],
      ['/documentos', 'documentos-1440'],
      ['/relatos', 'relatos-1440'],
      ['/equipes', 'equipes-1440'],
      ['/modelos-contrato', 'modelos-1440'],
    ];
    for (const [route, label] of adminRoutes) {
      await page.goto(`${target}${route}`, { waitUntil: 'networkidle' });
      await assertClean(label);
    }

    // Valida rótulo explícito offline em /relatos?tab=agenda e /perfil
    await page.goto(`${target}/relatos?tab=agenda`, { waitUntil: 'networkidle' });
    await page.locator('h2:has-text("Não conectada · simulação local")').waitFor({ state: 'visible' });
    await assertClean('relatos-agenda-1440');

    // Responsividade 1024, 390 e 320 sem overflow nem violações Axe
    for (const [w, h, tag] of [
      [1024, 768, '1024'],
      [390, 844, '390'],
      [320, 740, '320'],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      for (const route of ['/perfil', '/documentos', '/relatos']) {
        await page.goto(`${target}${route}`, { waitUntil: 'networkidle' });
        await assertClean(`${route.slice(1)}-${tag}`);
      }
    }

    // Usuário não-admin (vendedor) acessa /perfil e /documentos, mas é barrado em /relatos (403 renderizado)
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginUi(page, 'vendedor@nine.example');
    await page.goto(`${target}/perfil`, { waitUntil: 'networkidle' });
    await assertClean('vendedor-perfil-1440');
    await page.goto(`${target}/documentos`, { waitUntil: 'networkidle' });
    await assertClean('vendedor-documentos-1440');
    await page.goto(`${target}/relatos`, { waitUntil: 'networkidle' });
    await page.locator('h1:has-text("Acesso indisponível")').waitFor({ state: 'visible' });

    await ctx.close();
  } finally {
    await browser.close();
  }
});
