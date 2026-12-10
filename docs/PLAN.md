# 核镜（UnderLens）— 研发实施路线、当前状态与交接文档（PLAN）

> **最后更新**：2026-12-10  
> **工程原则**：质量优先、不赶工舍弃质量；确定性裁决与 AI 交互严格解耦；业务逻辑（`src/core/`、`src/services/`、`src-tauri/`）与表现层（`src/components/`）解耦。

---

## 1. 当前状态速览（新窗口接手先看这里）

### 已完成并经用户确认
- **仓库与基线**：GitHub 仓库初始化完成（原始 9 份课程材料位于上级目录两个同级文件夹，严格只读）。
- **规则库脏数据清洗与双源融合**：[scripts/clean_rules.py](../scripts/clean_rules.py) 将 683 条原始规则清洗并融合《作业材料.xlsx》13 种疾病决策树，产出 677 条零冲突规则、13 棵疾病树、106 条同义词及 88 条审计记录（详见 [CHANGE_LOG.md](./CHANGE_LOG.md)）。
- **技术栈与模型接入拍板**：采用 **Tauri 2 + React 19 + TypeScript + Tailwind CSS v4 + Rust (`rusqlite` bundled SQLite + `reqwest`)**；模型接入做成**类 CC-Switch 多 Provider Profile 切换中心**（支持任意 OpenAI 兼容 `Base URL` / `API Key` / 对话与视觉模型名 / 自定义请求头 + 离线演示兜底开关）。
- **桌面端可启动**：修复 Windows Vite 监听 `src-tauri` 触发 `EBUSY` 报错后，`npm run tauri:dev` 已在用户本机成功打开桌面窗口。

### 已完成并经用户实机验收（2026-12-10）
- **Milestone 1–3 全业务闭环代码**：
  - 确定性核保引擎、混合对话状态机、Excel 10 列模板 & JSON 规则包热替换编解码、17+4 标准报告数据构造（36 项 Vitest 自动化单测与 1 项 Rust 数据库测试全绿）。
  - 客户端闭环（选品 → 混合对话 / 追问树快捷胶囊 / `pdfjs-dist` 体检 PDF 解析 → 必经确认卡 → 结论溯源 + 权威出处医学科普 + 资料清单与缺失影响 + 可附销售电子名片的咨询单导出）。
  - 核保后台 4 栏工作台（概览 / 规则库 / 左右双栏 AND+OR 无代码编辑器与实时条件自测沙箱 / Excel & JSON 热替换 / 产品管理 / 人工复核台与对话回放 / 1:1 对齐 17+4 字段的 A4 矢量打印 PDF 导出）。
- **已知视觉短板（用户已明确反馈）**：当前前端页面偏基础 Tailwind 模板风（“经典 AI 前端风格”），用户已决定**单开 UI/UX 设计专项（Milestone 3.5）统一重构视觉**。
- **人工改判条款**：核保员改判时可一并修改加费比例、除外部位与延期月数，报告签注保留系统原判（详见 [CHANGE_LOG.md](./CHANGE_LOG.md)）。

### 未开始（下一阶段待办）
- **Milestone 3.5（插入专项 · 优先项）**：对全站前后台做统一的 UI/UX 视觉与交互重塑（只改表现层 `src/components/` 与 `src/index.css`，保持 `src/core/`、`src/services/`、`src-tauri/` 零改动）。
- **Milestone 4**：接入用户提供的真实 API Key 实测多轮抽槽与官方 `体检报告.pdf` 多模态抽取准确率（目标 ≥ 90%）；端到端跑通 4 条黄金剧本；生成 4 大险种「标准体 + 非标体」PDF 报告样本；打通 Windows `.exe`（及可选 Android `.apk`）实机打包；补齐课程最终交付文档 `docs/REQUIREMENT.md` 与 `docs/DESIGN.md`。

---

## 2. 拍板技术栈与架构分层

| 层级 | 选型 | 选型理由与工程职责 |
| :--- | :--- | :--- |
| **桌面容器 & 原生能力** | **Tauri 2（2.12.1） + Rust** | 复用本机已验证的 Rust/MSVC/NSIS/补丁版 CLI；Windows `.exe` 轻量（~15MB），后续可平滑拓展 Android `.apk`。 |
| **前端应用层** | **React 19 + TypeScript + Vite 6 + Tailwind CSS v4** | 强类型保证前后端契约一致；`npm run dev` 浏览器热更新与桌面端一致。 |
| **本地持久化** | **Rust `rusqlite`（bundled 静态编译 SQLite）** | 原生免疫含中文课程路径，单文件零外部服务依赖；纯浏览器开发模式自动降级到 `localStorage` 兼容层。 |
| **确定性核心引擎** | **纯 TypeScript 领域层（`src/core/`）** | 集中承载 DSL 编解码、AND+OR 求值、同义词归一化、13 病交互树、混合对话状态机、Excel/JSON 编解码、后台统计筛选与 17+4 报告契约；Vitest 独立单测覆盖。 |
| **多模型接入（类 CC-Switch）** | **多 Provider Profile + Rust `reqwest` 无 CORS 代理** | 支持任意 OpenAI 兼容网关，按对话与视觉分离激活，支持一键 Ping 测速与离线兜底；密钥只存本地 SQLite，严禁写入源码或 Git。 |
| **体检报告解析** | **`pdfjs-dist`（全页文本层 + 前 4 页高清图）+ VLM/LLM** | 兼顾纯文本 LLM 与多模态 VLM；已离线打包 `pdf.worker.min.mjs`。 |
| **标准 PDF 报告导出** | **1:1 HTML/CSS 17+4 模板 + WebView2 矢量打印隔离 CSS** | 复刻 `核保结论报告模版.pdf`，中文字体清晰可选中，零字体包膨胀。 |

### SQLite 核心表（`src-tauri/src/db.rs`）
1. `products`：5 款原型产品（`LIFE-004`、`HEALTH-001`、`CI-001`、`ACC-001`、`LIFE-005`），支持后台 CRUD 与防癌险拓展。
2. `rules`：首次启动幂等灌入 `data/rules_cleaned.json`（677 条），支持 `and_clauses_json` + `or_clauses_json` 双组与原子热替换。
3. `disease_trees`：灌入 `data/disease_trees.json`（13 种疾病决策树、科普出处与资料清单）。
4. `sessions` & `messages`：预核保会话上下文快照与完整消息留痕。
5. `underwriting_cases`：对齐 17+4 报告字段、命中规则明细、未收录异常及人工复核状态/工单号/批注。
6. `ai_providers` & `app_settings`：多网关配置档案、当前激活的对话/视觉 Profile ID、离线兜底开关与默认销售电子名片。

---

## 3. 分阶段里程碑清单

### Milestone 1 · 工程脚手架 + SQLite 基座 + 确定性核保核心引擎（已完成）
- [x] Vite + React + TypeScript + Tailwind v4 + Vitest + Tauri 2（`src-tauri/`）工程骨架与图标。
- [x] Rust SQLite 6 张业务表 + 2 张配置表自动建表与幂等灌库、完整 CRUD IPC、无 CORS AI 代理与 Ping 测速。
- [x] `src/core/` 全部确定性引擎模块与 10 项核心单测（覆盖 677 条规则 DSL、脏数据回归与 4 条黄金剧本）。

### Milestone 2 · 类 CC-Switch 模型配置中心 + 客户端完整闭环（功能已完成，UI 待 M3.5 重构）
- [x] 顶层双端切换壳层与类 CC-Switch 多网关滑出配置中心（`ProviderSwitchDrawer.tsx`）。
- [x] 客户端完整链路：险种选品 → 混合对话（官方开场白、`AI 生成·仅供参考`、追问树快捷胶囊、`pdfjs-dist` PDF/图片体检报告解析）→ 核保要素确认卡 → 结论溯源、权威出处医学科普卡、核保资料清单与缺失影响、可附销售电子名片的咨询单导出。

### Milestone 3 · 核保后台完整闭环 + 标准 17+4 PDF 报告导出（功能已完成并通过实机验收，UI 待 M3.5 重构）
- [x] 逻辑抽离：`jsonRuleCodec.ts`、`adminHelpers.ts` 及 4 项后台单测。
- [x] 4 栏核保后台：`概览`、`规则库`（多维筛选、启停分页、Slide 33 左右双栏 AND/OR 编辑器 + 实时条件自测沙箱、Excel/JSON 热替换、重置基线）、`产品管理`、`核保结论管理`（对话回放、人工确认/改判/工单号）及 1:1 17+4 A4 矢量打印 PDF 预览导出。

### Milestone 3.5 · UI/UX 视觉体系专项重构（未开始）
- [ ] 在不改动 `src/core/` 与 `src/services/` 契约的前提下，统一重塑双端工作台视觉系统、排版层级、色彩秩序、信息密度与交互质感（17+4 打印公文报表维持官方白底黑灰排版不变）。

### Milestone 4 · 真 Key 实测、桌面打包与课程文档定稿（未开始）
- [ ] 接入用户提供的第三方 API Key，实测多轮抽槽与官方 `体检报告.pdf` 多模态抽取准确率（目标 ≥ 90%）并按实测微调 Prompt。
- [ ] 全链路跑通 4 条黄金验收剧本（含断网离线兜底），导出 4 大险种「标准体 + 非标体」PDF 报告样本。
- [ ] 执行 `npm run tauri:build` 实机验收 Windows `.exe` 安装包与矢量打印导出；视时间余量产出 Android `.apk`。
- [ ] 产出最终课程交付文档 `docs/REQUIREMENT.md` 与 `docs/DESIGN.md`。

---

## 4. 关键环境约定与踩过的坑

| 现象 | 根因 | 已落实解法 / 注意事项 |
| :--- | :--- | :--- |
| GitHub 推送报 `GH007`（private email） | 本机全局 git 邮箱为私有 Gmail 且账号开启隐私拦截 | 仅在本仓库本地设置 `user.email` 为官方 noreply 地址（`279788387+violetsnowl@users.noreply.github.com`），不动全局配置。 |
| `npm run tauri:dev` 报 `EBUSY: watch ... underlens_lib.dll` | Vite 默认递归监听项目目录，撞上 Cargo 编译写 DLL 的 Windows 独占锁 | 已在 [vite.config.ts](../vite.config.ts) 配置 `server.watch.ignored: ['**/src-tauri/**']`。 |
| 本机 `pnpm` 报错 `MODULE_NOT_FOUND` | C 盘全局 `pnpm.CMD` 指向失效缓存目录 | 本项目统一使用 **`npm`**（官方源慢时可加 `--registry=https://registry.npmmirror.com`）。 |
| `package.json` 的 `"tauri"` 含本机路径 | 遵循本机 `windows-tauri-packaging` 规范指向补丁版 CLI（`E:/devtools/tauri-cli-src/tauri-cli-2.12.1/target/release/cargo-tauri.exe`，规避 WinError 1314 符号链接限制） | 在本机直接跑 `npm run tauri:dev` / `npm run tauri:build` 即可；若换其他电脑开发，将该脚本改为 `tauri` 或装 `@tauri-apps/cli`。 |
| 他人体检报告被套用官方样本数据，或被读出报告科普段落里的病名 | 旧逻辑只凭文件名含“体检报告”等单一特征认定官方样本；本地兜底又用聊天抽取器读取报告全文 | 官方样本改为按内容识别（机构 + 5 项数值 + 3 项异常全部吻合）；其他报告的本地兜底只读带标签的客观数值，并提示异常项未识别。M4 实测抽取准确率时须先关闭离线兜底，否则远端失败会回落到官方真值。 |
| 打印报告多出空白页，或弹窗内容被截断、带上灰色遮罩 | 只用 `visibility: hidden` 隐藏其余页面时，它们仍占版面；弹窗的滚动区与固定定位也会截断内容 | 需要打印的内容统一加 `print-report-sheet` 类（样式见 [index.css](../src/index.css)），打印时只排该元素；M3.5 重构弹窗时须保留此类名。 |
| 规则表 R676–678 把吸烟/饮酒塞入疾病列 | 原始业务规则表上游结构遗留 | 状态机将 `是否吸烟` / `是否饮酒` 严格隔离在生活习惯槽位，严禁直接塞入 `diseases` 数组触发误拒。 |

---

## 5. 已知问题与风险清单

1. **视觉体验待重构**：现有 UI 为功能验证期基础 Tailwind 样式，用户已明确不满意，需在 Milestone 3.5 做彻底重设计。
2. **远端大模型尚未真 Key 实测**：目前仅跑通了本地确定性抽槽与官方爱康国宾体检单离线真值兜底；真实 LLM/VLM 的 JSON 稳定性、多模态识别精度及各家网关兼容性待 Milestone 4 填入用户 Key 后实测校准。
3. **前端构建包体积偏大**：`vite build` 主 JS 产物约 1.77 MB（含 `xlsx`、`pdfjs-dist` 与静态打包的 677 条规则 JSON），后续可在桌面端做按需分包/懒加载优化。
4. **出包未实测**：`npm run tauri:build` 打 Windows `.exe` 安装包尚未做实机验证（开发模式下的 PDF 打印已由用户实机验收）；E 盘当前余量约 43 GB，首次 release 编译 `src-tauri/target` 预计占用 3–5 GB。
5. **最终交付文档待写**：课程四件套中的 `docs/REQUIREMENT.md`、`docs/DESIGN.md` 与全险种「标体+非标体」PDF 样本尚未产出。
