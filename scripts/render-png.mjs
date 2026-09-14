#!/usr/bin/env node
/**
 * render-png.mjs  —— 浏览器渲染出 PNG（最高保真，推荐用来出一图流图片）
 * 用 Playwright 打开 output/weekly-infographic.html，整页截成一张 PNG 长图。
 * 产出：output/weekly-infographic.png
 *
 * 用法（在你本机执行，需能运行 Chromium）：
 *   npm i -D playwright && npx playwright install chromium
 *   node scripts/render-png.mjs
 * 若未安装 playwright，提示你用浏览器打开 HTML 另存/打印。
 */
import { mkdir, stat } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const WEEKLY = join(ROOT, 'weekly');

const ISO_WEEK = (d) => `${d.getUTCFullYear()}-W${String(Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7)).padStart(2, '0')}`;
// 可选 --date YYYY-MM-DD：以该日作为「报告截止日」，用于定位周 HTML/PNG；默认今天
const dateArgIdx = process.argv.findIndex((a) => a === '--date');
let now = new Date();
if (dateArgIdx > -1 && process.argv[dateArgIdx + 1]) {
  const d = new Date(process.argv[dateArgIdx + 1] + 'T00:00:00Z');
  if (!Number.isNaN(d.getTime())) now = d;
}
const week = ISO_WEEK(now);
const SRC = join(WEEKLY, week, `${week}.html`);
const OUT = join(WEEKLY, week, `${week}.png`);

const argIdx = process.argv.findIndex((a) => a === '--scale');
const SCALE = argIdx > -1 ? Number(process.argv[argIdx + 1]) : 2; // deviceScaleFactor，2 更清晰
// 可选 --executable-path <path>：指定 Chromium/Chrome 可执行文件（默认用 playwright 自带的）
const exeIdx = process.argv.findIndex((a) => a === '--executable-path');
const EXEC = exeIdx > -1 ? process.argv[exeIdx + 1] : null;

async function main() {
  await mkdir(join(WEEKLY, week), { recursive: true });
  await stat(SRC); // 确保 HTML 已生成

  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.warn('未检测到 playwright。请先安装：');
    console.warn('  npm i -D playwright && npx playwright install chromium');
    console.warn('或直接用浏览器打开 output/weekly-infographic.html 另存/打印为 PNG。');
    process.exit(0);
  }

  let browser;
  try {
    browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  } catch (e) {
    console.warn('无法启动浏览器（请先 `npx playwright install chromium`）：' + e.message);
    process.exit(0);
  }
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 1200 }, deviceScaleFactor: SCALE });
    await page.goto('file:///' + SRC.replace(/\\/g, '/'));
    // 等字体就绪，避免中文首帧缺失
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const buf = await page.screenshot({ path: OUT, fullPage: true });
    console.log(`已写入 ${OUT}（全页截图，scale=${SCALE}，${buf.length} bytes）`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
