#!/usr/bin/env node
/**
 * trends.mjs
 * 拉取趋势数据：GitHub stars（当前值）+ npm 逐日下载量（按 ISO 周聚合成多周序列），
 * 并计算「本周较上周」的变化（环比）。
 * 产出：
 *   data/trends-<YYYY-MM-DD>.json   —— 当前快照（含多周下载序列 + 周环比）
 *   data/ts.json                    —— 累积时间序列（长期折线用，每周一个点）
 *
 * 用法：node scripts/trends.mjs [--range 70]
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
// 可选 --date YYYY-MM-DD：以该日作为「报告截止日」，用于抓取与环比；默认今天
const dateArgIdx = process.argv.findIndex((a) => a === '--date');
let now = new Date();
if (dateArgIdx > -1 && process.argv[dateArgIdx + 1]) {
  const d = new Date(process.argv[dateArgIdx + 1] + 'T00:00:00Z');
  if (!Number.isNaN(d.getTime())) now = d;
}
const today = now.toISOString().slice(0, 10);
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';

const argIdx = process.argv.findIndex((a) => a === '--range');
const RANGE_DAYS = argIdx > -1 ? Number(process.argv[argIdx + 1]) : 70;

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

const npmHeaders = () => ({ 'User-Agent': 'npm/10.9.8 node', Accept: 'application/json' });
const githubHeaders = () => {
  const h = { 'User-Agent': 'crossplatform-report', Accept: 'application/vnd.github+json' };
  if (GITHUB_TOKEN) h.Authorization = `Bearer ${GITHUB_TOKEN}`;
  return h;
};

/** 返回该 ISO 周(周一) 的日期字符串 YYYY-MM-DD */
function mondayOf(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDay() === 0 ? 7 : d.getUTCDay(); // Mon=1..Sun=7
  const diff = d.getUTCDate() - day + 1;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff)).toISOString().slice(0, 10);
}

async function collectStars(repo) {
  try {
    const info = await fetchJson(`https://api.github.com/repos/${repo}`, githubHeaders());
    return { stars: info.stargazers_count, watchers: info.subscribers_count, forks: info.forks_count };
  } catch (e) {
    console.warn(`  [stars] ${repo}: ${e.message}`);
    return null;
  }
}

/**
 * npm 近 RANGE_DAYS 逐日下载量，聚合成：
 *  - weekly: 按 ISO 周分桶，{label: 周一日期, downloads}
 *  - thisWeek: 最近 7 天合计
 *  - lastWeek: 此前 7 天合计
 *  - deltaPct: 环比（%）
 */
async function collectNpmRange(pkg) {
  if (!pkg) return null;
  try {
    const end = today;
    const startD = new Date(now.getTime() - RANGE_DAYS * 86400000).toISOString().slice(0, 10);
    const d = await fetchJson(
      `https://api.npmjs.org/downloads/range/${startD}:${end}/${encodeURIComponent(pkg)}`,
      npmHeaders(),
    );
    const daily = (d.downloads || []).map((p) => ({ day: p.day, downloads: p.downloads }));

    // 按 ISO 周分桶
    const buckets = new Map();
    for (const p of daily) {
      const wk = mondayOf(p.day);
      buckets.set(wk, (buckets.get(wk) || 0) + p.downloads);
    }
    const weekly = [...buckets.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, downloads]) => ({ label, downloads }));

    // 本周(最近7天) vs 上周(前7天)
    const cutoffThis = now.getTime() - 6 * 86400000;
    const cutoffLast = now.getTime() - 13 * 86400000;
    let thisWeek = 0;
    let lastWeek = 0;
    for (const p of daily) {
      const t = new Date(p.day + 'T00:00:00Z').getTime();
      if (t >= cutoffThis) thisWeek += p.downloads;
      else if (t >= cutoffLast) lastWeek += p.downloads;
    }
    const deltaPct = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 1000) / 10 : null;

    return { weekly, thisWeek, lastWeek, deltaPct };
  } catch (e) {
    console.warn(`  [downloads] ${pkg}: ${e.message}`);
    return null;
  }
}

/** cargo (crates.io) 下载量：总量 + 近 90 天 */
async function collectCargo(crate) {
  if (!crate) return null;
  try {
    const info = await fetchJson(`https://crates.io/api/v1/crates/${encodeURIComponent(crate)}`, {
      'User-Agent': 'crossplatform-report/1.0',
    });
    const c = info.crate || {};
    return { total: c.downloads, recent90: c.recent_downloads, version: c.max_stable_version, url: c.homepage || `https://crates.io/crates/${crate}` };
  } catch (e) {
    console.warn(`  [cargo] ${crate}: ${e.message}`);
    return null;
  }
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  await mkdir(DATA_DIR, { recursive: true });

  const frames = [];
  for (const fw of config.frameworks) {
    process.stdout.write(`# ${fw.name}\n`);
    const dl = await collectNpmRange(fw.npm);
    const cargo = await collectCargo(fw.cargoCrate);
    // 使用量口径：优先反映真实发行渠道（cargo > npm > stars）
    const source = fw.cargoCrate ? 'cargo' : fw.npm ? 'npm' : 'stars';
    const usage = {
      source,
      label: source === 'cargo' ? 'cargo 下载量（近90天）' : source === 'npm' ? 'npm 周下载量' : 'GitHub Stars（关注度）',
      note: source === 'stars' ? '无公开周下载 API，以社区关注度衡量' : '',
    };
    frames.push({
      id: fw.id,
      name: fw.name,
      color: fw.color,
      githubRepo: fw.githubRepo,
      npm: fw.npm,
      cargoCrate: fw.cargoCrate,
      stars: await collectStars(fw.githubRepo),
      npmDownloads: dl,
      cargoDownloads: cargo,
      usage,
    });
  }

  // 当前快照
  const out = { generatedAt: new Date().toISOString(), rangeDays: RANGE_DAYS, frameworks: frames };
  const snapshotFile = join(DATA_DIR, `trends-${today}.json`);
  await writeFile(snapshotFile, JSON.stringify(out, null, 2), 'utf8');

  // 累积时间序列（每周一个点）
  const tsFile = join(DATA_DIR, 'ts.json');
  let series = [];
  try {
    series = JSON.parse(await readFile(tsFile, 'utf8'));
    if (!Array.isArray(series)) series = [];
  } catch {
    series = [];
  }
  if (!series.some((p) => p.date === today)) {
    series.push({
      date: today,
      points: Object.fromEntries(
        frames.map((f) => [f.id, { stars: f.stars?.stars ?? null, downloads: f.npmDownloads?.thisWeek ?? null }]),
      ),
    });
    series.sort((a, b) => a.date.localeCompare(b.date));
    await writeFile(tsFile, JSON.stringify(series, null, 2), 'utf8');
    console.log(`已累积时间序列，共 ${series.length} 个采样点`);
  } else {
    console.log(`时间序列已包含 ${today}，跳过`);
  }

  console.log(`\n已写入 ${snapshotFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
