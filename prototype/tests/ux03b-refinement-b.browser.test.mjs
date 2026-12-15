import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { desktop, mobile, setup, openOfflineHtml } from './browser-support.mjs';

const require = createRequire(import.meta.url);
const axeSource = require('axe-core').source;

const HO05_URL = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const TECH_URL = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);
const EVIDENCE_DIR = new URL('../../reviews/evidence/ux03b-refinement/', import.meta.url);

let runtime;
before(async () => {
  runtime = await setup();
  await mkdir(EVIDENCE_DIR, { recursive: true });
});
after(async () => runtime?.close());

const activeDialog = (page) => page.getByRole('dialog').last();

async function runAxe(page, label) {
  await page.evaluate(axeSource);
  const res = await page.evaluate(async () =>
    window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    }),
  );
  const serious = res.violations.filter((v) => ['critical', 'serious', 'moderate'].includes(v.impact));
  assert.equal(
    serious.length,
    0,
    `Axe (${label}) encontrou violações: ` +
      serious.map((v) => `${v.id} [${v.impact}]: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`).join(' | '),
  );
}

async function saveShot(page, name, fullPage = false) {
  const target = new URL(name, EVIDENCE_DIR);
  await page.screenshot({ path: target.pathname.replace(/^\/([A-Za-z]:)/, '$1'), fullPage });
}

test('B1 H06/H08 · UI offline: abas segmentadas, setas ↗ vermelha / ↘ verde com rótulos, anotação desfeita discreta e distribuição limpa', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOfflineHtml(page, HO05_URL, '#financeiro');
    await page.locator('.r-segmented-tabs').waitFor();
    const tabStyles = await page.locator('.r-segmented-tabs').evaluate((el) => {
      const cs = getComputedStyle(el);
      const active = el.querySelector('button.active');
      const acs = getComputedStyle(active);
      return {
        bg: cs.backgroundColor,
        activeBg: acs.backgroundColor,
        activeHeight: active.getBoundingClientRect().height,
      };
    });
    assert.ok(tabStyles.activeHeight >= 40, `Alvo de toque da aba deve ser >=40px, foi ${tabStyles.activeHeight}`);
    assert.notEqual(tabStyles.activeBg, 'rgb(212, 244, 119)', 'Aba secundária segmentada não pode usar verde-lima da nav global');

    // Criar pacote misto 20k (Jhow 5k Nine / DJ Alexia 15k Externa)
    await openOfflineHtml(page, HO05_URL, '#novo/2026-12-26');
    const form = page.locator('#new-form');
    const initArtist = form.locator('[data-initial-artist]');
    if (await initArtist.count()) await initArtist.selectOption('Jhow');
    else await form.locator('[name="s0-artist"]').selectOption('Jhow');
    await form.locator('[data-action="open-add-artist"]').click();
    let d = activeDialog(page);
    await d.locator('[name="artist"]').selectOption('DJ Alexia');
    await d.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    await form.locator('[name="clientId"]').selectOption({ index: 1 });
    await form.locator('[name="common-title"]').fill('Festival B1 Setas 20k');
    await form.locator('[name="total"]').fill('20000,00');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    const jhowId = new URL(page.url()).hash.split('/')[1];

    await page.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).click();
    d = activeDialog(page);
    await d.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
    await d.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await d.getByRole('button', { name: 'Vincular contrato' }).click();
    await d.waitFor({ state: 'hidden' });

    await openOfflineHtml(page, HO05_URL, '#financeiro/' + jhowId);
    await page.getByRole('button', { name: 'Definir valores dos Shows', exact: true }).first().click();
    d = activeDialog(page);
    await d.locator('input[name^="value-"]').nth(0).fill('5000,00');
    await d.locator('input[name^="value-"]').nth(1).fill('15000,00');
    await d.getByRole('button', { name: 'Salvar valores', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // Receber R$ 20.000 na Nine -> gera saída vermelha ↗ para Equipe DJ Alexia de R$ 15.000!
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('20000,00');
    await d.locator('input[name="date"]').fill('06/12/2026');
    await d.locator('input[name="destChoice"][value="nine"]').check();
    await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    const transferCard = page.locator('[data-team-transfers]');
    await transferCard.waitFor();
    assert.equal(await transferCard.locator('.r-dir-arrow.is-out').first().innerText(), '↗');
    assert.match(await transferCard.innerText(), /Saída para Equipe DJ Alexia/);
    await transferCard.getByRole('button', { name: 'Registrar saída realizada', exact: true }).waitFor();

    // Registrar parcial de 5k e desfazer anotação para evidenciar histórico compacto + anotação desfeita discreta
    await transferCard.getByRole('button', { name: 'Registrar saída realizada', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('5000,00');
    await d.getByRole('button', { name: 'Registrar repasse', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    await transferCard.locator('[data-transfer]').first().getByRole('button', { name: /Mais ações/ }).click();
    await page.getByRole('menuitem', { name: 'Desfazer anotação' }).click();
    d = activeDialog(page);
    await d.locator('input[name="reason"], textarea[name="reason"]').fill('Registro de teste desfeito');
    await d.locator('input[name="onlyWrongRecord"]').check();
    await d.getByRole('button', { name: 'Desfazer anotação', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    await transferCard.locator('.r-transfer-row.is-voided').waitFor();

    await runAxe(page, 'B1 Segmented tabs & Transfers');
    await saveShot(page, 'b1-segmented-tabs-and-transfers-1440.png');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('B2 H09 · UI offline: Central Taxas de equipes lista isentos, edita diretamente com prévia, aplica fixo/%, parcial e preserva excedente após isenção', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOfflineHtml(page, HO05_URL, '#financeiro/taxas');
    await page.locator('[data-team-fees-panel]').waitFor();

    // 1) Shows externos isentos já aparecem na central com "Editar taxa" direto e 0 pendências abertas!
    const exemptRow = page.locator('[data-team-fee-status="exempt"]').first();
    await exemptRow.waitFor();
    const showId = await exemptRow.getAttribute('data-team-fee-show');
    assert.ok(showId);
    assert.match(await page.locator('[data-team-fees-summary]').innerText(), /Nenhuma pendência em aberto/);
    await exemptRow.getByRole('button', { name: 'Editar taxa', exact: true }).waitFor();

    // 2) Abrir diálogo contextual "Editar taxa": verificar alternância condicional Fixo/Percentual + prévia em tempo real!
    await exemptRow.getByRole('button', { name: 'Editar taxa', exact: true }).click();
    let d = activeDialog(page);
    assert.equal(await d.locator('[data-team-fee-field="fixed"]').isHidden(), true);
    await d.locator('select[name="mode"]').selectOption('fixed');
    assert.equal(await d.locator('[data-team-fee-field="fixed"]').isVisible(), true);
    await d.locator('input[name="amount"]').fill('100,00');
    assert.match(await d.locator('[data-team-fee-preview]').innerText(), /100,00/);
    await saveShot(page, 'b2-taxas-edit-modal-1440.png');
    await d.locator('input[name="reason"], textarea[name="reason"]').fill('Taxa fixa acordada no Show H09');
    await d.getByRole('button', { name: 'Salvar condição do Show', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    const row = page.locator(`[data-team-fee-show="${showId}"]`);
    assert.match(await row.innerText(), /Fixo · R\$\s*100,00/);
    assert.match(await row.innerText(), /A receber/);

    // 3) Registrar recebimento confirmado de R$ 600,00 (acima dos R$ 100) e depois alterar para Isento -> preserva excedente explícito!
    await row.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="amount"]').fill('600,00');
    await d.getByRole('button', { name: 'Registrar recebimento confirmado', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    assert.match(await row.innerText(), /Conferir excedente/);

    await row.getByRole('button', { name: 'Editar taxa', exact: true }).click();
    d = activeDialog(page);
    await d.locator('select[name="mode"]').selectOption('exempt');
    assert.match(await d.locator('[data-team-fee-preview]').innerText(), /excedente\/diferença de R\$\s*600,00/i);
    await d.locator('input[name="reason"], textarea[name="reason"]').fill('Isenção posterior mantendo fato pago');
    await d.getByRole('button', { name: 'Salvar condição do Show', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    assert.match(await row.innerText(), /Conferir excedente/);
    assert.match(await row.innerText(), /600,00/);

    // 4) Filtros: busca, equipe, período, situação
    await page.locator('select[name="teamFeeStatus"]').selectOption('excess');
    assert.equal(await page.locator(`[data-team-fee-show="${showId}"]`).count(), 1);
    await page.locator('select[name="teamFeeStatus"]').selectOption('');

    await runAxe(page, 'B2 Taxas Central');
    await saveShot(page, 'b2-taxas-central-1440.png');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('B3 H10 · UI offline: Comercial externo visível ao gestor externo e ADMIN Nine em contexto externo, com isolamento total em pacote misto', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // 1) Como Guilherme (ADMIN Nine): criar pacote misto 20k (Jhow 5k Nine / DJ Alexia 15k Externa)
    await openOfflineHtml(page, HO05_URL, '#novo/2026-12-27');
    const form = page.locator('#new-form');
    const initArtist = form.locator('[data-initial-artist]');
    if (await initArtist.count()) await initArtist.selectOption('Jhow');
    else await form.locator('[name="s0-artist"]').selectOption('Jhow');
    await form.locator('[data-action="open-add-artist"]').click();
    let d = activeDialog(page);
    await d.locator('[name="artist"]').selectOption('DJ Alexia');
    await d.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await d.waitFor({ state: 'hidden' });
    await form.locator('[name="clientId"]').selectOption({ index: 1 });
    await form.locator('[name="common-title"]').fill('Festival Isolado H10');
    await form.locator('[name="total"]').fill('20000,00');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();
    const jhowId = new URL(page.url()).hash.split('/')[1];
    const alexiaHref = await page.locator('.siblings a', { hasText: 'DJ Alexia' }).getAttribute('href');
    const alexiaId = alexiaHref.split('/')[1];

    await page.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).click();
    d = activeDialog(page);
    await d.getByRole('button', { name: 'Selecionar todas as ativas', exact: true }).click();
    await d.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await d.getByRole('button', { name: 'Vincular contrato' }).click();
    await d.waitFor({ state: 'hidden' });

    await openOfflineHtml(page, HO05_URL, '#financeiro/' + jhowId);
    await page.getByRole('button', { name: 'Definir valores dos Shows', exact: true }).first().click();
    d = activeDialog(page);
    await d.locator('input[name^="value-"]').nth(0).fill('5000,00');
    await d.locator('input[name^="value-"]').nth(1).fill('15000,00');
    await d.getByRole('button', { name: 'Salvar valores', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // 2) Conceder acesso de Gestor a Matheus na Equipe DJ Alexia
    await openOfflineHtml(page, HO05_URL, '#pessoa/matheus');
    await page.getByRole('button', { name: 'Conceder acesso', exact: true }).click();
    d = activeDialog(page);
    await d.locator('input[name="active"]').check();
    await d.locator('input[name="roles"][value="manager"]').check();
    await d.getByRole('button', { name: 'Salvar acesso', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    // 3) Entrar como Matheus (Gestor da Equipe DJ Alexia)
    await openOfflineHtml(page, HO05_URL, '#login');
    await page.locator('#login-account').selectOption('matheus');
    await page.getByRole('button', { name: /Entrar/i }).click();
    await page.getByRole('heading', { level: 1, name: /Olá, Matheus/i }).waitFor();

    // Comercial aparece na navegação, mas + Novo Show NÃO aparece!
    await page.locator('.top-nav a.nav-link', { hasText: 'Comercial' }).click();
    await page.getByRole('heading', { level: 1, name: 'Comercial' }).waitFor();
    assert.equal(await page.getByRole('link', { name: /Novo Show/i }).count(), 0);
    const commText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(commText, /Festival Isolado H10/);
    assert.match(commText, /15\.000,00/);
    assert.doesNotMatch(commText, /Jhow/, 'Lista externa NÃO pode exibir Jhow');
    assert.doesNotMatch(commText, /R\$\s*5\.000,00/, 'Lista externa NÃO pode exibir preço de Jhow');
    assert.doesNotMatch(commText, /20\.000,00/, 'Lista externa NÃO pode exibir total global do pacote misto');
    await runAxe(page, 'B3 Comercial Externo Lista');
    await saveShot(page, 'b3-comercial-externo-1440.png');

    // 4) Abrir ficha própria de DJ Alexia -> vê contratante, local, 15k, riders; edita horário localmente; SEM botões de alterar acordo/cliente!
    await page.locator(`a[href="#show/${alexiaId}"]`).first().click();
    await page.getByRole('heading', { level: 1, name: 'DJ Alexia' }).waitFor();
    const detText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(detText, /15\.000,00/);
    assert.doesNotMatch(detText, /Jhow/);
    assert.doesNotMatch(detText, /R\$\s*5\.000,00/);
    assert.equal(await page.locator('#edit-agreement').count(), 0, 'Externo não edita negociação Nine');
    assert.equal(await page.locator('#edit-client').count(), 0, 'Externo não troca cliente Nine');
    assert.equal(await page.locator('#edit-schedule').count(), 1, 'Externo mantém autonomia local de horário');
    await runAxe(page, 'B3 Comercial Externo Ficha');
    await saveShot(page, 'b3-comercial-externo-ficha-1440.png');

    // 5) URL direta para irmão Nine (#show/<jhowId>) -> Acesso restrito!
    await openOfflineHtml(page, HO05_URL, '#show/' + jhowId);
    await page.getByRole('heading', { level: 1, name: 'Acesso restrito' }).waitFor();

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('B4 H11 · UI offline: alinhamento milimétrico do shell comum nas 9 rotas (1440, 1366, 390, 320) e ações consistentes', async () => {
  const routes = ['#inicio', '#agenda', '#comercial', '#producao', '#financeiro', '#artistas', '#equipes', '#pessoas', '#notificacoes'];
  for (const vp of [
    { name: 'desktop-1440', width: 1440, height: 900 },
    { name: 'notebook-1366', width: 1366, height: 680 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-320', width: 320, height: 640 },
  ]) {
    const context = await runtime.browser.newContext({ viewport: { width: vp.width, height: vp.height }, offline: true, locale: 'pt-BR' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openOfflineHtml(page, HO05_URL, '#inicio');
      await page.locator('main h1').waitFor();
      const rects = [];
      for (const hash of routes) {
        await openOfflineHtml(page, HO05_URL, hash);
        await page.locator('main h1').waitFor();
        const m = await page.evaluate(() => {
          const rect = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
          };
          return {
            brand: rect('.topbar .brand'),
            topbar: rect('.topbar'),
            wrap: rect('#main.wrap'),
            lab: rect('[data-shell-lab]'),
            hasSwitchUser: Boolean(document.querySelector('[data-shell-lab] [data-hash="#login"]')),
            hasReset: Boolean(document.querySelector('[data-shell-lab] [data-action="reset"]')),
            overflowX: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        assert.ok(m.brand && m.topbar && m.wrap && m.lab, `${vp.name} ${hash}: shell completo deve existir`);
        assert.equal(m.hasSwitchUser, true, `${vp.name} ${hash}: Trocar usuário consistente`);
        assert.equal(m.hasReset, true, `${vp.name} ${hash}: Reiniciar demonstração consistente`);
        assert.ok(m.overflowX <= 1, `${vp.name} ${hash}: sem overflow horizontal (foi ${m.overflowX}px)`);
        rects.push({ hash, ...m });
        if (vp.name === 'desktop-1440' && hash === '#agenda') await saveShot(page, 'b4-shell-agenda-1440.png');
        if (vp.name === 'desktop-1440' && hash === '#financeiro') await saveShot(page, 'b4-shell-financeiro-1440.png');
        if (vp.name === 'mobile-390' && hash === '#inicio') await saveShot(page, 'b4-shell-mobile-390.png');
      }
      const base = rects[0];
      for (const cur of rects.slice(1)) {
        assert.ok(Math.abs(cur.brand.x - base.brand.x) <= 2, `${vp.name} ${cur.hash}: brand.x deslocou (${cur.brand.x} vs ${base.brand.x})`);
        assert.ok(Math.abs(cur.wrap.x - base.wrap.x) <= 2, `${vp.name} ${cur.hash}: wrap.x deslocou (${cur.wrap.x} vs ${base.wrap.x})`);
        assert.ok(Math.abs(cur.wrap.w - base.wrap.w) <= 2, `${vp.name} ${cur.hash}: wrap.w mudou (${cur.wrap.w} vs ${base.wrap.w})`);
        assert.ok(Math.abs(cur.lab.x - base.lab.x) <= 2, `${vp.name} ${cur.hash}: lab.x deslocou (${cur.lab.x} vs ${base.lab.x})`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test('B5 H12 · UI offline: hierarquia de avisos (não lida / lida pendente com CTA / lida discreta), marcar todas lidas sem baixar pendência e resolução por fato real', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await openOfflineHtml(page, HO05_URL, '#notificacoes');
    await page.getByRole('heading', { level: 1, name: 'Notificações' }).waitFor();
    await runAxe(page, 'B5 Notificacoes Unread');

    const headerBefore = await page.locator('.sectionhead p.muted').first().innerText();
    const matchBefore = headerBefore.match(/(\d+)\s+não lidas\s+·\s+(\d+)\s+pendências/);
    assert.ok(matchBefore, 'Cabeçalho deve exibir contagem de não lidas e pendências: ' + headerBefore);
    const initialUnread = Number(matchBefore[1]);
    const initialPending = Number(matchBefore[2]);
    assert.ok(initialUnread > 0 && initialPending > 0);
    assert.ok((await page.locator('.ux3-notice.is-unread').count()) > 0);

    // Marcar todas como lidas -> unread vira 0, pendências permanecem IDÊNTICAS!
    await page.getByRole('button', { name: 'Marcar todas como lidas', exact: true }).click();
    const headerAfter = await page.locator('.sectionhead p.muted').first().innerText();
    assert.equal(headerAfter.trim(), `0 não lidas · ${initialPending} pendências`);
    assert.equal(await page.locator('.ux3-notice.is-unread').count(), 0);
    assert.ok((await page.locator('.ux3-notice.is-read.is-pending').count()) > 0);
    assert.ok((await page.locator('.ux3-notice.is-read.is-pending .ux3-notice-cta').count()) > 0, 'Lida pendente mantém ação contextual evidente');
    assert.ok((await page.locator('.ux3-notice.is-read.is-quiet').count()) > 0, 'Lida informativa/resolvida usa superfície discreta');
    await runAxe(page, 'B5 Notificacoes After Read All');
    await saveShot(page, 'b5-notificacoes-lidas-pendentes-1440.png');

    // Resolver um fato real (conferir sinal pendente pelo CTA contextual) e verificar que pendências caem -1!
    const signalNotice = page.locator('.ux3-notice[data-notice-id^="fin-signal:"]').first();
    await signalNotice.locator('.ux3-notice-cta').click();
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).first().click();
    const d = activeDialog(page);
    await d.getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await openOfflineHtml(page, HO05_URL, '#notificacoes');
    const headerResolved = await page.locator('.sectionhead p.muted').first().innerText();
    const matchResolved = headerResolved.match(/(\d+)\s+não lidas\s+·\s+(\d+)\s+pendências/);
    assert.ok(matchResolved);
    assert.equal(Number(matchResolved[2]), initialPending - 1, 'Confirmar sinal real reduz pendências em 1 na central');

    // Verificar isolamento da edição técnica offline (zero vazamento HO05)
    await openOfflineHtml(page, TECH_URL, '#inicio');
    await page.locator('main h1').waitFor();
    const techText = await page.locator('body').innerText();
    assert.doesNotMatch(techText, /DJ Aimi|DJ Alexia|DJ Keevin|Guilherme Duarte|Baile Horizonte/);

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
