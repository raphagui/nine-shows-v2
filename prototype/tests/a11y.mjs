import axe from 'axe-core';
import { desktop, mobile, fits, open, role, setup } from './browser-support.mjs';

const devices = [
  ['1440×900', desktop],
  ['390×844', mobile],
  ['320×740', { ...mobile, viewport: { width: 320, height: 740 } }],
  ['1024×900', { viewport: { width: 1024, height: 900 } }],
];
const routes = ['agenda', 'comercial', 'novo/2026-12-02', 'show/virada', 'resumo/aurora'];
const { browser, base, close } = await setup();
try {
  for (const [name, device] of devices) {
    const { context, page, check } = await open(browser, base, device);
    await page.clock.setFixedTime(new Date('2026-12-03T15:00:00Z'));
    async function audit(label) {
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
        await page.getByRole('button', { name: 'Fechar resumo' }).click();
      }
      if (route.startsWith('novo/')) {
        await page.getByRole('button', { name: 'Salvar negociação' }).click();
        await audit('novo · cliente obrigatório');
        await page.getByText('Novo cliente', { exact: true }).click();
        await audit('novo · cadastro contextual');
        await page.getByLabel('Endereço do cliente').fill('Rua digitada');
        await page.getByLabel('CEP', { exact: true }).fill('00000-001');
        await page.getByRole('button', { name: 'Aplicar endereço sugerido' }).waitFor();
        await audit('novo · sugestão de CEP em conflito');
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await page.getByRole('button', { name: 'Abrir calendário: data do evento', exact: true }).click();
        await audit('novo · calendário');
        await page.getByRole('button', { name: 'Fechar calendário' }).click();
        await page.getByLabel('Valor negociado').fill('5000');
        await page.getByRole('button', { name: 'Adicionar parcela' }).click();
        await page.getByLabel('Valor da parcela').fill('5000,01');
        await audit('novo · excesso de um centavo');
      }
      if (route === 'show/virada') {
        await page.getByRole('button', { name: 'Trocar cliente' }).click();
        await audit('show · troca de cliente');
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
    await role(page, 'finance');
    for (const route of ['financeiro', 'financeiro/aurora']) {
      await page.goto(base + '/#' + route);
      await page.addScriptTag({ content: axe.source });
      await audit(route);
    }
    await page.getByText('Registrar recebimento', { exact: true }).click();
    await audit('financeiro · registro contextual');
    check();
    await context.close();
  }
} finally {
  await close();
}
