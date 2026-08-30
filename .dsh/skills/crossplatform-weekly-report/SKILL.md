---
name: crossplatform-weekly-report
description: |
  生成「前端跨端技术周报」（文档 + 一图流），内容为跨端框架的更新日志与趋势。
  覆盖 Flutter / React Native / Kotlin·Compose Multiplatform / Tauri·Electron / uni-app·Taro。
  当用户要「做/更新/生成/发布跨端技术周报」、或引用了本项目 scripts/ 与 config/frameworks.json 时，
  加载本 skill 按固定流程抓取数据、渲染 Markdown 周报与 Mermaid 一图流，并提示人工润色。
whenToUse: 需要产出或刷新前端跨端技术周报（更新日志 + 趋势），或在跨端项目里做技术沉淀。
---

# 前端跨端技术周报（文档 + 一图流）

本 skill 描述本仓库如何产出「前端跨端技术周报」：一份 Markdown 文档 + 一套 Mermaid「一图流」（生态思维导图 + 趋势折线图）。核心是**半自动**：脚本抓数据、出草稿，**人工负责判断与润色**，避免错误信息被直接发布。

## 0. 先确认边界

- 默认覆盖 7 个框架（见 `config/frameworks.json`）：Flutter、React Native、Kotlin/Compose Multiplatform、Tauri、Electron、uni-app、Taro。
- 若要增删范围，改 `config/frameworks.json`（每项含 `githubRepo`、`npm`、`category`），其余脚本自动适配，无需改代码。

## 1. 执行管道（按顺序跑脚本）

仓库只需 Node ≥18（自带 `fetch`），**无第三方依赖**，脚本只用 Node 内置模块：

```bash
# 抓取当前目录下各框架数据
node scripts/collect.mjs          # GitHub Releases + npm 最新版本 → data/releases-YYYY-MM-DD.json
node scripts/trends.mjs           # GitHub Stars + npm 周下载量 → data/trends-*.json + data/ts.json(时间序列)
node scripts/render-chart.mjs     # 生成一图流源文件 → assets/*.mmd
node scripts/render-doc.mjs       # 渲染 Markdown 周报 → weekly/<YYYY-Www>.md
```

> 在普通环境可用 `npm run build` 一键串联；**在沙箱环境**（子进程捕获端口受限）`build.mjs` 内部 `execFile` 会 EPERM，请逐条单独跑上面四个命令。

每步作用与产物：

| 步骤 | 产物 | 说明 |
| --- | --- | --- |
| `collect` | `data/releases-<date>.json` | 各框架本周 release 与 npm 最新版本 |
| `trends` | `data/trends-<date>.json`、`data/ts.json` | 快照 + 累积时间序列（每周多个采样点） |
| `render-chart` | `assets/mindmap.mmd`、`trend-stars.mmd`、`trend-downloads.mmd` | 一图流源文件 |
| `render-doc` | `weekly/<YYYY-Www>.md` | 周报文档（内嵌一图流） |

**每周只跑一次** `trends.mjs`，`data/ts.json` 就会自动加一个采样点，之后折线图随周次拉长。

## 2. 产出「一图流」的图

`render-chart.mjs` 生成三个 Mermaid 源文件：

- `assets/mindmap.mmd` —— 生态思维导图（`mindmap` 语法，按 `category` 分组）
- `assets/trend-stars.mmd` —— GitHub Stars 趋势（`xychart-beta`）
- `assets/trend-downloads.mmd` —— npm 周下载量趋势（仅含带 npm 包的框架，避免无 npm 框架被画成 0）

预览 / 转图三种方式：

1. **实时预览**：VSCode（Mermaid 插件）/ Typora / GitHub 都能渲染正文里的 ` ```mermaid ` 块。
2. **转成 SVG/PNG（真正的一张图）**：
   ```bash
   npm i -g @mermaid-js/mermaid-cli     # 需本机 chromium/puppeteer
   node scripts/render-chart.mjs --render
   ```
   （`mmdc` 会把每个 `.mmd` 输出为同名 `.svg`。）
3. 想要「设计感」成品，可把 `.mmd` 内容贴进 Excalidraw / Figma 排版。

## 3. 人工润色清单（半自动，硬性）

脚本输出的 `weekly/<YYYY-Www>.md` 是**草稿**，发布前务必人工校验：

- [ ] `## 本期速览 (TL;DR)`：挑重点、写人话，控制在 3–5 条。
- [ ] `## 观察与趋势解读`：结合本周 release 与数据，写 2–3 条趋势判断。
- [ ] `## 下周预告`：填关注点/预期里程碑。
- [ ] 核对 release notes：脚本会把较长正文截断到前 ~10 行，并清洗 Markdown 标题/引用符号；关键信息需人工补全。
- [ ] 校对版本号与日期（git 信息与官方 blog 一致）。

> 标题里的 `> 【人工】`/`> 下面是为 AI 生成的速度` 等占位提示，润色完成后删掉。

## 4. 数据源与注意事项

**信息源**：
- GitHub Releases：`https://api.github.com/repos/<repo>/releases`（每框架取最近 15 条，按 `--days` 过滤，默认最近 7 天）。
- npm 最新版本：`https://registry.npmjs.org/<pkg>/latest`。
- GitHub Stars：`https://api.github.com/repos/<repo>`。
- npm 周下载量：`https://api.npmjs.org/downloads/point/last-week/<pkg>`。

**常见坑**：
- **GitHub 限流**：匿名每小时 60 次；本仓库默认 7 框架，`collect`+`trends` 约 14 次请求，够用。想更快/更多就设 `GITHUB_TOKEN`。
- **npm 请求头**：npm registry 对 `Accept` 敏感。脚本已用 `Accept: application/json` + `User-Agent: npm/10.9.8 node`；改 `collect.mjs` / `trends.mjs` 的 `npmHeaders()` 时勿回退到 GitHub 的 `application/vnd.github+json`（会 406）。
- **环境时钟**：脚本用 `new Date()` 算「本周」与文件名，沙箱时钟不准会影响周窗口，请以真实日期核对。
- **下载量 `—`**：Flutter、KMP 不是 npm 包，趋势表显示 `—`，下载量图不画它们。

## 5. 输出位置

- 周报文档：`weekly/<YYYY-Www>.md`
- 一图流源文件：`assets/*.mmd`（渲染图：`assets/*.svg`）
- 原始数据：`data/`（gitignore）
- 配置：`config/frameworks.json`；结构模板：`weekly/template.md`；整体说明：`README.md`

## 6. 扩展方向（可选）

- **加框架**：`config/frameworks.json` 加一项即可。
- **定时自动化**：用 GitHub Actions `schedule`（如每周一 `npm run build`）自动抓取，再人工 review。
- **文档站化**：把 `weekly/*.md` 交给 VitePress / mdBook，做成可归档、可检索的站点。
