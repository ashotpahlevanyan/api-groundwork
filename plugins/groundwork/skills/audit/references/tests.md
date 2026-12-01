# Test review, consolidation and gaps

The goal is fewer, stronger tests. Test count is not a metric. Behaviours covered, mutation score and CI minutes are.

## Behaviour matrix (`tests/BEHAVIORS.md`, kept in the repository)

One row per behaviour:

`entry point or module | behaviour | test(s) | layer | decision ID | tags`

Map every existing test to its rows.

## Protected tests (`@security`)

Security, authorization, RLS, concurrency, reliability and regression tests carry an `@security` tag in a comment.

- They are excluded from consolidation. Merging or deleting one needs per-test mutation proof that the replacement kills the same mutants.
- They must run against the real middleware and a real Postgres. Never mock authentication or the database in them.
- Vendor fakes are allowed only through the ports required by control REL-09.
- The plugin's guard hook asks before you edit a file containing `@security`.

## Classify every other test

| Class | Meaning | Action |
|---|---|---|
| Unique | Only test for a behaviour | Keep |
| Duplicate | Same behaviour and failure reason as another test | Merge or delete |
| Subsumed | Fully covered by a broader test | Delete |
| Variant | Same setup and action, different inputs | Merge into a table-driven test |
| Hollow | Asserts on mocks, only `toBeDefined`, whole-payload snapshots | Rewrite or delete |
| Wrong layer | Logic tested through HTTP and DB, or DB behaviour only with mocks | Move |
| Flaky or slow | Nondeterministic, or over 1 s without reason | Fix the root cause |

Decide with evidence: per-test coverage and mutation results. A test that kills no mutant beyond what other tests kill, and adds no unique branch coverage, is a removal candidate.

**STOP** before deleting or merging more than 5 tests, or before touching any `@security` test.

## Consolidate

- Table-driven tests for input variants. Scenario tests that assert status, body and database effect together.
- Named factories instead of copied setup.
- Isolation through transaction rollback, with one database per worker cloned from a migrated template database (`CREATE DATABASE ... TEMPLATE`). Migrations run once.
- No sleeps: use fake timers or bounded polling.
- **Gate after each batch:** branch coverage and mutation score must not drop, and no `BEHAVIORS.md` row may lose its last test. Log every removed or merged test in `audit/changelog.md`, with what now covers it.

## Fill gaps

Every entry point needs matrix rows for:
- the happy path, with output-schema validation
- invalid input (table-driven)
- 401, plus the full authorization matrix
- a mass-assignment attempt
- 404 and 409
- idempotency
- pagination edges
- the rate limit

Hot endpoints also need query-count assertions. Every decision needs its test, and every finding a regression test.

## Independence rule (for every new test, permanently)

Check `tests/BEHAVIORS.md` first:

1. **Is the behaviour already listed?** Extend that test with a table row or an assertion. Do not add a test.
2. **Same setup and action, different inputs?** Add a table row.
3. **Same flow, an extra outcome to check?** Add an assertion.
4. **Write a new test only if all four hold:**
   - the behaviour is new to the matrix
   - it needs a different setup or a different action
   - it fails for a different reason than any existing test
   - it sits at the lowest layer that can catch the bug
5. Update the matrix in the same commit.

Split a test by behaviour, never by input, once it passes about 5 unrelated assertions.
