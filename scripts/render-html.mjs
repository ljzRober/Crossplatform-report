#!/usr/bin/env node
/**
 * render-html.mjs
 * 生成「信息图式一图流」的 HTML 设计稿（深色主题、各框架更新日志为主体、趋势为辅）。
 * 产出：assets/weekly-infographic.html   —— 浏览器可直接看，也是 Playwright 出 PNG 的源。
 *
 * 用法：node scripts/render-html.mjs
 * 数据：data/releases-<date>.json + data/trends-<date>.json + config/frameworks.json
 */
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const CONFIG = join(ROOT, 'config', 'frameworks.json');
const DATA_DIR = join(ROOT, 'data');
const ASSETS = join(ROOT, 'assets');

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const ISO_WEEK = (d) => `${d.getUTCFullYear()}-W${String(Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7)).padStart(2, '0')}`;

async function latestFile(prefix) {
  const files = (await readdir(DATA_DIR)).filter((f) => f.startsWith(prefix)).sort().reverse();
  return files.length ? join(DATA_DIR, files[0]) : null;
}
const truncate = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

async function main() {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  await mkdir(ASSETS, { recursive: true });
  const frameMap = Object.fromEntries(config.frameworks.map((f) => [f.id, f]));

  const relFile = await latestFile('releases-');
  const trFile = await latestFile('trends-');
  if (!relFile || !trFile) { console.error('缺数据，请先跑 collect + trends'); process.exit(1); }
  const releases = JSON.parse(await readFile(relFile, 'utf8'));
  const trends = JSON.parse(await readFile(trFile, 'utf8'));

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
    perFw.push({ id: fw.id, name: fw.name, color: frameMap[fw.id]?.color || '#34d399', rels });
  }
  const hot = frameMap[hotId];
  const updatedFrames = perFw.filter((f) => f.rels.length).length;

  const dlFrameworks = trends.frameworks.filter((f) => f.npmDownloads);
  const biggest = dlFrameworks.reduce((a, b) => (b.npmDownloads?.thisWeek ?? 0) > (a.npmDownloads?.thisWeek ?? 0) ? b : a, { npmDownloads: { thisWeek: 0 } });
  const totalStars = trends.frameworks.reduce((s, f) => s + (f.stars?.stars ?? 0), 0);

  // ---- 各框架卡片（主体） ----
  const fwCards = perFw.map((f) => {
    const latestVer = f.rels[0] ? f.rels[0].tag.replace(/^v/, '') : (f.rels.length ? '' : '—');
    const rows = f.rels.map((r) => {
      const note = truncate(pickHighlight(r), 90);
      return `<div class="rel">
        <span class="tag" style="color:${f.color}">${esc(r.tag.replace(/^v/, ''))}${r.prerelease ? ' <em>pre</em>' : ''}</span>
        <span class="d">${esc(r.published || '')}</span>
        <span class="n">${esc(note)}</span>
      </div>`;
    }).join('');
    const body = f.rels.length ? rows : `<div class="rel no"><span class="n muted">本周无新版本发布</span></div>`;
    return `<section class="fw" style="--c:${f.color}">
      <div class="fw-head"><span class="dot"></span><h3>${esc(f.name.split(' / ')[0])}</h3><span class="ver">最新 ${esc(latestVer)}</span></div>
      ${body}
    </section>`;
  }).join('');

  // ---- 趋势：主图（最大框架近 8 周柱状）+ 周环比 ----
  const series = biggest.npmDownloads?.weekly || [];
  const recent = series.slice(-8);
  const maxV = Math.max(1, ...recent.map((r) => r.downloads));
  const bars = recent.map((r, i) => {
    const h = Math.round((r.downloads / maxV) * 120);
    const last = i === recent.length - 1;
    return `<div class="bar" style="height:${Math.max(6, h)}px"><span class="v">${(r.downloads / 10000).toFixed(0)}w</span><span class="l">${esc(r.label.slice(5))}</span></div>`;
  }).join('');

  const wwRows = dlFrameworks
    .map((f) => ({ name: f.name.split(' / ')[0], pct: f.npmDownloads?.deltaPct, thisWeek: f.npmDownloads?.thisWeek }))
    .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))
    .map((r) => {
      const up = (r.pct ?? 0) >= 0;
      return `<div class="ww"><span class="wf">${esc(r.name)}</span><span class="wv ${up ? 'up' : 'down'}">${up ? '+' : ''}${r.pct}%</span><span class="wl">${num(r.thisWeek)}</span></div>`;
    }).join('');

  const summary = `<div class="cards">
    <div class="card"><div class="k">本周发布版本</div><div class="v">${releaseCount}</div><div class="s">覆盖 ${updatedFrames} 个框架</div></div>
    <div class="card"><div class="k">最活跃框架</div><div class="v">${esc(hot?.name?.split(' / ')[0] || '—')}</div><div class="s">本周 ${hotCount} 个版本</div></div>
    <div class="card"><div class="k">下载量环比(最大)</div><div class="v ${(biggest.npmDownloads?.deltaPct ?? 0) < 0 ? 'down' : 'up'}">${biggest.npmDownloads?.deltaPct != null ? (biggest.npmDownloads.deltaPct > 0 ? '+' : '') + biggest.npmDownloads.deltaPct + '%' : '—'}</div><div class="s">${esc(biggest.name?.split(' / ')[0] || '')} 本周 vs 上周</div></div>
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
    .card .v{font-size:28px;font-weight:800;color:#4ade80}
    .card .v.up{color:#4ade80}.card .v.down{color:#f87171}
    .card .s{font-size:11px;color:#5c6b78;margin-top:6px}
    .sec{display:flex;align-items:baseline;gap:10px;margin:34px 0 18px}
    .sec .en{color:#34d399;font-size:12px;font-weight:700;letter-spacing:1px}
    .sec .cn{font-size:22px;font-weight:700}
    .sec .note{color:#8b98a5;font-size:12px;margin-left:auto}
    .panel{background:#10161d;border:1px solid #223041;border-radius:14px;padding:18px}
    .chart{display:flex;align-items:flex-end;gap:14px;height:170px;margin-top:10px}
    .bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:6px}
    .bar .b{width:100%;background:linear-gradient(180deg,#4ade80,#0a9e5c);border-radius:6px 6px 0 0}
    .bar .v{color:#8b98a5;font-size:10px}.bar .l{color:#5c6b78;font-size:10px;margin-top:4px}
    .ww{display:flex;align-items:center;gap:14px;padding:9px 4px;border-top:1px solid #16202b}
    .ww:first-child{border-top:0}
    .wf{width:130px;color:#e7edf3;font-size:13px}
    .wv{font-weight:800;font-size:14px;width:70px}.wv.up{color:#4ade80}.wv.down{color:#f87171}
    .wl{margin-left:auto;color:#8b98a5;font-size:13px;font-variant-numeric:tabular-nums}
    .fws{display:grid;grid-template-columns:1fr 1fr;gap:16px}
    .fw{--c:#34d399;background:#141c25;border:1px solid #223041;border-left:4px solid var(--c);border-radius:14px;padding:16px 18px}
    .fw-head{display:flex;align-items:center;gap:10px;margin-bottom:12px}
    .fw-head .dot{width:10px;height:10px;border-radius:50%;background:var(--c)}
    .fw-head h3{font-size:17px;font-weight:700;flex:1}
    .fw-head .ver{font-size:12px;color:#8b98a5}
    .rel{display:flex;gap:12px;align-items:baseline;padding:8px 0;border-top:1px solid #16202b;font-size:13px}
    .rel:first-child{border-top:0}
    .rel .tag{font-weight:700;white-space:nowrap}
    .rel .d{color:#8b98a5;font-size:12px;white-space:nowrap}
    .rel .n{color:#aeb9c4;flex:1}
    .rel .n.muted{color:#5c6b78}
    .rel em{font-style:normal;color:#fbbf24;font-size:10px;border:1px solid #fbbf24;border-radius:4px;padding:0 4px;margin-left:4px}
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

    <div class="sec"><span class="en">TREND</span><span class="cn">趋势 · 本周 vs 上周</span><span class="note">npm 周下载量（近 8 周）</span></div>
    <div class="panel">
      <div class="chart">${recent.map((r, i) => `<div class="bar" style="flex:1"><div class="b" style="height:${Math.max(6, Math.round((r.downloads / maxV) * 120))}px"></div><div class="v">${(r.downloads / 10000).toFixed(0)}w</div><div class="l">${esc(r.label.slice(5))}</div></div>`).join('')}</div>
      <div style="margin-top:14px;color:#8b98a5;font-size:12px">${esc(biggest.name?.split(' / ')[0] || '')} · 近 ${recent.length} 周下载量</div>
    </div>
    <div style="height:14px"></div>
    <div class="panel">${wwRows}</div>

    <div class="sec"><span class="en">CHANGELOG</span><span class="cn">本周更新日志</span><span class="note">各框架版本发布与亮点（主体）</span></div>
    <div class="fws">${fwCards}</div>

    <div class="callout"><h4>本期要点</h4><ul>${buildTldr({ perFw, biggest, hot }).map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>

    <footer><span>数据来源：GitHub Releases / npm downloads / GitHub Stars · 生成于 ${esc(date)}</span><span>第 ${esc(week)} 周</span></footer>
  </body></html>`;

  const out = join(ASSETS, 'weekly-infographic.html');
  await writeFile(out, html, 'utf8');
  console.log(`已写入 ${out}`);
}

function pickHighlight(r) {
  const first = (r.notes || '').split('\n').map((l) => l.trim()).find((l) => l && !/^[-#>*]|^\[!/.test(l));
  return first || r.name || r.tag;
}

function buildTldr({ perFw, biggest, hot }) {
  const out = [];
  if (hot) {
    const hf = perFw.find((f) => f.id === hot.id);
    out.push(`${hot.name.split(' / ')[0]} 本周发布 ${hf.rels.length} 个版本${hf.rels.some((r) => r.prerelease) ? '（含预发布）' : ''}`);
  }
  if (biggest.name) {
    const d = biggest.npmDownloads?.deltaPct;
    out.push(`${biggest.name.split(' / ')[0]} 下载量 ${d != null ? (d > 0 ? '+' : '') + d + '%' : '持平'}，本周 ${num(biggest.npmDownloads?.thisWeek)}`);
  }
  out.push(`本周共 ${perFw.filter((f) => f.rels.length).length} 个框架有更新，聚焦 ${hot?.name?.split(' / ')[0] || '跨端'} 生态`);
  return out;
}

main().catch((e) => { console.error(e); process.exit(1); });
