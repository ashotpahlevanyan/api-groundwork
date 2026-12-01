# Severity rubric (for findings not covered by a catalog control)

Catalog controls carry their own severity. Use this rubric for new findings. A downgrade must cite the rubric line it relies on.

**Critical**
- Unauthenticated or cross-tenant data access or modification
- Authentication bypass, remote code execution, SQL injection
- An exposed secret (repository, bundle, logs)
- The app database role is superuser or BYPASSRLS
- No backups, or backups never restored
- Money or data loss possible on retry or crash (duplicate charges, lost orders)

**High**
- Authenticated privilege escalation; IDOR within a tenant
- SSRF to internal hosts; stored XSS; open redirect in an auth flow
- No rate limit on login, reset or OTP; mass assignment of privileged fields
- A High or Critical dependency vulnerability with a fix available
- A tenant table without FORCE RLS; database TLS not verified
- Side effects that can be lost, or sent for rolled-back transactions
- Non-idempotent jobs; no alerting on the money path

**Medium**
- Missing security headers; verbose errors without secrets; weak timeouts
- Missing audit events; account or resource enumeration
- Expired feature flags; CI with no spending cap or job timeouts

**Low**
- Hygiene with no direct exploit path
