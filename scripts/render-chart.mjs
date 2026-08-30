#!/usr/bin/env node
/**
 * render-chart.mjs
 * 生成「一图流」的 Mermaid 源文件（生态思维导图 + 趋势折线图）。
 * 产出（写入 assets/）：
 *   - mindmap.mmd            生态思维导图
 *   - trend-stars.mmd        GitHub Stars 趋势折线图
 *   - trend-downloads.mmd    npm 周下载量趋势折线图
 * 若已安装 mermaid-cli，可加 --render 用 mmdc 转成 SVG/PNG。
 *
 * 用法：node scripts/render-chart.mjs [--render]
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
const ASSETS = join(ROOT, 'assets');
const today = new Date().toISOString().slice(0, 10);

const pExec = promisify(execFile);

/** 按 category 分组，生成 Mermaid mindmap */
function mindmap(frameworks) {
  const groups = {};
  for (const fw of frameworks) (groups[fw.category] ||= []).push(fw.name);
  const lines = ['mindmap', '  root((前端跨端技术))'];
  for (const [cat, names] of Object.entries(groups)) {
    lines.push(`    ${cat}`);
    for (const n of names) lines.push(`      ${n}`);
  }
  return lines.join('\n') + '\n';
}

/** 把时间序列压成一条 Mermaid xychart-beta line 序列 */
function buildXyChart(title, yLabel, frames, series, pick) {
  const dates = series.map((s) => s.date.slice(5)); // MM-DD
  const ids = frames.map((f) => f.id);
  const lines = [];
  let max = 0;
  for (const id of ids) {
    const vals = series.map((s) => s.points[id]?.[pick]);
    for (const v of vals) if (v != null && v > max) max = v;
  }
  const cap = Math.ceil(max / 1000) * 1000 || 1000;

  const out = [
    'xychart-beta',
    `  title "${title}"`,
    `  x-axis [${dates.map((d) => `"${d}"`).join(', ')}]`,
    `  y-axis "${yLabel}" 0 --> ${cap}`,
  ];
  for (const id of ids) {
    const vals = series.map((s) => s.points[id]?.[pick] ?? 0);
    out.push(`  line [${vals.join(', ')}]`);
  }
  return out.join('\n') + '\n';
}

async function save(name, content) {
  const p = join(ASSETS, name);
  await writeFile(p, content, 'utf8');
  console.log(`  + assets/${name}`);
  return p;
}

async function renderWithCLI(files) {
  try {
    await pExec('mmdc', ['--version']);
  } catch {
    console.warn('  [skip] 未检测到 mermaid-cli（mmdc）。');
    console.warn('        npm i -g @mermaid-js/mermaid-cli 后再用 --render 转图。');
    return;
  }
  for (const f of files) {
    try {
      await pExec('mmdc', ['-i', f, '-o', f.replace(/\.mmd$/, '.svg'), '-b', 'white']);
      console.log(`  + ${f.replace(/\.mmd$/, '.svg')}`);
    } catch (e) {
      console.warn(`  [skip] 渲染 ${f} 失败: ${e.message}`);
    }
  }
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  await mkdir(ASSETS, { recursive: true });

  let series = [];
  try {
    series = JSON.parse(await readFile(join(DATA_DIR, 'ts.json'), 'utf8'));
  } catch {
    series = [];
  }

  const fw = config.frameworks;
  const npmFrameworks = fw.filter((f) => f.npm); // 只有 npm 包才有下载量
  const mmd = mindmap(fw);
  const stars = series.length
    ? buildXyChart('跨端框架 GitHub Stars 趋势', 'Stars', fw, series, 'stars')
    : 'xychart-beta\n  title "暂无趋势数据，先运行 node scripts/trends.mjs 累积采样点"\n';
  const downloads = series.length
    ? buildXyChart('跨端框架 npm 周下载量趋势', 'Downloads', npmFrameworks, series, 'downloads')
    : 'xychart-beta\n  title "暂无趋势数据，先运行 node scripts/trends.mjs 累积采样点"\n';

  const files = [
    await save('mindmap.mmd', mmd),
    await save('trend-stars.mmd', stars),
    await save('trend-downloads.mmd', downloads),
  ];

  if (process.argv.includes('--render')) await renderWithCLI(files);
  console.log('\n完成。可在 VSCode/GitHub/Typora 中预览 .mmd，或 mermaid-cli 转图。');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
