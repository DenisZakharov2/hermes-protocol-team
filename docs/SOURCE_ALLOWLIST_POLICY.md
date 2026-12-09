# Source Allow-list Policy

**Version:** 1.0.0  
**Last Updated:** 2026-11-25  
**Status:** Active — governs `research_output.sources[].url` validation in CI and runtime

---

## Purpose

This document defines the policy for managing the **source allow-list** used by the `multi-source-researcher` agent and validated by `scripts/validate-json.mjs`. The allow-list ensures that only trusted, official sources are referenced in research outputs, preventing SSRF (Server-Side Request Forgery) and data quality issues.

The allow-list is stored at `schemas/common/source-allowlist.json` and is **committed to the repository** so that SSRF validation is reproducible in CI without external dependencies.

---

## Allow-list File Format

```json
{
  "$comment": "Policy description...",
  "version": "1.0.0",
  "allowed_domains": [
    "cbr.ru",
    "gov.ru",
    ...
  ]
}
```

- **version**: Semantic version of the allow-list policy. Increment on every change.
- **allowed_domains**: Array of domain names (ASCII, lowercase). Subdomains are automatically allowed (e.g., `www.cbr.ru`, `api.cbr.ru` match `cbr.ru`).

### Validation Rules (enforced by `loadSourceAllowlist()` in `validate-json.mjs`)

1. Must be a non-empty array
2. Each domain must be a non-empty string
3. Domain must not start or end with `.`
4. Domain must match `^[a-z0-9.-]+$` (ASCII letters, digits, hyphen, dot)
5. Domains are normalized to lowercase before storage

---

## Criteria for Adding a Domain

A domain may be added to the allow-list **only if all** of the following criteria are met:

| Criterion | Requirement |
|-----------|-------------|
| **Official Status** | Domain belongs to an official government body, regulator, central bank, statistical agency, or recognized legal reference system in the Russian Federation |
| **Content Type** | Publishes primary regulatory texts (laws, decrees, Central Bank regulations), official statistics, or authoritative legal commentary |
| **Stability** | Domain has been active for ≥ 2 years; no history of hijacking, expiration, or content injection |
| **HTTPS** | Serves content exclusively over HTTPS with valid TLS certificate |
| **No User-Generated Content** | Domain does not host user-generated content, public file sharing, URL shorteners, or open redirects |
| **No Punycode/IDN** | Domain is ASCII-only. Internationalized domain names (IDN) must be converted to Punycode before submission; the allow-list stores only ASCII |

### Approved Categories (non-exhaustive)

| Category | Examples |
|----------|----------|
| **Central Bank of Russia** | `cbr.ru`, `cbr.ru` subdomains |
| **Federal Government Portals** | `gov.ru`, `pravo.gov.ru`, `minfin.ru`, `economy.gov.ru`, `rosstat.gov.ru` |
| **Judicial System** | `vsrf.ru` (Supreme Court), `asrf.ru` (Arbitration Courts), `ksrf.ru` (Constitutional Court) |
| **Legal Reference Systems** | `consultant.ru`, `garant.ru` (official legal databases) |
| **Authoritative Financial Media** | `rbc.ru`, `banki.ru` (only for market data/analytics, not opinion) |
| **Specialized Industry Sources** | `frankrg.com` (banking analytics), `tadviser.ru` (IT/tech market research) |

---

## Process for Adding a Domain

1. **Create an Issue**  
   Title: `allow-list: add <domain>`  
   Template:

   ```markdown
   ## Domain
   <domain-name>

   ## Category
   [ ] Central Bank / Regulator
   [ ] Federal Government Portal
   [ ] Judicial System
   [ ] Legal Reference System
   [ ] Authoritative Financial Media
   [ ] Specialized Industry Source
   [ ] Other (explain)

   ## Justification
   - Official status / authority:
   - Content type (primary regulation, statistics, legal commentary, market data):
   - Stability evidence (age, TLS, no incidents):
   - Confirmation: no UGC, no URL shorteners, no open redirects:
   - ASCII domain (no IDN/Punycode needed): Yes/No
   ```

2. **Security Review**  
   At least one maintainer with `security-review` label approval must:
   - Verify domain ownership (WHOIS, certificate transparency logs)
   - Confirm HTTPS-only, no mixed content
   - Check for open redirects, subdomain takeover risks
   - Validate against SSRF criteria (not localhost, private IP ranges, link-local)

3. **Pull Request**  
   - Edit `schemas/common/source-allowlist.json`
   - Increment `version` (patch for additions, minor for removals)
   - Add domain in alphabetical order
   - PR description must link the issue

4. **CI Validation**  
   The PR must pass:
   - `npm run validate` (includes allow-list schema validation)
   - `npm test` (includes negative fixtures for SSRF/allow-list bypass)
   - CodeQL scan

5. **Merge**  
   Squash merge to `main`. The updated allow-list takes effect immediately on next CI run.

---

## Process for Removing a Domain

Domains may be removed if:

- The organization ceases to exist or loses official status
- Domain is compromised, hijacked, or expires
- Content quality degrades below criteria (e.g., becomes UGC platform)
- Domain is superseded by a new official domain

**Removal Process:** Same as addition (Issue → Security Review → PR → CI → Merge), but version bump is **minor** (e.g., `1.0.0` → `1.1.0`).

---

## Punycode / IDN Handling

- The allow-list stores **only ASCII domains** (e.g., `xn--80ak6aa92e.com` for `президент.рф`)
- Before validation, `research_output.sources[].url` hostnames are normalized via `new URL(url).hostname` (which returns Punycode for IDN)
- **Do not** add Unicode domains directly to the allow-list — convert to Punycode first
- Example: `президент.рф` → `xn--d1abbgf6aiiy.xn--p1ai`

---

## Runtime Integration

1. **CI / Validation**  
   `scripts/validate-json.mjs` loads `schemas/common/source-allowlist.json` at startup. The `SOURCE_ALLOWLIST` constant is a `Set<string>` of normalized domains.

2. **Runtime Memory (Hermes Agent)**  
   `npm run init:memory` copies the allow-list to `memory/domain_knowledge/sources/allowlist.json` for agent runtime access. This copy is **not committed** (gitignored).

3. **Agent Skill**  
   `skills/multi-source-researcher/SKILL.md` requires the agent to:
   - Check `source-allowlist.json` before adding a source
   - Reject sources with hosts not in the allow-list
   - Report `source_id` and `url` for audit trail

---

## Negative Fixtures (Regression Tests)

The following test fixtures in `tests/fixtures/invalid/` enforce the policy:

| Fixture | Validates |
|---------|-----------|
| `research-output-url-not-in-allowlist.json` | Domain not in allow-list → rejected |
| `research-output-url-allowlist-lookalike.json` | Substring match (e.g., `cbr.ru.evil.com`) → rejected |
| `research-output-ssrf-localhost.json` | `localhost` / `127.0.0.1` → rejected |
| `research-output-ssrf-private-ip.json` | RFC1918 private IPs → rejected |
| `research-output-ssrf-linklocal.json` | `169.254.x.x` → rejected |
| `research-output-ssrf-cgnat.json` | `100.64.x.x` (CGNAT) → rejected |
| `research-output-ssrf-unique-local-v6.json` | `fc00::/7` (ULA) → rejected |
| `research-output-ssrf-linklocal-v6.json` | `fe80::/10` (link-local IPv6) → rejected |
| `research-output-ssrf-ipv4-mapped.json` | `::ffff:a.b.c.d` (IPv4-mapped IPv6) → rejected |
| `research-output-url-ip-literal.json` | IP literal as host → rejected |
| `research-output-url-userinfo.json` | `user:pass@host` → rejected |
| `research-output-url-http-not-https.json` | HTTP instead of HTTPS → rejected |

---

## Changelog

| Version | Date | Change |
|---------|------|--------|
| 1.0.0 | 2026-11-25 | Initial policy document. Allow-list: 15 domains (cbr.ru, gov.ru, pravo.gov.ru, minfin.ru, economy.gov.ru, rosstat.gov.ru, consultant.ru, garant.ru, vsrf.ru, asrf.ru, ksrf.ru, rbc.ru, banki.ru, frankrg.com, tadviser.ru) |

---

## References

- **Allow-list file:** `schemas/common/source-allowlist.json`
- **Validator implementation:** `scripts/validate-json.mjs` → `loadSourceAllowlist()`, `isAllowedSourceHost()`, `isForbiddenIpv4()`, `isForbiddenIpv6()`
- **Agent skill:** `skills/multi-source-researcher/SKILL.md`
- **Test fixtures:** `tests/fixtures/invalid/research-output-*.json`
- **Manifest:** `tests/fixtures/invalid/manifest.json`
