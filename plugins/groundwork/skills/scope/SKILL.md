---
name: scope
description: Groundwork step 1. Cut an AI-built API down to what the business needs now, restructure it into a simple modular architecture, and make the code, policies and terms of use agree. Use before hardening or testing an API, or when asked to simplify, remove unneeded features, explain the system in plain language, or prepare facts for terms of use.
---

# Groundwork: scope and simplify (step 1 of 3)

Order: **scope** → audit → template. Hardening code that is about to be deleted is waste, so this runs first.

**Goal.** Shrink the API to what the business needs now. Restructure what remains into a simple, reusable shape. Make every business rule decided once, implemented once, and stated the same way everywhere, including the terms of use.

## Ground rules

- **The owner decides; you propose with evidence.** Classifications, rule decisions and contradiction resolutions need explicit approval. Never decide a business or legal question yourself.
- **Default is "not needed".** A capability stays only if it serves the money path or core job, a current paying or committed customer, or a legal or security requirement. "Might be useful" is not a reason.
- **Later means removed.** Parked features leave the codebase. They survive only as a git tag plus a note in `docs/parked.md`.
- **Removal is staged:** tag → unroute or flag off → tests green → delete. Never drop tables or data without an export and explicit approval.
- Only local or test databases. If the environment points anywhere else, stop. The plugin's guard hook enforces this for destructive commands.
- One concern per commit. Structural refactors keep behaviour unchanged and the suite green.
- You are not a lawyer. Produce facts and contradictions for a lawyer. Mark any terms or policy text DRAFT — FOR LEGAL REVIEW.
- At each **STOP**, prepare the material, recommend an option, and wait. If the user is away, do not proceed on assumed approval.

## Files

- Living docs, updated in the same PR as related code changes:
  - `docs/flow.md`: the system in at most 10 sentences, plus a diagram
  - `docs/architecture.md`: the target structure and conventions
  - `docs/decisions.md`: the business-rule register
  - `docs/service-facts.md`: facts for the terms of use and privacy policy
  - `docs/parked.md`: what was parked and why
  - `docs/adr/`: decision records
- Working reports live in `audit/scope/`.

## Phases

1. **Business core interview.** At most ~10 questions; record answers in `audit/scope/core.md`. Read `references/interview.md` for the questions.
2. **Capability inventory from code, not docs.** List every entry point, job, cron, webhook, table, integration, flag and config option, grouped into capabilities, with usage evidence. Write `audit/scope/inventory.md`. The format is in `references/classify.md`.
3. **Classify** each capability Core, Supporting, Later or Cut using `references/classify.md`. **STOP:** present the table. The user may approve it all at once.
4. **The 10-sentence test.** Write `docs/flow.md`: the whole API in at most 10 plain sentences a non-engineer can follow, plus a Mermaid diagram with at most about 12 boxes. Every sentence maps to code; every Core or Supporting capability maps to a sentence. If it doesn't fit, list what forces the extra sentences. Each item is a feature to reclassify or complexity to remove.
5. **Target architecture.** Read `references/architecture.md`, then write `docs/architecture.md` and `audit/scope/simplify.md` (each change with a before/after sketch). **STOP:** the user approves.
6. **Decision register.** Read `references/decisions.md`, then write `docs/decisions.md`: every business rule, with the owner's decision, one implementation and one test. Undecided rules go to the user.
7. **Contradiction check.** Compare every rule across code, the register, UI copy, emails, API docs and policy drafts, following `references/decisions.md`. **STOP:** the user decides which version is true for each contradiction. Then align everything to it and add a test asserting the decided behaviour.
8. **Execute**, in dependency order:
   - Later and Cut: tag `parked/<feature>`, unroute, check the suite and core flow still pass, then delete the code, tests, config, flags, dependencies and docs. Tables need an export, a migration and the user's approval.
   - Simplifications: one per commit, behaviour unchanged.
   - Then refresh OpenAPI, the generated SDK and `docs/flow.md`.
9. **Service facts pack.** Write `docs/service-facts.md` following `references/service-facts.md`. Every fact links to a decision ID and to its code.

## Definition of done

- Every capability is classified and approved, and every Later or Cut item is removed (tagged and noted if parked).
- `docs/flow.md` is 10 sentences or fewer and maps both ways to the code.
- The target architecture is in place: module boundaries are lint-enforced, entity schemas are defined once and everything else is generated from them, cross-cutting concerns live in `platform/`, and no infrastructure was added without approval.
- Zero UNDECIDED rules (or each explicitly accepted as open by the user). Every rule has one implementation and a test.
- Zero open contradictions.
- `docs/service-facts.md` is complete, with every fact linked to code.

**Final message:**
- the 10-sentence flow
- a before/after table: endpoints, tables, integrations, dependencies, LOC, tests, CI minutes
- the decisions the user still owes
- next step: `/groundwork:audit`
