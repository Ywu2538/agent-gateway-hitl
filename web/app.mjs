import { createGatewayApiClient } from './lib/api.mjs';
import { formatAuditEntries } from './lib/audit-view.mjs';

function el(doc, tag, cls, text) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

export function mountApprovalConsole(doc = globalThis.document) {
  const tenantSelect = doc.getElementById('tenant-select');
  const taskListEl = doc.getElementById('task-list');
  const timelineEl = doc.getElementById('step-timeline');
  const auditListEl = doc.getElementById('audit-list');
  const auditCountEl = doc.getElementById('audit-count');
  const formEl = doc.getElementById('task-form');
  const inputEl = doc.getElementById('task-input');

  if (!taskListEl || !timelineEl || !auditListEl || !formEl) return null;

  const api = createGatewayApiClient({ getUserId: () => tenantSelect?.value ?? 'user-a' });
  let selectedTaskId = null;
  let tasks = [];

  function renderTasks() {
    taskListEl.replaceChildren();
    if (!tasks.length) {
      taskListEl.append(el(doc, 'div', 'card', '暂无任务，在下方输入指令或点左侧场景快捷试玩。'));
      return;
    }
    for (const task of tasks) {
      const card = el(doc, 'button', 'card btn-ghost');
      card.type = 'button';
      const head = el(doc, 'div', 'badge-row');
      head.append(el(doc, 'strong', '', task.id), el(doc, 'span', 'pill', task.state));
      card.append(head, el(doc, 'div', '', task.prompt));
      card.addEventListener('click', () => { selectedTaskId = task.id; renderTimeline(); });
      taskListEl.append(card);
    }
  }

  function renderTimeline() {
    timelineEl.replaceChildren();
    const task = tasks.find((t) => t.id === selectedTaskId) ?? tasks[0];
    if (!task) {
      timelineEl.append(el(doc, 'div', 'card', 'OpenClaw Mini 已就绪：L0 只读工具自动放行，L1/L2 高危工具自动冻结等待审批，路径穿越与命令注入零容忍拦截。'));
      return;
    }
    timelineEl.append(el(doc, 'div', 'card', `任务指令：${task.prompt}（当前状态：${task.state}）`));
    for (const step of task.steps ?? []) {
      if (step.type === 'approval_required') {
        const card = el(doc, 'div', 'card card-approval');
        card.append(
          el(doc, 'strong', '', `高危工具审批冻结 · ${step.toolName} (${step.riskLevel})`),
          el(doc, 'div', '', `参数审计：${JSON.stringify(step.args)}`),
          el(doc, 'div', '', `Checkpoint 断点：${step.checkpointId}`),
        );
        if (task.state === 'AWAITING_APPROVAL' && task.pendingApproval?.checkpointId === step.checkpointId) {
          const actions = el(doc, 'div', 'card-actions');
          const approveBtn = el(doc, 'button', 'btn-primary', '批准执行并恢复断点');
          approveBtn.type = 'button';
          approveBtn.setAttribute('aria-label', '批准执行高危工具');
          approveBtn.addEventListener('click', async () => {
            await api.approveTask(task.id, step.checkpointId, '控制台人工核准');
            await refresh();
          });
          const rejectBtn = el(doc, 'button', 'btn-danger', '拒绝执行');
          rejectBtn.type = 'button';
          rejectBtn.setAttribute('aria-label', '拒绝高危工具执行');
          rejectBtn.addEventListener('click', async () => {
            await api.rejectTask(task.id, step.checkpointId, '人工核对风险后拒绝');
            await refresh();
          });
          actions.append(approveBtn, rejectBtn);
          card.append(actions);
        }
        timelineEl.append(card);
      } else if (step.type === 'blocked') {
        const card = el(doc, 'div', 'card card-blocked');
        card.append(el(doc, 'strong', '', `沙箱已拦截 · ${step.toolName}`), el(doc, 'div', '', step.reason));
        timelineEl.append(card);
      } else if (step.type === 'tool_result') {
        const card = el(doc, 'div', 'card');
        card.append(
          el(doc, 'strong', '', `工具已执行 · ${step.toolName} (${step.riskLevel})`),
          el(doc, 'div', '', `输出：${JSON.stringify(step.output)}`),
        );
        timelineEl.append(card);
      } else {
        timelineEl.append(el(doc, 'div', 'card', `${step.type}: ${step.note ?? step.reason ?? ''}`));
      }
    }
    if (task.summary) timelineEl.append(el(doc, 'div', 'card', `结论：${task.summary}`));
  }

  function renderAudits(rawAudits) {
    const items = formatAuditEntries(rawAudits);
    if (auditCountEl) auditCountEl.textContent = `${items.length} 条`;
    auditListEl.replaceChildren();
    if (!items.length) {
      auditListEl.append(el(doc, 'div', 'card', '暂无审计记录'));
      return;
    }
    for (const item of items) {
      const card = el(doc, 'div', item.status === 'BLOCKED' ? 'card card-blocked' : 'card');
      const head = el(doc, 'div', 'badge-row');
      head.append(el(doc, 'strong', '', `${item.toolName} (${item.riskLevel})`), el(doc, 'span', 'pill', item.badge));
      card.append(head, el(doc, 'div', '', item.argsSummary));
      auditListEl.append(card);
    }
  }

  async function refresh() {
    const [tRes, aRes] = await Promise.all([api.listTasks(), api.listAudits()]);
    tasks = tRes.items ?? [];
    if (!selectedTaskId && tasks[0]) selectedTaskId = tasks[0].id;
    renderTasks();
    renderTimeline();
    renderAudits(aRes.items ?? []);
  }

  async function submitPrompt(prompt) {
    const clean = String(prompt ?? '').trim();
    if (!clean) return;
    const res = await api.startTask(clean);
    selectedTaskId = res.taskId;
    await refresh();
  }

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = inputEl.value;
    inputEl.value = '';
    await submitPrompt(text);
  });

  for (const btn of doc.querySelectorAll('.preset-btn')) {
    btn.addEventListener('click', () => submitPrompt(btn.getAttribute('data-prompt')));
  }

  tenantSelect?.addEventListener('change', () => { selectedTaskId = null; refresh(); });
  refresh().catch(() => {});
  return { refresh, submitPrompt };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  mountApprovalConsole(document);
}
