/**
 * V97.1 R15 · Script reproduzível de auditoria visual e acessibilidade (Playwright + Axe WCAG 2.1 AA).
 *
 * - Popula jornadas completas via API HTTP real (Financeiro preenchido com Fee/Comissão/Equipe/Despesas/Carreira/Pix/Custódia≠Recebido,
 *   Produção preenchida com entrega + ajuste pós-entrega, Artistas com 2 riders + carreira, Calendário/Madrugada, Auto-CEP/Conflito,
 *   e todas as telas novas V97.1: /perfil, /pessoas, /historico, /documentos, /relatos, /notificacoes com comunicados, /equipes).
 * - Valida 0 violações graves/críticas Axe WCAG 2.1 AA e <= 2px overflow horizontal em 1440, 1024, 390 e 320px.
 * - Salva evidências curadas em `reviews/evidence/v97-1/` + `audit-summary.json`.
 * - Ambiente 100% local e sintético (`assertSynthetic`); nunca conecta serviços externos.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import AxeBuilder from '@axe-core/playwright';
import mariadb from 'mariadb';
import { chromium } from 'playwright';
import { assertSynthetic, dbConfig } from '../src/server/synthetic-db.mjs';
import { artist, client, key, venue, workspace } from './fixture-ids.mjs';

const password = process.env.E7_FIXTURE_PASSWORD;
const executablePath = process.env.E7_CHROMIUM || undefined;
const outDir = process.env.E7_AUDIT_DIR ?? join(process.cwd(), 'reviews/evidence/v97-1');
assert(password, 'Execute com node --env-file=.env.local scripts/v97-visual-audit.mjs');
mkdirSync(outDir, { recursive: true });

const externalOrigin = process.env.E7_AUDIT_URL?.trim() || null;
const port = Number(process.env.E7_AUDIT_PORT ?? 3114);
const origin = externalOrigin ?? `http://127.0.0.1:${port}`;

async function clearLoginWindow() {
  const conn = await mariadb.createConnection(dbConfig());
  try {
    await assertSynthetic(conn);
    await conn.query('DELETE FROM LoginWindow');
  } finally {
    await conn.end();
  }
}

async function startServerIfNeeded() {
  if (externalOrigin) return null;
  const env = { ...process.env, E7_ORIGIN: origin, E7_HTTP_TEST_TARGET: origin };
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    env,
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) break;
    const probe = await fetch(`${origin}/api/foundation/me`).catch(() => null);
    if (probe?.status === 401 && server.exitCode === null) return server;
    await setTimeout(250);
  }
  if (server.exitCode === null) server.kill();
  throw new Error('Servidor Next.js não iniciou para a auditoria visual V97.1.');
}

async function stopServer(server) {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, 'exit');
  }
}

async function apiReq(path, options) {
  return fetch(`${origin}/api/foundation/${path}`, options);
}
async function apiPost(path, payload, cookie) {
  return apiReq(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(payload),
  });
}
async function apiGet(path, cookie) {
  return apiReq(path, { headers: cookie ? { cookie } : {} });
}
async function okJson(promise) {
  const res = await promise;
  const body = await res.json();
  assert.equal(res.status, 200, `API falhou (${res.status}): ${JSON.stringify(body)}`);
  return body;
}
async function apiLogin(email) {
  const res = await apiPost('login', { email, password });
  assert.equal(res.status, 200, `Login falhou para ${email}`);
  return res.headers.get('set-cookie').split(';')[0];
}
const cmd = (cookie, action, payload) => apiPost('command', { action, ...payload }, cookie);

async function populateRichSyntheticShowcase() {
  const admin = await apiLogin('admin@nine.example');
  await okJson(cmd(admin, 'context', { teamId: null }));
  const seller = await apiLogin('vendedor@nine.example');
  await okJson(cmd(seller, 'context', { teamId: workspace.nine }));
  const producer = await apiLogin('segunda@nine.example');
  await okJson(cmd(producer, 'context', { teamId: workspace.nine }));

  const tag = Date.now().toString().slice(-5);

  // Garante dois riders no artista Sol da Serra e regra de carreira 60/40 válida
  await okJson(
    cmd(admin, 'artist.commercial.update', {
      context: null,
      id: artist.nine,
      minimumFee: '5000',
      defaultRiderTitle: 'Rider técnico padrão · Sol da Serra',
      defaultRiderText: 'Palco mínimo 8x6m, PA estéreo, mesa digital 32 canais e 4 monitores.',
      defaultHospitalityRiderTitle: 'Rider de camarim · Sol da Serra',
      defaultHospitalityRiderText: '12 águas sem gás, 8 energéticos, tábua de frios e 2 pizzas grandes (dados sintéticos).',
    }),
  );

  // Regra de carreira 60/40 (Sol da Serra + Cecília/Nine)
  await okJson(
    cmd(admin, 'finance.careerRule.save', {
      context: null,
      artistId: artist.nine,
      effectiveDate: '2026-01-01',
      artistPayeePersonId: key(103),
      defaultFeePercent: '10',
      defaultFeePersonId: key(100),
      defaultCommissionPercent: '10',
      defaultPayerPersonId: key(100),
      defaultHolderPersonId: key(100),
      shares: [
        { personId: key(103), percent: '60' },
        { personId: key(100), percent: '40' },
      ],
      reason: `Auditoria visual V97.1 (${tag})`,
    }),
  );

  // Cria Show completo para demonstração preenchida de Financeiro + Produção
  const createdDeal = await okJson(
    cmd(admin, 'deal.create', {
      context: null,
      teamId: workspace.nine,
      ownerPersonId: key(101),
      clientId: client.seller,
      priceMode: 'INDIVIDUAL',
      terms: `Show completo sintético de auditoria visual V97.1 (${tag}).`,
      installments: [
        { source: 'amount', amount: '5000', dueDate: '2029-06-01' },
        { source: 'amount', amount: '15000', dueDate: '2029-06-20' },
      ],
      shows: [
        {
          artistId: artist.nine,
          title: `Festival Completo V97.1 #${tag}`,
          commercialDate: '2029-06-25',
          clockTime: '22:00',
          overnight: false,
          durationMinutes: 90,
          venueId: venue.common,
          pricingComposition: 'BREAKDOWN',
          fee: '12000',
          logistics: '3000',
        },
        {
          artistId: artist.external,
          title: `Festival Completo V97.1 #${tag}`,
          commercialDate: '2029-06-25',
          clockTime: '23:55',
          overnight: false,
          durationMinutes: 60,
          venueId: venue.common,
          pricingComposition: 'GLOBAL',
          price: '5000',
        },
      ],
    }),
  );
  const d0 = await okJson(apiGet(`deals/${createdDeal.id}`, admin));
  const showId = d0.shows.find(s => s.artistId === artist.nine).id;
  const extShowId = d0.shows.find(s => s.artistId === artist.external).id;

  // Confirma por sinal (R$ 5.000,00) -> gera também item na fila simulada do Google Agenda!
  await okJson(
    cmd(admin, 'evidence.signal.record', {
      context: null,
      dealId: createdDeal.id,
      dealRevision: d0.revision,
      requestId: randomUUID(),
      showIds: [showId, extShowId],
      amount: '5000',
      paidAt: '2029-05-15',
      note: 'Sinal comercial de demonstração visual V97.1',
    }),
  );

  // Atribui Produção e Financeiro Nine + produtora Elisa (e livro externo Brisa na 2ª apresentação)
  const d1 = await okJson(apiGet(`deals/${createdDeal.id}`, admin));
  const s1 = d1.shows.find(s => s.id === showId);
  const s2 = d1.shows.find(s => s.id === extShowId);
  await okJson(
    cmd(admin, 'production.assign', {
      context: null,
      showId,
      showRevision: s1.revision,
      productionMode: 'INTERNAL',
      productionTeamId: workspace.nine,
      productionResponsiblePersonId: key(102),
      financeMode: 'INTERNAL',
      financeTeamId: workspace.nine,
    }),
  );
  await okJson(
    cmd(admin, 'production.assign', {
      context: null,
      showId: extShowId,
      showRevision: s2.revision,
      productionMode: 'EXTERNAL',
      productionTeamId: workspace.external,
      financeMode: 'EXTERNAL',
      financeTeamId: workspace.external,
    }),
  );

  // Lança Equipe (2 profissionais com Pix) + Despesas (2 itens com Pix)
  await okJson(
    cmd(producer, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'TEAM',
      personId: key(150),
      description: 'Técnico de som PA',
      amount: '950',
      destinationType: 'PIX',
      destination: 'alex.monte.som@pix.example',
      destinationProvided: true,
    }),
  );
  await okJson(
    cmd(producer, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'TEAM',
      personQuery: `Marina Luz #${tag}`,
      createPerson: true,
      confirmNewPerson: true,
      description: 'Iluminadora de palco',
      amount: '750',
      destinationType: 'PIX',
      destination: 'marina.luz@pix.example',
      destinationProvided: true,
    }),
  );
  const expHotel = await okJson(
    cmd(producer, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: 'Hospedagem Hotel Central · 3 quartos',
      amount: '680',
      receiverQuery: 'Hotel Central Sintético',
      destinationType: 'PIX',
      destination: 'hotel.central@pix.example',
      destinationProvided: true,
    }),
  );
  const expVan = await okJson(
    cmd(producer, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: 'Translado Van Aeroporto',
      amount: '420',
      receiverQuery: 'Translado Rápido',
      destinationType: 'PIX',
      destination: 'van.translado@pix.example',
      destinationProvided: true,
    }),
  );

  // Produtora entrega a prestação ao Financeiro
  await okJson(
    cmd(producer, 'production.deliver', {
      context: workspace.nine,
      showId,
    }),
  );

  // Ajuste pós-entrega legítimo (R03): adiciona alimentação + remove item duplicado com autoria real (ADMIN vs produtora)
  await okJson(
    cmd(producer, 'production.entry.save', {
      context: workspace.nine,
      showId,
      area: 'producao',
      kind: 'EXPENSE',
      description: 'Alimentação estrada pós-entrega',
      amount: '180',
      receiverId: key(102),
      destinationType: 'PIX',
      destination: 'elisa.nunes@pix.example',
      destinationProvided: true,
    }),
  );
  await okJson(
    cmd(admin, 'production.entry.remove', {
      context: null,
      showId,
      area: 'producao',
      entryId: expVan.id,
      entryRevision: 0,
      note: 'Translado absorvido pelo contratante (remoção pós-entrega R03).',
    }),
  );

  // Financeiro: confere sinal, registra 2º recebimento parcial, registra repasse (Custódia != Recebido!),
  // define Fee 10% + Comissão 10% não-zero, paga 1 profissional integral e 1 pagamento parcial de Fee!
  const fin0 = await okJson(apiGet(`finance/${showId}`, admin));
  const pendingSignal = fin0.signals.find(s => s.checkStatus === 'PENDING');
  if (pendingSignal) {
    await okJson(
      cmd(admin, 'finance.signal.review', {
        context: null,
        showId,
        evidenceId: pendingSignal.id,
        status: 'CONFIRMED',
        date: '2029-05-15',
        book: 'INTERNAL',
        holderIsNineOrg: true,
        note: 'Sinal conferido no extrato sintético.',
      }),
    );
  }
  const rec2 = await okJson(
    cmd(admin, 'finance.receipt.save', {
      context: null,
      showId,
      requestId: randomUUID(),
      kind: 'RECEIPT',
      amount: '4000',
      date: '2029-06-10',
      book: 'INTERNAL',
      holderIsNineOrg: true,
      note: 'Parcela intermediária recebida pela Nine',
    }),
  );
  // Atribui explicitamente recebimentos do pacote às apresentações (sem rateio automático!)
  const finRecs = await okJson(apiGet(`finance/${showId}`, admin));
  for (const r of finRecs.receipts ?? []) {
    if (r.id === rec2.id) {
      await okJson(
        cmd(admin, 'finance.receipt.attribute', {
          context: null,
          showId,
          receiptId: r.id,
          values: { [showId]: '4000' },
          reason: 'Atribuição explícita para Sol da Serra',
        }),
      );
    } else if (r.kind === 'RECEIPT' && r.amountCents === '500000') {
      await okJson(
        cmd(admin, 'finance.receipt.attribute', {
          context: null,
          showId,
          receiptId: r.id,
          values: { [showId]: '3500', [extShowId]: '1500' },
          reason: 'Atribuição explícita do sinal no pacote misto',
        }),
      );
    }
  }
  // Repasse entre livros (R$ 1.500,00) para evidenciar Custódia != Recebido atribuído na mesa e na lista!
  await okJson(
    cmd(admin, 'finance.transfer.save', {
      context: null,
      showId,
      requestId: randomUUID(),
      amount: '1500',
      date: '2029-06-12',
      fromTeamId: workspace.nine,
      toTeamId: workspace.external,
      holderIsNineOrg: true,
      note: 'Repasse de custódia entre equipes (ensaio visual V97.1)',
    }),
  );

  // Configura Fee 10% e Comissão 10% + regra de carreira 60/40
  const fin1 = await okJson(apiGet(`finance/${showId}`, admin));
  await okJson(
    cmd(admin, 'finance.terms.save', {
      context: null,
      showId,
      soldDate: '2029-05-15',
      careerRuleId: fin1.careerRules?.[0]?.id ?? null,
      payerIsNineOrg: true,
      holderIsNineOrg: true,
      feePercent: '10',
      feeIsNineOrg: true,
      commissionPercent: '10',
      commissionPersonId: key(101),
      compositionMode: 'BREAKDOWN',
      baseFee: '12000',
      logisticsBudget: '3000',
      reason: 'Termos preenchidos para auditoria visual V97.1',
    }),
  );

  // Paga integralmente 1 profissional (Alex Monte) e parcialmente o Fee (R$ 600,00 de R$ 1.200,00)
  const [fin2, prod2] = await Promise.all([
    okJson(apiGet(`finance/${showId}`, admin)),
    okJson(apiGet(`production/${showId}`, admin)),
  ]);
  const crewEntry = prod2.entries.find(c => c.kind === 'TEAM');
  if (crewEntry) {
    await okJson(
      cmd(admin, 'production.payment.record', {
        context: null,
        showId,
        entryId: crewEntry.id,
        amount: '950',
        date: '2029-06-15',
        recipientName: 'Alex Monte',
        destinationChoice: 'recorded',
        destinationVersion: crewEntry.paymentDetails?.version ?? null,
        destinationType: 'PIX',
        destination: 'alex.monte.som@pix.example',
        requestId: randomUUID(),
      }),
    );
  }
  const feeObl = fin2.obligations.find(o => o.kind === 'FEE');
  if (feeObl) {
    await okJson(
      cmd(admin, 'finance.obligation.payment.record', {
        context: null,
        showId,
        obligationKey: feeObl.key,
        obligationKind: 'FEE',
        amount: '600',
        date: '2029-06-16',
        ownFeeSettlement: true,
        requestId: randomUUID(),
        note: 'Acerto parcial de Fee Nine Shows',
      }),
    );
  }

  // Emite 1 minuta PDF no deal para popular /documentos
  await okJson(cmd(admin, 'contract.draft.init', { context: null, dealId: createdDeal.id }));
  const cws = await okJson(apiGet(`contracts/${createdDeal.id}`, admin));
  await okJson(
    cmd(admin, 'contract.version.issue', {
      context: null,
      dealId: createdDeal.id,
      revision: cws.draft.revision,
      requestId: randomUUID(),
    }),
  );

  // Garante 1 relato de feedback + 1 comunicado ativo para as capturas de /relatos e /notificacoes
  await okJson(
    cmd(seller, 'feedback.create', {
      context: workspace.nine,
      category: 'SUGGESTION',
      title: `Sugestão visual V97.1 #${tag}`,
      description: 'Painel financeiro ficou claro com Fee e Comissão no topo da mesa.',
      routePath: '/financeiro',
    }),
  );
  const activeAnn = await okJson(
    cmd(admin, 'announcement.publish', {
      context: null,
      title: `Comunicado de ensaio V97.1 #${tag}`,
      body: 'Lembrete do laboratório local: confira os recebimentos antes de fechar o show.',
      targetTeamId: workspace.nine,
      targetRoles: null,
    }),
  );

  // Processa simulação local de Google Agenda para mostrar itens na fila offline
  await okJson(cmd(admin, 'calendar.sync.simulate', { context: null }));

  return { dealId: createdDeal.id, showId, expHotelId: expHotel.id, announcementId: activeAnn.id, tag };
}

async function loginUi(page, email) {
  await page.goto(`${origin}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await Promise.all([
    page.waitForURL('**/inicio'),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState('networkidle');
}

const server = await startServerIfNeeded();
try {
  await clearLoginWindow();
  const seeded = await populateRichSyntheticShowcase();
  await clearLoginWindow();

  const browser = await chromium.launch({ executablePath, headless: true });
  const results = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    async function capture(fileName, label, viewport = { width: 1440, height: 900 }, fullPage = true) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const severe = axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
      await page.screenshot({ path: join(outDir, fileName), fullPage });
      results.push({
        file: fileName,
        label,
        viewport: `${viewport.width}x${viewport.height}`,
        overflowPx: overflow,
        axeSevere: severe.length,
        axeIds: severe.map(v => v.id),
      });
      assert(overflow <= 2, `Overflow em ${label} (${viewport.width}px): ${overflow}px`);
      assert.equal(severe.length, 0, `Axe falhou em ${label}: ${JSON.stringify(severe.map(v => ({ id: v.id, nodes: v.nodes.length })))}`);
    }

    // 1..4 · Financeiro preenchido (1440, 1024, 390, 320)
    await loginUi(page, 'admin@nine.example');
    await page.goto(`${origin}/financeiro/${seeded.showId}`, { waitUntil: 'networkidle' });
    await capture('01-financeiro-preenchido-recebimentos-1440.png', 'Financeiro preenchido · Recebimentos (1440)');

    // Troca para aba Pagamentos (mostrando Fee 10%, Comissão 10%, Equipe/Despesas com Pix, Carreira 60/40!)
    const payTab = page.locator('button[role="tab"]:has-text("Pagamentos"), button:has-text("Pagamentos")').first();
    await payTab.click();
    await page.waitForTimeout(250);
    await capture('02-financeiro-preenchido-pagamentos-1440.png', 'Financeiro preenchido · Pagamentos UX-01-A (1440)');
    await capture('03-financeiro-preenchido-pagamentos-390.png', 'Financeiro preenchido · Pagamentos (390)', { width: 390, height: 844 });
    await capture('18-mobile-320-financeiro.png', 'Financeiro preenchido · Ultra-estreito (320)', { width: 320, height: 740 });
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto(`${origin}/financeiro`, { waitUntil: 'networkidle' });
    await capture('04-financeiro-lista-custodia-1440.png', 'Financeiro lista · Custódia vs Recebido (1440)');

    // 5..6 · Produção preenchida com entrega + ajuste pós-entrega R03 (1440 + 390)
    await page.goto(`${origin}/producao/${seeded.showId}`, { waitUntil: 'networkidle' });
    await capture('05-producao-preenchida-pos-entrega-1440.png', 'Produção preenchida · Pós-entrega R03 (1440)');
    await capture('06-producao-preenchida-390.png', 'Produção preenchida · Mobile (390)', { width: 390, height: 844 });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 7 · Artista com dois riders (Técnico + Camarim) e Carreira UX-01-A
    await page.goto(`${origin}/artistas/${artist.nine}`, { waitUntil: 'networkidle' });
    await capture('07-artista-duplo-rider-carreira-1440.png', 'Artista · Duplo Rider e Carreira (1440)');

    // 8 · Novo Show · Calendário pt-BR + Madrugada D+1 discreta (Vendedor Nine)
    await loginUi(page, 'vendedor@nine.example');
    await page.goto(`${origin}/comercial/novo`, { waitUntil: 'networkidle' });
    const artistSel = page.locator('label:has-text("Artista da negociação") select').first();
    const artistVals = await artistSel.locator('option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));
    if (artistVals.length > 0) await artistSel.selectOption(artistVals[0]);
    const dpInput = page.locator('input.dp-input').first();
    await dpInput.fill('25/07/2027');
    await dpInput.blur();
    const timeInput = page.locator('label:has-text("Horário do show") input, input[placeholder="A definir"]').first();
    if (await timeInput.isVisible().catch(() => false)) {
      await timeInput.fill('01:30');
      await timeInput.blur();
      await page.waitForTimeout(150);
    }
    await capture('08-novo-show-calendario-madrugada-1440.png', 'Novo Show · Calendário e Madrugada D+1 (1440)');

    // 9 · Cliente Novo · Auto-CEP + Conflito + Painel cego S66/S68 (Vendedor Nine)
    await page.goto(`${origin}/clientes/novo`, { waitUntil: 'networkidle' });
    const addrSummary = page.locator('details:has(input[name="postalCode"]) > summary').first();
    if (await addrSummary.isVisible().catch(() => false)) await addrSummary.click();
    await page.locator('input[name="postalCode"]').first().fill('01310100');
    await page.locator('input[name="postalCode"]').first().fill('30130010');
    await page.locator('.addr-cep-conflict').first().waitFor({ state: 'visible' });
    await capture('09-cliente-cep-auto-conflito-1440.png', 'Novo Cliente · Auto-CEP conflito e S66/S68 (1440)');

    // 10 · /perfil (ADMIN · R09 + LA01/LA02/LA08/LA09)
    await loginUi(page, 'admin@nine.example');
    await page.goto(`${origin}/perfil`, { waitUntil: 'networkidle' });
    await capture('10-perfil-acessos-google-offline-1440.png', 'Meu perfil · Sessões, acessos e Google offline (1440)');

    // 11 · /pessoas com filtros + detalhe de pessoa com prévia de acessos (R10)
    await page.goto(`${origin}/pessoas/${key(101)}`, { waitUntil: 'networkidle' });
    await capture('11-pessoas-filtros-previa-1440.png', 'Pessoas · Provisionamento e prévia de acessos (1440)');

    // 12 · /historico com filtros e links de origem (R10)
    await page.goto(`${origin}/historico`, { waitUntil: 'networkidle' });
    await capture('12-historico-filtros-origem-1440.png', 'Histórico · Filtros e rótulos naturais (1440)');

    // 13 · /documentos biblioteca transversal autorizada (R11)
    await page.goto(`${origin}/documentos`, { waitUntil: 'networkidle' });
    await capture('13-documentos-biblioteca-1440.png', 'Documentos · Biblioteca transversal autorizada (1440)');

    // 14 · /relatos (R13 relatos + comunicados + R14 Google Agenda simulado)
    await page.goto(`${origin}/relatos?tab=agenda`, { waitUntil: 'networkidle' });
    await capture('14-relatos-comunicados-agenda-1440.png', 'Relatos · Fila Google Agenda simulada (1440)', { width: 1440, height: 1400 }, false);

    // 15 · /notificacoes com Comunicados separados das ações derivadas (R13)
    await page.goto(`${origin}/notificacoes`, { waitUntil: 'networkidle' });
    await capture('15-notificacoes-comunicados-1440.png', 'Notificações · Comunicados separados de pendências (1440)', { width: 1440, height: 1400 }, false);

    // 16 · /equipes com Organizações participantes e identidade emissora (R09/R12)
    await page.goto(`${origin}/equipes`, { waitUntil: 'networkidle' });
    await capture('16-equipes-organizacoes-emissora-1440.png', 'Equipes · Organizações e identidade emissora (1440)');

    // 17 · Mobile 390px menu Gestão ▾ aberto + verificação 1024px
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${origin}/financeiro/${seeded.showId}`, { waitUntil: 'networkidle' });
    const overflow1024 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(overflow1024 <= 2, `Overflow 1024px no Financeiro: ${overflow1024}px`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/inicio`, { waitUntil: 'networkidle' });
    const gestaoSummary = page.locator('details.nav-group > summary').first();
    await gestaoSummary.waitFor({ state: 'visible' });
    await gestaoSummary.click();
    await page.locator('details.nav-group[open]').first().waitFor({ state: 'visible' });
    await capture('17-mobile-390-gestao-perfil.png', 'Mobile 390 · Menu Gestão completo (390)', { width: 390, height: 844 }, false);

    await ctx.close();
  } finally {
    await browser.close();
  }

  // Retira comunicado de ensaio para não poluir testes subsequentes
  const adminCleanup = await apiLogin('admin@nine.example');
  await cmd(adminCleanup, 'announcement.withdraw', {
    context: null,
    announcementId: seeded.announcementId,
    reason: 'Encerramento da auditoria visual V97.1',
  });

  const summary = {
    executedAt: new Date().toISOString(),
    origin,
    totalViews: results.length,
    totalAxeSevere: results.reduce((acc, r) => acc + r.axeSevere, 0),
    maxOverflowPx: Math.max(...results.map(r => r.overflowPx)),
    views: results,
  };
  writeFileSync(join(outDir, 'audit-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`V97.1 VISUAL AUDIT OK: ${summary.totalViews} telas, ${summary.totalAxeSevere} violações Axe graves, max overflow ${summary.maxOverflowPx}px`);
} finally {
  await stopServer(server);
}
