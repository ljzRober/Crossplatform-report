# 前端跨端技术周报生成器

> 一行命令，产出「信息图式一图流 + Markdown 周报」。以一周内所有跨端框架的**更新日志**为主体，趋势与摘要为辅，趋势用**真实多周数据**并说明本周较上周变化。

<p align="left">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-34d399.svg" alt="MIT License"/></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18-34d399.svg" alt="Node >=18"/>
  <img src="https://img.shields.io/badge/type-module-34d399.svg" alt="ESM"/>
</p>

## 它能做什么

- **信息图式一图流**：深色主题的纵向长图（HTML → 可导出 PNG），一图看懂本周各跨端框架的新动态。（`weekly/<周>/<周>.html`）
- **Markdown 周报文档**：结构完整的周报正文。（`weekly/<周>/<周>.md`）
- **趋势**：各方案按自身口径衡量（npm 周下载量 / cargo 下载量 / Stars 关注度），给出「本周 vs 上周」周环比。
- **半自动**：脚本抓数据、出草稿，关键判断（中文更新内容）由你/AI 写入 `content/<周>.zh.json`。

覆盖框架：**Flutter · React Native · Kotlin/Compose Multiplatform · Tauri · Electron · uni-app · Taro**

## 框架简介（按类别）

**移动端为主（自绘 UI 跨端）**
- **Flutter**（Dart，Google）：自有渲染引擎（Impeller/Skia），跨 iOS/Android/桌面/Web，UI 一致性与性能出色。
- **React Native**（JS/React，Meta）：用原生组件渲染，移动端为主，正在迈向无桥（Bridgeless）架构。
- **Kotlin Multiplatform / Compose Multiplatform**（Kotlin，JetBrains）：Kotlin 共享业务逻辑，Compose 自绘 UI 跨 iOS/Android/桌面/Web。

**桌面 / Web 栈封装**
- **Tauri**（Rust 后端 + 系统 WebView）：用系统 WebView + Rust，体积小、内存低、更安全；桌面为主，正在推移动端。**按 cargo 下载量衡量使用**。
- **Electron**（Chromium + Node.js）：生态最大（VS Code、Slack、Discord），但包体积大、内存高；桌面为主。

**小程序 / 多端编译**
- **uni-app**（Vue 语法，DCloud）：一套代码**编译到小程序 / H5 / App(原生)**，国内生态活跃。
- **Taro**（React/Vue 语法，京东）：一套代码**编译到小程序 / H5 / RN**，适合多端一致开发。

> 前三个偏「移动端自绘 UI」，Tauri/Electron 偏「桌面 Web 栈」，uni-app/Taro 偏「小程序多端编译」——周报按此三类组织。

## 快速开始

```bash
# 一键生成：采集 → 趋势 → 一图流 HTML + PNG + 周报文档（默认就出 PNG，无需浏览器）
npm run build
# 等价于 node scripts/one-shot.mjs
# 产物写入 weekly/<周>/：<周>.html、<周>.png、<周>.md（每周一个文件夹，只三个文件）

# 可选：想要「HTML 最高保真」的 PNG（需 Playwright + Chromium，比 sharp 版更贴近设计稿）
npm i -D playwright && npx playwright install chromium
npm run render-png
```

默认 `npm run build` **自动用 sharp 生成 PNG**（无浏览器，源为 data/.svg 中间 SVG）；HTML 设计稿用于浏览器查看/打印，Playwright 是可选的更高保真 PNG 路径。

生成后（**按周归档**）：

| 产出 | 路径 | 说明 |
| --- | --- | --- |
| 一图流 HTML | `weekly/<周>/<周>.html` | 最高保真设计稿（每周一文件夹，仅 3 文件） |
| 一图流 PNG | `weekly/<周>/<周>.png` | 默认由 sharp 生成（无浏览器） |
| 周报文档 | `weekly/<周>/<周>.md` | Markdown 周报 |
| 预览入口 | `preview.html` | 浏览器预览（= 最新一周 `weekly/latest.html`） |
| 中文更新内容(输入) | `content/<周>.zh.json` | 人工/AI 每周填写 |

## 目录结构

```
├── config/
│   └── frameworks.json          # 各框架信息源（增删框架改这里）
├── scripts/
│   ├── collect.mjs              # GitHub Releases + npm 最新版本
│   ├── trends.mjs               # npm 近 N 天逐日下载（ISO 周聚合）+ stars → 周环比
│   ├── render-infographic.mjs   # 生成一图流 SVG（中间源，data/.svg）
│   ├── render-png-sharp.mjs     # SVG → PNG（sharp，无浏览器）
│   ├── render-html.mjs          # 生成信息图 HTML（最高保真设计稿）
│   ├── render-doc.mjs           # 渲染 Markdown 周报文档
│   ├── render-png.mjs           # （可选）Playwright 截图 HTML → PNG 长图
│   └── one-shot.mjs             # 一键主流程入口
├── content/                     # 输入：<周>.zh.json（各框架中文更新内容）
├── data/                        # 抓取数据 + data/.svg 中间 SVG（gitignore）
├── weekly/                      # ★ 输出：每周一个文件夹 <周>/，只存 <周>.md/.html/.png（gitignore）
│   └── latest.html              #   便捷预览（指向最新一周，gitignore）
└── preview.html                 # 浏览器预览一图流（= weekly/latest.html）
```

主流程只依赖 Node ≥18（自带 `fetch`）；`sharp`（无浏览器出 PNG）与 `playwright`（高保真 HTML→PNG）均为可选、按需安装。

## 一图流是怎么生成的

采用「**模板化 HTML/CSS + 数据注入（+ Playwright 整页截图）**」：

1. `render-html.mjs` 读取 `data/` 数据 + `content/<周>.zh.json` 中文内容，填充进深色主题 HTML 模板，生成 `weekly/<周>/<周>.html`；
2. `render-infographic.mjs` 生成中间 SVG 到 `data/.svg/<周>.svg`，`render-png-sharp.mjs` 用 sharp 转成 `weekly/<周>/<周>.png`（无浏览器）；
3. `render-doc.mjs` 生成 `weekly/<周>/<周>.md`；
4. （可选）`render-png.mjs` 用 Playwright 整页截图 HTML → `weekly/<周>/<周>.png`（最高保真）。

一图流结构：

- **顶部摘要条**：本周发布版本 / 最活跃框架 / 下载量最大框架 / 更新框架数
- **各跨端方案使用趋势（一个折线图）**：**按各方案自身口径**（npm 周下载量，指数归一首周=100）；Tauri 走 cargo、Flutter/KMP 走 Stars，见下方口径表
- **本周更新内容（主体，分版本、分类型、彩色）**：每个框架独立成块；框架下**每个版本一栏**，按「新增 / 修复 / 变更 / 破坏性」分类并用不同颜色标注（数据自动抓取 + 内容人工/AI 撰写于 `content/<周>.zh.json`）
- **本期要点** + 数据源页脚

> 流水线是**半自动**：`collect`/`trends` 自动抓数据，`render-html`/`render-doc` 从 `content/<周>.zh.json` 读取每框架的**中文更新描述**作为主体内容。你（或 AI）每周更新那份 `.zh.json` 即可；`npm run build` 会把每周产物归档进 `weekly/<周>/`。

> 调研结论：这类「一图流 / 一图读懂」信息图的主流做法是**模板化 HTML/CSS + 无头浏览器整页截图**（排版最接近设计稿、图表能力最强），其次才是程序化 SVG、ECharts 图表出图、在线设计工具（Canva/稿定/创客贴）、AI 生成等。本项目采用前者，并保留程序化 SVG 作为无浏览器环境的降级。

## 使用量口径（各方案怎么测）

各跨端方案**发行渠道不同**，必须按各自生态渠道测使用量，不能统一用 npm：

| 方案 | 发行渠道 | 使用量口径 | 数据源/API |
| --- | --- | --- | --- |
| Flutter | pub.dev / SDK | 社区关注度 | GitHub Stars（无公开 SDK 周下载 API） |
| React Native | npm | npm 周下载量 | `api.npmjs.org/downloads/range` |
| Kotlin Multiplatform | Maven / Gradle | 社区关注度 | GitHub Stars（无公开 Maven 周下载 API） |
| Tauri | crates.io（cargo） | cargo 下载量 | `crates.io/api/v1/crates` |
| Electron | npm | npm 周下载量 | `api.npmjs.org/downloads/range` |
| uni-app | npm | npm 周下载量 | `api.npmjs.org/downloads/range` |
| Taro | npm | npm 周下载量 | `api.npmjs.org/downloads/range` |

- 有公开「逐日/周」下载量 API 的（npm、crates.io）→ 用**真实下载量**，可画出多周趋势线。
- **Flutter、KMP 没有公开的空下载量 API**（pub.dev / Maven Central 都不提供 SDK/库的周下载计数），所以用 **GitHub Stars（社区关注度）+ 发行版本** 衡量，并在图中明确标注「关注度」而非「下载量」。
- 若改用官方采纳数据（JetBrains 年度 Kotlin 调研、Google Flutter 使用统计），替换 `scripts/trends.mjs` 中的数据源即可。

## 趋势数据说明

- npm `range` 接口近 70 天逐日下载量，按 **ISO 周**聚合，形成多周序列；趋势图用**指数归一（首周=100）**，让各方案相对走势在同一轴上可比。
- 计算**本周（最近 7 天）vs 上周（前 7 天）** 的环比，写入 `data/trends-<date>.json`。
- GitHub Stars 只能取当前值（无历史），只作关注度快照，**不做趋势线**。

## 配置

改 `config/frameworks.json` 增删框架（每项含 `githubRepo` / `npm` / `category` / `color`），脚本自动适配，无需改代码。

## 常见问题

- **环境时钟**：脚本用 `new Date()` 算「本周」与文件名，沙箱时钟不准会影响周窗口，请以真实日期核对。
- **GitHub 限流**：匿名每小时 60 次，本项目 7 框架约 14 次请求，够用；更快/更多请设 `GITHUB_TOKEN`。
- **npm 请求头**：npm registry 对 `Accept` 敏感（用 `npm/10.9.8 node` + `application/json`），改 `npmHeaders()` 时别回退成 GitHub 的 `application/vnd.github+json`（会 406）。
- **release notes**：长文会被截断、标题/引用符号被清洗，适合做草稿，重要信息请人工补全。

## 扩展

- **定时自动化**：用 GitHub Actions `schedule`（如每周一 `npm run build`）自动抓取。
- **文档站化**：把 `weekly/*.md` 交给 VitePress / mdBook 做归档检索。
- **改一图流样式**：直接调 `scripts/render-html.mjs` 里的 HTML/CSS。

## 许可

[MIT License](LICENSE) © 2026 ljzRober
