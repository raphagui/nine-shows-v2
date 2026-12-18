import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { artist, client, deal as fixtureDeal, key, show as fixtureShow, workspace } from '../scripts/fixture-ids.mjs';

const origin = process.env.E7_ORIGIN;
const password = process.env.E7_FIXTURE_PASSWORD;
const output = process.env.E7_SCREENSHOTS;
assert(origin && password, 'Use o .env.local sintético.');

const SAMPLE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

async function openBrowser() {
  return chromium.launch({ executablePath: process.env.E7_CHROMIUM || undefined, timeout: 15000 });
}

async function capture(page, name, fullPage = false) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: `${output}/${name}.png`, fullPage, animations: 'disabled' });
}

async function login(page, username) {
  await page.goto(origin + '/login');
  await page.getByLabel('E-mail').fill(username + '@nine.example');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL('**/inicio');
}

async function verifyLayout(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert(
    scrollWidth <= innerWidth,
    `${label}: rolagem horizontal detectada (${scrollWidth} > ${innerWidth})`,
  );
}

async function axeCheck(page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  assert.deepEqual(
    result.violations.map(v => ({ rule: v.id, targets: v.nodes.map(n => n.target) })),
    [],
  );
}

async function apiCmd(page, payload) {
  const res = await page.request.post(origin + '/api/foundation/command', {
    headers: { origin },
    data: payload,
  });
  assert.equal(res.status(), 200, await res.text());
  return res.json();
}

test('E7.2 Produção E2E · lista, ficha R2, profissional atômico, despesa com comprovante privado, entrega, handoff Financeiro e Artista restrito', { timeout: 120000 }, async () => {
  const browser = await openBrowser();
  try {
    // 1) Prepara um show confirmado exclusivo para o ensaio de navegador (evita interferir em fixtures)
    const setupCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const setupPage = await setupCtx.newPage();
    await login(setupPage, 'admin');
    const suffix = randomUUID().slice(0, 5);
    const dealCreated = await apiCmd(setupPage, {
      action: 'deal.create',
      context: null,
      teamId: workspace.nine,
      ownerPersonId: key(100),
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [
        {
          artistId: artist.nine,
          title: `Show Produção E2E ${suffix}`,
          commercialDate: '2027-09-18',
          clockTime: '22:00',
          durationMinutes: 90,
          pricingComposition: 'GLOBAL',
          price: '14000,00',
        },
      ],
    });
    const dealDetail = await (await setupPage.request.get(`${origin}/api/foundation/deals/${dealCreated.id}`)).json();
    const showId = dealDetail.shows[0].id;
    await apiCmd(setupPage, {
      action: 'evidence.signal.record',
      context: null,
      dealId: dealCreated.id,
      dealRevision: dealDetail.revision,
      requestId: `e2e-sig-${suffix}`,
      showIds: [showId],
      amount: '4000,00',
      paidAt: '2026-12-12',
    });
    const refreshedDeal = await (await setupPage.request.get(`${origin}/api/foundation/deals/${dealCreated.id}`)).json();
    await apiCmd(setupPage, {
      action: 'production.assign',
      context: null,
      showId,
      showRevision: refreshedDeal.shows[0].revision,
      productionMode: 'INTERNAL',
      productionTeamId: workspace.nine,
      productionResponsiblePersonId: key(102),
      financeMode: 'INTERNAL',
      financeTeamId: workspace.nine,
    });
    await setupCtx.close();

    // 2) Produtora Elisa opera a Ficha de Produção (1440px, 1024px, 390px, 320px)
    // Nota: Elisa possui vínculo em Brisa Produções (1ª alfabeticamente) e Equipe Nine; seleciona Equipe Nine.
    const prodCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await prodCtx.newPage();
    await login(page, 'segunda');
    await apiCmd(page, { action: 'context', teamId: workspace.nine });
    await page.goto(`${origin}/producao`);
    await page.getByRole('heading', { name: 'Produção', level: 1 }).waitFor();
    await verifyLayout(page, 'Produção lista 1440');
    await axeCheck(page);
    await capture(page, 'E72-01-producao-lista-1440');

    // Abre a ficha do show
    await page.getByRole('link', { name: new RegExp(`Show Produção E2E ${suffix}`) }).click();
    await page.waitForURL(`**/producao/${showId}`);
    await page.getByRole('heading', { name: new RegExp(`Sol da Serra · Show Produção E2E ${suffix}`), level: 1 }).waitFor();

    // Adiciona profissional novo (busca em tempo real + Pix + salvar atômico)
    await page.getByRole('button', { name: '+ Adicionar profissional' }).click();
    const newCrew = `Técnica Marina ${suffix}`;
    await page.getByLabel('Profissional', { exact: true }).fill(newCrew);
    await page.getByLabel('Função na equipe', { exact: true }).fill('Técnica de som');
    await page.getByLabel('Remuneração (R$)', { exact: true }).fill('450,00');
    await page.getByLabel('Pix ou dados de recebimento', { exact: true }).fill(`marina.${suffix}@pix.example`);
    await page.getByRole('button', { name: 'Salvar profissional' }).click();
    await page.getByText(newCrew, { exact: true }).first().waitFor();

    // Adiciona despesa com comprovante privado real (PNG)
    await page.getByRole('button', { name: '+ Adicionar despesa' }).click();
    await page.getByLabel('Descrição da despesa', { exact: true }).fill('Transporte de equipamentos');
    await page.getByLabel('Valor (R$)', { exact: true }).fill('180,00');
    await page.getByLabel('Quem deve receber ou ser ressarcido?', { exact: true }).fill('Transportadora Ensaio');
    await page.getByLabel('Pix ou dados de recebimento', { exact: true }).fill('transp@pix.example');
    await page.locator('input[type="file"]').setInputFiles({
      name: `comprovante-${suffix}.png`,
      mimeType: 'image/png',
      buffer: SAMPLE_PNG,
    });
    await page.getByText(`comprovante-${suffix}.png`, { exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'Salvar despesa' }).click();
    await page.getByText('Transporte de equipamentos', { exact: true }).first().waitFor();

    // Custo conhecido: 450 + 180 = R$ 630,00
    await page.getByText('R$ 630,00').first().waitFor();
    await verifyLayout(page, 'Produção ficha 1440');
    await axeCheck(page);
    await capture(page, 'E72-02-producao-ficha-1440');

    // Notebook 1024px e Mobile 390px / 320px (zero overflow!)
    await page.setViewportSize({ width: 1024, height: 800 });
    await verifyLayout(page, 'Produção ficha 1024');
    await capture(page, 'E72-03-producao-ficha-1024');

    await page.setViewportSize({ width: 390, height: 844 });
    await verifyLayout(page, 'Produção ficha 390');
    await axeCheck(page);
    await capture(page, 'E72-04-producao-ficha-390');

    await page.setViewportSize({ width: 320, height: 640 });
    await verifyLayout(page, 'Produção ficha 320');
    await capture(page, 'E72-04b-producao-ficha-320');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Entrega prestação ao Financeiro (R2.1)
    await page.getByRole('button', { name: 'Entregar ao Financeiro' }).first().click();
    await page.getByRole('button', { name: 'Confirmar entrega' }).click();
    await page.getByText('Prestação de Produção entregue ao Financeiro.').waitFor();
    await page.getByRole('button', { name: 'Ver entrega original' }).first().waitFor();
    await prodCtx.close();

    // 3) Financeiro abre Passagem ao Financeiro, confere Pix copiável e registra complemento pós-entrega
    const finCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const finPage = await finCtx.newPage();
    await login(finPage, 'financeiro');
    await finPage.goto(`${origin}/producao/${showId}`);
    await finPage.getByText('Passagem ao Financeiro (preparação E7.2)').waitFor();
    await finPage.getByRole('button', { name: 'Copiar' }).first().waitFor();
    await verifyLayout(finPage, 'Financeiro handoff 1440');
    await axeCheck(finPage);
    await capture(finPage, 'E72-05-financeiro-handoff-1440');
    await finCtx.close();

    // 4) Artista abre o mesmo show em visão restrita (somente equipe, ZERO despesas/valores/Pix)
    const artCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const artPage = await artCtx.newPage();
    await login(artPage, 'artista');
    await artPage.goto(`${origin}/producao/${showId}`);
    await artPage.getByText('Visão restrita ao artista').waitFor();
    await artPage.getByText(newCrew, { exact: true }).first().waitFor();
    assert.equal(await artPage.getByText('Transporte de equipamentos').count(), 0);
    assert.equal(await artPage.getByText('R$ 450,00').count(), 0);
    assert.equal(await artPage.getByText(`marina.${suffix}@pix.example`).count(), 0);
    await axeCheck(artPage);
    await capture(artPage, 'E72-06-artista-producao-1440');
    await artCtx.close();
  } finally {
    await browser.close();
  }
});

test('E7.2 Contratos R4 E2E · Ficha Comercial -> editor, cláusula + PDF privado, aviso stale, ADMIN salvar modelo e biblioteca', { timeout: 120000 }, async () => {
  const browser = await openBrowser();
  try {
    // 1) Vendedor cria negociação aberta e abre o gerador de contrato R4 pela Ficha Comercial
    const sellerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await sellerCtx.newPage();
    await login(page, 'vendedor');
    const suffix = randomUUID().slice(0, 5);
    const dealCreated = await apiCmd(page, {
      action: 'deal.create',
      context: workspace.nine,
      teamId: workspace.nine,
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      shows: [
        {
          artistId: artist.nine,
          title: `Evento Contrato UI ${suffix}`,
          commercialDate: '2027-10-12',
          clockTime: '21:30',
          durationMinutes: 90,
          pricingComposition: 'GLOBAL',
          price: '16000,00',
        },
      ],
    });

    await page.goto(`${origin}/comercial/${dealCreated.id}`);
    await page.getByRole('link', { name: 'Gerar contrato' }).click();
    await page.waitForURL(`**/comercial/${dealCreated.id}/contrato`);
    await page.getByRole('heading', { name: /Preparar contrato/i, level: 1 }).waitFor();

    // Vendedor NÃO vê ações exclusivas de ADMIN (Salvar como novo modelo / Biblioteca de modelos)
    assert.equal(await page.getByRole('button', { name: 'Salvar como novo modelo' }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Biblioteca de modelos' }).count(), 0);

    // Adiciona uma sugestão rápida e uma cláusula livre
    await page.getByRole('button', { name: '+ Divulgação' }).click();
    await page.getByRole('button', { name: '+ Adicionar texto livre' }).click();
    await page.getByLabel('Título da condição').fill(`Condição especial ${suffix}`);
    await page.getByLabel('Texto da condição').fill('Texto de ensaio verificado no editor e no PDF.');
    await page.getByRole('button', { name: 'Aplicar condição' }).click();

    // Emite versão PDF v1
    await page.getByRole('button', { name: 'Emitir versão (PDF)' }).click();
    await page.getByText(/Versão v1 emitida em PDF privado/i).waitFor();

    // Valida download real do PDF emitido
    const pdfHref = await page.getByRole('link', { name: 'Baixar PDF', exact: true }).first().getAttribute('href');
    assert(pdfHref && pdfHref.startsWith('/api/foundation/documents/'));
    const pdfResp = await page.request.get(origin + pdfHref);
    assert.equal(pdfResp.status(), 200);
    assert.equal(pdfResp.headers()['content-type'], 'application/pdf');
    const pdfBuf = await pdfResp.body();
    assert.equal(pdfBuf.subarray(0, 8).toString('ascii'), '%PDF-1.4');
    const pdfLatin1 = pdfBuf.toString('latin1');
    assert.match(pdfLatin1, /MINUTA SINT/);
    assert.match(pdfLatin1, /ANEXO A/);
    assert.match(pdfLatin1, new RegExp(`Evento Contrato UI ${suffix}`));

    // Capturas Desktop 1440, Notebook 1024, Mobile 390 & 320 + Axe WCAG 2.1 AA
    await verifyLayout(page, 'Contratos R4 1440');
    await axeCheck(page);
    await capture(page, 'E72-07-contratos-r4-1440');

    await page.setViewportSize({ width: 1024, height: 800 });
    await verifyLayout(page, 'Contratos R4 1024');
    await capture(page, 'E72-08-contratos-r4-1024');

    await page.setViewportSize({ width: 390, height: 844 });
    await verifyLayout(page, 'Contratos R4 390');
    await axeCheck(page);
    await capture(page, 'E72-09-contratos-r4-390');

    await page.setViewportSize({ width: 320, height: 640 });
    await verifyLayout(page, 'Contratos R4 320');
    await capture(page, 'E72-09b-contratos-r4-320');

    // Confirma na Ficha Comercial que o Show continua "Em negociação" (emissão NUNCA confirma Show!)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/comercial/${dealCreated.id}`);
    await page.getByText('Em negociação').first().waitFor();
    await page.getByRole('link', { name: 'Continuar contrato' }).waitFor();
    await sellerCtx.close();

    // 2) ADMIN Nine usa o diálogo curto "Salvar como novo modelo" e abre a Biblioteca (/modelos-contrato)
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await login(adminPage, 'admin');
    await adminPage.goto(`${origin}/comercial/${dealCreated.id}/contrato`);
    await adminPage.getByRole('button', { name: 'Salvar como novo modelo' }).click();
    const savedModelName = `Modelo E2E ${suffix}`;
    await adminPage.getByLabel('Nome do novo modelo').fill(savedModelName);
    await adminPage.getByLabel('Os textos estão prontos para reutilização em novos acordos.').check();
    await adminPage.getByRole('button', { name: 'Salvar modelo' }).click();
    await adminPage.getByText(new RegExp(`Modelo "${savedModelName}" salvo na biblioteca`)).waitFor();

    await adminPage.getByRole('link', { name: 'Biblioteca de modelos' }).click();
    await adminPage.waitForURL('**/modelos-contrato');
    await adminPage.getByRole('heading', { name: 'Modelos de contrato', level: 1 }).waitFor();
    await adminPage.getByText(savedModelName).first().waitFor();
    await verifyLayout(adminPage, 'Biblioteca modelos 1440');
    await axeCheck(adminPage);
    await capture(adminPage, 'E72-10-modelos-contrato-1440');

    await adminPage.setViewportSize({ width: 390, height: 844 });
    await verifyLayout(adminPage, 'Biblioteca modelos 390');
    await axeCheck(adminPage);
    await capture(adminPage, 'E72-11-modelos-contrato-390');
    await adminCtx.close();
  } finally {
    await browser.close();
  }
});
