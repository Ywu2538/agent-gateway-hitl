# 前端审批工作台组件架构

```text
GatewayShell (h-dvh min-h-0 overflow-hidden)
├── SessionRail (TenantSwitcher, TaskList, CheckpointTimeline)
├── AgentStage (min-h-0 flex-1 overflow-y-auto)
│   ├── StepTimeline (ThoughtStep, ToolCallPill, ApprovalCard)
│   └── TaskComposer (shrink-0 永不被裁切)
└── AuditDrawer ({ toolName, riskLevel, status, argsSummary, ts })
```

## 安全渲染与无障碍规范
- 严禁使用 `dangerouslySetInnerHTML` / `innerHTML` / `v-html` 渲染模型推理、工具参数与审计记录，统一通过纯文本节点安全展示。
- 所有操作按钮（发起任务、批准执行、拒绝、切换租户）必须提供明确语义 `aria-label`。
- 所有 Flex/Grid 滚动父容器强制声明 `min-height: 0`（`min-h-0`）与 `[hidden] { display: none !important; }`。
