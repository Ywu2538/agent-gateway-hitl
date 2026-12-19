CREATE TABLE IF NOT EXISTS agent_tasks (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  prompt text NOT NULL,
  state varchar(32) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_checkpoints (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  task_id text NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  step_index int NOT NULL,
  state varchar(32) NOT NULL,
  pending_tool jsonb,
  consumed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tool_audit_logs (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL,
  task_id text NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  tool_name varchar(64) NOT NULL,
  risk_level varchar(8) NOT NULL,
  status varchar(32) NOT NULL,
  args_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkpoints_tenant_task ON agent_checkpoints (user_id, task_id);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_task ON tool_audit_logs (user_id, task_id);
