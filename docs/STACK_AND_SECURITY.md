# Languages, tech stack and security

Status on 13 Dec 2026. Everything here is checked against the code; open items are listed as open.

## Languages

Shesh's own replies exist in **three languages**, and since 13 Dec (agent v5) the phone line listens only for those
three: Hindi, English and Telugu. On the website, a caller in any other language is answered in Hindi.

| | Hindi | English | Telugu | Kannada | Bengali, Tamil, Marathi, Gujarati, Malayalam, Punjabi, Odia |
|---|---|---|---|---|---|
| **Shesh's replies** (rules, read-backs, case, filing) | yes, primary | yes, 253 checked lines | yes, 253 checked lines, **not native-reviewed** | no: Hindi reply | no: Hindi reply |
| **Phone line 080 6427 2179: Sarvam** (Sarvam's speech recognition and voice "Maya"; Shesh decides every word) | yes, call opens in Hindi | yes, tested on a real call (13 Dec, 144 s) | yes in tests, not yet on a real call | not allowed on the line | not allowed on the line (Sarvam offers 11; limited to Shesh's 3) |
| **Website on Vercel: browser speech** (Chrome's Web Speech) | yes | yes | yes | — | — |
| **Self-hosted VAANI on a Mac** (SraVaani recognition fine-tune + DhVaani voice; `tools/vaani-local.sh`, not on Vercel) | yes | yes | yes | heard and spoken, but Shesh has no Kannada lines: Hindi reply | — |

So: **Sarvam carries the phone line; VAANI is the self-hosted speech option for the web app and simulated calls on one
Mac (non-commercial DhVaani licence); the public website uses the browser's own speech.** Sarvam's two "nudge" lines for
a silent caller are written in Hindi; Sarvam machine-translates them for callers in other languages.


## Tech stack

| Layer | What |
|---|---|
| Server | Node 20, **zero npm dependencies** (`server.mjs`); the same code runs on **Vercel** (`api/index.js`, Mumbai region bom1, auto-deploys from `main`) and in **Docker Compose** |
| Web UI | Next.js static export (`web/`, Tailwind, shadcn/ui), built by `tools/build-web.mjs` into `public/`; the conversation engine is plain ES modules in `public/` shared by web, phone and tests |
| Conversation engine | **MeaningLock** (`public/meaninglock.js`): rules read the caller's words; any model only proposes; code decides; every fact is read back before it is used. Case ladder, diagnosis, filing and resolution in `public/*.js` |
| Phone | **Sarvam Samvaad** voice agent "Shesh PF helper" (inbound number on Sarvam Managed / Vobiz); its only tool `shesh_turn` POSTs each caller turn to `/api/sarvam/turn`; Shesh returns the exact words to say |
| Speech (optional) | Self-hosted **VAANI**: SraVaani (NeMo `.nemo` fine-tune) and DhVaani-0.5 voice; or Google Gemini if an operator sets a key; or the browser's speech |
| Documents | Tesseract OCR + rules on the server (self-hosted only; not on Vercel) |
| Storage | **Upstash Redis** on Vercel (call state, help-desk cases), in-memory or a file when self-hosted; hashed keys; AES-256-GCM when `SESSION_KEY` is set |
| Case record | Hash-chained, append-only **ledger** per case (`channels/ledger.mjs`), verified on every read |
| Quality gates | `npm test` (263 tests), the **Breaker** (2,269 adversarial cases, CI), GitHub Actions CI (tests, web build, Docker), `tools/sarvam-check.mjs` against the live line |

## Security risks and how they are handled

| Risk | Mitigation (in code) |
|---|---|
| A speech or language model mishears, is confidently wrong, or is **prompt-injected** | MeaningLock: the model proposes, code authorizes; the caller confirms each fact by read-back. The Breaker attacks this with 2,269 cases; one published limit remains: an ASR error that flips a negation and fools both readers |
| **Sarvam's model rewords or improvises** | It is told to say the tool's text word for word, temperature "Compliant", never to answer from its own knowledge; every Shesh reply is logged per call so it can be compared with Sarvam's transcript (the 13 Dec replay matched) |
| **Sensitive numbers** (UAN, Aadhaar, OTP, bank account) | Never asked for; the greeting tells the caller not to say them; digit runs are redacted before Shesh reads or stores the words; never repeated back (tested) |
| **Someone else files** (identity fraud), or a family member files | No identity check on the phone. A case sent to the help desk is recorded *identity NOT verified*; only an officer event verifies identity; the grievance is filed with the person's own UAN/OTP. A nominee or dependant is asked their relation (never names) and told to bring their ID, nomination or relation proof, and the death certificate |
| **The speaker changes** mid-call | Shesh never receives audio, so it cannot tell voices apart. It watches a text signal: the speaker's gender in Hindi first-person verbs. If that flips after two consistent turns, Shesh asks the member to speak, once per call, and notes a relation if one is given; the console flags the call |
| A **forged tool call** to `/api/sarvam/turn` | Bearer token (24+ characters), constant-time comparison, 401 otherwise; checked daily by `sarvam-check` |
| **Tracking callers** | Shesh never receives the phone number; Sarvam's tool gives a hashed "User identifier", which Shesh hashes again with `PHONE_SALT` |
| **Keeping too much** | Nothing about the problem is kept before the caller's yes; a call record is kept 7 days (said at the start), a help-desk case 90 days (said when it is sent); "मेरा डेटा हटाओ" / "delete my data" erases both on the call; a passbook photo is read and not stored |
| **Real callers' words exposed** | The officer console's Phone calls tab needs its own `PHONE_CALLS_PIN` (8+ characters, constant-time check); the demo PIN does not open it; per-IP rate limits |
| **Tampering with a case's history** | Hash-chained ledger; the console shows the chain check |
| **XSS / script injection** on the website | Strict Content-Security-Policy with exact SHA-256 hashes and no `unsafe-inline`; the page builds DOM with text nodes, not HTML strings |
| **Abuse and cost** | Per-IP token-bucket rate limits; request size limits (16 KB JSON, 6 MB photo); 60 turns at most per call; Sarvam ends calls after silent nudges |
| **Forged Twilio or WhatsApp webhooks** (self-hosted channels) | HMAC signature checks with constant-time comparison |
| **Silence or a dropped call** | Sarvam nudges in Hindi after 8 and 10 s; an empty turn gets an answer and the waiting question again; after three silent turns Shesh ends politely and the same caller can dial again within 48 h to continue |
| **One vendor goes down or changes price** | The tool fails closed with a fixed line ("एक पल, फिर से बोलिए"); the whole system also runs self-hosted (Docker, VAANI) with no cloud keys |
| **Misrepresentation** | Not affiliated with EPFO; fictional demo records; demo grievance numbers are marked `DEMO-GRV` |

### Open items (not yet done)

- Fixed on 13 Dec: `SESSION_KEY` and `PHONE_SALT` are set on Vercel, so call records are encrypted at rest and the caller
  hash uses a salt of our own. `/api/capabilities` reports both as booleans, and `tools/sarvam-check.mjs` prints them.
  Records written before that stay readable; they are not re-encrypted (call records expire within 7 days).
- Sarvam's greeting translations are marked outdated in its dashboard; the greeting is always spoken in Hindi (the
  starting language), so callers hear the right text, but the translated copies should be regenerated.
- Telugu lines are not native-reviewed (docs/native-review).
- Sarvam keeps its own recording and transcript of every call (disclosed in the greeting); Shesh cannot delete those.
- No call-back or SMS: Shesh has no caller number, and SMS needs DLT registration.
- No real users yet: the pilot plan is 100 consented cases with one help desk (deck slide 8).

## Sign-in and guest IDs (added 2026-12-13)

**Officers and help desk: passkeys (WebAuthn)**, `channels/auth.mjs`, verified with `node:crypto` (no new dependencies).
- The officer PIN (`OFFICER_PIN`) only *enrols* a passkey for a named officer. Set `OFFICER_PASSKEY_ONLY=1` and the PIN alone opens nothing.
- What it resists: phishing (a passkey works only on this domain), a stolen PIN, replay (single-use challenges, 5-minute expiry), cloned keys (signature counter), cookie theft (HttpOnly, Secure, SameSite=Strict, signed with `SESSION_KEY`, 8 hours), silent edits (the officer's name goes on every event in the hash-chained ledger).
- What it is not: unbreakable. A lost or unlocked officer device, or a compromised server or Upstash account, still matters. Revoke by deleting the officer's entry from the `auth/officers` record.

**Citizens: no Shesh login, by design.** The five portals (EPFO Member Portal, Passbook, EPFiGMS, RTI Online, CPGRAMS) have their own sign-in with UAN, password and OTP. The citizen uses those themselves. Shesh never shows a page that asks for them, because a look-alike login page is exactly what fraudsters use.

**Voice callers: the case number is a guest ID.** A phone case arrives as `Guest ID SH-…: not yet matched`. At the help desk an officer:
1. checks the caller in person and records `identity_verified`;
2. records `member_matched` with the method and **only the last 4 digits** of the UAN.

The ledger refuses a match before identity is verified, a full UAN, or a second match.

**Recordings** stay with Sarvam. Shesh never receives audio. The Phone calls tab shows each call's Sarvam interaction ID for finding the recording in Sarvam's call logs, plus the transcript and a downloadable desk document: the request draft, the helper sheet and the transcript.

## Roles (RBAC), enforced on the server (added 2026-12-13)

| Role | Can | Cannot |
|---|---|---|
| Help desk | read cases and calls; translate; verify identity; match the guest ID (last 4 UAN digits); request information; note; check a passbook | take a case forward, deny, record action, return a resolution, set or run the callback |
| Officer | everything the help desk can, plus take forward, deny, corrective action, resolution, payment evidence, callback message, callback | manage people |
| Admin | invite people with a role (one-time code, 24 h), see who is enrolled, revoke | act on cases (separation of duties) |

- Sign-in: passkey (role stored with the credential) or a PIN (`OFFICER_PIN` = officer, `HELPDESK_PIN` = help desk; `PHONE_CALLS_PIN` only opens the Phone calls tab). The first passkey enrolled with `OFFICER_PIN` is the admin; everyone else needs an admin's invite.
- Every action is checked in `channels/cases.mjs` (`PERMS`), not only greyed out in the page. Identities from passkeys carry a server-only marker, so a browser cannot claim a role in JSON.
- A revoked passkey cannot sign in, and its open session stops on the next request.
- `tests/e2e-console.test.mjs` runs all five fictional profiles through every console button over HTTP and checks the matrix: no sign-in, phone PIN, help-desk PIN, officer PIN, help-desk / officer / admin passkeys, a tampered cookie and a forged role.
