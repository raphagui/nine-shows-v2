import axe from 'axe-core';
import { desktop, mobile, fits, open, setup } from './browser-support.mjs';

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
    for (const route of routes) {
      await page.goto(base + '/#' + route);
      await fits(page);
      await page.addScriptTag({ content: axe.source });
      const { violations, incomplete } = await page.evaluate(() => window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      }));
      console.log(name, route, JSON.stringify({
        violations: violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]),
        incomplete: incomplete.map(({ id }) => id),
      }));
      if (violations.length) process.exitCode = 1;
    }
    check();
    await context.close();
  }
} finally {
  await close();
}
