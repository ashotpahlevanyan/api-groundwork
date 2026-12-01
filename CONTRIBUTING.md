# Contributing

Thanks for helping. Groundwork holds itself to the rules it ships, so contributions do too.

## Setup

```bash
cd toolkit
npm ci
npm test            # CLI tests, including drift checks against generated files
npm run typecheck
npm run generate    # regenerate controls.md, the bundled CLI and the plugin copies
```

Semgrep rule tests: `semgrep --test toolkit/semgrep/rules`. Hook tests: `node --test "plugins/groundwork/hooks/test/*.test.mjs"`.

## Changing controls

Edit `toolkit/catalog/controls.yaml` only, then run `npm run generate`.

- Never reuse or renumber a control ID. Retire a control by keeping its ID and marking the change in the CHANGELOG.
- Adding a control is a breaking change for projects (their baselines must add it), so it ships in a minor release with a CHANGELOG note.
- Every control needs a verification that a project can actually automate or evidence.

## Adding a Semgrep rule

Add the rule to `toolkit/semgrep/rules/<language>.yaml`, with `metadata.control` naming the catalog control. Add `ruleid:` and `ok:` cases to the matching test file. A rule without both kinds of case won't be merged.

## Workflows

Pin actions to a full commit SHA with a version comment, set `timeout-minutes` on every job, and keep permissions minimal. CI runs actionlint and the Groundwork Actions rules on every change.
