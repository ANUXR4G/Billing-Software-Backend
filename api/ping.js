/** Minimal function — no Express/Prisma — proves Vercel Node works. */
export default function handler(_req, res) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      ok: true,
      ping: true,
      hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
      node: process.version,
    }),
  );
}
