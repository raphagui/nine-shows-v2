import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { setup, role, desktop, mobile, fits } from './browser-support.mjs';
import { concert as PALCO, finance } from './settlement-fixtures.mjs';

const tablet = { ...desktop, viewport: { width: 1024, height: 900 } };
const compact = { ...mobile, viewport: { width: 320, height: 740 } };

const OFFLINE_URL = new URL('../offline/nine-shows-p03-r1.html', import.meta.url);
const STATE_KEY = 'nine-shows-p03-r1-state-v1';
const ROLE_KEY = 'nine-shows-p03-r1-role-v1';

let runtime;
before(async () => { runtime = await setup(); });
after(async () => runtime?.close());

async function openOffline(device, { hash = 'agenda', actor = 'ana', state = null } = {}) {
  const context = await runtime.browser.newContext({ ...device, offline: true, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  const external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().startsWith('http')) external.push(r.url()); });

  let base = OFFLINE_URL.href;
  try {
    await page.goto(base);
  } catch (e) {
    assert.match(e.message, /ERR_BLOCKED_BY_ADMINISTRATOR/);
    base = 'http://r52-offline.invalid/';
    const html = await readFile(OFFLINE_URL, 'utf8');
    await context.route(base, r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(base);
  }
  await page.evaluate(([stateKey, roleKey, initialState, initialRole]) => {
    localStorage.clear();
    if (initialState) localStorage.setItem(stateKey, JSON.stringify(initialState));
    localStorage.setItem(roleKey, initialRole);
  }, [STATE_KEY, ROLE_KEY, state, actor]);
  await page.goto(base + '#' + hash);
  await page.reload();
  await page.locator('main h1').waitFor();
  return {
    page,
    base,
    context,
    saved: () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), STATE_KEY),
    close: async () => {
      assert.deepEqual(errors, [], 'Erros de runtime inesperados');
      assert.deepEqual(external.filter(u => u !== base), [], 'Requisições externas inesperadas no HTML offline');
      await context.close();
    },
  };
}

const dialog = page => page.getByRole('dialog').last();

test('R5.2 H01 · superfície clicável na Agenda e Comercial, modal Ver acordo sem eleição arbitrária e negação de acesso por perfil', async () => {
  const s = await openOffline(desktop, { hash: 'agenda', actor: 'ana' });
  try {
    const { page, base } = s;
    // Agenda: abrir radar irmão NÃO abre modal de resumo; clicar no card abre resumo
    const viradaCard = page.locator('article.agenda-item').filter({ has: page.locator('a.r5-showrow[href="#resumo/virada"]') });
    await viradaCard.locator('details.row-radar > summary').click();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await viradaCard.locator('a.r5-showrow').click();
    await dialog(page).getByRole('heading', { name: /Virada no Mirante/ }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog[open]').count(), 0);

    // Teclado Space no card da Agenda também abre o resumo
    await viradaCard.locator('a.r5-showrow').focus();
    await page.keyboard.press('Space');
    await dialog(page).getByRole('heading', { name: /Virada no Mirante/ }).waitFor();
    await page.keyboard.press('Escape');

    // Comercial: linha unitária inteira abre Ficha; grupo multi-Show abre Ver acordo sem escolher irmão arbitrário
    await page.goto(base + '#comercial');
    await page.locator('.r5-list').waitFor();
    const groupTrigger = page.locator('[data-action="agreement-overview"]').first();
    await groupTrigger.click();
    const modal = dialog(page);
    await modal.locator('#agreement-overview-title').waitFor();
    assert.ok(await modal.locator('a[href^="#show/"]').count() >= 2, 'Modal deve listar todas as apresentações do acordo');
    await modal.locator('a[href^="#show/"]').first().click();
    await page.locator('.detail-body').waitFor();

    // Retorno ao Comercial e clique direto na linha unitária
    await page.goto(base + '#comercial');
    await page.locator('a.r5-listrow').first().click();
    await page.locator('.detail-body').waitFor();

    // Matriz negativa de perfis: sem vazamento de carteira/preços
    for (const [actor, deniedHash, forbiddenPattern] of [
      ['bruno', 'show/aurora', /Coletivo Prisma|14\.000,00/],
      ['artist', 'comercial', /Coletivo Prisma|Cliente da carteira/],
      ['manager', 'show/aurora', /Coletivo Prisma|14\.000,00/],
      ['lia', 'comercial', /Coletivo Prisma|Cliente da carteira/],
      ['finance', 'comercial', /Novo Show/],
      ['dupla', 'comercial', /Coletivo Prisma|Cliente da carteira/],
    ]) {
      await role(page, actor);
      await page.goto(base + '#' + deniedHash);
      await page.locator('main h1').waitFor();
      assert.doesNotMatch(await page.locator('main').innerText(), forbiddenPattern, `Vazamento indevido para papel ${actor}`);
    }
  } finally {
    await s.close();
  }
});

test('R5.2 R5-H01 · alternância 3000 -> Por apresentação 2000+1500=3500 -> volta 3000 -> salva 3500 sem teto inativo', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page, saved } = s;
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    // H02: cartão privado de cliente preenchido automaticamente
    assert.match(await form.locator('[data-client-contact]').innerText(), /Coletivo Prisma|Norte Eventos|Selecionado/);

    await form.locator('[name="common-title"]').fill('Festival R52 A');
    await form.locator('[data-action="open-add-presentation"]').click();
    const pd = dialog(page);
    await pd.locator('[name="artist"]').selectOption('Banda Horizonte');
    await pd.locator('[name="title"]').fill('Festival R52 B');
    await pd.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await pd.waitFor({ state: 'hidden' });

    // Modo Preço do pacote: digita 3000
    await form.locator('[name="total"]').fill('3000');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /3\.000,00/);

    // Alterna para Por apresentação: 2000 + 1500 = 3500 SEM erro artificial de teto 3000
    await form.getByLabel('Por apresentação', { exact: true }).check();
    await form.locator('[name="s0-price"]').fill('2000');
    await form.locator('[name="s1-price"]').fill('1500');
    assert.match(await form.locator('[data-agreement-total]').innerText(), /3\.500,00/);
    assert.equal(await form.locator('.form-error').isVisible(), false);

    // Recarrega e confirma que o rascunho preservou ambos os caminhos
    await page.reload();
    await page.locator('#new-form').waitFor();
    assert.equal(await page.locator('#new-form').getByLabel('Por apresentação', { exact: true }).isChecked(), true);
    assert.match(await page.locator('[data-agreement-total]').innerText(), /3\.500,00/);

    // Alterna de volta para Preço do pacote: recupera 3.000,00 do rascunho
    await page.locator('#new-form').getByLabel('Preço do pacote', { exact: true }).check();
    assert.equal(await page.locator('#new-form [name="total"]').inputValue(), '3.000,00');
    assert.match(await page.locator('[data-agreement-total]').innerText(), /3\.000,00/);

    // Volta para Por apresentação e salva: deve persistir 3500 com explicitTotal === null
    await page.locator('#new-form').getByLabel('Por apresentação', { exact: true }).check();
    await page.locator('#new-form').getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('.detail-body').waitFor();

    const data = await saved();
    const created = data.deals.find(d => d.shows.some(x => x.title === 'Festival R52 A'));
    assert.ok(created, 'Acordo criado deve existir no estado salvo');
    assert.equal(created.total, 350000);
    assert.equal(created.explicitTotal, null);
  } finally {
    await s.close();
  }
});

test('R5.2 R5-H02 · destaque âmbar dinâmico de madrugada (01:00, 00:00, 06:59, 07:00, vazio, inválido, D+1)', async () => {
  const s = await openOffline(desktop, { hash: 'novo', actor: 'ana' });
  try {
    const { page } = s;
    const form = page.locator('#new-form');
    const time = form.getByLabel('Horário da apresentação');
    const date = form.getByLabel('Data do evento', { exact: true });
    const night = form.locator('.r52-night').first();
    const check = form.getByLabel('Madrugada seguinte');

    await date.fill('18/12/2026');
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), false);

    // 01 -> 01:00 aciona destaque imediatamente
    await time.fill('01');
    await time.blur();
    assert.equal(await time.inputValue(), '01:00');
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), true);
    assert.equal(await night.locator('[data-night-title]').isVisible(), true);

    // 00:00 e 06:59 mantêm destaque
    await time.fill('00:00');
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), true);
    await time.fill('06:59');
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), true);

    // 07:00 limpa destaque
    await time.fill('07:00');
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), false);

    // Marcar D+1 com 22:00 mantém destaque e atualiza data efetiva sem mudar data comercial
    await time.fill('22:00');
    await check.check();
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), true);
    assert.match(await night.innerText(), /19\/12\/2026/);
    assert.equal(await date.inputValue(), '18/12/2026');

    // Desmarcar e limpar horário remove destaque
    await check.uncheck();
    await time.fill('');
    assert.equal(await night.evaluate(el => el.classList.contains('night-relevant')), false);
  } finally {
    await s.close();
  }
});

test('R5.2 H03 / M-01 / M-02 / M-04 / M-05 · Ficha com gatilho único, modal limpo, inclusão com local editável e edição de pacote individual', async () => {
  const s = await openOffline(desktop, { hash: 'show/aurora', actor: 'ana' });
  try {
    const { page, base } = s;
    // H03 / M-02: gatilhos únicos sem <details> duplicados de edição
    for (const id of ['#edit-client', '#edit-schedule', '#edit-location', '#edit-identity', '#edit-agreement', '#edit-conditions']) {
      assert.equal(await page.locator(id).count(), 1, `Gatilho único esperado: ${id}`);
    }
    assert.equal(await page.locator('summary', { hasText: /^Editar (local e contato|data e horário|nome do evento|acordo)$/ }).count(), 0);

    // M-01: Cancelar troca de cliente fecha o modal limpo e devolve foco
    await page.locator('#edit-client').click();
    await dialog(page).locator('[data-action="close-client"]').click();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'edit-client');

    // M-04: Adicionar apresentação sugere local comum editável e permite mudar para outro local/data
    await page.getByText('Adicionar apresentação', { exact: true }).click();
    const inc = page.locator('[data-form="include-show"]');
    assert.notEqual(await inc.getByLabel('Cidade da nova apresentação').inputValue(), '');
    await inc.getByLabel('Artista').selectOption('Banda Horizonte');
    await inc.getByLabel('Nome da nova apresentação').fill('Aurora · Sessão 2');
    await inc.getByLabel('Data da nova apresentação', { exact: true }).fill('19/12/2026');
    await inc.getByLabel('Cidade da nova apresentação').fill('Campinas · SP');
    await inc.getByRole('button', { name: 'Incluir em negociação' }).click();
    await page.locator('.siblings a').nth(1).waitFor();
    assert.match(await page.locator('.siblings').innerText(), /Banda Horizonte/);

    // M-05: pacote individual 3500+1500 -> editar A para 4000 e parcela 5500 aceita em prévia e no save; 5500,01 rejeitada
    await page.goto(base + '#novo');
    const form = page.locator('#new-form');
    await form.locator('[name="s0-artist"]').selectOption('Luna Vale');
    await form.locator('[name="clientId"]').selectOption('cliente-norte');
    await form.locator('[name="common-title"]').fill('M05 Show A');
    await form.locator('[data-action="open-add-presentation"]').click();
    const pd2 = dialog(page);
    await pd2.locator('[name="artist"]').selectOption('Duo Maré');
    await pd2.locator('[name="title"]').fill('M05 Show B');
    await pd2.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await pd2.waitFor({ state: 'hidden' });
    await form.getByLabel('Por apresentação', { exact: true }).check();
    await form.locator('[name="s0-price"]').fill('3500');
    await form.locator('[name="s1-price"]').fill('1500');
    await form.getByRole('button', { name: 'Salvar negociação' }).click();
    await page.locator('#edit-agreement').waitFor();

    await page.locator('#edit-agreement').click();
    const ed = dialog(page).locator('[data-form="agreement"]');
    await ed.locator('[name="sh-0-price"]').fill('4000');
    await ed.locator('[data-joint-installments] > summary').click();
    await ed.locator('[data-action="add-installment"]').click();
    await ed.getByLabel('Data da parcela', { exact: true }).fill('20/12/2026');
    await ed.getByLabel('Valor da parcela (R$)').fill('5500,01');
    assert.match(await ed.locator('[data-installment-status]').innerText(), /Excedem R\$\s*0,01/);
    await ed.getByRole('button', { name: 'Salvar acordo' }).click();
    await ed.locator('.form-error').waitFor();
    assert.match(await ed.locator('.form-error').innerText(), /ultrapassa|Excedem/);

    await ed.getByLabel('Valor da parcela (R$)').fill('5500');
    assert.doesNotMatch(await ed.locator('[data-installment-status]').innerText(), /Excedem|ultrapassa/);
    await ed.getByRole('button', { name: 'Salvar acordo' }).click();
    await dialog(page).waitFor({ state: 'hidden' }).catch(() => {});
    await page.locator('.agreed-payments').waitFor();
    assert.match(await page.locator('.agreed-payments').innerText(), /5\.500,00/);
  } finally {
    await s.close();
  }
});

test('R5.2 H04 / H05 / H06 · parcela quitada, menus visíveis sem hover, excedente positivo, aviso não bloqueante e resolução direta no fechamento', async () => {
  const s = await openOffline(desktop, { hash: 'financeiro/' + PALCO, actor: finance });
  try {
    const { page } = s;
    // Conferir sinal (3000)
    await page.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
    await dialog(page).getByRole('button', { name: 'Confirmar recebimento do sinal' }).click();
    await dialog(page).waitFor({ state: 'hidden' });

    // Baixa direta na parcela final (7000) desmarcando identificação inline para exercitar pendência H06 / PF-C04
    await page.locator('[data-intake-holder]').uncheck();
    await page.locator('[data-action="mark-received"]').click();
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    // H04: parcela quitada mostra Previsto/Recebido/Saldo R$ 0,00 e SEM botão Registrar depósito
    const inst = page.locator('.r2-installment').last();
    assert.match(await inst.innerText(), /Previsto R\$\s*7\.000,00/);
    assert.match(await inst.innerText(), /Recebido R\$\s*7\.000,00/);
    assert.match(await inst.innerText(), /Saldo[\s\S]*0,00/);
    assert.equal(await page.getByRole('button', { name: 'Registrar depósito' }).count(), 0);

    // H05: todos os botões ... (row-menu) têm geometria visível e contorno sem hover
    const menuCheck = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('.r2-menu-host > .r2-icon-button')];
      return buttons.map(btn => {
        const rect = btn.getBoundingClientRect();
        const path = btn.querySelector('svg path');
        const pathRect = path ? path.getBoundingClientRect() : null;
        const style = getComputedStyle(btn);
        return {
          w: rect.width,
          h: rect.height,
          border: style.borderTopWidth,
          pw: pathRect?.width || 0,
          ph: pathRect?.height || 0,
        };
      });
    });
    assert.ok(menuCheck.length >= 2);
    for (const m of menuCheck) {
      assert.ok(m.w >= 36 && m.h >= 36, `Botão ... muito pequeno: ${JSON.stringify(m)}`);
      assert.notEqual(m.border, '0px', 'Botão ... deve ter contorno visível sem hover');
      assert.ok(m.pw > 10 && m.ph > 2, `Ícone SVG do botão ... invisível: ${JSON.stringify(m)}`);
    }

    // H04: Outro depósito mostra aviso proporcional não bloqueante, permite depósito real, exibe Excedente positivo e permite desfazer
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    const recDialog = dialog(page);
    await recDialog.locator('[data-duplicate-warning]').waitFor();
    await recDialog.getByLabel('Valor recebido').fill('7000');
    await recDialog.getByRole('button', { name: 'Salvar recebimento' }).click();
    await recDialog.waitFor({ state: 'hidden' });

    const pageTextExcess = await page.locator('main').innerText();
    assert.match(pageTextExcess, /Excedente/);
    assert.doesNotMatch(pageTextExcess, /Falta receber\s*[−-]R\$/);
    assert.doesNotMatch(pageTextExcess, /Saldo a receber\s*[−-]R\$/);

    // Desfaz a anotação excedente pelo menu ... visível
    const extraRow = page.locator('[data-receipt]').last();
    await extraRow.getByRole('button', { name: /Mais ações/ }).click();
    await extraRow.getByRole('menuitem', { name: 'Desfazer anotação' }).click();
    await dialog(page).getByLabel('Motivo').fill('Teste de excedente H04');
    await dialog(page).getByRole('checkbox').check();
    await dialog(page).getByRole('button', { name: 'Desfazer apenas a anotação' }).click();
    await dialog(page).waitFor({ state: 'hidden' });
    await page.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();

    // H06 / PF-C04: painel de fechamento mostra causa concreta e atalho leve para conferir onde foi recebido
    const closing = page.locator('.closing');
    assert.match(await closing.innerText(), /titular efetivo|origem dos pagamentos|onde o dinheiro entrou/i);
    assert.equal(await closing.getByRole('button', { name: 'Concluir fechamento' }).isEnabled(), false);
    await closing.getByRole('button', { name: /Conferir onde foi recebido · R\$\s*7\.000,00/ }).click();
    const fixDialog = dialog(page);
    await fixDialog.locator('[name=book]').selectOption('internal');
    await fixDialog.locator('[name=holder]').selectOption('r1-palco');
    await fixDialog.getByRole('button', { name: 'Confirmar origem', exact: true }).click();
    await fixDialog.waitFor({ state: 'hidden' });

    // Pagar todas as 7 obrigações na aba Pagamentos (e verificar menus ... lá também)
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    const payMenus = await page.evaluate(() => [...document.querySelectorAll('.r2-menu-host > .r2-icon-button svg path')].every(p => p.getBoundingClientRect().width > 10));
    assert.equal(payMenus, true, 'Ícones ... na aba Pagamentos devem estar visíveis');
    const payBtns = page.locator('[data-action="mark-paid"],[data-action="p03-paid"]');
    for (let n = await payBtns.count(); n > 0; n--) {
      await payBtns.first().click();
      await page.waitForFunction(k => document.querySelectorAll('[data-action="mark-paid"],[data-action="p03-paid"]').length === k - 1, n);
    }

    // Fechamento agora habilitado e emite PDF v1 imutável
    assert.equal(await closing.getByRole('button', { name: 'Concluir fechamento' }).isEnabled(), true);
    await closing.getByRole('button', { name: 'Concluir fechamento' }).click();
    await dialog(page).getByRole('button', { name: 'Confirmar fechamento' }).click();
    await dialog(page).waitFor({ state: 'hidden' });
    const dlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Ver demonstrativo PDF' }).click();
    const dl = await dlPromise;
    const pdfBytes = await readFile(await dl.path());
    assert.equal(pdfBytes.subarray(0, 8).toString(), '%PDF-1.4');
  } finally {
    await s.close();
  }
});

test('R5.2 M-06 · responsividade 320/390/1024/1440 sem overflow e todos os 5 links da barra visíveis em 320px', async () => {
  for (const [label, device] of [['320', compact], ['390', mobile], ['1024', tablet], ['1440', desktop]]) {
    const s = await openOffline(device, { hash: 'agenda', actor: 'admin' });
    try {
      const { page, base } = s;
      for (const hash of ['agenda', 'comercial', 'novo', 'show/aurora', 'financeiro', 'financeiro/' + PALCO, 'artistas']) {
        await page.goto(base + '#' + hash);
        await page.locator('main h1').waitFor();
        await fits(page);
        if (label === '320' && (hash === 'financeiro' || hash === 'artistas')) {
          const navLinks = await page.evaluate(() => [...document.querySelectorAll('.top-nav a')].map(a => {
            const r = a.getBoundingClientRect();
            return { text: a.textContent.trim(), left: r.left, right: r.right, width: r.width };
          }));
          assert.equal(navLinks.length, 9, `9 links de navegação UX-03B+UX-04 esperados em ${hash}`);
          for (const link of navLinks) {
            assert.ok(link.left >= 0 && link.right <= 321 && link.width > 20, `Link cortado em 320px (${hash}): ${JSON.stringify(link)}`);
          }
        }
      }
    } finally {
      await s.close();
    }
  }
});
