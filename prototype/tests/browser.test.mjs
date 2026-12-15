import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { seed } from '../src/seed.mjs';
import { acknowledgeBrowserImpact, desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

let environment;
before(async () => { environment = await setup(); });
after(async () => { await environment?.close(); });

async function afterWrite(page, action) {
  await action;
  // Allow the submit event and its result to reach the DOM before reading it.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
  await page.locator('html:not([data-saving])').waitFor({ state: 'attached' });
}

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
      await interact(page.getByRole('link', { name: 'Novo Show' }));
      const title = page.locator('[name="common-title"]');
      await title.fill('Mostra Celeste P01');
      await page.locator('[name="clientId"]').selectOption('cliente-norte');
      await afterWrite(page, interact(page.getByRole('button', { name: 'Salvar negociação' })));
      assert.match(await page.locator('.form-error').innerText(), /artista/);
      assert.equal(await title.inputValue(), 'Mostra Celeste P01');
      await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
      await page.locator('[name="common-venueId"]').selectOption('estacao');
      await interact(page.locator('.r5-venue-override > summary'));
      assert.match(await page.locator('[name="common-address"]').inputValue(), /Praça Inventada/);
      await page.getByLabel('Data do evento', { exact: true }).fill('31/12/2026');
      await page.getByLabel('Horário da apresentação').fill('00:00');
      assert.equal(await page.getByLabel('Madrugada seguinte').isChecked(), false);
      assert.match(await page.locator('[data-night]').innerText(), /madrugada seguinte/);
      await interact(page.getByLabel('Madrugada seguinte'));
      assert.match(await page.locator('[data-night-effective]').innerText(), /01\/01\/2027/);
      await fits(page);
      await afterWrite(page, interact(page.getByRole('button', { name: 'Salvar negociação' })));
      await page.getByRole('heading', { name: 'Mostra Celeste P01' }).waitFor();
      const detailURL = page.url();
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Em negociação');
      await afterWrite(page, interact(page.getByRole('button', { name: 'Informar sinal', exact: true })));
      const signal = page.locator('[data-form="signal"]');
      await signal.getByLabel('Valor do sinal ocorrido').fill('500,50');
      await afterWrite(page, interact(signal.getByRole('button', { name: 'Registrar sinal' })));
      assert.match(await signal.locator('.form-error').innerText(), /data do pagamento/);
      assert.equal(await signal.getByLabel('Valor do sinal ocorrido').inputValue(), '500,50');
      await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
      await afterWrite(page, interact(signal.getByRole('button', { name: 'Registrar sinal' })));
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
      assert.match(await page.locator('.evidence-list').innerText(), /Aguardando conferência/);
      assert.equal(await page.locator('[data-action="signal-check"]').count(), 0);
      const showId = detailURL.split('#show/')[1];
      await role(page, 'finance');
      await page.goto(base + '/#financeiro/' + showId);
      await interact(page.getByRole('button', { name: 'Recebimentos', exact: true }));
      await interact(page.getByRole('button', { name: /Mais ações · Sinal informado/ }));
      await interact(page.getByRole('menuitem', { name: 'Não localizado', exact: true }));
      await interact(page.getByRole('button', { name: 'Salvar conferência', exact: true }));
      await page.getByText('Conferência do sinal registrada.', { exact: true }).first().waitFor();
      await role(page, 'ana');
      await page.goto(detailURL);
      await page.locator('[data-signal-status]').waitFor();
      assert.match(await page.locator('.evidence-list').innerText(), /Sinal não localizado/);
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
      await interact(page.locator('#edit-location'));
      const local = page.locator('[data-form="location"]');
      await local.getByLabel('Endereço deste Show').fill('Endereço do Palco Celeste de Teste');
      await afterWrite(page, interact(local.getByRole('button', { name: 'Salvar local e contato' })));
      await page.getByText('Endereço do Palco Celeste de Teste', { exact: true }).waitFor();
      await interact(page.getByRole('link', { name: 'Resumo na Agenda' }));
      assert.match(await page.locator('.summary-detail').innerText(), /01\/01\/2027/);
      assert.doesNotMatch(await page.locator('.summary-detail').innerText(), /Coletivo Prisma|500,50/);
      await interact(page.getByRole('navigation').getByRole('link', { name: 'Comercial' }));
      const search = page.getByRole('searchbox');
      await search.fill('nenhum resultado P01');
      await page.getByText('Nenhum resultado', { exact: true }).waitFor();
      await search.fill('Celeste');
      assert.equal(await page.locator('.commercial-row').count(), 1);
      await interact(page.locator('.commercial-row').getByRole('link', { name: 'Mostra Celeste P01' }));
      assert.equal(page.url(), detailURL);
      await page.reload();
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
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
      const overnight = page.getByRole('article').filter({ has: page.getByRole('link', { name: /Virada no Mirante/ }) });
      await interact(overnight.locator('summary'));
      assert.match(await overnight.innerText(), /Palco Amanhecer.*D\+1|Palco Amanhecer.*03\/12/s);
      assert.match(await overnight.innerText(), /Logística entre cidades a verificar/);
      await interact(page.getByRole('link', { name: 'Novo Show' }));
      await page.locator('[name="common-title"]').fill('Ensaio em sobreposição');
      await page.locator('[name="clientId"]').selectOption('cliente-norte');
      await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
      await page.getByLabel('Horário da apresentação').fill('03:15');
      await interact(page.getByLabel('Madrugada seguinte'));
      assert.match(await page.locator('[data-radar]').innerText(), /Possível sobreposição/);
      await afterWrite(page, interact(page.getByRole('button', { name: 'Salvar negociação' })));
      await interact(page.getByRole('button', { name: 'Anexar contrato assinado' }));
      const contract = page.locator('[data-form="contract"]');
      await interact(contract.getByLabel(/representa um contrato/));
      await afterWrite(page, interact(contract.getByRole('button', { name: 'Vincular contrato' })));
      assert.match(await contract.locator('.form-error').innerText(), /Anexe/);
      if (name.startsWith('celular')) {
        await interact(contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }));
      } else {
        await contract.getByLabel('Arquivo assinado de teste').setInputFiles('fixtures/contrato-assinado-sintetico.txt');
      }
      await afterWrite(page, interact(contract.getByRole('button', { name: 'Vincular contrato' })));
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');

      await page.goto(base + '/#show/virada');
      await interact(page.locator('#edit-schedule'));
      const schedule = page.locator('[data-form="schedule"]');
      await schedule.getByLabel('Horário da apresentação').fill('05:30');
      assert.doesNotMatch(await schedule.locator('[data-radar]').innerText(), /Possível sobreposição/);
      await afterWrite(page, interact(schedule.getByRole('button', { name: 'Salvar horário' })));
      assert.match(await page.locator('.schedule-summary').innerText(), /05:30/);
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
      assert.doesNotMatch(await page.locator('.editor-radar').first().innerText(), /Possível sobreposição/);
      await page.goto(base + '/#agenda');
      await interact(page.getByRole('button', { name: 'Dia', exact: true }));
      const moved = page.getByRole('article').filter({ has: page.getByRole('link', { name: /Virada no Mirante/ }) });
      assert.match(await moved.innerText(), /05:30/);
      assert.doesNotMatch(await moved.locator('.row-tags').innerText(), /Possível sobreposição/);
      await interact(page.getByRole('button', { name: 'Lista', exact: true }));
      await page.getByRole('heading', { name: 'Programação do mês' }).waitFor();
      await page.goto(base + '/#show/virada');
      await interact(page.getByText('Adiar apresentação', { exact: true }));
      const postpone = page.locator('[data-form="phase"]').filter({ has: page.getByRole('button', { name: 'Confirmar adiamento' }) });
      await postpone.getByLabel('Observação').fill('Sem encaixe após negociação.');
      await afterWrite(page, interact(postpone.getByRole('button', { name: 'Confirmar adiamento' })));
      await acknowledgeBrowserImpact(page);
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Adiado');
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
    assert.match(await page.locator('main').innerText(), /Total a definir/);
    await page.goto(base + '/#resumo/sessao');
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
    await role(page, 'manager');
    await page.getByText(/Campos e alçadas contextuais/).waitFor();
    await page.goto(base + '/#show/aurora');
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
    await role(page, 'admin');
    await page.goto(base + '/#show/aurora');
    await page.locator('#edit-location').click();
    const local = page.locator('[data-form="location"]');
    await local.getByLabel('Endereço deste Show').fill('Endereço sintético alterado');
    assert.equal(await local.getByLabel('Contato deste Show').count(), 0);
    await afterWrite(page, local.getByRole('button', { name: 'Salvar local e contato' }).click());
    assert.match(await page.locator('.detail-body').innerText(), /Endereço sintético alterado/);
    await page.getByRole('navigation').getByRole('link', { name: 'Agenda' }).click();
    await page.getByRole('link', { name: 'Novo Show' }).click();
    await page.locator('[name="common-venueId"]').selectOption('aurora');
    await page.locator('.r5-venue-override > summary').click();
    assert.match(await page.locator('[name="common-address"]').inputValue(), /Alameda Cenário/);
    await page.locator('.owner-context > summary').click();
    await page.locator('[name="owner"]').selectOption('bruno');
    const clients = await page.locator('[name="clientId"]').innerText();
    assert.match(clients, /Estúdio Leste/);
    assert.doesNotMatch(clients, /Coletivo Prisma/);
    await page.locator('.profile summary').click();
    await page.getByRole('button', { name: 'Reiniciar dados sintéticos' }).click();
    await page.getByRole('button', { name: 'Reiniciar', exact: true }).click();
    await page.locator('.flash').getByText('Cenários sintéticos restaurados.', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Agenda', exact: true }).waitFor();
    await page.goto(base + '/#show/aurora');
    assert.doesNotMatch(await page.locator('.detail-body').innerText(), /Endereço sintético alterado/);
  });
});

test('S27/S29/S30/S75 · pacote parcial, expirada recuperável, sem data e cancelamento localizado', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#comercial');
    await page.getByRole('button', { name: 'Sem data' }).click();
    await page.getByRole('link', { name: /Proposta Sala Aberta/ }).waitFor();
    await page.goto(base + '/#show/pacote-b');
    assert.match(await page.locator('.deal-panel').innerText(), /21\.000,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /Não atribuído/);
    await page.getByText('Recuperar negociação', { exact: true }).click();
    await afterWrite(page, page.getByRole('button', { name: 'Salvar recuperação' }).click());
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Em negociação');
    assert.match(await page.locator('.timeline').innerText(), /Negociação expirada/);
    await page.goto(base + '/#show/pacote-c');
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    const contract = page.locator('[data-form="contract"]');
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await afterWrite(page, contract.getByRole('button', { name: 'Vincular contrato' }).click());
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
    await page.getByText('Cancelar apresentação', { exact: true }).click();
    await afterWrite(page, page.getByRole('button', { name: 'Confirmar cancelamento' }).click());
    await acknowledgeBrowserImpact(page);
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Cancelado');
    assert.equal(await page.locator('.siblings a[href="#show/pacote-a"] .badge').innerText(), 'Confirmado');
    assert.equal(await page.locator('.siblings a[href="#show/pacote-b"] .badge').innerText(), 'Em negociação');
    assert.match(await page.locator('.evidence-list').innerText(), /3\.000,00/);
    await page.goto(base + '/#novo/2026-12-06');
    await page.locator('[name="common-title"]').fill('Festival Solo A');
    await page.locator('[name="clientId"]').selectOption('cliente-norte');
    await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
    assert.match(await page.locator('[data-radar]').innerText(), /Indisponibilidade expressa · 06\/12/);
    await page.locator('[data-action="open-add-presentation"]').click();
    const pd = page.getByRole('dialog').last();
    await pd.locator('[name="artist"]').selectOption('Luna Vale');
    await pd.locator('[name="title"]').fill('Festival Solo B');
    await pd.locator('[name="date"]').fill('07/12/2026');
    await pd.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await pd.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[name="common-title"]').inputValue(), 'Festival Solo A');
    await page.locator('[name="total"]').fill('21000');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).click());
    await page.getByRole('button', { name: 'Informar sinal' }).click();
    const signal = page.locator('[data-form="signal"]');
    await signal.getByRole('button', { name: 'Selecionar todas as ativas' }).click();
    await signal.getByLabel('Valor do sinal ocorrido').fill('3000');
    await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
    await afterWrite(page, signal.getByRole('button', { name: 'Registrar sinal' }).click());
    assert.deepEqual(await page.locator('.siblings .badge').allTextContents(), ['Confirmado', 'Confirmado']);
    assert.equal(await page.locator('.evidence-list li').count(), 1);
  });
});

test('R01/R06 · lista padrão por carteira, expiração, data histórica e recuperação', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#comercial');
    assert.equal(await page.getByRole('button', { name: /Em andamento/ }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('link', { name: 'Mostra de Novembro' }).count(), 0);
    assert.equal(await page.getByRole('columnheader', { name: 'Responsável' }).count(), 0);
    await page.getByRole('button', { name: 'Histórico' }).click();
    await page.getByRole('link', { name: 'Mostra de Novembro' }).click();
    await page.getByText('Recuperar negociação', { exact: true }).click();
    const recovery = page.locator('[data-form="phase"]');
    await recovery.getByLabel('Data do evento', { exact: true }).fill('28/11/2026');
    await afterWrite(page, recovery.getByRole('button', { name: 'Salvar recuperação' }).click());
    assert.match(await recovery.locator('.form-error').innerText(), /fechamento histórico/);
    await page.getByRole('button', { name: 'Registrar fechamento histórico' }).click();
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    const contract = page.locator('[data-form="contract"]');
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await afterWrite(page, contract.getByRole('button', { name: 'Vincular contrato' }).click());
    assert.match(await page.locator('.titleline').innerText(), /Fechamento histórico/);
    assert.match(await page.locator('.schedule-summary').innerText(), /28\/11\/2026/);
    assert.match(await page.locator('.timeline').innerText(), /Negociação expirada/);
    await page.goto(base + '/#show/pacote-b');
    await page.getByText('Recuperar negociação', { exact: true }).click();
    await afterWrite(page, page.getByRole('button', { name: 'Salvar recuperação' }).click());
    assert.match(await page.locator('.schedule-summary').innerText(), /Sem data/);
    await page.getByText('Data anterior · 29/11/2026', { exact: true }).waitFor();
    await page.goto(base + '/#comercial');
    await page.getByRole('button', { name: /Sem data/ }).click();
    await page.getByRole('link', { name: 'Circuito Brisa · segunda noite' }).waitFor();
    await page.goto(base + '/#agenda');
    await page.getByRole('button', { name: 'Período anterior' }).click();
    await page.locator('[data-date="2026-11-28"]').click();
    assert.equal(await page.getByRole('link', { name: 'Mostra de Novembro' }).count(), 0);
  });
});

test('R02/R07 · celular reagenda e corrige com preservação dos fatos e do catálogo', async () => {
  await session(mobile, async (page, base) => {
    await page.goto(base + '/#show/virada');
    await page.getByText('Adiar apresentação', { exact: true }).tap();
    await afterWrite(page, page.getByRole('button', { name: 'Confirmar adiamento' }).tap());
    await acknowledgeBrowserImpact(page);
    assert.match(await page.locator('.schedule-summary').innerText(), /Sem data/);
    assert.match(await page.locator('.evidence-list').innerText(), /Sinal informado/);
    await page.goto(base + '/#agenda');
    assert.equal(await page.getByRole('link', { name: 'Virada no Mirante' }).count(), 0);
    await page.goto(base + '/#show/virada');
    await page.getByText('Reagendar apresentação', { exact: true }).tap();
    const phase = page.locator('[data-form="phase"]');
    await afterWrite(page, phase.getByRole('button', { name: 'Salvar reagendamento' }).tap());
    await acknowledgeBrowserImpact(page);
    assert.match(await phase.locator('.form-error').innerText(), /data acordada/);
    await phase.getByLabel('Data do evento', { exact: true }).fill('20/12/2026');
    await phase.getByLabel('Horário da apresentação').fill('18:30');
    await afterWrite(page, phase.getByRole('button', { name: 'Salvar reagendamento' }).tap());
    await acknowledgeBrowserImpact(page);
    assert.match(await page.locator('.titleline').innerText(), /Confirmado/);
    assert.match(await page.locator('.schedule-summary').innerText(), /20\/12\/2026/);
    await page.locator('#edit-identity').tap();
    await page.getByLabel('Nome do evento').fill('Virada no Mirante · revisão');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar nome do evento' }).tap());
    await page.locator('#edit-client').tap();
    const client = page.locator('[data-form="client"]');
    await client.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
    await afterWrite(page, client.getByRole('button', { name: 'Salvar troca de cliente' }).tap());
    await acknowledgeBrowserImpact(page);
    await page.locator('#edit-agreement').tap();
    const agreement = page.locator('[data-form="agreement"]');
    await agreement.locator('[name="price"]').fill('9870,15');
    await afterWrite(page, agreement.getByRole('button', { name: 'Salvar acordo' }).tap());
    await acknowledgeBrowserImpact(page);
    assert.match(await page.locator('.mobile-value').innerText(), /9\.870,15/);
    assert.match(await page.locator('.evidence-list').innerText(), /500,00/);
    assert.match(await page.locator('.timeline').innerText(), /Valores desta apresentação corrigidos.*Cliente do acordo substituído.*Nome do evento corrigido/s);
    assert.equal(await page.locator('.client-detail-name').innerText(), 'Projeto Jardim Sonoro');
    assert.match(page.url(), /#show\/virada$/);
    await fits(page);
  });
});

test('R04/R05/S82 · mês com radar, data pt-BR por teclado e confirmação incompatível', async () => {
  await session({ ...desktop, viewport: { width: 1024, height: 900 }, locale: 'en-US' }, async (page, base) => {
    const dec02 = page.locator('[data-date="2026-12-02"]');
    const dec03 = page.locator('[data-date="2026-12-03"]');
    const dec06 = page.locator('[data-date="2026-12-06"]');
    assert.match(await dec02.getAttribute('aria-label'), /Atenção na agenda.*Luna Vale/);
    assert.match(await dec03.getAttribute('aria-label'), /Atenção na agenda/);
    assert.equal(await dec02.locator('.day-icons .attention').isVisible(), true);
    assert.match(await dec06.getAttribute('aria-label'), /0 apresentações.*Luna Vale indisponível/);
    await dec06.click();
    await page.locator('.restriction').getByText('Luna Vale · Indisponível').waitFor();
    await page.getByRole('link', { name: 'Novo Show' }).click();
    const date = page.getByLabel('Data do evento', { exact: true });
    assert.equal(await date.inputValue(), '06/12/2026');
    await page.locator('[name="common-title"]').fill('Apresentação de teste S82');
    await page.locator('[name="clientId"]').selectOption('cliente-norte');
    await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await date.fill('31/02/2026');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await page.locator('.form-error').innerText(), /DD\/MM\/AAAA/);
    await date.clear();
    await date.pressSequentially('06122026');
    assert.equal(await date.inputValue(), '06/12/2026');
    const time = page.getByLabel('Horário da apresentação');
    await time.pressSequentially('1830');
    assert.equal(await time.inputValue(), '18:30');
    await page.locator('[name="s0-duration"]').fill('60');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).click());
    await page.getByRole('button', { name: 'Informar sinal' }).click();
    const signal = page.locator('[data-form="signal"]');
    await signal.getByLabel('Valor do sinal ocorrido').fill('500');
    await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
    await afterWrite(page, signal.getByRole('button', { name: 'Registrar sinal' }).click());
    assert.match(await signal.locator('.form-error').innerText(), /indisponível em 06\/12\/2026/);
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Em negociação');
    assert.equal(await page.locator('.evidence-list').count(), 0);
    await fits(page);
    for (const route of ['agenda', 'comercial', 'novo/2026-12-02', 'show/virada', 'resumo/aurora']) {
      await page.goto(base + '/#' + route);
      await fits(page);
      assert.equal(await page.locator('.top-nav').isVisible(), true);
      assert.equal(await page.locator('.sidebar').count(), 0);
    }
  });
});

test('Prévia autônoma · rede desativada, cadastro, contrato e persistência', async t => {
  const context = await environment.browser.newContext({ ...desktop, offline: true });
  const page = await context.newPage();
  const external = [];
  const virtualURL = 'http://nine-offline.invalid/';
  const errors = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && request.url() !== virtualURL) external.push(request.url());
  });
  page.on('pageerror', error => errors.push(error.message));
  try {
    const path = resolve('offline/nine-shows-p01-r4-3.html');
    const content = await readFile(path, 'utf8');
    assert.doesNotMatch(content, /src="\.\/src\/app\.mjs"|href="\.\/src\/styles\.css"/);
    try {
      await page.goto(pathToFileURL(path).href);
      t.diagnostic('Teste direto por file://.');
    } catch (error) {
      if (!error.message.includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw error;
      t.diagnostic('file:// bloqueado pela política do Chromium Cloud; HTML idêntico interceptado em memória, sem servidor ou rede.');
      await context.route('**/*', routes => routes.request().url() === virtualURL
        ? routes.fulfill({ contentType: 'text/html; charset=utf-8', body: content }) : routes.abort());
      await page.goto(virtualURL);
    }
    const fixtureOrigin = page.url().split('#')[0];
    for (const profile of ['ana', 'admin']) {
      if (profile === 'admin') await role(page, profile);
      for (const [id, status] of [['sessao', 'Em negociação'], ['virada', 'Confirmado']]) {
        await page.goto(fixtureOrigin + '#show/' + id);
        await phaseCycle(page, desktop, status, profile === 'admin' ? 18 : 16);
      }
    }
    t.diagnostic('S93 offline: vendedor e ADMIN, negociação e confirmado, sem recarga entre ações.');
    await page.goto(fixtureOrigin + '#agenda');
    await role(page, 'ana');
    await page.getByRole('link', { name: 'Nova negociação' }).click();
    await page.getByLabel('Nome do evento').fill('Sessão Offline');
    await page.getByRole('button', { name: 'Abrir calendário: data do evento', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '11/12/2026', exact: true }).click();
    const offlineTime = page.getByLabel('Horário da apresentação');
    await offlineTime.fill('05');
    await offlineTime.press('Tab');
    assert.equal(await offlineTime.inputValue(), '05:00');
    await page.getByLabel('Artista', { exact: true }).selectOption('Duo Maré');
    await page.getByText('Novo cliente', { exact: true }).click();
    await page.getByLabel('Nome ou razão social do cliente').fill('Carteira Offline');
    await page.getByLabel('CEP', { exact: true }).fill('00000-001');
    await page.getByText('Endereço sugerido aplicado.', { exact: false }).waitFor();
    assert.equal(await page.getByLabel('Endereço do cliente').inputValue(), 'Rua do Ensaio');
    await afterWrite(page, page.getByRole('button', { name: 'Criar e usar cliente' }).click());
    await page.getByLabel('Valor negociado').fill('5000');
    await page.getByRole('button', { name: 'Adicionar parcela' }).click();
    await page.getByLabel('Percentual da parcela').fill('40');
    assert.equal(await page.getByLabel('Valor da parcela').inputValue(), '2.000,00');
    await page.getByLabel('Valor da parcela').fill('5000,01');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await page.locator('.form-error').innerText(), /0,01/);
    await page.getByLabel('Percentual da parcela').fill('40');
    await afterWrite(page, page.getByText('Salvar e confirmar', { exact: true }).click());
    await afterWrite(page, page.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).click());
    const contract = page.locator('[data-form="contract"]');
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await afterWrite(page, contract.getByRole('button', { name: 'Vincular contrato' }).click());
    await page.reload();
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
    assert.match(await page.locator('.evidence-list').innerText(), /contrato-assinado-sintetico/);
    assert.match(await page.locator('.deal-panel').innerText(), /Carteira Offline.*2\.000,00/s);
    await page.getByRole('button', { name: 'Trocar cliente' }).click();
    await page.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar troca de cliente' }).click());
    await acknowledgeBrowserImpact(page);
    await page.reload();
    assert.equal(await page.locator('.client-detail-name').innerText(), 'Projeto Jardim Sonoro');
    assert.match(await page.locator('.evidence-list').innerText(), /Cliente no registro · Carteira Offline/);
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('R1-A/B · edição e reagendamento, proteção focal e correção de fato', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#show/virada');
    await page.locator('#edit-schedule').click();
    const schedule = page.locator('[data-form="schedule"]');
    await schedule.getByLabel('Data do evento', { exact: true }).fill('06/12/2026');
    await schedule.getByLabel('Horário da apresentação').fill('18:00');
    await schedule.getByLabel('Madrugada seguinte').uncheck();
    await afterWrite(page, schedule.getByRole('button', { name: 'Salvar horário' }).click());
    assert.match(await schedule.locator('.form-error').innerText(), /indisponível/);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    assert.match(await page.locator('.schedule-summary').innerText(), /02\/12\/2026/);

    await page.getByText('Adiar apresentação', { exact: true }).click();
    await afterWrite(page, page.getByRole('button', { name: 'Confirmar adiamento' }).click());
    await acknowledgeBrowserImpact(page);
    assert.equal(await page.locator('#reschedule-action + form').isVisible(), true);
    const phase = page.locator('[data-form="phase"]');
    await phase.getByLabel('Data do evento', { exact: true }).fill('06/12/2026');
    await phase.getByLabel('Horário da apresentação').fill('18:00');
    await afterWrite(page, phase.getByRole('button', { name: 'Salvar reagendamento' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await phase.locator('.form-error').innerText(), /indisponível/);
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Adiado');
    await phase.getByLabel('Data do evento', { exact: true }).fill('07/12/2026');
    await afterWrite(page, phase.getByRole('button', { name: 'Salvar reagendamento' }).click());
    await acknowledgeBrowserImpact(page);
    await page.locator('#edit-schedule').click();
    await schedule.getByLabel('Data do evento', { exact: true }).fill('28/11/2026');
    await afterWrite(page, schedule.getByRole('button', { name: 'Salvar horário' }).click());
    assert.match(await schedule.locator('.form-error').innerText(), /correção histórica/);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await page.getByText('Corrigir data de fato ocorrido', { exact: true }).click();
    const historical = page.locator('[data-form="historical-schedule"]');
    await historical.getByLabel('Data do evento', { exact: true }).fill('28/11/2026');
    await afterWrite(page, historical.getByRole('button', { name: 'Registrar correção histórica' }).click());
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Fechamento histórico');
    assert.equal(await page.locator('.evidence-list li').count(), 1);
    assert.match(await page.locator('.timeline').innerText(), /07\/12\/2026.*28\/11\/2026/s);
    assert.match(page.url(), /#show\/virada$/);
  });
});

test('S68/S23/S24 · vendedor cria catálogo, retoma rascunho e confirma sem confundir parcelas', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#novo');
    await page.locator('[name="common-title"]').fill('Mostra Comercial Sintética');
    await page.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await page.locator('[data-catalog="venue"] [data-action="open-catalog"]').click();
    await page.getByLabel('Nome do local').fill('Estação de Teste');
    await page.getByLabel('Cidade do local').fill('Campinas · SP');
    await page.getByLabel('Endereço do local').fill('Travessa do Protótipo, 10');
    await afterWrite(page, page.getByRole('button', { name: 'Criar e usar local' }).click());
    await page.locator('.r5-venue-override > summary').click();
    assert.match(await page.locator('[name="common-address"]').inputValue(), /Travessa do Protótipo/);
    await page.locator('[data-catalog="client"] [data-action="open-catalog"]').click();
    await page.getByLabel('Nome ou razão social do cliente').fill('Contratante Azimute');
    await page.getByLabel('E-mail comercial privado').fill('azimute@example.test');
    await afterWrite(page, page.getByRole('button', { name: 'Criar e usar cliente' }).click());
    await page.getByText('Buscar cliente', { exact: true }).click();
    await page.getByLabel('Buscar cliente na carteira').fill('azimute');
    assert.match(await page.locator('[data-catalog="client"] [data-catalog-feedback]').innerText(), /1 resultado/);

    await page.getByRole('navigation').getByRole('link', { name: 'Comercial' }).click();
    await page.getByRole('link', { name: 'Novo Show' }).click();
    assert.equal(await page.locator('[name="common-title"]').inputValue(), 'Mostra Comercial Sintética');
    assert.match(await page.locator('[data-client-contact]').innerText(), /azimute@example.test/);
    await page.locator('[name="s0-fee"]').fill('5.000,00');
    await page.locator('[data-action="add-installment"]').click();
    await page.getByLabel('Valor da parcela').fill('2.000,00');
    await page.getByLabel('Data da parcela', { exact: true }).fill('02/12/2026');
    await page.locator('[data-action="add-installment"]').click();
    await page.getByLabel('Valor da parcela').last().fill('3.000,00');
    await afterWrite(page, page.getByText('Salvar e confirmar', { exact: true }).click());
    await afterWrite(page, page.getByRole('button', { name: 'Informar sinal', exact: true }).click());
    const signal = page.locator('[data-form="signal"]');
    assert.equal(await signal.isVisible(), true);
    await signal.getByLabel('Valor do sinal ocorrido').fill('500,00');
    await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
    await afterWrite(page, signal.getByRole('button', { name: 'Registrar sinal' }).click());
    assert.match(await signal.locator('.form-error').innerText(), /data do evento/);
    assert.equal(await signal.getByLabel('Valor do sinal ocorrido').inputValue(), '500,00');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await page.getByRole('button', { name: 'Informar data do evento' }).click();
    const schedule = page.locator('[data-form="schedule"]');
    await schedule.getByLabel('Data do evento', { exact: true }).fill('11/12/2026');
    await afterWrite(page, schedule.getByRole('button', { name: 'Salvar horário' }).click());
    await page.locator('#confirmation [data-panel="signal"]').click();
    const signal2 = page.locator('[data-form="signal"]');
    await signal2.getByLabel('Valor do sinal ocorrido').fill('500,00');
    await signal2.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
    await afterWrite(page, signal2.getByRole('button', { name: 'Registrar sinal' }).click());
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
    assert.match(await page.locator('.agreed-payments').innerText(), /2\.000,00.*3\.000,00/s);
    assert.match(await page.locator('.evidence-list').innerText(), /500,00.*Aguardando conferência/s);
    const showHash = new URL(page.url()).hash;
    const showId = showHash.split('/')[1];
    assert.equal(await page.evaluate(id => {
      const saved = JSON.parse(localStorage.getItem('nine-shows-p03-r1-state-v1'));
      return saved.deals.find(deal => deal.shows.some(show => show.id === id)).receipts?.length ?? 0;
    }, showId), 0);

    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Gerar rascunho de teste' }).click(),
    ]);
    const draftText = await readFile(await download.path(), 'utf8');
    assert.match(draftText, /Estação de Teste.*Contratante Azimute.*5\.000,00.*Parcela acordada/s);
    await page.getByRole('button', { name: 'Anexar contrato assinado' }).click();
    const contract = page.locator('[data-form="contract"]');
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).click();
    await afterWrite(page, contract.getByRole('button', { name: 'Vincular contrato' }).click());
    assert.equal(await page.locator('.timeline li').filter({ hasText: 'Confirmação comercial registrada' }).count(), 1);

    await role(page, 'bruno');
    await page.goto(base + '/' + showHash);
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
    await page.goto(base + '/#novo');
    assert.match(await page.locator('[name="common-venueId"]').innerText(), /Estação de Teste/);
    assert.doesNotMatch(await page.locator('[name="clientId"]').innerText(), /Contratante Azimute/);
    await fits(page);
  });
});

test('D04/S12/S72 · mobile compõe valores, calcula o total e confirma por contrato', async () => {
  await session(mobile, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    await page.locator('[name="common-title"]').fill('Evento de composição sintética');
    await page.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await page.locator('[name="clientId"]').selectOption('cliente-norte');
    await page.locator('[name="s0-pricingType"]').selectOption('breakdown');
    await page.locator('[name="s0-fee"]').fill('7.000,00');
    await page.locator('[name="s0-logistics"]').fill('3.000,00');
    assert.match(await page.locator('[data-agreement-total]').innerText(), /R\$\s*10\.000,00/);
    assert.equal(await page.locator('[name="s0-price"]').isVisible(), false);
    await afterWrite(page, page.getByText('Salvar e confirmar', { exact: true }).tap());
    await afterWrite(page, page.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).tap());
    const contract = page.locator('[data-form="contract"]');
    assert.equal(await contract.isVisible(), true);
    await contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }).tap();
    await afterWrite(page, contract.getByRole('button', { name: 'Vincular contrato' }).tap());
    assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
    assert.match(await page.locator('.mobile-value').innerText(), /10\.000,00/);
    assert.match(await page.locator('.deal-panel').innerText(), /7\.000,00.*3\.000,00/s);

    await page.locator('#edit-agreement').tap();
    const agreement = page.locator('[data-form="agreement"]');
    await agreement.getByLabel('Condições negociadas').fill('Termo atualizado após confirmação');
    await afterWrite(page, agreement.getByRole('button', { name: 'Salvar acordo' }).tap());
    await acknowledgeBrowserImpact(page);
    assert.match(await page.locator('.deal-panel').innerText(), /Termo atualizado após confirmação/);
    assert.equal(await page.locator('.evidence-list li').count(), 1);
    await fits(page);
  });
});

test('C · filtros compactos e nomes longos com foco em 320 e 1024 px', async () => {
  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    const agendaFilters = page.locator('[data-filters="agenda"]');
    assert.equal(await page.getByLabel('Filtrar artista', { exact: true }).isVisible(), false);
    await agendaFilters.tap();
    await page.getByLabel('Filtrar artista', { exact: true }).selectOption('Luna Vale');
    await agendaFilters.tap();
    assert.match(await agendaFilters.getAttribute('aria-label'), /Luna Vale/);
    await page.getByRole('button', { name: 'Dia', exact: true }).tap();
    await page.getByRole('heading', { name: 'Programação do dia' }).waitFor();
    await fits(page);
    await page.goto(base + '/#comercial');
    const commercialFilters = page.locator('[data-filters="commercial"]');
    assert.equal(await page.getByRole('searchbox').isVisible(), true);
    assert.equal(await page.getByLabel('Filtrar situação comercial').isVisible(), false);
    await commercialFilters.tap();
    await page.getByLabel('Filtrar situação comercial').selectOption('confirmed');
    await commercialFilters.tap();
    assert.match(await commercialFilters.getAttribute('aria-label'), /Confirmado/);
    await fits(page);
  });
  await session({ viewport: { width: 1024, height: 900 } }, async (page, base) => {
    const title = 'Mostra de Teste ' + 'A'.repeat(80);
    await page.goto(base + '/#novo/2026-12-02');
    await page.locator('[name="common-title"]').fill(title);
    await page.locator('[name="clientId"]').selectOption('cliente-norte');
    await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await page.getByLabel('Horário da apresentação').fill('20:30');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.equal(await page.getByRole('heading', { name: title }).isVisible(), true);
    await fits(page);
    await page.goto(base + '/#agenda');
    await page.getByRole('link', { name: title }).waitFor();
    assert.match(await page.locator('[data-date="2026-12-02"]').getAttribute('aria-label'), /5 apresentações/);
    await fits(page);
  });
});

for (const [name, device, evidence] of [
  ['desktop 1440×900', desktop, 'signal'],
  ['celular 390×844 com toque', mobile, 'contract'],
]) {
  test('S86/S87 · cliente obrigatório, troca antes e após confirmação — ' + name, async () => {
    await session(device, async (page, base) => {
      const interact = locator => device === mobile ? locator.tap() : locator.click();
      await page.goto(base + '/#novo/2026-12-11');
      const form = page.locator('#new-form');
      const event = 'Mostra Cliente Sintético';
      assert.deepEqual(await form.locator('.registration-section > h2').allTextContents(),
        ['Artista e cliente', 'Evento e local', 'Apresentação', 'Negociação', 'Condições especiais']);
      await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
      await form.locator('[name="common-title"]').fill(event);
      await form.locator('[name="s0-fee"]').fill('5.301,45');
      await afterWrite(page, interact(form.getByRole('button', { name: 'Salvar negociação' })));
      await afterWrite(page, interact(form.getByText('Salvar e confirmar', { exact: true })));
      for (const label of ['Informar sinal', 'Anexar contrato assinado']) {
        await afterWrite(page, interact(form.getByRole('button', { name: label, exact: true })));
        assert.equal(await form.locator('[data-client-error]').isVisible(), true);
        assert.equal(await form.locator(':focus').getAttribute('name'), 'clientId');
        assert.equal(await form.locator('[name="common-title"]').inputValue(), event);
        assert.equal(await form.locator('[name="s0-fee"]').inputValue(), '5.301,45');
      }
      await page.goto(base + '/#comercial');
      assert.equal(await page.getByRole('link', { name: event }).count(), 0);
      await page.goto(base + '/#novo/2026-12-11');
      assert.equal(await form.locator('[name="common-title"]').inputValue(), event);
      await form.locator('[name="clientId"]').selectOption('cliente-norte');
      assert.match(await form.locator('[data-client-contact]').innerText(), /agenda-prisma@example.test/);
      await afterWrite(page, interact(form.getByRole('button', { name: 'Salvar negociação' })));
      const showURL = page.url();
      assert.match(showURL, /#show\//);
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Em negociação');
      const clientEdit = page.locator('[data-form="client"]');
      await interact(page.locator('#edit-client'));
      await clientEdit.getByLabel('Cliente da carteira').selectOption('');
      await afterWrite(page, interact(clientEdit.getByRole('button', { name: 'Salvar troca de cliente' })));
      await acknowledgeBrowserImpact(page);
      assert.equal(await clientEdit.locator('[data-client-error]').isVisible(), true);
      await clientEdit.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
      await afterWrite(page, interact(clientEdit.getByRole('button', { name: 'Salvar troca de cliente' })));
      await acknowledgeBrowserImpact(page);
      assert.equal(await page.locator('.client-detail-name').innerText(), 'Projeto Jardim Sonoro');

      if (evidence === 'signal') {
        await afterWrite(page, interact(page.getByRole('button', { name: 'Informar sinal', exact: true })));
        const signal = page.locator('[data-form="signal"]');
        await signal.getByLabel('Valor do sinal ocorrido').fill('365,20');
        await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
        await afterWrite(page, interact(signal.getByRole('button', { name: 'Registrar sinal' })));
      } else {
        await afterWrite(page, interact(page.getByRole('button', { name: 'Anexar contrato assinado', exact: true })));
        const contract = page.locator('[data-form="contract"]');
        await interact(contract.getByRole('button', { name: 'Usar arquivo assinado de exemplo' }));
        await afterWrite(page, interact(contract.getByRole('button', { name: 'Vincular contrato' })));
      }
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
      const evidenceList = page.locator('.evidence-list');
      const originalEvidence = await evidenceList.innerText();
      assert.match(originalEvidence, /Cliente no registro · Projeto Jardim Sonoro/);
      const previousSchedule = await page.locator('.schedule-summary').innerText();
      await interact(page.locator('#edit-client'));
      assert.match(await clientEdit.locator('.client-impact').innerText(), /documento, o pagador e as obrigações/);
      await interact(clientEdit.getByText('Novo cliente', { exact: true }));
      const newClient = page.getByRole('dialog', { name: 'Novo cliente' });
      await newClient.getByLabel('Nome ou razão social do cliente').fill('Projeto Jardim Sonoro');
      await newClient.getByLabel('E-mail comercial privado').fill('homonimo@example.test');
      await afterWrite(page, interact(newClient.getByRole('button', { name: 'Criar e usar cliente' })));
      await interact(clientEdit.getByText('Buscar cliente', { exact: true }));
      await clientEdit.getByRole('searchbox').fill('Jardim Sonoro');
      const options = await clientEdit.getByLabel('Cliente da carteira').locator('option').allTextContents();
      assert.ok(options.includes('Projeto Jardim Sonoro · jardim@example.test'));
      assert.ok(options.includes('Projeto Jardim Sonoro · homonimo@example.test'));
      assert.doesNotMatch(options.join(' '), /Contratante Azimute/);
      await afterWrite(page, interact(clientEdit.getByRole('button', { name: 'Salvar troca de cliente' })));
      await acknowledgeBrowserImpact(page);
      assert.match(await page.locator('.timeline').innerText(), /Cliente do acordo substituído.*Projeto Jardim Sonoro.*Cliente do acordo substituído/s);
      assert.match(await page.locator('.client-section').innerText(), /homonimo@example.test/);
      assert.equal(await page.getByLabel('Contato deste Show').count(), 0);
      await page.reload();
      assert.equal(page.url(), showURL);
      assert.equal(await page.locator('.titleline .badge').innerText(), 'Confirmado');
      assert.equal(await page.locator('.schedule-summary').innerText(), previousSchedule);
      assert.equal(await evidenceList.innerText(), originalEvidence);
      assert.match(await page.locator(device === mobile ? '.mobile-value' : '.deal-panel').innerText(), /5\.301,45/);
      await fits(page);
    });
  });
}

test('S87/C · pacote e condições experimentais em 1024 e 320 px', async () => {
  await session({ ...desktop, viewport: { width: 1024, height: 900 } }, async (page, base) => {
    await page.goto(base + '/#show/aurora');
    await page.locator('#edit-client').click();
    await page.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar troca de cliente' }).click());
    await acknowledgeBrowserImpact(page);
    await page.goto(base + '/#show/pacote-a');
    const proof = await page.locator('.evidence-list').innerText();
    const statuses = await page.locator('.siblings .badge').allTextContents();
    await page.locator('#edit-client').click();
    const clientEdit = page.locator('[data-form="client"]');
    assert.match(await clientEdit.innerText(), /comum às 3 apresentações.*vale para todas/);
    await clientEdit.getByLabel('Cliente da carteira').selectOption('cliente-norte');
    await afterWrite(page, clientEdit.getByRole('button', { name: 'Salvar troca de cliente' }).click());
    await acknowledgeBrowserImpact(page);
    assert.equal(await page.locator('.evidence-list').innerText(), proof);
    assert.deepEqual(await page.locator('.siblings .badge').allTextContents(), statuses);
    await page.locator('.siblings a[href="#show/pacote-b"]').click();
    await page.getByRole('heading',{name:'Circuito Brisa · segunda noite',exact:true}).waitFor();
    assert.equal(await page.locator('.client-detail-name').innerText(), 'Coletivo Prisma');
    await page.goto(base + '/#show/aurora');
    await page.getByRole('heading',{name:'Festival Aurora',exact:true}).waitFor();
    assert.equal(await page.locator('.client-detail-name').innerText(), 'Projeto Jardim Sonoro');
    await fits(page);
  });
  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    await page.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await page.locator('[name="clientId"]').selectOption('cliente-norte');
    await page.locator('[name="common-title"]').fill('Ensaio de condições sintéticas');
    await page.locator('[data-action="open-rider"][data-index="0"]').tap();
    const rd = page.getByRole('dialog').last();
    await rd.locator('textarea[name="rider"]').fill('Rider de teste');
    await rd.getByRole('button', { name: 'Aplicar', exact: true }).tap();
    await rd.waitFor({ state: 'hidden' });
    await page.locator('[name="s0-exclusiveOn"]').check();
    await page.locator('[name="s0-exclusivity"]').fill('Condição livre para revisão');
    await page.locator('[name="s0-rehearsalOn"]').check();
    await page.locator('[name="s0-rehearsalContext"]').fill('Ensaio opcional de teste');
    await fits(page);
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).tap());
    assert.match(await page.locator('.schedule-summary').innerText(), /Horário a definir/);
    assert.match(await page.locator('.h-conditions-panel').innerText(), /Rider de teste.*Condição livre para revisão.*Ensaio opcional de teste/s);
    await page.locator('#edit-client').tap();
    await page.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar troca de cliente' }).tap());
    await acknowledgeBrowserImpact(page);
    await fits(page);
  });
});

for (const [dimensions, device] of [
  ['1440×900', desktop],
  ['1024×900', { ...desktop, viewport: { width: 1024, height: 900 } }],
  ['390×844', mobile],
  ['320×740', { ...mobile, viewport: { width: 320, height: 740 } }],
]) {
  test('A/B/C · preenchimento e edição em ' + dimensions, async () => {
    await session(device, async (page, base) => {
      const act = locator => device.hasTouch ? locator.tap() : locator.click();
      await page.goto(base + '/#novo/2026-12-11');
      const form = page.locator('#new-form');
      assert.deepEqual(await form.locator('.registration-section > h2').allTextContents(),
        ['Artista e cliente', 'Evento e local', 'Apresentação', 'Negociação', 'Condições especiais']);
      assert.equal(await form.locator('.registration').evaluate(node => getComputedStyle(node).display), 'grid');
      assert.equal(await form.locator('.registration-section').count(), 5);
      const disclosure = name => form.getByText(name, { exact: true });
      const fill = async (values, area = form) => {
        for (const [label, value] of Object.entries(values)) await area.getByLabel(label, { exact: true }).fill(value);
      };

      await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
      await act(form.locator('[data-action="open-add-artist"]'));
      const addD = page.getByRole('dialog').last();
      await addD.locator('[name="artist"]').selectOption('Luna Vale');
      await act(addD.getByRole('button', { name: 'Adicionar', exact: true }));
      await addD.waitFor({ state: 'hidden' });
      await act(form.locator('.member-card').last().getByRole('button', { name: /Remover/ }));
      await act(form.locator('[data-catalog="client"] [data-action="open-catalog"]'));
      const client = page.getByRole('dialog', { name: 'Novo cliente' });
      await fill({ 'Nome ou razão social do cliente': 'Carteira de Ensaio', 'E-mail comercial privado': 'cliente-ensaio@example.test' }, client);
      await afterWrite(page, act(client.getByRole('button', { name: 'Criar e usar cliente' })));
      await act(disclosure('Buscar cliente'));
      await form.getByRole('searchbox', { name: 'Buscar cliente na carteira' }).fill('Coletivo');
      await form.locator('[name="clientId"]').selectOption('cliente-norte');
      assert.match(await form.locator('[data-client-contact]').innerText(), /agenda-prisma@example.test/);
      await form.locator('[name="s0-fee"]').fill('0,00');

      await form.locator('[name="s0-pricingType"]').selectOption('client');
      assert.equal(await form.locator('[name="s0-logistics"]').isVisible(), false);
      await form.locator('[name="s0-pricingType"]').selectOption('breakdown');
      await form.locator('[name="s0-fee"]').fill('10,10');
      await form.locator('[name="s0-logistics"]').fill('20,10');
      await form.locator('[name="terms"]').fill('Termo de ensaio');
      await act(form.locator('[data-action="add-installment"]'));
      await act(form.getByRole('button', { name: 'Remover parcela 1' }));
      await act(form.locator('[data-action="add-installment"]'));
      await fill({ 'Valor da parcela (R$)': '30,20', 'Data da parcela': '12/12/2026' });

      await act(form.locator('[data-catalog="venue"] [data-action="open-catalog"]'));
      const venue = page.getByRole('dialog', { name: 'Novo local' });
      await fill({ 'Nome do local': 'Palco de Auditoria', 'Cidade do local (opcional)': 'Campinas · SP',
        'Endereço do local (opcional)': 'Rua Sintética, 22' }, venue);
      await afterWrite(page, act(venue.getByRole('button', { name: 'Criar e usar local' })));
      await act(disclosure('Buscar local'));
      await form.getByRole('searchbox', { name: 'Buscar local compartilhado' }).fill('Auditoria');
      await form.locator('[name="common-title"]').fill('Mostra de Auditoria');
      await form.locator('[name="common-date"]').fill('12/12/2026');
      await act(form.locator('.r5-venue-override > summary'));
      await form.locator('[name="common-city"]').fill('Campinas · SP');
      await form.locator('[name="common-address"]').fill('Palco Sintético, 23');
      await form.locator('[name="s0-time"]').fill('01:30');
      await form.locator('[name="s0-duration"]').fill('50');
      await act(form.getByLabel('Madrugada seguinte'));
      assert.match(await form.locator('[data-night-effective]').innerText(), /13\/12\/2026/);
      await act(form.locator('[data-action="open-rider"][data-index="0"]'));
      const rModal = page.getByRole('dialog').last();
      await rModal.locator('textarea[name="rider"]').fill('Rider de teste');
      await act(rModal.getByRole('button', { name: 'Aplicar', exact: true }));
      await rModal.waitFor({ state: 'hidden' });
      await form.locator('[name="s0-exclusiveOn"]').check();
      await form.locator('[name="s0-exclusivity"]').fill('Observação de teste');
      await form.locator('[name="s0-rehearsalOn"]').check();
      await form.locator('[name="s0-rehearsalContext"]').fill('Ensaio de teste');
      await fits(page);

      await afterWrite(page, act(form.getByRole('button', { name: 'Salvar negociação' })));
      await act(page.locator('#edit-client'));
      await page.getByLabel('Cliente da carteira').selectOption('cliente-jardim');
      await afterWrite(page, act(page.getByRole('button', { name: 'Salvar troca de cliente' })));
      await acknowledgeBrowserImpact(page);
      await act(page.locator('#edit-location'));
      assert.equal(await page.getByLabel('Contato deste Show').count(), 0);
      assert.equal(await page.getByLabel('Endereço deste Show').inputValue(), 'Palco Sintético, 23');
      await page.keyboard.press('Escape');
      assert.match(await page.locator('.schedule-summary').innerText(), /01:30.*13\/12\/2026.*50 min/s);
      const value = device.hasTouch ? '.mobile-value' : '.deal-panel';
      assert.match(await page.locator(value).innerText(), /R\$\s*30,20/);
      assert.match(await page.locator('.deal-panel').innerText(), /30,20/);
      assert.match(await page.locator('.timeline').innerText(), /cliente-norte.*cliente-jardim/s);
      await fits(page);
    });
  });
}

test('S91 · artistas de um pacote em grupos, sem perda de foco ou dados', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-02');
    const newForm = page.locator('#new-form');
    await newForm.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await newForm.locator('[name="clientId"]').selectOption('cliente-norte');
    await newForm.locator('[name="common-title"]').fill('Acústico de Teste');

    await newForm.locator('[data-action="open-add-artist"]').click();
    let d = page.getByRole('dialog').last();
    await d.locator('[name="artist"]').selectOption('Duo Maré');
    await d.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await newForm.locator('[data-action="open-add-presentation"]').click();
    d = page.getByRole('dialog').last();
    await d.locator('[name="artist"]').selectOption('Luna Vale');
    await d.locator('[name="title"]').fill('Horizonte de Teste');
    await d.locator('[name="date"]').fill('02/12/2026');
    await d.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await d.waitFor({ state: 'hidden' });

    await newForm.getByLabel('Por apresentação', { exact: true }).check();
    await newForm.locator('[name="s0-price"]').fill('12,31');
    await newForm.locator('[name="s2-price"]').fill('53,28');
    await newForm.locator('[name="s2-address"]').fill('Endereço sintético S91');
    await newForm.locator('[name="s2-time"]').fill('03:15');
    await newForm.locator('[name="s2-overnight"]').check();
    const stable = await newForm.locator('[data-editor]').nth(2).getAttribute('data-editor');
    assert.match(await newForm.locator('[data-editor="' + stable + '"]').innerText(), /Possível sobreposição/);

    // Remove o 2º membro (Duo Maré): preserva 3º membro (ID estável, endereço e valor 53,28)
    await newForm.locator('.member-card').nth(1).getByRole('button', { name: /Remover/ }).click();
    assert.equal(await newForm.locator('[data-editor]').nth(1).getAttribute('data-editor'), stable);
    assert.equal(await newForm.locator('[name="s1-address"]').inputValue(), 'Endereço sintético S91');
    assert.equal(await newForm.locator('[name="s1-price"]').inputValue(), '53,28');
    await afterWrite(page, newForm.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await page.locator('.detail-intro').innerText(), /Caio Nuvem/);
    const sibling = page.getByRole('link', { name: /Horizonte de Teste/ });
    assert.equal(await sibling.getAttribute('href'), '#show/' + stable);
    await sibling.click();
    await page.getByRole('heading', { name: 'Horizonte de Teste' }).waitFor();
    assert.match(await page.locator('.detail-intro').innerText(), /Luna Vale/);
    assert.match(await page.locator('.deal-panel').innerText(), /53,28/);
    await page.goto(base + '/#agenda');
    assert.match(await page.locator('.agenda-card').filter({ hasText: 'Horizonte de Teste' }).innerText(), /Luna Vale/);
  });
});

test('S88 · dados internacionais de cliente e local, reaproveitamento e privacidade', async () => {
  await session(mobile, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Duo Maré');
    await form.locator('[name="common-title"]').fill('Mostra de Intercâmbio');
    await form.locator('[data-catalog="client"] [data-action="open-catalog"]').tap();
    const client = page.getByRole('dialog', { name: 'Novo cliente' });
    await client.getByLabel('Nome ou razão social do cliente').fill('Carteira Ônix');
    await client.getByLabel('País', { exact: true }).fill('Brasil');
    assert.equal(await client.getByLabel('CEP', { exact: true }).isVisible(), true);
    await client.getByLabel('País', { exact: true }).fill('Canadá');
    await client.getByLabel('Código postal', { exact: true }).fill('A0A 0A0');
    await client.getByLabel('Telefone comercial com código do país').fill('+1 (202) 555-0142');
    await client.getByLabel('Tipo de documento').fill('Registro estrangeiro');
    await client.getByLabel('Número do documento').fill('00-SINT-CA');
    await client.getByLabel('País emissor do documento').fill('Canadá');
    await afterWrite(page, client.getByRole('button', { name: 'Criar e usar cliente' }).tap());
    assert.match(await form.locator('[data-client-contact]').innerText(), /555-0142.*00-SINT-CA.*A0A 0A0|A0A 0A0.*555-0142.*00-SINT-CA/s);
    await form.locator('[data-catalog="venue"] [data-action="open-catalog"]').tap();
    const venue = page.getByRole('dialog', { name: 'Novo local' });
    await venue.getByLabel('Nome do local').fill('Palco Montréal de Teste');
    await venue.getByLabel('País', { exact: true }).fill('Canadá');
    await venue.getByLabel('Cidade do local').fill('Montréal');
    await venue.getByLabel('Estado ou região').fill('Québec');
    await venue.getByLabel('Código postal').fill('H0H 0H0');
    await venue.getByLabel('Endereço do local').fill('Rue Synthétique');
    await venue.getByLabel('Número do endereço').fill('003B');
    await venue.getByLabel('Telefone operacional com código do país').fill('+1 (202) 555-0143');
    await afterWrite(page, venue.getByRole('button', { name: 'Criar e usar local' }).tap());
    await form.locator('.r5-venue-override > summary').tap();
    assert.match(await form.locator('[name="common-address"]').inputValue(), /003B.*H0H 0H0/);
    assert.equal(await form.getByLabel('Telefone operacional deste Show').count(), 0);
    const venueSelect = form.locator('[name="common-venueId"]');
    const originalVenue = await venueSelect.inputValue();
    await form.locator('[data-catalog="venue"] [data-action="open-catalog"]').tap();
    await venue.getByLabel('Nome do local').fill('Outro local sem endereço');
    await afterWrite(page, venue.getByRole('button', { name: 'Criar e usar local' }).tap());
    assert.match(await form.locator('[name="common-address"]').inputValue(), /003B.*H0H 0H0/);
    assert.equal(await form.locator('[name="common-title"]').inputValue(), 'Mostra de Intercâmbio');
    await venueSelect.selectOption(originalVenue);
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).tap());
    assert.match(await page.locator('.detail-body').innerText(), /Telefone operacional.*555-0143/s);
    assert.match(await page.locator('.client-section').innerText(), /555-0142/);
    const id = page.url().split('/').at(-1);
    await role(page, 'bruno');
    await page.goto(base + '/#resumo/' + id);
    assert.doesNotMatch(await page.locator('.summary-detail').innerText(), /Carteira Ônix|SINT-CA|H0H|555|Rue/);
    await page.goto(base + '/#show/' + id);
    assert.equal(await page.getByRole('heading', { name: 'Acesso restrito' }).isVisible(), true);
  });
});

test('S89 · calendário com teclado, data inválida, hora inteligente e virada D+1', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    const date = form.getByLabel('Data do evento', { exact: true });
    const trigger = form.getByRole('button', { name: 'Abrir calendário: data do evento', exact: true });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const picker = page.getByRole('dialog', { name: 'Selecionar data' });
    await picker.getByLabel('Ano do calendário').fill('2028');
    await picker.getByLabel('Ano do calendário').press('Tab');
    await picker.getByLabel('Mês do calendário').selectOption('2');
    assert.equal(await picker.getByRole('button', { name: '29/02/2028' }).count(), 1);
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'detached' });
    assert.equal(await trigger.evaluate(element => element === document.activeElement), true);
    assert.equal(await date.inputValue(), '11/12/2026');
    await date.fill('30/12/2026');
    await trigger.click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    assert.equal(await date.inputValue(), '31/12/2026');
    const time = form.getByLabel('Horário da apresentação');
    await time.fill('1');
    await time.press('Tab');
    assert.equal(await time.inputValue(), '01:00');
    await time.fill('25:70');
    await time.press('Tab');
    assert.equal(await time.inputValue(), '25:70');
    assert.equal(await time.getAttribute('aria-invalid'), 'true');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('Virada do Calendário');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await form.locator('.form-error').innerText(), /horário válido/);
    await time.fill('00:00');
    assert.equal(await form.getByLabel('Madrugada seguinte').isChecked(), false);
    assert.equal(await form.locator('.night-relevant').isVisible(), true);
    await form.getByLabel('Madrugada seguinte').check();
    assert.match(await form.locator('[data-night-effective]').innerText(), /01\/01\/2027/);
    assert.equal(await date.inputValue(), '31/12/2026');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await page.locator('.schedule-summary').innerText(), /01\/01\/2027/);
  });
});

for (const device of [desktop, mobile]) {
  test('S90 · popup preserva dia, filtro, scroll e foco em ' + device.viewport.width + ' px', async () => {
    await session(device, async (page) => {
      const act = locator => device.hasTouch ? locator.tap() : locator.click();
      const view = page.getByRole('button', { name: 'Dia', exact: true });
      const agenda = page.getByRole('link', { name: 'Festival Aurora' });
      const dialog = page.getByRole('dialog', { name: /Luna Vale.*Festival Aurora/ });
      const filter = page.getByLabel('Filtrar situação na Agenda', { exact: true });
      for (const profile of ['ana', 'bruno', 'artist', 'admin', 'manager']) {
        if (profile !== 'ana') await role(page, profile);
        await act(view);
        if (!await filter.isVisible()) await act(page.locator('[data-filters="agenda"]'));
        await filter.selectOption('confirmed');
        await agenda.scrollIntoViewIfNeeded();
        const scroll = await page.evaluate(() => scrollY);
        await act(agenda);
        await dialog.waitFor();
        assert.match(await dialog.innerText(), /Luna Vale.*Confirmado/s);
        assert.equal(await dialog.locator('.artist-avatar').textContent(), 'LV');
        assert.equal(await dialog.locator('.artist-avatar').getAttribute('aria-hidden'), 'true');
        assert.deepEqual(await dialog.locator('h2 span').allTextContents(), ['Luna Vale', 'Festival Aurora']);
        assert.ok(await dialog.locator('h2').evaluate(heading => parseFloat(getComputedStyle(heading.firstElementChild).fontSize) >
          parseFloat(getComputedStyle(heading.lastElementChild).fontSize)));
        assert.equal(await dialog.getByRole('link', { name: 'Abrir ficha comercial' }).count(), Number(['ana', 'admin'].includes(profile)));
        assert.equal((await dialog.innerText()).includes('Meu valor autorizado'), profile === 'artist');
        assert.doesNotMatch(await dialog.innerText(), /Coletivo Prisma|example\.test|12\.500,00/);
        assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true);
        await page.keyboard.press('Shift+Tab');
        assert.equal(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement.closest('.quick-modal'))), true);
        if (device.hasTouch) await act(dialog.getByRole('button', { name: 'Fechar resumo' }));
        else await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await agenda.evaluate(node => node === document.activeElement), true);
        assert.equal(await filter.inputValue(), 'confirmed');
        assert.equal(await page.evaluate(() => scrollY), scroll);
      }
      await fits(page);
    });
  });
}

async function phaseCycle(page, device, status, day = 16) {
  const commercialDate = day + '/12/2026';
  const effective = (day + 1) + '/12/2026';
  const act = target => device.hasTouch ? target.tap() : target.click();
  const current = page.locator('.titleline .badge');
  await current.getByText(status, { exact: true }).waitFor();
  const url = page.url();
  const title = await page.locator('h1').innerText();
  const evidence = await page.locator('.evidence-list').allTextContents();
  const client = await page.locator('.client-detail-name').innerText();
  const price = device.hasTouch ? page.locator('.mobile-value') : page.locator('.deal-panel .r5-value, .value-block').first();
  const displayedAmount = await price.innerText();
  await page.evaluate(() => { window.s93Document = true; });

  await act(page.getByText('Adiar apresentação', { exact: true }));
  await afterWrite(page, act(page.getByRole('button', { name: 'Confirmar adiamento', exact: true })));
  await acknowledgeBrowserImpact(page);
  assert.equal(await current.innerText(), 'Adiado');
  const action = page.locator('#reschedule-action');
  assert.equal(await action.isVisible(), true);
  assert.equal(await action.evaluate(element => element === document.activeElement), true);
  assert.equal(await page.locator('#edit-schedule').count(), 0);
  const form = page.locator('[data-form="phase"][data-editor="phase"]');
  assert.equal(await form.isVisible(), true);
  await form.getByLabel('Data do evento', { exact: true }).fill(commercialDate);
  await form.getByLabel('Horário da apresentação', { exact: true }).fill('02');
  await form.getByLabel('Madrugada seguinte').check();
  const nightEffective = await form.locator('[data-night-effective]').count()
    ? await form.locator('[data-night-effective]').innerText()
    : await form.locator('[data-night]').innerText();
  assert.match(nightEffective, new RegExp(effective + ' às 02:00'));
  await afterWrite(page, act(form.getByRole('button', { name: 'Salvar reagendamento' })));
  await acknowledgeBrowserImpact(page);
  assert.equal(page.url(), url);
  assert.equal(await page.evaluate(() => window.s93Document), true);
  assert.equal(await current.innerText(), status);
  const nextEvidence = await page.locator('.evidence-list').allTextContents();
  assert.equal(nextEvidence.length, evidence.length);
  if (evidence.length) assert.match(nextEvidence[0], /Sinal informado · R\$\s*500,00.*25\/11\/2026.*Aguardando conferência/s);
  assert.equal(await page.locator('.client-detail-name').innerText(), client);
  assert.equal(await price.innerText(), displayedAmount);
  assert.match(await page.locator('.timeline').innerText(), /Apresentação reagendada.*Adiado/s);
  assert.match(await page.locator('.schedule-summary').innerText(), new RegExp(commercialDate + '.*02:00.*' + effective, 's'));
  return title;
}

for (const [profile, device] of [['ana', desktop], ['admin', mobile]]) {
  test('S93 · adiar e reagendar na mesma ficha com D+1 — ' + profile, async () => {
    await session(device, async (page, base) => {
      if (profile === 'admin') await role(page, profile);
      for (const [id, status] of [['sessao', 'Em negociação'], ['virada', 'Confirmado']]) {
        await page.goto(base + '/#show/' + id);
        const title = await phaseCycle(page, device, status);
        await page.goto(base + '/#agenda');
        const date = page.locator('[data-date="2026-12-16"]');
        if (device.hasTouch) await date.tap();
        else await date.click();
        const card = page.locator('.day-list .agenda-card').filter({ hasText: title });
        assert.match(await card.innerText(), /02:00.*D\+1/s);
        assert.equal(await card.locator('.badge').first().innerText(), status);
      }
      await fits(page);
    });
  });
}

test('S94 · carteira R4 mantém valor próprio, histórico e privacidade após edição comercial', async () => {
  await session(desktop, async (page, base) => {
    const stateKey = 'nine-shows-p03-r1-state-v1';
    const baseline = seed();
    const oldShow = baseline.deals.flatMap(deal => deal.shows).find(show => show.id === 'aurora');
    oldShow.artistValue = 745012;
    oldShow.history.push({ label: 'Valor próprio registrado na R4', by: 'ana', at: '2026-12-02T10:00:00Z', detail: '' });
    await page.evaluate(baseline => localStorage.setItem('nine-shows-p01-r4-state-v1', JSON.stringify(baseline)), baseline);
    await page.goto(base + '/#show/aurora');
    await page.reload();
    await page.locator('#edit-agreement').click();
    const form = page.locator('[data-form="agreement"]');
    assert.equal(await form.locator('[name="artistValue"]').count(), 0);
    await form.locator('[name="price"]').fill('12.401,12');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    await page.getByText('Valor próprio autorizado', { exact: true }).waitFor();
    assert.match(await page.locator('.deal-panel').innerText(), /7\.450,12/);
    assert.match(await page.locator('.timeline').innerText(), /Valor próprio registrado na R4/);
    assert.doesNotMatch(await page.locator('.timeline').innerText(), /Valor do artista/);
    assert.equal(await page.evaluate(key => {
      const state = JSON.parse(localStorage.getItem(key));
      return state.deals.flatMap(deal => deal.shows).find(show => show.id === 'aurora').artistValue;
    }, stateKey), 745012);
    await role(page, 'artist');
    await page.goto(base + '/#resumo/aurora');
    assert.match(await page.locator('.summary-detail').innerText(), /Meu valor autorizado\s+R\$\s*7\.450,12/);
    assert.doesNotMatch(await page.locator('.summary-detail').innerText(), /12\.401,12|Coletivo Prisma/);
    await role(page, 'ana');
    await page.goto(base + '/#novo/2026-12-12');
    assert.equal(await page.locator('[name$="-artistValue"]').count(), 0);
    await page.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await page.locator('[name="clientId"]').selectOption('cliente-norte');
    await page.locator('[name="common-title"]').fill('Show sem valor próprio informado');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.equal(await page.getByText('Valor próprio autorizado', { exact: true }).count(), 0);
    const showID = page.url().split('/').at(-1);
    await role(page, 'artist');
    await page.goto(base + '/#resumo/' + showID);
    assert.match(await page.locator('.summary-detail').innerText(), /Meu valor autorizado\s+Total a definir/);
  });
});

for (const device of [desktop, mobile]) {
  test('S94 · calendário distingue hoje e seleção e mantém entrada — ' + device.viewport.width + ' px', async () => {
    await session(device, async (page, base) => {
      await page.clock.setFixedTime(new Date('2026-12-04T01:30:00Z'));
      await page.goto(base + '/#agenda');
      assert.equal(await page.locator('[data-date="2026-12-03"]').getAttribute('aria-current'), 'date');
      assert.equal(await page.locator('[data-date="2026-12-02"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('[data-date="2026-12-03"]').getAttribute('aria-pressed'), 'false');
      await page.goto(base + '/#novo');
      const date = page.getByLabel('Data do evento', { exact: true });
      const trigger = page.getByRole('button', { name: 'Abrir calendário: data do evento', exact: true });
      const act = locator => device.hasTouch ? locator.tap() : locator.click();
      const picker = page.getByRole('dialog', { name: 'Selecionar data' });
      const pickerClosed = () => page.locator('dialog.date-picker').waitFor({ state: 'detached' });
      const today = picker.getByRole('button', { name: '03/12/2026', exact: true });
      const year = picker.getByLabel('Ano do calendário');
      const month = picker.getByLabel('Mês do calendário');
      await act(trigger);
      assert.equal(await today.getAttribute('aria-current'), 'date');
      assert.equal(await today.getAttribute('aria-pressed'), 'false');
      assert.equal(await today.evaluate(element => element === document.activeElement), true);
      await page.keyboard.press('Escape');
      await pickerClosed();
      assert.equal(await date.inputValue(), '');
      assert.equal(await trigger.evaluate(element => element === document.activeElement), true);

      await date.fill('01/01/2027');
      await act(trigger);
      assert.equal(await year.inputValue(), '2027');
      assert.equal(await month.inputValue(), '1');
      assert.equal(await picker.getByRole('button', { name: '01/01/2027' }).getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await year.inputValue(), '2026');
      assert.equal(await month.inputValue(), '12');
      await act(picker.getByRole('button', { name: 'Hoje', exact: true }));
      assert.equal(await date.inputValue(), '01/01/2027');
      assert.equal(await today.getAttribute('aria-pressed'), 'false');
      await act(picker.getByRole('button', { name: 'Limpar data' }));
      await pickerClosed();
      assert.equal(await date.inputValue(), '');

      await date.fill('31/02/2027');
      await act(trigger);
      assert.equal(await today.getAttribute('aria-current'), 'date');
      await act(picker.getByRole('button', { name: 'Fechar calendário' }));
      await pickerClosed();
      assert.equal(await date.inputValue(), '31/02/2027');
      await date.fill('03/12/2026');
      await act(trigger);
      assert.equal(await today.getAttribute('aria-pressed'), 'true');
      assert.equal(await today.getAttribute('aria-current'), 'date');
      await fits(page);
    });
  });
}

test('S95 · modal cancela, mantém erros e seleciona o local no ID certo sem duplicar', async () => {
  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    await role(page, 'admin');
    await page.goto(base + '/#novo/2026-12-11');
    const main = page.locator('#new-form');
    await main.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await main.locator('[data-action="open-add-artist"]').tap();
    const ad = page.getByRole('dialog').last();
    await ad.locator('[name="artist"]').selectOption('Duo Maré');
    await ad.getByRole('button', { name: 'Adicionar', exact: true }).tap();
    await ad.waitFor({ state: 'hidden' });

    const location = main.locator('[data-catalog="venue"]').first();
    const showId = await location.getAttribute('data-catalog-for');
    await main.locator('[name="common-title"]').fill('Nome preservado no modal');
    await main.getByLabel('Por apresentação', { exact: true }).tap();
    await main.locator('[name="s0-price"]').fill('123,45');
    const trigger = location.locator('[data-action="open-catalog"]');
    await trigger.scrollIntoViewIfNeeded();
    const scroll = await page.evaluate(() => scrollY);
    await trigger.tap();
    const dialog = page.getByRole('dialog', { name: 'Novo local' });
    const name = dialog.getByLabel('Nome do local', { exact: true });
    assert.equal(await dialog.locator('form form').count(), 0);
    assert.equal(await name.evaluate(node => node === document.activeElement), true);
    await name.fill('Local cancelado');
    await page.keyboard.press('Escape');
    await dialog.getByRole('button', { name: 'Descartar alterações', exact: true }).tap();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
    assert.equal(await page.evaluate(() => scrollY), scroll);
    assert.doesNotMatch(await location.locator('[name="common-venueId"]').innerText(), /cancelado/);

    await trigger.tap();
    await afterWrite(page, dialog.getByRole('button', { name: 'Criar e usar local' }).tap());
    assert.match(await dialog.getByRole('alert').innerText(), /nome/);
    await name.fill('Palco 42');
    await dialog.getByLabel('Telefone operacional com código do país').fill('123ABC');
    await afterWrite(page, dialog.getByRole('button', { name: 'Criar e usar local' }).tap());
    assert.match(await dialog.locator('[data-numeric-error]:visible').innerText(), /telefone/);
    assert.equal(await name.inputValue(), 'Palco 42');
    await dialog.getByLabel('Telefone operacional com código do país').fill('+351 (21) 000-0000');
    await dialog.getByLabel('Endereço do local').fill('Rua Sintética');
    await dialog.locator('form').evaluate(form => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await location.getAttribute('data-catalog-for'), showId);
    assert.equal(await location.locator('option:checked').innerText(), 'Palco 42');
    assert.equal(await location.getByRole('option', { name: 'Palco 42' }).count(), 1);
    await main.locator('.r5-venue-override > summary').tap();
    assert.match(await main.locator('[name="common-address"]').inputValue(), /Rua Sintética/);
    assert.equal(await main.locator('[name="common-title"]').inputValue(), 'Nome preservado no modal');
    assert.equal(await main.locator('[name="s0-price"]').inputValue(), '123,45');
    await page.reload();
    await page.goto(base + '/#novo/2026-12-11');
    assert.equal(await main.locator('.member-card').count(), 2);
    assert.equal(await location.getByRole('option', { name: 'Palco 42' }).count(), 1);
    await fits(page);
  });
});

test('S96 · edição mantém contatos manuais e antigos, troca atualiza apenas herança', async () => {
  await session(desktop, async (page, base) => {
    const state = seed();
    const packet = state.deals.find(deal => deal.id === 'acordo-brisa');
    const [first, sibling] = packet.shows;
    const catalogClient = state.clients.find(client => client.id === packet.clientId);
    Object.assign(first, { contact: 'manual-anterior@example.test', venueTelephone: '+351 210 000 000', venueEmail: 'operacao@example.test' });
    Object.assign(sibling, { contact: catalogClient.contact, contactSourceClientId: catalogClient.id });
    await page.evaluate(data => localStorage.setItem('nine-shows-p01-r4-state-v1', JSON.stringify(data)), state);
    await page.goto(base + '/#show/' + first.id);
    await page.reload();
    await page.locator('#edit-location').click();
    const location = page.locator('[data-form="location"]');
    assert.equal(await location.locator('[name="contact"], [name="venueTelephone"], [name="venueEmail"]').count(), 0);
    await location.getByLabel('Endereço deste Show').fill('Endereço revisado');
    await afterWrite(page, location.getByRole('button', { name: 'Salvar local e contato' }).click());
    await page.locator('#edit-client').click();
    await page.getByLabel('Cliente da carteira').selectOption('cliente-norte');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar troca de cliente' }).click());
    await acknowledgeBrowserImpact(page);
    const persisted = await page.evaluate(id => JSON.parse(localStorage.getItem('nine-shows-p03-r1-state-v1')).deals.find(deal => deal.id === id), packet.id);
    assert.equal(persisted.shows[0].contact, first.contact);
    assert.equal(persisted.shows[0].venueTelephone, first.venueTelephone);
    assert.equal(persisted.shows[0].venueEmail, first.venueEmail);
    assert.equal(persisted.shows[1].contactSourceClientId, 'cliente-norte');
    assert.match(persisted.shows[1].contact, /agenda-prisma@example.test/);
    assert.deepEqual(persisted.evidence, packet.evidence);
    await role(page, 'bruno');
    await page.goto(base + '/#resumo/' + first.id);
    assert.doesNotMatch(await page.locator('.summary-detail').innerText(), /manual-anterior|operacao@example.test|\+351|Coletivo Prisma/);
    await page.goto(base + '/#show/' + first.id);
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor();
  });
});

test('S97/S98 · parcelas calculadas, centavos exatos e edição sem reescrever valores', async () => {
  await session(mobile, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    await form.locator('[name="common-title"]').fill('Mostra das Parcelas');
    await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[data-action="add-installment"]').tap();
    await form.getByLabel('Percentual da parcela').fill('30');
    assert.match(await form.locator('[data-installment-status]').innerText(), /Total a definir.*pendentes/);
    assert.equal(await form.getByLabel('Valor da parcela').inputValue(), '');
    const total = form.locator('[name="s0-fee"]');
    await total.pressSequentially('8a000');
    assert.equal(await total.inputValue(), '8000');
    for (const raw of ['8000', '8000,00', '8.000', '8.000,00']) {
      await total.focus();
      await total.press('ControlOrMeta+a');
      await page.keyboard.insertText(raw);
      await total.press('Tab');
      assert.equal(await total.inputValue(), '8.000,00');
    }
    await form.locator('[data-action="add-installment"]').tap();
    await form.getByLabel('Percentual da parcela').nth(1).fill('30');
    await form.locator('[data-action="add-installment"]').tap();
    await form.getByLabel('Percentual da parcela').nth(2).fill('40');
    assert.deepEqual(await form.getByLabel('Valor da parcela').evaluateAll(elements => elements.map(el => el.value)), ['2.400,00', '2.400,00', '3.200,00']);
    assert.match(await form.locator('[data-installment-status]').innerText(), /100%.*Total distribuído/);
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).tap());
    await page.locator('#edit-agreement').tap();
    const agreement = page.locator('[data-form="agreement"]');
    await agreement.locator('[name="fee"]').fill('9000');
    await agreement.locator('[data-joint-installments] > summary').tap();
    assert.match(await agreement.locator('[data-installment-status]').innerText(), /Ainda não parcelado R\$\s*1\.000,00/);
    assert.equal(await agreement.getByLabel('Valor da parcela').first().inputValue(), '2.400,00');
    await afterWrite(page, agreement.getByRole('button', { name: 'Salvar acordo' }).tap());
    await acknowledgeBrowserImpact(page);
    await page.locator('#edit-installments').tap();
    const partsForm = page.locator('[data-form="installments"]');
    assert.equal(await partsForm.getByLabel('Valor da parcela').last().inputValue(), '3.200,00');
    await partsForm.getByRole('button', { name: 'Recalcular pelos percentuais registrados' }).tap();
    assert.equal(await partsForm.getByLabel('Valor da parcela').last().inputValue(), '3.600,00');
    await partsForm.getByRole('button', { name: 'Remover parcela 2' }).tap();
    assert.deepEqual(await partsForm.locator('[data-installment-number]').allTextContents(), ['1ª parcela', '2ª parcela']);
    await partsForm.getByLabel('Valor da parcela').last().fill('10.000,55');
    assert.match(await partsForm.locator('[data-installment-status]').innerText(), /Excedem/);
    await afterWrite(page, partsForm.getByRole('button', { name: 'Salvar parcelas' }).tap());
    assert.match(await partsForm.locator('.form-error').innerText(), /ultrapassam.*3\.700,55/);
    assert.equal(await partsForm.getByLabel('Valor da parcela').last().inputValue(), '10.000,55');
    assert.match(await page.locator('.agreed-payments').innerText(), /3\.200,00/);
    await fits(page);
  });
});

test('S99 · modos adaptativos, rascunho preservado e revisão de divergência anterior', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    const main = form.locator('[name="s0-pricingType"]');
    await main.selectOption('global');
    await form.locator('[name="s0-price"]').fill('8000');
    await main.selectOption('fee');
    await form.locator('[name="s0-fee"]').fill('1500,5');
    await form.locator('[name="s0-fee"]').press('Tab');
    assert.equal(await form.locator('[name="s0-fee"]').inputValue(), '1.500,50');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /1\.500,50/);
    await main.selectOption('client');
    assert.match(await form.locator('[data-agreement-detail]').innerText(), /Logística por conta do contratante/);
    assert.equal(await form.locator('[name="s0-logistics"]').isVisible(), false);
    await main.selectOption('breakdown');
    await form.locator('[name="s0-logistics"]').fill('0');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /1\.500,50/);
    await main.selectOption('global');
    assert.equal(await form.locator('[name="s0-price"]').inputValue(), '8.000,00');
    assert.equal(await form.locator('[name="s0-fee"]').isVisible(), false);
    await form.locator('[name="common-title"]').fill('Acordo global sintético');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    await page.locator('#edit-partial').click();
    const partialDlg = page.getByRole('dialog').last();
    await partialDlg.locator('[name="fee"]').fill('4500');
    await afterWrite(page, partialDlg.getByRole('button', { name: 'Salvar composição' }).click());
    assert.match(await page.locator('.deal-panel .r5-value').innerText(), /8\.000,00/);
    assert.doesNotMatch(await page.locator('.deal-panel').innerText(), /1\.500,50/);
    assert.match(await page.locator('.deal-panel').innerText(), /4\.500,00/);
    await page.locator('#edit-agreement').click();
    assert.equal(await page.locator('[data-form="agreement"] [name="pricingType"]').inputValue(), 'global');
    const state = seed();
    const show = state.deals.flatMap(deal => deal.shows).find(show => show.id === 'aurora');
    Object.assign(show, { price: 999999, composition: { mode: 'breakdown', fee: 700000, logistics: 300000 } });
    await page.evaluate(state => localStorage.setItem('nine-shows-p03-r1-state-v1', JSON.stringify(state)), state);
    await page.goto(base + '/#show/aurora');
    await page.reload();
    await page.locator('#edit-agreement').click();
    const agreement = page.locator('[data-form="agreement"]');
    assert.match(await agreement.locator('[data-agreement-detail]').innerText(), /9\.999,99.*10\.000,00/);
    await agreement.getByLabel('Condições negociadas').fill('Edição independente');
    await afterWrite(page, agreement.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await page.locator('.deal-panel .r5-value').innerText(), /9\.999,99/);
    await page.locator('#edit-agreement').click();
    await agreement.getByLabel('Usar os valores da composição').check();
    await afterWrite(page, agreement.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await page.locator('.deal-panel .r5-value').innerText(), /10\.000,00/);
    assert.match(await page.locator('.timeline').innerText(), /9\.999,99/);
  });
});

test('S97 R4.3 · composição parcial, cálculo bidirecional, teto no cadastro e confirmação', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    await form.locator('[name="common-title"]').fill('Acordo com logística em aberto');
    await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    const mode = form.locator('[name="s0-pricingType"]');
    const fees = form.locator('[name="s0-fee"]');
    const logistics = form.locator('[name="s0-logistics"]');
    const status = form.locator('[data-installment-status]');
    const amount = form.getByLabel('Valor da parcela');
    const ratio = form.getByLabel('Percentual da parcela');
    await mode.selectOption('breakdown');
    await fees.pressSequentially('5000');
    assert.match(await form.locator('[data-agreement-detail]').innerText(), /Cachê informado.*5\.000,00.*Falta informar a logística/);
    for (const [index, value] of ['1000', '2000', '3000'].entries()) {
      await form.locator('[data-action="add-installment"]').click();
      await amount.nth(index).pressSequentially(value);
      assert.equal(await ratio.nth(index).inputValue(), '');
    }
    assert.match(await status.innerText(), /6\.000,00.*Total a definir/);
    await logistics.fill('1000');
    assert.deepEqual(await ratio.evaluateAll(fields => fields.map(field => field.value)), ['16,6667', '33,3333', '50']);
    await amount.last().fill('3000,01');
    assert.match(await status.innerText(), /Excedem R\$\s*0,01/);
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await form.locator('.form-error').innerText(), /ultrapassam.*0,01/);
    assert.equal(await amount.first().evaluate(field => field === document.activeElement), true);
    await logistics.fill('0');
    await afterWrite(page, form.getByText('Salvar e confirmar', { exact: true }).click());
    await afterWrite(page, form.getByRole('button', { name: 'Anexar contrato assinado', exact: true }).click());
    assert.match(await form.locator('.form-error').innerText(), /ultrapassam.*1\.000,01/);
    assert.match(page.url(), /#novo/);
    await logistics.fill('1000');
    await ratio.last().fill('50');
    assert.equal(await amount.last().inputValue(), '3.000,00');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    const summary = page.locator('.agreed-payments');
    assert.match(await summary.innerText(), /16,6667%.*33,3333%.*50%/s);
    await page.locator('#edit-agreement').click();
    const edit = page.locator('[data-form="agreement"]');
    await edit.locator('[name="logistics"]').fill('999,99');
    await afterWrite(page, edit.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await edit.locator('.form-error').innerText(), /0,01/);
    assert.match(await summary.innerText(), /3\.000,00/);
  });
});

test('S97 R4.3 · valores e percentuais imediatos em todos os modos, incluindo pacote em aberto', async () => {
  await session(mobile, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    const primary = form.locator('[name="s0-pricingType"]');
    const amount = form.getByLabel('Valor da parcela').first();
    const ratio = form.getByLabel('Percentual da parcela').first();
    await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await form.locator('[data-action="add-installment"]').tap();
    for (const mode of ['global', 'fee', 'client', 'breakdown']) {
      await primary.selectOption(mode);
      const total = mode === 'global' ? form.locator('[name="s0-price"]') : form.locator('[name="s0-fee"]');
      await total.fill('6000');
      if (mode === 'breakdown') await form.locator('[name="s0-logistics"]').fill('0');
      await amount.fill('1000');
      assert.equal(await ratio.inputValue(), '16,6667');
      await ratio.fill('25');
      assert.equal(await amount.inputValue(), '1.500,00');
    }
    await form.locator('[data-action="open-add-artist"]').tap();
    const ad = page.getByRole('dialog').last();
    await ad.locator('[name="artist"]').selectOption('Luna Vale');
    await ad.getByRole('button', { name: 'Adicionar', exact: true }).tap();
    await ad.waitFor({ state: 'hidden' });
    await form.getByLabel('Preço do pacote', { exact: true }).tap();
    assert.equal(await amount.inputValue(), '');
    const bundle = form.locator('[name="total"]');
    await bundle.pressSequentially('6A000');
    assert.equal(await bundle.inputValue(), '6000');
    assert.equal(await amount.inputValue(), '1.500,00');
    await amount.fill('2000');
    assert.equal(await ratio.inputValue(), '33,3333');
    await bundle.fill('0');
    assert.equal(await ratio.inputValue(), '');
    assert.match(await form.locator('[data-installment-status]').innerText(), /Excedem.*2\.000,00/);
    await fits(page);
  });
});

test('S97 R4.3 · pendência anterior, correções e sinal ocorrido acima do total', async () => {
  await session(desktop, async (page, base) => {
    const state = seed();
    const deal = state.deals.find(item => item.shows.some(show => show.id === 'sessao'));
    deal.shows[0].price = 500000;
    deal.installments = [{ id: 'pactuada', amount: 600000, date: '2026-12-20' }];
    await page.evaluate(data => localStorage.setItem('nine-shows-p01-r4-2-state-v1', JSON.stringify(data)), state);
    await page.goto(base + '/#show/sessao');
    await page.reload();
    const summary = page.locator('.agreed-payments');
    assert.match(await summary.innerText(), /6\.000,00.*120%.*pendência de conciliação.*1\.000,00/s);
    await page.locator('#edit-client').click();
    await page.getByLabel('Cliente da carteira').selectOption('cliente-norte');
    await afterWrite(page, page.getByRole('button', { name: 'Salvar troca de cliente' }).click());
    await acknowledgeBrowserImpact(page);
    await afterWrite(page, page.getByRole('button', { name: 'Informar sinal', exact: true }).click());
    const signal = page.locator('[data-form="signal"]');
    const value = signal.getByLabel('Valor do sinal ocorrido');
    await value.pressSequentially('7z000');
    assert.equal(await value.inputValue(), '7000');
    await signal.getByLabel('Data do pagamento', { exact: true }).fill('02/12/2026');
    await afterWrite(page, signal.getByRole('button', { name: 'Registrar sinal' }).click());
    assert.match(await page.locator('.evidence-list').innerText(), /7\.000,00/);
    await page.locator('#edit-agreement').click();
    const form = page.locator('[data-form="agreement"]');
    await form.getByLabel('Valor da parcela').fill('5500');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await summary.innerText(), /5\.500,00.*pendência de conciliação.*500,00/s);
    assert.match(await page.locator('.timeline').innerText(), /6\.000,00.*5\.500,00/s);
    await page.reload();
    assert.match(await page.locator('.evidence-list').innerText(), /7\.000,00/);
    assert.match(await summary.innerText(), /pendência de conciliação/);
    await role(page, 'bruno');
    await page.goto(base + '/#resumo/sessao');
    assert.doesNotMatch(await page.locator('main').innerText(), /5\.500,00|7\.000,00|conciliação/);
  });
});

test('S98 R4.3 · digitação real, seleção, colagem nativa e fallback sem transformar inválido', async () => {
  await session(desktop, async (page, base) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    const total = form.locator('[name="s0-fee"]');
    const duration = form.locator('[name="s0-duration"]');
    await form.locator('[name="common-title"]').fill('Colagem controlada');
    await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await duration.pressSequentially('9A0');
    assert.equal(await duration.inputValue(), '90');
    await total.pressSequentially('1z500,5');
    await total.press('Tab');
    assert.equal(await total.inputValue(), '1.500,50');

    const paste = async (field, text) => {
      await page.evaluate(value => navigator.clipboard.writeText(value), text);
      await field.press('ControlOrMeta+a');
      await field.press('ControlOrMeta+v');
    };
    await paste(total, 'R$ 8.000,00');
    assert.equal(await total.inputValue(), '8.000,00');
    await paste(total, '8a000');
    assert.equal(await total.inputValue(), '8.000,00');
    assert.match(await form.locator('[data-numeric-error]:visible').innerText(), /Colagem recusada/);
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(page.url(), /#novo/);
    assert.equal(await total.evaluate(field => field === document.activeElement), true);
    await paste(total, '6000');
    await form.locator('[data-action="add-installment"]').click();
    const ratio = form.getByLabel('Percentual da parcela');
    await ratio.pressSequentially('2X5,5');
    assert.equal(await ratio.inputValue(), '25,5');
    await paste(ratio, '30%');
    assert.equal(await form.getByLabel('Valor da parcela').inputValue(), '1.800,00');
    await ratio.evaluate(field => {
      field.value = 'abc';
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
    });
    assert.equal(await ratio.inputValue(), '30');
    assert.match(await form.locator('[data-numeric-error]:visible').innerText(), /Entrada recusada/);
    await paste(ratio, '30');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    assert.match(await page.locator('.agreed-payments').innerText(), /1\.800,00.*30%/);
  });
});

test('S101 · CEP, UF e cidade, revisão explícita e preservação internacional e do Show', async () => {
  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    await page.clock.install();
    await page.goto(base + '/#novo/2026-12-11');
    const main = page.locator('#new-form');
    await main.locator('[name="common-title"]').fill('Mostra de Endereços');
    await main.locator('[name="s0-artist"]').selectOption('Duo Maré');
    await main.locator('[data-catalog="client"] [data-action="open-catalog"]').tap();
    const client = page.getByRole('dialog', { name: 'Novo cliente' });
    await client.getByLabel('Nome ou razão social do cliente').fill('Contratante de Ensaio');
    const country = client.getByLabel('País', { exact: true });
    assert.equal(await country.inputValue(), 'Brasil');
    await client.getByLabel('País emissor do documento').fill('Argentina');
    await client.getByLabel('Número do documento').fill('00-X2');
    const postal = client.locator('[data-catalog-key="postalCode"]');
    const street = client.getByLabel('Endereço do cliente');
    await street.fill('Estrada manual');
    await postal.fill('00000-001');
    await page.clock.runFor(250);
    assert.equal(await street.inputValue(), 'Estrada manual');
    await client.getByRole('button', { name: 'Aplicar endereço sugerido' }).tap();
    assert.equal(await street.inputValue(), 'Rua do Ensaio');
    assert.equal(await client.getByLabel('Bairro').inputValue(), 'Jardim da Aurora');
    assert.equal(await client.getByLabel('Cidade do cliente').inputValue(), 'Campinas');
    assert.equal(await client.getByLabel('Estado (UF)').inputValue(), 'SP');
    assert.deepEqual(await client.locator('[data-address-cities] option').evaluateAll(opts => opts.map(opt => opt.value)), ['Campinas', 'Planalto']);

    await postal.fill('00000-003');
    await country.fill('Canadá');
    await postal.fill('A1A 0B0');
    await page.clock.runFor(250);
    assert.equal(await client.getByLabel('Código postal').inputValue(), 'A1A 0B0');
    assert.equal(await client.getByLabel('Cidade do cliente').getAttribute('list'), null);
    assert.equal(await street.inputValue(), 'Rua do Ensaio');
    await street.fill('Rue du Test');
    await client.getByLabel('Telefone comercial').pressSequentially('+1 (202) X555-0142');
    assert.equal(await client.getByLabel('Telefone comercial').inputValue(), '+1 (202) 555-0142');
    await afterWrite(page, client.getByRole('button', { name: 'Criar e usar cliente' }).tap());
    const clientContactText = await main.locator('[data-client-contact]').innerText();
    assert.match(clientContactText, /00-X2.*Argentina/s);
    assert.match(clientContactText, /A1A 0B0/);

    await main.locator('[data-catalog="venue"] [data-action="open-catalog"]').tap();
    const venue = page.getByRole('dialog', { name: 'Novo local' });
    const venuePostal = venue.getByLabel('CEP', { exact: true });
    await venue.getByLabel('Nome do local').fill('Palco de Endereços');
    await venuePostal.fill('99999-999');
    await page.clock.runFor(250);
    assert.match(await venue.locator('[data-cep-status]').innerText(), /fora do catálogo/);
    await venuePostal.fill('00000-004');
    await page.clock.runFor(250);
    assert.match(await venue.locator('[data-cep-status]').innerText(), /indisponível/);
    await venuePostal.fill('00000-002');
    await page.clock.runFor(250);
    assert.match(await venue.locator('[data-cep-status]').innerText(), /CEP geral/);
    assert.equal(await venue.getByLabel('Cidade do local').inputValue(), 'Planalto');
    assert.equal(await venue.getByLabel('Estado (UF)').inputValue(), 'PR');
    assert.deepEqual(await venue.locator('[data-address-cities] option').evaluateAll(opts => opts.map(opt => opt.value)), ['Curitiba', 'Planalto']);
    assert.equal(await venue.getByLabel('Endereço do local').inputValue(), '');
    await venue.getByLabel('Endereço do local').fill('Estrada Rural');
    await venue.getByLabel('Número do endereço').fill('00B');
    await afterWrite(page, venue.getByRole('button', { name: 'Criar e usar local' }).tap());
    await main.locator('.r5-venue-override > summary').tap();
    const address = main.locator('[name="common-address"]');
    assert.match(await address.inputValue(), /Estrada Rural, 00B.*00000-002/);
    const location = main.locator('[name="common-venueId"]');
    const venueId = await location.inputValue();
    await location.selectOption('');
    await location.selectOption(venueId);
    assert.match(await address.inputValue(), /Estrada Rural, 00B/);
    await address.fill('Portão B · Estrada Rural, 00B');
    await afterWrite(page, main.getByRole('button', { name: 'Salvar negociação' }).tap());
    await page.reload();
    assert.match(await page.locator('.detail-body').innerText(), /Portão B · Estrada Rural, 00B/);
    await fits(page);
  });
});

test('S102 · cabeçalho da Agenda conserva nome longo, ordem e permissão em 320 px', async () => {
  await session({ ...mobile, viewport: { width: 320, height: 740 } }, async (page, base) => {
    const state = seed();
    const show = state.deals.flatMap(deal => deal.shows).find(item => item.id === 'aurora');
    show.title = 'Festival de Inverno Internacional de Música Independente da Serra';
    await page.evaluate(data => localStorage.setItem('nine-shows-p03-r1-state-v1', JSON.stringify(data)), state);
    await page.reload();
    await role(page, 'bruno');
    await page.goto(base + '/#agenda');
    await page.getByRole('link', { name: show.title }).tap();
    const dialog = page.getByRole('dialog');
    assert.deepEqual(await dialog.locator('h2 span').allTextContents(), [show.artist, show.title]);
    assert.equal(await dialog.getByRole('link', { name: 'Abrir ficha comercial' }).count(), 0);
    assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    assert.match(await dialog.innerText(), /Data do evento/);
    await fits(page);
  });
});

test('S97 R4.3 · percentual pendente permanece sem valor até ação explícita', async () => {
  await session(desktop, async (page, base) => {
    await page.goto(base + '/#novo/2026-12-11');
    const form = page.locator('#new-form');
    await form.locator('[name="common-title"]').fill('Percentual pendente');
    await form.locator('[name="s0-artist"]').selectOption('Caio Nuvem');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[data-action="add-installment"]').click();
    await form.getByLabel('Percentual da parcela').fill('30');
    await afterWrite(page, form.getByRole('button', { name: 'Salvar negociação' }).click());
    const summary = page.locator('.agreed-payments');
    assert.match(await summary.innerText(), /30% informado · valor a definir/);
    const edit = page.locator('[data-form="agreement"]');
    const openEdit = () => page.locator('#edit-agreement').click();
    await openEdit();
    await edit.locator('[name="fee"]').fill('8000');
    assert.equal(await edit.getByLabel('Valor da parcela').inputValue(), '');
    await afterWrite(page, edit.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await summary.innerText(), /Há parcelas com valor a definir/);
    await openEdit();
    await edit.getByRole('button', { name: 'Recalcular pelos percentuais registrados' }).click();
    assert.equal(await edit.getByLabel('Valor da parcela').inputValue(), '2.400,00');
    await afterWrite(page, edit.getByRole('button', { name: 'Salvar acordo' }).click());
    await acknowledgeBrowserImpact(page);
    assert.match(await summary.innerText(), /2\.400,00 · 30% do total/);
    assert.match(await summary.innerText(), /Saldo sem previsão de R\$\s*5\.600,00/);
  });
});

test('R4 · Semana atravessa a virada do mês e conserva o dia ao voltar ao calendário', async () => {
  const {context,page,check} = await open(environment.browser,environment.base,desktop);
  try {
    await page.getByRole('button',{name:'Semana',exact:true}).click();
    const week = page.getByRole('region',{name:'Programação da semana'});
    assert.equal(await week.locator('.list-day').count(),7);
    assert.match(await week.locator('h2').innerText(),/30\/11\/2026.*06\/12\/2026/);
    await page.getByRole('button',{name:'Próximo período'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Próximo período');
    assert.match(await week.locator('h2').innerText(),/07\/12\/2026.*13\/12\/2026/);
    await page.getByRole('button',{name:'Mês',exact:true}).click();
    assert.equal(await page.locator('.day[aria-pressed=true]').getAttribute('data-date'),'2026-12-09');
    check();
  } finally {await context.close();}
});
