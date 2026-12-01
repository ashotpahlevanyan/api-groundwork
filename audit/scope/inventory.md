# Scope: Groundwork applied to itself

The `groundwork:scope` skill run on this repository. Business core: **take an AI-built Node/Postgres API to a proven security and reliability baseline, and keep it there.** Every capability below either serves that core or is cut.

| Capability | Code | Evidence of use | Class |
|---|---|---|---|
| Control catalog | `toolkit/catalog/controls.yaml` | Source of every other artifact | Core |
| `groundwork check` (text, Markdown, JSON) | `toolkit/src/check.ts`, `render.ts` | Runs in `pr.yml`; Markdown goes to the job summary; JSON is the machine interface | Core |
| `groundwork init` | `toolkit/src/init.ts` | First step of the audit skill and adoption guide | Core |
| `groundwork catalog` | `toolkit/src/cli.ts` | Generates the plugin's `controls.md`; renders the Pro pack's catalog | Supporting |
| Guard hook | `plugins/groundwork/hooks/guard.mjs` | Enforces the safety rules while Claude works | Core |
| Skills: scope, audit, pr-review, template | `plugins/groundwork/skills/` | The method itself | Core |
| Verifier agent | `plugins/groundwork/agents/verifier.md` | Audit phase 8 (mandatory) | Core |
| Semgrep rule pack | `toolkit/semgrep/rules/` | Tier 1 SAST; dogfooded on this repo | Core |
| Reusable workflows pr/main/weekly/gate | `.github/workflows/` | The CI tiers consumers call | Core |
| Pinned, checksum-verified installer | `toolkit/ci/` | Every workflow installs scanners through it | Supporting |
| squawk, ZAP and lefthook configs | `toolkit/configs/` | Used by `pr.yml`, `main.yml` and the tier-0 hook | Supporting |
| Example consumer | `examples/consumer/` | CI proves a wired project passes `check`; its tests are illustrative placeholders | Supporting |
| `scripts/configure.sh` | — | Replaced owner placeholders after forking; there are none left | **Cut** (removed) |

Result: one capability cut, none parked. `docs/flow.md` covers every Core and Supporting capability in 10 sentences. Rules are in `docs/decisions.md` (zero undecided), facts in `docs/service-facts.md`.

## Contradictions found and resolved

| Where | Contradiction | Resolution |
|---|---|---|
| `SECURITY.md` vs repository settings | Told reporters to use private vulnerability reporting, which was disabled | Enabled |
| README principle 7 vs `toolkit/ci/install-tool.sh` | "checksum-verifies every tool", but Semgrep and Schemathesis install from PyPI by version only | See the audit findings |
| `renovate.json` vs repository | Weekly grouped updates configured, but the Renovate app is not installed | Owner action: install the app (SUP-01 stays FAIL until then) |
