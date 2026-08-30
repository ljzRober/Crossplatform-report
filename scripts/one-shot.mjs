#!/usr/bin/env node
/**
 * one-shot.mjs
 * 「工具命令」入口：一步跑完  采集 → 趋势 → 信息图(HTML) → PNG → 文档。
 * 供命令行调用，也作为 DSH 工具命令的执行体。
 *
 * 用法：node scripts/one-shot.mjs [--png]
 *   --png  额外用 Playwright 生成 PNG 长图（需先 npm i -D playwright）
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const NODE = process.execPath;

const steps = [
  'collect.mjs',
  'trends.mjs',
  'render-infographic.mjs',   // SVG（无浏览器出图源）
  'render-png-sharp.mjs',     // SVG → PNG（sharp，无浏览器）
  'render-html.mjs',          // HTML 设计稿（最高保真，配 Playwright）
  'render-doc.mjs',           // Markdown 周报文档
  ...(process.argv.includes('--playwright-png') ? ['render-png.mjs'] : []),
];

function run(script) {
  return new Promise((resolve, reject) => {
    const p = spawn(NODE, [join(__dirname, script)], { stdio: 'inherit' });
    p.on('error', reject);
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${script} 退出码 ${code}`))));
  });
}

async function main() {
  for (const s of steps) {
    process.stdout.write(`\n===== ${s} =====\n`);
    try {
      await run(s);
    } catch (e) {
      process.stderr.write(`[warn] ${s}: ${e.message}\n`);
    }
  }
  process.stdout.write('\n完成。\n');
  process.stdout.write('  信息图 SVG \toutput/weekly-infographic.svg\n');
  process.stdout.write('  一图流 PNG(默认/无浏览器) \toutput/weekly-infographic.png\n');
  process.stdout.write('  信息图 HTML(最高保真) \toutput/weekly-infographic.html\n');
  process.stdout.write('  周报文档 \toutput/<YYYY-Www>.md\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
