# 策研工作台

通用案例分析与公共政策条件性推演平台。先建设研究工作台，再接入具体案例。

流程：资料与参考知识 → 案例分析 / 类型与图谱 → 主体及环境 → 模拟 → 报告、采访与追问。

- [架构与知识库边界](docs/ARCHITECTURE.md)
- [建设顺序](docs/BUILD.md)
- [部署说明](docs/DEPLOYMENT.md)
- [运行验收](docs/VERIFICATION.md)
- [合成验证材料](qa/general-policy-demo.md)

工作台无需口令，各浏览器通过签名会话获得独立研究空间。模型凭证仅在服务端 `.env` 配置。上传数据保存到 `backend/uploads`（线上使用持久目录），仅主动发布的快照供所有访客浏览。

本地已配置依赖的环境可运行 `./deploy/start-local.sh`，访问 http://127.0.0.1:3163/studio/ 。新安装采用 Python 3.11 与部署文件中的 CPU 依赖约束；前端先执行 `npm ci`。详情与生产方式见部署说明。

参考源码为 MiroFish 固定版本 7657031ac01184afe2cb220f5ee3545573b5e843；许可证沿用 [AGPL-3.0](LICENSE)。界面使用本项目品牌。
