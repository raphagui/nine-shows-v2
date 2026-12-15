import test from 'node:test';
import assert from 'node:assert/strict';
import { acknowledgeBrowserImpact, desktop, fits, mobile, open, role, setup } from './browser-support.mjs';

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env?.close(); });

async function session(device, run) {
  const { context, page, check } = await open(env.browser, env.base, device);
  try {
    await run(page, env.base);
    check();
  } finally {
    await context.close();
  }
}

test('HARM-01 · cabeçalho, alinhamento e largura externa unificados em Agenda, Comercial, Novo Show, Produção, Financeiro e Artistas (1440 e 320px)', async () => {
  await session(desktop, async (page, base) => {
    await role(page, 'admin');
    const metrics = [];
    for (const route of ['agenda', 'comercial', 'novo/2026-12-17', 'producao', 'financeiro', 'artistas']) {
      await page.goto(base + '/#' + route);
      await page.locator('.topbar').waitFor();
      await fits(page);
      assert.equal(await page.locator('.future-area').count(), 0, route + ' sem área futura inerte');
      assert.equal(await page.locator('.top-nav a').count(), 9, route + ' 9 links UX-03B+UX-04 para ADMIN');
      const box = await page.evaluate(() => {
        const brand = document.querySelector('.brand').getBoundingClientRect();
        const profile = document.querySelector('.profile').getBoundingClientRect();
        const wrap = document.querySelector('main.wrap').getBoundingClientRect();
        return {
          brandLeft: Math.round(brand.left),
          profileRight: Math.round(profile.right),
          wrapWidth: Math.round(wrap.width),
        };
      });
      metrics.push({ route, ...box });
    }
    const baseBox = metrics[0];
    for (const m of metrics.slice(1)) {
      assert.ok(Math.abs(m.brandLeft - baseBox.brandLeft) <= 2, `${m.route} brandLeft ${m.brandLeft} vs ${baseBox.brandLeft}`);
      assert.ok(Math.abs(m.profileRight - baseBox.profileRight) <= 2, `${m.route} profileRight ${m.profileRight} vs ${baseBox.profileRight}`);
      assert.ok(Math.abs(m.wrapWidth - baseBox.wrapWidth) <= 2, `${m.route} wrapWidth ${m.wrapWidth} vs ${baseBox.wrapWidth}`);
    }
    // P12 regressão: linha clicável na Agenda e Comercial preservada
    await page.goto(base + '/#agenda');
    await page.locator('.r5-showrow').first().click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
  });

  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    await role(page, 'admin');
    for (const route of ['agenda', 'comercial', 'producao', 'financeiro', 'artistas']) {
      await page.goto(base + '/#' + route);
      await page.locator('.topbar').waitFor();
      await fits(page);
      assert.equal(await page.locator('.top-nav a:visible').count(), 9, route + ' todos 9 links UX-03B+UX-04 visíveis em 320px');
    }
  });
});

test('HARM-02 / HARM-03 / HARM-04 · Novo Show limpo, complementação parcial, valores pactuados, parcelas separadas, revisão conjunta e condições em modal', async () => {
  await session(desktop, async (page, base) => {
    await role(page, 'ana');
    await page.goto(base + '/#novo/2026-12-17');
    const form = page.locator('#new-form');

    // HARM-02: sem atalhos redundantes no Novo Show
    assert.equal(await form.getByText('Componentes já conhecidos').count(), 0);
    assert.equal(await form.getByText('Detalhar valores por artista').count(), 0);

    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[data-action="open-add-artist"]').click();
    const addDlg = page.getByRole('dialog').last();
    await addDlg.locator('[name="artist"]').selectOption('Duo Maré');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'hidden' });
    assert.equal(await form.getByText('Detalhar valores por artista').count(), 0);

    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Festival Harmonia');
    await form.locator('[name="s0-time"]').fill('22:00');
    await form.locator('[name="s1-time"]').fill('01:00');
    await form.locator('[name="s1-overnight"]').check();

    // R52-C01 preservado: valor inválido no ramo inativo não bloqueia
    await form.getByLabel('Por apresentação', { exact: true }).click();
    await form.locator('[name="s0-price"]').fill('1000');
    await form.getByLabel('Preço do pacote', { exact: true }).click();
    await form.locator('[name="total"]').fill('9500');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#deal-heading').waitFor();

    // HARM-02 na ficha: Complementar composição (pacote global) sem presumir restante
    await page.locator('#edit-partial').click();
    const partialDlg = page.getByRole('dialog').last();
    await partialDlg.locator('[name="fee"]').fill('6000');
    await partialDlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await partialDlg.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await partialDlg.waitFor({ state: 'hidden' });
    assert.doesNotMatch(await page.locator('.deal-panel').innerText(), /6\.000,00/);

    await page.locator('#edit-partial').click();
    const partialDlg2 = page.getByRole('dialog').last();
    await partialDlg2.locator('[name="fee"]').fill('6000');
    await partialDlg2.getByRole('button', { name: 'Salvar composição' }).click();
    await partialDlg2.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.deal-panel').innerText(), /9\.500,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Cachê conhecido: R\$\s*6\.000,00/);

    // HARM-02 na ficha: Registrar valores individuais pactuados sem rateio + teto 0,01
    await page.locator('#edit-pacts').click();
    const pactsDlg = page.getByRole('dialog').last();
    const pactInputs = pactsDlg.locator('input[name^="pact-"]');
    await pactInputs.nth(0).fill('5000');
    await pactInputs.nth(1).fill('4500,01');
    await pactsDlg.getByRole('button', { name: 'Salvar valores' }).click();
    await pactsDlg.locator('.form-error').waitFor({ state: 'visible' });
    assert.match(await pactsDlg.locator('.form-error').innerText(), /excedem/);
    await pactInputs.nth(1).fill('');
    await pactsDlg.getByRole('button', { name: 'Salvar valores' }).click();
    await pactsDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.deal-panel').innerText(), /Luna Vale: R\$\s*5\.000,00/);
    assert.doesNotMatch(await page.locator('.deal-panel').innerText(), /Duo Maré: R\$/);

    // HARM-03: Modal separado Editar parcelas + teto 0,01 + cancelar não grava
    await page.locator('#edit-installments').click();
    const partsDlg = page.getByRole('dialog').last();
    await partsDlg.locator('[data-action="add-installment"]').click();
    await partsDlg.locator('[data-parcel-amount]').first().fill('9500,01');
    await partsDlg.getByRole('button', { name: 'Salvar parcelas' }).click();
    await partsDlg.locator('.form-error').waitFor({ state: 'visible' });
    assert.match(await partsDlg.locator('.form-error').innerText(), /ultrapassam/);
    await partsDlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await partsDlg.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await partsDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.agreed-payments').innerText(), /Nenhuma parcela combinada/);

    await page.locator('#edit-installments').click();
    const partsDlg2 = page.getByRole('dialog').last();
    await partsDlg2.locator('[data-action="add-installment"]').click();
    await partsDlg2.locator('[data-parcel-amount]').first().fill('9500');
    await partsDlg2.getByRole('button', { name: 'Salvar parcelas' }).click();
    await partsDlg2.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.agreed-payments').innerText(), /9\.500,00.*Total distribuído/s);

    // HARM-03: Revisão conjunta (baixar total de 9500 para 8000 ajustando parcelas juntas)
    await page.locator('#edit-agreement').click();
    const agDlg = page.getByRole('dialog').last();
    await agDlg.locator('[name="total"]').fill('8000');
    await agDlg.getByRole('button', { name: 'Salvar acordo' }).click();
    // Auto-abre ajuste conjunto de parcelas com erro explicativo
    assert.equal(await agDlg.locator('[data-joint-installments]').evaluate(el => el.open), true);
    await agDlg.locator('[data-parcel-amount]').first().fill('8000');
    await agDlg.getByRole('button', { name: 'Salvar acordo' }).click();
    await agDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.deal-panel').innerText(), /8\.000,00/);
    assert.match(await page.locator('.agreed-payments').innerText(), /8\.000,00/);

    // HARM-04: Condições especiais em modal compacto, recolher não apaga, Rider visualizar e foco retorna
    await page.locator('#edit-conditions').click();
    const condDlg = page.getByRole('dialog').last();
    await condDlg.locator('[name="rider"]').fill('Rider Harmonia v1');
    await condDlg.locator('[name="exclusiveOn"]').check();
    await condDlg.locator('[name="exclusivityScope"]').fill('Raio 50km');
    // Recolher e reabrir não apaga
    await condDlg.locator('[name="exclusiveOn"]').uncheck();
    await condDlg.locator('[name="exclusiveOn"]').check();
    assert.equal(await condDlg.locator('[name="exclusivityScope"]').inputValue(), 'Raio 50km');
    await condDlg.getByRole('button', { name: 'Salvar condições' }).click();
    await condDlg.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.h-conditions-panel').innerText(), /Rider Harmonia v1/);
    assert.match(await page.locator('.h-conditions-panel').innerText(), /Raio 50km/);
    await page.locator('[data-action="view-detail-rider"]').first().click();
    const viewRider = page.getByRole('dialog').last();
    assert.match(await viewRider.innerText(), /Rider Harmonia v1/);
    await viewRider.getByRole('button', { name: 'Fechar', exact: true }).click();
    await viewRider.waitFor({ state: 'hidden' });
  });
});

test('HARM-05 / PAR-C01 · sinal, contrato e reuso em modal com desambiguação (artista + evento + data/hora/D+1 + situação) e seleção por ID', async () => {
  await session(desktop, async (page, base) => {
    await role(page, 'ana');
    await page.goto(base + '/#novo/2026-12-17');
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[data-action="open-add-artist"]').click();
    const addDlg = page.getByRole('dialog').last();
    await addDlg.locator('[name="artist"]').selectOption('Duo Maré');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'hidden' });
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Mesmo Evento');
    await form.locator('[name="s0-time"]').fill('22:00');
    await form.locator('[name="s1-time"]').fill('01:00');
    await form.locator('[name="s1-overnight"]').check();
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#confirmation').waitFor();

    // Ficha limpa sem formulário inline
    assert.equal(await page.locator('#confirmation form.evidence-form').count(), 0);

    // Abrir modal Informar sinal -> verificar desambiguação PAR-C01 e default apenas na apresentação atual
    await page.locator('#confirmation [data-panel="signal"]').click();
    const sigDlg = page.getByRole('dialog').last();
    const cards = sigDlg.locator('.h-checkcard');
    assert.equal(await cards.count(), 2);
    assert.match(await cards.nth(0).innerText(), /Luna Vale.*Mesmo Evento · 17\/12\/2026 · 22:00.*Em negociação/s);
    assert.match(await cards.nth(1).innerText(), /Duo Maré.*Mesmo Evento · 17\/12\/2026 · 01:00 · D\+1 \(efetiva 18\/12\/2026\).*Em negociação/s);
    assert.equal(await cards.nth(0).locator('input').isChecked(), true);
    assert.equal(await cards.nth(1).locator('input').isChecked(), false);

    // Erro mantém campos preenchidos; cancelar não grava e retorna foco
    await sigDlg.locator('[name="amount"]').fill('2500');
    await sigDlg.getByRole('button', { name: 'Registrar sinal' }).click();
    await sigDlg.locator('.form-error').waitFor({ state: 'visible' });
    assert.match(await sigDlg.locator('.form-error').innerText(), /valor positivo e a data/);
    assert.equal(await sigDlg.locator('[name="amount"]').inputValue(), '2.500,00');
    await sigDlg.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await sigDlg.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await sigDlg.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.evidence-list').count(), 0);

    // Registrar sinal parcial apenas para Luna Vale (irmã Duo Maré não confirmada!)
    await page.locator('#confirmation [data-panel="signal"]').click();
    const sigDlg2 = page.getByRole('dialog').last();
    await sigDlg2.locator('[name="amount"]').fill('2500');
    await sigDlg2.locator('[name="paidAt"]').fill('02/12/2026');
    await sigDlg2.getByRole('button', { name: 'Registrar sinal' }).click();
    await sigDlg2.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.evidence-list').innerText(), /2\.500,00/);
    assert.match(await page.locator('.siblings a').nth(0).innerText(), /Luna Vale.*Confirmado/s);
    assert.match(await page.locator('.siblings a').nth(1).innerText(), /Duo Maré.*Em negociação/s);

    // Navegar para Duo Maré e ampliar sinal existente em modal sem duplicar registro
    await page.locator('.siblings a').nth(1).click();
    await page.locator('[data-action="reuse-signal"]').click();
    const reuseDlg = page.getByRole('dialog').last();
    assert.match(await reuseDlg.innerText(), /2\.500,00.*Duo Maré.*D\+1/s);
    await reuseDlg.getByRole('button', { name: 'Confirmar ampliação da abrangência' }).click();
    await reuseDlg.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.evidence-list li').count(), 1);
    assert.match(await page.locator('.titleline .badge').innerText(), /Confirmado/);

    // Anexar contrato assinado em modal
    await page.locator('#confirmation [data-panel="contract"]').click();
    const cDlg = page.getByRole('dialog').last();
    await cDlg.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await cDlg.getByRole('button', { name: 'Vincular contrato' }).click();
    await cDlg.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.evidence-list li').count(), 2);
    assert.match(await page.locator('.evidence-list').innerText(), /Contrato assinado/);
    await fits(page);
  });

  // Mobile 320px modal mais denso sem overflow
  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    await role(page, 'ana');
    await page.goto(base + '/#show/sessao');
    await page.locator('#edit-installments').click();
    await page.getByRole('dialog').last().waitFor();
    await fits(page);
    await page.keyboard.press('Escape');
    await page.locator('#confirmation [data-panel="signal"]').click();
    await page.getByRole('dialog').last().waitFor();
    await fits(page);
    await page.keyboard.press('Escape');
  });
});

test('HARM-C01 E2E · editar acordo por apresentação nas fichas A e B persiste cada membro, recarrega coerente e reflete no Comercial e Financeiro', async () => {
  await session(desktop, async (page, base) => {
    await role(page, 'ana');
    await page.goto(base + '/#novo/2026-12-18');
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[data-action="open-add-artist"]').click();
    const addDlg = page.getByRole('dialog').last();
    await addDlg.locator('[name="artist"]').selectOption('Duo Maré');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'hidden' });

    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Festival C01 E2E');
    await form.getByLabel('Por apresentação', { exact: true }).click();
    await form.locator('[name="s0-price"]').fill('5000');
    await form.locator('[name="s1-pricingType"]').selectOption('breakdown');
    await form.locator('[name="s1-fee"]').fill('3000');
    await form.locator('[name="s1-logistics"]').fill('1500');
    await form.locator('[data-action="add-installment"]').click();
    await form.locator('[data-parcel-amount]').first().fill('9500');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#deal-heading').waitFor();

    // Confirmar Ficha A com sinal para provar preservação de evidências
    await page.locator('#confirmation [data-panel="signal"]').click();
    const sigDlg = page.getByRole('dialog').last();
    await sigDlg.locator('[name="amount"]').fill('2000');
    await sigDlg.locator('[name="paidAt"]').fill('02/12/2026');
    await sigDlg.getByRole('button', { name: 'Registrar sinal' }).click();
    await sigDlg.waitFor({ state: 'hidden' });
    const showAUrl = page.url();

    // Ficha A: editar valor de A (5000 -> 6000), validar prévia = 10.500,00, salvar e recarregar
    await page.locator('#edit-agreement').click();
    const agA = page.getByRole('dialog').last();
    await agA.locator('[name="sh-0-price"]').fill('6000');
    assert.match(await agA.locator('[data-agreement-total]').innerText(), /10\.500,00/);
    await agA.getByRole('button', { name: 'Salvar acordo' }).click();
    await acknowledgeBrowserImpact(page);
    await agA.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.deal-panel').innerText(), /10\.500,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Valor comercial desta apresentação\s*R\$\s*6\.000,00/);
    await page.reload();
    await page.locator('#deal-heading').waitFor();
    assert.match(await page.locator('.deal-panel').innerText(), /10\.500,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Valor comercial desta apresentação\s*R\$\s*6\.000,00/);
    assert.equal(await page.locator('.evidence-list li').count(), 1);
    assert.match(await page.locator('.timeline').innerText(), /Valores desta apresentação corrigidos.*6\.000,00/s);

    // Navegar para Ficha B (Duo Maré): editar breakdown de B (3000+1500 -> 4000+2000 = 6000), prévia 12.000,00, salvar e recarregar
    await page.locator('.siblings a').nth(1).click();
    await page.getByRole('heading', { level: 1, name: 'Duo Maré' }).waitFor();
    await page.locator('#deal-heading').waitFor();
    assert.match(await page.locator('.deal-panel').innerText(), /Valor comercial desta apresentação\s*R\$\s*4\.500,00/);
    await page.locator('#edit-agreement').click();
    const agB = page.getByRole('dialog').last();
    await agB.locator('[name="sh-1-fee"]').fill('4000');
    await agB.locator('[name="sh-1-logistics"]').fill('2000');
    assert.match(await agB.locator('[data-agreement-total]').innerText(), /12\.000,00/);
    await agB.getByRole('button', { name: 'Salvar acordo' }).click();
    await acknowledgeBrowserImpact(page);
    await agB.waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('#deal-heading').waitFor();
    const panelB = await page.locator('.deal-panel').innerText();
    assert.match(panelB, /12\.000,00/);
    assert.match(panelB, /Valor comercial desta apresentação\s*R\$\s*6\.000,00/);
    assert.match(panelB, /Cachê e logística separados/);
    assert.match(panelB, /4\.000,00/);
    assert.match(panelB, /2\.000,00/);

    // Reabrir Ficha A e conferir Comercial e Financeiro coerentes
    await page.goto(showAUrl);
    await page.locator('#deal-heading').waitFor();
    assert.match(await page.locator('.deal-panel').innerText(), /12\.000,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Valor comercial desta apresentação\s*R\$\s*6\.000,00/);
    await page.goto(base + '/#comercial');
    await page.locator('.commercial-list').waitFor();
    assert.match(await page.locator('.commercial-list').innerText(), /Festival C01 E2E.*12\.000,00/s);
    const showAId = showAUrl.split('#show/')[1];
    await role(page, 'finance');
    await page.goto(base + '/#financeiro/' + showAId);
    await page.locator('#p03-heading, h1').first().waitFor();
    assert.match(await page.locator('#main').innerText(), /Festival C01 E2E.*6\.000,00/s);
  });
});

test('HARM-C02 E2E · Editar parcelas preserva breakdown e modo individual via continuidade com rascunho de parcelas, e preserva modo single-field inline', async () => {
  await session(desktop, async (page, base) => {
    await role(page, 'ana');

    // 1. Solo breakdown (fee 7000 + logistics 3000 = 10000, parcela 10000)
    await page.goto(base + '/#novo/2026-12-20');
    const soloForm = page.locator('#new-form');
    await soloForm.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await soloForm.locator('[name="clientId"]').selectOption('cliente-norte');
    await soloForm.locator('[name="common-title"]').fill('Solo Split C02');
    await soloForm.locator('[name="s0-pricingType"]').selectOption('breakdown');
    await soloForm.locator('[name="s0-fee"]').fill('7000');
    await soloForm.locator('[name="s0-logistics"]').fill('3000');
    await soloForm.locator('[data-action="add-installment"]').click();
    await soloForm.locator('[data-parcel-amount]').first().fill('10000');
    await soloForm.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#deal-heading').waitFor();

    // Em Editar parcelas: nenhum input global concorrente; excedente auto-abre ação contextual
    await page.locator('#edit-installments').click();
    const pDlg = page.getByRole('dialog').last();
    assert.equal(await pDlg.locator('[data-joint-total-input]').count(), 0);
    await pDlg.locator('[data-parcel-amount]').first().fill('11000');
    await pDlg.getByRole('button', { name: 'Salvar parcelas' }).click();
    await pDlg.locator('.form-error').waitFor({ state: 'visible' });
    assert.equal(await pDlg.locator('[data-joint-price]').evaluate(el => el.open), true);
    await pDlg.locator('[data-action="continue-joint-agreement"]').click();

    // Abre Editar negociação com rascunho 11.000,00 preservado; cancelar não grava
    const agSplitCancel = page.getByRole('dialog').last();
    await agSplitCancel.locator('#r4-editor-heading').waitFor();
    assert.equal(await agSplitCancel.locator('[data-joint-installments]').evaluate(el => el.open), true);
    assert.equal(await agSplitCancel.locator('[data-parcel-amount]').first().inputValue(), '11.000,00');
    await agSplitCancel.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await agSplitCancel.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.deal-panel').innerText(), /10\.000,00/);

    // Revisão conjunta legítima: baixar para 6500 + 2500 = 9000 com parcela 9000 preservando breakdown (rejeita 9000,01)
    await page.locator('#edit-installments').click();
    const pDlg2 = page.getByRole('dialog').last();
    await pDlg2.locator('[data-parcel-amount]').first().fill('9000,01');
    await pDlg2.locator('[data-joint-price] summary').click();
    await pDlg2.locator('[data-action="continue-joint-agreement"]').click();
    const agSplit = page.getByRole('dialog').last();
    await agSplit.locator('#r4-editor-heading').waitFor();
    await agSplit.locator('[name="fee"]').fill('6500');
    await agSplit.locator('[name="logistics"]').fill('2500');
    await agSplit.getByRole('button', { name: 'Salvar acordo' }).click();
    await agSplit.locator('.form-error').waitFor({ state: 'visible' });
    assert.match(await agSplit.locator('.form-error').innerText(), /ultrapassam/);
    await agSplit.locator('[data-parcel-amount]').first().fill('9000');
    await agSplit.getByRole('button', { name: 'Salvar acordo' }).click();
    await agSplit.waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('#deal-heading').waitFor();
    const splitPanel = await page.locator('.deal-panel').innerText();
    assert.match(splitPanel, /9\.000,00/);
    assert.match(splitPanel, /Cachê e logística separados/);
    assert.match(splitPanel, /6\.500,00/);
    assert.match(splitPanel, /2\.500,00/);
    assert.match(await page.locator('.agreed-payments').innerText(), /9\.000,00.*Total distribuído/s);

    // 2. Multi-artista individual (5000 + 4500 = 9500): Editar parcelas leva à negociação com rascunho 8000 e atualiza A=4000, B=4000 sem virar pacote global
    await page.goto(base + '/#novo/2026-12-21');
    const indForm = page.locator('#new-form');
    await indForm.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await indForm.locator('[data-action="open-add-artist"]').click();
    const addDlg = page.getByRole('dialog').last();
    await addDlg.locator('[name="artist"]').selectOption('Duo Maré');
    await addDlg.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await addDlg.waitFor({ state: 'hidden' });
    await indForm.locator('[name="clientId"]').selectOption('cliente-norte');
    await indForm.locator('[name="common-title"]').fill('Multi Ind C02');
    await indForm.getByLabel('Por apresentação', { exact: true }).click();
    await indForm.locator('[name="s0-price"]').fill('5000');
    await indForm.locator('[name="s1-price"]').fill('4500');
    await indForm.locator('[data-action="add-installment"]').click();
    await indForm.locator('[data-parcel-amount]').first().fill('9500');
    await indForm.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#deal-heading').waitFor();

    await page.locator('#edit-installments').click();
    const pInd = page.getByRole('dialog').last();
    assert.equal(await pInd.locator('[data-joint-total-input]').count(), 0);
    await pInd.locator('[data-parcel-amount]').first().fill('8000');
    await pInd.locator('[data-joint-price] summary').click();
    await pInd.locator('[data-action="continue-joint-agreement"]').click();
    const agInd = page.getByRole('dialog').last();
    await agInd.locator('#r4-editor-heading').waitFor();
    assert.equal(await agInd.locator('input[name="priceMode"][value="individual"]').isChecked(), true);
    assert.equal(await agInd.locator('[data-parcel-amount]').first().inputValue(), '8.000,00');
    await agInd.locator('[name="sh-0-price"]').fill('4000');
    await agInd.locator('[name="sh-1-price"]').fill('4000');
    await agInd.getByRole('button', { name: 'Salvar acordo' }).click();
    await agInd.waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('#deal-heading').waitFor();
    assert.match(await page.locator('.deal-panel').innerText(), /Por apresentação/);
    assert.match(await page.locator('.deal-panel').innerText(), /8\.000,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Valor comercial desta apresentação\s*R\$\s*4\.000,00/);
    assert.match(await page.locator('.agreed-payments').innerText(), /8\.000,00.*Total distribuído/s);
    await page.locator('.siblings a').nth(1).click();
    await page.locator('#deal-heading').waitFor();
    assert.match(await page.locator('.deal-panel').innerText(), /Valor comercial desta apresentação\s*R\$\s*4\.000,00/);

    // 3. Solo client (single-field): ajuste conjunto inline em Editar parcelas preserva modo client e valida teto 0,01
    await page.goto(base + '/#novo/2026-12-22');
    const cliForm = page.locator('#new-form');
    await cliForm.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await cliForm.locator('[name="clientId"]').selectOption('cliente-norte');
    await cliForm.locator('[name="common-title"]').fill('Solo Client C02');
    await cliForm.locator('[name="s0-pricingType"]').selectOption('client');
    await cliForm.locator('[name="s0-fee"]').fill('5000');
    await cliForm.locator('[data-action="add-installment"]').click();
    await cliForm.locator('[data-parcel-amount]').first().fill('5000');
    await cliForm.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#deal-heading').waitFor();

    await page.locator('#edit-installments').click();
    const pCli = page.getByRole('dialog').last();
    await pCli.locator('[data-joint-price] summary').click();
    await pCli.locator('[data-joint-total-input]').fill('5500');
    await pCli.locator('[data-parcel-amount]').first().fill('5500,01');
    await pCli.getByRole('button', { name: 'Salvar parcelas' }).click();
    await pCli.locator('.form-error').waitFor({ state: 'visible' });
    assert.match(await pCli.locator('.form-error').innerText(), /ultrapassam/);
    await pCli.locator('[data-parcel-amount]').first().fill('5500');
    await pCli.getByRole('button', { name: 'Salvar parcelas' }).click();
    await pCli.waitFor({ state: 'hidden' });
    const cliPanel = await page.locator('.deal-panel').innerText();
    assert.match(cliPanel, /Logística por conta do cliente/);
    assert.match(cliPanel, /5\.500,00/);
    assert.match(await page.locator('.agreed-payments').innerText(), /5\.500,00.*Total distribuído/s);
  });
});
