import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import axe from 'axe-core';
import { setup, fits } from './browser-support.mjs';
import { r1Seed } from '../src/r1-demo.mjs';
const out = resolve('../reviews/evidence/p03-r1');
await mkdir(out, { recursive: true });
const state = r1Seed();
state.deals = state.deals.filter((d) => ['p03-encontro', 'r1-acordo-mares'].includes(d.id));
const source = await readFile('../docs/design/NINE_UX_STUDY_01_A.html', 'utf8');
const { browser, base, close } = await setup();
let errors = [],
  reports = [];
try {
  for (const width of [1440, 1024, 390, 320]) {
    const options = {
      viewport: { width, height: width < 400 ? 844 : 900 },
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
    };
    const app = await browser.newPage(options),
      ref = await browser.newPage(options);
    app.on('pageerror', (e) => errors.push(e.message));
    await app.goto(base);
    await app.evaluate((s) => {
      localStorage.setItem('nine-shows-p03-r1-state-v1', JSON.stringify(s));
      localStorage.setItem('nine-shows-p03-r1-role-v1', 'admin');
    }, state);
    await app.goto(base + '/#financeiro');
    await app.reload();
    await ref.setContent(source);
    async function capture(label) {
      await fits(app);
      if (label === 'lista') {
        assert.equal(await app.locator('.listrow').count(), 2);
        assert.match(await app.locator('.metric').first().innerText(), /10.000,00/);
        assert.match(await app.locator('.metric').last().innerText(), /6.700,00/);
      }
      if (width < 700 && ['pagamentos', 'fee'].includes(label)) {
        for (const page of [ref, app])
          await page.locator('.tabs').evaluate((el) => el.scrollIntoView({ block: 'start' }));
        assert.ok(
          await app
            .locator('tr.line')
            .first()
            .evaluate((el) => el.clientWidth >= el.closest('table').clientWidth - 2),
        );
      }
      const files = ['ux', 'r1'].map((prefix) => join(out, prefix + '-' + label + '-' + width + '.png'));
      for (const [i, page] of [ref, app].entries())
        await page.screenshot({ path: files[i], animations: 'disabled' });
      execFileSync('convert', [
        ...files,
        '+append',
        join(out, 'comparacao-' + label + '-' + width + '.webp'),
      ]);
      await app.addScriptTag({ content: axe.source });
      const result = await app.evaluate(async () => {
        const r = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        });
        return {
          violations: r.violations.map((x) => [x.id, x.nodes.map((n) => [n.target, n.failureSummary])]),
          incomplete: r.incomplete.map((x) => x.id),
        };
      });
      reports.push({ width, label, ...result });
      console.log(width, label, JSON.stringify(result.violations.map((v) => v[0])));
    }
    await capture('lista');
    for (const page of [ref, app]) await page.locator('.listrow').first().click();
    await capture('recebimentos');
    for (const page of [ref, app]) await page.locator('.tabs button').last().click();
    await capture('pagamentos');
    for (const page of [ref, app]) await page.locator('.pct').first().click();
    await capture('fee');
    for (const page of [ref, app]) await page.keyboard.press('Escape');
    await ref.locator('#nava').click();
    await app.locator('.top-nav a[href="#artistas"]').click();
    await capture('artistas');
    for (const page of [ref, app]) await page.locator('.artist-card').first().click();
    await capture('perfil');
    for (const page of [ref, app]) await page.getByRole('button', { name: 'Editar participações' }).click();
    await capture('participacoes');
    await app.close();
    await ref.close();
  }
} finally {
  await writeFile(join(out, 'r1-axe.json'), JSON.stringify({ errors, reports }, null, 2));
  await close();
}
assert.deepEqual(errors, []);
assert.equal(reports.filter((r) => r.violations.length).length, 0);
