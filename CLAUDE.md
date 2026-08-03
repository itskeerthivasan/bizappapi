# This repo is part of BizFlow

Full project context, architecture, deployment, and planning docs live in the
sibling **`biz_app-planning-hub`** repo — read
`../biz_app-planning-hub/CLAUDE.md` first. That's the source of truth; don't
duplicate it here.

## Quick facts (this repo only)

- Node.js + Express + PostgreSQL API, CommonJS
- Dev: `npm run dev` (nodemon) → `http://localhost:4000`
- Start (prod): `npm start`
- Migrate: `npm run db:init` (idempotent — `CREATE TABLE IF NOT EXISTS`)
- Seed demo data: `npm run db:seed` (idempotent — `ON CONFLICT` upserts)
- `src/db/schema.sql` does **not** require the `pgcrypto` extension —
  `gen_random_uuid()` is native to PostgreSQL core since v13; don't
  re-add `CREATE EXTENSION "pgcrypto"` without checking the target Postgres
  build actually needs it
- Live in production at **https://app.gbicloud.in** — API proxied through
  nginx `/api`, process runs on port 4002 (see the hub's
  `deploy/production.md` and `../biz_app-frontend/deploy/README.md` for the
  full runbook — deploy scripts live in the frontend repo since that's where
  the deploy tooling was set up)
