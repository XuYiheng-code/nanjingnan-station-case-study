# 南雍治道 · 南京南站案例研究与作品平台

**2026 中国智能社会治理公共政策案例分析大赛参赛作品**

> **从平台化到智能化：政企共创平台企业何以化解行政分割难题？——以南京南站跨区域公共交通枢纽为例**
> 行政边界没有改变，分散的服务事项与责任界面先被重新组织起来。

![南雍治道主站封面](docs/screenshots/cover.jpg)

新版主站以南京南站三维分层建筑模型为视觉主轴，沿 **碎片化 → 平台化 → 智能化** 三阶段演进，整合 **案例呈现、案例作品集、案例视频、策研平台、三维模型、决策情境、问答助手（小南）** 七大在线模块。

---

## 在线访问入口

| 模块 | 说明 | 线上地址 |
| --- | --- | --- |
| **线上主站** | 七大模块总览与交互式首页 | https://hubcoord.cn/ |
| **GitHub Pages** | 静态作品合集镜像首页 | https://xuyiheng-code.github.io/nanjingnan-station-case-study/ |
| **01 · 案例呈现** | 案例叙事、理论分析与交互图解 | https://hubcoord.cn/presentation.html |
| **02 · 案例作品集** | 教学设计、研究框架、图谱与推演 | https://hubcoord.cn/portfolio.html |
| **03 · 案例视频** | 1 分钟案例短片（内嵌中文字幕） | https://hubcoord.cn/film.html |
| **04 · 策研平台** | 材料登记、主体图谱与条件性政策推演 | https://hubcoord.cn/studio/ |
| **05 · 三维模型** | 枢纽空间剖切、行政区划与主体分工 | https://view.hubcoord.cn/app.html?view=work&module=model |
| **06 · 决策情境** | 三维现场观察、决策选择与课堂复盘 | https://view.hubcoord.cn/app.html?view=work&module=game |
| **07 · 问答助手 · 小南** | 基于案例材料的 RAG 检索与相关方模拟 | https://qaq.hubcoord.cn/assistant.html |

---

## 七大模块速览

### 01 · 案例呈现

![案例呈现](docs/screenshots/presentation.jpg)

沿着「碎片化—平台化—智能化」的线索阅读案例全文，结合调研实景、机制拆解与交互图解，呈现政企共创平台怎样重新组织服务事项及其制度边界。

### 02 · 案例作品集

![案例作品集](docs/screenshots/portfolio.jpg)

将教学设计、研究框架、知识图谱与政策推演收拢在同一份作品集中，连接课堂情境认知与公共管理案例库拓展。

### 03 · 案例视频

![案例视频](docs/screenshots/film.jpg)

1 分钟南京南站案例短片（1080P / 720P 双码率，内嵌中文字幕），凝练呈现「同一座车站，重新组织的服务」。

### 04 · 策研平台

![策研平台](docs/screenshots/studio.jpg)

「材料有出处，假设可修改，过程可追溯。」支持登记案例材料与参考知识、核对主体关系图谱、调整条件假设开展多主体政策推演。

### 05 · 三维模型

![三维模型](docs/screenshots/model.jpg)

基于公开建筑资料与现场调研重建的南京南站三维空间模型，支持旋转、剖切与分层查看（3F 高架候车、2F 铁路站台、1F 综合换乘、B1 地下停车、B2 地铁站台），直观呈现雨花台区、江宁区、秦淮区边界与多元主体分工。

### 06 · 决策情境

![决策情境](docs/screenshots/game.jpg)

在三维现场观察客流与服务环节，面对跨边界协作中的决策压力，按「观察现场 → 作出选择 → 回看过程」完成体验与复盘。

### 07 · 问答助手 · 小南

![问答助手](docs/screenshots/assistant.jpg)

基于已审阅案例材料的问答工作台，支持案例事实核对、机制分析与相关方立场模拟，每条回答均可回溯依据。

---

## 仓库目录结构

| 目录 | 内容 |
| --- | --- |
| `index.html` | GitHub Pages 作品合集主站入口（与 `hubcoord.cn` 2026-11-12 改版同步） |
| `00-提交说明/` | 创新作品说明表、提交包清单、复核材料 |
| `01-线上一致网页/` | 与 `hubcoord.cn` 一致的完整静态页面与资源（首页、案例呈现、作品集、60s 案例短片、3D 序列帧、问答页等） |
| `02-视频作品/` | 参赛案例片与导览短片的字幕、封面、关键帧 |
| `03-可运行源码/` | 全套核心工程源码（详见下表） |
| `04-设计与视觉资产/` | Logo、海报、设计系统与视觉素材 |
| `05-验证与截图/` | 网页验收截图、视频终审与复核记录 |
| `docs/screenshots/` | README 展示图组 |

### 核心可运行源码（`03-可运行源码/`）

| 工程目录 | 说明 | 技术栈 |
| --- | --- | --- |
| `01-南站协同官-智能体与离线演示/` | `hubcoord.cn` 主站后端、RAG 问答助手与协同实验服务 | Python / Flask / Gunicorn / Docker |
| `02-南京南站3D空间沙盘/` | `view.hubcoord.cn` 建筑校核三维模型与决策情境交互系统 | React / TypeScript / Three.js / Vite |
| `03-案例视频Remotion工程/` | 南京南站案例动画与视频合成工程 | React / Remotion |
| `04-策研工作台-policy-workbench/` | `hubcoord.cn/studio/` 通用案例分析与公共政策条件性推演平台 | Python / Vue / Vite / Docker |
| `05-主页改版工程-homepage-redesign/` | `hubcoord.cn` 2026-11-12 主页三维序列渲染、资源构建与验收脚本 | Python / Shell |

---

## 本地查看与运行

- **直接预览**：在本地启动静态服务（如 `python3 -m http.server 8080`）后访问 `index.html` 或 `01-线上一致网页/index.html`。
- **源码开发**：各子工程已移除 `node_modules/`、`.venv/`、构建产物与服务端运行数据；开发前请进入对应目录执行 `npm install` 或配置 Python 虚拟环境，并参考 `.env.example` 配置环境变量。

## 说明

- 超过 100 MB 的原始高清视频母带及服务端运行数据、密钥配置（`.env`）均不纳入 Git 仓库。
- 仓库内提交包、源码、Logo 与视觉素材受团队版权约束，团队外引用请先联系作者。
