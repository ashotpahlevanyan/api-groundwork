# Decision register

Every rule Groundwork enforces, decided once, implemented once and tested once. Tests carry `// decision: <ID>`, and `toolkit/test/cli.test.ts` fails if an ID below has no test (control DEC-01, applied to this repository).

| ID | Rule | Decided by | Rationale | Implementation | Stated in |
|---|---|---|---|---|---|
| GW-SEV-01 | A control's severity comes from the catalog; a baseline that sets a different one is blocked. | maintainer | Severity downgrades are the easiest way to pass a gate without fixing anything. | `toolkit/src/check.ts` `resolveControl` | README principle 4, baseline header |
| GW-BLOCK-01 | A failing Critical or High control blocks; Medium and Low only warn, unless `--strict`. | maintainer | Block on what matters; let teams schedule the rest. | `toolkit/src/check.ts` `isBlockingSeverity` | README, `docs/architecture.md` |
| GW-PASS-01 | PASS needs a verifier: a file inside the repository that exists, or a `ci:`, `semgrep:`, `scan:`, `job:` or URL reference. Evidence controls need evidence plus a date instead. | maintainer | "Looks fine" is not proof. | `toolkit/src/check.ts` `checkPass` | audit skill, baseline header |
| GW-EVID-01 | Evidence expires after `max_evidence_age_days` (default 180, at most 365); future dates are rejected. | maintainer | Evidence of a backup restore or rotation goes stale. | `toolkit/src/check.ts` `checkPass`, `DEFAULT_EVIDENCE_AGE_DAYS` | README principle 4 |
| GW-NA-01 | NA on a control whose context the project declares (or an `always` control) needs a justification of at least 15 characters; Critical and High NAs are flagged for the verifier. | maintainer | NA is the quiet way to skip a control. | `toolkit/src/check.ts` `checkNotApplicable` | audit skill |
| GW-EXC-01 | A risk exception needs risk, compensating control, owner and a human approver, lasts at most 90 days and must be unexpired. | maintainer | Exceptions are debt with a due date, approved by someone accountable. | `toolkit/src/check.ts` `validateException`, `MAX_EXCEPTION_DAYS` | README principle 4, audit skill |
| GW-FLAG-01 | A feature flag needs an owner and lives at most 30 days. | maintainer | Flags are for rollout, not configuration. | `toolkit/src/check.ts` `checkFlags`, `MAX_FLAG_DAYS` | scope architecture reference, REL-06 |
| GW-X-01 | Project-specific controls use the `X-` prefix and declare severity, verify type and requirement; any other unknown ID is blocked. | maintainer | Catalog IDs are stable and owned by the catalog. | `toolkit/src/check.ts` `resolveControl` | baseline header |
| GW-INIT-01 | `init` starts every applicable control as FAIL and every control outside the declared contexts as NA, and refuses unknown contexts and overwrites without `--force`. | maintainer | A new baseline must start honest. | `toolkit/src/init.ts` | adoption guide |
| GW-GUARD-01 | The guard hook denies destructive database commands unless the target is a local `*_test` database, and asks when the target is unknown. | maintainer | AI agents have dropped real databases. | `plugins/groundwork/hooks/guard.mjs` `decide` | `docs/architecture.md`, audit safety reference |
| GW-GUARD-02 | The guard hook asks before a new scanner suppression or an edit to an `@security` file, and denies Claude filling in an exception approver. | maintainer | Suppressions and approvals are human decisions. | `plugins/groundwork/hooks/guard.mjs` `decide` | `docs/architecture.md`, audit skill |
| GW-GUARD-03 | The guard hook fails open on malformed input; CI is the hard gate. | maintainer | A broken hook must never wedge a session. | `plugins/groundwork/hooks/guard.mjs` main | `docs/architecture.md` |
| GW-PRIV-01 | The plugin's CLI and guard hook make no network calls, spawn no processes and collect no data; they only read the files and hook input they are given. | maintainer | Users run them inside private repositories; trust depends on them staying local. | `plugins/groundwork/bin/groundwork.mjs`, `plugins/groundwork/hooks/guard.mjs` | `docs/service-facts.md` |

Undecided: none.
