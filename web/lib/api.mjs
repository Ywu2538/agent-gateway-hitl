export function createGatewayApiClient({
  baseUrl = '',
  getUserId = () => 'user-a',
  fetchImpl = globalThis.fetch,
} = {}) {
  const headers = (extra = {}) => ({ 'X-User-Id': String(getUserId()), ...extra });

  async function requestJson(pathStr, init = {}) {
    const res = await fetchImpl(`${baseUrl}${pathStr}`, {
      ...init,
      headers: headers(init.headers ?? {}),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
    return data;
  }

  return {
    checkHealth: () => fetchImpl(`${baseUrl}/api/health`).then((r) => r.json()),
    listTools: () => requestJson('/api/tools'),
    listTasks: () => requestJson('/api/tasks'),
    listAudits: () => requestJson('/api/audits'),
    startTask: (prompt) => requestJson('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    }),
    approveTask: (taskId, checkpointId, note = '') => requestJson(`/api/tasks/${encodeURIComponent(taskId)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkpointId, note }),
    }),
    rejectTask: (taskId, checkpointId, reason = '') => requestJson(`/api/tasks/${encodeURIComponent(taskId)}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkpointId, reason }),
    }),
  };
}
