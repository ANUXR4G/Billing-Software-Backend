/**
 * Vercel serverless entry.
 * Wraps Express with serverless-http so req/res match Node's HTTP shape.
 */
import serverless from 'serverless-http';
import { app, ensureReady } from '../server.js';

const expressHandler = serverless(app, {
  binary: ['application/pdf', 'image/*'],
});

export default async function handler(req, res) {
  try {
    await ensureReady();
    return expressHandler(req, res);
  } catch (err) {
    console.error('[vercel]', err);
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err?.message || 'Backend unavailable',
          code: 'storage-unavailable',
        }),
      );
    }
  }
}
