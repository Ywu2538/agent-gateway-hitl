const STATUS_LABELS = {
  EXECUTED: '已执行',
  AWAITING_APPROVAL: '待人工审批',
  BLOCKED: '已拦截',
  REJECTED: '已拒绝',
};

export function formatAuditEntries(entries = []) {
  return entries.map((entry) => ({
    toolName: String(entry.toolName ?? 'unknown'),
    riskLevel: String(entry.riskLevel ?? 'L0'),
    status: String(entry.status ?? 'UNKNOWN'),
    badge: STATUS_LABELS[entry.status] ?? String(entry.status ?? ''),
    reason: String(entry.reason ?? ''),
    argsSummary: JSON.stringify(entry.args ?? {}),
    ts: String(entry.ts ?? ''),
  }));
}
