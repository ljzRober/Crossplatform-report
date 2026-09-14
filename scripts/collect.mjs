#!/usr/bin/env node
/**
 * collect.mjs
 * 拉取各跨端框架的更新日志信息源（GitHub Releases + npm 最新版本）。
 * 产出：data/releases-<YYYY-MM-DD>.json
 *
 * 用法：node scripts/collect.mjs [--days 7]
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');

// 命令行参数：--days N (默认 7) 过滤抓到的 releases 时间范围
const argIdx = process.argv.findIndex((a) => a === '--days');
const DAYS = argIdx > -1 ? Number(process.argv[argIdx + 1]) : 7;
// 可选 --date YYYY-MM-DD：以该日作为「报告截止日」，用于命名与时间过滤；默认今天
const dateArgIdx = process.argv.findIndex((a) => a === '--date');
let now = new Date();
if (dateArgIdx > -1 && process.argv[dateArgIdx + 1]) {
  const d = new Date(process.argv[dateArgIdx + 1] + 'T00:00:00Z');
  if (!Number.isNaN(d.getTime())) now = d;
}
const CUTOFF = now.getTime() - DAYS * 24 * 60 * 60 * 1000;

const today = now.toISOString().slice(0, 10);
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';

async function fetchJson(url, headers) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

function githubHeaders() {
  const h = { 'User-Agent': 'crossplatform-report', Accept: 'application/vnd.github+json' };
  if (GITHUB_TOKEN) h.Authorization = `Bearer ${GITHUB_TOKEN}`;
  return h;
}

const npmHeaders = () => ({ 'User-Agent': 'npm/10.9.8 node', Accept: 'application/json' });

function fmtDate(iso) {
  return iso ? new Date(iso).toISOString().slice(0, 10) : null;
}

/** 拉取 GitHub releases，返回本周（近 DAYS 天）内的 release 列表 */
async function collectGithubReleases(repo, sinceName) {
  const url = `https://api.github.com/repos/${repo}/releases?per_page=15`;
  let releases = [];
  try {
    const all = await fetchJson(url, githubHeaders());
    releases = all
      // 只保留正式 release 与 prerelease，丢弃 draft
      .filter((r) => !r.draft)
      .filter((r) => !r.published_at || new Date(r.published_at).getTime() >= CUTOFF)
      .map((r) => ({
        name: r.name || r.tag_name,
        tag: r.tag_name,
        published: fmtDate(r.published_at),
        prerelease: !!r.prerelease,
        url: r.html_url,
        notes: (r.body || '')
          .split('\n')
          .filter((l) => l.trim().length > 0)
          .slice(0, 12)
          .join('\n'),
      }));
  } catch (e) {
    console.warn(`  [github] ${repo}: ${e.message}`);
  }
  return releases;
}

/** 拉取 npm 最新版本号 */
async function collectNpm(pkg) {
  if (!pkg) return null;
  try {
    const info = await fetchJson(`https://registry.npmjs.org/${encodeURIComponent(pkg)}/latest`, npmHeaders());
    return { name: pkg, version: info.version, published: fmtDate(info.time || info._npmUser?.created) };
  } catch (e) {
    console.warn(`  [npm] ${pkg}: ${e.message}`);
    return null;
  }
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  await mkdir(DATA_DIR, { recursive: true });

  const result = [];

  for (const fw of config.frameworks) {
    process.stdout.write(`# ${fw.name}\n`);
    const entry = { id: fw.id, name: fw.name, category: fw.category, since: config.since };
    entry.releases = await collectGithubReleases(fw.githubRepo, fw.name);
    entry.npm = await collectNpm(fw.npm);
    result.push(entry);
  }

  const out = {
    generatedAt: new Date().toISOString(),
    days: DAYS,
    since: config.since,
    frameworks: result,
  };

  const file = join(DATA_DIR, `releases-${today}.json`);
  await writeFile(file, JSON.stringify(out, null, 2), 'utf8');
  console.log(`\n已写入 ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
