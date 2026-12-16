import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { html, type Content } from '../lib/documents.ts';

export function launchChromium() {
  return chromium.launch({
    executablePath: process.env.LAB_CHROMIUM_PATH ?? '/usr/lib/chromium/chromium',
    headless: true, chromiumSandbox: true, timeout: 12000,
    args: ['--disable-background-networking', '--no-proxy-server'],
  });
}

export async function renderChromium(content: Content) {
  const browser = await launchChromium();
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.abort());
    await page.setContent(html(content), { timeout: 7000 });
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const cdp = await browser.newBrowserCDPSession();
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    const processes = await Promise.all(processInfo.map(async ({ type, id, cpuTime }) => {
      const stats = await readFile(`/proc/${id}/status`, 'utf8').catch(() => '');
      return { type, cpuTime, rssKiB: Number(stats.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0) };
    }));
    console.log(JSON.stringify({ chromium: browser.version(), processes }));
    return pdf;
  } finally {
    await browser.close();
  }
}
