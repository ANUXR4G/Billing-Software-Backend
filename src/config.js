import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

function parseOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const isVercel = Boolean(process.env.VERCEL);
const DEFAULT_PORT = 47371;
const dataDirEnv = process.env.DATA_DIR;
// On Vercel the deployed root IS the backend package (no monorepo parent).
const effectiveRepoRoot = isVercel ? BACKEND_ROOT : REPO_ROOT;
// Vercel has an ephemeral FS — keep any leftover file writes under /tmp.
const DATA_DIR = dataDirEnv
  ? path.resolve(BACKEND_ROOT, dataDirEnv)
  : isVercel
    ? path.join('/tmp', 'billing-data')
    : path.join(effectiveRepoRoot, 'data');

const PORT_FILE = path.join(DATA_DIR, 'port.txt');

function readPersistedPort() {
  try {
    if (!fs.existsSync(PORT_FILE)) return null;
    const n = parseInt(fs.readFileSync(PORT_FILE, 'utf-8').trim(), 10);
    return Number.isFinite(n) && n >= 1024 && n <= 65535 ? n : null;
  } catch {
    return null;
  }
}

const envPort = parseInt(process.env.PORT || '', 10);
const PORT =
  (Number.isFinite(envPort) && envPort >= 1 && envPort <= 65535 ? envPort : null) ||
  readPersistedPort() ||
  DEFAULT_PORT;

function normalizeDatabaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    // Serverless (Vercel) needs short timeouts + pgbouncer-friendly flags.
    if (!u.searchParams.has('connect_timeout')) u.searchParams.set('connect_timeout', '5');
    if (!u.searchParams.has('pool_timeout')) u.searchParams.set('pool_timeout', '5');
    if (u.hostname.includes('pooler.supabase.com')) {
      if (!u.searchParams.has('pgbouncer')) u.searchParams.set('pgbouncer', 'true');
      // Transaction pooler port is required for many concurrent serverless invokes.
      if (u.port === '5432') u.port = '6543';
    }
    if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
    return u.toString();
  } catch {
    return trimmed;
  }
}

const DATABASE_URL = normalizeDatabaseUrl(process.env.DATABASE_URL || '');
const useDatabase = Boolean(DATABASE_URL);

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isVercel,
  // Local default stays loopback; set HOST=0.0.0.0 when deploying.
  host: process.env.HOST || (isVercel ? '0.0.0.0' : '127.0.0.1'),
  port: PORT,
  defaultPort: DEFAULT_PORT,
  portFile: PORT_FILE,
  dataDir: DATA_DIR,
  backendRoot: BACKEND_ROOT,
  repoRoot: effectiveRepoRoot,
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS),
  databaseUrl: DATABASE_URL,
  useDatabase,
  sessionSecret: process.env.SESSION_SECRET || '',
};

export default config;
