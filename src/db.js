import { config } from './config.js';

/** @type {import('@prisma/client').PrismaClient | null} */
let prisma = null;

export async function getPrismaAsync() {
  if (!config.useDatabase) return null;
  if (!prisma) {
    const { PrismaClient } = await import('@prisma/client');
    // Prefer pooled URL on Vercel/serverless (Supabase :6543 / Neon pooler).
    prisma = new PrismaClient({
      datasources: { db: { url: config.databaseUrl } },
      log: config.nodeEnv === 'development' ? ['error', 'warn'] : ['error'],
    });
  }
  return prisma;
}

/** Sync accessor after warmStore / first getPrismaAsync. */
export function getPrisma() {
  if (!config.useDatabase) return null;
  if (!prisma) {
    throw new Error('Prisma not initialized — call await getPrismaAsync() / warmStore() first');
  }
  return prisma;
}

export async function disconnectDb() {
  if (prisma) {
    await prisma.$disconnect();
    prisma = null;
  }
}
