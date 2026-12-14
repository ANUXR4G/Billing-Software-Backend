/** Isolate Prisma connect for Vercel debugging. */
export default async function handler(_req, res) {
  const out = {
    ok: false,
    hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
    host: null,
    port: null,
    error: null,
  };
  try {
    const raw = process.env.DATABASE_URL || '';
    try {
      const u = new URL(raw);
      out.host = u.hostname;
      out.port = u.port || null;
    } catch {
      out.error = 'DATABASE_URL is not a valid URL';
    }
    if (!raw) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(out));
      return;
    }
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient({ datasources: { db: { url: raw } } });
    const started = Date.now();
    await Promise.race([
      prisma.$connect().then(() => prisma.$queryRaw`SELECT 1 as ok`),
      new Promise((_, rej) => setTimeout(() => rej(new Error('connect timed out (4s)')), 4000)),
    ]);
    out.ok = true;
    out.ms = Date.now() - started;
    await prisma.$disconnect();
  } catch (err) {
    out.error = err?.message || String(err);
  }
  res.statusCode = out.ok ? 200 : 503;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(out));
}
