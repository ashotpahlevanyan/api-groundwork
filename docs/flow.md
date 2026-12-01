# Groundwork in 10 sentences

1. A developer installs the Groundwork plugin in Claude Code and opens an AI-built API repository.
2. The scope skill cuts the API to what the business needs and records every business rule once in `docs/decisions.md`.
3. The audit skill runs `groundwork init`, which writes `security/baseline.yaml` with one entry per catalog control.
4. Claude fixes each failing control test-first and points its baseline entry at the test or CI job that proves it.
5. While Claude works, the guard hook denies destructive commands against non-test databases and Claude-approved exceptions, and asks before suppressions or edits to `@security` tests.
6. `groundwork check` reads the baseline, exceptions and flags and blocks when a Critical or High control is not proven.
7. Only a human can approve a risk exception, and every exception, flag and piece of evidence expires.
8. A verifier agent that never sees the auditor's conclusions re-checks the work from scratch.
9. The reusable workflows run the check, the Semgrep rules and pinned, checksum-verified scanners in budget-capped CI tiers, and the deploy gate requires them green.
10. Once a project is clean, the template skill extracts it into a starter so the next project begins at the same baseline.

```mermaid
flowchart LR
  P[plugin skills] --> B[(security/baseline.yaml)]
  G[guard hook] -. guards .-> P
  B --> C{{groundwork check}}
  K[catalog] --> C
  C --> CI[reusable CI tiers]
  CI --> D[deploy gate]
  P --> V[verifier agent]
  P --> T[template]
```

Every sentence maps to code: 1 `.claude-plugin/`, 2 `skills/scope`, 3 `toolkit/src/init.ts`, 4 `skills/audit`, 5 `hooks/guard.mjs`, 6 `toolkit/src/check.ts`, 7 `check.ts` `validateException` and `checkFlags`, 8 `agents/verifier.md`, 9 `.github/workflows/{pr,main,weekly,gate}.yml` and `toolkit/ci/`, 10 `skills/template`.
