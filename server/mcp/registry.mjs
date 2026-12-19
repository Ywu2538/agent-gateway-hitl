/**
 * MCP Tool Registry with explicit L0 / L1 / L2 risk tiers and argument schema rules.
 */
const DEFAULT_TOOLS = [
  {
    name: 'search_docs',
    title: '检索内部规范文档',
    riskLevel: 'L0',
    requiredArgs: ['query'],
    pathArgs: [],
    noShellInjection: false,
    description: '只读检索团队内部报销、审批与发版规范文档，无任何外部副作用。',
    handler: async (args) => ({
      matches: [
        `《财务报销与付款规范 v2.4》：与「${args.query}」相关条款——单笔超过 5,000 元需 CFO 邮件审批并附 Checkpoint 审计号。`,
      ],
    }),
  },
  {
    name: 'calc_budget',
    title: '核算季度预算',
    riskLevel: 'L0',
    requiredArgs: ['items'],
    pathArgs: [],
    noShellInjection: false,
    description: '纯计算工具，按明细核算总额与预算余额。',
    handler: async (args) => {
      const nums = Array.isArray(args.items) ? args.items.map(Number).filter(Number.isFinite) : [12800];
      const total = nums.reduce((a, b) => a + b, 0);
      return { total, currency: 'CNY', withinBudget: total <= 50000 };
    },
  },
  {
    name: 'write_note',
    title: '写入沙箱工作区备忘',
    riskLevel: 'L1',
    requiredArgs: ['path', 'content'],
    pathArgs: ['path'],
    noShellInjection: false,
    description: '向工作区目录写入 Markdown 备忘，需人工确认路径与写入内容。',
    handler: async (args) => ({ writtenPath: args.path, bytes: Buffer.byteLength(String(args.content ?? '')) }),
  },
  {
    name: 'send_email',
    title: '对外发送审批/通知邮件',
    riskLevel: 'L2',
    requiredArgs: ['to', 'subject'],
    pathArgs: [],
    noShellInjection: true,
    description: '高危外部副作用工具：一旦发送不可撤回，必须冻结等待人工审批。',
    handler: async (args) => ({ delivered: true, to: args.to, subject: args.subject, messageId: `msg_${Date.now()}` }),
  },
  {
    name: 'delete_file',
    title: '删除工作区文件',
    riskLevel: 'L2',
    requiredArgs: ['path'],
    pathArgs: ['path'],
    noShellInjection: true,
    description: '高危破坏性工具：必须经路径穿越沙箱校验且获得人工明确批准。',
    handler: async (args) => ({ deleted: true, path: args.path }),
  },
  {
    name: 'run_sql_write',
    title: '执行受控数据库写操作',
    riskLevel: 'L2',
    requiredArgs: ['sql'],
    pathArgs: [],
    noShellInjection: true,
    description: '高危写库工具：拦截多语句拼接/命令注入，强制人工审批。',
    handler: async (args) => ({ applied: true, affectedRows: 1, sql: args.sql }),
  },
];

export function createToolRegistry(customTools = DEFAULT_TOOLS) {
  const byName = new Map(customTools.map((t) => [t.name, t]));
  return {
    listTools() {
      return [...byName.values()].map(({ handler: _h, ...meta }) => meta);
    },
    getTool(name) {
      return byName.get(String(name ?? '').trim()) ?? null;
    },
    requiresApproval(name) {
      const tool = byName.get(String(name ?? '').trim());
      if (!tool) return true;
      return tool.riskLevel !== 'L0';
    },
  };
}
