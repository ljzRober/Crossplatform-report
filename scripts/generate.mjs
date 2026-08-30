#!/usr/bin/env node
/**
 * generate.mjs  —— 一键生成周报（含浏览器渲染 PNG）
 * 依赖自动就绪：首次自动 npm i -D playwright && npx playwright install chromium，然后依次
 * collect → trends → render-html → render-png(浏览器截图) → render-doc。
 *
 * 用法：npm run gen            （或 node scripts/generate.mjs）
 *       跳过 PNG / 装浏览器：npm run gen -- --skip-png
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const NODE = process.execPath;
const SKIP_PNG = process.argv.includes('--skip-png');

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit', cwd: ROOT, shell: process.platform === 'win32' });
    p.on('error', reject);
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} 退出码 ${code}`))));
  });
}

async function main() {
  // 1) 确保 playwright 安装
  if (!existsSync(join(ROOT, 'node_modules', 'playwright'))) {
    console.log('\n[1/3] 安装 playwright ...');
    await run('npm', ['i', '-D', 'playwright']);
  } else {
    console.log('\n[1/3] playwright 已安装');
  }

  // 2) 确保 Chromium（已装则跳过；幂等）
  if (!SKIP_PNG) {
    let has = false;
    try {
      const { chromium } = await import('playwright');
      const p = chromium.executablePath();
      has = !!(p && existsSync(p));
    } catch { /* playwright 还没装好，交给下面 */ }
    if (!has) {
      console.log('\n[2/3] 安装 Chromium（可能较大，几分钟；已装则很快跳过）...');
      await run('npx', ['playwright', 'install', 'chromium']);
    } else {
      console.log('\n[2/3] Chromium 已就绪');
    }
  }

  // 3) 生成
  console.log('\n[3/3] 生成每周周报 ...\n');
  const steps = ['collect.mjs', 'trends.mjs', 'render-html.mjs', ...(SKIP_PNG ? [] : ['render-png.mjs']), 'render-doc.mjs'];
  for (const s of steps) {
    process.stdout.write(`\n===== ${s} =====\n`);
    await run(NODE, [join(__dirname, s)]);
  }

  console.log('\n完成！产物在 weekly/<周>/ 下：<周>.html、<周>.png、<周>.md');
}

main().catch((e) => {
  console.error('\n生成失败：' + e.message);
  process.exit(1);
});
