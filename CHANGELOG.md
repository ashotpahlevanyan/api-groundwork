# Changelog

All notable changes are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `DB-TYPE-01` (High): money is never stored or computed as a float, and timestamps are `timestamptz` serialized as RFC 3339.
- `AUTHN-10` (High, `oauth` context): OAuth/OIDC sign-in uses code flow with PKCE, single-use session-bound state, a checked nonce, and links accounts by issuer and subject, never by an unverified email.

## [0.1.0] - 2026-11-30

### Added

- Claude Code plugin with four skills: `scope`, `audit`, `template` and `pr-review`. It also includes an independent `verifier` agent and a `PreToolUse` guard hook covering destructive DB commands, scanner suppressions, protected `@security` tests and AI-approved exceptions.
- Control catalog with 77 controls (16 Critical, 50 High, 11 Medium) across security, database, reliability, business-rule consistency and CI cost.
- `groundwork` CLI (`init`, `check`, `catalog`), with text, Markdown and JSON reports, bundled into the plugin as a single dependency-free file.
- Semgrep rule pack: 16 rules with annotated tests, covering raw SQL, ORM operator injection, prototype pollution, command injection, path traversal, ReDoS, SSRF, TLS bypass, open redirects, JWT misuse, unscoped bulk writes, unpinned actions and jobs without timeouts.
- Reusable, budget-capped GitHub Actions workflows: `pr`, `main`, `weekly` and the deploy `gate`.
- Checksum-verified installer for pinned scanner versions.
- Example consumer project, plus adoption, approach and architecture docs.
