/**
 * Vercel serverless entry — catch ALL boot errors so we never get a blank
 * FUNCTION_INVOCATION_FAILED without a body.
 */
export default async function handler(req, res) {
  try {
    const { app, ensureReady } = await import('../server.js');
    await ensureReady();

    // Prefer serverless-http when available (better req/res shaping).
    try {
      const { default: serverless } = await import('serverless-http');
      const wrapped = serverless(app, { binary: ['application/pdf', 'image/*'] });
      return await wrapped(req, res);
    } catch {
      return app(req, res);
    }
  } catch (err) {
    console.error('[vercel-boot]', err);
    const message = err?.message || String(err);
    const stack = err?.stack || '';
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: false,
          code: 'boot-failed',
          error: message,
          stack: stack.split('\n').slice(0, 8),
          hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
          vercel: Boolean(process.env.VERCEL),
        }),
      );
    }
  }
}
