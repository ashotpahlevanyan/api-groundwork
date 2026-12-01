# Independent verification (Phase 8)

Spawn the `groundwork:verifier` agent. Give it only the repository and this file, not your findings or conclusions, so the work is not grading itself.

The verifier must:

1. **Rebuild the entry-point inventory and threat model from scratch,** then diff them against `security/threat-model.md` and `tests/BEHAVIORS.md`. Any entry point missing from the authorization matrix is a finding.
2. **Re-run everything:** the test suite, `groundwork check`, Semgrep with the Groundwork rules, gitleaks over the full history, and the dependency scan.
3. **Prove the regression tests:** for each Critical or High finding marked fixed in `audit/findings.md`, check out the pre-fix commit and confirm the regression test fails there.
4. **Confirm every NA justification** for a Critical or High control. For example, "no uploads" means a search finds no multipart parser and no upload route.
5. **Check DEC-02:** facts in `docs/service-facts.md` (retention, processors, deletion, regions) match the code and `security/pii.yaml`.
6. **Report** a table of new findings with severities from the rubric, and a table of confirmed or contradicted claims.

Any new Critical or High finding reopens Phase 3. The audit is done only when the verifier reports none and `groundwork check` exits 0.
