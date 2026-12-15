# 可运行源码说明

本目录收录「南雍治道 · 南京南站案例研究」已部署至线上服务器的五套核心工程源码（已排除依赖目录、构建产物、服务端上传数据及 `.env` 密钥）：

1. **`01-南站协同官-智能体与离线演示/`**
   - 对应线上：`https://hubcoord.cn/` 与 `https://qaq.hubcoord.cn/assistant.html`
   - 包含 `nanjing-south-hubcoord` 后端服务（`app.py`、`storage.py`）、部署脚本、测试与离线演示包。

2. **`02-南京南站3D空间沙盘/`**
   - 对应线上：`https://view.hubcoord.cn/app.html?view=work&module=model` 与 `module=game`
   - React + TypeScript + Three.js + Vite 工程，含建筑校核三维模型、行政区划/主体分工图层与三维决策情境。

3. **`03-案例视频Remotion工程/`**
   - Remotion 视频工程，用于生成与调整南京南站案例动画。

4. **`04-策研工作台-policy-workbench/`**
   - 对应线上：`https://hubcoord.cn/studio/`
   - 通用案例分析与公共政策条件性推演平台（Python 后端 + Vue 前端 + Docker 部署配置）。

5. **`05-主页改版工程-homepage-redesign/`**
   - 对应线上：`https://hubcoord.cn/` 2026-11-12 改版主页
   - 包含三维序列帧渲染、素材预处理、打包与线上验收脚本。
