<!-- GENERATED from toolkit/catalog/controls.yaml by `groundwork catalog`. Do not edit by hand. -->

# Groundwork baseline controls

Every control is a MUST. Severity comes from this catalog, not from judgement. A control is PASS only when its verification exists and ran green, or carries dated evidence. `applies` names the project context that makes a control relevant (`always` means every project).

79 controls: 16 Critical, 52 High, 11 Medium, 0 Low.

## inventory

### INV-01 [High] (applies: always, verify: test)

**Requirement:** Every live route, server action and handler is in the OpenAPI spec or deleted. No shadow, deprecated, debug, test or seed routes; no Swagger UI or GraphQL playground in production.

**Verification:** A test asserts the production build's route set equals the spec's route set.

## configuration

### CFG-01 [High] (applies: always, verify: test)

**Requirement:** Production boot fails fast on debug flags, dev auth bypasses, mock providers, default or weak secrets (length and entropy check), verbose errors, source maps, or --inspect.

**Verification:** A boot-configuration test starts the app with each bad setting and expects a refusal.

### CFG-02 [Medium] (applies: always, verify: test)

**Requirement:** X-Powered-By and server version headers are removed; there is no directory listing and there are no default credentials.

**Verification:** A response-header test.

## authentication

### AUTHN-01 [Critical] (applies: always, verify: test)

**Requirement:** Passwords are hashed with argon2id (m >= 19456 KiB, t >= 2, p = 1) or bcrypt cost >= 12, with rehash-on-login when parameters change.

**Verification:** A unit test reads the stored hash parameters.

### AUTHN-02 [High] (applies: always, verify: test)

**Requirement:** The password policy follows NIST 800-63B (at least 8 characters, at least 64 allowed, no composition rules) and includes a breached-password check.

**Verification:** Tests for each rule.

### AUTHN-03 [High] (applies: always, verify: test)

**Requirement:** Login, password reset and OTP have per-account and per-IP backoff or lockout.

**Verification:** A test proves the limit triggers.

### AUTHN-04 [Medium] (applies: always, verify: test)

**Requirement:** Login, reset and signup return identical messages with comparable timing whether or not the account exists.

**Verification:** An enumeration test.

### AUTHN-05 [Critical] (applies: jwt, verify: test)

**Requirement:** JWTs have their signature verified with a pinned algorithm (alg none and HS/RS confusion rejected) and exp, iss and aud checked with bounded clock skew. Keys rotate by kid; JWKS is cached with a pinned issuer; jku and x5u are never trusted; jwt.decode is never used for authentication.

**Verification:** Tests for each rejection case, plus Semgrep rules groundwork-jwt-decode-for-auth and groundwork-jwt-verify-algorithms-not-pinned.

### AUTHN-06 [High] (applies: cookies, verify: test)

**Requirement:** Session cookies are HttpOnly, Secure, SameSite and __Host- prefixed. The session ID is regenerated on login and on privilege change; sessions have idle and absolute timeouts; logout and logout-everywhere invalidate server-side. Tokens are never stored in localStorage or URLs.

**Verification:** Session lifecycle tests.

### AUTHN-07 [High] (applies: always, verify: test)

**Requirement:** Reset, verification and magic-link tokens are random, single-use, short-lived and stored hashed. A password reset invalidates sessions; an email change requires re-verification.

**Verification:** Token lifecycle tests.

### AUTHN-08 [High] (applies: api-keys, verify: test)

**Requirement:** API keys are hashed at rest, scoped, rotatable and prefixed so leaks are scannable.

**Verification:** API-key lifecycle tests.

### AUTHN-09 [Medium] (applies: always, verify: test)

**Requirement:** Sensitive actions (password, email or payout change, exports, admin actions) require step-up or MFA.

**Verification:** A test per sensitive action.

### AUTHN-10 [High] (applies: oauth, verify: test)

**Requirement:** OAuth and OIDC sign-in uses the authorization code flow with PKCE (S256) only, never implicit or password grants. The state parameter is random, bound to the user's session and single-use; the OIDC nonce is checked; the ID token is validated as in AUTHN-05, including azp. Accounts are linked by the provider's issuer and subject, never by email alone, and an email is trusted only when the provider marks it verified. Provider tokens stay server-side, encrypted at rest.

**Verification:** Tests against a fake identity provider reject a missing or mismatched state, a reused state or code, a wrong nonce and a token for another audience, and show that an unverified provider email does not sign in to an existing account with that email.

## authorization

### AUTHZ-01 [Critical] (applies: always, verify: test)

**Requirement:** Deny by default. Every route, server action, resolver, websocket handler, job and cron declares a policy from one central policy module; no inline role checks.

**Verification:** A generated test enumerates all entry points and fails on any without a policy.

### AUTHZ-02 [Critical] (applies: always, verify: test)

**Requirement:** An authorization matrix covers every entry point x every role x {own resource, other user, other tenant, anonymous} with the expected status.

**Verification:** A generated matrix test against the real middleware and a real Postgres. CI fails when an entry point is missing from the matrix.

### AUTHZ-03 [Critical] (applies: multi-tenant, verify: test)

**Requirement:** Tenant scoping is enforced in the data-access layer, not only in handlers.

**Verification:** Cross-tenant tests per data-access module.

### AUTHZ-04 [High] (applies: always, verify: test)

**Requirement:** Writes reject privileged fields (role, ownerId, tenantId, price, isVerified, status). Every response passes an explicit output schema, so no unlisted field leaves the API.

**Verification:** A mass-assignment test per write route; an output-schema test per route.

### AUTHZ-05 [High] (applies: always, verify: test)

**Requirement:** Unauthorized access to a resource returns 403 or 404 according to one documented policy, applied everywhere.

**Verification:** Covered by the authorization matrix.

## input

### INP-01 [High] (applies: always, verify: test)

**Requirement:** Body, query, params and headers are validated by strict schemas generated from the single entity schema. Unknown keys are rejected with 400, never silently stripped.

**Verification:** A test per route sending an unknown key.

### INP-02 [Critical] (applies: always, verify: scan)

**Requirement:** There are no raw unsafe queries ($queryRawUnsafe, $executeRawUnsafe, Prisma.raw, interpolated sql.raw or knex.raw, string-built SQL). Tagged-template $queryRaw is allowed.

**Verification:** Semgrep rules groundwork-prisma-raw-unsafe, groundwork-sql-string-interpolation, groundwork-knex-raw-interpolation (blocking).

### INP-03 [Critical] (applies: always, verify: scan)

**Requirement:** Request data never becomes an ORM where, orderBy, include or select object directly. Sort and filter fields come from allowlists.

**Verification:** Semgrep rule groundwork-orm-user-controlled-query, plus operator-injection tests.

### INP-04 [High] (applies: always, verify: scan)

**Requirement:** __proto__, constructor and prototype keys are rejected; no unsafe deep merge (lodash merge or defaultsDeep) of user input.

**Verification:** Semgrep rule groundwork-unsafe-deep-merge-user-input, plus a prototype-pollution test.

### INP-05 [High] (applies: always, verify: scan)

**Requirement:** There is no shell, template, header, CRLF or log injection, and path traversal is blocked on every file path built from input.

**Verification:** Semgrep rules groundwork-child-process-injection and groundwork-path-traversal-user-input, plus tests.

### INP-06 [Medium] (applies: always, verify: scan)

**Requirement:** There are no catastrophically backtracking regexes and no user-supplied regexes.

**Verification:** eslint-plugin-regexp in CI; Semgrep rule groundwork-regexp-from-user-input.

### INP-07 [High] (applies: always, verify: test)

**Requirement:** Limits are set on body size for every parser, JSON depth, key and array counts, query-string depth, header size and bulk item counts. A wrong Content-Type gets 415.

**Verification:** A limit test per parser.

### INP-08 [Medium] (applies: always, verify: test)

**Requirement:** Identifiers (email, username) are Unicode-normalized and case-folded before storage and lookup.

**Verification:** A test with confusable and mixed-case input.

### INP-09 [High] (applies: graphql, verify: test)

**Requirement:** GraphQL has depth, complexity, alias and batching limits, and introspection is off in production.

**Verification:** Tests for each limit.

## output

### OUT-01 [High] (applies: always, verify: test)

**Requirement:** One global error handler returns RFC 9457 problem+json with generic messages. Responses never include stack traces, SQL or ORM details, internal IDs or upstream error text.

**Verification:** A test forces each error class and inspects the body.

### OUT-02 [Medium] (applies: always, verify: test)

**Requirement:** Authenticated responses send Cache-Control no-store; every response has a correct Content-Type and X-Content-Type-Options nosniff.

**Verification:** A header test.

## abuse

### RATE-01 [High] (applies: always, verify: test)

**Requirement:** There is a global rate limit on every route, plus stricter tiers keyed on user and IP (and account identifier for authentication). Limits use a shared store, return 429 with Retry-After, and cannot be bypassed by rotating X-Forwarded-For or varying the identifier.

**Verification:** Limit and bypass tests.

### RATE-02 [High] (applies: always, verify: test)

**Requirement:** Each sensitive business flow in the threat model (signup, OTP, reset, checkout, coupons, invites, exports) has quotas or velocity limits and an anti-automation hook.

**Verification:** An abuse test per flow.

### DOS-01 [High] (applies: always, verify: config)

**Requirement:** Server header, request and keep-alive timeouts, a per-route timeout, and timeouts on every outbound HTTP and database client are set. A maximum page size is enforced server-side, and there is no sorting on unindexed columns.

**Verification:** A configuration test reads each timeout.

## outbound

### SSRF-01 [Critical] (applies: always, verify: test)

**Requirement:** Every user-influenced URL goes through one SSRF guard. The guard allows only http and https, resolves DNS and validates every resolved IP before connecting to that IP, and blocks private, loopback and link-local ranges (including 169.254.169.254 and fd00:ec2::254), unique-local, 0.0.0.0, IPv4-mapped IPv6 and alternate IP encodings. It revalidates or disables redirects and caps response size and time.

**Verification:** Semgrep rule groundwork-fetch-user-url, plus a test per bypass class.

### TP-01 [High] (applies: always, verify: scan)

**Requirement:** Third-party responses are schema-validated, size-capped and fetched with TLS verification on. NODE_TLS_REJECT_UNAUTHORIZED=0 and rejectUnauthorized false are banned.

**Verification:** Semgrep rule groundwork-tls-verification-disabled, plus tests.

### REDIR-01 [High] (applies: always, verify: test)

**Requirement:** Redirect targets (returnTo, next, OAuth redirect_uri) must exactly match an allowlist.

**Verification:** Semgrep rule groundwork-open-redirect, plus tests including //evil, backslash and encoded variants.

### HOOK-01 [High] (applies: webhooks, verify: test)

**Requirement:** Inbound webhooks verify an HMAC over the raw body with a constant-time compare, enforce a timestamp tolerance and a replay cache, process idempotently, reject unsigned requests and support secret rotation. Outbound webhooks go through SSRF-01.

**Verification:** Tests for each property.

## files

### FILE-01 [High] (applies: uploads, verify: test)

**Requirement:** Uploads detect type by magic bytes; enforce size limits and per-user quotas; use server-generated names; guard against zip-slip and decompression bombs. SVG and HTML are served as attachments or from a sandboxed origin. EXIF is stripped, a malware-scan hook runs, and presigned URLs are short-lived and scoped.

**Verification:** A test per property.

## transport

### CORS-01 [High] (applies: always, verify: test)

**Requirement:** CORS uses an exact origin allowlist with no reflection, no null origin and no suffix or regex matching, and sends Vary Origin.

**Verification:** A test per forbidden case.

### HDR-01 [Medium] (applies: always, verify: test)

**Requirement:** Security headers are set. HSTS max-age is at least one year with includeSubDomains. The CSP is default-src 'none' and frame-ancestors 'none' for APIs, or nonce-based for HTML. Responses also send nosniff, Referrer-Policy, framing denied, Permissions-Policy, COOP and CORP.

**Verification:** A header test asserting exact values.

### CSRF-01 [High] (applies: cookies, verify: test)

**Requirement:** When cookies authenticate, state-changing requests require SameSite plus a CSRF token or an Origin check, and text/plain JSON bodies are rejected.

**Verification:** A CSRF test.

### TLS-01 [High] (applies: always, verify: config)

**Requirement:** TLS 1.2 or higher only; plain HTTP is refused or redirected; trust proxy is configured so the client IP and protocol cannot be spoofed.

**Verification:** Configuration tests.

## nextjs

### NEXT-01 [Critical] (applies: nextjs, verify: test)

**Requirement:** Every "use server" export performs authentication, authorization and a schema parse inside the action itself.

**Verification:** A generated test enumerates server actions and checks each.

### NEXT-02 [Critical] (applies: nextjs, verify: test)

**Requirement:** Middleware is not the authorization boundary. Authorization is re-checked in route handlers or the data-access layer; Next.js is patched against CVE-2025-29927; x-middleware-subrequest is stripped at the edge.

**Verification:** A bypass test plus a version check.

### NEXT-03 [Critical] (applies: nextjs, verify: scan)

**Requirement:** No secrets in NEXT_PUBLIC_* variables or .next/static output. Server modules import server-only, and Server Components never pass full database rows to client components.

**Verification:** A build-artifact secret scan plus Semgrep.

### NEXT-04 [High] (applies: nextjs, verify: config)

**Requirement:** poweredByHeader is false; production browser source maps are off; serverActions.allowedOrigins is set; images.remotePatterns is tight; per-user data never enters the shared cache; rewrites never proxy to internal hosts.

**Verification:** A configuration test reads next.config.

## server

### SRV-01 [High] (applies: express-fastify, verify: config)

**Requirement:** helmet is enabled, trust proxy is set, every parser has a body limit, query-string parser limits are set, Fastify schemas set additionalProperties false without silent removal, and the error handler never returns stacks.

**Verification:** Configuration tests.

## logging

### LOG-01 [High] (applies: always, verify: test)

**Requirement:** The logger redacts by allowlist. ORM query logging is off or parameter-redacted in production, and database errors are scrubbed before reaching error tracking.

**Verification:** A test logs a request carrying a token, password and cookie and asserts all three are redacted.

### AUD-01 [High] (applies: always, verify: test)

**Requirement:** An append-only audit trail (who, what, when, where, target, result, request ID) records authentication events, authorization denials, role changes, admin actions, exports, deletions and secret or configuration changes. It is written to a sink the app cannot delete from, with a defined retention.

**Verification:** A test per event type.

## secrets

### SEC-01 [Critical] (applies: always, verify: scan)

**Requirement:** Secrets live only in a secret manager, never in the repository, image, bundle, logs or snapshots. .env files are git- and docker-ignored; leaked secrets are rotated, not just deleted.

**Verification:** gitleaks over full history once, then on every diff, plus a pre-commit hook.

### SEC-02 [High] (applies: always, verify: evidence)

**Requirement:** Rotation of JWT keys, database credentials and API keys is documented and has been performed.

**Verification:** Dated evidence of a completed rotation.

## supply-chain

### SUP-01 [High] (applies: always, verify: scan)

**Requirement:** The lockfile is committed and installs are frozen; install scripts are allowlisted; registry signatures are verified. Every AI-added package is checked for existence, age, maintainers and downloads. Updates are grouped weekly with a minimum release age, and an SBOM is produced. CI fails on High or Critical vulnerabilities with an available fix.

**Verification:** The osv-scanner, lockfile-lint and npm audit signatures CI jobs.

### SUP-02 [High] (applies: always, verify: config)

**Requirement:** Actions are pinned by commit SHA; GITHUB_TOKEN has least privilege; there is no unsafe pull_request_target; no self-hosted runners on public repositories; branch protection requires CODEOWNERS on security/ and docs/decisions.md.

**Verification:** Semgrep rule groundwork-gha-unpinned-action, plus a repository settings check.

## runtime

### RUN-01 [High] (applies: container, verify: scan)

**Requirement:** The container image is minimal, pinned by digest and built multi-stage. It runs as non-root with a read-only filesystem, dropped capabilities and no-new-privileges, NODE_ENV production, an LTS Node version, resource limits and a HEALTHCHECK.

**Verification:** hadolint, trivy config and image scans, and manifest assertions.

## database

### DB-ROLE-01 [Critical] (applies: always, verify: test)

**Requirement:** The application role has DML only. It cannot run DDL, owns nothing, has no TRUNCATE, TRIGGER or REFERENCES, and is not superuser, BYPASSRLS or CREATEROLE. Separate migration and read-only roles exist, and PUBLIC is revoked on the public schema.

**Verification:** A test connects as the app role and asserts DDL fails; a grants snapshot is diffed in CI.

### DB-RLS-01 [Critical] (applies: multi-tenant, verify: test)

**Requirement:** Every tenant table has ENABLE and FORCE ROW LEVEL SECURITY, with policies for all operations and WITH CHECK on writes. The tenant is set with SET LOCAL inside a transaction, and the app role does not own the tables.

**Verification:** A CI query fails on any tenant table without RLS or FORCE; cross-tenant tests per table and operation.

### DB-CONN-01 [High] (applies: always, verify: config)

**Requirement:** The database connection uses sslmode verify-full with a pinned CA; the database is not publicly reachable; total pool size across instances and jobs stays below max_connections; the pooler mode suits prepared statements and SET LOCAL.

**Verification:** A configuration test plus infrastructure evidence.

### DB-TO-01 [High] (applies: always, verify: test)

**Requirement:** The app role has statement_timeout, lock_timeout and idle_in_transaction_session_timeout set; ORM transaction timeouts are set.

**Verification:** A test reads the role settings.

### DB-ENC-01 [High] (applies: always, verify: evidence)

**Requirement:** Encryption at rest is verified, including backups. High-sensitivity columns use envelope encryption with blind indexes for lookups. Passwords and tokens are hashed, never encrypted.

**Verification:** Tests for column encryption plus infrastructure evidence.

### DB-PII-01 [High] (applies: always, verify: test)

**Requirement:** Every PII column is listed in security/pii.yaml. Retention jobs run. Erasure is a hard delete or anonymization that also covers logs, search indexes and processors, and a data export exists.

**Verification:** Retention and erasure tests plus a pii.yaml coverage check.

### DB-BAK-01 [Critical] (applies: always, verify: evidence)

**Requirement:** Point-in-time recovery is enabled with a defined RPO and RTO. Backups are encrypted, held in a separate account, immutable and access-restricted. A restore has actually been performed.

**Verification:** Dated evidence of a restore test with its duration.

### DB-ORM-01 [High] (applies: always, verify: scan)

**Requirement:** There are no unscoped updateMany or deleteMany calls, no nested writes that allow relation hijacking, no implicit cascades on tenant data and no client extensions that bypass filters.

**Verification:** Semgrep rule groundwork-prisma-unscoped-bulk-write, plus tests.

### DB-INV-01 [High] (applies: always, verify: test)

**Requirement:** Race-prone invariants are database constraints: case-insensitive unique email, idempotency keys, one active subscription, stock never below zero. Read-modify-write uses FOR UPDATE, SERIALIZABLE with retry, or a version column.

**Verification:** A concurrency test per invariant (N parallel requests; the invariant holds).

### DB-TYPE-01 [High] (applies: always, verify: test)

**Requirement:** Money is stored as integer minor units or fixed-precision numeric with its currency, never float, real or double, and arithmetic never passes through JavaScript floats. Timestamps are timestamptz (UTC) and serialized as RFC 3339 with an offset.

**Verification:** A schema test queries information_schema and fails on any float, real or double precision column and any timestamp without time zone column, plus a test that rounds a known split (for example 10.00 / 3) to the documented rule.

### DB-MIG-01 [High] (applies: always, verify: scan)

**Requirement:** Every migration sets lock and statement timeouts, builds indexes CONCURRENTLY, adds NOT NULL via NOT VALID then VALIDATE, avoids table rewrites, uses expand-then-contract for renames and drops, has a rollback plan and runs only as the migration role.

**Verification:** squawk in CI plus a schema drift check.

### DB-LOG-01 [Medium] (applies: always, verify: evidence)

**Requirement:** log_statement is not all; pg_stat_statements is restricted; audit logging is on for DDL and role changes; no unneeded extensions are installed.

**Verification:** A query check plus evidence.

### DB-SEED-01 [High] (applies: always, verify: test)

**Requirement:** Seeds and fixtures contain no real PII or credentials, the seed script refuses to run in production, and any production snapshot is anonymized.

**Verification:** A seed guard test plus a fixture scan.

## reliability

### REL-01 [Critical] (applies: always, verify: test)

**Requirement:** Every state-changing request is retry-safe. Create and payment POSTs accept idempotency keys, stored with the response, scoped to the user and expiring, and are backed by database unique constraints.

**Verification:** A test sends the same request twice, concurrently and sequentially, and asserts one effect and identical responses.

### REL-02 [High] (applies: always, verify: test)

**Requirement:** Side effects (email, webhooks, external sync, payment capture) go through a transactional outbox written in the same transaction as the change and delivered at least once to idempotent consumers.

**Verification:** Tests show rollback emits nothing, a crash mid-send redelivers and a duplicate delivery has one effect.

### REL-03 [High] (applies: always, verify: test)

**Requirement:** Every outbound call has a timeout, bounded jittered retries (idempotent operations only) and a circuit breaker. Failures of non-core dependencies degrade gracefully and never fail the core flow.

**Verification:** Tests with a fake adapter returning errors and timeouts.

### REL-04 [High] (applies: always, verify: test)

**Requirement:** Background jobs are idempotent, with retry limits, a dead-letter state, a lock or visibility timeout and an alert on dead-letter growth.

**Verification:** Tests run each job twice and simulate a crash.

### REL-05 [High] (applies: always, verify: scan)

**Requirement:** Database and API changes are expand, migrate, contract. Responses are additive within a version.

**Verification:** oasdiff breaking-change check in CI.

### REL-06 [Medium] (applies: always, verify: config)

**Requirement:** Every feature flag has an owner and an expiry no more than 30 days out.

**Verification:** groundwork check validates security/flags.yaml.

### REL-07 [High] (applies: always, verify: evidence)

**Requirement:** The money path has structured logs with request IDs, error tracking, per-route rate, error and duration metrics, and synthetic checks with alerts, each with a runbook entry.

**Verification:** Evidence links plus a configuration test.

### REL-08 [High] (applies: always, verify: test)

**Requirement:** Health and readiness endpoints exist and readiness checks the database. Graceful shutdown drains requests and jobs and then closes the pool.

**Verification:** Lifecycle tests.

### REL-09 [High] (applies: always, verify: test)

**Requirement:** Every external vendor (email, payments, storage, AI, SMS) sits behind a small port with a fake used in tests. No test calls a real vendor.

**Verification:** A test-environment network guard fails on unexpected outbound hosts.

## consistency

### DEC-01 [High] (applies: decisions, verify: test)

**Requirement:** Every rule in docs/decisions.md has exactly one implementation and a passing test, and code constants match the register.

**Verification:** CI cross-checks the decision IDs referenced by tests.

### DEC-02 [High] (applies: decisions, verify: evidence)

**Requirement:** Facts in docs/service-facts.md (retention, processors, deletion, regions) match actual behaviour and security/pii.yaml.

**Verification:** Tests plus the independent verification pass.

## incident

### IR-01 [Medium] (applies: always, verify: evidence)

**Requirement:** Authentication-anomaly alerts, a security.txt or security contact, and runbooks for key compromise and database credential leaks exist.

**Verification:** Evidence links.

## ci-cost

### CI-01 [Medium] (applies: always, verify: config)

**Requirement:** CI has an Actions spending limit, timeout-minutes on every job, concurrency cancellation on PR workflows and short artifact retention.

**Verification:** Semgrep rule groundwork-gha-job-without-timeout, plus repository billing settings evidence.
