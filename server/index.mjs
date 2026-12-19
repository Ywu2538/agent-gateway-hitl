import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHealth } from './health.mjs';
import { createToolRegistry } from './mcp/registry.mjs';
import { createCheckpointStore } from './agent/checkpoint-store.mjs';
import { createAgentExecutor } from './agent/executor.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(HERE, '..', 'web');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function serveStaticSafe(rawPath, res) {
  let decoded;
  try { decoded = decodeURIComponent(rawPath); } catch { return sendJson(res, 400, { error: 'bad_path' }); }
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const target = path.resolve(WEB_ROOT, rel);
  if (target !== WEB_ROOT && !target.startsWith(WEB_ROOT + path.sep)) {
    return sendJson(res, 403, { error: 'path_forbidden' });
  }
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    return sendJson(res, 404, { error: 'not_found' });
  }
  const ext = path.extname(target);
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
}

export function createGatewayServer({
  store = createCheckpointStore(),
  registry = createToolRegistry(),
  queryFn = async () => 1,
} = {}) {
  const executor = createAgentExecutor({ registry, store });

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname === '/api/health' && req.method === 'GET') {
        const health = await checkHealth(queryFn);
        return sendJson(res, health.status, health.body);
      }

      if (!url.pathname.startsWith('/api/')) {
        return serveStaticSafe(url.pathname, res);
      }

      const userId = String(req.headers['x-user-id'] ?? '').trim();
      if (!userId) return sendJson(res, 401, { error: 'missing_user_id' });

      if (url.pathname === '/api/tools' && req.method === 'GET') {
        return sendJson(res, 200, { items: registry.listTools() });
      }

      if (url.pathname === '/api/audits' && req.method === 'GET') {
        return sendJson(res, 200, { items: store.listAudits(userId) });
      }

      if (url.pathname === '/api/tasks' && req.method === 'GET') {
        return sendJson(res, 200, { items: store.listTasks(userId) });
      }

      if (url.pathname === '/api/tasks' && req.method === 'POST') {
        const body = await readBody(req);
        if (!body.prompt || !String(body.prompt).trim()) return sendJson(res, 400, { error: 'prompt_required' });
        const result = await executor.startTask({ userId, prompt: String(body.prompt) });
        return sendJson(res, 201, result);
      }

      const approveMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)\/approve$/);
      if (approveMatch && req.method === 'POST') {
        const body = await readBody(req);
        const result = await executor.approveAndResume({
          userId,
          taskId: decodeURIComponent(approveMatch[1]),
          checkpointId: String(body.checkpointId ?? ''),
          note: String(body.note ?? ''),
        });
        return sendJson(res, result.status, result);
      }

      const rejectMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)\/reject$/);
      if (rejectMatch && req.method === 'POST') {
        const body = await readBody(req);
        const result = await executor.rejectTask({
          userId,
          taskId: decodeURIComponent(rejectMatch[1]),
          checkpointId: String(body.checkpointId ?? ''),
          reason: String(body.reason ?? ''),
        });
        return sendJson(res, result.status, result);
      }

      return sendJson(res, 404, { error: 'route_not_found' });
    } catch (err) {
      return sendJson(res, 500, { error: 'internal_error', message: String(err?.message ?? err) });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT ?? 3000);
  const srv = createGatewayServer();
  srv.listen(port, '127.0.0.1', () => {
    console.log(`OpenClaw Mini Agent Gateway running at http://127.0.0.1:${port}`);
  });
}
