import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export const desktop = { viewport: { width: 1440, height: 900 } };
export const mobile = {
  ...devices['iPhone 13'],
  defaultBrowserType: 'chromium',
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
};

export async function setup(serverPath = fileURLToPath(new URL('../server.mjs', import.meta.url))) {
  const server = spawn(process.execPath, [serverPath], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let browser;
  try {
    const base = await new Promise((resolve, reject) => {
      server.stdout.once('data', data => {
        const url = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (url) resolve(url);
        else reject(new Error(data.toString()));
      });
      server.once('error', reject);
      server.once('exit', code => reject(new Error('Servidor encerrou com código ' + code)));
    });
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    });
    return {
      base, browser,
      close: async () => {
        try { await browser.close(); } finally { server.kill(); }
      },
    };
  } catch (error) {
    server.kill();
    throw error;
  }
}

export async function open(browser, base, device) {
  const context = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', ...device });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (!request.url().startsWith(base) && !request.url().startsWith('blob:')) external.push(request.url());
  });
  await page.goto(base);
  return {
    context, page, check: () => {
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
    },
  };
}

export async function role(page, value) {
  await page.locator('.profile summary').click();
  await page.getByRole('combobox', { name: 'Perfil de teste', exact: true }).selectOption(value);
}

export async function fits(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'largura sem rolagem horizontal');
}

export async function acknowledgeBrowserImpact(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await page.locator('html:not([data-saving])').waitFor({ state: 'attached' });
  const confirmation = page.locator('[data-confirm-commercial-impact]');
  if (!await confirmation.isVisible()) return;
  await confirmation.click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await page.locator('html:not([data-saving])').waitFor({ state: 'attached' });
}

const offlineFixtures = new WeakMap();

export async function openOfflineHtml(page, file, suffix = '') {
  const fixtures = offlineFixtures.get(page) ?? { opened: new Map(), fileBlocked: false };
  let url = fixtures.opened.get(file.href);
  if (url) {
    await page.goto(url + suffix);
    return url;
  }
  if (!fixtures.fileBlocked) {
    try {
      await page.goto(file.href + suffix);
      url = file.href;
    } catch (error) {
      if (!error.message.includes('ERR_BLOCKED_BY_ADMINISTRATOR')) throw error;
      fixtures.fileBlocked = true;
    }
  }
  if (fixtures.fileBlocked) {
    url = 'https://nine-shows-offline.test/' + file.pathname.split('/').at(-1);
    const body = await readFile(file);
    await page.route(url + '*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body }));
    await page.goto(url + suffix);
  }
  fixtures.opened.set(file.href, url);
  offlineFixtures.set(page, fixtures);
  return url;
}
