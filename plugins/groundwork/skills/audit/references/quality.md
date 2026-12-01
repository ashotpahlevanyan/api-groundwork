# Quality dimensions

Record findings in `audit/findings.md` alongside baseline findings. Items marked **gated** become CI checks.

## Performance (gated)

- Agree a p95 budget with the user (default: 300 ms for reads, 800 ms for writes, at expected requests per second).
- **Query-count assertions** on hot endpoints, so an N+1 fails a test.
- `EXPLAIN ANALYZE` the slowest and most frequent queries. No sequential scans on large tables in hot paths; select only the columns needed.
- Slow work goes to Postgres-backed jobs or the outbox, never new infrastructure without an ADR.
- Caching only with a defined invalidation, added after measurement and recorded in an ADR.
- k6 thresholds fail the weekly run on a budget breach.

## Architecture (gated; follows `docs/architecture.md` when step 1 ran)

- Each entity schema is defined once, and validation, types, OpenAPI and the SDK are generated from it. CI fails when generated files are stale.
- Module boundaries: modules import only each other's `index.ts`, enforced by lint (dependency-cruiser or eslint-plugin-boundaries).
- Layering is handler → service → data-access functions. No database calls in handlers, no `req` or `res` in services, no generic repository layer.
- Cross-cutting concerns live only in `src/platform/`.
- Status changes go only through a state-machine transition table.
- One convention each for RFC 9457 errors (with a stable `code`), pagination, filtering and sorting.

## Database design (gated)

- Foreign keys, NOT NULL, UNIQUE and CHECK constraints live in the database.
- Indexes match the actual queries, and unused ones are removed.
- Money is stored in integer minor units or `numeric`; timestamps are `timestamptz` in UTC; states are enums or CHECK constraints.
- Naming and created/updated timestamps are consistent, and the schema matches the ORM models.

## Maintainability (gated in CI)

- TypeScript `strict` plus `strict-type-checked` lint; no `any` in domain code.
- knip or depcheck runs clean.
- Complexity limits are linted.
- Config is typed and validated at boot, with an up-to-date `.env.example`.
- ADRs record the decisions made during the audit.

## Readability (reviewed)

- **Code:** names that state intent; no magic values; comments that explain why.
- **Tests:**
  - spec-style names (`POST /orders → 422 when quantity <= 0`)
  - visible arrange / act / assert
  - named factories (`aPaidOrder()`)
  - labelled table rows
  - failure messages that explain themselves
  - tests that mirror `src/`
- **Docs:** the README gets someone running the app, tests and migrations in 5 minutes.
- **Reports:** each opens with a 5-line plain-language summary that names any FAIL.
