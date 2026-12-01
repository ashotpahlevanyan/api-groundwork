# Business core interview

Ask at most about 10 questions, grouped so the user can answer quickly. Record the answers verbatim in `audit/scope/core.md`. Record unknowns as open questions; never fill a gap with a guess.

1. **The product in one sentence.** Who is it for, and what job does it do for them?
2. **User types.** Which kinds of user exist today (e.g. customer, staff operator, admin)? Is anyone operating the system by hand?
3. **The money path.** Step by step, how does a user go from first visit to paying? Where does money move?
4. **What customers use.** Which features do current or committed customers actually use, or were promised in writing?
5. **Markets and jurisdictions.** Which countries are users in now, and where is data hosted? This drives obligations for the lawyer: for example GDPR for EU users, data-localization rules such as Russia's 152-FZ for Russian users, and local personal-data laws such as Armenia's.
6. **The next 3–6 months.** What must work, and what can explicitly wait?
7. **Integrations that matter.** Which third parties (payments, email, SMS, analytics, AI providers, storage) are required for the core flow, and which were added "just in case"?
8. **Non-negotiables.** Any promises already made publicly (pricing, refunds, deletion, uptime) that the code must honour?

Ask follow-ups only where an answer changes a classification.
