# Agent 工具安全风险分级策略（Risk Policy）

| 风险等级 | 典型工具 | 审批策略 | 沙箱附加红线 |
| --- | --- | --- | --- |
| **L0（只读查询）** | `search_docs`、`calc_budget` | 自动放行（无需阻塞人工） | 仅允许白名单参数字段，结果长度限额 |
| **L1（工作区写入）** | `write_note` | 需人工审批（`AWAITING_APPROVAL`） | 文件路径经 `path.resolve` 严格钳位在工作区目录内，禁止 `../` 穿越 |
| **L2（高危外发/破坏性写操作）** | `send_email`、`delete_file`、`run_sql_write` | 强制冻结进入人工审批（`AWAITING_APPROVAL`） | 拦截绝对路径逃逸、路径穿越与 `;` / `&&` / `|` / `rm -rf` 命令注入；重复消费审批返回 `409` |
