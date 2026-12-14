/**
 * Vercel serverless entry.
 * Avoid serverless-http (can hang with Express 5); call the Express app
 * as a Node request listener directly.
 */
export default async function handler(req, res) {
  const started = Date.now();
  try {
    const { app, ensureReady } = await import('../server.js');
    await ensureReady();
    console.log('[vercel] ready in', Date.now() - started, 'ms');
    return app(req, res);
  } catch (err) {
    console.error('[vercel-boot]', err);
    const message = err?.message || String(err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: false,
          code: 'boot-failed',
          error: message,
          ms: Date.now() - started,
          hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
        }),
      );
    }
  }
}
