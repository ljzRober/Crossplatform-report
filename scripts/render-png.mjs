#!/usr/bin/env node
/**
 * render-png.mjs
 * 用 Playwright 把 assets/weekly-infographic.html 截图成一张 PNG 长图（一图流）。
 * 产出：assets/weekly-infographic.png
 *
 * 用法：
 *   1) npm i -D playwright && npx playwright install chromium   # 首次
 *   2) node scripts/render-png.mjs
 * 若未安装 playwright，则提示改用浏览器打开 HTML 另存/打印。
 */
import { readFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const ASSETS = join(ROOT, 'assets');
const SRC = join(ASSETS, 'weekly-infographic.html');
const OUT = join(ASSETS, 'weekly-infographic.png');

async function main() {
  await mkdir(ASSETS, { recursive: true });
  await stat(SRC); // 确保 HTML 已生成

  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.warn('未检测到 playwright。请先安装：');
    console.warn('  npm i -D playwright && npx playwright install chromium');
    console.warn('或直接用浏览器打开 assets/weekly-infographic.html 另存/打印为 PNG。');
    process.exit(0);
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 920, height: 1200 }, deviceScaleFactor: 2 });
    await page.goto('file:///' + SRC.replace(/\\/g, '/'));
    await page.waitForTimeout(400);
    const el = await page.$('body');
    await el.screenshot({ path: OUT });
    console.log(`已写入 ${OUT}`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
