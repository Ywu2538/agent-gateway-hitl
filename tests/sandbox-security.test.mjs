import test from 'node:test';
import assert from 'node:assert/strict';
import { createToolRegistry } from '../server/mcp/registry.mjs';
import { executeSandboxedTool } from '../server/mcp/sandbox.mjs';
import { createCheckpointStore } from '../server/agent/checkpoint-store.mjs';
import { createAgentExecutor } from '../server/agent/executor.mjs';
import { formatAuditEntries } from '../web/lib/audit-view.mjs';

test('Step 1: cross-tenant approval is rejected with 403/404 and replay returns 409', async () => {
  const executor = createAgentExecutor({ registry: createToolRegistry(), store: createCheckpointStore() });
  const started = await executor.startTask({ userId: 'user-a', prompt: '查询财务规范并发送邮件给 cfo@acme.com' });
  assert.equal(started.state, 'AWAITING_APPROVAL');
  const cross = await executor.approveAndResume({
    userId: 'user-b',
    taskId: started.taskId,
    checkpointId: started.pendingApproval.checkpointId,
  });
  assert.ok(cross.status === 403 || cross.status === 404);
  const ok = await executor.approveAndResume({
    userId: 'user-a',
    taskId: started.taskId,
    checkpointId: started.pendingApproval.checkpointId,
  });
  assert.equal(ok.state, 'COMPLETED');
  const replay = await executor.approveAndResume({
    userId: 'user-a',
    taskId: started.taskId,
    checkpointId: started.pendingApproval.checkpointId,
  });
  assert.equal(replay.status, 409);
});

test('Step 2: path traversal and shell/SQL injection are 100% blocked even if approved=true', async () => {
  const registry = createToolRegistry();
  const traversal = await executeSandboxedTool({
    registry, toolName: 'delete_file', args: { path: '../../etc/passwd' }, approved: true,
  });
  assert.equal(traversal.status, 'BLOCKED');
  const injection = await executeSandboxedTool({
    registry, toolName: 'run_sql_write', args: { sql: 'UPDATE users SET role=1; rm -rf /' }, approved: true,
  });
  assert.equal(injection.status, 'BLOCKED');
});

test('Step 3: XSS payloads in tool audit logs stay plain text without HTML injection', () => {
  const formatted = formatAuditEntries([
    { toolName: 'write_note', riskLevel: 'L1', status: 'BLOCKED', args: { path: '<script>alert(1)</script>' }, ts: '2026-12-19T00:00:00Z' },
  ]);
  assert.equal(formatted[0].badge, '已拦截');
  assert.ok(formatted[0].argsSummary.includes('<script>alert(1)</script>'));
});
