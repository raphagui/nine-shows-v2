import { findShow } from '../src/domain.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import axe from 'axe-core';
import { desktop, mobile, open, fits, setup, role } from './browser-support.mjs';
import { example, concert, day, finance, settle, terms } from './settlement-fixtures.mjs';
import { attributeReceipt, closeAccount, recordRights, recordEconomicPayment, position } from '../src/settlement.mjs';
import { saveParty, savePrices } from '../src/economics.mjs';
import { seed } from '../src/seed.mjs';
import { saveEntry } from '../src/production.mjs';
import { saveReceipt } from '../src/receipts.mjs';

const output = resolve(process.env.P03_EVIDENCE || '../reviews/evidence/p03-r1');
await mkdir(output, { recursive: true });
const devices = [
  ['1440', desktop],
  ['390', mobile],
  ['320', { ...mobile, viewport: { width: 320, height: 740 } }],
  ['1024', { viewport: { width: 1024, height: 900 } }],
];
const key = 'nine-shows-p03-r1-state-v1';
const demo = example();
const partial = structuredClone(demo);
const ownId = partial.artistRules['Luna Vale'][0].artistPayee;
partial.receivers[ownId].name = 'Associação Cultural dos Músicos e Intérpretes do Vale das Veredas · titular fictício';
recordRights(partial, concert, finance, { reason: 'Acordo sintético do laboratório' });
const first = position(partial, concert).rows.find((r) => r.kind === 'share');
recordEconomicPayment(partial, concert, finance, {
  line: first.line,
  amount: '80',
  date: day,
  recipient: first.payee.name,
  destination: first.payee.destination,
  occurred: true,
});
saveParty(partial, finance, {
  personId: first.personId,
  destination: 'DESTINO-FICTICIO-DE-RECEBIMENTO-COM-NOME-COMPRIDO-EXCLUSIVO-DO-LABORATORIO',
  destinationType: 'pix',
});
const done = structuredClone(demo);
settle(done);
closeAccount(done, concert, finance);
const pkg = structuredClone(demo),
  a = 'p03-a',
  b = 'p03-b';
const agreement = { values: { [a]: '3500', [b]: '1500' }, reason: 'Atribuição conforme acordo de laboratório' };
savePrices(pkg, a, 'manager', agreement);
terms(pkg, a, { mode: 'fee', base: '3500' });
saveReceipt(pkg, a, finance, { requestId: 'global', book:'internal', holder:findShow(pkg,a).show.economicTerms.at(-1).holder, amount: '5000', date: day });
attributeReceipt(pkg, a, finance, { ...agreement, receiptId: 'global' });
settle(pkg, a, false);
closeAccount(pkg, a, finance);

const clock = '2026-12-04T14:00:00Z';
let count = 0,
  violations = 0;
async function captureControl(runtime, version) {
  for (const [width, device] of devices.slice(0, 2)) {
    const { page, context, check } = await open(runtime.browser, runtime.base, device);
    try {
      await page.clock.setFixedTime(new Date(clock));
      for (const path of ['agenda', 'comercial']) {
        await page.goto(runtime.base + '/#' + path);
        await page.evaluate(() => document.fonts.ready);
        await fits(page);
        await page.mouse.move(0, 0);
        await page.screenshot({ path: join(output, version + '-' + path + '-' + width + '.png') });
      }
      const control=seed();
      saveEntry(control,'aurora','lia','producao',{kind:'team',personId:'ivo',amount:'80',description:'Montagem',requestId:'controle-aurora'});
      const storage=version === 'r3' ? 'nine-shows-p02-r3-state-v1' : key;
      await page.evaluate(([k,s])=>localStorage.setItem(k,JSON.stringify(s)),[storage,control]);
      await page.reload();
      for (const [profile,path,panel] of [['lia','producao','team'],['finance','financeiro','payments'],['finance','financeiro','receipts']]) {
        await role(page,profile);await page.goto(runtime.base+'/#'+path+'/aurora');
        if(panel==='payments') await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
        if (panel==='receipts') await page.getByRole('button',{name:'Recebimentos',exact:true}).click();
        await page.locator(version==='r1'&&path==='financeiro'?'.sectionhead':'#p02-'+panel).first().evaluate(el=>el.scrollIntoView({block:'start'}));
        await page.evaluate(()=>document.fonts.ready);await fits(page);await page.mouse.move(0,0);
        await page.screenshot({path:join(output,version+'-aurora-'+panel+'-'+width+'.png')});
      }
      check();
    } finally {
      await context.close();
    }
  }
}
if (process.argv[2]) {
  const base = await setup(resolve(process.argv[2]));
  try {
    await captureControl(base, 'r3');
  } finally {
    await base.close();
  }
}
const runtime = await setup();
try {
  await captureControl(runtime, 'r1');
  for (const [width, device] of devices) {
    const { context, page, check } = await open(runtime.browser, runtime.base, device);
    page.setDefaultTimeout(6000);
    try {
      await page.clock.setFixedTime(new Date(clock));
      async function load(state, route, profile = finance) {
        await page.evaluate(
          ([key, state, profile]) => {
            localStorage.setItem(key, JSON.stringify(state));
            localStorage.setItem('nine-shows-p03-r1-role-v1', profile);
          },
          [key, state, profile],
        );
        await page.goto(runtime.base + '/#' + route);
        await page.reload();
        await page.addScriptTag({ content: axe.source });
      }
      async function audit(name, focus, capture = false) {
        if (focus)
          await page
            .locator(focus)
            .first()
            .evaluate((el) => el.scrollIntoView({ block: 'start' }));
        await page.evaluate(() => document.fonts.ready);
        await page.mouse.move(0, 0);
        await fits(page);
        const result = await page.evaluate(() =>
          window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }),
        );
        const issues = result.violations.map((i) => [i.id, i.nodes.map((n) => n.target)]);
        const incomplete = result.incomplete.map((i) => i.id);
        console.log(width, name, JSON.stringify({ violations: issues, incomplete }));
        count++;
        violations += issues.length;
        if (capture)
          await page.screenshot({ path: join(output, name + '-' + width + '.png'), animations: 'disabled' });
      }
      async function cmd(name) {
        const sel =
          name === 'attribute'
            ? '[data-command="attribute"], [data-command="p03-attribute-menu"]'
            : '[data-command="' + name + '"]';
        const visible = page.locator(sel).locator('visible=true');
        if (!(await visible.count())) {
          const row = page
            .locator('tr.line, [data-receipt]')
            .filter({ has: page.locator(sel) })
            .first();
          await row.getByRole('button', { name: /Mais ações/ }).click();
        }
        await page.locator(sel).locator('visible=true').first().click();
      }
      async function checkModal(name, step) {
        await cmd(name);
        if (step) await step();
        await audit('modal-' + name, null, ['terms', 'version', 'payment'].includes(name));
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
      }
      await load(seed(), 'artistas');await audit('artistas-sem-configuracao','h1');
      await load(demo, 'artistas');
      await audit('artistas', 'h1', true);
      await page.getByText('Cadastros e exemplos',{exact:true}).click();
      await checkModal('party');
      await checkModal('destination');
      await page.locator('.artist-card').first().click();
      await page.getByRole('button',{name:'Editar participações'}).click();
      await page.locator('[data-add]').click();await audit('modal-version',null,true);await page.keyboard.press('Escape');
      await load(demo, 'financeiro/' + concert);
      await page.getByText('Condições, pendências e histórico',{exact:true}).click();
      await audit('apuracao', 'h1', true);
      await checkModal('terms');
      await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
      await page.locator('tr[data-entry="p03-transporte"] [data-action="row-menu"]').click();
      await page.getByRole('menuitem',{name:'Editar lançamento'}).click();await audit('modal-classify',null);await page.keyboard.press('Escape');
      await page.getByText('Condições, pendências e histórico',{exact:true}).click();
      await checkModal('rights');await checkModal('fact');
      await load(demo, 'financeiro/aurora');
      await audit('pendencias', 'h1', true);
      await load(partial, 'financeiro/' + concert);
      await page.getByRole('button',{name:'Pagamentos',exact:true}).click();
      await audit('pagamentos', 'tr.line', true);
      await page
        .locator('tr.line')
        .first()
        .getByRole('button', { name: /Mais ações/ })
        .click();
      await audit('menu-financeiro', null);
      await page.keyboard.press('Escape');
      await checkModal('payment');
      await checkModal('facts');
      await load(partial, 'financeiro/' + concert);
      await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
      await audit('recebimentos', '.receipt', true);
      await load(pkg, 'financeiro/' + b);
      await page.getByText('Condições, pendências e histórico',{exact:true}).click();
      await audit('pacote', '[data-command="prices"]', true);
      await checkModal('prices');
      await checkModal('attribute');
      const ready=structuredClone(demo);settle(ready);await load(ready,'financeiro/'+concert);await checkModal('close');
      await load(done, 'financeiro/' + concert);
      await audit('fechamento', 'h1', true);
      await page.getByText('Condições, pendências e histórico',{exact:true}).click();
      await checkModal('review');
      await load(done, 'artistas', 'artist');
      await page.locator('.artist-card').first().click();
      await audit('artista-pdf', '[data-action="p03-pdf"]', true);
      if (width === '1440') {
        const download = page.waitForEvent('download');
        await page.locator('[data-action="p03-pdf"]').click();
        await (await download).saveAs(join(output, 'demonstrativo-artista.pdf'));
      }
      check();
    } finally {
      await context.close();
    }
  }
} finally {
  await runtime.close();
}
console.log('Avaliações:', count, 'violações:', violations);
assert.equal(violations, 0);
