import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { desktop, mobile, fits, role, setup } from './browser-support.mjs';
import { HO05_STORAGE, ho05Seed } from '../src/ho05-demo.mjs';
import { configureEnvironment, ARTISTS, ROLES } from '../src/domain.mjs';
import { HO05_ARTISTS, HO05_ROLES } from '../src/ho05-demo.mjs';
import { position } from '../src/settlement.mjs';
import { reviewSignal } from '../src/receipts.mjs';
import { agreedQuote, closeAgreed, payAgreed } from '../src/r1-agreement.mjs';

const EVIDENCE_DIR = resolve('../reviews/evidence/ux03b');
const HO05_HTML = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
const TECH_HTML = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);

let runtime;
before(async () => {
  await mkdir(EVIDENCE_DIR, { recursive: true });
  runtime = await setup();
});
after(async () => {
  await runtime?.close();
});

const activeDialog = (page) => page.getByRole('dialog');

async function auditScreen(page, label, shotName = null) {
  await page.locator('html:not([data-saving])').waitFor({ state: 'attached' });
  await fits(page);
  if (shotName) {
    await page.screenshot({ path: join(EVIDENCE_DIR, shotName), fullPage: false, animations: 'disabled' });
  }
  await page.addScriptTag({ content: axe.source });
  const result = await page.evaluate(() =>
    window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    }),
  );
  assert.deepEqual(
    result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    [],
    `WCAG 2.1 AA violation(s) on ${label}`,
  );
}

test('T01–T06 Jornada integrada completa HO05 offline · Login, Início, Equipes sem login, Taxas de equipes, Riders independentes, acesso externo e revogação', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);

  try {
    await page.goto(HO05_HTML.href);
    // 1. Abertura direta HO05 cai no Início adaptado (UX-03B) com + Novo Show
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();
    await page.locator('[data-ux3-new-show]').waitFor();
    await auditScreen(page, 'HO05 Início ADMIN 1440', 'ux03b-home-admin-1440.png');

    // Notebook 1366x680 + mobile 390 + 320 checks on Home
    await page.setViewportSize({ width: 1366, height: 680 });
    await auditScreen(page, 'HO05 Início ADMIN 1366x680', 'ux03b-home-admin-1366.png');
    await page.setViewportSize({ width: 390, height: 844 });
    await auditScreen(page, 'HO05 Início ADMIN 390x844', 'ux03b-home-admin-390.png');
    await page.setViewportSize({ width: 320, height: 740 });
    await auditScreen(page, 'HO05 Início ADMIN 320x740', 'ux03b-home-admin-320.png');
    await page.setViewportSize(desktop.viewport);

    // 2. Login simulado UX-03B (#login): Matheus NÃO aparece ainda (equipe externa sem login inicial!)
    await page.goto(HO05_HTML.href + '#login');
    await page.getByRole('heading', { level: 1, name: /O show começa antes do palco/i }).waitFor();
    const loginOpts = await page.locator('#login-account option').allTextContents();
    assert.ok(loginOpts.some((t) => t.includes('Guilherme Duarte')));
    assert.equal(loginOpts.some((t) => t.includes('Matheus')), false);
    await auditScreen(page, 'UX-03B Login 1440', 'ux03b-login-1440.png');
    await page.setViewportSize({ width: 390, height: 844 });
    await auditScreen(page, 'UX-03B Login 390', 'ux03b-login-390.png');
    await page.setViewportSize(desktop.viewport);

    // Testar recuperação simulada de senha
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
    await activeDialog(page).getByRole('button', { name: 'Simular envio' }).click();
    await page.getByRole('button', { name: /Entrar na demonstração/i }).click();
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();

    // 3. Notificações: lida distinta de resolvida (sem mutar domínio!)
    await page.goto(HO05_HTML.href + '#notificacoes');
    await page.getByRole('heading', { level: 1, name: 'Notificações' }).waitFor();
    const pendingBefore = await page.locator('.ux3-notice .pill.warn', { hasText: 'Pendente' }).count();
    assert.ok(pendingBefore > 0, 'Deve haver pendências canônicas reais na central');
    await page.getByRole('button', { name: 'Marcar todas como lidas' }).click();
    const pendingAfter = await page.locator('.ux3-notice .pill.warn', { hasText: 'Pendente' }).count();
    assert.equal(pendingAfter, pendingBefore, 'Marcar como lida não resolve pendência operacional');
    await auditScreen(page, 'Notificações 1440');

    // 4. Equipes (#equipes): criar equipe externa SEM usuários ativos!
    await page.goto(HO05_HTML.href + '#equipes');
    await page.getByRole('heading', { level: 1, name: 'Equipes' }).waitFor();
    assert.match(await page.locator('main').innerText(), /Sem usuários ativos/);
    await auditScreen(page, 'Equipes 1440', 'ux03b-equipes-1440.png');
    await page.getByRole('button', { name: /Nova equipe/i }).click();
    await activeDialog(page).getByLabel('Nome da equipe').fill('Equipe Litoral Teste');
    await activeDialog(page).getByRole('button', { name: 'Criar equipe' }).click();
    await page.locator('.ux3-teamcard', { hasText: 'Equipe Litoral Teste' }).waitFor();

    // Pessoas (#pessoas)
    await page.goto(HO05_HTML.href + '#pessoas');
    await page.getByRole('heading', { level: 1, name: 'Pessoas e vínculos' }).waitFor();
    await auditScreen(page, 'Pessoas 1440', 'ux03b-pessoas-1440.png');

    // 5. Financeiro Nine: duas abas (Fechamentos | Taxas de equipes) -> H09 lista Shows externos isentos com 0 pendências e "Em aberto" vazio!
    await page.goto(HO05_HTML.href + '#financeiro');
    await page.getByRole('tab', { name: 'Fechamentos' }).waitFor();
    await page.getByRole('tab', { name: /Taxas de equipes/ }).click();
    await page.locator('[data-team-fees-panel]').waitFor();
    assert.match(await page.locator('[data-team-fees-summary]').innerText(), /Nenhuma pendência em aberto/);
    await page.locator('select[name="teamFeeStatus"]').selectOption('open');
    await page.locator('[data-team-fees-empty]').waitFor();
    assert.match(await page.locator('[data-team-fees-empty]').innerText(), /Nenhuma taxa em aberto/);
    await page.locator('select[name="teamFeeStatus"]').selectOption('');
    await auditScreen(page, 'Financeiro Nine · Taxas inicial H09 1440', 'ux03b-finance-taxas-empty-1440.png');

    // 6. Artistas -> DJ Alexia: conferir Riders independentes + configurar Taxa Nine Shows (5% sobre cachê original) para NOVOS Shows
    await page.goto(HO05_HTML.href + '#artistas/1');
    await page.getByRole('heading', { level: 1, name: 'DJ Alexia' }).waitFor();
    assert.match(await page.locator('main').innerText(), /Rider técnico padrão/);
    assert.match(await page.locator('main').innerText(), /Rider de camarim padrão/);
    assert.match(await page.locator('main').innerText(), /Isento \(padrão inicial\)/);
    await auditScreen(page, 'Artista DJ Alexia · Riders e Taxa 1440', 'ux03b-riders-artist-1440.png');

    await page.getByRole('button', { name: 'Configurar taxa' }).click();
    await activeDialog(page).locator('select[name="mode"]').selectOption('percent');
    await activeDialog(page).locator('input[name="percent"]').fill('5');
    await activeDialog(page).locator('input[name="effective"]').fill('2026-12-01');
    await activeDialog(page).getByRole('button', { name: 'Salvar' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    assert.match(await page.locator('main').innerText(), /5% sobre cachê original/);

    // Show passado (Festival Costa Fictícia) NÃO virou cobrável retroativamente!
    await page.goto(HO05_HTML.href + '#financeiro/taxas');
    await page.locator('select[name="teamFeeStatus"]').selectOption('open');
    await page.locator('[data-team-fees-empty]').waitFor();
    await page.locator('select[name="teamFeeStatus"]').selectOption('');

    // 7. Criar NOVO SHOW para DJ Alexia partindo do botão + Novo Show no Início (Harmonia/R5.2 real!),
    // com cachê R$ 8.000 + logística R$ 2.000 e personalizando rider de camarim sem alterar o técnico!
    await page.goto(HO05_HTML.href + '#inicio');
    await page.locator('[data-ux3-new-show]').click();
    await page.locator('#new-form').waitFor();
    const newForm = page.locator('#new-form');
    const initialArtist = newForm.locator('[data-initial-artist]');
    if (await initialArtist.count()) await initialArtist.selectOption('DJ Alexia');
    else await newForm.locator('[name="s0-artist"]').selectOption('DJ Alexia');
    await newForm.locator('[name="common-title"]').fill('Noite Litoral Taxa');
    await newForm.locator('[name="common-date"]').fill('20/12/2026');
    await newForm.locator('[name="clientId"]').selectOption({ index: 1 });
    await page.locator('[name="s0-pricingType"]').selectOption('breakdown');
    await page.locator('[name="s0-fee"]').fill('8000,00');
    await page.locator('[name="s0-logistics"]').fill('2000,00');

    // Personalizar rider de camarim independentemente do rider técnico
    await page.locator('[data-action="open-camarim-rider"]').click();
    await activeDialog(page).getByLabel('Origem do rider de camarim').selectOption('Personalizado neste acordo');
    await activeDialog(page).getByLabel('Referência do rider de camarim').fill('Camarim personalizado Noite Litoral · água e frutas');
    await activeDialog(page).getByRole('button', { name: 'Aplicar' }).click();

    await page.locator('.save-options summary').click();
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    await page.getByRole('heading', { level: 1, name: 'DJ Alexia' }).waitFor();
    const newShowId = new URL(page.url()).hash.split('/')[1];
    assert.ok(newShowId);

    // Confirmar comercialmente por contrato sintético
    await activeDialog(page).getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await activeDialog(page).getByRole('button', { name: 'Vincular contrato' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });

    // 8. Conferir aba Taxas de equipes no Financeiro Nine:
    // 5% SOMENTE sobre cachê R$ 8.000 = R$ 400,00 (logística de R$ 2.000 protegida!)
    await page.goto(HO05_HTML.href + '#financeiro/taxas');
    const feeRow = page.locator(`[data-team-fee-show="${newShowId}"]`);
    await feeRow.waitFor();
    const feeRowText = await feeRow.innerText();
    assert.match(feeRowText, /400,00/);
    assert.doesNotMatch(feeRowText, /500,00/);
    await auditScreen(page, 'Financeiro Nine · Taxas pendente 1440', 'ux03b-finance-taxas-pending-1440.png');
    await page.setViewportSize({ width: 1024, height: 900 });
    await auditScreen(page, 'Financeiro Nine · Taxas pendente 1024', 'ux03b-finance-taxas-pending-1024.png');
    await page.setViewportSize(desktop.viewport);

    // 9. Conceder acesso externo a Matheus Alves na Equipe DJ Alexia (mesmo cadastro, mesmos Shows!)
    await page.goto(HO05_HTML.href + '#pessoa/matheus');
    await page.getByRole('heading', { level: 1, name: 'Matheus Alves' }).waitFor();
    await page.getByRole('button', { name: 'Conceder acesso' }).click();
    await activeDialog(page).getByLabel('Acesso ativo ao sistema').check();
    await activeDialog(page).getByLabel('Gestor').check();
    await activeDialog(page).getByLabel('Produção').check();
    await activeDialog(page).getByLabel('Financeiro').check();
    await activeDialog(page).getByRole('button', { name: 'Salvar acesso' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    assert.match(await page.locator('main').innerText(), /Acesso ativo/);

    // 10. Entrar como Matheus Alves pelo Login simulado UX-03B!
    await page.goto(HO05_HTML.href + '#login');
    await page.locator('#login-account').selectOption('matheus');
    await page.getByRole('button', { name: /Entrar na demonstração/i }).click();
    await page.getByRole('heading', { level: 1, name: /Olá, Matheus/i }).waitFor();
    // Matheus NÃO vê + Novo Show (venda externa) nem DJ Aimi!
    assert.equal(await page.locator('[data-ux3-new-show]').count(), 0);
    assert.doesNotMatch(await page.locator('main').innerText(), /Baile Horizonte/);
    // Matheus NÃO pode editar Taxa Nine Shows no cadastro da DJ Alexia
    await page.goto(HO05_HTML.href + '#artistas/1');
    await page.getByRole('heading', { level: 1, name: 'DJ Alexia' }).waitFor();
    assert.equal(await page.locator('[data-section="external-fee"]').count(), 0);

    // 11. Matheus abre Produção do mesmo Show -> vê Riders independentes (Técnico padrão + Camarim personalizado)!
    await page.goto(HO05_HTML.href + '#producao/' + newShowId);
    await page.locator('[data-production-riders]').waitFor();
    await page.locator('[data-production-riders]').scrollIntoViewIfNeeded();
    const ridersText = await page.locator('[data-production-riders]').innerText();
    assert.match(ridersText, /Shure SLXD2/i);
    assert.match(ridersText, /Camarim personalizado Noite Litoral/);
    await auditScreen(page, 'Produção · Riders independentes 1440', 'ux03b-riders-production-1440.png');

    // 12. Matheus abre Financeiro externo do Show -> Pagamentos -> vê "Taxa Nine Shows" (R$ 400) e informa R$ 200 parcial!
    await page.goto(HO05_HTML.href + '#financeiro/' + newShowId);
    await page.locator('[data-action="finance-tab"][data-tab="payments"]').first().click();
    const extFeeLine = page.locator(`tr.line[data-entry="team-fee:${newShowId}"]`);
    await extFeeLine.waitFor();
    await extFeeLine.scrollIntoViewIfNeeded();
    assert.match(await extFeeLine.innerText(), /Taxa Nine Shows/);
    assert.match(await extFeeLine.innerText(), /400,00/);
    await auditScreen(page, 'Financeiro externo · Taxa Nine Shows 1440', 'ux03b-external-finance-fee-1440.png');

    await extFeeLine.getByRole('button', { name: 'Informar pagamento' }).click();
    await activeDialog(page).getByLabel('Valor pago (R$)').fill('200,00');
    await activeDialog(page).getByRole('button', { name: 'Informar pagamento ocorrido' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    assert.match(await extFeeLine.innerText(), /aguarda conferência/i);

    // 13. Voltar como Guilherme Duarte (Nine) -> Taxas de equipes -> Conferir R$ 200 (SEM duplicar!) + Registrar R$ 200 restante
    await page.goto(HO05_HTML.href + '#login');
    await page.locator('#login-account').selectOption('admin');
    await page.getByRole('button', { name: /Entrar na demonstração/i }).click();
    await page.goto(HO05_HTML.href + '#financeiro/taxas');
    const rowNine = page.locator(`[data-team-fee-show="${newShowId}"]`);
    await rowNine.getByRole('button', { name: 'Conferir recebimento' }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar recebimento' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    assert.match(await rowNine.innerText(), /Recebido: R\$\s*200,00/);
    assert.match(await rowNine.innerText(), /Saldo: R\$\s*200,00/);

    await rowNine.getByRole('button', { name: 'Registrar recebimento' }).click();
    await activeDialog(page).getByRole('button', { name: 'Registrar recebimento confirmado' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    assert.match(await rowNine.innerText(), /Recebido: R\$\s*400,00/);
    assert.match(await rowNine.innerText(), /Saldo: R\$\s*0,00/);

    // 14. Revogar acesso de Matheus -> desaparece imediatamente do Login e fatos permanecem!
    await page.goto(HO05_HTML.href + '#pessoa/matheus');
    await page.getByRole('button', { name: 'Gerenciar acesso' }).click();
    await activeDialog(page).getByLabel('Acesso ativo ao sistema').uncheck();
    await activeDialog(page).getByRole('button', { name: 'Salvar acesso' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    await page.goto(HO05_HTML.href + '#login');
    const optsAfterRevoke = await page.locator('#login-account option').allTextContents();
    assert.equal(optsAfterRevoke.some((t) => t.includes('Matheus')), false);

    assert.deepEqual(errors, [], 'Zero pageerrors na jornada integrada');
  } finally {
    await context.close();
  }
});

test('T06 · Upgrade real HO05 v3 (0cb8ccd1) -> v4 sem reset preservando Show aberto, fechado e pagamentos', async () => {
  const prevRoles = { ...ROLES };
  const prevArtists = [...ARTISTS];
  configureEnvironment({ roles: HO05_ROLES, artists: HO05_ARTISTS });
  let v3State;
  try {
    v3State = ho05Seed();
    // Fechar legitimamente o Show do Keevin (R$ 1.000,01 50/50) ainda na versão v3!
    const kId = 'ho05-keevin-centavos';
    reviewSignal(v3State, kId, 'bruno', {
      signalId: 'ho05-sig-keevin',
      status: 'confirmed',
      book: 'internal',
      holder: 'nine-organization',
    });
    const kPos = position(v3State, kId);
    for (const rMeta of kPos.rows) {
      const cur = position(v3State, kId);
      const row = cur.rows.find((r) => r.line === rMeta.line);
      payAgreed(v3State, kId, 'bruno', {
        line: row.line,
        quote: agreedQuote(cur, row),
        date: '2026-12-01',
        requestId: 'v3-pay-' + row.line,
      });
    }
    closeAgreed(v3State, kId, 'bruno');
    const keevinShow = v3State.deals.find((d) => d.id === 'ho05-deal-keevin').shows[0];
    assert.equal(keevinShow.closures.length, 1);
    const v3CloseId = keevinShow.closures[0].id;
    // Simular estado salvo exatamente na versão v3 anterior (sem teams, people, org-team-alexia, externalFeeMode)
    v3State.ho05SchemaVersion = 3;
    delete v3State.teams;
    delete v3State.people;
    delete v3State.accessLog;
    delete v3State.receivers['org-team-alexia'];
    delete v3State.artistProfiles['DJ Alexia'][0].teamId;
    delete v3State.artistProfiles['DJ Alexia'][0].externalFeeMode;
    v3State.__expectedCloseId = v3CloseId;
  } finally {
    configureEnvironment({ roles: prevRoles, artists: prevArtists });
  }

  const context = await runtime.browser.newContext({ ...desktop, offline: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(HO05_HTML.href);
    await page.evaluate(
      ({ stateKey, data }) => {
        localStorage.clear();
        localStorage.setItem(stateKey, JSON.stringify(data));
      },
      { stateKey: HO05_STORAGE.stateKey, data: v3State },
    );
    await page.reload();
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();

    const upgraded = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), HO05_STORAGE.stateKey);
    const backup = await page.evaluate((k) => localStorage.getItem(k), HO05_STORAGE.backupKey);
    assert.equal(upgraded.ho05SchemaVersion, 4);
    assert.ok(backup, 'Backup pré-upgrade deve ser preservado');
    assert.ok(upgraded.teams.some((t) => t.id === 'team-alexia'));
    assert.equal(upgraded.people.find((p) => p.id === 'matheus').links[0].active, false);
    assert.equal(upgraded.artistProfiles['DJ Alexia'].at(-1).externalFeeMode, 'exempt');

    // Fechamento v3 do Keevin preservado intacto sem reset!
    const keevinUp = upgraded.deals.find((d) => d.id === 'ho05-deal-keevin').shows[0];
    assert.equal(keevinUp.closures.length, 1);
    assert.equal(keevinUp.closures[0].id, v3State.__expectedCloseId);
    assert.equal(keevinUp.financialReview ?? null, null);
    await page.goto(HO05_HTML.href + '#financeiro/ho05-keevin-centavos');
    await page.getByText('Fechado', { exact: true }).first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('T04/T06 · Edição técnica offline sem vazamento HO05 com Login, Início e Equipes operacionais', async () => {
  const html = await readFile(TECH_HTML, 'utf8');
  for (const token of ['DJ Aimi', 'DJ Alexia', 'DJ Keevin', 'Guilherme Duarte', 'Bruno Cardoso', 'Matheus Alves']) {
    assert.equal(html.includes(token), false, `Token HO05 vazado no HTML técnico: ${token}`);
  }
  const context = await runtime.browser.newContext({ ...desktop, offline: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(TECH_HTML.href + '#inicio');
    await page.getByRole('heading', { level: 1, name: /Olá,/i }).waitFor();
    await auditScreen(page, 'Tech Início 1440');
    await page.goto(TECH_HTML.href + '#equipes');
    await page.getByRole('heading', { level: 1, name: 'Equipes' }).waitFor();
    // Equipe de controle não-participante (team-cedro) NÃO aparece nem para ADMIN Nine!
    assert.doesNotMatch(await page.locator('main').innerText(), /Equipe Cedro/);
    await auditScreen(page, 'Tech Equipes 1440');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('T02/T01/T06 · Venda conjunta R$ 30.000 entre 3 equipes na UI (Nine 5k / Alexia 10k / Litoral C 15k), repasses parciais e isolamento', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);

  try {
    await page.goto(HO05_HTML.href);
    await page.getByRole('heading', { level: 1, name: /Olá, Guilherme/i }).waitFor();

    // 1. Criar 3ª equipe (Equipe Litoral C) operando SEM usuários externos
    await page.goto(HO05_HTML.href + '#equipes');
    await page.getByRole('button', { name: /Nova equipe/i }).click();
    await activeDialog(page).getByLabel('Nome da equipe').fill('Equipe Litoral C');
    await activeDialog(page).getByRole('button', { name: 'Criar equipe' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });
    await page.locator('.ux3-teamcard', { hasText: 'Equipe Litoral C' }).waitFor();

    // 2. Transferir gestão de DJ Keevin (#artistas/3) para Equipe Litoral C via fluxo canônico R15 (financeiro e produção externos)
    await page.goto(HO05_HTML.href + '#artistas/3');
    await page.getByRole('heading', { level: 1, name: 'DJ Keevin' }).waitFor();
    await page.locator('[data-section="transfer-team"]').click();
    const transferDlg = activeDialog(page);
    await transferDlg.locator('select[name="toTeamId"]').selectOption({ label: 'Equipe Litoral C' });
    await transferDlg.locator('select[name="production"]').selectOption('external');
    await transferDlg.locator('select[name="finance"]').selectOption('external');
    await transferDlg.locator('input[name="reason"]').fill('Setup T02 venda conjunta entre 3 equipes');
    await transferDlg.getByRole('button', { name: 'Salvar' }).click();
    await transferDlg.waitFor({ state: 'detached' });
    assert.match(await page.locator('main').innerText(), /Equipe Litoral C/);

    // 3. Criar venda conjunta R$ 30.000 entre 3 equipes (Jhow 5k Nine + DJ Alexia 10k + DJ Keevin 15k)
    await page.goto(HO05_HTML.href + '#novo/2026-12-26');
    const form = page.locator('#new-form');
    const initArtist = form.locator('[data-initial-artist]');
    if (await initArtist.count()) await initArtist.selectOption('Jhow');
    else await form.locator('[name="s0-artist"]').selectOption('Jhow');

    // Adicionar 2º artista: DJ Alexia
    await form.locator('[data-action="open-add-artist"]').click();
    let addDlg = activeDialog(page);
    await addDlg.locator('[name="artist"]').selectOption('DJ Alexia');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'detached' });

    // Adicionar 3º artista: DJ Keevin
    await form.locator('[data-action="open-add-artist"]').click();
    addDlg = activeDialog(page);
    await addDlg.locator('[name="artist"]').selectOption('DJ Keevin');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'detached' });

    await form.locator('[name="common-title"]').fill('Festival 3 Equipes 30k');
    await form.locator('[name="clientId"]').selectOption({ index: 1 });
    await form.getByLabel('Por apresentação', { exact: true }).click();
    await form.locator('[name="s0-price"]').fill('5000,00');
    await form.locator('[name="s1-price"]').fill('10000,00');
    await form.locator('[name="s2-price"]').fill('15000,00');

    await page.locator('.save-options summary').click();
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    await page.getByRole('heading', { level: 1, name: 'Jhow' }).waitFor();
    const jhow3Id = new URL(page.url()).hash.split('/')[1];
    assert.ok(jhow3Id);

    await activeDialog(page).getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await activeDialog(page).getByRole('button', { name: 'Vincular contrato' }).click();
    await activeDialog(page).waitFor({ state: 'detached' });

    // 4. Registrar recebimento integral R$ 30.000 na Nine Shows e verificar repasses segregados para as 2 equipes externas
    await page.goto(HO05_HTML.href + '#financeiro/' + jhow3Id);
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    let dlg = activeDialog(page);
    await dlg.locator('input[name="amount"]').fill('30000,00');
    await dlg.locator('input[name="date"]').fill('18/12/2026');
    await dlg.locator('input[name="destChoice"][value="nine"]').check();
    await dlg.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
    await dlg.waitFor({ state: 'detached' });

    const transferCard = page.locator('[data-team-transfers]');
    await transferCard.waitFor();
    const initialTransfersText = (await transferCard.innerText()).replace(/\s+/g, ' ');
    assert.match(initialTransfersText, /Saída para Equipe DJ Alexia.*10\.000,00/);
    assert.match(initialTransfersText, /Saída para Equipe Litoral C.*15\.000,00/);

    // 5. Repasse parcial R$ 4.000 para Equipe DJ Alexia (B1 H06/H08: linha por contraparte/sentido + ação explícita)
    await transferCard.locator('[data-transfer-obligation]', { hasText: 'Equipe DJ Alexia' }).getByRole('button', { name: 'Registrar saída realizada', exact: true }).click();
    dlg = activeDialog(page);
    await dlg.locator('input[name="amount"]').fill('4000,00');
    await dlg.getByRole('button', { name: 'Registrar repasse', exact: true }).click();
    await dlg.waitFor({ state: 'detached' });

    // 6. Repasse parcial R$ 6.000 para Equipe Litoral C
    await transferCard.locator('[data-transfer-obligation]', { hasText: 'Equipe Litoral C' }).getByRole('button', { name: 'Registrar saída realizada', exact: true }).click();
    dlg = activeDialog(page);
    await dlg.locator('input[name="amount"]').fill('6000,00');
    await dlg.getByRole('button', { name: 'Registrar repasse', exact: true }).click();
    await dlg.waitFor({ state: 'detached' });

    const updatedTransfersText = (await transferCard.innerText()).replace(/\s+/g, ' ');
    assert.match(updatedTransfersText, /Saída para Equipe DJ Alexia.*Saldo: R\$\s*6\.000,00/);
    assert.match(updatedTransfersText, /Saída para Equipe Litoral C.*Saldo: R\$\s*9\.000,00/);
    // Valor comercial do acordo segue R$ 30.000,00 sem duplicação!
    const receiptSummary = await page.locator('.r2-receipt-summary').innerText();
    assert.match(receiptSummary, /30\.000,00/);
    await auditScreen(page, 'Financeiro 3 equipes R$ 30k · Repasses parciais 1440', 'ux03b-3team-transfers-1440.png');

    // 7. Isolamento comercial de vendedor (Peterson não vê negociações de outros vendedores no Comercial)
    await page.goto(HO05_HTML.href + '#login');
    await page.locator('#login-account').selectOption('peterson');
    await page.getByRole('button', { name: /Entrar na demonstração/i }).click();
    await page.getByRole('heading', { level: 1, name: /Olá, Peterson/i }).waitFor();
    await page.goto(HO05_HTML.href + '#comercial');
    assert.doesNotMatch(await page.locator('main').innerText(), /Festival 3 Equipes 30k/);
    // Peterson também não tem acesso a Equipes/Pessoas/Financeiro
    await page.goto(HO05_HTML.href + '#equipes');
    assert.doesNotMatch(await page.locator('main').innerText(), /Nova equipe/);

    assert.deepEqual(errors, [], 'Zero pageerrors na jornada 3 equipes + isolamento');
  } finally {
    await context.close();
  }
});
