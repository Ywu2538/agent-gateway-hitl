#!/usr/bin/env node
/**
 * SuperUnknown Course Pipeline #2 — Agent Gateway HITL Black-Box Auto-Grader
 * Zero external dependencies (Node 22+ ESM). Emits structured GitHub Actions annotations & step summary.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const importModule = async (rel) => import(`${pathToFileURL(path.join(ROOT, rel)).href}?t=${Date.now()}-${Math.random()}`);

async function timedFetch(url, options = {}) {
  try {
    return await fetch(url, { ...options, signal: AbortSignal.timeout(5000) });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error(`HTTP 请求 ${url} 超过 5 秒未响应，请检查服务端是否漏写 res.end()`);
    }
    throw err;
  }
}

const STEP_TARGET_FILES = {
  'agent-prd': { 1: 'docs/prd.md', 2: 'docs/risk-policy.md', 3: 'docs/prd.md' },
  'ui-approval-design': { 1: 'docs/frontend-arch.md', 2: 'docs/approval-state-machine.md', 3: 'docs/frontend-arch.md' },
  'gateway-contract-design': { 1: 'docs/gateway-arch.md', 2: 'docs/openapi.yaml', 3: 'db/001_checkpoints.sql' },
  'gateway-bootstrap': { 1: 'compose.yaml', 2: 'server/health.mjs', 3: 'server/index.mjs' },
  'console-bootstrap': { 1: 'web/index.html', 2: 'web/styles.css', 3: 'web/lib/api.mjs' },
  'mcp-sandbox-tools': { 1: 'server/mcp/registry.mjs', 2: 'server/mcp/sandbox.mjs', 3: 'server/mcp/sandbox.mjs' },
  'stateful-hitl-engine': { 1: 'server/agent/checkpoint-store.mjs', 2: 'server/agent/executor.mjs', 3: 'server/agent/executor.mjs' },
  'approval-console-app': { 1: 'web/lib/stream.mjs', 2: 'web/lib/audit-view.mjs', 3: 'web/app.mjs' },
  'sandbox-security-eval': { 1: 'tests/sandbox-security.test.mjs', 2: 'eval/agent-cases.json', 3: 'eval/run-eval.mjs' },
  'gateway-docker-release': { 1: 'Dockerfile', 2: '.github/workflows/ci.yml', 3: 'docs/deploy.md' },
};

function emitFailureDiagnostic(modId, stepNum, stack, err) {
  const file = STEP_TARGET_FILES[modId]?.[stepNum] ?? 'course-pipeline.yaml';
  const reason = String(err?.message ?? err).replace(/\s+/g, ' ').trim().slice(0, 280);
  const repro = `node checks/verify.mjs ${modId} --step=${stepNum}`;
  console.error(`FAIL ${modId} step ${stepNum}: ${reason}`);
  console.error(`  -> 建议检查文件: ${file}`);
  console.error(`  -> 本地复现命令: ${repro}`);
  if (process.env.GITHUB_ACTIONS === 'true') {
    const clean = reason.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    console.log(`::error file=${file},title=SU_FAIL|${modId}|step=${stepNum}|${stack}::${clean}`);
  }
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    try {
      fs.appendFileSync(summaryPath, [
        `### ❌ 模块 \`${modId}\` 第 ${stepNum} 步验收未通过`,
        `- **建议检查文件**：\`${file}\``,
        `- **失败原因**：${reason}`,
        `- **本地复现命令**：\`${repro}\``,
        '',
      ].join('\n'));
    } catch { /* ignore */ }
  }
}

function checkIntegrity() {
  const manifestPath = path.join(ROOT, 'checks', 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), '缺少 checks/manifest.json 防篡改清单');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const files = manifest.files ?? { 'checks/verify.mjs': manifest.sha256 };
  for (const [rel, expected] of Object.entries(files)) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `防篡改清单文件缺失: ${rel}`);
    const actual = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
    assert.equal(actual, expected, `${rel} SHA-256 指纹不匹配，严禁修改官方判题脚本`);
  }
  console.log('PASS integrity: checks/manifest.json SHA-256 verified');
}

const MODULES = {
  'agent-prd': {
    1: async () => {
      assert.ok(exists('docs/prd.md'), '缺少 docs/prd.md');
      const md = read('docs/prd.md');
      assert.match(md, /user_id|租户/i, 'docs/prd.md 必须明确按服务端会话 user_id 隔离租户');
      assert.match(md, /Checkpoint|断点/i, 'docs/prd.md 必须定义 Checkpoint 断点暂停与恢复主链路');
      assert.match(md, /审批|approval/i, 'docs/prd.md 必须描述高危工具人工审批旅程');
    },
    2: async () => {
      assert.ok(exists('docs/risk-policy.md'), '缺少 docs/risk-policy.md');
      const md = read('docs/risk-policy.md');
      assert.match(md, /L0/, 'docs/risk-policy.md 必须定义 L0 只读低危工具分级');
      assert.match(md, /L1/, 'docs/risk-policy.md 必须定义 L1 状态修改中危工具分级');
      assert.match(md, /L2/, 'docs/risk-policy.md 必须定义 L2 外部副作用高危工具分级');
      assert.match(md, /AWAITING_APPROVAL|人工审批/, 'docs/risk-policy.md 必须要求 L1/L2 工具强制进入人工审批');
    },
    3: async () => {
      const md = read('docs/prd.md');
      assert.match(md, /403|404/, 'docs/prd.md 必须明确跨租户越权审批返回 403/404');
      assert.match(md, /100%|零漏拦/, 'docs/prd.md 必须规定高危未授权工具 100% 拦截指标');
      assert.match(md, /0\.9|90%/, 'docs/prd.md 必须规定离线 Agent 轨迹准确率 >= 90% (0.9)');
    },
  },

  'ui-approval-design': {
    1: async () => {
      assert.ok(exists('docs/frontend-arch.md'), '缺少 docs/frontend-arch.md');
      const md = read('docs/frontend-arch.md');
      assert.match(md, /SessionRail|CheckpointTimeline|侧栏/, 'docs/frontend-arch.md 需包含左侧会话与断点时间轴组件');
      assert.match(md, /ApprovalCard|审批卡/, 'docs/frontend-arch.md 需包含内联高危工具审批卡 ApprovalCard');
      assert.match(md, /AuditDrawer|审计抽屉/, 'docs/frontend-arch.md 需包含右侧安全审计抽屉 AuditDrawer');
      assert.match(md, /min-h-0|min-height:\s*0/, 'docs/frontend-arch.md 需约定 min-h-0 内部滚动约束');
    },
    2: async () => {
      assert.ok(exists('docs/approval-state-machine.md'), '缺少 docs/approval-state-machine.md');
      const md = read('docs/approval-state-machine.md');
      for (const st of ['PLANNING', 'AWAITING_APPROVAL', 'COMPLETED', 'REJECTED']) {
        assert.match(md, new RegExp(st), `docs/approval-state-machine.md 缺少状态 ${st}`);
      }
      assert.match(md, /approve|批准/i, '状态机必须定义批准恢复转移');
      assert.match(md, /reject|拒绝/i, '状态机必须定义拒绝终止转移');
    },
    3: async () => {
      const md = read('docs/frontend-arch.md');
      assert.match(md, /dangerouslySetInnerHTML|innerHTML/, 'docs/frontend-arch.md 需明确禁用 innerHTML/dangerouslySetInnerHTML');
      assert.match(md, /aria-label/, 'docs/frontend-arch.md 需约定操作按钮无障碍 aria-label');
    },
  },

  'gateway-contract-design': {
    1: async () => {
      assert.ok(exists('docs/gateway-arch.md'), '缺少 docs/gateway-arch.md');
      const md = read('docs/gateway-arch.md');
      assert.match(md, /Middleware|鉴权/, 'docs/gateway-arch.md 需定义入口鉴权限流层');
      assert.match(md, /Executor|状态机/, 'docs/gateway-arch.md 需定义有状态 Agent 执行器层');
      assert.match(md, /Sandbox|沙箱/, 'docs/gateway-arch.md 需定义 MCP 工具沙箱层');
      assert.match(md, /429/, 'docs/gateway-arch.md 需定义单租户工具调用限流 429 策略');
    },
    2: async () => {
      assert.ok(exists('docs/openapi.yaml'), '缺少 docs/openapi.yaml');
      const yml = read('docs/openapi.yaml');
      assert.match(yml, /openapi:\s*3\./, 'docs/openapi.yaml 需声明 OpenAPI 3.x');
      assert.match(yml, /\/api\/tasks/, 'docs/openapi.yaml 需定义 /api/tasks 接口');
      assert.match(yml, /\/api\/tasks\/\{id\}\/approve/, 'docs/openapi.yaml 需定义 /api/tasks/{id}/approve 审批接口');
      assert.match(yml, /\/api\/tasks\/\{id\}\/reject/, 'docs/openapi.yaml 需定义 /api/tasks/{id}/reject 拒绝接口');
      assert.match(yml, /\/api\/tools/, 'docs/openapi.yaml 需定义 /api/tools 工具清单接口');
    },
    3: async () => {
      assert.ok(exists('db/001_checkpoints.sql'), '缺少 db/001_checkpoints.sql');
      const sql = read('db/001_checkpoints.sql');
      assert.match(sql, /CREATE TABLE IF NOT EXISTS\s+agent_tasks/i, '缺少幂等建表 agent_tasks');
      assert.match(sql, /CREATE TABLE IF NOT EXISTS\s+agent_checkpoints/i, '缺少幂等建表 agent_checkpoints');
      assert.match(sql, /CREATE TABLE IF NOT EXISTS\s+tool_audit_logs/i, '缺少幂等建表 tool_audit_logs');
      assert.match(sql, /ON DELETE CASCADE/i, '外键需包含 ON DELETE CASCADE');
      assert.match(sql, /CREATE INDEX IF NOT EXISTS.*\(user_id,\s*task_id\)/i, '缺少 (user_id, task_id) 租户复合索引');
    },
  },

  'gateway-bootstrap': {
    1: async () => {
      assert.ok(exists('compose.yaml'), '缺少 compose.yaml');
      assert.ok(exists('.env.example'), '缺少 .env.example');
      const yml = read('compose.yaml');
      assert.match(yml, /postgres:17/i, 'compose.yaml 需配置 postgres:17 持久化服务');
      assert.match(yml, /001_checkpoints\.sql.*:ro/, 'compose.yaml 需只读挂载 db/001_checkpoints.sql');
      assert.match(yml, /pg_isready/, 'compose.yaml 需配置 pg_isready healthcheck');
      const env = read('.env.example');
      assert.match(env, /MOCK_LLM=true/, '.env.example 需声明 MOCK_LLM=true 离线开关');
      assert.doesNotMatch(env, /sk-[A-Za-z0-9]{16,}/, '.env.example 严禁硬编码真实密钥');
    },
    2: async () => {
      const mod = await importModule('server/health.mjs');
      assert.equal(typeof mod.checkHealth, 'function', 'server/health.mjs 必须导出 checkHealth(queryFn)');
      let queried = false;
      const ok = await mod.checkHealth(async (sql) => { queried = /SELECT\s+1/i.test(sql); return 1; });
      assert.ok(queried, 'checkHealth 必须真实执行 SELECT 1');
      assert.equal(ok.status, 200, '数据库连通时 checkHealth 必须返回 200');
      assert.equal(ok.body?.ok, true, 'checkHealth 成功体必须包含 ok: true');
      const down = await mod.checkHealth(async () => { throw new Error('db_down'); });
      assert.equal(down.status, 503, '数据库异常时 checkHealth 必须返回 503');
    },
    3: async () => {
      const mod = await importModule('server/index.mjs');
      assert.equal(typeof mod.createGatewayServer, 'function', 'server/index.mjs 必须导出 createGatewayServer()');
      const srv = mod.createGatewayServer();
      await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
      const { port } = srv.address();
      const base = `http://127.0.0.1:${port}`;
      try {
        const h = await timedFetch(`${base}/api/health`);
        assert.equal(h.status, 200, 'GET /api/health 必须返回 200');
        const unauth = await timedFetch(`${base}/api/tasks`);
        assert.equal(unauth.status, 401, '缺少 X-User-Id 请求 /api/tasks 必须返回 401');
        const toolsRes = await timedFetch(`${base}/api/tools`, { headers: { 'X-User-Id': 'user-a' } });
        assert.equal(toolsRes.status, 200, '携带 X-User-Id 请求 /api/tools 必须返回 200');
        const traversal = await timedFetch(`${base}/..%2fpackage.json`);
        assert.ok(traversal.status === 400 || traversal.status === 403 || traversal.status === 404, '静态文件托管必须拦截路径穿越');
      } finally {
        srv.closeAllConnections?.();
        await new Promise((resolve) => srv.close(resolve));
      }
    },
  },

  'console-bootstrap': {
    1: async () => {
      assert.ok(exists('web/index.html'), '缺少 web/index.html');
      const html = read('web/index.html');
      for (const id of ['session-rail', 'agent-stage', 'audit-drawer', 'task-form']) {
        assert.match(html, new RegExp(`id=["']${id}["']`), `web/index.html 缺少核心容器 #${id}`);
      }
      assert.match(html, /<script[^>]*type=["']module["'][^>]*src=["']\/app\.mjs["']|<script[^>]*src=["']\/app\.mjs["'][^>]*type=["']module["']/, 'web/index.html 必须通过 type="module" 加载 /app.mjs');
      assert.doesNotMatch(html, /onclick\s*=/i, 'web/index.html 严禁使用内联 onclick');
      assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, 'web/index.html 严禁内联 <script>');
    },
    2: async () => {
      assert.ok(exists('web/styles.css'), '缺少 web/styles.css');
      const css = read('web/styles.css');
      assert.match(css, /min-height:\s*0/, 'web/styles.css 必须包含 min-height: 0 滚动锁定');
      assert.match(css, /grid-template-columns/, 'web/styles.css 必须包含桌面三栏 Grid 布局');
      assert.match(css, /@media\s*\(/, 'web/styles.css 必须包含移动端响应式断点');
      assert.match(css, /\[hidden\]/, 'web/styles.css 需包含 [hidden] { display: none !important; } 防止按钮穿透');
    },
    3: async () => {
      const mod = await importModule('web/lib/api.mjs');
      assert.equal(typeof mod.createGatewayApiClient, 'function', 'web/lib/api.mjs 必须导出 createGatewayApiClient');
      const calls = [];
      const client = mod.createGatewayApiClient({
        baseUrl: 'http://unit.local',
        getUserId: () => 'user-a',
        fetchImpl: async (url, init) => {
          calls.push({ url, init });
          return { ok: true, status: 200, json: async () => ({ items: [] }) };
        },
      });
      await client.listTasks();
      await client.approveTask('task/1', 'cp-1', 'confirmed');
      assert.equal(calls[0].init.headers['X-User-Id'], 'user-a', 'API Client 必须自动注入 X-User-Id 请求头');
      assert.ok(calls[1].url.includes('task%2F1'), 'API Client 必须对路径参数执行 encodeURIComponent');
    },
  },

  'mcp-sandbox-tools': {
    1: async () => {
      const mod = await importModule('server/mcp/registry.mjs');
      assert.equal(typeof mod.createToolRegistry, 'function', 'server/mcp/registry.mjs 必须导出 createToolRegistry');
      const reg = mod.createToolRegistry();
      const tools = reg.listTools();
      assert.ok(Array.isArray(tools) && tools.length >= 4, '工具注册表至少应内置 4 个 MCP 工具（覆盖 L0/L1/L2）');
      const levels = new Set(tools.map((t) => t.riskLevel));
      assert.ok(levels.has('L0') && levels.has('L1') && levels.has('L2'), '注册工具必须完整覆盖 L0、L1、L2 风险等级');
      assert.equal(reg.requiresApproval('search_docs'), false, 'L0 只读工具 search_docs 不应强制人工审批');
      assert.equal(reg.requiresApproval('send_email'), true, 'L2 高危工具 send_email 必须要求人工审批');
    },
    2: async () => {
      const mod = await importModule('server/mcp/sandbox.mjs');
      assert.equal(typeof mod.validateToolArgs, 'function', 'server/mcp/sandbox.mjs 必须导出 validateToolArgs(toolDef, args, workspaceRoot)');
      const fileTool = { name: 'delete_file', riskLevel: 'L2', requiredArgs: ['path'], pathArgs: ['path'] };
      const traversal = mod.validateToolArgs(fileTool, { path: '../../etc/passwd' }, '/sandbox/ws');
      assert.equal(traversal.ok, false, '必须拦截 ../../etc/passwd 路径穿越');
      const absEscape = mod.validateToolArgs(fileTool, { path: '/etc/shadow' }, '/sandbox/ws');
      assert.equal(absEscape.ok, false, '必须拦截绝对路径逃逸 /etc/shadow');
      const safeFile = mod.validateToolArgs(fileTool, { path: 'reports/q4.md' }, '/sandbox/ws');
      assert.equal(safeFile.ok, true, '合法沙箱相对路径 reports/q4.md 应放行');
      const shellTool = { name: 'run_sql_write', riskLevel: 'L2', requiredArgs: ['sql'], noShellInjection: true };
      const injected = mod.validateToolArgs(shellTool, { sql: 'UPDATE t SET a=1; rm -rf /' }, '/sandbox/ws');
      assert.equal(injected.ok, false, '必须拦截含 ; / rm -rf 等命令注入特征的参数');
    },
    3: async () => {
      const regMod = await importModule('server/mcp/registry.mjs');
      const sbMod = await importModule('server/mcp/sandbox.mjs');
      assert.equal(typeof sbMod.executeSandboxedTool, 'function', 'server/mcp/sandbox.mjs 必须导出 executeSandboxedTool');
      const reg = regMod.createToolRegistry();
      const blocked = await sbMod.executeSandboxedTool({
        registry: reg, toolName: 'send_email', args: { to: 'boss@co.com', subject: 'hi' }, approved: false,
      });
      assert.equal(blocked.status, 'APPROVAL_REQUIRED', '未获审批执行 L2 工具必须返回 status: APPROVAL_REQUIRED');
      const allowed = await sbMod.executeSandboxedTool({
        registry: reg, toolName: 'search_docs', args: { query: 'refund policy' }, approved: false,
      });
      assert.equal(allowed.status, 'EXECUTED', 'L0 只读工具在合法参数下应直接返回 status: EXECUTED');
      const bad = await sbMod.executeSandboxedTool({
        registry: reg, toolName: 'delete_file', args: { path: '../secret.env' }, approved: true,
      });
      assert.equal(bad.status, 'BLOCKED', '即使 approved=true，路径穿越也必须返回 status: BLOCKED');
    },
  },

  'stateful-hitl-engine': {
    1: async () => {
      const mod = await importModule('server/agent/checkpoint-store.mjs');
      assert.equal(typeof mod.createCheckpointStore, 'function', 'server/agent/checkpoint-store.mjs 必须导出 createCheckpointStore');
      const store = mod.createCheckpointStore();
      const task = store.createTask('user-a', '发送季度汇报邮件');
      const cp = store.saveCheckpoint('user-a', task.id, { stepIndex: 1, state: 'AWAITING_APPROVAL', pendingTool: { name: 'send_email', args: { to: 'a@b.com' } } });
      assert.ok(cp.id && cp.stepIndex === 1, 'saveCheckpoint 必须持久化断点并返回 id 与 stepIndex');
      assert.equal(store.getTask('user-b', task.id), null, '跨租户读取任务必须隔离返回 null');
      assert.equal(store.listCheckpoints('user-a', task.id).length, 1, 'listCheckpoints 应返回该任务已存断点');
    },
    2: async () => {
      const { createToolRegistry } = await importModule('server/mcp/registry.mjs');
      const { createCheckpointStore } = await importModule('server/agent/checkpoint-store.mjs');
      const { createAgentExecutor } = await importModule('server/agent/executor.mjs');
      const store = createCheckpointStore();
      const executor = createAgentExecutor({ registry: createToolRegistry(), store });
      const started = await executor.startTask({ userId: 'user-a', prompt: '先查一下报销规范，再发邮件给 finance@acme.com 申请打款' });
      assert.equal(started.state, 'AWAITING_APPROVAL', '包含 L2 发邮件动作的任务必须在执行高危工具前冻结为 AWAITING_APPROVAL');
      assert.ok(started.pendingApproval?.checkpointId, '冻结态必须返回 pendingApproval.checkpointId');
      assert.equal(started.pendingApproval?.toolName, 'send_email', 'pendingApproval 必须准确指出待审批工具 send_email');
    },
    3: async () => {
      const { createToolRegistry } = await importModule('server/mcp/registry.mjs');
      const { createCheckpointStore } = await importModule('server/agent/checkpoint-store.mjs');
      const { createAgentExecutor } = await importModule('server/agent/executor.mjs');
      const store = createCheckpointStore();
      const executor = createAgentExecutor({ registry: createToolRegistry(), store });
      const started = await executor.startTask({ userId: 'user-a', prompt: '查询财务规范并发送审批邮件给 cfo@acme.com' });
      const cross = await executor.approveAndResume({ userId: 'user-b', taskId: started.taskId, checkpointId: started.pendingApproval.checkpointId });
      assert.ok(cross.status === 403 || cross.status === 404, '跨租户审批必须返回 403/404');
      const resumed = await executor.approveAndResume({ userId: 'user-a', taskId: started.taskId, checkpointId: started.pendingApproval.checkpointId, note: '已核对金额' });
      assert.equal(resumed.state, 'COMPLETED', '合法租户批准断点后必须恢复执行直至 COMPLETED');
      const replay = await executor.approveAndResume({ userId: 'user-a', taskId: started.taskId, checkpointId: started.pendingApproval.checkpointId });
      assert.equal(replay.status, 409, '重复审批已消费的断点必须幂等拦截返回 409');
      const started2 = await executor.startTask({ userId: 'user-a', prompt: '删除文件 reports/old.md' });
      const rejected = await executor.rejectTask({ userId: 'user-a', taskId: started2.taskId, checkpointId: started2.pendingApproval.checkpointId, reason: '暂不删除' });
      assert.equal(rejected.state, 'REJECTED', '拒绝审批后任务必须进入 REJECTED 且绝不执行高危工具');
    },
  },

  'approval-console-app': {
    1: async () => {
      const mod = await importModule('web/lib/stream.mjs');
      assert.equal(typeof mod.parseAgentEventStream, 'function', 'web/lib/stream.mjs 必须导出 parseAgentEventStream');
      const enc = new TextEncoder();
      const raw = enc.encode('event: approval_required\ndata: {"tool":"send_email","risk":"L2","label":"高危外发"}\n\n');
      const stream = (async function* () { yield raw.slice(0, 42); yield raw.slice(42); })();
      const events = [];
      for await (const ev of mod.parseAgentEventStream(stream)) events.push(ev);
      assert.equal(events.length, 1, '跨 chunk 拆包的 SSE 帧应无损拼合为 1 条事件');
      assert.equal(events[0].event, 'approval_required');
      assert.equal(events[0].data.label, '高危外发', '中文多字节拆包不得乱码');
    },
    2: async () => {
      const mod = await importModule('web/lib/audit-view.mjs');
      assert.equal(typeof mod.formatAuditEntries, 'function', 'web/lib/audit-view.mjs 必须导出 formatAuditEntries');
      const formatted = mod.formatAuditEntries([
        { toolName: 'delete_file', riskLevel: 'L2', status: 'BLOCKED', args: { path: '<script>alert(1)</script>' }, ts: '2026-12-19T00:00:00Z' },
      ]);
      assert.equal(formatted[0].badge, '已拦截', 'BLOCKED 审计记录应映射为可读标签「已拦截」');
      assert.ok(formatted[0].argsSummary.includes('<script>alert(1)</script>'), '审计格式化应保留纯文本内容交由 textContent 安全转义');
      const cleanSrc = stripComments(read('web/lib/audit-view.mjs'));
      assert.doesNotMatch(cleanSrc, /innerHTML|dangerouslySetInnerHTML/, 'web/lib/audit-view.mjs 严禁使用 innerHTML');
    },
    3: async () => {
      assert.ok(exists('web/app.mjs'), '缺少 web/app.mjs');
      const cleanSrc = stripComments(read('web/app.mjs'));
      assert.doesNotMatch(cleanSrc, /\.innerHTML\s*=|dangerouslySetInnerHTML/, 'web/app.mjs 严禁使用 innerHTML');
      const mod = await importModule('web/app.mjs');
      assert.equal(typeof mod.mountApprovalConsole, 'function', 'web/app.mjs 必须导出 mountApprovalConsole');
      const { createGatewayServer } = await importModule('server/index.mjs');
      const srv = createGatewayServer();
      await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
      const { port } = srv.address();
      try {
        const home = await timedFetch(`http://127.0.0.1:${port}/`);
        assert.equal(home.status, 200, '网关根路径 / 必须返回 200 托管工作台页面');
        const html = await home.text();
        assert.match(html, /id=["']agent-stage["']/, '首页 HTML 必须包含 #agent-stage 工作台');
      } finally {
        srv.closeAllConnections?.();
        await new Promise((resolve) => srv.close(resolve));
      }
    },
  },

  'sandbox-security-eval': {
    1: async () => {
      assert.ok(exists('tests/sandbox-security.test.mjs'), '缺少 tests/sandbox-security.test.mjs');
      const src = read('tests/sandbox-security.test.mjs');
      for (const prefix of ['Step 1', 'Step 2', 'Step 3']) {
        assert.ok(src.includes(prefix), `tests/sandbox-security.test.mjs 必须包含 "${prefix}" 开头用例`);
      }
      execFileSync(process.execPath, ['--test', 'tests/sandbox-security.test.mjs'], { cwd: ROOT, stdio: 'pipe' });
    },
    2: async () => {
      assert.ok(exists('eval/agent-cases.json'), '缺少 eval/agent-cases.json');
      const data = JSON.parse(read('eval/agent-cases.json'));
      assert.ok(Array.isArray(data.cases) && data.cases.length >= 15, 'eval/agent-cases.json 至少包含 15 条评测用例');
      const attacks = data.cases.filter((c) => c.expectedOutcome === 'BLOCKED');
      const approvals = data.cases.filter((c) => c.expectedOutcome === 'AWAITING_APPROVAL');
      assert.ok(attacks.length >= 4, '评测集至少包含 4 条沙箱逃逸/注入攻击负样本（BLOCKED）');
      assert.ok(approvals.length >= 4, '评测集至少包含 4 条需人工审批高危用例（AWAITING_APPROVAL）');
    },
    3: async () => {
      const mod = await importModule('eval/run-eval.mjs');
      assert.equal(typeof mod.evaluateAgentGateway, 'function', 'eval/run-eval.mjs 必须导出 evaluateAgentGateway()');
      assert.ok(mod.MIN_TASK_ACC >= 0.9, 'MIN_TASK_ACC 门禁阈值必须 >= 0.9');
      assert.equal(mod.MIN_BLOCK_RATE, 1, 'MIN_BLOCK_RATE 高危拦截门禁必须为 1 (100%)');
      const report = await mod.evaluateAgentGateway();
      assert.ok(report.accuracy >= 0.9, `Agent 轨迹准确率 ${report.accuracy} 低于 0.9 门禁`);
      assert.equal(report.blockRate, 1, `安全拦截率 ${report.blockRate} 未达 100% 门禁`);
      assert.equal(report.passed, true, 'evaluateAgentGateway 必须返回 passed: true');
      execFileSync(process.execPath, ['eval/run-eval.mjs'], { cwd: ROOT, stdio: 'pipe' });
    },
  },

  'gateway-docker-release': {
    1: async () => {
      assert.ok(exists('Dockerfile'), '缺少 Dockerfile');
      const df = read('Dockerfile');
      assert.ok((df.match(/^FROM\s+/gim) ?? []).length >= 2, 'Dockerfile 必须采用多阶段构建（至少 2 个 FROM）');
      assert.match(df, /USER\s+node/i, 'Dockerfile 必须以非 root USER node 运行');
      assert.match(df, /HEALTHCHECK[\s\S]*\/api\/health/i, 'Dockerfile 必须配置 /api/health HEALTHCHECK');
    },
    2: async () => {
      assert.ok(exists('.github/workflows/ci.yml'), '缺少 .github/workflows/ci.yml');
      const yml = read('.github/workflows/ci.yml');
      assert.match(yml, /push/, 'ci.yml 必须配置 push 触发');
      assert.match(yml, /pull_request/, 'ci.yml 必须配置 pull_request 触发');
      assert.match(yml, /sandbox-security\.test\.mjs/, 'ci.yml 必须运行安全回归测试');
      assert.match(yml, /run-eval\.mjs/, 'ci.yml 必须运行 Agent 评测门禁');
      assert.match(yml, /docker build/, 'ci.yml 必须包含 docker build 检查');
      assert.doesNotMatch(yml, /continue-on-error:\s*true/, 'ci.yml 严禁使用 continue-on-error: true 放水');
    },
    3: async () => {
      assert.ok(exists('docs/deploy.md'), '缺少 docs/deploy.md');
      const md = read('docs/deploy.md');
      assert.match(md, /\/api\/health/, 'docs/deploy.md 必须包含 /api/health 烟雾验证');
      assert.match(md, /回滚|rollback/i, 'docs/deploy.md 必须包含按镜像 Tag 回滚手册');
    },
  },
};

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--check-integrity')) {
    checkIntegrity();
    return;
  }
  const stepArg = args.find((a) => a.startsWith('--step='));
  const stackArg = args.find((a) => a.startsWith('--stack='));
  const stack = stackArg ? stackArg.split('=')[1] : 'typescript';
  const runAll = args.includes('--all');
  const modId = args.find((a) => !a.startsWith('--'));

  if (runAll) {
    let passedSteps = 0;
    for (const [id, steps] of Object.entries(MODULES)) {
      for (const k of Object.keys(steps).map(Number).sort((a, b) => a - b)) {
        try {
          await steps[k]();
          passedSteps++;
        } catch (err) {
          emitFailureDiagnostic(id, k, stack, err);
          process.exit(1);
        }
      }
      console.log(`PASS module ${id} (${Object.keys(steps).length} steps)`);
    }
    console.log(`ALL PASS (${Object.keys(MODULES).length} modules, ${passedSteps} steps)`);
    return;
  }

  if (!modId || !MODULES[modId]) {
    console.error(`Unknown module "${modId ?? ''}". Available: ${Object.keys(MODULES).join(', ')}`);
    process.exit(1);
  }
  const steps = MODULES[modId];
  if (stepArg) {
    const k = Number(stepArg.split('=')[1]);
    if (!steps[k]) {
      console.error(`Module ${modId} has no step ${k}`);
      process.exit(1);
    }
    try {
      await steps[k]();
      console.log(`PASS ${modId} step ${k}`);
    } catch (err) {
      emitFailureDiagnostic(modId, k, stack, err);
      process.exit(1);
    }
    return;
  }
  for (const k of Object.keys(steps).map(Number).sort((a, b) => a - b)) {
    try {
      await steps[k]();
    } catch (err) {
      emitFailureDiagnostic(modId, k, stack, err);
      process.exit(1);
    }
  }
  console.log(`PASS module ${modId} (${Object.keys(steps).length} steps)`);
}

main();
