import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { desktop, mobile, fits, open, openOfflineHtml, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { saveEntry } from '../src/production.mjs';

const techStorage = 'nine-shows-p03-r1-state-v1';
let runtime;
before(async () => { runtime = await setup(); });
after(async () => { await runtime?.close(); });

const activeDialog = (page) => page.getByRole('dialog');

async function openOfflineFile(fileUrl, device = desktop, query = '') {
  const context = await runtime.browser.newContext({ ...device, offline: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const netRequests = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => {
    if (/^https?:/i.test(req.url())) netRequests.push(req.url());
  });
  const href = await openOfflineHtml(page, fileUrl, query);
  return {
    context,
    page,
    href,
    check() {
      assert.deepEqual(errors, []);
      assert.deepEqual(netRequests.filter(url => url !== href && url !== href + query), []);
    },
  };
}

async function assertModalSubmitReachable(page, submitName) {
  const dlg = activeDialog(page);
  await dlg.waitFor({ state: 'visible' });
  const btn = dlg.getByRole('button', { name: submitName, exact: true }).first();
  await btn.waitFor({ state: 'visible' });
  const metrics = await btn.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, vh: window.innerHeight, vw: window.innerWidth };
  });
  assert.ok(
    metrics.bottom <= metrics.vh + 1 && metrics.top >= 0 && metrics.right <= metrics.vw + 1,
    `Botão "${submitName}" fora da viewport (${JSON.stringify(metrics)})`,
  );
}

test('PF-FIX-01 · Baile Horizonte (DJ Aimi) HO05 offline E2E: jornada ordinária completa com Fee próprio acertado, 3.700 saídas externas, fechamento e PDF', async () => {
  const demoUrl = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
  const s = await openOfflineFile(demoUrl, { ...desktop, viewport: { width: 1366, height: 768 } });
  try {
    const { page, href } = s;
    await page.goto(href + '#login');
    await page.locator('#login-account').selectOption('bruno');
    await page.getByRole('button', { name: /Entrar na demonstração/i }).click();
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Baile Horizonte (Ensaio)' }).click();
    await page.getByRole('heading', { level: 1, name: 'Baile Horizonte (Ensaio)', exact: true }).waitFor();

    // 1) Recebimentos: confirmar sinal R$ 1.200,00 -> identificação inline já visível e marcada -> 1 clique na parcela final R$ 2.800,00
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    const inlineCheck = page.locator('[data-intake-holder]');
    assert.equal(await inlineCheck.isVisible(), true);
    assert.equal(await inlineCheck.isChecked(), true);
    assert.match(await page.locator('.r-intake-inline').innerText(), /Recebido internamente por Nine Shows/);

    await page.locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);

    // 2) Pagamentos: Samyr (Comissão R$ 300,00) e Fee Nine Shows (R$ 300,00) já na mesa comum UX-01-A, sem RF-04
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const samyrRow = page.locator('tr.line[data-entry="commission:ho05-samyr"]');
    const feeRow = page.locator('tr.line[data-entry="fee:nine-organization"]');
    const vanRow = page.locator('tr.line').filter({ hasText: 'Translado equipe (ensaio)' });

    // H07 (retificação aceita 14/12): Translado entra sem exigir "Definir tipo" nem "A classificar"
    assert.doesNotMatch(await vanRow.innerText(), /A classificar/);
    assert.equal(await vanRow.getByRole('button', { name: 'Definir tipo', exact: true }).count(), 0);
    assert.match(await feeRow.innerText(), /Acerto interno/);
    assert.equal(await feeRow.getByRole('button', { name: 'Marcar pago', exact: true }).isVisible(), true);
    assert.equal((await page.locator('main').innerText()).includes('RF-04'), false);

    // Pagar Samyr e acertar Fee Nine Shows no fluxo comum (sem modal especial, sem rito de classificação)
    await samyrRow.getByRole('button', { name: 'Marcar pago', exact: true }).click();
    await samyrRow.locator('.pill.ok', { hasText: 'Pago' }).waitFor();
    await feeRow.getByRole('button', { name: 'Marcar pago', exact: true }).click();
    await feeRow.locator('.pill.ok', { hasText: 'Acertado' }).waitFor();
    assert.equal(await samyrRow.locator('.pill.ok', { hasText: 'Conferir' }).count(), 0);
    assert.equal(await feeRow.locator('.pill.ok', { hasText: 'Conferir' }).count(), 0);

    // 4) Pagar todos os 6 itens restantes (Pizza 400, Lourenço 350, Translado 280, DJ Aimi 1.422, Bruno 474, Nine Music 474)
    const payBtns = page.locator('[data-action="mark-paid"],[data-action="p03-paid"]');
    const initialCount = await payBtns.count();
    assert.equal(initialCount, 6);
    for (let n = initialCount; n > 0; n--) {
      await payBtns.first().click();
      await page.waitForFunction(
        (k) => document.querySelectorAll('[data-action="mark-paid"],[data-action="p03-paid"]').length === k - 1,
        n,
      );
    }

    // 5) Verificar valores exatos e separação rigorosa: 4.000 recebidos, 3.700 saídas externas, + 300 Fee próprio acertado, 0 falta pagar
    const bodyText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(bodyText, /Contratado R\$ 4\.000,00/);
    assert.match(bodyText, /Recebido R\$ 4\.000,00/);
    assert.match(bodyText, /Pago registrado R\$ 3\.700,00/);
    assert.match(bodyText, /300,00 Fee próprio acertado/);
    assert.match(bodyText, /Falta pagar R\$ 0,00/);
    assert.match(bodyText, /Custos R\$ 1\.030,00/);
    assert.match(bodyText, /Fee R\$ 300,00/);
    assert.match(bodyText, /Comissão R\$ 300,00/);
    assert.match(bodyText, /Carreira R\$ 2\.370,00/);
    assert.match(bodyText, /DJ Aimi.*1\.422,00/);
    assert.match(bodyText, /Bruno Cardoso.*474,00/);
    assert.match(bodyText, /Nine Music.*474,00/);
    assert.equal(bodyText.includes('RF-04'), false);
    assert.match(await feeRow.innerText(), /Acertado/);

    // 6) Fechamento legítimo + PDF disponível (e preservado após recarga)
    const closing = page.locator('.closing');
    assert.equal(await closing.getByRole('button', { name: 'Concluir fechamento' }).isEnabled(), true);
    await closing.getByRole('button', { name: 'Concluir fechamento' }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /Ver demonstrativo PDF/i }).first().waitFor();

    // Download real do PDF
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Ver demonstrativo PDF/i }).first().click(),
    ]);
    assert.match(download.suggestedFilename(), /\.pdf$/i);

    // Recarga preserva fechamento, e mobile 390px sem overflow
    await page.reload();
    await page.getByRole('button', { name: /Ver demonstrativo PDF/i }).first().waitFor();
    await fits(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await fits(page);

    // 7) Correção contextual pós-fechamento: abrir revisão, desfazer acerto de Fee no histórico, re-acertar e fechar v2
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('details.note summary').filter({ hasText: 'Condições, pendências e histórico' }).click();
    await page.getByRole('button', { name: 'Abrir revisão', exact: true }).click();
    await activeDialog(page).getByLabel('Erro ou fato novo').fill('Conferência de acerto de Fee');
    await activeDialog(page).getByRole('button', { name: 'Abrir revisão', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const feeRowRev = page.locator('tr.line[data-entry="fee:nine-organization"]');
    await feeRowRev.getByRole('button', { name: /Mais ações/ }).click();
    await feeRowRev.getByRole('menuitem', { name: 'Histórico e correções' }).click();
    await activeDialog(page).getByRole('button', { name: 'Desfazer anotação', exact: true }).click();
    await activeDialog(page).getByLabel('Motivo ou referência').fill('Ajuste de data do acerto');
    await activeDialog(page).locator('input[name="onlyWrongRecord"]').check();
    await activeDialog(page).getByRole('button', { name: 'Salvar', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // Re-acerta na mesma ação comum Marcar pago e fecha v2
    await feeRowRev.getByRole('button', { name: 'Marcar pago', exact: true }).click();
    await feeRowRev.locator('.pill.ok', { hasText: 'Acertado' }).waitFor();
    await page.locator('.closing').getByRole('button', { name: 'Concluir fechamento' }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /Ver demonstrativo PDF/i }).first().waitFor();
    s.check();
  } finally {
    await s.context.close();
  }
});

test('PF-FIX-02 · Fechamento integral legítimo + PDF na demonstração HO05 (Virada da Barra · Jhow e Noite da Lapa · DJ Keevin centavos)', async () => {
  const demoUrl = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
  const s = await openOfflineFile(demoUrl, { ...desktop, viewport: { width: 1366, height: 768 } });
  try {
    const { page, href } = s;
    await page.goto(href + '#login');
    await page.locator('#login-account').selectOption('bruno');
    await page.getByRole('button', { name: /Entrar na demonstração/i }).click();

    // A) Virada da Barra (Jhow · operadora distinta -> fecha 100% incluindo Fee Nine Shows)
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Virada da Barra (Ensaio)' }).click();
    await page.getByRole('heading', { level: 1, name: 'Virada da Barra (Ensaio)', exact: true }).waitFor();

    // Registrar recebimento integral na parcela única (ou via Outro depósito) com titular Operadora do Show · ensaio
    if (await page.locator('[data-action="mark-received"]').count()) {
      assert.equal(await page.locator('[data-intake-holder]').isChecked(), true);
      await page.locator('[data-action="mark-received"]').click();
    } else {
      await page.getByRole('button', { name: /Registrar depósito|Outro depósito/ }).first().click();
      const d = activeDialog(page);
      await d.getByLabel('Valor recebido').fill('1500');
      await d.getByText('Identificar origem e titular', { exact: true }).click();
      await d.locator('[name="book"]').selectOption('internal');
      await d.locator('[name="holder"]').selectOption('ho05-operadora');
      await d.getByRole('button', { name: 'Salvar recebimento', exact: true }).click();
      await d.waitFor({ state: 'hidden' });
    }
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const jhowPays = page.locator('[data-action="mark-paid"],[data-action="p03-paid"]');
    const jhowCount = await jhowPays.count();
    assert.ok(jhowCount >= 5);
    for (let n = jhowCount; n > 0; n--) {
      await jhowPays.first().click();
      await page.waitForFunction(
        (k) => document.querySelectorAll('[data-action="mark-paid"],[data-action="p03-paid"]').length === k - 1,
        n,
      );
    }
    const closingJhow = page.locator('.closing');
    assert.equal(await closingJhow.getByRole('button', { name: 'Concluir fechamento' }).isEnabled(), true);
    await closingJhow.getByRole('button', { name: 'Concluir fechamento' }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /Demonstrativo PDF|Ver demonstrativo PDF/i }).first().waitFor();

    // B) Noite da Lapa (DJ Keevin · R$ 1.000,01 -> 500,01 / 500,00 centavos, Fee 0% -> fecha 100%)
    await page.getByRole('button', { name: /Financeiro/ }).first().click();
    await page.locator('button.listrow').filter({ hasText: 'Noite da Lapa (Ensaio)' }).click();
    await page.getByRole('heading', { level: 1, name: 'Noite da Lapa (Ensaio)', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const keevinText = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    assert.match(keevinText, /500,01/);
    assert.match(keevinText, /500,00/);

    const keevinPays = page.locator('[data-action="mark-paid"],[data-action="p03-paid"]');
    const kCount = await keevinPays.count();
    assert.equal(kCount, 2);
    for (let n = kCount; n > 0; n--) {
      await keevinPays.first().click();
      await page.waitForFunction(
        (k) => document.querySelectorAll('[data-action="mark-paid"],[data-action="p03-paid"]').length === k - 1,
        n,
      );
    }
    const closingKeevin = page.locator('.closing');
    assert.equal(await closingKeevin.getByRole('button', { name: 'Concluir fechamento' }).isEnabled(), true);
    await closingKeevin.getByRole('button', { name: 'Concluir fechamento' }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar fechamento', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /Demonstrativo PDF|Ver demonstrativo PDF/i }).first().waitFor();
    s.check();
  } finally {
    await s.context.close();
  }
});

test('PF-FIX-03 · PF-C01 conferência de Pix divergente (parcial + centavos), PF-C02 credor da comissão e PF-C04 conferir onde foi recebido', async () => {
  const { context, page, check } = await open(runtime.browser, runtime.base, { ...desktop, viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(10000);
  try {
    // 1) PF-C01 em aurora com Pix pontual divergente
    const data = seed();
    saveEntry(data, 'aurora', 'lia', 'producao', {
      kind: 'team',
      requestId: 'ivo-div',
      personId: 'ivo',
      description: 'Som',
      amount: '400',
      costDestination: 'PIX-PONTUAL-AURORA',
      costDestinationType: 'pix',
      updatePix: false,
    });
    await page.evaluate(({ k, v }) => localStorage.setItem(k, JSON.stringify(v)), { k: techStorage, v: data });
    await page.reload();

    await role(page, 'finance');
    await page.goto(runtime.base + '/#financeiro/aurora');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const ivoRow = page.locator('tr.line').filter({ hasText: 'Ivo Luz' });
    assert.equal(await ivoRow.getByRole('button', { name: 'Marcar pago', exact: true }).count(), 0);
    await ivoRow.getByRole('button', { name: 'Conferir e pagar', exact: true }).click();

    const payDlg = activeDialog(page);
    // Sem escolher destino -> recusa submeter com erro contextual
    await payDlg.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await payDlg.locator('[role="alert"]:visible').first().waitFor();

    // Escolhe "No lançamento" e paga parcial com centavos (150,50)
    await payDlg.locator('input[name="destPick"][value="recorded"]').check();
    await payDlg.getByLabel('Valor pago').fill('150,50');
    await payDlg.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await payDlg.waitFor({ state: 'hidden' });
    assert.match(await ivoRow.innerText(), /249,50/);

    // Quita saldo restante (249,50) escolhendo "Outro destino efetivo"
    await ivoRow.getByRole('button', { name: 'Conferir e pagar', exact: true }).click();
    const payDlg2 = activeDialog(page);
    await payDlg2.locator('input[name="destPick"][value="other"]').check();
    await payDlg2.getByLabel('Pix ou destino usado (opcional)').fill('PIX-CONTA-EXTERNA');
    await payDlg2.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await payDlg2.waitFor({ state: 'hidden' });
    await page.reload();
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    assert.match(await page.locator('tr.line').filter({ hasText: 'Ivo Luz' }).innerText(), /Pago/);

    // 2) PF-C02 em p03-palco: sem seletor livre, preservação padrão, correção contextual e bloqueio após pagamento
    await page.evaluate((k) => localStorage.removeItem(k), techStorage);
    await page.reload();
    await role(page, 'finance');
    await page.goto(runtime.base + '/#financeiro/p03-palco');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();

    await page.locator('button.pct[data-command="rate"][data-item="commission"]').click();
    let commDlg = activeDialog(page);
    assert.equal(await commDlg.locator('select[name="creditor"]').count(), 0);
    assert.match(await commDlg.innerText(), /Bia Passo/);
    assert.match(await commDlg.innerText(), /Ana Torres/);
    const alignBox = commDlg.locator('input[name="alignCanonicalCreditor"]');
    assert.equal(await alignBox.isChecked(), false);
    // Salvar sem marcar preserva Bia Passo
    await commDlg.getByRole('button', { name: 'Salvar ajuste', exact: true }).click();
    await commDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('tr.line[data-entry^="commission:"]').innerText(), /Bia Passo/);

    // Reabrir e marcar correção contextual -> atualiza para Ana Torres
    await page.locator('button.pct[data-command="rate"][data-item="commission"]').click();
    commDlg = activeDialog(page);
    await commDlg.locator('input[name="alignCanonicalCreditor"]').check();
    await commDlg.getByRole('button', { name: 'Salvar ajuste', exact: true }).click();
    await commDlg.waitFor({ state: 'hidden' });
    const anaCommRow = page.locator('tr.line[data-entry="commission:seller-ana"]');
    await anaCommRow.waitFor();

    // Registrar pagamento (via menu, pois Ana Torres ainda não tem Pix cadastrado) -> histórico preservado impede nova troca de credor
    await anaCommRow.getByRole('button', { name: /Mais ações/ }).click();
    await anaCommRow.getByRole('menuitem', { name: /Registrar pagamento/ }).click();
    const anaPayDlg = activeDialog(page);
    await anaPayDlg.getByLabel('Valor pago').fill('700');
    assert.equal(await anaPayDlg.getByLabel('Destinatário efetivo').inputValue(), 'seller-ana');
    await anaPayDlg.getByLabel('Destino efetivo').fill('ANA-PIX-MANUAL');
    await anaPayDlg.locator('input[name="occurred"]').check();
    await anaPayDlg.getByRole('button', { name: 'Salvar', exact: true }).click();
    await anaPayDlg.waitFor({ state: 'hidden' });
    await page.locator('button.pct[data-command="rate"][data-item="commission"]').click();
    commDlg = activeDialog(page);
    assert.equal(await commDlg.locator('input[name="alignCanonicalCreditor"]').count(), 0);
    await commDlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await commDlg.waitFor({ state: 'hidden' });

    // 3) PF-C04: desmarcar identificação inline -> atalho leve "Conferir onde foi recebido" sem exigir reedição de valor/data nem motivo
    await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    await page.locator('[data-intake-holder]').uncheck();
    await page.locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    const originBtn = page.locator('[data-receipt]').last().getByRole('button', { name: 'Conferir onde foi recebido', exact: true });
    await originBtn.waitFor();
    await originBtn.click();
    const origDlg = activeDialog(page);
    assert.equal(await origDlg.locator('input[name="amount"]').count(), 0);
    assert.equal(await origDlg.locator('input[name="date"]').count(), 0);
    await origDlg.locator('[name="book"]').selectOption('internal');
    await origDlg.locator('[name="holder"]').selectOption('r1-palco');
    await origDlg.getByRole('button', { name: 'Confirmar origem', exact: true }).click();
    await origDlg.waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('button', { name: /Conferir onde foi recebido/ }).count(), 0);

    // PF-C04a UI: alterar titular já conhecido via "Conferir onde foi recebido" exige motivo (rótulo atualiza dinamicamente)
    const confirmedRecRow = page.locator('[data-receipt]').last();
    await confirmedRecRow.getByRole('button', { name: /Mais ações/ }).click();
    await confirmedRecRow.getByRole('menuitem', { name: 'Conferir onde foi recebido' }).click();
    const editOrigDlg = activeDialog(page);
    await editOrigDlg.locator('[name="holder"]').selectOption('nine-organization');
    assert.match(await editOrigDlg.locator('[data-origin-reason-wrap] label').innerText(), /Motivo da alteração/);
    await editOrigDlg.getByRole('button', { name: 'Confirmar origem', exact: true }).click();
    await editOrigDlg.locator('[role="alert"]:visible').first().waitFor();
    await editOrigDlg.locator('[data-action="close-overlay"]').first().click();
    await editOrigDlg.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await editOrigDlg.waitFor({ state: 'hidden' });

    check();
  } finally {
    await context.close();
  }
});

test('PF-FIX-04 · PF-L01 bloqueia ?demo=ho05 no HTML técnico e PF-H02 garante modais com rodapé visível em notebooks 1366×640 e responsividade sem overflow', async () => {
  // 1) PF-L01: HTML técnico com ?demo=ho05 NÃO ativa HO05
  const techUrl = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);
  const techSession = await openOfflineFile(techUrl, { ...desktop, viewport: { width: 1366, height: 640 } }, '?demo=ho05');
  try {
    const { page, href } = techSession;
    await page.locator('main').waitFor();
    const txt = await page.locator('body').innerText();
    assert.equal(txt.includes('Demonstração interna — dados de ensaio'), false);
    assert.equal(txt.includes('DJ Aimi'), false);
    assert.equal(txt.includes('Baile Horizonte'), false);

    // 2) PF-H02: modais em notebook com altura útil reduzida (1366×640) mantêm botão principal visível na viewport
    await role(page, 'finance');
    await page.goto(href + '#financeiro/p03-palco');
    await page.getByRole('heading', { level: 1, name: 'Noite de Veredas', exact: true }).waitFor();

    // Confirmar sinal e abrir Corrigir recebimento + Conferir onde foi recebido
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    await assertModalSubmitReachable(page, 'Confirmar recebimento do sinal');
    await activeDialog(page).getByRole('button', { name: 'Confirmar recebimento do sinal', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    const recRow = page.locator('[data-receipt]').first();
    await recRow.getByRole('button', { name: /Mais ações/ }).click();
    await recRow.getByRole('menuitem', { name: 'Corrigir recebimento' }).click();
    await assertModalSubmitReachable(page, 'Salvar correção');
    await activeDialog(page).locator('[data-action="close-overlay"]').first().click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    await recRow.getByRole('button', { name: /Mais ações/ }).click();
    await recRow.getByRole('menuitem', { name: 'Conferir onde foi recebido' }).click();
    await assertModalSubmitReachable(page, 'Confirmar origem');
    await activeDialog(page).locator('[data-action="close-overlay"]').first().click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // Produção: Adicionar profissional e Adicionar despesa em 1366×640
    await role(page, 'admin');
    await page.goto(href + '#producao/p03-palco');
    await page.getByRole('button', { name: 'Adicionar profissional', exact: true }).click();
    await assertModalSubmitReachable(page, 'Salvar profissional');
    await activeDialog(page).locator('[data-action="close-overlay"]').first().click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    await assertModalSubmitReachable(page, 'Salvar despesa');
    await activeDialog(page).locator('[data-action="close-overlay"]').first().click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // Comercial: Editar negociação em 1366×640
    await role(page, 'admin');
    await page.goto(href + '#show/p03-palco');
    await page.locator('#edit-agreement').click();
    await assertModalSubmitReachable(page, 'Salvar acordo');
    await activeDialog(page).getByRole('button', { name: 'Cancelar', exact: true }).first().click();
    await activeDialog(page).waitFor({ state: 'hidden' });

    // Sem overflow horizontal em viewports notebook, desktop, tablet e mobile
    for (const vp of [
      { width: 1366, height: 768 },
      { width: 1366, height: 640 },
      { width: 1440, height: 900 },
      { width: 1024, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 740 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(href + '#financeiro/p03-palco');
      await page.getByRole('heading', { level: 1, name: 'Noite de Veredas', exact: true }).waitFor();
      await fits(page);
    }

    techSession.check();
  } finally {
    await techSession.context.close();
  }
});
