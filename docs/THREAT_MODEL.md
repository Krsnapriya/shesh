# Threat model (24 Dec 2026)

**Scope:** the public site (shesh-alpha.vercel.app), the helpline webhooks, the team pages, the store, and the reliability agent (GitHub Actions). Methods: STRIDE for system threats, LINDDUN for privacy. This is a desk review by the developer, **not an independent security assessment**.

## Trust boundaries
1. **Browser ↔ server.** All input is untrusted. Conversation state is held by the client: `/api/turn` takes `body.conv`.
2. **Server ↔ providers:** Sarvam, Twilio, WhatsApp, Gemini (the live site has no model configured).
3. **Server ↔ Upstash store.** Values are sealed with AES-256-GCM under `SESSION_KEY`.
4. **Team pages:** passkey, officer PIN or phone-calls PIN.
5. **Reliability agent ↔ server.** `MONITOR_TOKEN`, read-only: a digest with no words, plus approved synthetic tests.
6. **GitHub (public repo) ↔ everything.** Nothing a caller said may cross into it.

## STRIDE

| Threat | Where | Control in place | Residual risk / next step |
|---|---|---|---|
| **S**poofing a team member | team pages | Passkeys (WebAuthn); PINs of 8+ characters; the demo PIN never opens real data | A PIN can be shared or guessed slowly. The shared rate limit now spans all instances; 20 wrong PINs per IP per hour lock that network out for the hour (shared across instances) |
| Spoofing a webhook (WhatsApp/Twilio/Sarvam) | `/api/*webhook*` | WhatsApp verify token; Twilio request signatures checked (`server.mjs`, `signatureOk`) | Sarvam agent webhooks rely on the shared secret in the path/config; check before widening |
| **T**ampering with conversation state | `/api/turn` `body.conv` | The client can only change its own conversation. MeaningLock re-checks every step on the server; drafts carry no authority | A user can fake their own draft. Acceptable: nothing is filed automatically |
| Tampering with a case | ledger | Hash-chained events (`ledger.verify`); appends are now compare-and-set, so two writers can't both win | A chain can be rewritten by someone holding the store token. Next: anchor chain heads outside the store |
| Tampering with the deploy gate | repo / Vercel | The gate runs from the repo and the regression tests are strict | Anyone who can push can edit the gate. Next: branch protection and a required review on `tools/deploy-gate.mjs` and `eval/` |
| **R**epudiation | officer actions | Every officer action is recorded on the case with name, role and sign-in method | Reviewer verdicts are stored but not hash-chained |
| **I**nformation disclosure | store | Sealed values; hashed keys; long numbers removed; caller words never in GitHub; the digest returns no words | Rotation tool `tools/rotate-key.mjs` (dry run by default; tested on a stand-in store, not yet run live). Backups are encrypted twice and must never be GitHub artifacts (public repo) |
| Information disclosure | prompt injection via transcripts/documents | No model acts on transcripts; the reviewer is made of rules; the AI path (Gemini) is gated by MeaningLock and can't act | If an AI auditor is added, transcript text must be passed as data, and its output must only be a suggestion |
| **D**enial of service | public API | Per-instance token bucket plus a shared per-IP per-minute limit; daily budgets; time limits on every outside call; store circuit breaker | Daily budgets are still per instance. A crowd behind one IP (campus) shares a limit |
| **E**levation of privilege | roles | Help desk can only list; officer and admin are separate; only the owner can delete accounts (passkey) | `MONITOR_TOKEN` is one shared secret for reading digests and tests. Next: rotate it every quarter |

## LINDDUN (privacy)

| Threat | Control | Residual |
|---|---|---|
| **L**inking calls to people | Phone numbers are stored as HMAC with `PHONE_SALT`; web turns have random ids | A call's words can identify someone; only the team can see them |
| **I**dentifying | Long numbers (UAN, account, OTP, phone) are removed before storing | Names spoken in calls stay in the team-only transcripts |
| **N**on-repudiation (harm to users) | None needed: nothing is filed in the user's name | — |
| **D**etecting | Turn logs keep outcomes only | — |
| **D**isclosure | Covered by the information-disclosure rows above | — |
| **U**nawareness | The privacy page lists each kind of data with how long it is kept | Helpline consent is spoken; no record of what was said at consent beyond the call log |
| **N**on-compliance | Retention periods enforced by the store | **No legal review under India's DPDP Act yet** |

## Fix order taken from this
1. Branch protection on `main`, with a required review for `tools/deploy-gate.mjs` and `eval/`. The owner sets this on GitHub.
