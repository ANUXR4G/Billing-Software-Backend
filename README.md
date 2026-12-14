# Billing Software — Backend

Express API for GST billing. Storage is either:

1. **JSON files** (default) under `../data` or `DATA_DIR`
2. **Postgres** when `DATABASE_URL` is set (Prisma)

## Quick start (local JSON)

```bash
cp .env.example .env
npm install
npm run dev
```

API: `http://localhost:47371` · Health: `GET /api/health`

## Postgres

1. Create a Postgres database (Neon, Supabase, Railway, local).
2. Put the connection string in `.env`:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/billing?sslmode=require
CORS_ORIGINS=https://your-frontend.vercel.app
PORT=47371
HOST=0.0.0.0
```

3. Apply schema and (optionally) import existing JSON:

```bash
npm install
npm run db:generate
npm run db:push
npm run db:import   # copies ../data/*.json into Postgres
npm start
```

## Env vars

| Variable | Purpose |
|---|---|
| `PORT` | Listen port (default `47371`) |
| `HOST` | Bind address (default `127.0.0.1`; use `0.0.0.0` when deploying) |
| `CORS_ORIGINS` | Extra allowed browser origins (comma-separated) |
| `DATA_DIR` | JSON data folder when not using Postgres |
| `DATABASE_URL` | Postgres URL — enables DB mode |

## Frontend

Point the Next.js app at this API with `API_ORIGIN=http://localhost:47371` (see frontend `.env.example`).
