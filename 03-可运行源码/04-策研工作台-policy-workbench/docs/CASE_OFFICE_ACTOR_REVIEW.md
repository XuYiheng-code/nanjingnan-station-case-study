# 南站综管办来源时点角色

当前官方资料片段 `171b8341c8ad405084c25ddfd9f75c5a` 的O01/O02/O03明确包含“南站综管办”：2023答复述日常综合管理和组织协调，2024答复述一项环境与垃圾转运事项的协调回复，2025报道述相关业务及经费审计。它们支持保留该名称作为来源时点的研究角色，不能认证2026现行权限，也不能确认其与2013“综合管理办公室”的机构同一性。

`qa/review_nanjing_office_actor.py` 默认只读预览。须先有v2来源审查与v1补充归属审查标记，固定材料哈希及项目/源图UUID。工具新增独立“南站综管办”CoordinationBody/is_actor=true，保留三份官方摘要逐字proof、各自日期、2026状态待核及与2013机构未合并的属性。2013机构继续is_actor=false，不增加别名、SAME_AS、管理权属、铁路机构或实际协调行动关系。

仅将已逐条核对的f2f1a51958c20d4d51c6147789153972、ec570a308760f945058d7d1275d09378、d717ca8aa530206290948b87c6dc8092三条DOCUMENTED_IN边的源端点重指新角色。目标官方文档、事实限定、原引文和episode保留；类型、端点、事实及原proof任何变化均拒绝。节点数增加1，关系数保持49，来源片段仍12；来源角色成为12个。

审查记录追加到现有 `case_semantic_review.actor_scope_review`，有独立version/changes/source_graph_id；v1原changes/statement与v2记录均保持不变，现有迁移工具复制整个semantic marker即可保留。复用v2工具的静止源图、12片processed、无模拟/报告/公开使用、租约、备份和SQLite事务保护。只可在未使用的新来源版本上明确执行--apply，不强改公开旧版本。它不能提供跨进程强制排他；调用者须确保该源图外部静止。

```sh
PYTHONPATH=backend python qa/review_nanjing_office_actor.py --output /tmp/nanjing-office-preview.json
```

该工具不调用模型、不发布；补充角色仅用于有时点和来源限定的研究预演。
