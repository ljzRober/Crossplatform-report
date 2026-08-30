#!/usr/bin/env node
/**
 * render-html.mjs
 * 生成「信息图式一图流」的 HTML 设计稿（深色主题）。
 *   - 主体：各框架本周更新（中文内容，读 weekly/<周>.zh.json）
 *   - 趋势：单个多折线图（log 纵轴，各框架分别着色并标注最新值）
 *   - 摘要条 + 本期要点 + 页脚
 * 产出：assets/weekly-infographic.html
 *
 * 用法：node scripts/render-html.mjs
 */
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
const WEEKLY_DIR = join(ROOT, 'weekly');
const ASSETS = join(ROOT, 'assets');

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const ISO_WEEK = (d) => `${d.getUTCFullYear()}-W${String(Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7)).padStart(2, '0')}`;
const log10 = (n) => Math.log10(Math.max(1, n));

async function latestFile(dir, prefix) {
  const files = (await readdir(dir)).filter((f) => f.startsWith(prefix)).sort().reverse();
  return files.length ? join(dir, files[0]) : null;
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  await mkdir(ASSETS, { recursive: true });
  const frameMap = Object.fromEntries(config.frameworks.map((f) => [f.id, f]));

  const relFile = await latestFile(DATA_DIR, 'releases-');
  const trFile = await latestFile(DATA_DIR, 'trends-');
  const zhFile = await latestFile(WEEKLY_DIR, '');
  let zhCandidates = (await readdir(WEEKLY_DIR)).filter((f) => f.endsWith('.zh.json')).sort().reverse();
  const zhPath = zhCandidates.length ? join(WEEKLY_DIR, zhCandidates[0]) : null;
  if (!relFile || !trFile) { console.error('缺数据，请先跑 collect + trends'); process.exit(1); }
  const releases = JSON.parse(await readFile(relFile, 'utf8'));
  const trends = JSON.parse(await readFile(trFile, 'utf8'));
  const zh = zhPath ? JSON.parse(await readFile(zhPath, 'utf8')) : { frameworks: {} };

  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const week = ISO_WEEK(now);

  // ---- 汇总 ----
  let releaseCount = 0, hotId = null, hotCount = 0;
  const perFw = [];
  for (const fw of releases.frameworks) {
    const rels = fw.releases || [];
    releaseCount += rels.length;
    if (rels.length > hotCount) { hotCount = rels.length; hotId = fw.id; }
    perFw.push({ id: fw.id, name: fw.name, color: frameMap[fw.id]?.color || '#34d399', rels, zh: zh.frameworks?.[fw.id]?.zh });
  }
  const hot = frameMap[hotId];
  const updatedFrames = perFw.filter((f) => f.rels.length).length;

  const dlFrameworks = trends.frameworks.filter((f) => f.npmDownloads);
  const biggest = dlFrameworks.reduce((a, b) => (b.npmDownloads?.thisWeek ?? 0) > (a.npmDownloads?.thisWeek ?? 0) ? b : a, { name: '', npmDownloads: { thisWeek: 0, deltaPct: null } });
  const totalStars = trends.frameworks.reduce((s, f) => s + (f.stars?.stars ?? 0), 0);

  // ---- 主体：各框架中文更新 ----
  const fwCards = perFw.map((f) => {
    const latestVer = f.rels.length ? f.rels[0].tag.replace(/^v/, '') : frameMap[f.id]?.npm ? '' : '—';
    const version = f.rels.length
      ? f.rels.map((r) => `${esc(r.tag.replace(/^v/, ''))}${r.prerelease ? '<em>pre</em>' : ''}`).join('、')
      : '本周无更新';
    const dates = f.rels.length ? f.rels.map((r) => esc(r.published || '')).join(' / ') : '—';
    const zhBody = f.zh || '本周无新版本发布。';
    return `<section class="fw" style="--c:${f.color}">
      <div class="fw-head"><span class="dot"></span><h3>${esc(f.name.split(' / ')[0])}</h3>${f.rels.length ? `<span class="ver">${version}</span>` : ''}</div>
      ${f.rels.length ? `<div class="meta">${dates}</div>` : ''}
      <p class="zh">${esc(zhBody)}</p>
    </section>`;
  }).join('');

  // ---- 趋势：单个多折线图（log 纵轴，下载量） ----
  const chart = buildTrendChart(dlFrameworks, biggest, trends, week);

  const summary = `<div class="cards">
    <div class="card"><div class="k">本周发布版本</div><div class="v">${releaseCount}</div><div class="s">覆盖 ${updatedFrames} 个框架</div></div>
    <div class="card"><div class="k">最活跃框架</div><div class="v">${esc(hot?.name?.split(' / ')[0] || '—')}</div><div class="s">本周 ${hotCount} 个版本</div></div>
    <div class="card"><div class="k">下载量最大框架</div><div class="v">${esc(biggest.name?.split(' / ')[0] || '—')}</div><div class="s">本周 ${num(biggest.npmDownloads?.thisWeek)}</div></div>
    <div class="card"><div class="k">社区总 Stars</div><div class="v">${num(totalStars)}</div><div class="s">7 个仓库合计</div></div>
  </div>`;

  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{background:#0b0f14;color:#e7edf3;font-family:'Microsoft YaHei','PingFang SC',Arial,sans-serif;width:920px;padding:36px 40px 28px}
    .badge{display:inline-flex;align-items:center;gap:8px;background:rgba(52,211,153,.14);border:1px solid #1c5c39;color:#34d399;border-radius:999px;padding:6px 14px;font-size:13px;font-weight:700}
    .badge i{width:8px;height:8px;border-radius:50%;background:#34d399;display:inline-block}
    h1{font-size:38px;font-weight:800;margin:18px 0 6px;letter-spacing:.5px}
    .sub{font-size:17px;color:#8b98a5;margin-bottom:8px}
    .rule{height:3px;width:74px;background:#34d399;border-radius:3px;margin:18px 0 26px}
    .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
    .card{background:#141c25;border:1px solid #223041;border-radius:14px;padding:16px}
    .card .k{font-size:12px;color:#8b98a5;margin-bottom:8px}
    .card .v{font-size:26px;font-weight:800;color:#4ade80}
    .card .s{font-size:11px;color:#5c6b78;margin-top:6px}
    .sec{display:flex;align-items:baseline;gap:10px;margin:34px 0 18px}
    .sec .en{color:#34d399;font-size:12px;font-weight:700;letter-spacing:1px}
    .sec .cn{font-size:22px;font-weight:700}
    .sec .note{color:#8b98a5;font-size:12px;margin-left:auto}
    .panel{background:#10161d;border:1px solid #223041;border-radius:14px;padding:18px}
    .legend{display:flex;flex-wrap:wrap;gap:14px;margin-bottom:8px}
    .legend span{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#cdd6df}
    .legend i{width:10px;height:10px;border-radius:2px;display:inline-block}
    .legend b{color:#e7edf3;font-weight:600}
    svg{width:100%;height:auto;display:block}
    .fws{display:grid;grid-template-columns:1fr 1fr;gap:16px}
    .fw{--c:#34d399;background:#141c25;border:1px solid #223041;border-left:4px solid var(--c);border-radius:14px;padding:16px 18px}
    .fw-head{display:flex;align-items:center;gap:10px;margin-bottom:8px}
    .fw-head .dot{width:10px;height:10px;border-radius:50%;background:var(--c)}
    .fw-head h3{font-size:17px;font-weight:700;flex:1}
    .fw-head .ver{font-size:12px;color:#4ade80;font-weight:700}
    .fw-head .ver em{font-style:normal;color:#fbbf24;font-size:10px;border:1px solid #fbbf24;border-radius:4px;padding:0 4px;margin-left:4px}
    .meta{color:#8b98a5;font-size:12px;margin-bottom:8px}
    .zh{color:#cdd6df;font-size:13px;line-height:1.7}
    .callout{background:rgba(52,211,153,.08);border:1px solid #1c5c39;border-radius:14px;padding:18px;margin-top:28px}
    .callout h4{color:#34d399;font-size:15px;margin-bottom:10px}
    .callout li{color:#cdd6df;font-size:13px;margin:6px 0 6px 18px}
    footer{color:#5c6b78;font-size:11px;margin-top:26px;padding-top:12px;border-top:1px solid #223041;display:flex;justify-content:space-between}
  </style></head><body>
    <div class="badge"><i></i>本周 · ${esc(date)} · ${esc(week)}</div>
    <h1>前端跨端技术周报</h1>
    <div class="sub">${config.frameworks.length} 大跨端框架本周更新 · 一图看懂</div>
    <div class="rule"></div>
    ${summary}

    <div class="sec"><span class="en">TREND</span><span class="cn">各框架下载量趋势</span><span class="note">npm 周下载量 · 近 8 周 · 对数纵轴</span></div>
    <div class="panel">${chart}</div>

    <div class="sec"><span class="en">CHANGELOG</span><span class="cn">本周更新内容</span><span class="note">各框架本周更新（主体）</span></div>
    <div class="fws">${fwCards}</div>

    <div class="callout"><h4>本期要点</h4><ul>${buildTldr({ perFw, biggest, hot }).map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>

    <footer><span>数据来源：GitHub Releases / npm downloads / GitHub Stars · 生成于 ${esc(date)}</span><span>第 ${esc(week)} 周</span></footer>
  </body></html>`;

  const out = join(ASSETS, 'weekly-infographic.html');
  await writeFile(out, html, 'utf8');
  console.log(`已写入 ${out}`);
}

/** 单个多折线图（log 纵轴，各框架分别着色并标注最新值） */
function buildTrendChart(dlFrameworks, biggest, trends, week) {
  // 取有下载数据的框架
  const withSeries = dlFrameworks.filter((f) => (f.npmDownloads?.weekly || []).length > 0);
  if (!withSeries.length) return '<div style="color:#5c6b78">暂无趋势数据</div>';

  // 以序列最长的框架的周标签为 x 轴
  const ref = withSeries.reduce((a, b) => (b.npmDownloads.weekly.length > a.npmDownloads.weekly.length ? b : a), withSeries[0]);
  const labels = ref.npmDownloads.weekly.slice(-8).map((w) => w.label);
  const N = labels.length;

  // log 纵轴范围
  let vals = [];
  for (const f of withSeries) {
    const map = Object.fromEntries(f.npmDownloads.weekly.map((w) => [w.label, w.downloads]));
    for (const l of labels) if (map[l] != null) vals.push(map[l]);
  }
  const lo = log10(Math.min(...vals));
  const hi = log10(Math.max(...vals));
  const span = Math.max(0.01, hi - lo);

  const W = 840, H = 300, PL = 64, PR = 20, PT = 20, PB = 34;
  const cw = (W - PL - PR) / Math.max(1, N);
  const cx = (i) => PL + i * cw + cw / 2;
  const cy = (v) => PT + (H - PT - PB) * (1 - (log10(v) - lo) / span);

  let s = '';
  // 网格 + y 刻度（十进刻度）
  const decadeTicks = [];
  for (let p = Math.ceil(lo); p <= Math.floor(hi); p++) decadeTicks.push(p);
  for (const p of decadeTicks) {
    const yv = cy(10 ** p);
    s += `<line x1="${PL}" y1="${yv}" x2="${W - PR}" y2="${yv}" stroke="#1c2836"/>`;
    s += `<text x="${PL - 8}" y="${yv + 4}" text-anchor="end" font-size="11" fill="#5c6b78">${fmtPow(p)}</text>`;
  }
  // x 周标签
  labels.forEach((l, i) => {
    s += `<text x="${cx(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#5c6b78">${l.slice(5)}</text>`;
  });
  // 折线
  const color = ['#4ade80', '#38bdf8', '#f472b6', '#fbbf24', '#a78bfa', '#f87171', '#34d399'];
  withSeries.forEach((f, idx) => {
    const map = Object.fromEntries(f.npmDownloads.weekly.map((w) => [w.label, w.downloads]));
    const pts = labels.map((l, i) => (map[l] != null ? [cx(i), cy(map[l])] : null)).filter(Boolean);
    const c = f.color || color[idx % color.length];
    const line = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1)).join(' ');
    s += `<path d="${line}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    // 端点圆
    const last = pts[pts.length - 1];
    s += `<circle cx="${last[0]}" cy="${last[1]}" r="3.6" fill="${c}"/>`;
  });

  // 图例（各框架最新值）
  const legend = withSeries.map((f) => {
    const last = f.npmDownloads.weekly.slice(-1)[0];
    const c = f.color;
    return `<span><i style="background:${c}"></i>${esc(f.name.split(' / ')[0])}&nbsp;<b>${num(last?.downloads)}</b></span>`;
  }).join('');

  return `<div class="legend">${legend}</div><svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
}

function fmtPow(p) {
  if (p >= 7) return '10M';
  if (p === 6) return '1M';
  if (p === 5) return '100k';
  if (p === 4) return '10k';
  return '1e' + p;
}

function buildTldr({ perFw, biggest, hot }) {
  const out = [];
  if (hot) {
    const hf = perFw.find((f) => f.id === hot.id);
    out.push(`${hot.name.split(' / ')[0]} 本周发布 ${hf.rels.length} 个版本${hf.rels.some((r) => r.prerelease) ? '（含预发布）' : ''}，为主要更新来源`);
  }
  if (biggest.name) {
    const d = biggest.npmDownloads?.deltaPct;
    out.push(`${biggest.name.split(' / ')[0]} 下载量最大（本周 ${num(biggest.npmDownloads?.thisWeek)}），周环比 ${d != null ? (d > 0 ? '+' : '') + d + '%' : '持平'}`);
  }
  out.push(`本周共 ${perFw.filter((f) => f.rels.length).length} 个框架有发布，整体聚焦 ${hot?.name?.split(' / ')[0] || '跨端'} 生态`);
  return out;
}

main().catch((e) => { console.error(e); process.exit(1); });
