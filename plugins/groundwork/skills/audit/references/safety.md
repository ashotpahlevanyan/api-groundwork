# Safety rules (read before running anything)

The plugin's guard hook enforces the first, fourth and fifth rules mechanically. The rest are yours to follow.

1. **Test databases only.**
   - Add a code-level guard to the project's test setup: throw unless the database host is local or a container **and** the database name matches `/_test$/`. Every destructive helper (truncate, reset, seed) calls the same guard.
   - Stop and ask if the environment has a non-local `DATABASE_URL`, a production-looking host, or write-capable cloud credentials.
   - Never run `migrate reset`, `db push --force-reset` or `--accept-data-loss`, `DROP` or `TRUNCATE` outside a verified test database. The guard denies these against non-test databases and asks when the target is unknown.
2. **Active scans** (ZAP active, Schemathesis, k6) run only against local, the app started inside a CI job, or an environment the user names explicitly. Use sandbox keys, with outbound side effects (email, SMS, payments, webhooks) disabled or faked.
3. **A live secret found:** stop, tell the user, and require rotation. Never write the value into any file, report, commit message or chat.
4. **Never weaken security to make tests pass.** Test-only relaxations sit behind a test-environment check, and a test asserts they are absent in production builds. Scanner suppressions need a human-approved exception; the guard asks before you add one.
5. **Protected tests.** Files tagged `@security` (authorization, RLS, concurrency, reliability, regression tests) need approval to change. The guard asks before you edit them.
6. **Operational impact needs a rollout note and approval:** key or secret rotation, token-storage changes that log users out, new rate limits, strict schemas that start rejecting unknown keys, and any public behaviour change (status codes, response shape).
7. **One concern per commit.** Production fixes, test refactors and new tests go in separate commits. Every fix has a regression test shown failing first.
8. **Absent user at a STOP:** prepare everything, recommend an option, and wait.
