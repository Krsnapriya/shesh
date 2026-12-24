# Phase 0 audit (24 Dec 2026), no code changed

Every row was checked in the repository or on the live site (commit 512d14e) on 24 Dec. **Built** = present and tested. **Partial** = present with a stated gap. **Missing** = absent. Nothing here is a certification.

## What Shesh is today
- **Server:** one Node file (`server.mjs`, 603 lines) with no npm dependencies, running on Vercel (bom1) as one function. Plus `channels/` (cases, auth, store, calls, WhatsApp, Sarvam agent, reviewer, regressions) and `providers/` (Gemini, VAANI, OCR).
- **Engine:** the conversation engine is shared by the browser and the server (`public/meaninglock.js`, `conversation.js`, `reconcile.js`, `casefile.js`).
- **Web front end:** the Next.js front end in `web/` is built ahead of time into `public/_next`. `npm audit` reports 0 vulnerabilities.
- **Storage:** Upstash Redis; values are sealed with AES-256-GCM (`channels/store.mjs`).
- **Phone line:** the helpline 080 6427 2179 runs on Sarvam's agent, and Shesh keeps its own record of each call.
- **The live site has no speech recognition and no language model on the server.** `/api/capabilities` reports provider none, so understanding there is by rules only. The Mac setup (VAANI, OCR) is a separate, optional deployment.

## Register

| # | Layer | Status | Evidence | Gap / defect | Priority |
|---|---|---|---|---|---|
| 1 | Citizen experience | Partial | Existing UI, Hindi/English/Telugu replies, editable transcript, PIN-free voice demo | Kannada replies not built (input only); Telugu/Kannada not reviewed by a native speaker; no measured budget-Android test | P2 |
| 2 | Conversation state machine | **Built** | `PHASES` + `stepSession`; invariants (a question is not consent, a refusal wins, settled ≠ received, unknown stays unknown) checked by 75 dialogues, stand-in models and Breaker (2,293 cases) | Invariants are tested, not formally proved; no generated property-based tests beyond Breaker fuzz | P2 |
| 2b | Concurrency / idempotency | Partial | Cases use `expectedSeq` (optimistic check); WhatsApp messages de-duplicated (`seenBefore`) | `expectedSeq` is read-then-write on Redis, not atomic: two simultaneous officer actions can still overwrite each other. Web turns carry state in the client, so there is no server race there | **P1** |
| 3 | Speech / AI | Partial | Gemini and VAANI calls have timeouts; the model is optional, and MeaningLock gates every model reading | **No model live on the public site.** No record of model or prompt versions in turn logs; no model upgrade process | P2 |
| 4 | MeaningLock | **Built** | ACCEPT/CLARIFY/REJECT verdicts; facts tagged user-reported / document / unknown; model-refused readings re-asked | No HUMAN_REVIEW outcome; "verified by government" never exists (correctly) | P3 |
| 5 | Documents | Partial | OCR provider plus tests (`ocr.test.mjs`); passbook reconciliation | The live site has no document reader (uses labelled sample values); no per-field record of which document and line a value came from | P2 |
| 6 | Government workflows | Partial | Draft, help sheet, officer console, honest wording ("prepared", not "submitted") | No real EPFO/CPGRAMS integration (deliberately); portal handoff only | — |
| 7 | Reliability agent | Partial | Deploy gate, reviewer, canary, monitor issue, verdicts, made-up regression tests | **`MONITOR_TOKEN` not set**, so the digest and test pulls are off. No AI auditor, no grouping of stumbles, no automatic fix branches | **P1** (token) / P2 |
| 8 | Data infrastructure | Partial | Encrypted values with set retention periods | **No backup or tested restore of Upstash**; no recovery-point or recovery-time targets; no data-shape versions for stored cases | **P1** |
| 9 | Security / privacy | Partial | CSP with hashes, X-Frame-Options, Referrer-Policy; passkeys; PINs; no long numbers stored; monitor token compared in constant time; no secrets found in git | **Rate limiter is in memory, so each Vercel instance has its own limit**: weak against a spread-out attack. No written threat model. Some outside calls have **no timeout** (Upstash store, Twilio, WhatsApp, Sarvam translate and analytics), so one slow provider can hold a request for up to 60 s | **P1** |
| 10 | Observability | Partial | `/api/health` with commit; turn outcomes per conversation id; 30-min canary | No speed or error-rate figures, no service targets, no tracing; Vercel logs only | P2 |
| 11 | Testing | **Built** (core) | 315 tests, dialogue benchmark, stand-in-model runs, Breaker fuzz, canary | No load test, no tests that deliberately break providers, no browser end-to-end test against the live site | P2 |
| 12 | Release engineering | Partial | Vercel deploy gate verified to block; CI on push | No software bill of materials or build records; no automatic rollback (Vercel can roll back by hand); no feature flags | P2 |
| 13 | Governance | Partial | Officer actions recorded on each case; owner-only account deletion with passkey; privacy page | Case events are hash-chained and verified (`channels/ledger.mjs`); reviewer verdicts are not; no exportable audit pack; legal review not done | P2 |
| 14 | Performance / cost | Missing | — | No measured speed or capacity figures | P2 |
| 15 | Recovery | Partial | Fallback to rules when the model is absent; Mac → Vercel fallback | No runbook; restore never tested | **P1** |
| 16 | Public release | **Built** | https://shesh-alpha.vercel.app live, privacy page, feedback, health | Must keep saying "rules only, no server speech" on the public site | — |

## Recommended order (Phase C: critical fixes first)
1. Set `MONITOR_TOKEN` (you, on Vercel and GitHub) so the digest and test pulls work.
2. Add a timeout to every outside call, and fail safe when it is hit.
3. Make case updates atomic (a Redis script or a WATCH check on `expectedSeq`), with a test that sends two actions at once.
4. A shared rate limit kept in Upstash instead of memory.
5. A nightly encrypted export of the store, plus a **tested** restore and a one-page runbook with recovery-point and recovery-time targets.
6. A written threat model (STRIDE for the system, LINDDUN for privacy) for the browser, server, providers, store and reliability agent.

Then: speed and error figures with service targets, a load test, deliberate provider-failure tests, a bill of materials, and a tamper-evident audit record.

## Status after Phase C (24 Dec, commits d0923ce → this one)

| Gap from the register | Now | Proof |
|---|---|---|
| 2b. Case updates could overwrite each other | **Fixed.** Cases and every shared index use compare-and-set (`store.updateAny`, a Lua script on Upstash) | `tests/p1-hardening.test.mjs`: 50 simultaneous updates with none lost; of two officers on the same version, exactly one wins. Live `/api/health` runs the same path |
| 9. Outside calls without a time limit | **Fixed.** Every `fetch` has a time limit; the store has a circuit breaker (3 failures in a row → fail fast for 20 s, friendly message) | A test fails the build on any `fetch` without a limit; a store-outage test |
| 9. Rate limit per instance | **Fixed.** Shared per-IP per-minute limit across instances; helpline webhook limited per call (all callers share Sarvam's IP); 20 truly wrong PINs per IP per hour lock that network out for the hour | Tests: the counter is atomic; lockout; 30 demo-PIN refusals don't lock out |
| 8/15. No backup, no tested restore | **Partly fixed.** `tools/backup.mjs` (encrypted twice, restore drill in tests); runbook with recovery targets. **Not scheduled:** the repo is public, so backups must run on a private machine. **Live restore drill not done** | `tests/backup.test.mjs` |
| 9. No threat model | **Written** (`docs/THREAT_MODEL.md`, a desk review) | — |
| 10. No speed or error figures | **Partly fixed.** `X-Request-Id`, one JSON log line per API request, canary p50/p95 with a speed target, `slow` label on the monitor issue | `docs/SLO.md` |
| 14. No performance numbers | **Measured locally** plus a capacity model; found and fixed the daily budget wrongly capping rules-only turns | `docs/PERFORMANCE.md` |
| 12. No dependency list or build record | **Fixed.** CI writes a release record per push (dependency list with hashes, file hashes, gate results) | `tools/release-record.mjs` |
| 9. No key rotation | **Tool written** (`tools/rotate-key.mjs`, dry run first), not run live | `tests/backup.test.mjs` |
| 7. Stumbles reported one by one | **Grouped** into patterns (same kind, same place), in the Review panel and the monitor issue, without words | `tests/reviewer.test.mjs` |

**Correction:** the "flaky passkey test" reported earlier was not flaky. The gate's failure filter printed a passing test whose name contains "wrong". It now prints only real failures.

**Owner-only steps still open:**
- Set `MONITOR_TOKEN` (Vercel + GitHub secret).
- Pick a private place for nightly backups and a `BACKUP_KEY`.
- Run the first live restore drill.
- Turn on branch protection for `main`, with a review required on `tools/deploy-gate.mjs` and `eval/`.

**Not started (need your agreement: they cost money or send transcripts to a model):** an AI conversation auditor, and fix branches drafted automatically.
