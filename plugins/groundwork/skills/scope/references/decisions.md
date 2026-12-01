# Decision register and contradiction check

## Register (`docs/decisions.md`)

One row per business rule:

`ID | rule in plain words | decided by | rationale | single implementation (file:symbol) | test | stated in (UI, emails, docs, ToU, privacy)`

Always cover these categories:

- **Accounts:** who may sign up (age, country, business or consumer), verification
- **Money:** pricing, trials, billing cycle, refunds, cancellation and its effects, failed payments
- **Usage:** limits and quotas, and what happens when they are exceeded
- **Content:** who owns user content, and the licence granted to the service
- **Data:** what is collected and why; processors and their regions (hosting, email, analytics, payments, AI)
- **Retention:** per data type; deletion on request and after account closure; export
- **Enforcement:** suspension and termination by either side, and what happens to the data
- **Service:** availability and support promises; liability
- **Changes:** how users are told about price or terms changes

Rules:

- **One rule, one implementation,** in the config or policy modules from the target architecture. Every other place references it.
- A rule without an owner decision is **UNDECIDED** and goes to the user. Never pick for them.
- Behaviour nobody decided (an AI default) must be confirmed, changed or removed. It cannot stay implicit.
- Tests reference the decision ID (for example `// decision: DEC-REFUND-01`), so CI can check every rule is tested (control DEC-01).

## Contradiction check

Compare each rule across:

1. actual code behaviour (read the code; where cheap, prove it with a test)
2. `docs/decisions.md`
3. UI copy, emails and error messages
4. API docs and OpenAPI
5. terms of use, privacy policy and marketing claims
6. other code paths: create vs update validation, different limits on two endpoints, statuses that mean different things in different modules

Typical contradictions:

- "We delete your data on request", but deletion is soft only, or data persists in backups, logs or processors without disclosure
- "Cancel anytime", but there is no cancel path, or billing continues after cancellation
- A stated retention period with no job enforcing it
- "We don't share data", but analytics, AI or email providers receive PII
- Stated prices or limits that differ from the code constants
- Age or country restrictions stated but not enforced at signup
- Termination terms with no implementation

Record each in `audit/scope/contradictions.md`:

`ID | sources in conflict | what each says | risk | options`

The user decides which version is true. Then align code, copy and drafts to it, and add a test asserting the decided behaviour.
