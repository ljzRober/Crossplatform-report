#!/usr/bin/env node
/**
 * render-infographic.mjs
 * 生成「信息图式一图流」（参考风格：纵向长图、深色底+绿色强调、标题钩子、关键指标卡片、
 * 趋势小节、本周更新日志表格、结论 callout、页脚）。
 * 产出：assets/weekly-infographic.svg
 *
 * 用法：node scripts/render-infographic.mjs
 * 数据：data/releases-<date>.json + data/trends-<date>.json + config/frameworks.json
 */
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
const OUTPUT = join(ROOT, 'output');

// ---------- 调色板（深色 + 绿强调） ----------
const C = {
  bg: '#0b0f14',
  panel: '#10161d',
  card: '#141c25',
  cardGreen: '#0f2a1d',
  border: '#223041',
  borderGreen: '#1c5c39',
  text: '#e7edf3',
  muted: '#8b98a5',
  faint: '#5c6b78',
  green: '#34d399',
  greenBright: '#4ade80',
  greenDark: '#0a9e5c',
  red: '#f87171',
  amber: '#fbbf24',
  cyan: '#38bdf8',
};

const FONT = "'Microsoft YaHei','PingFang SC','Helvetica Neue',Arial,sans-serif";

const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));

// ---------- SVG 原语 ----------
const rect = (x, y, w, h, fill, rx = 10, stroke = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="1.2"` : ''}/>`;

const text = (x, y, s, { size = 14, fill = C.text, weight = 400, anchor = 'start', opacity = 1 } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}" font-family="${FONT}" opacity="${opacity}">${esc(s)}</text>`;

const MULTILINE_GAP = 18;

// ---------- 读数据 ----------
const ISO_WEEK = (d) => `${d.getUTCFullYear()}-W${String(Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7)).padStart(2, '0')}`;

async function latestFile(prefix) {
  const files = (await readdir(DATA_DIR)).filter((f) => f.startsWith(prefix)).sort().reverse();
  return files.length ? join(DATA_DIR, files[0]) : null;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function svgEscapeAttr(s) {
  return String(s).replace(/"/g, '&quot;');
}

// ---------- 主流程 ----------
async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  await mkdir(OUTPUT, { recursive: true });
  const frameMap = Object.fromEntries(config.frameworks.map((f) => [f.id, f]));

  const relFile = await latestFile('releases-');
  const trFile = await latestFile('trends-');
  if (!relFile || !trFile) {
    console.error('缺少数据，请先运行 collect + trends');
    process.exit(1);
  }
  const releases = JSON.parse(await readFile(relFile, 'utf8'));
  const trends = JSON.parse(await readFile(trFile, 'utf8'));
  const trendMap = Object.fromEntries((trends.frameworks || []).map((f) => [f.id, f]));

  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const week = ISO_WEEK(now);

  // ---------- 计算指标 ----------
  let releaseCount = 0;
  let hotId = null;
  let hotCount = 0;
  const perFw = [];
  for (const fw of releases.frameworks) {
    const rels = fw.releases || [];
    releaseCount += rels.length;
    if (rels.length > hotCount) {
      hotCount = rels.length;
      hotId = fw.id;
    }
    perFw.push({ id: fw.id, name: fw.name, color: frameMap[fw.id]?.color || C.green, rels });
  }
  const hot = frameMap[hotId] || null;

  // 趋势（取有 npm 数据的框架）
  const dlFrameworks = trends.frameworks.filter((f) => f.npmDownloads);
  const biggest = dlFrameworks.reduce((a, b) => (b.npmDownloads?.thisWeek ?? 0) > (a.npmDownloads?.thisWeek ?? 0) ? b : a, { npmDownloads: { thisWeek: 0 } });

  // 总 stars（去重合计）
  const totalStars = trends.frameworks.reduce((s, f) => s + (f.stars?.stars ?? 0), 0);

  // ---------- 布局 ----------
  const W = 760;
  const PAD = 32;
  const CONTENT = W - PAD * 2;
  let y = PAD + 4;

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="PLACEHOLDER" viewBox="0 0 ${W} PLACEHOLDER" font-family="${FONT}">`,
    rect(0, 0, W, 2000, C.bg, 0),
  );

  // ---- 顶部日期徽章 ----
  parts.push(rect(PAD, y, 176, 26, 'rgba(52,211,153,0.14)', 13, C.borderGreen));
  parts.push(`<circle cx="${PAD + 14}" cy="${y + 13}" r="4" fill="${C.green}"/>`);
  parts.push(text(PAD + 26, y + 18, `本周 · ${date}`, { size: 13, fill: C.green, weight: 700 }));
  y += 44;

  // ---- 大标题 + 副标题钩子 ----
  parts.push(text(PAD, y, '前端跨端技术周报', { size: 34, fill: C.text, weight: 800 }));
  y += 42;
  parts.push(text(PAD, y, `${config.frameworks.length} 大跨端框架本周更新 · 趋势往哪走？`, { size: 18, fill: C.muted }));
  y += 26;
  parts.push(rect(PAD, y, 74, 3, C.green, 2));
  y += 26;

  // ---- 关键指标卡片（4 格） ----
  const metrics = [
    { label: '本周发布版本', value: String(releaseCount), sub: `跨 ${perFw.filter((f) => f.rels.length).length} 个框架` },
    { label: '最活跃框架', value: hot?.name?.split(' / ')[0] || '—', sub: hot ? `本周 ${hotCount} 个版本` : '本周无发布' },
    { label: '下载量环比(最大)', value: biggest.npmDownloads?.deltaPct != null ? `${biggest.npmDownloads.deltaPct>0?'+':''}${biggest.npmDownloads.deltaPct}%` : '—', sub: `${biggest.name || ''} 本周 vs 上周`, color: (biggest.npmDownloads?.deltaPct ?? 0) < 0 ? C.red : C.green },
    { label: '社区总 Stars', value: fmt(totalStars), sub: `7 个仓库合计` },
  ];
  const gap = 12;
  const cw = (CONTENT - gap * 3) / 4;
  const ch = 86;
  metrics.forEach((m, i) => {
    const x = PAD + i * (cw + gap);
    parts.push(rect(x, y, cw, ch, m.color && m.label.includes('环比') ? C.card : C.card, 12, m.color && m.label.includes('环比') ? m.color : C.border));
    parts.push(text(x + 14, y + 26, m.label, { size: 12, fill: C.muted }));
    parts.push(text(x + 14, y + 56, m.value, { size: 24, fill: m.color || C.greenBright, weight: 800 }));
    parts.push(text(x + 14, y + 76, m.sub, { size: 11, fill: C.faint }));
  });
  y += ch + 32;

  // ---- Section helper ----
  const sectionHead = (eyebrow, title, desc) => {
    const out = [];
    out.push(rect(PAD, y, 4, 20, C.green, 2));
    out.push(text(PAD + 12, y + 16, eyebrow, { size: 12, fill: C.green, weight: 700 }));
    out.push(text(PAD, y + 38, title, { size: 20, fill: C.text, weight: 700 }));
    if (desc) out.push(text(PAD, y + 62, desc, { size: 12, fill: C.muted }));
    y += desc ? 76 : 56;
    return out.join('');
  };

  //=========== Section 1：趋势图表 ===========
  parts.push(sectionHead('TREND', '趋势：本周 vs 上周', 'npm 周下载量 · 近 8 周走势'));

  // --- 1a) 主折线/柱状：download 量最大框架的近 8 周 ---
  const chartW = CONTENT;
  const chartH = 170;
  const chartY = y;
  parts.push(rect(PAD, chartY, chartW, chartH, C.panel, 12, C.border));
  const series = biggest.npmDownloads?.weekly || [];
  const recent = series.slice(-8);
  const legend = recent.length
    ? `${biggest.name} · npm 周下载量（最近 ${recent.length} 周）`
    : '暂无周序列';
  parts.push(text(PAD + 16, chartY + 24, legend, { size: 13, fill: C.muted }));
  const barTop = chartY + 40;
  const barH = 96;
  const barW = 40;
  const maxV = Math.max(1, ...recent.map((r) => r.downloads));
  const step = (chartW - 32) / Math.max(1, recent.length);
  const bars = [];
  recent.forEach((r, i) => {
    const h = (r.downloads / maxV) * barH;
    const bx = PAD + 16 + i * step + (step - barW) / 2;
    const isLast = i === recent.length - 1;
    bars.push(rect(bx, barTop + barH - h, barW, h, isLast ? C.greenBright : C.greenDark, 4));
    bars.push(text(bx + barW / 2, barTop + barH + 14, r.label.slice(5), { size: 10, fill: C.faint, anchor: 'middle' }));
  });
  parts.push(...bars);
  // 标注最大值
  const maxR = recent.reduce((a, b) => (b.downloads > a.downloads ? b : a), { downloads: 0 });
  parts.push(text(PAD + 16, barTop + 12, `峰值 ${fmt(maxR.downloads)}`, { size: 11, fill: C.green, weight: 700 }));

  y += chartH + 24;

  // --- 1b) 各框架周环比横向条 ---
  const rows = dlFrameworks
    .map((f) => ({ name: f.name, pct: f.npmDownloads?.deltaPct }))
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
  const chRt = rows.length * 34 + 16;
  parts.push(rect(PAD, y, CONTENT, chRt, C.panel, 12, C.border));
  parts.push(text(PAD + 16, y + 26, '周环比（本周 vs 上周下载量）', { size: 13, fill: C.muted }));
  rows.forEach((r, i) => {
    const ry = y + 40 + i * 34;
    const pct = r.pct ?? 0;
    const color = pct < 0 ? C.red : C.green;
    const label = r.name.split(' / ')[0];
    const barW2 = clamp(Math.abs(pct) * 2.4, 6, 240);
    parts.push(text(PAD + 16, ry + 16, label, { size: 12, fill: C.text }));
    const bx = PAD + 150;
    parts.push(rect(bx, ry + 6, 240, 12, 'rgba(255,255,255,0.06)', 6));
    parts.push(rect(pct < 0 ? bx + 240 - barW2 : bx, ry + 6, barW2, 12, color, 6));
    parts.push(text(bx + 250, ry + 16, `${pct > 0 ? '+' : ''}${pct}%`, { size: 12, fill: color, weight: 700 }));
  });
  y += chRt + 32;

  //=========== Section 2：本周更新日志（重点） ===========
  parts.push(sectionHead('CHANGELOG', '本周更新日志', '一周内所有跨端框架的版本发布与亮点'));

  // 表格
  const colName = 0.26;
  const colVer = 0.19;
  const colDate = 0.15;
  const colNote = 0.40;
  const rowH = 46;
  const headH = 34;
  const tableX = PAD;
  const tableW = CONTENT;
  const allFwLine = perFw.filter((f) => f.rels.length).length;

  parts.push(rect(tableX, y, tableW, headH, '#182230', 6, C.border));
  const hd = (cx, w, s) => text(cx + w / 2, y + 21, s, { size: 12, fill: C.muted, anchor: 'middle', weight: 700 });
  parts.push(hd(tableX, tableW * colName, '框架'));
  parts.push(hd(tableX + tableW * colName, tableW * colVer, '本周版本'));
  parts.push(hd(tableX + tableW * (colName + colVer), tableW * colDate, '发布日期'));
  parts.push(hd(tableX + tableW * (colName + colVer + colDate), tableW * colNote, '亮点'));
  y += headH;

  const hasAny = allFwLine > 0;
  if (!hasAny) {
    parts.push(rect(tableX, y, tableW, rowH, C.panel, 0, C.border));
    parts.push(text(tableX + 16, y + 30, '本周无新的正式版本发布', { size: 13, fill: C.faint }));
    y += rowH;
  } else {
    perFw.forEach((f, i) => {
      const ry = y + i * rowH;
      const bg = i % 2 ? C.panel : C.card;
      parts.push(rect(tableX, ry, tableW, rowH, bg, 0, C.border));
      if (f.rels.length) parts.push(rect(tableX, ry, 4, rowH, f.color, 0));
      // 框架名
      parts.push(text(tableX + 14, ry + 27, f.name.split(' / ')[0], { size: 13, fill: C.text, weight: 700 }));
      // 版本
      const verStr = f.rels.length ? f.rels.map((r) => r.tag.replace(/^v/, '')).join(' · ') : (frameMap[f.id]?.npm ? '—' : '无');
      parts.push(text(tableX + tableW * colName + 12, ry + 27, verStr.slice(0, 22), { size: 12, fill: f.rels.length ? C.greenBright : C.faint }));
      // 日期
      const dt = f.rels.length ? f.rels.map((r) => r.published || '').join(' / ') : '—';
      parts.push(text(tableX + tableW * (colName + colVer) + 12, ry + 27, truncate(dt, 19), { size: 11, fill: C.muted }));
      // 亮点（第一行 note 略）
      const note = f.rels.length ? pickHighlight(f.rels[0]) : '本周无更新';
      parts.push(text(tableX + tableW * (colName + colVer + colDate) + 12, ry + 27, truncate(note, 34), { size: 11, fill: C.muted }));
    });
    y += perFw.length * rowH;
  }
  y += 8;

  // 明细折叠（各框架本周版本明细）
  parts.push(rect(PAD, y, CONTENT, 10, 'transparent', 0));
  const detailFw = perFw.filter((f) => f.rels.length);
  for (const f of detailFw.slice(0, 4)) {
    for (const r of f.rels.slice(0, 2)) {
      const line = `${f.name.split(' / ')[0]} ${r.tag}${r.prerelease ? ' (pre)' : ''} · ${r.published}`;
      parts.push(text(PAD + 16, y + 22, line, { size: 12, fill: C.muted }));
      y += 26;
    }
  }
  y += 18;

  //=========== 结论 callout ===========
  parts.push(rect(PAD, y, CONTENT, 92, 'rgba(52,211,153,0.08)', 14, C.borderGreen));
  parts.push(text(PAD + 18, y + 28, '本期要点', { size: 14, fill: C.green, weight: 800 }));
  const tldr = buildTldr({ perFw, biggest, dlFrameworks, hot });
  tldr.slice(0, 3).forEach((t, i) => {
    parts.push(text(PAD + 18, y + 52 + i * 20, `· ${t}`, { size: 12, fill: C.text }));
  });
  y += 92 + 28;

  //=========== 页脚 ===========
  parts.push(rect(PAD, y, CONTENT, 1, C.border, 0));
  parts.push(text(PAD, y + 26, `第 ${week} 周 · 生成于 ${date}`, { size: 11, fill: C.faint }));
  parts.push(text(PAD + CONTENT, y + 26, '数据来源：GitHub Releases / npm downloads / GitHub Stars', { size: 11, fill: C.faint, anchor: 'end' }));
  y += 46;

  parts.push('</svg>'); // 闭合 svg

  // 计算最终高度并替换占位符
  const body = parts.join('\n');
  const svg = body.replace(/PLACEHOLDER/g, String(Math.ceil(y + PAD)));

  const out = join(OUTPUT, 'weekly-infographic.svg');
  await writeFile(out, svg, 'utf8');
  console.log(`已写入 ${out} (${W}x${Math.ceil(y + PAD)})`);
}

function pickHighlight(r) {
  const first = (r.notes || '').split('\n').map((l) => l.trim()).find((l) => l && !/^[-#>*]|^\[!/.test(l));
  return first || r.name || r.tag;
}

function truncate(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function buildTldr({ perFw, biggest, dlFrameworks, hot }) {
  const out = [];
  if (hot) {
    const hf = perFw.find((f) => f.id === hot.id);
    out.push(`${hot.name.split(' / ')[0]} 本周发布 ${hf.rels.length} 个版本${hf.rels.some((r) => r.prerelease) ? '（含预发布）' : ''}`);
  }
  if (biggest.name) {
    const d = biggest.npmDownloads?.deltaPct;
    out.push(`${biggest.name.split(' / ')[0]} 下载量 ${d != null ? `${d > 0 ? '+' : ''}${d}%` : '持平'}，本周 ${fmt(biggest.npmDownloads?.thisWeek)}`);
  }
  out.push(`本周共 ${perFw.filter((f) => f.rels.length).length} 个框架有更新，聚焦 ${hot?.name?.split(' / ')[0] || '跨端' } 生态`);
  return out;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
