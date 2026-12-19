// TODO: 实现 checkHealth(queryFn) 真实执行 SELECT 1（成功 200 / 异常 503）
export async function checkHealth() {
  return { status: 501, body: { ok: false, error: 'not_implemented' } };
}
