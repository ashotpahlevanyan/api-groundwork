# Service facts pack (`docs/service-facts.md`)

Plain-language facts for the lawyer who drafts the terms of use and privacy policy. **Every fact links to its decision ID and to the code that implements it.** A fact with no implementation is a contradiction, not a fact.

## Sections

1. **What the service does** and who it is for.
2. **Data collected:**
   - each data type and why it is collected
   - legal basis (proposed; the lawyer confirms)
   - storage location and region
3. **Processors:** each third party that receives data, what it receives, and its region.
4. **Retention, deletion and export,** per data type, including backups, logs and processors.
5. **Payments:** pricing model, refunds, cancellation and its effects, failed payments.
6. **Usage limits** and what happens when they are exceeded.
7. **User obligations and prohibited use.**
8. **Suspension and termination:** by the service and by the user, and what happens to the data.
9. **Availability and support** promises, if any.
10. **Jurisdictions served,** and the obligations the lawyer must confirm for each.

## Drafting terms

If asked, draft the terms of use and privacy policy **from this pack only**, marked `DRAFT — FOR LEGAL REVIEW`. Every clause traces to a decision ID. A clause with no backing decision is flagged, never invented.

## Keeping it true

Add a PR checklist line, or CODEOWNERS on `docs/decisions.md`: a change that touches a business rule updates `docs/decisions.md` and `docs/service-facts.md` in the same PR. The audit's control DEC-02 checks the facts against actual behaviour.
