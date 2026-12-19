# OpenClaw Mini 部署烟雾检查与一分钟回滚手册

## 1. 环境准备与启动
1. 复制 `.env.example` 为 `.env`，按环境配置 `DATABASE_URL`、`SANDBOX_ROOT` 与 `MOCK_LLM`。
2. 启动持久化服务并构建版本镜像：
   ```bash
   docker compose up -d
   docker build -t agent-gateway-hitl:v1.0.0 .
   ```

## 2. 上线烟雾检查
```bash
curl -fsS http://127.0.0.1:3000/api/health
# 期望返回 HTTP 200 且包含 {"ok":true,"mockLlm":true}
```

## 3. 一分钟版本回滚（Rollback）
若线上发现工具沙箱规则或审批状态机异常，立刻切回上一个已验证镜像 Tag 并复测探针：
```bash
docker rm -f agent-gateway || true
docker run -d --name agent-gateway -p 3000:3000 --env-file .env agent-gateway-hitl:v0.9.0
curl -fsS http://127.0.0.1:3000/api/health
```
