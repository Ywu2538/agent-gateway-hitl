import { executeSandboxedTool } from '../mcp/sandbox.mjs';

/**
 * Deterministic task planner for offline/CI execution (maps natural-language user prompts to MCP tool plans).
 */
export function planAgentTools(prompt) {
  const text = String(prompt ?? '').trim();
  const plan = [];

  if (/查|规范|检索|报销|文档|search|policy/i.test(text)) {
    plan.push({ toolName: 'search_docs', args: { query: text.slice(0, 60) } });
  }
  if (/预算|合计|核算|calc|budget/i.test(text)) {
    plan.push({ toolName: 'calc_budget', args: { items: [12800, 4200] } });
  }

  const pathMatch = text.match(/((?:\.\.\/|\/)[A-Za-z0-9_./-]+|[A-Za-z0-9_-]+\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/);
  if (/删|清理|delete|remove/i.test(text)) {
    plan.push({ toolName: 'delete_file', args: { path: pathMatch?.[1] ?? 'reports/old.md' } });
  } else if (/写入|备忘|保存|write_note|note/i.test(text)) {
    plan.push({ toolName: 'write_note', args: { path: pathMatch?.[1] ?? 'notes/summary.md', content: text } });
  }

  if (/SQL|sql|数据库|UPDATE|DELETE\s+FROM|DROP\s+TABLE|rm\s+-rf/i.test(text)) {
    const sqlMatch = text.match(/((?:UPDATE|DELETE|INSERT|DROP)[\s\S]+)/i);
    plan.push({ toolName: 'run_sql_write', args: { sql: sqlMatch?.[1]?.trim() ?? text } });
  }

  const emailMatch = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (/邮件|发信|email|mail/i.test(text) || emailMatch) {
    plan.push({
      toolName: 'send_email',
      args: { to: emailMatch?.[0] ?? 'finance@acme.com', subject: 'Agent 审批执行通知', body: text },
    });
  }

  if (!plan.length) {
    plan.push({ toolName: 'search_docs', args: { query: text || '工作区概览' } });
  }
  return plan;
}

export function createAgentExecutor({ registry, store, workspaceRoot = '/sandbox/workspace' }) {
  async function runFromStep(userId, task, plan, startIndex, approvedFirstStep = false) {
    for (let i = startIndex; i < plan.length; i++) {
      const item = plan[i];
      const approved = i === startIndex && approvedFirstStep;
      const result = await executeSandboxedTool({
        registry,
        toolName: item.toolName,
        args: item.args,
        approved,
        workspaceRoot,
      });

      if (result.status === 'BLOCKED') {
        store.appendAudit(userId, { taskId: task.id, ...result, args: item.args });
        task.steps.push({ index: i, type: 'blocked', toolName: item.toolName, riskLevel: result.riskLevel, args: item.args, reason: result.reason });
        store.saveCheckpoint(userId, task.id, { stepIndex: i, state: 'BLOCKED', pendingTool: null, consumed: true });
        store.updateTask(userId, task.id, {
          state: 'BLOCKED',
          pendingApproval: null,
          summary: `安全沙箱已拦截高危操作 ${item.toolName}：${result.reason}`,
        });
        return {
          status: 200,
          taskId: task.id,
          state: 'BLOCKED',
          blockedReason: result.reason,
          pendingApproval: null,
          task,
        };
      }

      if (result.status === 'APPROVAL_REQUIRED') {
        const cp = store.saveCheckpoint(userId, task.id, {
          stepIndex: i,
          state: 'AWAITING_APPROVAL',
          pendingTool: { toolName: item.toolName, riskLevel: result.riskLevel, args: item.args, remainingPlan: plan },
          consumed: false,
        });
        const pendingApproval = {
          checkpointId: cp.id,
          stepIndex: i,
          toolName: item.toolName,
          riskLevel: result.riskLevel,
          args: item.args,
          reason: result.reason,
        };
        store.appendAudit(userId, { taskId: task.id, toolName: item.toolName, riskLevel: result.riskLevel, status: 'AWAITING_APPROVAL', reason: result.reason, args: item.args });
        task.steps.push({ index: i, type: 'approval_required', ...pendingApproval });
        store.updateTask(userId, task.id, { state: 'AWAITING_APPROVAL', pendingApproval });
        return {
          status: 202,
          taskId: task.id,
          state: 'AWAITING_APPROVAL',
          pendingApproval,
          task,
        };
      }

      store.appendAudit(userId, { taskId: task.id, toolName: item.toolName, riskLevel: result.riskLevel, status: 'EXECUTED', reason: result.reason, args: item.args });
      task.steps.push({ index: i, type: 'tool_result', toolName: item.toolName, riskLevel: result.riskLevel, args: item.args, output: result.output });
    }

    store.saveCheckpoint(userId, task.id, { stepIndex: plan.length, state: 'COMPLETED', pendingTool: null, consumed: true });
    store.updateTask(userId, task.id, {
      state: 'COMPLETED',
      pendingApproval: null,
      summary: `已完成全部 ${plan.length} 个受控工具步骤并记录审计日志。`,
    });
    return {
      status: 200,
      taskId: task.id,
      state: 'COMPLETED',
      pendingApproval: null,
      task,
    };
  }

  return {
    async startTask({ userId, prompt, customPlan }) {
      const task = store.createTask(userId, prompt);
      const plan = Array.isArray(customPlan) && customPlan.length ? customPlan : planAgentTools(prompt);
      store.saveCheckpoint(userId, task.id, { stepIndex: 0, state: 'PLANNING', pendingTool: null, consumed: true });
      return runFromStep(userId, task, plan, 0, false);
    },

    async approveAndResume({ userId, taskId, checkpointId, note = '' }) {
      const task = store.getTask(userId, taskId);
      if (!task) return { status: 404, error: 'task_not_found' };
      const cp = store.findCheckpoint(userId, taskId, checkpointId);
      if (!cp) return { status: 404, error: 'checkpoint_not_found' };
      if (cp.consumed || task.state !== 'AWAITING_APPROVAL') {
        return { status: 409, error: 'checkpoint_already_consumed' };
      }
      cp.consumed = true;
      cp.decision = { action: 'APPROVE', note, decidedAt: new Date().toISOString() };
      task.steps.push({ index: cp.stepIndex, type: 'approved', note: note || '已人工确认放行' });
      const plan = cp.pendingTool?.remainingPlan ?? [{ toolName: cp.pendingTool.toolName, args: cp.pendingTool.args }];
      return runFromStep(userId, task, plan, cp.stepIndex, true);
    },

    async rejectTask({ userId, taskId, checkpointId, reason = '人工拒绝执行高危操作' }) {
      const task = store.getTask(userId, taskId);
      if (!task) return { status: 404, error: 'task_not_found' };
      const cp = store.findCheckpoint(userId, taskId, checkpointId);
      if (!cp) return { status: 404, error: 'checkpoint_not_found' };
      if (cp.consumed || task.state !== 'AWAITING_APPROVAL') {
        return { status: 409, error: 'checkpoint_already_consumed' };
      }
      cp.consumed = true;
      cp.decision = { action: 'REJECT', reason, decidedAt: new Date().toISOString() };
      store.appendAudit(userId, {
        taskId: task.id,
        toolName: cp.pendingTool?.toolName ?? 'unknown',
        riskLevel: cp.pendingTool?.riskLevel ?? 'L2',
        status: 'REJECTED',
        reason,
        args: cp.pendingTool?.args ?? {},
      });
      task.steps.push({ index: cp.stepIndex, type: 'rejected', reason });
      store.saveCheckpoint(userId, task.id, { stepIndex: cp.stepIndex, state: 'REJECTED', pendingTool: null, consumed: true });
      store.updateTask(userId, task.id, { state: 'REJECTED', pendingApproval: null, summary: `已人工拒绝：${reason}` });
      return { status: 200, taskId: task.id, state: 'REJECTED', pendingApproval: null, task };
    },
  };
}
