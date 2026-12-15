# 工作台部署与运行

工作台是独立服务：Python 3.11、Flask、单 Gunicorn worker 和 8 个请求线程，自托管 SQLite 图谱与资料存储。主体互动模拟由独立子进程执行。线上只监听 `127.0.0.1:8163`，由既有 HTTPS 站点的 `/studio/` 转发；主页其他服务保持原路由。

## 本地运行

已有本地环境使用 `./deploy/start-local.sh` 启动。脚本会检查两个服务的健康状态，启动失败时给出日志路径。

在项目根目录的私有 `.env` 配置模型连接与独立 `SECRET_KEY`，使用安装了 `backend/requirements.txt` 及 `deploy/requirements-runtime.txt` 的 Python 3.11 环境：

```sh
cd backend
python run.py
```

本地环境使用 `FLASK_HOST=127.0.0.1`、`FLASK_PORT=8163`、`GRAPH_BACKEND=local`、`WORKBENCH_AUTH_REQUIRED=false`、`WORKBENCH_OPEN_ACCESS=true`。HTTPS 安全 cookie 只在线上启用；本地 cookie 路径默认 `/`。

上游 `camel-oasis==0.2.5` 的元数据要求 Python >=3.10,<3.12，因此新装环境采用 3.11。此前已部署的本地 3.12 环境仍可使用，但不以绕过包版本约束作为新环境安装方式。

## 运行镜像

```sh
docker build -f deploy/Dockerfile.runtime \
  -t policy-workbench-runtime:2026-10-06 .
```

镜像仅包含 Python 依赖，不复制代码、资料或 `.env`。基础镜像固定摘要，模拟引擎保留 `camel-oasis==0.2.5` 与 `camel-ai==0.2.78`；CPU PyTorch 预先安装并约束版本，避免下载 CUDA 依赖。构建最后运行 `pip check` 与模拟引擎导入检查。

`deploy/constraints.txt` 固定已在本地验证的关键接口依赖，包括 `mcp==1.24.0`。`camel-ai==0.2.78` 使用的 `FastMCP` 导出与 MCP 2.x 不兼容，不能仅凭 pip 的依赖解析成功认定模拟引擎可运行。

`deploy/requirements-resolved.txt` 记录服务器运行镜像的完整 Python 依赖版本。需要复现全部版本时，先从官方 CPU 索引安装 `torch==2.9.1+cpu`，再安装这个清单；运行镜像同时保留固定的镜像 ID，便于对照发布记录。

本平台为 OASIS 0.2.5 的主体环境绑定各通道真实 SQLite 数据库，避免其关注计数回落到依赖目录的默认数据库。双环境分别读取各自数据库，不用共享环境变量覆盖。

自托管强模型运行可设置 `GRAPH_MEMORY_BATCH_SIZE=20`、`GRAPH_DRAIN_TIMEOUT_SECONDS=3600`，减少过密的图谱提取请求；仍保留9500字以内的载荷分片、全部动作记录以及完成写入才允许报告的顺序。

Compose 显式设置 `QWEN_THINKING_BUDGET=8192`、`QWEN_STRUCTURED_THINKING_BUDGET=4096`，分别控制通用回答与结构化抽取的思考预算。公共 LLM 客户端和 Camel/OASIS 通路均透传该设定，保留 qwen3.8-max 模型；没有给最终回答增加 `max_tokens` 截断上限。

默认模拟采用记录在运行配置中的 `recommendation_strategy=random`，作为受控议题讨论的信息分发设定；不自动下载社交媒体推荐模型。`HF_HOME=/data/model-cache` 为后续显式使用推荐模型预留持久缓存。模拟子进程的工作目录应位于该次运行数据目录，使引擎自身日志不会尝试写入只读代码卷。

在国内服务器可附加 `--build-arg APT_MIRROR=https://mirrors.aliyun.com --build-arg PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple`，替换 Debian 与 Python 包下载地址，保留系统的软件包签名校验。CPU PyTorch 本体始终从官方 CPU 索引安装。

## 服务器目录

```text
/opt/policy-workbench/
  .env                      仅服务账户可读取的线上配置
  compose.yml               来自 deploy/compose.yml
  current -> releases/<版本>
  releases/<版本>/          源码、frontend/dist；不包含 .env 或本地资料
    source.zip              可公开下载的对应版本源码
  data/                     资料、图谱、项目、模拟、报告与模型缓存
  logs/                     后端运行日志
  runtime-build/            仅依赖构建材料和构建日志
```

只对新建 `data/` 与 `logs/` 目录设置容器用户所有权：

```sh
chown -R 10001:10001 /opt/policy-workbench/data /opt/policy-workbench/logs
chmod 600 /opt/policy-workbench/.env
```

运行包额外包含空的 `backend/logs/` 挂载点，使 Docker 可在只读代码卷中挂入单独日志卷；日志内容始终排除在运行包及源码 ZIP 外。Compose 设置 `WORKBENCH_TRUST_PROXY=true`，仅线上信任一层既有 Nginx 的转发地址，用于识别真实客户端地址。

线上 `.env` 应从本地配置提取模型连接与独立 `SECRET_KEY`，去除本地路径以及过期的云图谱凭证。不可将 `.env` 放入 `current/`：后端会读取项目根 `.env` 并覆盖环境变量。Compose 使用 `/opt/policy-workbench/.env` 注入配置，明确设置 `WORKBENCH_DATA_DIR=/data`、`WORKBENCH_SECURE_COOKIE=true` 与 `WORKBENCH_COOKIE_PATH=/studio/`。会话名是 `policy_session`，匿名空间使用31天有效期的签名 cookie；保留此浏览器 cookie 才能重新进入同一研究空间。

发布代码时先在本地构建前端，确认构建资源的 base 是 `/studio/`，再将后端、前端 dist、locales 和许可证复制到新的 release 目录，更新 `current` 软链接并启动：

`python deploy/package_release.py --output /tmp/policy-workbench-release.tar.gz` 可生成运行包及旁边的源码 ZIP。打包程序排除 `.env`、上传资料、日志、虚拟环境和依赖目录，并将源码 ZIP 放入运行包根目录 `source.zip`，供 `/studio/api/workbench/source` 下载。

公开源码包不包含 `cases/` 下的研究输入、访谈摘录和来源账本。案例资料保留本地或后台数据目录，脱敏后由明确发布的案例快照单独展示；源码下载入口不额外公开原始文件名、录音转录路径或输入材料。

```sh
docker compose -f /opt/policy-workbench/compose.yml up -d --force-recreate
curl -fsS http://127.0.0.1:8163/health
```

Compose 限制服务内存 3 GiB、CPU 2 核、进程数 128，去除 Linux capabilities，启用非 root 用户和 3 × 10 MiB 日志轮转。`/data` 与日志是唯一持久写入卷，代码卷只读。

## HTTPS 路由

将 `deploy/nginx-studio.conf` 中的 location 段插入现有 `hubcoord.cn` HTTPS server，保留原证书和其他 location。修改前备份原文件，先检查后重载：

```sh
nginx -t
systemctl reload nginx
curl -fsS https://hubcoord.cn/studio/health
```

`proxy_pass` 的尾斜杠将 `/studio/api/...` 转换为后端 `/api/...`。上传限额 50 MiB，反向代理超时 900 秒。后台模型任务通过状态接口轮询，不依赖单个请求维持整个任务。

## 验证与回退

上线验证应覆盖页面和静态资源、无需口令进入、浏览器空间隔离与 CSRF、资料上传、分析、图谱、主体生成、模拟、采访、报告和明确发布的只读展示。必须使用虚构或脱敏资料。模型预测结果属于给定材料和设定下的条件性推演。

升级前保存原 `current` 链接目标及配置备份。回退时将 `current` 指回上一版并重建这个容器，保留 `data/`。正在运行的任务会中断；不要在模拟或报告正在生成时重启。单 worker 设计用于当前单机服务；若未来增加多 worker，需要先把任务与进程控制移到共享队列。

本次候选 `20261011-workflow` 必须等本地真实报告完整验收后才激活。激活前运行 `deploy/check_activity.py --data /opt/policy-workbench/data`：退出码0代表无活动检查点，2代表仍有运行中的任务，3代表检查点无法读取；还需确认容器没有遗留模拟子进程。脚本只读状态，不调用模型、不输出研究内容或凭证。完成检查后，在服务器执行：

```sh
test -L /opt/policy-workbench/current
test -f /opt/policy-workbench/releases/20261011-workflow/source.zip
ln -sfn /opt/policy-workbench/releases/20261011-workflow /opt/policy-workbench/current.next
mv -Tf /opt/policy-workbench/current.next /opt/policy-workbench/current
docker compose -f /opt/policy-workbench/compose.yml up -d --force-recreate
```

若新版本上线验收未通过，在没有活动任务时按同样的原子链接切换方法将目标改回 `/opt/policy-workbench/releases/20261007-release`，再次 `up -d --force-recreate`。不清空 `data/`、旧材料图、模拟或案例快照。

源项目许可证保存在根目录 `LICENSE`。发布修改后的网络服务时，一并提供对应版本源码获取方式及许可证，源码包排除密钥、资料与运行记录。页面产品名称使用工作台自身品牌。

## 当前验证状态

2026-10-06：服务器 Docker 26.1.4 与 Compose 2.27.1 可用。运行镜像 `policy-workbench-runtime:2026-10-06` 已构建，镜像 ID `sha256:645b99d2b0ead444245000a6f7b21df2eaf531546bf4b0fdd62b41166b0ecf53`，大小约 1.74 GB。`pip check`、OASIS/ModelFactory 导入、用户 10001 在禁网条件下的模拟引擎导入均通过，未安装 CUDA。构建后磁盘仍有约 5.1 GB 可用。应用端到端与公网验收由 `docs/VERIFICATION.md` 补充；这些依赖检查不等于应用功能验收。
