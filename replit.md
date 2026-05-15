# Pipeline — Sales Prospecting App

A full-stack sales prospecting tool for managing leads, tracking outreach, and monitoring your deal pipeline.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/sales-app run dev` — run the React frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Tailwind CSS + shadcn/ui, Wouter routing, React Query
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- API spec: `lib/api-spec/openapi.yaml`
- DB schema: `lib/db/src/schema/` (prospects, contacts, activities)
- API routes: `artifacts/api-server/src/routes/`
- Frontend pages: `artifacts/sales-app/src/pages/`
- Frontend components: `artifacts/sales-app/src/components/`
- Generated hooks: `lib/api-client-react/src/generated/`
- Generated Zod schemas: `lib/api-zod/src/generated/`

## Architecture decisions

- OpenAPI-first: all contracts defined in `openapi.yaml`, hooks and Zod schemas generated from it
- Dashboard stats computed server-side via SQL aggregates for performance
- Prospect `dealValue` stored as `numeric` in DB, serialized as `number` in API responses
- Activity completion toggled via `completedAt` timestamp (null = incomplete)
- Status enum enforced both in DB (pgEnum) and API (Zod)

## Product

- **Dashboard** — pipeline stats (total prospects, pipeline value, activities this week, won deals), pipeline by stage, recent activity feed
- **Prospects** — create, search, filter by status, view details with full activity timeline and contacts
- **Prospect Detail** — click-to-change status, add contacts, log activities, mark activities complete
- **Contacts** — all contacts across all prospects, link back to parent prospect
- **Activities** — log calls, emails, meetings, notes; filter by type; mark complete

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Always run `pnpm run typecheck:libs` after changing DB schema — leaf packages won't see new exports until lib declarations are rebuilt
- After OpenAPI spec changes, run `pnpm --filter @workspace/api-spec run codegen` before typechecking anything that imports generated hooks/schemas
- `dealValue` comes from DB as a string (numeric type) — always `parseFloat()` before returning in API responses

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
