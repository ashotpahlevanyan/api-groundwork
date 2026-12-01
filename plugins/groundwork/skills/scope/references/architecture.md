# Target architecture

Write the result to `docs/architecture.md`. Each change from the current state goes in `audit/scope/simplify.md` with a before/after sketch.

## Structure

- **A modular monolith.** One deployable, organized by feature module (`src/modules/<feature>/`). Each module exposes a small public `index.ts`; other modules import only from that file. Enforce it with lint (dependency-cruiser or eslint-plugin-boundaries).
- **Inside a module:** a thin handler (HTTP only) → service (business logic) → plain data-access functions. Do not add a generic repository or base-class layer over the ORM.
- **Cross-cutting concerns live once** in `src/platform/`: authentication, the central policy module, validation, RFC 9457 errors, pagination, rate limiting, audit log, idempotency, outbox, logging and config. Routes **declare** what they need (`policy: "order.read"`, `idempotent: true`); they never reimplement it.

## One source of truth

- **Each entity schema is defined once** (for example in Zod). Validation, TypeScript types, the OpenAPI document and a typed client SDK are generated from it. Delete hand-written duplicate types and DTOs.
- **Explicit state machines.** Each entity's lifecycle is one transition table, and status changes happen only through it. Remove unreachable states.
- **Business constants** (limits, prices, retention periods, trial length) live in one config module, each referenced by its `docs/decisions.md` ID.

## Simple infrastructure

- **Postgres for data and for jobs or queues** (for example pg-boss, or an outbox table). Add Redis, a broker or another service only after a measurement shows the need, and record that in an ADR.
- **Ports and adapters only at real external boundaries:** email, payments, storage, AI providers, SMS. Each gets a small interface plus a fake adapter for tests. Internal code is not wrapped.
- **Resource-based endpoints with standard verbs.** One convention for listing, filtering, sorting and pagination (cursor-based for large data). Merge or delete near-duplicate endpoints.
- **Feature flags only for rollout,** each with an owner and an expiry of at most 30 days (`security/flags.yaml`, checked by `groundwork check`).

## Remove

- Abstractions with one implementation; factories or interfaces with one caller; pass-through layers
- Premature infrastructure; configuration that is never toggled; dead branches
- Duplicate code paths and duplicated validation
- Roles beyond the real user types; tables beyond the real entities

**Target:** a new engineer understands the system from `flow.md` + `architecture.md` + one hour of reading code.
