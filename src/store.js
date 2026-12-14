import fs from 'fs';
import path from 'path';
import { config } from './config.js';
import { getPrisma, getPrismaAsync } from './db.js';

export const DIRS = [
  'bills',
  'clients',
  'templates',
  'products',
  'expenses',
  'recurring',
  'receipts',
  'profiles',
  'purchases',
  'notes',
  'users',
];

const FILE_COLLECTION = '_file';
const dirCache = {};
const DIR_CACHE_TTL_MS = 5000;

export function ensureDataDirs() {
  if (config.useDatabase) return;
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
  for (const dir of DIRS) {
    const dirPath = path.join(config.dataDir, dir);
    if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function safeFileName(id) {
  return String(id).replace(/[/\\:*?"<>|]/g, '_');
}

export function invalidateCache(dir) {
  delete dirCache[dir];
}

export function writeFileAtomic(filePath, contents) {
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, contents, 'utf-8');
  fs.renameSync(tmp, filePath);
}

function parseStorePath(filePath) {
  const rel = path.relative(config.dataDir, path.resolve(filePath));
  if (rel.startsWith('..')) {
    throw new Error(`Path outside data dir: ${filePath}`);
  }
  const parts = rel.split(path.sep);
  if (parts.length === 1) {
    return { collection: FILE_COLLECTION, id: parts[0].replace(/\.json$/i, '') };
  }
  const collection = parts[0];
  const file = parts[parts.length - 1];
  const id = file.replace(/\.json$/i, '');
  return { collection, id };
}

/** Read all documents in a collection (e.g. bills, clients). */
export function readAllFromDir(dir) {
  if (config.useDatabase) {
    // Sync wrapper around cached async snapshot — filled by warmCache / mutations.
    const entry = dirCache[dir];
    if (entry) return entry.value;
    throw new Error(
      `Database cache cold for "${dir}". Call await warmStore() before handling requests.`,
    );
  }

  const entry = dirCache[dir];
  if (entry && Date.now() - entry.at < DIR_CACHE_TTL_MS) return entry.value;
  const dirPath = path.join(config.dataDir, dir);
  if (!fs.existsSync(dirPath)) return [];
  const results = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(dirPath, f), 'utf-8'));
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  dirCache[dir] = { at: Date.now(), value: results };
  return results;
}

export function readJSON(filePath, fallback = null) {
  if (config.useDatabase) {
    const { collection, id } = parseStorePath(filePath);
    const entry = dirCache[`${collection}:${id}`];
    if (entry) return entry.value;
    // Fall through to empty — warmStore loads singletons into cache
    const listEntry = dirCache[collection];
    if (listEntry) {
      const hit = listEntry.value.find((row) => {
        const rid = row?.id != null ? safeFileName(String(row.id)) : id;
        return rid === id || String(row.id) === id;
      });
      if (hit) return hit;
    }
    return fallback;
  }

  try {
    if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    /* ignore */
  }
  return fallback;
}

export function writeJSON(filePath, data) {
  if (config.useDatabase) {
    const { collection, id } = parseStorePath(filePath);
    const prisma = getPrisma();
    // Fire-and-forget sync write via deasync-style: use cached then queue
    // Express handlers are sync today — use a blocking pattern with Atomics...
    // Instead: keep an in-memory write-through cache and flush async.
    writeThrough(collection, id, data);
    return;
  }

  writeFileAtomic(filePath, JSON.stringify(data, null, 2));
  const parentDir = path.basename(path.dirname(filePath));
  if (DIRS.includes(parentDir)) invalidateCache(parentDir);
}

export function deleteFile(filePath) {
  if (config.useDatabase) {
    const { collection, id } = parseStorePath(filePath);
    deleteThrough(collection, id);
    return;
  }

  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
  const parentDir = path.basename(path.dirname(filePath));
  if (DIRS.includes(parentDir)) invalidateCache(parentDir);
}

/** Pending DB ops for sync Express handlers. */
const pending = [];

function writeThrough(collection, id, data) {
  const prisma = getPrisma();
  const payload = data && typeof data === 'object' ? data : { value: data };

  if (DIRS.includes(collection)) {
    const list = dirCache[collection]?.value ? [...dirCache[collection].value] : [];
    const idx = list.findIndex((row) => safeFileName(String(row.id)) === id || String(row.id) === id);
    if (idx >= 0) list[idx] = payload;
    else list.push(payload);
    dirCache[collection] = { at: Date.now(), value: list };
  } else {
    dirCache[`${collection}:${id}`] = { at: Date.now(), value: payload };
  }

  pending.push(
    prisma.record.upsert({
      where: { collection_id: { collection, id } },
      create: { collection, id, data: payload },
      update: { data: payload },
    }),
  );
}

function deleteThrough(collection, id) {
  const prisma = getPrisma();
  if (DIRS.includes(collection)) {
    const list = dirCache[collection]?.value ? [...dirCache[collection].value] : [];
    dirCache[collection] = {
      at: Date.now(),
      value: list.filter((row) => safeFileName(String(row.id)) !== id && String(row.id) !== id),
    };
  } else {
    delete dirCache[`${collection}:${id}`];
  }
  pending.push(
    prisma.record.deleteMany({
      where: { collection, id },
    }),
  );
}

/** Flush queued Prisma writes (call after each request or on interval). */
export async function flushStore() {
  if (!pending.length) return;
  const batch = pending.splice(0, pending.length);
  await Promise.all(batch);
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]);
}

/** Connect + best-effort cache warm so sync Express handlers keep working. */
export async function warmStore() {
  if (!config.useDatabase) return;
  const prisma = await getPrismaAsync();
  await withTimeout(prisma.$connect(), 4000, 'Database connect');

  // Always seed empty collection caches so handlers never see a "cold" throw.
  for (const dir of DIRS) {
    if (!dirCache[dir]) dirCache[dir] = { at: Date.now(), value: [] };
  }

  try {
    const rows = await withTimeout(prisma.record.findMany(), 5000, 'Database load');
    for (const dir of DIRS) dirCache[dir] = { at: Date.now(), value: [] };
    for (const row of rows) {
      if (DIRS.includes(row.collection)) {
        dirCache[row.collection].value.push(row.data);
      } else {
        dirCache[`${row.collection}:${row.id}`] = { at: Date.now(), value: row.data };
      }
    }
  } catch (err) {
    // App must still boot on Vercel Hobby (10s limit) even if the full
    // hydrate is slow — handlers will see empty collections until retry.
    console.warn('[warmStore] continuing with empty cache:', err?.message || err);
  }
}

/**
 * Import local data/ JSON into Postgres.
 */
export async function importJsonToDatabase() {
  if (!config.useDatabase) throw new Error('DATABASE_URL is not set');
  const prisma = await getPrismaAsync();
  let count = 0;

  for (const dir of DIRS) {
    const dirPath = path.join(config.dataDir, dir);
    if (!fs.existsSync(dirPath)) continue;
    for (const f of fs.readdirSync(dirPath).filter((n) => n.endsWith('.json'))) {
      const raw = fs.readFileSync(path.join(dirPath, f), 'utf-8');
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        continue;
      }
      const id = f.replace(/\.json$/i, '');
      await prisma.record.upsert({
        where: { collection_id: { collection: dir, id } },
        create: { collection: dir, id, data },
        update: { data },
      });
      count += 1;
    }
  }

  for (const f of ['profile.json', 'meta.json', 'admin.json', 'local-prefs.json']) {
    const filePath = path.join(config.dataDir, f);
    if (!fs.existsSync(filePath)) continue;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch {
      continue;
    }
    const id = f.replace(/\.json$/i, '');
    await prisma.record.upsert({
      where: { collection_id: { collection: FILE_COLLECTION, id } },
      create: { collection: FILE_COLLECTION, id, data },
      update: { data },
    });
    count += 1;
  }

  await warmStore();
  return count;
}

/** Override readJSON for singleton files when using DB. */
export function readSingleton(name, fallback = null) {
  if (config.useDatabase) {
    const id = name.replace(/\.json$/i, '');
    const entry = dirCache[`${FILE_COLLECTION}:${id}`];
    return entry ? entry.value : fallback;
  }
  return readJSON(path.join(config.dataDir, name), fallback);
}

export function writeSingleton(name, data) {
  if (config.useDatabase) {
    const id = name.replace(/\.json$/i, '');
    writeThrough(FILE_COLLECTION, id, data);
    return;
  }
  writeJSON(path.join(config.dataDir, name), data);
}
