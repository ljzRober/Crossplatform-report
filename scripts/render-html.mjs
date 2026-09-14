#!/usr/bin/env node
/**
 * render-html.mjs
 * 生成「信息图式一图流」的 HTML 设计稿（深色主题）。
 *   - 主体：各框架本周更新（中文内容，读 weekly/<周>.zh.json）
 *   - 趋势：单个多折线图（log 纵轴，各框架分别着色并标注最新值）
 *   - 摘要条 + 本期要点 + 页脚
 * 产出：output/weekly-infographic.html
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
const CONTENT = join(ROOT, 'content');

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
  // 可选 --date YYYY-MM-DD：以该日作为「报告截止日」，用于周号、文件名与日期范围；默认今天
  const dateArgIdx = process.argv.findIndex((a) => a === '--date');
  let now = new Date();
  if (dateArgIdx > -1 && process.argv[dateArgIdx + 1]) {
    const d = new Date(process.argv[dateArgIdx + 1] + 'T00:00:00Z');
    if (!Number.isNaN(d.getTime())) now = d;
  }
  const week = ISO_WEEK(now);
  const weekDir = join(WEEKLY_DIR, week);
  await mkdir(weekDir, { recursive: true });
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

  // ---- 汇总（计数以 changelog/zh 为准，规避 GitHub 限流导致 releases 为空） ----
  let releaseCount = 0, hotId = null, hotCount = 0;
  const perFw = [];
  for (const fw of releases.frameworks) {
    const rels = fw.releases || [];
    const zf = zh.frameworks?.[fw.id];
    const zcount = (zf?.versions || []).filter((v) => v.version).length;
    const vcount = zcount || rels.length;
    releaseCount += vcount;
    if (vcount > hotCount) { hotCount = vcount; hotId = fw.id; }
    perFw.push({ id: fw.id, name: fw.name, color: frameMap[fw.id]?.color || '#34d399', rels, zh: zf, vcount });
  }
  const hot = frameMap[hotId];
  const updatedFrames = perFw.filter((f) => f.vcount).length;

  const dlFrameworks = trends.frameworks.filter((f) => f.npmDownloads);
  const biggest = dlFrameworks.reduce((a, b) => (b.npmDownloads?.thisWeek ?? 0) > (a.npmDownloads?.thisWeek ?? 0) ? b : a, { name: '', npmDownloads: { thisWeek: 0, deltaPct: null } });
  const totalStars = trends.frameworks.reduce((s, f) => s + (f.stars?.stars ?? 0), 0);

  // ---- 主体：各框架更新日志（分版本、分类型、彩色） ----
  const fwCards = perFw.map((f) => {
    const vers = (f.zh?.versions || []).filter((v) => v.version);
    const head = `<div class="fw-head"><span class="dot"></span><h3>${esc(f.name.split(' / ')[0])}</h3>${vers.length ? `<span class="ver">${vers.length} 个版本</span>` : ''}</div>`;
    const verBlocks = vers.map((v) => {
      const cats = v.cats || {};
      const catRows = Object.entries(cats).map(([cat, items]) => {
        if (!items || !items.length) return '';
        return `<div class="cat"><span class="pill ${pillClass(cat)}">${esc(cat)}</span><span class="it">${items.map((i) => esc(i)).join('；')}</span></div>`;
      }).join('');
      return `<div class="verblock">
        <div class="vhead"><span class="vtag" style="color:${f.color}">v${esc(v.version)}${v.pre ? ' <em>pre</em>' : ''}</span><span class="vd">${esc(v.date || '')}</span></div>
        ${catRows}
      </div>`;
    }).join('');
    const body = verBlocks || `<p class="zh">${esc(f.zh?.intro || '本周无新版本发布。')}</p>`;
    return `<section class="fw" style="--c:${f.color}">${head}${body}</section>`;
  }).join('');

  // ---- 趋势：单个多折线图（log 纵轴，下载量） ----
  const chart = buildTrendChart(dlFrameworks, biggest, trends, week);

  const summary = `<div class="cards">
    <div class="card"><div class="k">本周发布版本</div><div class="v">${releaseCount}</div><div class="s">覆盖 ${updatedFrames} 个框架</div></div>
    <div class="card"><div class="k">最活跃框架</div><div class="v">${esc(hot?.name?.split(' / ')[0] || '—')}</div><div class="s">本周 ${hotCount} 个版本</div></div>
    <div class="card"><div class="k">下载量最大框架</div><div class="v">${esc(biggest.name?.split(' / ')[0] || '—')}</div><div class="s">本周 ${num(biggest.npmDownloads?.thisWeek)}</div></div>
    <div class="card"><div class="k">更新框架</div><div class="v">${updatedFrames}/${config.frameworks.length}</div><div class="s">本周有发布</div></div>
  </div>`;

  // 使用量口径表（每框架用何种数据源、数值多少）
  const usageRows = trends.frameworks.map((f) => {
    const u = f.usage || {};
    let value, extra;
    if (u.source === 'cargo') {
      value = f.cargoDownloads ? num(f.cargoDownloads.recent90) : '—';
      extra = f.cargoDownloads ? `累计 ${num(f.cargoDownloads.total)}` : '';
    } else if (u.source === 'npm') {
      value = f.npmDownloads?.thisWeek != null ? num(f.npmDownloads.thisWeek) : '—';
      const d = f.npmDownloads?.deltaPct;
      extra = d != null ? `周环比 ${d > 0 ? '+' : ''}${d}%` : '';
    } else {
      value = f.stars?.stars != null ? num(f.stars.stars) : '—';
      extra = '无公开周下载 API';
    }
    return `<tr><td><span class="dot2" style="background:${f.color}"></span>${esc(f.name.split(' / ')[0])}</td><td>${esc(u.label || '—')}</td><td class="num">${value}</td><td class="extra">${esc(extra)}</td></tr>`;
  }).join('');
  const usageSection = `<div class="sec"><span class="en">USAGE</span><span class="cn">各方案使用量口径</span><span class="note">数据源不同，逐项标明</span></div>
    <div class="panel"><table class="utable"><thead><tr><th>方案</th><th>口径 / 数据源</th><th>本周期</th><th>说明</th></tr></thead><tbody>${usageRows}</tbody></table></div>`;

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
    .fws{display:flex;flex-direction:column;gap:18px}
    .fw{--c:#34d399;background:#141c25;border:1px solid #223041;border-left:5px solid var(--c);border-radius:14px;padding:22px 26px}
    .fw-head{display:flex;align-items:center;gap:12px;margin-bottom:4px}
    .fw-head .dot{width:12px;height:12px;border-radius:50%;background:var(--c)}
    .fw-head h3{font-size:20px;font-weight:800;flex:1}
    .fw-head .ver{font-size:13px;color:#4ade80;font-weight:700;white-space:nowrap}
    .fw-head .ver.none{color:#5c6b78;font-weight:400}
    .fw-head .ver em{font-style:normal;color:#fbbf24;font-size:10px;border:1px solid #fbbf24;border-radius:4px;padding:0 4px;margin-left:4px}
    .meta{color:#8b98a5;font-size:13px;margin-bottom:14px}
    .zh{color:#dbe4ec;font-size:15px;line-height:1.95}
    .verblock{margin-top:14px;padding:14px 16px;background:rgba(255,255,255,.03);border:1px solid #1c2836;border-radius:12px}
    .verblock:first-child{margin-top:2px}
    .vhead{display:flex;align-items:center;gap:10px;margin-bottom:8px}
    .vtag{font-weight:800;font-size:15px}
    .vtag em{font-style:normal;color:#fbbf24;font-size:10px;border:1px solid #fbbf24;border-radius:4px;padding:0 4px;margin-left:4px}
    .vd{color:#8b98a5;font-size:12px}
    .cat{display:flex;gap:10px;align-items:flex-start;margin:7px 0;font-size:13px;color:#cdd6df}
    .cat .it{flex:1;line-height:1.75}
    .pill{flex:none;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;min-width:46px;text-align:center}
    .pill.add{background:rgba(74,222,128,.15);color:#4ade80;border:1px solid rgba(74,222,128,.4)}
    .pill.fix{background:rgba(56,189,248,.15);color:#38bdf8;border:1px solid rgba(56,189,248,.4)}
    .pill.change{background:rgba(251,191,36,.14);color:#fbbf24;border:1px solid rgba(251,191,36,.4)}
    .pill.break{background:rgba(248,113,113,.15);color:#f87171;border:1px solid rgba(248,113,113,.4)}
    .pill.other{background:rgba(167,139,250,.14);color:#a78bfa;border:1px solid rgba(167,139,250,.4)}
    .utable{width:100%;border-collapse:collapse;font-size:13px}
    .utable th{color:#8b98a5;font-weight:600;text-align:left;padding:8px 10px;border-bottom:1px solid #223041}
    .utable td{padding:10px;border-bottom:1px solid #16202b;vertical-align:middle}
    .utable td.num{color:#4ade80;font-weight:700;font-variant-numeric:tabular-nums}
    .utable td.extra{color:#5c6b78;font-size:12px}
    .utable .dot2{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px}
    .callout{background:rgba(52,211,153,.08);border:1px solid #1c5c39;border-radius:14px;padding:18px;margin-top:28px}
    .callout h4{color:#34d399;font-size:15px;margin-bottom:10px}
    .callout li{color:#cdd6df;font-size:13px;margin:6px 0 6px 18px}
    footer{color:#5c6b78;font-size:11px;margin-top:26px;padding-top:12px;border-top:1px solid #223041;display:flex;justify-content:space-between}
  </style></head><body>
    <div class="badge"><i></i>${esc(dateRange)} · ${esc(week)}</div>
    <h1>前端跨端技术周报</h1>
    <div class="sub">${config.frameworks.length} 大跨端框架本周更新 · 一图看懂</div>
    <div class="rule"></div>
    ${summary}

    <div class="sec"><span class="en">TREND</span><span class="cn">各跨端方案使用趋势</span><span class="note">npm 口径 · 首周=100 · 近 8 周</span></div>
    <div class="panel">${chart}</div>

    ${usageSection}

    <div class="sec"><span class="en">CHANGELOG</span><span class="cn">本周更新内容</span><span class="note">各框架本周更新（主体）</span></div>
    <div class="fws">${fwCards}</div>

    <div class="callout"><h4>本期要点</h4><ul>${buildTldr({ perFw, biggest, hot }).map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>

    <footer><span>数据来源：GitHub Releases / npm downloads / GitHub Stars · 生成于 ${esc(date)}</span><span>第 ${esc(week)} 周</span></footer>
  </body></html>`;

  const out = join(weekDir, `${week}.html`);
  await writeFile(out, html, 'utf8');
  // 便捷预览：weekly/latest.html 指向当前周 HTML
  await writeFile(join(WEEKLY_DIR, 'latest.html'), html, 'utf8');
  console.log(`已写入 ${out}`);
}

/** 单个多折线图：指数归一（首周=100），各框架分别着色并标注最新指数 */
function buildTrendChart(dlFrameworks, biggest, trends, week) {
  const withSeries = dlFrameworks.filter((f) => f.usage?.source === 'npm' && (f.npmDownloads?.weekly || []).length >= 2);
  if (!withSeries.length) return '<div style="color:#5c6b78">暂无趋势数据（需至少两周下载量）</div>';

  // 以序列最长的框架的周标签为 x 轴
  const ref = withSeries.reduce((a, b) => (b.npmDownloads.weekly.length > a.npmDownloads.weekly.length ? b : a), withSeries[0]);
  const labels = ref.npmDownloads.weekly.slice(-8).map((w) => w.label);
  const N = labels.length;

  // 每个框架：index = 值/首周值*100
  const series = withSeries.map((f) => {
    const map = Object.fromEntries(f.npmDownloads.weekly.map((w) => [w.label, w.downloads]));
    const base = labels.map((l) => map[l]).find((v) => v != null && v > 0);
    const pts = labels.map((l) => (map[l] != null && base ? (map[l] / base) * 100 : null));
    const lastIdx = [...pts].reverse().find((v) => v != null);
    return { name: f.name, color: f.color, pts, lastIdx, delta: lastIdx != null ? lastIdx - 100 : null };
  });

  const vals = series.flatMap((s) => s.pts.filter((p) => p != null));
  const maxIdx = Math.max(100, ...vals) * 1.12;
  const minIdx = Math.min(100, ...vals) * 0.9;

  const W = 840, H = 320, PL = 48, PR = 20, PT = 22, PB = 34;
  const cw = (W - PL - PR) / N;
  const cx = (i) => PL + i * cw + cw / 2;
  const cy = (v) => PT + (H - PT - PB) * (1 - (v - minIdx) / (maxIdx - minIdx));

  let s = '';
  // 基线 100 参考线
  const y100 = cy(100);
  s += `<line x1="${PL}" y1="${y100}" x2="${W - PR}" y2="${y100}" stroke="#1c5c39" stroke-dasharray="4 4"/>`;
  s += `<text x="${PL - 8}" y="${y100 + 4}" text-anchor="end" font-size="11" fill="#34d399">100</text>`;
  // y 刻度和网格（取几个整数档）
  const yTicks = [60, 80, 100, 120, 140, 160].filter((t) => t >= minIdx && t <= maxIdx);
  for (const t of yTicks) {
    const yv = cy(t);
    s += `<line x1="${PL}" y1="${yv}" x2="${W - PR}" y2="${yv}" stroke="#1c2836"/>`;
    if (t !== 100) s += `<text x="${PL - 8}" y="${yv + 4}" text-anchor="end" font-size="11" fill="#5c6b78">${t}</text>`;
  }
  // x 周标签
  labels.forEach((l, i) => {
    s += `<text x="${cx(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#5c6b78">${l.slice(5)}</text>`;
  });

  // 折线 + 端点
  const palette = ['#4ade80', '#38bdf8', '#f472b6', '#fbbf24', '#a78bfa', '#f87171', '#34d399'];
  series.forEach((ser, idx) => {
    const c = ser.color || palette[idx % palette.length];
    const pts = ser.pts.map((p, i) => (p != null ? [cx(i), cy(p)] : null)).filter(Boolean);
    if (!pts.length) return;
    const line = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1)).join(' ');
    s += `<path d="${line}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = pts[pts.length - 1];
    s += `<circle cx="${last[0]}" cy="${last[1]}" r="3.6" fill="${c}"/>`;
  });

  // 图例：框架 + 最新指数（首周=100）
  const legend = series.map((ser, idx) => {
    const c = ser.color || palette[idx % palette.length];
    const arrow = ser.delta == null ? '' : (ser.delta >= 0 ? `↑${Math.round(ser.delta)}` : `↓${Math.abs(Math.round(ser.delta))}`);
    return `<span><i style="background:${c}"></i>${esc(ser.name.split(' / ')[0])}</span>`;
  }).join('');

  return `<div class="legend">${legend}</div><svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${s}</svg>
    <div style="margin-top:8px;color:#5c6b78;font-size:11px">口径 = npm 下载量（各方案自身发行数据）；Tauri 走 cargo、Flutter/KMP 走 Stars，见上方「使用量口径」表</div>`;
}

function fmtPow(p) {
  if (p >= 7) return '10M';
  if (p === 6) return '1M';
  if (p === 5) return '100k';
  if (p === 4) return '10k';
  return '1e' + p;
}

function pillClass(cat) {
  if (/新增|新特性|功能|引入|feature|add/i.test(cat)) return 'add';
  if (/修复|缺陷|bug|fix/i.test(cat)) return 'fix';
  if (/变更|调整|更新|升级|change/i.test(cat)) return 'change';
  if (/破坏|移除|废弃|删除|breaking|remov|deprecat/i.test(cat)) return 'break';
  return 'other';
}

function buildTldr({ perFw, biggest, hot }) {
  const out = [];
  if (hot) {
    const hf = perFw.find((f) => f.id === hot.id);
    // 版本数以 zh 内容为准（与顶部汇总一致），避免 GitHub 限流/无 Releases 的框架被漏计
    const zhVers = (hf?.zh?.versions || []).filter((v) => v.version);
    const hasPre = zhVers.length ? zhVers.some((v) => v.pre) : (hf?.rels || []).some((r) => r.prerelease);
    out.push(`${hot.name.split(' / ')[0]} 本周发布 ${hf?.vcount || 0} 个版本${hasPre ? '（含预发布）' : ''}，为主要更新来源`);
  }
  if (biggest.name) {
    const d = biggest.npmDownloads?.deltaPct;
    out.push(`${biggest.name.split(' / ')[0]} 下载量最大（本周 ${num(biggest.npmDownloads?.thisWeek)}），周环比 ${d != null ? (d > 0 ? '+' : '') + d + '%' : '持平'}`);
  }
  out.push(`本周共 ${perFw.filter((f) => f.vcount).length} 个框架有发布，整体聚焦 ${hot?.name?.split(' / ')[0] || '跨端'} 生态`);
  return out;
}

main().catch((e) => { console.error(e); process.exit(1); });
