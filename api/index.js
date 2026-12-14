/**
 * Vercel serverless entry — Express app as the request listener.
 * Local: `npm run dev` still boots server.js with listen().
 */
import { app, ensureReady } from '../server.js';

export default async function handler(req, res) {
  await ensureReady();
  return app(req, res);
}
