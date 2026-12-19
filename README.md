# OpenClaw Mini · 带工具调用与人工审批的个人 AI Agent 网关

> SuperUnknown 项目实战课 #2（`agent-gateway-hitl`，对标 OpenClaw 300k+★ · LangGraph）

## 分支说明（极速 2 分支模型）
- `main`：全流程干净起点骨架（内置教学版 `AGENTS.md`、零依赖黑盒验收脚本 `checks/verify.mjs`、GitHub Actions & Gitee Go 双平台自动判题）。
- `solution`：官方完整全绿参考实现（运行 `npm start` 打开 `http://127.0.0.1:3000` 即可体验完整三栏 AI Agent 审批网关工作台）。

## 快速命令
```bash
# 运行单步黑盒自检
node checks/verify.mjs agent-prd --step=1

# 校验防篡改指纹
node checks/verify.mjs --check-integrity

# 运行完整参考成品（完成核心模块后）
npm start
```
