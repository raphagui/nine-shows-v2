import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

let environment;
before(async () => { environment = await setup(); });
after(async () => { await environment?.close(); });

async function session(device, fn) {
  const { browser, base } = environment;
  const { page, context, check } = await open(browser, base, device);
  page.setDefaultTimeout(7000);
  try {
    await fn(page, base);
    check();
  } finally {
    await context.close();
  }
}

for (const [name, device] of [['desktop 1440×900', desktop], ['celular 390×844 com toque', mobile]]) {
  test('S72 · cadastro, erro, busca, confirmação e retorno à Agenda — ' + name, async () => {
    await session(device, async (page, base) => {
      const interact = locator => name.startsWith('celular') ? locator.tap() : locator.click();
      await fits(page);
      await interact(page.getByRole('link', { name: 'Nova negociação' }));
      const title = page.getByLabel('Nome do evento');
      await title.fill('Mostra Celeste P01');
      await interact(page.getByRole('button', { name: 'Salvar negociação' }));
      assert.match(await page.locator('.form-error').innerText(), /artista/);
      assert.equal(await title.inputValue(), 'Mostra Celeste P01');
      await page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
      await page.getByLabel('Cliente da carteira').selectOption('cliente-norte');
      await page.getByLabel('Local compartilhado').selectOption('estacao');
      assert.match(await page.getByLabel('Endereço deste Show').inputValue(), /Praça Inventada/);
      await page.getByLabel('Data comercial').fill('2026-12-31');
      await page.getByLabel('Horário da apresentação').fill('00:00');
      assert.equal(await page.getByLabel('Madrugada seguinte').isChecked(), false);
      assert.match(await page.locator('[data-night]').innerText(), /marque Madrugada seguinte/);
      await interact(page.getByLabel('Madrugada seguinte'));
      assert.match(await page.locator('[data-night]').innerText(), /01\/01\/2027/);
      await fits(page);
      await interact(page.getByRole('button', { name: 'Salvar negociação' }));
      await page.getByRole('heading', { name: 'Mostra Celeste P01' }).waitFor();
      const detailURL = page.url();
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Em negociação');
      await interact(page.getByRole('button', { name: 'Informar sinal', exact: true }));
      const signal = page.locator('[data-form="signal"]');
      await signal.getByLabel('Valor do sinal ocorrido').fill('500,50');
      await interact(signal.getByRole('button', { name: 'Registrar sinal' }));
      assert.match(await signal.locator('.form-error').innerText(), /data do pagamento/);
      assert.equal(await signal.getByLabel('Valor do sinal ocorrido').inputValue(), '500,50');
      await signal.getByLabel('Data do pagamento').fill('2026-12-02');
      await interact(signal.getByRole('button', { name: 'Registrar sinal' }));
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Confirmado');
      assert.match(await page.locator('.evidence-list').innerText(), /Aguardando conferência · sem baixa de caixa/);
      await interact(page.getByRole('button', { name: 'Simular sinal não localizado' }));
      assert.match(await page.locator('.evidence-list').innerText(), /Sinal não localizado/);
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Confirmado');
      await interact(page.getByText('Editar local e contato', { exact: true }));
      const local = page.locator('[data-form="location"]');
      await local.getByLabel('Contato deste Show').fill('palco-celeste@example.test');
      await interact(local.getByRole('button', { name: 'Salvar local e contato' }));
      await page.getByText('palco-celeste@example.test', { exact: true }).waitFor();
      await interact(page.getByRole('link', { name: 'Ver resumo na Agenda' }));
      assert.match(await page.locator('.summary-detail').innerText(), /01\/01\/2027/);
      assert.doesNotMatch(await page.locator('.summary-detail').innerText(), /Coletivo Prisma|500,50/);
      await interact(page.getByRole('navigation').getByRole('link', { name: 'Comercial' }));
      const search = page.getByRole('searchbox');
      await search.fill('nenhum resultado P01');
      await page.getByText('Nenhum resultado', { exact: true }).waitFor();
      await search.fill('Celeste');
      assert.equal(await page.locator('.commercial-row').count(), 1);
      await interact(page.locator('.commercial-row'));
      assert.equal(page.url(), detailURL);
      await page.reload();
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Confirmado');
      await fits(page);
      await interact(page.getByRole('navigation').getByRole('link', { name: 'Agenda' }));
      await interact(page.getByRole('button', { name: /31 de dezembro/ }));
      await page.getByRole('link', { name: 'Mostra Celeste P01' }).waitFor();
      await fits(page);
      assert.ok(page.url().startsWith(base));
    });
  });

  test('S80/S81 · radar em cadastro e Agenda, edição e desfecho — ' + name, async () => {
    await session(device, async (page, base) => {
      const interact = locator => name.startsWith('celular') ? locator.tap() : locator.click();
      const overnight = page.getByRole('article').filter({ has: page.getByRole('link', { name: 'Virada no Mirante', exact: true }) });
      await interact(overnight.locator('summary').filter({ hasText: 'Possível sobreposição' }));
      assert.match(await overnight.innerText(), /Palco Amanhecer.*D\+1|Palco Amanhecer.*03\/12/s);
      assert.match(await overnight.innerText(), /Logística entre cidades a verificar/);
      await interact(page.getByRole('link', { name: 'Nova negociação' }));
      await page.getByLabel('Nome do evento').fill('Ensaio em sobreposição');
      await page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
      await page.getByLabel('Horário da apresentação').fill('03:15');
      await interact(page.getByLabel('Madrugada seguinte'));
      assert.match(await page.locator('[data-radar]').innerText(), /Possível sobreposição/);
      await interact(page.getByRole('button', { name: 'Salvar negociação' }));
      await interact(page.getByRole('button', { name: 'Anexar contrato assinado' }));
      const contract = page.locator('[data-form="contract"]');
      await interact(contract.getByLabel(/representa um contrato/));
      await interact(contract.getByRole('button', { name: 'Vincular contrato' }));
      assert.match(await contract.locator('.form-error').innerText(), /Anexe/);
      if (name.startsWith('celular')) {
        await interact(contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }));
      } else {
        await contract.getByLabel('Arquivo assinado de teste').setInputFiles('fixtures/contrato-assinado-sintetico.txt');
      }
      await interact(contract.getByRole('button', { name: 'Vincular contrato' }));
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Confirmado');

      await page.goto(base + '/#show/virada');
      await interact(page.getByText('Editar data e horário', { exact: true }));
      const schedule = page.locator('[data-form="schedule"]');
      await schedule.getByLabel('Horário da apresentação').fill('05:30');
      assert.doesNotMatch(await schedule.locator('[data-radar]').innerText(), /Possível sobreposição/);
      await interact(schedule.getByRole('button', { name: 'Salvar horário' }));
      assert.match(await page.locator('.schedule-summary').innerText(), /05:30/);
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Confirmado');
      assert.doesNotMatch(await page.locator('.editor-radar').first().innerText(), /Possível sobreposição/);
      await page.goto(base + '/#agenda');
      await interact(page.getByRole('button', { name: 'Dia', exact: true }));
      const moved = page.getByRole('article').filter({ has: page.getByRole('link', { name: 'Virada no Mirante', exact: true }) });
      assert.match(await moved.innerText(), /05:30/);
      assert.doesNotMatch(await moved.locator('summary').innerText(), /Possível sobreposição/);
      await interact(page.getByRole('button', { name: 'Lista', exact: true }));
      await page.getByRole('heading', { name: 'Programação do mês' }).waitFor();
      await page.goto(base + '/#show/virada');
      await interact(page.getByText('Adiar apresentação', { exact: true }));
      const postpone = page.locator('[data-form="phase"]').filter({ has: page.getByRole('button', { name: 'Confirmar adiamento' }) });
      await postpone.getByLabel('Observação').fill('Sem encaixe após negociação.');
      await interact(postpone.getByRole('button', { name: 'Confirmar adiamento' }));
      assert.equal(await page.locator('.section-head .badge').innerText(), 'Adiado');
      assert.match(await page.locator('.timeline').innerText(), /Sem encaixe após negociação/);
      assert.match(await page.locator('.evidence-list').innerText(), /Sinal informado/);
      await fits(page);
    });
  });
}

test('S66/S70/S71 · papéis, link direto, endereço local, teclado e reset', async () => {
  await session(desktop, async (page, base) => {
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').innerText(), 'Ir para o conteúdo');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator(':focus').getAttribute('id'), 'main');
    await page.locator('[data-date="2026-12-02"]').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator(':focus').getAttribute('data-date'), '2026-12-03');
    await page.getByRole('link', { name: 'Palco Amanhecer' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Palco Amanhecer' }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Abrir ficha comercial' }).count(), 0);
    assert.doesNotMatch(await page.locator('#main').innerText(), /Estúdio Leste|8.100|4.900|example.test/);
    await page.goto(base + '/#show/amanhecer');
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
    await role(page, 'artist');
    await page.goto(base + '/#resumo/aurora');
    assert.match(await page.locator('main').innerText(), /Meu valor autorizado\s+R\$\s*7\.400,00/);
    await page.goto(base + '/#resumo/jardim');
    assert.match(await page.locator('main').innerText(), /Valor desconhecido/);
    await page.goto(base + '/#resumo/sessao');
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
    await role(page, 'manager');
    await page.getByText(/Campos e alçadas contextuais/).waitFor();
    await page.goto(base + '/#show/aurora');
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
    await role(page, 'admin');
    await page.goto(base + '/#show/aurora');
    await page.getByText('Editar local e contato', { exact: true }).click();
    const local = page.locator('[data-form="location"]');
    await local.getByLabel('Endereço deste Show').fill('Endereço sintético alterado');
    await local.getByLabel('Contato deste Show').fill('contato-sintetico@example.test');
    await local.getByRole('button', { name: 'Salvar local e contato' }).click();
    assert.match(await page.locator('.detail-main').innerText(), /Endereço sintético alterado/);
    await page.getByRole('navigation').getByRole('link', { name: 'Agenda' }).click();
    await page.getByRole('link', { name: 'Nova negociação' }).click();
    await page.getByLabel('Local compartilhado').selectOption('aurora');
    assert.match(await page.getByLabel('Endereço deste Show').inputValue(), /Alameda Cenário/);
    await page.getByLabel('Vendedor responsável').selectOption('bruno');
    const clients = await page.getByLabel('Cliente da carteira').innerText();
    assert.match(clients, /Estúdio Leste/);
    assert.doesNotMatch(clients, /Coletivo Prisma/);
    await page.locator('.profile summary').click();
    await page.getByRole('button', { name: 'Reiniciar dados sintéticos' }).click();
    await page.getByRole('button', { name: 'Reiniciar', exact: true }).click();
    await page.getByRole('heading', { name: 'Agenda de Shows' }).waitFor();
    await page.goto(base + '/#show/aurora');
    assert.doesNotMatch(await page.locator('.detail-main').innerText(), /Endereço sintético alterado/);
  });
});

test('S27/S29/S30/S75 · pacote parcial, expirada recuperável, sem data e cancelamento localizado', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#comercial');
    await page.getByLabel('Filtrar situação comercial').selectOption('undated');
    await page.getByRole('link', { name: /Proposta Sala Aberta/ }).waitFor();
    await page.goto(base + '/#show/pacote-b');
    assert.match(await page.locator('.deal-panel').innerText(), /21\.000,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Não atribuído · valor desconhecido/);
    await page.getByText('Recuperar negociação', { exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar retomada' }).click();
    assert.equal(await page.locator('.section-head .badge').innerText(), 'Em negociação');
    assert.match(await page.locator('.timeline').innerText(), /Negociação expirada/);
    await page.goto(base + '/#show/pacote-c');
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    const contract = page.locator('[data-form="contract"]');
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await contract.getByRole('button', { name: 'Vincular contrato' }).click();
    assert.equal(await page.locator('.section-head .badge').innerText(), 'Confirmado');
    await page.getByText('Cancelar apresentação', { exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
    assert.equal(await page.locator('.section-head .badge').innerText(), 'Cancelado');
    assert.equal(await page.locator('.siblings a[href="#show/pacote-a"] .badge').innerText(), 'Confirmado');
    assert.equal(await page.locator('.siblings a[href="#show/pacote-b"] .badge').innerText(), 'Em negociação');
    assert.match(await page.locator('.evidence-list').innerText(), /3\.000,00/);
    await page.goto(base + '/#novo/2026-12-06');
    await page.getByLabel('Nome do evento').fill('Festival Solo A');
    await page.getByLabel('Artista', { exact: true }).selectOption('Luna Vale');
    assert.match(await page.locator('[data-radar]').innerText(), /Indisponibilidade expressa · variante P01/);
    await page.getByRole('button', { name: 'Adicionar outra apresentação' }).click();
    assert.equal(await page.getByLabel('Nome do evento').first().inputValue(), 'Festival Solo A');
    await page.getByLabel('Nome do evento').last().fill('Festival Solo B');
    await page.getByLabel('Data comercial').last().fill('2026-12-07');
    await page.getByLabel('Valor global negociado').fill('21000');
    await page.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.getByRole('button', { name: 'Informar sinal' }).click();
    const signal = page.locator('[data-form="signal"]');
    await signal.getByRole('button', { name: 'Selecionar todas as ativas' }).click();
    await signal.getByLabel('Valor do sinal ocorrido').fill('3000');
    await signal.getByLabel('Data do pagamento').fill('2026-12-02');
    await signal.getByRole('button', { name: 'Registrar sinal' }).click();
    assert.deepEqual(await page.locator('.siblings .badge').allTextContents(), ['Confirmado', 'Confirmado']);
    assert.equal(await page.locator('.evidence-list li').count(), 1);
  });
});
