# Changelog

All notable changes are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `DB-TYPE-01` (High): money is never stored or computed as a float, and timestamps are `timestamptz` serialized as RFC 3339.
- `AUTHN-10` (High, `oauth` context): OAuth/OIDC sign-in uses code flow with PKCE, single-use session-bound state, a checked nonce, and links accounts by issuer and subject, never by an unverified email.
- Groundwork applied to itself: `docs/flow.md` (10 sentences), `docs/decisions.md` (every enforced rule with one implementation and a tagged test, checked in CI), `docs/service-facts.md`, `docs/incident-response.md`, and this repository's own `security/baseline.yaml`, checked in CI.
- Semgrep rules for GitHub Actions script injection, `pull_request_target` checkouts of PR code, `permissions: write-all` and container images not pinned by digest.
- `k6` in the checksum-verifying installer.

### Changed

- **Breaking:** a PASS verifier must now resolve. `ci:<workflow>[/<job>]` must name a workflow in `.github/workflows` (and its job, unless it calls a reusable workflow), `semgrep:<rule-id>` must name a rule in the shipped pack or the project's `.semgrep/`, `semgrep/` or `tools/semgrep/`, and a path must be a regular file. `scan:`, `job:` and URL verifiers are rejected.
- **Breaking:** `max_evidence_age_days` must be a whole number from 1 to 365, and declared contexts must exist in the catalog.
- Exceptions reject AI, bot and placeholder approvers written in any form (`ClaudeAI`, `Claude_Code`, `TBD`); feature flags can't be created in the future.
- `init --force` replaces only the baseline and never overwrites `exceptions.yaml` or `flags.yaml`. `init` accepts the contexts of the catalog it's given.
- The guard hook checks every database URL in a command (with libpq overrides), treats self-targeting commands as unknown, recognizes more destructive SQL, Mongo, Redis and script forms, only matches SQL inside a database client, guards shell writes to governance, ignore and `@security` files, compares whole-file approver values, counts suppressions, covers `NotebookEdit` and ignores Markdown.
- The PR workflow runs the baseline check before any project code, and loads only rule files.
- The deploy gate counts only weekly runs on the default branch.
- Semgrep and Schemathesis install from hash-locked requirement files; lockfile-lint and the CycloneDX generator are pinned to exact versions; Postgres, hadolint and ZAP images are pinned by digest.
- TypeScript rules catch SQL through member chains or built in a variable, `spawnSync`/`execFile` with `shell: true`, `jwt.verify` with a callback, and Koa, Next.js and `URL` request sources.

### Removed

- The `GROUNDWORK_CATALOG` environment override (a step earlier in CI could use it to swap the catalog). Use `--catalog`.
- `scripts/configure.sh`: the placeholders it replaced are gone.

### Fixed

- The example's weekly load test called the npm package `k6`, which is a placeholder, not Grafana k6.
- `SECURITY.md` pointed reporters at private vulnerability reporting, which was disabled on the repository.

## [0.1.0] - 2026-11-30

### Added

- Claude Code plugin with four skills: `scope`, `audit`, `template` and `pr-review`. It also includes an independent `verifier` agent and a `PreToolUse` guard hook covering destructive DB commands, scanner suppressions, protected `@security` tests and AI-approved exceptions.
- Control catalog with 77 controls (16 Critical, 50 High, 11 Medium) across security, database, reliability, business-rule consistency and CI cost.
- `groundwork` CLI (`init`, `check`, `catalog`), with text, Markdown and JSON reports, bundled into the plugin as a single dependency-free file.
- Semgrep rule pack: 16 rules with annotated tests, covering raw SQL, ORM operator injection, prototype pollution, command injection, path traversal, ReDoS, SSRF, TLS bypass, open redirects, JWT misuse, unscoped bulk writes, unpinned actions and jobs without timeouts.
- Reusable, budget-capped GitHub Actions workflows: `pr`, `main`, `weekly` and the deploy `gate`.
- Checksum-verified installer for pinned scanner versions.
- Example consumer project, plus adoption, approach and architecture docs.
