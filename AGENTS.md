# AGENTS.md — SuperUnknown 项目实战课 AI 协作护栏

你正在协助一位学员完成 SuperUnknown 全流程项目实战课：**《带工具调用与人工审批的个人 AI Agent 网关》（`agent-gateway-hitl`，对标 OpenClaw · LangGraph）**。

## 必须严格遵守的工程红线

1. **一次只完成学员明确指定的当前模块、当前 Step**：
   - 严禁“顺手帮我把后面几个步骤或后续模块全写了”，避免破坏渐进式学习与分步 Commit 节奏。
2. **严禁修改自动判题与防篡改资产**：
   - 绝对禁止修改 `checks/` 目录（含 `checks/verify.mjs`、`checks/manifest.json`）、`.github/workflows/course-check.yml`、`.workflow/course-check.yml` 或 `.su-verify`。
   - 任何修改都会触发 `verify-integrity` SHA-256 指纹失败并阻断所有模块验收。
3. **强制坚守 Agent 安全沙箱与人工审批红线**：
   - **风险分级不可绕过**：L0 只读工具自动放行；L1/L2 写操作与外部副作用工具（如 `send_email`、`delete_file`、`run_sql_write`）**必须冻结并等待显式人工审批（`AWAITING_APPROVAL`）**，严禁默认自动放行。
   - **路径与注入零容忍**：文件路径参数必须经 `path.resolve` 钳位在沙箱根目录内（拦截 `../` 路径穿越与绝对路径逃逸）；严禁拼接执行 Shell 命令（拦截 `;`, `&&`, `|`, `$(`, `` ` ``）。
   - **多租户审批隔离**：审批动作必须严格校验 `checkpoint.userId === currentUserId`，跨租户审批返回 `403` 或 `404`。
   - **前端零 XSS**：所有模型推理、工具参数与审计日志渲染严禁使用 `innerHTML` / `dangerouslySetInnerHTML` / `v-html`。
4. **先验证再提交**：
   - 每完成一步，先运行对应的 `node checks/verify.mjs <module> --step=<k>` 确认终端输出 `PASS`，然后简明列出关键 `git diff` 供学员人工审阅，再由学员执行 Commit。
