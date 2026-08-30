#!/usr/bin/env node
/**
 * render-infographic.mjs  —— 无浏览器出图路径
 * 按当前设计生成一图流 SVG（深色 + 绿强调 + 日期区间 + 口径表 + 指数折线 + 分版本彩色更新日志）。
 * 产出：output/weekly-infographic.svg  （可用 sharp / 浏览器 转成 PNG）
 *
 * 用法：node scripts/render-infographic.mjs
 */
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
const WEEKLY_DIR = join(ROOT, 'weekly');
const CONTENT = join(ROOT, 'content');
const SVG_DIR = join(ROOT, 'data', '.svg'); // 中间 SVG（出 PNG 用，不入周文件夹）

const C = {
  bg: '#0b0f14', panel: '#10161d', card: '#141c25', border: '#223041', borderGreen: '#1c5c39',
  text: '#e7edf3', muted: '#8b98a5', faint: '#5c6b78', green: '#34d399', greenBright: '#4ade80',
  greenDark: '#0a9e5c', blue: '#38bdf8', amber: '#fbbf24', red: '#f87171', purple: '#a78bfa',
};
const FONT = "'Microsoft YaHei','PingFang SC',Arial,sans-serif";
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const ISO_WEEK = (d) => `${d.getUTCFullYear()}-W${String(Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7)).padStart(2, '0')}`;

const rect = (x, y, w, h, fill, rx = 8, stroke = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="1.2"` : ''}/>`;
const text = (x, y, s, { size = 13, fill = C.text, weight = 400, anchor = 'start', family = FONT } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}" font-family="${family}">${esc(s)}</text>`;

function truncate(s, n) { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

async function latestFile(dir, prefix) {
  const files = (await readdir(dir)).filter((f) => f.startsWith(prefix)).sort().reverse();
  return files.length ? join(dir, files[0]) : null;
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  const now = new Date();
  const week = ISO_WEEK(now);
  await mkdir(SVG_DIR, { recursive: true });
  const frameMap = Object.fromEntries(config.frameworks.map((f) => [f.id, f]));
  const relFile = await latestFile(DATA_DIR, 'releases-');
  const trFile = await latestFile(DATA_DIR, 'trends-');
  const zhCandidates = (await readdir(CONTENT)).filter((f) => f.endsWith('.zh.json')).sort().reverse();
  const zhPath = zhCandidates.length ? join(CONTENT, zhCandidates[0]) : null;
  if (!relFile || !trFile) { console.error('缺数据，请先跑 collect + trends'); process.exit(1); }
  const releases = JSON.parse(await readFile(relFile, 'utf8'));
  const trends = JSON.parse(await readFile(trFile, 'utf8'));
  const zh = zhPath ? JSON.parse(await readFile(zhPath, 'utf8')) : { frameworks: {} };

  const date = now.toISOString().slice(0, 10);
  const fmtd = (d) => `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
  const dateRange = `${fmtd(new Date(now.getTime() - 6 * 86400000))} — ${fmtd(now)}`;

  // 汇总（计数以 changelog/zh 为准，规避 GitHub 限流导致 releases 为空）
  let releaseCount = 0, hotId = null, hotCount = 0;
  const perFw = [];
  for (const fw of releases.frameworks) {
    const rels = fw.releases || [];
    const zf = zh.frameworks?.[fw.id];
    const zcount = (zf?.versions || []).filter((v) => v.version).length;
    const vcount = zcount || rels.length;
    releaseCount += vcount;
    if (vcount > hotCount) { hotCount = vcount; hotId = fw.id; }
    perFw.push({ id: fw.id, name: fw.name, color: frameMap[fw.id]?.color || C.green, rels, zh: zf, vcount });
  }
  const hot = frameMap[hotId];
  const updatedFrames = perFw.filter((f) => f.vcount).length;
  const totalStars = trends.frameworks.reduce((s, f) => s + (f.stars?.stars ?? 0), 0);
  const biggest = trends.frameworks.filter((f) => f.npmDownloads).reduce((a, b) => (b.npmDownloads?.thisWeek ?? 0) > (a.npmDownloads?.thisWeek ?? 0) ? b : a, { name: '', npmDownloads: { thisWeek: 0, deltaPct: null } });
  const npmCount = trends.frameworks.filter((f) => f.usage?.source === 'npm').length;

  const W = 820, P = 34, CW = W - P * 2;
  let Y = P + 6;
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="H" viewBox="0 0 ${W} H" font-family="${FONT}">`);
  parts.push(rect(0, 0, W, 4000, C.bg, 0));

  // 徽章 + 日期区间
  parts.push(rect(P, Y, 250, 28, 'rgba(52,211,153,0.14)', 14, C.borderGreen));
  parts.push(`<circle cx="${P + 14}" cy="${Y + 14}" r="4" fill="${C.green}"/>`);
  parts.push(text(P + 26, Y + 19, `${dateRange} · ${week}`, { size: 13, fill: C.green, weight: 700 }));
  Y += 46;
  parts.push(text(P, Y, '前端跨端技术周报', { size: 34, fill: C.text, weight: 800 }));
  Y += 40;
  parts.push(text(P, Y, `${config.frameworks.length} 大跨端框架本周更新 · 一图看懂`, { size: 17, fill: C.muted }));
  Y += 24;
  parts.push(rect(P, Y, 72, 3, C.green, 2));
  Y += 26;

  // 摘要卡片
  const cards = [
    ['本周发布版本', String(releaseCount), `覆盖 ${updatedFrames} 个框架`],
    ['最活跃框架', hot?.name?.split(' / ')[0] || '—', `本周 ${hotCount} 个版本`],
    ['下载量最大框架', biggest.name?.split(' / ')[0] || '—', `本周 ${num(biggest.npmDownloads?.thisWeek)}`],
    ['更新框架', `${updatedFrames}/${config.frameworks.length}`, '本周有发布'],
  ];
  const gap = 12, cw = (CW - gap * 3) / 4, chh = 76;
  cards.forEach((c, i) => {
    const x = P + i * (cw + gap);
    parts.push(rect(x, Y, cw, chh, C.card, 12, C.border));
    parts.push(text(x + 14, Y + 24, c[0], { size: 12, fill: C.muted }));
    parts.push(text(x + 14, Y + 52, c[1], { size: 24, fill: C.greenBright, weight: 800 }));
    parts.push(text(x + 14, Y + 70, c[2], { size: 11, fill: C.faint }));
  });
  Y += chh + 28;

  // 小节函数
  const sec = (en, cn, note) => {
    parts.push(rect(P, Y, 4, 18, C.green, 2));
    parts.push(text(P + 12, Y + 15, en, { size: 12, fill: C.green, weight: 700 }));
    parts.push(text(P, Y + 36, cn, { size: 20, fill: C.text, weight: 700 }));
    parts.push(text(P + CW, Y + 36, note || '', { size: 12, fill: C.muted, anchor: 'end' }));
    Y += 54;
  };

  // ===== 趋势：指数折线（npm 口径） =====
  sec('TREND', '各跨端方案使用趋势', 'npm 口径 · 首周=100 · 近 8 周');
  const withSeries = trends.frameworks.filter((f) => f.usage?.source === 'npm' && (f.npmDownloads?.weekly || []).length >= 2);
  if (withSeries.length) {
    const ref = withSeries.reduce((a, b) => (b.npmDownloads.weekly.length > a.npmDownloads.weekly.length ? b : a), withSeries[0]);
    const labels = ref.npmDownloads.weekly.slice(-8).map((w) => w.label);
    const series = withSeries.map((f) => {
      const map = Object.fromEntries(f.npmDownloads.weekly.map((w) => [w.label, w.downloads]));
      const base = labels.map((l) => map[l]).find((v) => v != null && v > 0);
      return { name: f.name.split(' / ')[0], color: f.color, pts: labels.map((l) => (map[l] != null && base ? (map[l] / base) * 100 : null)) };
    });
    const vals = series.flatMap((s) => s.pts.filter((p) => p != null));
    const maxIdx = Math.max(100, ...vals) * 1.12, minIdx = Math.min(100, ...vals) * 0.9;
    const Wc = CW, Hc = 250, PL = 46, PRw = 16, PT = 30, PB = 30;
    const cw2 = (Wc - PL - PRw) / labels.length;
    const cx = (i) => P + PL + i * cw2 + cw2 / 2;
    const cy = (v) => Y + PT + (Hc - PT - PB) * (1 - ((v - minIdx) / (maxIdx - minIdx)));
    parts.push(rect(P, Y, Wc, Hc, C.panel, 12, C.border));
    // 基线 100
    const y100 = cy(100);
    parts.push(`<line x1="${P + PL}" y1="${y100}" x2="${P + Wc - PRw}" y2="${y100}" stroke="${C.borderGreen}" stroke-dasharray="4 4"/>`);
    parts.push(text(P + PL - 8, y100 + 4, '100', { size: 11, fill: C.green, anchor: 'end' }));
    // y 网格
    for (const t of [60, 80, 100, 120, 140, 160].filter((t) => t >= minIdx && t <= maxIdx)) {
      const yv = cy(t);
      parts.push(`<line x1="${P + PL}" y1="${yv}" x2="${P + Wc - PRw}" y2="${yv}" stroke="#1c2836"/>`);
      if (t !== 100) parts.push(text(P + PL - 8, yv + 4, String(t), { size: 11, fill: C.faint, anchor: 'end' }));
    }
    labels.forEach((l, i) => parts.push(text(cx(i), Y + Hc - 8, l.slice(5), { size: 10, fill: C.faint, anchor: 'middle' })));
    const pal = [C.green, C.blue, C.amber, C.purple, C.red, C.greenBright];
    series.forEach((s, idx) => {
      const pts = s.pts.map((p, i) => (p != null ? [cx(i), cy(p)] : null)).filter(Boolean);
      if (!pts.length) return;
      const d = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1)).join(' ');
      const c = s.color || pal[idx % pal.length];
      parts.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`);
      const last = pts[pts.length - 1];
      parts.push(`<circle cx="${last[0]}" cy="${last[1]}" r="3.4" fill="${c}"/>`);
    });
    // 图例
    let lx = P + 4;
    series.forEach((s, idx) => {
      const c = s.color || pal[idx % pal.length];
      parts.push(rect(lx, Y + 8, 10, 10, c, 2));
      parts.push(text(lx + 14, Y + 18, s.name, { size: 12, fill: C.muted }));
      lx += 20 + s.name.length * 12 + 18;
    });
    Y += Hc + 22;
  } else {
    Y += 30;
  }

  // ===== 使用量口径表 =====
  sec('USAGE', '各方案使用量口径', '数据源不同，逐项标明');
  const rows = trends.frameworks.map((f) => {
    const u = f.usage || {};
    let value, extra;
    if (u.source === 'cargo') { value = f.cargoDownloads ? num(f.cargoDownloads.recent90) : '—'; extra = f.cargoDownloads ? `累计 ${num(f.cargoDownloads.total)}` : ''; }
    else if (u.source === 'npm') { value = f.npmDownloads?.thisWeek != null ? num(f.npmDownloads.thisWeek) : '—'; const d = f.npmDownloads?.deltaPct; extra = d != null ? `周环比 ${d > 0 ? '+' : ''}${d}%` : ''; }
    else { value = f.stars?.stars != null ? num(f.stars.stars) : '—'; extra = '无公开周下载 API'; }
    return { name: f.name.split(' / ')[0], color: f.color, label: u.label || '—', value, extra };
  });
  const rh = 34;
  parts.push(rect(P, Y, CW, rows.length * rh + 12, C.panel, 12, C.border));
  rows.forEach((r, i) => {
    const ry = Y + 12 + i * rh;
    if (i) parts.push(`<line x1="${P + 12}" y1="${ry}" x2="${P + CW - 12}" y2="${ry}" stroke="#16202b"/>`);
    parts.push(`<circle cx="${P + 20}" cy="${ry + rh / 2 - 4}" r="4.5" fill="${r.color}"/>`);
    parts.push(text(P + 34, ry + rh / 2, r.name, { size: 13, fill: C.text, weight: 700 }));
    parts.push(text(P + 190, ry + rh / 2, truncate(r.label, 20), { size: 12, fill: C.muted }));
    parts.push(text(P + 470, ry + rh / 2, r.value, { size: 13, fill: C.greenBright, weight: 700 }));
    parts.push(text(P + CW - 12, ry + rh / 2, truncate(r.extra, 18), { size: 12, fill: C.faint, anchor: 'end' }));
  });
  Y += rows.length * rh + 12 + 30;

  // ===== 更新日志：分版本彩色 =====
  sec('CHANGELOG', '本周更新内容', '各框架本周更新（主体）');
  const catColor = { 新增: C.greenBright, 修复: C.blue, 变更: C.amber, 破坏性: C.red };
  for (const f of perFw) {
    const vers = (f.zh?.versions || []).filter((v) => v.version);
    // 框架头
    parts.push(rect(P, Y, CW, 46, C.card, 12, C.border));
    parts.push(rect(P, Y, 5, 46, f.color, 0));
    parts.push(`<circle cx="${P + 20}" cy="${Y + 23}" r="5" fill="${f.color}"/>`);
    parts.push(text(P + 34, Y + 29, f.name.split(' / ')[0], { size: 17, fill: C.text, weight: 800 }));
    parts.push(text(P + CW - 14, Y + 29, vers.length ? `${vers.length} 个版本` : '本周无更新', { size: 12, fill: vers.length ? C.green : C.faint, anchor: 'end' }));
    Y += 46 + 10;

    if (!vers.length) {
      parts.push(text(P + 34, Y, truncate(f.zh?.intro || '本周无新版本发布。', 50), { size: 13, fill: C.muted }));
      Y += 22;
    } else {
      for (const v of vers) {
        const bh = 26 + Object.keys(v.cats || {}).filter((k) => v.cats[k]?.length).length * 24 + 12;
        parts.push(rect(P, Y, CW, bh, 'rgba(255,255,255,0.025)', 10, C.border));
        parts.push(text(P + 16, Y + 22, `v${v.version}${v.pre ? ' (pre)' : ''}`, { size: 15, fill: f.color, weight: 800 }));
        parts.push(text(P + CW - 14, Y + 22, v.date || '', { size: 12, fill: C.muted, anchor: 'end' }));
        let iy = Y + 44;
        for (const [cat, items] of Object.entries(v.cats || {})) {
          if (!items || !items.length) continue;
          const cc = catColor[cat] || C.purple;
          const pillW = 62;
          parts.push(rect(P + 16, iy - 13, pillW, 20, hex(cc, 0.15), 10, hexA(cc)));
          parts.push(text(P + 16 + pillW / 2, iy, cat, { size: 11, fill: cc, weight: 700, anchor: 'middle' }));
          parts.push(text(P + 16 + pillW + 12, iy, truncate(items.join('；'), 36), { size: 12, fill: C.muted }));
          iy += 24;
        }
        Y += bh + 10;
      }
    }
    Y += 8;
  }

  // 本期要点
  Y += 8;
  const tldr = [
    hot ? `${hot.name.split(' / ')[0]} 本周发布 ${hotCount} 个版本${perFw.find((f) => f.id === hot.id)?.zh?.versions?.some((v) => v.pre) ? '（含预发布）' : ''}` : '本周无正式版本更新',
    `本周共 ${updatedFrames} 个框架有发布，聚焦 ${hot?.name?.split(' / ')[0] || '跨端'} 生态`,
  ];
  parts.push(rect(P, Y, CW, 40 + tldr.length * 22, 'rgba(52,211,153,0.08)', 12, C.borderGreen));
  parts.push(text(P + 18, Y + 26, '本期要点', { size: 14, fill: C.green, weight: 800 }));
  tldr.forEach((t, i) => parts.push(text(P + 18, Y + 50 + i * 22, `· ${t}`, { size: 12, fill: C.text })));
  Y += 40 + tldr.length * 22 + 26;

  // 页脚
  parts.push(`<line x1="${P}" y1="${Y}" x2="${P + CW}" y2="${Y}" stroke="${C.border}"/>`);
  parts.push(text(P, Y + 24, `数据来源：GitHub Releases / npm downloads / crates.io / GitHub Stars · 生成于 ${date}`, { size: 11, fill: C.faint }));
  parts.push(text(P + CW, Y + 24, `第 ${week} 周`, { size: 11, fill: C.faint, anchor: 'end' }));
  Y += 40;

  parts.push('</svg>');
  const body = parts.join('\n');
  const svg = body.replace(/"height="H"/, `"height="${Math.ceil(Y)}"`).replace(/viewBox="0 0 820 H"/, `viewBox="0 0 820 ${Math.ceil(Y)}"`);
  const out = join(SVG_DIR, `${week}.svg`);
  await writeFile(out, svg, 'utf8');
  console.log(`已写入 ${out} (${W}x${Math.ceil(Y)})`);
}

function hex(c, a) { return c + (a == null ? '' : Math.round(a * 255).toString(16).padStart(2, '0')); }
function hexA(c) { return c + '66'; }

main().catch((e) => { console.error(e); process.exit(1); });
