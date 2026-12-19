export async function checkHealth(queryFn) {
  try {
    await queryFn('SELECT 1');
    return {
      status: 200,
      body: {
        ok: true,
        sandboxReady: true,
        mockLlm: process.env.MOCK_LLM !== 'false',
      },
    };
  } catch {
    return { status: 503, body: { ok: false, error: 'db_unavailable' } };
  }
}
