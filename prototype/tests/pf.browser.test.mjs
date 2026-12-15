import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { desktop, mobile, fits, open, openOfflineHtml, role, setup } from './browser-support.mjs';
import { seed } from '../src/seed.mjs';
import { deliver, saveEntry } from '../src/production.mjs';

const storage = 'nine-shows-p03-r1-state-v1';
let runtime;
before(async () => { runtime = await setup(); });
after(async () => { await runtime?.close(); });

const narrow = { ...mobile, viewport: { width: 320, height: 740 } };
const activeDialog = (page) => page.getByRole('dialog');
const snapshot = (page, key = storage) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

async function session(device, fn) {
  const { context, page, check } = await open(runtime.browser, runtime.base, device);
  page.setDefaultTimeout(10000);
  try {
    await fn(page, context);
    check();
  } finally {
    await context.close();
  }
}

test('TPF01–04 + R2.1 B-H07–09 · Produção R2/R2.1, busca/homônimo, divergência Pix, reaproveitamento B-H08, entrega B-H09 e histórico B-H07', async () => {
  await session(desktop, async (page) => {
    const data = seed();
    // Show anterior entregue para testar reaproveitamento B-H08
    data.deals.find((d) => d.id === 'acordo-virada').shows[0].date = '2026-11-28';
    saveEntry(data, 'virada', 'lia', 'producao', {
      kind: 'team',
      requestId: 'prior-bia',
      personId: 'bia',
      description: 'Backline',
      amount: '250',
    });
    deliver(data, 'virada', 'lia');
    await page.evaluate(({ k, v }) => localStorage.setItem(k, JSON.stringify(v)), { k: storage, v: data });
    await page.reload();

    await role(page, 'lia');
    await page.goto(runtime.base + '/#producao');
    await page.getByRole('heading', { level: 1, name: 'Produção', exact: true }).waitFor();
    await fits(page);
    await page.locator('.p-showrow').filter({ hasText: 'Festival Aurora' }).click();
    await page.getByRole('heading', { level: 1, name: 'Festival Aurora', exact: true }).waitFor();

    // TPF02: estados de busca, Enter não envia, cancelar não cria órfão
    await page.getByRole('button', { name: 'Adicionar profissional', exact: true }).click();
    const form = activeDialog(page).locator('form[data-operation="entry"]');
    const query = form.getByLabel('Nome do profissional', { exact: true });
    await query.fill('Lia Nascimento');
    await query.press('Enter');
    assert.equal(await activeDialog(page).isVisible(), true);
    assert.match(await form.locator('[data-person-summary]').innerText(), /Selecione o cadastro correto/);
    await form.getByRole('button', { name: 'É outra pessoa com esse nome', exact: true }).click();
    assert.match(await form.locator('[data-person-summary]').innerText(), /Novo profissional: o cadastro será criado ao salvar/);
    await form.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await activeDialog(page).waitFor({ state: 'hidden' });
    assert.equal(Object.keys((await snapshot(page)).receivers ?? {}).length, 0);

    // TPF03: ajuste pontual de Pix sem alterar cadastro + alerta de divergência em Produção e Financeiro
    await page.getByRole('button', { name: 'Adicionar profissional', exact: true }).click();
    const teamForm = activeDialog(page).locator('form[data-operation="entry"]');
    await teamForm.getByLabel('Nome do profissional', { exact: true }).fill('Ivo Luz');
    await teamForm.locator('[data-person-matches] button[data-action="person-select"]').filter({ hasText: 'Ivo Luz' }).first().click();
    await teamForm.getByLabel('Função', { exact: true }).fill('Som');
    await teamForm.getByLabel('Remuneração').fill('400');
    await teamForm.getByLabel('Pix ou dados de recebimento').fill('PIX-PONTUAL-AURORA');
    // Checkbox de atualizar cadastro fica visível e desmarcado por padrão (ajuste pontual)
    assert.equal(await teamForm.getByLabel('Atualizar também o cadastro para próximos Shows').isVisible(), true);
    assert.equal(await teamForm.getByLabel('Atualizar também o cadastro para próximos Shows').isChecked(), false);
    await teamForm.getByRole('button', { name: 'Salvar profissional', exact: true }).click();
    await page.locator('.flash').getByText('Lançamento salvo.', { exact: true }).waitFor();
    const prodRow = page.locator('.p-cost').filter({ hasText: 'Ivo Luz' });
    assert.match(await prodRow.innerText(), /PIX-PONTUAL-AURORA/);
    assert.match(await prodRow.innerText(), /Cadastro atualizado/);

    // TPF04: modal de despesa em Produção sem Finalidade no Show, comprovante visível e sem exigir Pix/comprovante
    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    const expForm = activeDialog(page).locator('form[data-operation="entry"]');
    assert.equal(await expForm.getByLabel('Finalidade no Show').count(), 0);
    assert.equal(await expForm.locator('.p-proof-input').isVisible(), true);
    await expForm.getByLabel('Descrição da despesa').fill('Água palco');
    await expForm.getByLabel('Valor da despesa').fill('25,50');
    await expForm.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
    await page.locator('.flash').getByText('Lançamento salvo.', { exact: true }).waitFor();

    // R2.1 B-H08: reaproveitamento parcial + estado amigável quando esgotado
    await page.getByRole('button', { name: 'Reaproveitar equipe', exact: true }).click();
    let impForm = activeDialog(page).locator('form[data-operation="import"]');
    await impForm.getByLabel(/Bia Passo/).check();
    await impForm.getByRole('button', { name: 'Adicionar selecionados', exact: true }).click();
    await page.locator('.flash').getByText('Pessoas adicionadas à equipe.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Reaproveitar equipe', exact: true }).click();
    impForm = activeDialog(page).locator('form[data-operation="import"]');
    assert.match(await impForm.innerText(), /Todos os profissionais deste Show anterior já estão na equipe atual/);
    assert.equal(await impForm.getByRole('button', { name: 'Adicionar selecionados' }).count(), 0);
    await impForm.getByRole('button', { name: 'Fechar', exact: true }).click();

    // R2.1 B-H09: conferência positiva antes da entrega sem bloquear
    await page.getByRole('button', { name: 'Entregar ao Financeiro', exact: true }).click();
    const delivForm = activeDialog(page).locator('form[data-operation="delivery"]');
    assert.match(await delivForm.innerText(), /Vale conferir antes de entregar/);
    await delivForm.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
    await page.locator('.flash').getByText('Prestação entregue ao Financeiro.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Ver entrega original', exact: true }).click();
    assert.match(await activeDialog(page).innerText(), /425,50/);
    await activeDialog(page).getByRole('button', { name: 'Fechar', exact: true }).first().click();

    // R2.1 B-H07: histórico do Show em modal ordenado
    await page.getByRole('button', { name: 'Consultar histórico', exact: true }).click();
    const histItems = await activeDialog(page).locator('.p-history li').allInnerTexts();
    assert.ok(histItems.length >= 1);
    assert.match(histItems[0], /Prestação entregue ao Financeiro/);
    await activeDialog(page).getByRole('button', { name: 'Fechar', exact: true }).first().click();

    // Financeiro enxerga divergência de Pix com botões de cópia separados
    await role(page, 'finance');
    await page.goto(runtime.base + '/#financeiro/aurora');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const finRow = page.locator('tr.line').filter({ hasText: 'Ivo Luz' });
    assert.match(await finRow.innerText(), /No lançamento/i);
    assert.match(await finRow.innerText(), /PIX-PONTUAL-AURORA/);
    assert.match(await finRow.innerText(), /Cadastro atual/i);
    assert.match(await finRow.innerText(), /IVO-TESTE/);
    assert.equal(await finRow.locator('.p-pix-alert').isVisible(), true);
    assert.equal(await finRow.locator('[data-action="copy-destination"]').count(), 2);
  });
});

test('TPF05 · UX-01-A Fee Nine Shows e Comissão Vendedor Responsável sem credor livre e prévia ao vivo', async () => {
  await session(desktop, async (page) => {
    await role(page, 'finance');
    await page.goto(runtime.base + '/#financeiro/p03-palco');
    await page.getByRole('heading', { level: 1, name: 'Noite de Veredas', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();

    await page.locator('button.pct[data-command="rate"][data-item="fee"]').click();
    const dialog = activeDialog(page);
    // Sem seletor livre de credor
    assert.equal(await dialog.locator('select[name="creditor"]').count(), 0);
    assert.match(await dialog.innerText(), /Nine Shows/);
    const pctInput = dialog.locator('input[name="percent"]');
    await pctInput.fill('10');
    assert.match(await dialog.locator('[data-rate-preview]').innerText(), /R\$\s*700,00/);
    await pctInput.fill('0');
    assert.match(await dialog.locator('[data-rate-preview]').innerText(), /R\$\s*0,00/);
    await pctInput.fill('10');
    await dialog.getByRole('button', { name: 'Salvar ajuste', exact: true }).click();
    await page.locator('.flash').waitFor();

    await page.locator('button.pct[data-command="rate"][data-item="commission"]').click();
    const commDialog = activeDialog(page);
    assert.equal(await commDialog.locator('select[name="creditor"]').count(), 0);
    // Preserva credor histórico (Bia Passo) em termos anteriores
    assert.match(await commDialog.innerText(), /Bia Passo/);
    assert.match(await commDialog.innerText(), /Credor mantido dos termos anteriores/);
    await commDialog.locator('input[name="percent"]').fill('8');
    assert.match(await commDialog.locator('[data-rate-preview]').innerText(), /R\$\s*560,00/);
    await commDialog.getByRole('button', { name: 'Salvar ajuste', exact: true }).click();
    await page.locator('.flash').waitFor();

    // Em Show sem credor prévio gravado (aurora, vendedora Ana Torres), resolve o credor canônico automaticamente
    await page.goto(runtime.base + '/#financeiro/aurora');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await page.locator('button.pct[data-command="rate"][data-item="commission"]').click();
    const auroraComm = activeDialog(page);
    assert.equal(await auroraComm.locator('select[name="creditor"]').count(), 0);
    assert.match(await auroraComm.innerText(), /Ana Torres/);
    await auroraComm.getByRole('button', { name: 'Cancelar', exact: true }).click();

    await page.goto(runtime.base + '/#financeiro/p03-palco');
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const text = await page.locator('main').innerText();
    assert.match(text.replace(/\s+/g, ' '), /Fee sobre cachê.*700,00/);
    assert.match(text.replace(/\s+/g, ' '), /Comissão de venda.*560,00/);
  });
});

test('HARM-H01 · aviso contextual e atalho ao revisar valor total com parcelas (sem redistribuir automaticamente)', async () => {
  await session(desktop, async (page) => {
    const data = seed();
    const deal = data.deals.find((d) => d.id === 'acordo-aurora');
    const show = deal.shows[0];
    show.price = null;
    show.composition = { mode: 'breakdown', fee: 950000, logistics: 0 };
    deal.installments = [
      { id: 'inst-1', amount: 300000, percent: null, date: '2026-11-20' },
      { id: 'inst-2', amount: 650000, percent: null, date: '2026-12-01' },
    ];
    await page.evaluate(({ k, v }) => localStorage.setItem(k, JSON.stringify(v)), { k: storage, v: data });
    await page.reload();

    await role(page, 'ana');
    await page.goto(runtime.base + '/#show/aurora');
    await page.locator('#edit-agreement').click();
    const dialog = activeDialog(page);
    const notice = dialog.locator('[data-agreement-installment-notice]');

    // Sem alterar valor (ex.: só termos), aviso permanece oculto
    assert.equal(await notice.isHidden(), true);
    await dialog.locator('textarea[name="terms"]').fill('Condição textual sem mudar valor');
    assert.equal(await notice.isHidden(), true);

    // Aumentar total de 9.500 para 11.000 -> mostra saldo sem parcela (R$ 1.500,00) + atalho
    await dialog.locator('[data-quote-part="fee"] input').fill('11000');
    assert.equal(await notice.isVisible(), true);
    assert.match(await notice.innerText(), /1\.500,00/);
    assert.equal(await notice.getAttribute('data-state'), 'unplanned');

    // Clicar no atalho abre parcelas preservando rascunho atual (3.000 e 6.500) sem redistribuir
    await notice.getByRole('button', { name: 'Revisar parcelas nesta edição', exact: true }).click();
    const joint = dialog.locator('[data-joint-installments]');
    assert.equal(await joint.evaluate((el) => el.open), true);
    const instInputs = joint.locator('[data-installment] input[name="installmentAmount"]');
    assert.equal(await instInputs.nth(0).inputValue(), '3.000,00');
    assert.equal(await instInputs.nth(1).inputValue(), '6.500,00');

    // Salvar sem ajustar parcelas funciona (plano parcial permitido)
    await dialog.getByRole('button', { name: 'Salvar acordo', exact: true }).click();
    await page.locator('.flash').waitFor();
    const afterPartial = (await snapshot(page)).deals.find((d) => d.id === 'acordo-aurora');
    assert.equal(afterPartial.shows[0].composition.fee, 1100000);
    assert.deepEqual(afterPartial.installments.map((i) => i.amount), [300000, 650000]);

    // Reabrir, alterar total para 12.000 e ajustar 2ª parcela para 9.000 -> aviso some; salvar
    await page.locator('#edit-agreement').click();
    const d2 = activeDialog(page);
    await d2.locator('[data-quote-part="fee"] input').fill('12000');
    assert.equal(await d2.locator('[data-agreement-installment-notice]').isVisible(), true);
    await d2.getByRole('button', { name: 'Revisar parcelas nesta edição', exact: true }).click();
    await d2.locator('[data-joint-installments] [data-installment] input[name="installmentAmount"]').nth(1).fill('9000');
    assert.equal(await d2.locator('[data-agreement-installment-notice]').isHidden(), true);
    await d2.getByRole('button', { name: 'Salvar acordo', exact: true }).click();
    await page.locator('.flash').waitFor();

    // Reabrir, reduzir total para 11.999,99 (excesso de 0,01) -> aviso excesso (amber) e bloqueio ao salvar; Cancelar preserva
    await page.locator('#edit-agreement').click();
    const d3 = activeDialog(page);
    await d3.locator('[data-quote-part="fee"] input').fill('11999,99');
    assert.equal(await d3.locator('[data-agreement-installment-notice]').getAttribute('data-state'), 'excess');
    await d3.getByRole('button', { name: 'Salvar acordo', exact: true }).click();
    await d3.locator('.form-error:visible').waitFor();
    await d3.getByRole('button', { name: 'Cancelar', exact: true }).first().click();
    assert.equal((await snapshot(page)).deals.find((d) => d.id === 'acordo-aurora').shows[0].composition.fee, 1200000);

    // Show sem parcelas cadastradas não exibe aviso ao alterar valor
    await page.goto(runtime.base + '/#show/sessao');
    await page.locator('#edit-agreement').click();
    const d4 = activeDialog(page);
    await d4.locator('[data-quote-part="price"] input').fill('9000');
    assert.equal(await d4.locator('[data-agreement-installment-notice]').isHidden(), true);
  });
});

test('PF-D01 · demonstração interna HO05 offline autônoma, rótulo, isolamento de armazenamento e jornada completa', async () => {
  const context = await runtime.browser.newContext({ ...desktop, offline: true });
  try {
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('request', (req) => requests.push(req.url()));

    const path = new URL('../offline/nine-shows-demo-ho05.html', import.meta.url);
    const html = await readFile(path, 'utf8');
    assert.doesNotMatch(html, /<link\s+rel="stylesheet"|<script\s+type="module"/i);

    const href = await openOfflineHtml(page, path);
    const loginAs = async user => {
      await page.goto(href + '#login');
      await page.locator('#login-account').selectOption(user);
      await page.getByRole('button', { name: /Entrar na demonstração/i }).click();
    };
    // Semeia chave técnica para provar isolamento absoluto de leitura/escrita/reset
    await page.evaluate((techKey) => {
      localStorage.setItem(techKey, JSON.stringify({ sentinel: 'tech-intact' }));
    }, storage);

    // Rótulo visível obrigatório e perfis HO05 (sem Matheus Alves como login)
    await page.getByText('Demonstração interna — dados de ensaio', { exact: false }).first().waitFor();
    await page.goto(href + '#login');
    const roleOptions = await page.locator('#login-account option').allTextContents();
    assert.ok(roleOptions.some((t) => t.includes('Guilherme Duarte')));
    assert.ok(roleOptions.some((t) => t.includes('Bruno Cardoso')));
    assert.ok(roleOptions.some((t) => t.includes('Pizza')));
    assert.equal(roleOptions.some((t) => t.includes('Matheus')), false);

    await loginAs('admin');

    // Artistas HO05
    await page.getByRole('link', { name: 'Artistas', exact: true }).click();
    const artistsText = await page.locator('main').innerText();
    for (const artist of ['DJ Aimi', 'DJ Alexia', 'Jhow', 'DJ Keevin']) {
      assert.ok(artistsText.includes(artist), artist);
    }
    await fits(page);

    // Comercial: alerta de mínimo (DJ Aimi 2.200 < 2.500) e Pacote R$ 13.000 D+1
    await page.getByRole('link', { name: 'Comercial', exact: true }).click();
    await page.locator('a').filter({ hasText: 'Showcase Centro (Ensaio)' }).first().click();
    await page.getByRole('heading', { level: 1, name: 'DJ Aimi', exact: true }).waitFor();
    assert.match(await page.locator('main').innerText(), /abaixo do mínimo|2\.500,00/i);
    await page.locator('.top-nav').getByRole('link', { name: 'Comercial', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'Comercial', exact: true }).waitFor();
    assert.match(await page.locator('main').innerText(), /13\.000,00/);

    // Produção como Pizza -> adiciona despesa e entrega -> Financeiro como Bruno Cardoso
    await loginAs('pizza');
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await page.locator('.p-showrow').filter({ hasText: 'Baile Horizonte (Ensaio)' }).click();
    await page.getByRole('button', { name: 'Adicionar despesa', exact: true }).click();
    const exp = activeDialog(page).locator('form[data-operation="entry"]');
    await exp.getByLabel('Descrição da despesa').fill('Cabo XLR reserva (ensaio)');
    await exp.getByLabel('Valor da despesa').fill('120');
    await exp.getByRole('button', { name: 'Salvar despesa', exact: true }).click();
    await page.locator('.flash').waitFor();
    await page.getByRole('button', { name: 'Entregar ao Financeiro', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
    await page.locator('.flash').getByText('Prestação entregue ao Financeiro.', { exact: true }).waitFor();

    await loginAs('bruno');
    await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
    await page.locator('button.listrow').filter({ hasText: 'Baile Horizonte (Ensaio)' }).click();
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    assert.match(await page.locator('main').innerText(), /Cabo XLR reserva \(ensaio\)/);

    // Reset isolado da demonstração não toca na chave técnica
    await page.getByRole('button', { name: 'Reiniciar demonstração', exact: true }).click();
    await activeDialog(page).getByRole('button', { name: 'Reiniciar', exact: true }).click();
    await page.locator('.flash').getByText('Demonstração interna restaurada.', { exact: true }).waitFor();
    assert.deepEqual(await snapshot(page, storage), { sentinel: 'tech-intact' });

    // Mobile 390px sem overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('link', { name: 'Produção', exact: true }).click();
    await fits(page);

    assert.deepEqual(errors, []);
    assert.deepEqual(requests.filter((u) => /^https?:/i.test(u) && u !== href), []);
  } finally {
    await context.close();
  }
});
