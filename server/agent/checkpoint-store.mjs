import crypto from 'node:crypto';

/**
 * Tenant-isolated in-memory Checkpoint & Audit Store (matches db/001_checkpoints.sql schema).
 */
export function createCheckpointStore() {
  const tasks = new Map();
  const checkpointsByTask = new Map();
  const auditsByUser = new Map();

  const uid = (prefix) => `${prefix}_${crypto.randomBytes(4).toString('hex')}`;

  return {
    createTask(userId, prompt) {
      const now = new Date().toISOString();
      const task = {
        id: uid('task'),
        userId: String(userId),
        prompt: String(prompt ?? '').trim(),
        state: 'PLANNING',
        steps: [],
        pendingApproval: null,
        summary: '',
        createdAt: now,
        updatedAt: now,
      };
      tasks.set(task.id, task);
      checkpointsByTask.set(task.id, []);
      return task;
    },

    getTask(userId, taskId) {
      const task = tasks.get(String(taskId));
      if (!task || task.userId !== String(userId)) return null;
      return task;
    },

    listTasks(userId) {
      return [...tasks.values()]
        .filter((t) => t.userId === String(userId))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    updateTask(userId, taskId, patch) {
      const task = this.getTask(userId, taskId);
      if (!task) return null;
      Object.assign(task, patch, { updatedAt: new Date().toISOString() });
      return task;
    },

    saveCheckpoint(userId, taskId, snapshot) {
      const task = this.getTask(userId, taskId);
      if (!task) return null;
      const cp = {
        id: uid('cp'),
        userId: String(userId),
        taskId: task.id,
        stepIndex: Number(snapshot.stepIndex ?? 0),
        state: String(snapshot.state ?? task.state),
        pendingTool: snapshot.pendingTool ?? null,
        consumed: Boolean(snapshot.consumed ?? false),
        decision: snapshot.decision ?? null,
        createdAt: new Date().toISOString(),
      };
      checkpointsByTask.get(task.id).push(cp);
      return cp;
    },

    listCheckpoints(userId, taskId) {
      const task = this.getTask(userId, taskId);
      if (!task) return [];
      return [...(checkpointsByTask.get(task.id) ?? [])];
    },

    findCheckpoint(userId, taskId, checkpointId) {
      const list = this.listCheckpoints(userId, taskId);
      return list.find((c) => c.id === String(checkpointId)) ?? null;
    },

    appendAudit(userId, entry) {
      const key = String(userId);
      if (!auditsByUser.has(key)) auditsByUser.set(key, []);
      const record = {
        id: uid('aud'),
        userId: key,
        taskId: entry.taskId ?? null,
        toolName: entry.toolName,
        riskLevel: entry.riskLevel ?? 'L0',
        status: entry.status,
        reason: entry.reason ?? '',
        args: entry.args ?? {},
        ts: new Date().toISOString(),
      };
      auditsByUser.get(key).unshift(record);
      return record;
    },

    listAudits(userId) {
      return [...(auditsByUser.get(String(userId)) ?? [])];
    },
  };
}
