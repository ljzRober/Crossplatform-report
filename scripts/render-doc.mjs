#!/usr/bin/env node
/**
 * render-doc.mjs
 * 把 collect/trends 的数据 + 一图流源文件，渲染成一份 Markdown 周报。
 * 产出：weekly/<YYYY-Www>.md
 *
 * 用法：node scripts/render-doc.mjs
 */
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
const WEEKLY = join(ROOT, 'weekly');
const CONTENT = join(ROOT, 'content');

/** ISO 周号 */
function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

async function latestFile(prefix) {
  const files = (await readdir(DATA_DIR)).filter((f) => f.startsWith(prefix)).sort().reverse();
  if (!files.length) return null;
  return join(DATA_DIR, files[0]);
}

const esc = (s) => String(s || '').replace(/[|]/g, '\\|').trim();

function bulletNotes(notes) {
  return notes
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^#{1,6}\s*/, '').replace(/^>\s*/, '').replace(/^[-*+]\s*/, '').trim())
    .filter((l) => l.length > 2 && !/^(-{2,}|\*{2,}|={2,})$/.test(l))
    .slice(0, 10)
    .map((l) => `- ${l}`);
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  // 可选 --date YYYY-MM-DD：以该日作为「报告截止日」，用于周号、文件名与日期范围；默认今天
  const dateArgIdx = process.argv.findIndex((a) => a === '--date');
  let now = new Date();
  if (dateArgIdx > -1 && process.argv[dateArgIdx + 1]) {
    const d = new Date(process.argv[dateArgIdx + 1] + 'T00:00:00Z');
    if (!Number.isNaN(d.getTime())) now = d;
  }
  const week = `${now.getUTCFullYear()}-W${String(isoWeek(now)).padStart(2, '0')}`;
  const weekDir = join(WEEKLY, week);
  await mkdir(weekDir, { recursive: true });
  await mkdir(CONTENT, { recursive: true });

  const relFile = await latestFile('releases-');
  const trFile = await latestFile('trends-');
  if (!relFile) {
    console.warn('未找到 releases 数据，先运行：npm run collect');
  }
  const releases = relFile ? JSON.parse(await readFile(relFile, 'utf8')) : { frameworks: [] };
  const trends = trFile ? JSON.parse(await readFile(trFile, 'utf8')) : { frameworks: [] };
  const trendMap = Object.fromEntries((trends.frameworks || []).map((f) => [f.id, f]));
  const frameMap = Object.fromEntries(config.frameworks.map((f) => [f.id, f]));

  // 中文更新内容（半自动：AI/人撰写于 content/<周>.zh.json）
  const zhCandidates = (await readdir(CONTENT)).filter((f) => f.endsWith('.zh.json')).sort().reverse();
  const zh = zhCandidates.length ? JSON.parse(await readFile(join(CONTENT, zhCandidates[0]), 'utf8')) : { frameworks: {} };
  // 可选：人工/AI 撰写的速览、趋势解读、下周预告（缺失时用占位提示）
  const zhTldr = Array.isArray(zh.tldr) && zh.tldr.length ? zh.tldr : null;
  const zhInsights = Array.isArray(zh.insights) && zh.insights.length ? zh.insights : null;
  const zhNextWeek = zh.nextWeek ? String(zh.nextWeek).trim() : '';

  const date = now.toISOString().slice(0, 10);
  const fmtd = (d) => `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
  const dateRange = `${fmtd(new Date(now.getTime() - 6 * 86400000))} — ${fmtd(now)}`;

  let md = [];
  md.push(`# 前端跨端技术周报`);
  md.push('');
  md.push(`> 第 ${week} 周 · ${dateRange} · 覆盖 ${config.frameworks.map((f) => f.name).join('、')}`);
  md.push('');

  // TL;DR 占位（半自动：留给人工）
  md.push('## 本期速览 (TL;DR)');
  md.push('');
  md.push('> 以下速览由 AI 生成，请人工校对/润色后发布。');
  md.push('');
  const notable = releases.frameworks
    .flatMap((f) => (f.releases || []).map((r) => `- ${f.name} **${r.tag}**(${r.published})${r.prerelease ? ' [pre]' : ''}`))
    .slice(0, 12);
  if (zhTldr) {
    md.push(zhTldr.map((t) => `- ${t}`).join('\n'));
  } else {
    md.push(notable.length ? notable.join('\n') : '- 本周暂无正式版本更新');
  }
  md.push('');

  // 一图流
  md.push('## 一图流');
  md.push('');
  md.push('> 由模板化 HTML + 数据生成（见 `assets/weekly-infographic.html`，可用 Playwright 导出 PNG）。');
  md.push('');
  md.push('### 各框架下载量趋势');
  md.push('');
  md.push('| 框架 | 近 8 周（周下载量） | 本周 | 周环比 |');
  md.push('| --- | --- | ---: | ---: |');
  for (const fw of trends.frameworks) {
    const w = fw.npmDownloads?.weekly || [];
    const wk = w.slice(-8).map((x) => (x.downloads / 1000).toFixed(0) + 'k').join(' · ');
    const d = fw.npmDownloads?.deltaPct;
    md.push(`| ${esc(fw.name)} | ${wk || '—'} | ${fw.npmDownloads?.thisWeek != null ? fw.npmDownloads.thisWeek.toLocaleString() : '—'} | ${d != null ? (d > 0 ? '+' : '') + d + '%' : '—'} |`);
  }
  md.push('');

  // 更新日志
  md.push('## 更新日志（本周）');
  md.push('');
  for (const fw of releases.frameworks) {
    const cf = frameMap[fw.id] || {};
    const fz = zh.frameworks?.[fw.id];
    const zhVers = (fz?.versions || []).filter((v) => v.version);
    md.push(`### ${fw.name}`);
    const versions = [];
    if (fw.npm?.version) versions.push(fw.npm.version);
    if (fw.releases?.length) {
      for (const r of fw.releases) versions.push(`${r.tag.replace(/^v/, '')}${r.prerelease ? '(pre)' : ''}`);
    }
    // 去重（npm version 与 release tag 很可能相同）
    const uniq = [...new Set(versions)];
    if (uniq.length) md.push(`**最新：** ${uniq.join(' · ')}`);
    md.push('');

    // 分版本中文更新内容（主体，去英文明细避免拥挤）
    if (zhVers.length) {
      for (const v of zhVers) {
        md.push(`**${v.version}**${v.pre ? ' (pre)' : ''} · ${v.date || ''}`);
        md.push('');
        for (const [cat, items] of Object.entries(v.cats || {})) {
          if (items && items.length) md.push(`- **${cat}**：${items.join('；')}`);
        }
        md.push('');
      }
    } else {
      md.push(fz?.intro || '> 本周无正式版本更新。', '');
    }
  }

  // 使用量口径
  md.push('## 各方案使用量口径');
  md.push('');
  md.push('> 各跨端方案发行渠道不同，使用量按各自口径衡量：npm/cargo 有公开下载量，Flutter/KMP 无公开周下载 API，以社区关注度（Stars）衡量。');
  md.push('');
  md.push('| 方案 | 口径 / 数据源 | 本周期 | 说明 |');
  md.push('| --- | --- | ---: | --- |');
  for (const fw of trends.frameworks) {
    const u = fw.usage || {};
    let value, extra;
    if (u.source === 'cargo') {
      value = fw.cargoDownloads ? fw.cargoDownloads.recent90.toLocaleString() : '—';
      extra = fw.cargoDownloads ? `累计 ${fw.cargoDownloads.total.toLocaleString()}` : '';
    } else if (u.source === 'npm') {
      value = fw.npmDownloads?.thisWeek != null ? fw.npmDownloads.thisWeek.toLocaleString() : '—';
      const d = fw.npmDownloads?.deltaPct;
      extra = d != null ? `周环比 ${d > 0 ? '+' : ''}${d}%` : '';
    } else {
      value = fw.stars?.stars != null ? fw.stars.stars.toLocaleString() : '—';
      extra = '无公开周下载 API';
    }
    md.push(`| ${esc(fw.name)} | ${esc(u.label || '—')} | ${value} | ${extra} |`);
  }
  md.push('');

  // 趋势数据表
  md.push('## 趋势数据');
  md.push('');
  md.push('| 框架 | GitHub Stars | npm 周下载量 | 周环比 |');
  md.push('| --- | ---: | ---: | ---: |');
  for (const fw of trends.frameworks) {
    const stars = fw.stars?.stars != null ? fw.stars.stars.toLocaleString() : '—';
    const dl = fw.npmDownloads?.thisWeek != null ? fw.npmDownloads.thisWeek.toLocaleString() : '—';
    const d = fw.npmDownloads?.deltaPct;
    const chg = d != null ? `${d > 0 ? '+' : ''}${d}%` : '—';
    md.push(`| ${esc(fw.name)} | ${stars} | ${dl} | ${chg} |`);
  }
  md.push('');

  // 观察与趋势（可选 zh.insights，缺失时留给人工）
  md.push('## 观察与趋势解读');
  md.push('');
  if (zhInsights) {
    md.push(zhInsights.map((t) => `- ${t}`).join('\n'));
  } else {
    md.push('> 【人工】这里结合本周 release 与数据，写 2-3 条趋势判断。');
  }
  md.push('');

  md.push('## 下周预告');
  md.push('');
  if (zhNextWeek) {
    md.push(zhNextWeek);
  } else {
    md.push('> 【人工】下周关注点/预期里程碑。');
  }
  md.push('');

  const file = join(weekDir, `${week}.md`);
  await writeFile(file, md.join('\n'), 'utf8');
  console.log(`已写入 ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
