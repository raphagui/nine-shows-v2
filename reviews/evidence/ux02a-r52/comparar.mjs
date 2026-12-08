import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const require = createRequire(join(REPO, 'prototype', 'package.json'));
const { chromium } = require('playwright');
const axeSource = require.resolve('axe-core/axe.min.js');
const OUT = join(HERE, 'comparacoes');
const TMP = join(HERE, '.tmp-refs');
const INTEGRATED_HTML = join(REPO, 'prototype', 'offline', 'nine-shows-p03-r1.html');

const DOCS_SHA = 'ba0aae913e4bfc4e2beb4353be7b946593ef9f04';
const BASELINE_SHA = 'b2c2d16fdfafecbcb7cf42d3835aee5e904ea659';

const VIEWPORTS = {
  320: { viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  1024: { viewport: { width: 1024, height: 900 } },
  1440: { viewport: { width: 1440, height: 900 } },
};

function gitBlob(spec) {
  return execFileSync('git', ['-C', REPO, 'show', spec], { maxBuffer: 25 * 1024 * 1024 });
}

async function prepareRefFiles() {
  await mkdir(TMP, { recursive: true });
  await mkdir(OUT, { recursive: true });
  const r52Path = join(TMP, 'NINE_UX_STUDY_02_A_R5_2.html');
  const ux01aPath = join(TMP, 'NINE_UX_STUDY_01_A.html');
  const basePath = join(TMP, 'baseline-p03-r1.html');
  await writeFile(r52Path, gitBlob(`${DOCS_SHA}:docs/design/NINE_UX_STUDY_02_A_R5_2.html`));
  await writeFile(ux01aPath, gitBlob(`${DOCS_SHA}:docs/design/NINE_UX_STUDY_01_A.html`));
  await writeFile(basePath, gitBlob(`${BASELINE_SHA}:prototype/offline/nine-shows-p03-r1.html`));
  return {
    r52Url: pathToFileURL(r52Path).href,
    ux01aUrl: pathToFileURL(ux01aPath).href,
    baseUrl: pathToFileURL(basePath).href,
    intUrl: pathToFileURL(INTEGRATED_HTML).href,
  };
}

async function capturePage(browser, vpKey, url, setupFn, { fullPage = true, axe = false } = {}) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vpKey], locale: 'pt-BR', offline: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  try {
    await page.goto(url);
    await setupFn(page);
    await page.waitForTimeout(180);
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    }));
    let axeViolations = null;
    if (axe) {
      await page.addScriptTag({ path: axeSource });
      const res = await page.evaluate(() => window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      }));
      axeViolations = res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
    }
    const buf = await page.screenshot({ fullPage });
    return { buf, metrics, axeViolations };
  } finally {
    await ctx.close();
  }
}

async function composeSideBySide(browser, leftBuf, rightBuf, leftLabel, rightLabel, outPath) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  try {
    const leftData = 'data:image/png;base64,' + leftBuf.toString('base64');
    const rightData = 'data:image/png;base64,' + rightBuf.toString('base64');
    const result = await page.evaluate(async ([lSrc, rSrc, lLab, rLab]) => {
      const load = src => new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = src;
      });
      const [lImg, rImg] = await Promise.all([load(lSrc), load(rSrc)]);
      const gap = 24;
      const pad = 20;
      const headerH = 44;
      const maxH = Math.min(Math.max(lImg.height, rImg.height), 4800);
      const w = pad * 2 + lImg.width + gap + rImg.width;
      const h = pad * 2 + headerH + maxH;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c = canvas.getContext('2d');
      c.fillStyle = '#e7ebe1';
      c.fillRect(0, 0, w, h);

      c.fillStyle = '#202820';
      c.font = 'bold 16px system-ui, sans-serif';
      c.fillText(lLab, pad, pad + 26);
      c.fillText(rLab, pad + lImg.width + gap, pad + 26);

      c.fillStyle = '#ffffff';
      c.fillRect(pad, pad + headerH, lImg.width, Math.min(lImg.height, maxH));
      c.fillRect(pad + lImg.width + gap, pad + headerH, rImg.width, Math.min(rImg.height, maxH));
      c.drawImage(lImg, 0, 0, lImg.width, Math.min(lImg.height, maxH), pad, pad + headerH, lImg.width, Math.min(lImg.height, maxH));
      c.drawImage(rImg, 0, 0, rImg.width, Math.min(rImg.height, maxH), pad + lImg.width + gap, pad + headerH, rImg.width, Math.min(rImg.height, maxH));

      // Quick pixel diff only when same width
      let diffPct = null;
      if (lImg.width === rImg.width) {
        const cmpH = Math.min(lImg.height, rImg.height, 2400);
        const c1 = document.createElement('canvas');
        c1.width = lImg.width; c1.height = cmpH;
        const g1 = c1.getContext('2d'); g1.drawImage(lImg, 0, 0);
        const c2 = document.createElement('canvas');
        c2.width = rImg.width; c2.height = cmpH;
        const g2 = c2.getContext('2d'); g2.drawImage(rImg, 0, 0);
        const d1 = g1.getImageData(0, 0, lImg.width, cmpH).data;
        const d2 = g2.getImageData(0, 0, rImg.width, cmpH).data;
        let diff = 0;
        const total = lImg.width * cmpH;
        for (let i = 0; i < d1.length; i += 4) {
          if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 24) diff++;
        }
        diffPct = Number(((diff * 100) / total).toFixed(2));
      }
      return { png: canvas.toDataURL('image/png').split(',')[1], diffPct };
    }, [leftData, rightData, leftLabel, rightLabel]);
    await writeFile(outPath, Buffer.from(result.png, 'base64'));
    return result.diffPct;
  } finally {
    await ctx.close();
  }
}

async function main() {
  const refs = await prepareRefFiles();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
  const browser = await chromium.launch({ executablePath });
  const report = { generatedAt: new Date().toISOString(), comparisons: [], focus: [] };

  const initRole = (actor = 'admin') => async (page, hash) => {
    await page.evaluate(r => { localStorage.clear(); localStorage.setItem('nine-shows-p03-r1-role-v1', r); }, actor);
    await page.goto(page.url().split('#')[0] + '#' + hash);
    await page.reload();
    await page.locator('main h1').waitFor();
  };

  try {
    // 1. R5.2 vs Integrado across 1440, 1024, 390, 320
    const r52Cases = [
      {
        name: 'agenda-mes',
        vps: [1440, 1024, 390, 320],
        left: async p => { await p.evaluate(() => { go('agenda'); }); },
        right: async p => { await initRole('admin')(p, 'agenda'); },
      },
      {
        name: 'agenda-semana',
        vps: [1440, 390],
        left: async p => { await p.evaluate(() => { av = 'week'; go('agenda'); }); },
        right: async p => {
          await initRole('admin')(p, 'agenda');
          await p.getByRole('button', { name: 'Semana', exact: true }).click();
        },
      },
      {
        name: 'comercial',
        vps: [1440, 1024, 390, 320],
        left: async p => { await p.evaluate(() => { go('commercial'); }); },
        right: async p => { await initRole('admin')(p, 'comercial'); },
      },
      {
        name: 'novo',
        vps: [1440, 1024, 390, 320],
        left: async p => { await p.evaluate(() => { start(); }); },
        right: async p => { await initRole('admin')(p, 'novo'); },
      },
      {
        name: 'ficha',
        vps: [1440, 1024, 390, 320],
        left: async p => { await p.evaluate(() => { openShow(1, 'commercial'); }); },
        right: async p => { await initRole('admin')(p, 'show/aurora'); },
      },
      {
        name: 'modal-edicao',
        vps: [1440, 390],
        fullPage: false,
        left: async p => {
          await p.evaluate(() => { openShow(1, 'commercial'); });
          await p.locator('button', { hasText: 'Editar' }).first().click();
        },
        right: async p => {
          await initRole('admin')(p, 'show/aurora');
          await p.locator('#edit-schedule').click();
        },
      },
    ];

    for (const c of r52Cases) {
      for (const vp of c.vps) {
        const left = await capturePage(browser, vp, refs.r52Url, c.left, { fullPage: c.fullPage !== false });
        const right = await capturePage(browser, vp, refs.intUrl, c.right, { fullPage: c.fullPage !== false, axe: true });
        const file = `cmp-r52-${c.name}-${vp}.png`;
        await composeSideBySide(
          browser,
          left.buf,
          right.buf,
          `Estudo UX-02A-R5.2 (${vp}px)`,
          `Integrado R5.2 (${vp}px)`,
          join(OUT, file),
        );
        report.comparisons.push({
          file,
          group: 'R5.2 vs Integrado',
          screen: c.name,
          viewport: vp,
          integratedOverflow: right.metrics.overflow,
          axeViolations: right.axeViolations,
        });
      }
    }

    // 2. UX-01-A vs Integrado (Financeiro e Artistas) + Baseline b2c2d16 vs Integrado
    const ux01Cases = [
      {
        name: 'financeiro-lista',
        vps: [1440, 390],
        refUrl: refs.ux01aUrl,
        refLabel: 'Estudo UX-01-A',
        left: async p => { await p.evaluate(() => { go('list'); }); },
        right: async p => { await initRole('finance')(p, 'financeiro'); },
      },
      {
        name: 'financeiro-ficha',
        vps: [1440, 1024, 390, 320],
        refUrl: refs.ux01aUrl,
        refLabel: 'Estudo UX-01-A',
        left: async p => { await p.evaluate(() => { go('show'); }); },
        right: async p => { await initRole('finance')(p, 'financeiro/p03-palco'); },
      },
      {
        name: 'artistas',
        vps: [1440, 390],
        refUrl: refs.ux01aUrl,
        refLabel: 'Estudo UX-01-A',
        left: async p => { await p.evaluate(() => { go('artists'); }); },
        right: async p => { await initRole('admin')(p, 'artistas'); },
      },
      {
        name: 'baseline-artistas',
        vps: [1440],
        refUrl: refs.baseUrl,
        refLabel: 'Baseline b2c2d16',
        left: async p => { await initRole('admin')(p, 'artistas'); },
        right: async p => { await initRole('admin')(p, 'artistas'); },
      },
      {
        name: 'baseline-financeiro-320',
        vps: [320],
        refUrl: refs.baseUrl,
        refLabel: 'Baseline b2c2d16 (M-06 antes)',
        left: async p => { await initRole('admin')(p, 'financeiro'); },
        right: async p => { await initRole('admin')(p, 'financeiro'); },
      },
    ];

    for (const c of ux01Cases) {
      for (const vp of c.vps) {
        const left = await capturePage(browser, vp, c.refUrl, c.left);
        const right = await capturePage(browser, vp, refs.intUrl, c.right, { axe: true });
        const file = `cmp-ux01a-${c.name}-${vp}.png`;
        const diffPct = await composeSideBySide(
          browser,
          left.buf,
          right.buf,
          `${c.refLabel} (${vp}px)`,
          `Integrado (${vp}px)`,
          join(OUT, file),
        );
        report.comparisons.push({
          file,
          group: `${c.refLabel} vs Integrado`,
          screen: c.name,
          viewport: vp,
          diffPct,
          integratedOverflow: right.metrics.overflow,
          axeViolations: right.axeViolations,
        });
      }
    }

    // 3. Targeted captures: R5-H01, R5-H02, H04+H05+H06 (quitado + excedente)
    const r5h01 = await capturePage(browser, 1440, refs.intUrl, async p => {
      await initRole('ana')(p, 'novo');
      const f = p.locator('#new-form');
      await f.getByLabel('Artista').first().selectOption('Luna Vale');
      await f.getByLabel('Cliente da carteira').selectOption('cliente-norte');
      await f.getByRole('button', { name: /Adicionar outra apresentação/ }).click();
      await f.getByLabel('Artista').nth(1).selectOption('Banda Horizonte');
      await f.getByLabel('Valor global negociado (R$)').fill('3000');
      await f.getByLabel('Por apresentação', { exact: true }).check();
      await f.getByLabel('Valor negociado (R$)').first().fill('2000');
      await f.getByLabel('Valor negociado (R$)').nth(1).fill('1500');
    }, { axe: true });
    await writeFile(join(OUT, 'focus-r5-h01-preco-alternancia.png'), r5h01.buf);
    report.focus.push({ file: 'focus-r5-h01-preco-alternancia.png', overflow: r5h01.metrics.overflow, axeViolations: r5h01.axeViolations });

    const r5h02 = await capturePage(browser, 1440, refs.intUrl, async p => {
      await initRole('ana')(p, 'novo');
      const f = p.locator('#new-form');
      await f.getByLabel('Data do evento', { exact: true }).fill('18/12/2026');
      await f.getByLabel('Horário da apresentação').fill('01');
      await f.getByLabel('Horário da apresentação').blur();
    }, { axe: true });
    await writeFile(join(OUT, 'focus-r5-h02-madrugada-destaque.png'), r5h02.buf);
    report.focus.push({ file: 'focus-r5-h02-madrugada-destaque.png', overflow: r5h02.metrics.overflow, axeViolations: r5h02.axeViolations });

    const h040506 = await capturePage(browser, 1440, refs.intUrl, async p => {
      await initRole('finance')(p, 'financeiro/p03-palco');
      await p.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
      await p.getByRole('dialog').last().getByRole('button', { name: 'Confirmar recebimento do sinal' }).click();
      await p.getByRole('dialog').last().waitFor({ state: 'hidden' });
      await p.locator('[data-action="mark-received"]').click();
      await p.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
    }, { axe: true });
    await writeFile(join(OUT, 'focus-h04-h05-h06-financeiro-quitado.png'), h040506.buf);
    report.focus.push({ file: 'focus-h04-h05-h06-financeiro-quitado.png', overflow: h040506.metrics.overflow, axeViolations: h040506.axeViolations });

    const h04Excess = await capturePage(browser, 1440, refs.intUrl, async p => {
      await initRole('finance')(p, 'financeiro/p03-palco');
      await p.getByRole('button', { name: 'Conferir sinal', exact: true }).click();
      await p.getByRole('dialog').last().getByRole('button', { name: 'Confirmar recebimento do sinal' }).click();
      await p.getByRole('dialog').last().waitFor({ state: 'hidden' });
      await p.locator('[data-action="mark-received"]').click();
      await p.locator('.pill.ok', { hasText: 'Recebido integralmente' }).waitFor();
      await p.getByRole('button', { name: 'Outro depósito', exact: true }).click();
      const d = p.getByRole('dialog').last();
      await d.getByLabel('Valor recebido').fill('7000');
      await d.getByRole('button', { name: 'Salvar recebimento' }).click();
      await d.waitFor({ state: 'hidden' });
    }, { axe: true });
    await writeFile(join(OUT, 'focus-h04-excedente-positivo.png'), h04Excess.buf);
    report.focus.push({ file: 'focus-h04-excedente-positivo.png', overflow: h04Excess.metrics.overflow, axeViolations: h04Excess.axeViolations });

    await writeFile(join(HERE, 'comparacao-resumo.json'), JSON.stringify(report, null, 2));
    console.log(`Captured ${report.comparisons.length} side-by-side comparisons and ${report.focus.length} focus captures.`);
    const anyOverflow = [...report.comparisons, ...report.focus].filter(x => x.integratedOverflow || x.overflow);
    const anyAxe = [...report.comparisons, ...report.focus].filter(x => (x.axeViolations || []).length > 0);
    console.log(`Overflows: ${anyOverflow.length}, Axe violations: ${anyAxe.length}`);
    if (anyOverflow.length || anyAxe.length) {
      console.error(JSON.stringify({ anyOverflow, anyAxe }, null, 2));
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await rm(TMP, { recursive: true, force: true });
  }
}

main().catch(err => { console.error(err); process.exit(1); });
