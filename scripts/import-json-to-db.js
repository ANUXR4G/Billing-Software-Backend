import { config } from '../src/config.js';
import { importJsonToDatabase } from '../src/store.js';
import { disconnectDb } from '../src/db.js';

if (!config.useDatabase) {
  console.error('Set DATABASE_URL in backend/.env before importing.');
  process.exit(1);
}

const count = await importJsonToDatabase();
console.log(`Imported ${count} records into Postgres.`);
await disconnectDb();
