import axe from 'axe-core';
import assert from 'node:assert/strict';
import { seed } from '../src/seed.mjs';
import { saveEntry, savePayment } from '../src/production.mjs';
import { reviewSignal } from '../src/receipts.mjs';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const devices = [
  ['1440×900', desktop],
  ['390×844', mobile],
  ['320×740', { ...mobile, viewport: { width: 320, height: 740 } }],
  ['1024×900', { viewport: { width: 1024, height: 900 } }],
];
const routes = ['agenda', 'comercial', 'novo/2026-12-02', 'show/virada', 'resumo/aurora'];
const paymentState = seed();
saveEntry(paymentState, 'aurora', 'lia', 'producao', { requestId: 't1', kind: 'team', personId: 'ivo', description: 'Luz', amount: '150' });
savePayment(paymentState, 'aurora', 'finance', { entryId: 't1', amount: '80', date: '2026-12-02', destination: 'IVO-TESTE' });
reviewSignal(paymentState, 'virada', 'finance', { signalId: 'sinal-virada', status: 'confirmed' });
const { browser, base, close } = await setup();
try {
  for (const [name, device] of devices) {
    const { context, page, check } = await open(browser, base, device);
    await page.clock.setFixedTime(new Date('2026-12-03T15:00:00Z'));
    async function audit(label) {
      await page.locator('html:not([data-saving])').waitFor({ state: 'attached' });
      await fits(page);
      const { violations, incomplete } = await page.evaluate(() => window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }));
      console.log(name, label, JSON.stringify({
        violations: violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]),
        incomplete: incomplete.map(({ id, nodes }) => [id, nodes.map(node => node.target)]),
      }));
      if (violations.length) process.exitCode = 1;
    }
    for (const route of routes) {
      await page.goto(base + '/#' + route);
      await page.addScriptTag({ content: axe.source });
      await audit(route);
      if (route === 'agenda') {
        await page.getByRole('link', { name: 'Festival Aurora' }).click();
        await audit('agenda · resumo contextual');
        for (const [label, target] of [
          ['radar', page.locator('.same.radar-item p').first()],
          ['dados', page.getByRole('dialog').locator('dt').nth(1)],
        ]) {
          const ratio = await target.evaluate(element => {
            const luminance = color => color.match(/[0-9.]+/g).slice(0, 3).map(Number).map(value => {
              const channel = value / 255;
              return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
            }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
            const foreground = luminance(getComputedStyle(element).color);
            let background = 1;
            for (let current = element; current; current = current.parentElement) {
              const color = getComputedStyle(current).backgroundColor;
              if (color === 'rgba(0, 0, 0, 0)') continue;
              background = luminance(color);
              break;
            }
            return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
          });
          assert.ok(ratio >= 4.5);
          console.log(name, 'contraste complementar', label, ratio.toFixed(2) + ':1');
        }
        await page.getByRole('button', { name: 'Fechar resumo' }).click();
      }
      if (route.startsWith('novo/')) {
        await page.getByRole('button', { name: 'Salvar negociação' }).click();
        await audit('novo · cliente obrigatório');
        await page.locator('[data-catalog="client"] [data-action="open-catalog"]').click();
        await audit('novo · cadastro contextual');
        await page.getByLabel('Endereço do cliente').fill('Rua digitada');
        await page.getByLabel('CEP', { exact: true }).fill('00000-001');
        await page.getByRole('button', { name: 'Aplicar endereço sugerido' }).waitFor();
        await audit('novo · sugestão de CEP em conflito');
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await audit('novo · proteção de rascunho');
        await page.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
        await page.getByRole('button', { name: 'Abrir calendário: data do evento', exact: true }).click();
        await audit('novo · calendário');
        await page.getByRole('button', { name: 'Fechar calendário' }).click();
        await page.locator('[name="s0-fee"]').fill('5000');
        await page.locator('[data-action="add-installment"]').click();
        await page.getByLabel('Valor da parcela').fill('5000,01');
        await audit('novo · excesso de um centavo');
      }
      if (route === 'show/virada') {
        await page.locator('#edit-client').click();
        await audit('show · troca de cliente');
        await page.keyboard.press('Escape');
        await page.getByText('Adiar apresentação', { exact: true }).click();
        await page.getByRole('button', { name: 'Confirmar adiamento', exact: true }).click();
        await audit('show · reagendamento aberto após adiar');
      }
    }
    await role(page, 'lia');
    for (const route of ['producao', 'producao/aurora']) {
      await page.goto(base + '/#' + route);
      await page.addScriptTag({ content: axe.source });
      await audit(route);
    }
    await page.getByText('Adicionar despesa', { exact: true }).click();
    await page.locator('form[data-operation="entry"]:visible').getByRole('button', { name: 'Salvar despesa' }).click();
    await audit('produção · edição e erro');
    await page.locator('form[data-operation="entry"]:visible').getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByText('Adicionar profissional', { exact: true }).click();
    const team = page.locator('form[data-operation="entry"]:visible').filter({ has: page.getByLabel('Nome do profissional') });
    await team.getByLabel('Nome do profissional').fill('L');
    await audit('produção · sugestões por nome');
    await team.getByRole('button', { name: 'Usar o nome digitado como novo', exact: true }).click();
    await audit('produção · cadastro atômico de profissional');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Descartar alterações', exact: true }).click();
    await role(page, 'finance');
    for (const route of ['financeiro', 'financeiro/aurora']) {
      await page.goto(base + '/#' + route);
      await page.addScriptTag({ content: axe.source });
      await audit(route);
    }
    await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
    await page.getByRole('button', { name: 'Outro depósito', exact: true }).click();
    await audit('financeiro · registro contextual');
    await page.evaluate(value => localStorage.setItem('nine-shows-p03-r1-state-v1', JSON.stringify(value)), paymentState);
    await page.reload();
    await page.addScriptTag({ content: axe.source });
    await page.getByRole('button', { name: 'Pagamentos', exact: true }).click();
    await audit('financeiro · lista com Pix e baixa direta');
    await page.getByRole('button', { name: /Mais ações/ }).click();
    await audit('financeiro · menu contextual');
    await page.getByRole('menuitem', { name: 'Histórico de pagamentos', exact: true }).click();
    await page.getByText('Desfazer registro', { exact: true }).click();
    await audit('financeiro · correção de pagamento');
    await page.getByRole('button', { name: 'Fechar', exact: true }).click();
    await role(page, 'admin');
    await page.goto(base + '/#producao/serra');
    await page.getByText('Adicionar despesa', { exact: true }).click();
    await audit('produção · custo pontual da Nine por ADMIN');
    await page.goto(base + '/#show/virada');
    await page.locator('[data-signal-status="sinal-virada"]').getByText('Recebimento confirmado').waitFor();
    await audit('comercial · sinal conferido');
    check();
    await context.close();
  }
} finally {
  await close();
}
