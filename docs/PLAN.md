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
- **Milestone 1–3 全业务闭环**（38 项 Vitest 单测与 1 项 Rust 数据库测试全绿）：
  - 确定性核保引擎、混合对话状态机、Excel 10 列模板 & JSON 规则包热替换编解码、17+4 标准报告数据构造。
  - 客户端闭环（选品 → 混合对话 / 追问树快捷胶囊 / 体检 PDF 解析 → 必经确认卡 → 结论溯源 + 医学科普 + 资料清单 → 可附销售电子名片的咨询单导出）。
  - 核保后台 4 栏工作台（概览 / 规则库 / 产品管理 / 人工复核台），桌面端 PDF 打印与重启后数据保留均已实机确认。
- **验收期间的修复与补充**：体检报告误判、对话单位与分级误读、Excel 重复导入、报告与咨询单打印、人工改判条款（逐项说明见 [CHANGE_LOG.md](./CHANGE_LOG.md)）。

### 已完成、待用户验收
- **自动判拒保或延期时不再带出不适用条款**：处理方式由用户拍板，已通过单测与网页版核对，桌面端尚未实机查看。验收方法：健康险客户 BMI 29 且甲状腺结节 TI-RADS 4 级，应为拒保，加费、除外、延期均为“-”，规则详情仍列出命中的加费规则。

### 做到一半
- 无。

### 下一步：Milestone 3.5（UI/UX 视觉重构，未开始）
用户对现有的基础 Tailwind 模板风明确不满意，已决定单开窗口做前端视觉专项。具体范围与注意事项见第 3 节 Milestone 3.5；其后进入 Milestone 4。

### 等用户拍板
- **M3.5 能否改 `src/App.tsx`**：顶栏、双端切换与整体布局写在该文件中，但原定范围只有 `src/components/` 与 `src/index.css`。建议只放开其界面部分（`return` 中的布局与样式），状态和数据处理函数不动。**用户尚未答复，动手前须先确认。**

### 用户已拍板的业务规则（2026-12-10）
| 规则 | 原因 |
| :--- | :--- |
| 核保员改判时可一并修改加费比例、除外部位与延期月数；不适用于所选结论的条款清为“-” | 避免报告出现“延期承保却仍加费 15%、延期月数为空”的矛盾 |
| 自动判拒保不附带任何条款，延期承保只附带延期月数；命中规则明细照常保留 | 同上；保留明细是为了结论可追溯 |

与上述规则配套的实现约定：只有“人工调整”可以偏离系统结论，改选“已确认”或“退回待复核”即恢复系统原判；系统原判显示在报告签注中；已留痕的历史案件不改写，重新保存复核后才按新规则更新。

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

### 提交与推送（沿用做法，用户未另行规定）
提交前跑完 [README](../README.md) 第三节的全部检查；目前在分支上开发，合并到 `main` 与推送 GitHub 前都先征得用户同意。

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
- [ ] 统一重塑双端工作台视觉系统、排版层级、色彩秩序、信息密度与交互质感。
- **范围**：只改表现层 `src/components/` 与 `src/index.css`；`src/core/`、`src/services/`、`src-tauri/` 零改动；`src/App.tsx` 待用户确认（见第 1 节）。
- **17+4 打印报表**维持官方白底黑灰排版，字段与格式不变。
- **组件内含业务流程，换样式时不要改动其逻辑**：`ClientWorkspace.tsx`（对话推进、体检报告处理、出结论与留痕）、`CaseReviewView.tsx`（复核状态与条款联动、保存校验与提示）、`RuleLibraryView.tsx`（导入匹配）。
- **须保留**：打印用的 `print-report-sheet`、`print-keep-together` 类名；确认卡、免责声明、`AI 生成·仅供参考` 微标与人工复核环节。
- **已知的显示瑕疵**：助手消息中的 Markdown 加粗未渲染，界面直接显示 `**` 符号。

### Milestone 4 · 真 Key 实测、桌面打包与课程文档定稿（未开始）
- [ ] 接入用户提供的第三方 API Key，实测多轮抽槽与官方 `体检报告.pdf` 多模态抽取准确率（目标 ≥ 90%）并按实测微调 Prompt。
- [ ] 全链路跑通 4 条黄金验收剧本（含断网离线兜底；剧本 D 若演示导入官方规则模板，须先改动文件中的数值，因其 3 条样例与库内 `UW-CC-666`～`668` 完全相同，原样导入看不出变化），导出 4 大险种「标准体 + 非标体」PDF 报告样本。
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
| 改了 Rust 命令后，桌面端保存时报错 | 前端会热更新，已打开的窗口却仍是旧的 Rust 程序，两边参数对不上 | 改动 `src-tauri/` 后须关闭窗口并重新运行 `npm run tauri:dev`；只改前端时按 `Ctrl+R` 即可。 |
| 启动时 1420 端口被占用 | Vite 固定使用 1420 端口（`strictPort`），已有的 `npm run dev` 或浏览器预览会占住它 | 先停掉占用该端口的预览或开发服务，再启动桌面端。 |
| Excel 导回后规则翻倍、加费累加 | 10 列模板不含规则编号 | 导入时按险种、条件、结论和名称匹配现有规则并沿用原编号（`reconcileImportedRules`），不要绕过它直接写库。 |
| 规则表 R676–678 把吸烟/饮酒塞入疾病列 | 原始业务规则表上游结构遗留 | 状态机将 `是否吸烟` / `是否饮酒` 严格隔离在生活习惯槽位，严禁直接塞入 `diseases` 数组触发误拒。 |

---

## 5. 已知问题与风险清单

1. **视觉体验待重构**：现有 UI 为功能验证期基础 Tailwind 样式，用户已明确不满意，需在 Milestone 3.5 做彻底重设计。
2. **远端大模型尚未真 Key 实测**：目前仅跑通了本地确定性抽槽与官方爱康国宾体检单离线真值兜底；真实 LLM/VLM 的 JSON 稳定性、多模态识别精度及各家网关兼容性待 Milestone 4 填入用户 Key 后实测校准。
3. **离线模式的识别范围有限**：
   - **体检报告**：除官方样本外，本地只读取 PDF 中带标签的身高、体重、BMI、血压和性别，异常结论须用户自行补充；图片与扫描件在未配置 Key 时无法读取。
   - **对话中的疾病**：规则库病名与常见叫法归入标准病名，其余病名按原话登记并转人工（逻辑见 [diseaseMentions.ts](../src/core/diseaseMentions.ts)，词表见 [diseaseVocabulary.ts](../src/core/diseaseVocabulary.ts)）。**仍可能漏识别**没有“炎、病、癌”等典型词尾的说法；近视、散光、失眠、痛经、早产、剖腹产等轻微或常见情况有意不识别，泛称的“做过手术”也不识别。演示时请在确认卡上核对。
   - **可能误记**：“我爸有糖尿病”会记到被保人名下（被保人也可能正是父亲，无法可靠区分），只有明说“家族史”才单独登记；含义不明的否定也会保留记录。均须在确认卡上删除。
   - **配置模型 Key 后**：本地识别结果仍会与模型结果合并，同一疾病可能以两种叫法各记一项（如“肺癌”与“除甲癌外的恶性肿瘤”），M4 实测时须关注。
   - **分级**：中文数字分级（“高血压二级”）与带字母或用“类”的结节分级（“TI-RADS 4a级”“4a类”）不识别，只留空、不会误记。其中 4a 正处于拒保线上，M4 接入真 Key 后须重点测试。
4. **前端构建包体积偏大**：`vite build` 主 JS 产物约 1.78 MB（含 `xlsx`、`pdfjs-dist` 与静态打包的 677 条规则 JSON），后续可在桌面端做按需分包/懒加载优化。
5. **出包未实测**：`npm run tauri:build` 打 Windows `.exe` 安装包尚未做实机验证（开发模式下的 PDF 打印已由用户实机验收）；E 盘当前余量约 43 GB，首次 release 编译 `src-tauri/target` 预计占用 3–5 GB。
6. **最终交付文档待写**：课程四件套中的 `docs/REQUIREMENT.md`、`docs/DESIGN.md` 与全险种「标体+非标体」PDF 样本尚未产出。
