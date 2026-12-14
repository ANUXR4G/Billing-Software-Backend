# Billing Software — Backend

Express API for GST billing. Storage is either:

1. **JSON files** (default locally) under `../data` or `DATA_DIR`
2. **Postgres** when `DATABASE_URL` is set (required on Vercel)

## Quick start (local)

```bash
cp .env.example .env
npm install
npm run dev
```

API: `http://localhost:47371` · Health: `GET /api/health`

## Deploy on Vercel

1. Import the **backend** GitHub repo into Vercel (root = repo root).
2. Set environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase/Neon pooler URL (`?sslmode=require`) |
| `CORS_ORIGINS` | Your frontend URL, e.g. `https://….vercel.app` |
| `NODE_ENV` | `production` |

3. Deploy. Health check: `https://<backend>.vercel.app/api/health`
4. On the **frontend** Vercel project set:

```env
API_ORIGIN=https://<backend>.vercel.app
NEXT_PUBLIC_API_URL=https://<backend>.vercel.app
```

Vercel has no persistent disk — JSON mode is disabled; Postgres is mandatory.

## Postgres (local or first-time)

```bash
npm install
npm run db:push
npm run db:import   # optional: seed from ../data
npm start
```

## Env vars

| Variable | Purpose |
|---|---|
| `PORT` / `HOST` | Local listen only (ignored on Vercel) |
| `CORS_ORIGINS` | Allowed browser origins (comma-separated) |
| `DATA_DIR` | JSON folder when not using Postgres |
| `DATABASE_URL` | Postgres URL (required on Vercel) |
