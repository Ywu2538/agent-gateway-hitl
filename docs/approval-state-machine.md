# Agent 审批流四态状态机（Approval State Machine）

- `PLANNING` --(仅 L0 只读工具)--> `COMPLETED`（自动执行工具并输出总结）
- `PLANNING` --(遇到 L1/L2 高危工具)--> `AWAITING_APPROVAL`（落盘 Checkpoint 断点，冻结不执行工具）
- `AWAITING_APPROVAL` --(合法租户点击 approve 批准)--> `COMPLETED`（校验租户与一次性断点，从 Checkpoint 恢复执行高危工具并写审计日志）
- `AWAITING_APPROVAL` --(点击 reject 拒绝)--> `REJECTED`（记录拒绝原因，立即终止，零副作用）
- 任意重复提交已消费的 `checkpointId` -> 返回 `409 Conflict`（防重放双执行）
