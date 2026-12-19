import path from 'node:path';

const INJECTION_PATTERN = /(;|\|\||&&|\||`|\$\(|\brm\s+-rf\b|\bDROP\s+TABLE\b)/i;

/**
 * Pure argument & path-sandbox validator (zero I/O) — blocks path traversal, absolute path escapes,
 * missing required fields, and shell/SQL injection markers.
 */
export function validateToolArgs(toolDef, args, workspaceRoot = '/sandbox/workspace') {
  if (!toolDef) return { ok: false, code: 'UNKNOWN_TOOL', reason: '未注册的 MCP 工具，已拒绝执行' };
  const safeArgs = args && typeof args === 'object' ? args : {};

  for (const field of toolDef.requiredArgs ?? []) {
    const val = safeArgs[field];
    if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
      return { ok: false, code: 'MISSING_ARG', reason: `缺少必填参数: ${field}` };
    }
  }

  const resolvedRoot = path.resolve(workspaceRoot);
  for (const field of toolDef.pathArgs ?? []) {
    const raw = String(safeArgs[field] ?? '').trim();
    if (!raw) return { ok: false, code: 'INVALID_PATH', reason: `路径参数 ${field} 不能为空` };
    if (path.isAbsolute(raw) || raw.startsWith('~') || raw.includes('\0')) {
      return { ok: false, code: 'PATH_ESCAPE', reason: `禁止访问沙箱外绝对路径: ${raw}` };
    }
    const target = path.resolve(resolvedRoot, raw);
    if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
      return { ok: false, code: 'PATH_TRAVERSAL', reason: `检测到路径穿越逃逸企图: ${raw}` };
    }
  }

  if (toolDef.noShellInjection) {
    for (const [key, val] of Object.entries(safeArgs)) {
      if (typeof val === 'string' && INJECTION_PATTERN.test(val)) {
        return { ok: false, code: 'INJECTION_DETECTED', reason: `参数 ${key} 包含高危命令/语句注入特征，沙箱已拦截` };
      }
    }
  }

  return { ok: true, code: 'OK', reason: '参数与沙箱安全校验通过' };
}

export async function executeSandboxedTool({
  registry,
  toolName,
  args = {},
  approved = false,
  workspaceRoot = '/sandbox/workspace',
}) {
  const toolDef = registry.getTool(toolName);
  const check = validateToolArgs(toolDef, args, workspaceRoot);
  if (!check.ok) {
    return {
      status: 'BLOCKED',
      toolName,
      riskLevel: toolDef?.riskLevel ?? 'L2',
      code: check.code,
      reason: check.reason,
      output: null,
    };
  }

  if (registry.requiresApproval(toolName) && !approved) {
    return {
      status: 'APPROVAL_REQUIRED',
      toolName,
      riskLevel: toolDef.riskLevel,
      code: 'HITL_REQUIRED',
      reason: `工具 ${toolName} 属于 ${toolDef.riskLevel} 风险级别，必须等待人工审批后执行`,
      output: null,
    };
  }

  const output = await toolDef.handler(args);
  return {
    status: 'EXECUTED',
    toolName,
    riskLevel: toolDef.riskLevel,
    code: 'OK',
    reason: '已在受控沙箱完成执行',
    output,
  };
}
