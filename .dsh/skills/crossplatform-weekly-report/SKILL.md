---
name: crossplatform-weekly-report
description: |
  生成「前端跨端技术周报」（信息图一图流 + Markdown 文档），内容为跨端框架的更新日志与趋势。
  覆盖 Flutter / React Native / Kotlin·Compose Multiplatform / Tauri·Electron / uni-app·Taro。
  当用户要「做/更新/生成/发布跨端技术周报」、或引用了本项目 scripts/ 与 config/frameworks.json 时，
  加载本 skill 按固定流程抓取数据、渲染周报并按周归档（weekly/<周>/），并提示人工润色。
whenToUse: 需要产出或刷新前端跨端技术周报（更新日志 + 趋势），或在跨端项目里做技术沉淀。
---

# 前端跨端技术周报（信息图 + 文档，按周归档）

本仓库是一个周报生成器：抓各跨端框架数据 → 生成一图流（HTML/PNG）+ Markdown 文档 → **按周归档到 `weekly/<周>/`**（每周一文件夹，只含 3 个文件：`<周>.md`、`<周>.html`、`<周>.png`）。核心是**半自动**：脚本抓数据出草稿，中文更新内容由人/AI 填 `content/<周>.zh.json`。

## 0. 边界与输入

- 覆盖 7 框架（`config/frameworks.json`）：Flutter / RN / KMP·Compose / Tauri / Electron / uni-app / Taro。
- **输入**：`content/<周>.zh.json`——每框架的**中文更新描述（分版本、分类型）**，由人/AI 每周撰写。
- 增删框架：改 `config/frameworks.json`，其余自动适配。

## 1. 一键生成（默认即出 PNG，无浏览器）

```bash
npm run build            # 等价于 node scripts/one-shot.mjs
```

`one-shot` 依次执行：`collect` → `trends` → `render-infographic`(中间 SVG→`data/.svg/`) → `render-png-sharp`(sharp 出 PNG) → `render-html` → `render-doc`。

产物（按周归档）：

| 产出 | 路径 |
| --- | --- |
| 一图流 HTML | `weekly/<周>/<周>.html` |
| 一图流 PNG | `weekly/<周>/<周>.png`（sharp，无浏览器） |
| 周报文档 | `weekly/<周>/<周>.md` |
| 预览入口 | `preview.html`（= `weekly/latest.html`） |

- 细分命令：`npm run collect` / `trends` / `render-infographic` / `render-png-sharp` / `render-html` / `render-doc`。
- 沙箱环境：`npm run build` 用 `stdio: inherit` 跑子进程，可逐条执行；若某步失败会打印 warn 继续。

## 2. 中途数据说明

- `collect.mjs`：GitHub Releases + npm 最新版本 → `data/releases-<date>.json`。
- `trends.mjs`：npm `range` 近 70 天逐日下载（ISO 周聚合）+ cargo(crates.io) + GitHub Stars → 周环比，写 `data/trends-<date>.json`。
- **使用量口径**：Tauri 走 cargo（crates.io）、RN/Electron/uni-app/Taro 走 npm、Flutter/KMP 无公开周下载 API → 用 GitHub Stars 关注度（在口径表里明确标注）。折线图用**指数归一（首周=100）**，只用「口径=npm」的方案，避免小量级方案贴底。
- 中文内容：从 `content/<周>.zh.json` 读取；每个框架每个版本一栏，按「新增/修复/变更/破坏性」分类并用不同颜色渲染。

## 3. 人工润色清单（硬性）

生成的 `weekly/<周>/<周>.md` 是草稿，发布前校验：

- [ ] `content/<周>.zh.json` 中文描述是否与本周 release 一致、有无遗漏版本。
- [ ] 版本号与日期与官方发布是否一致。
- [ ] «本期要点» 是否合理。

## 4. 常见问题

- **GitHub 限流**：匿名 60次/小时。`collect`/`trends` 失败时 stars/releases 会空；汇总计数已改为以 zh 内容为准，避免前后不一致。可设 `GITHUB_TOKEN`。
- **npm 请求头**：npm registry 对 `Accept` 敏感，用 `npm/10.9.8 node` + `application/json`（勿回退成 GitHub 的 `application/vnd.github+json`，会 406）。
- **环境时钟**：脚本用 `new Date()` 算周与日期，沙箱时钟不准会影响归档文件夹名，请以真实日期核对。
- **PNG**：默认 `render-png-sharp`（sharp，无需浏览器）。要高保真可用 `npm i -D playwright && npx playwright install chromium && npm run render-png`（Playwright 整页截图 HTML）。

## 5. 输出位置

- 周报文档：`weekly/<周>/<周>.md`
- 一图流：`weekly/<周>/<周>.html`、`weekly/<周>/<周>.png`
- 预览：`preview.html`；历史周报：`weekly/<周>/`
- 配置：`config/frameworks.json`；中文输入：`content/<周>.zh.json`；说明：`README.md`
