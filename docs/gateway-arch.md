# Agent 网关四层分层架构

## 1. 四层单向依赖边界
```text
HTTP Router + Auth/RateLimit Middleware (强制 X-User-Id 鉴权，按 userId 限流超限返回 429)
  -> Stateful Agent Executor (PLANNING / AWAITING_APPROVAL / COMPLETED / REJECTED 编排与断点恢复)
  -> Pure MCP Tool Registry & Sandbox (L0/L1/L2 分级、路径穿越与注入拦截，零 I/O 纯函数校验)
  -> Tenant Checkpoint & Audit Store (强制 user_id + task_id 隔离持久化)
```

## 2. 限流与安全策略
- 按服务端认证的 `userId` 对 `/api/tasks` 限流 20 req/min、对审批接口限流 30 req/min，超限返回 HTTP `429`。
- 严禁跨层反向依赖；任何工具在 `Executor` 调用前必须先通过 `Sandbox` 参数校验与风险分级门禁。
