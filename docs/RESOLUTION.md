# Resolution: from a call to a closed case

A call ends with a case only if the caller confirms it. The case closes only when six independent checks are true. An
authority marking a grievance "resolved" is one of the six, not the end. Everything here is a **demo**: the officer
is whoever holds the console PIN, records are fictional, and nothing is sent to EPFO or any bank.

Code: [`public/resolution.js`](../public/resolution.js) (rules, pure JS), [`channels/ledger.mjs`](../channels/ledger.mjs)
(append-only hash chain), [`channels/cases.mjs`](../channels/cases.mjs) (API), [`public/authority.html`](../public/authority.html) (console).

## 1. Opening a case: two separate yeses

Pressing 1 at the start of a call is consent to *the call*. Sending a case to an officer needs its own consent:

1. **Read-back (M).** "I understood: your PF claim shows settled but the money has not reached your account. Is that right?"
2. **Consent (A).** "Should this case go to an officer for review?"

Only two yeses open a case (`intake → meaning_confirmed → consent → submitted`). A no, or two unclear answers, sends
nothing. "हाँ नहीं" (yes-no) and "पता नहीं" (don't know) count as unclear, never yes. These lines are fixed text in
Hindi and Telugu, spoken as written and never machine-translated. The Hindi line is the fallback voice if the
provider is down. The case number is read out as its last four characters; amounts are never spoken.

The simulated intake (`/api/cases/intake-simulated`) sends only the caller's replies. The server replays the handoff
itself, so a client cannot post "confirmed: true". On a demo server it needs no PIN (it stands in for a phone call); on a server with Twilio
configured it needs the help-desk PIN (`CALL_PIN`), the same one that starts a real call.

## 2. The six checks (ResolutionLock)

`R = I ∧ M ∧ A ∧ G ∧ V ∧ U`, three-valued (true, false, unknown) with Kleene AND: one false makes R false, one unknown
keeps it unknown.

| | Check | Who can make it true |
|---|---|---|
| **I** | Identity verified | Officer only. Shesh never verifies identity. |
| **M** | Problem as read back is what the citizen meant | Citizen's yes to the read-back |
| **A** | Consent to send | Citizen's yes to the second question |
| **G** | Resolution fits the problem (e.g. "documents requested" does not fix "money not received") | Officer's resolution kind, checked against a fixed table (`FITS`) |
| **V** | Independent evidence of the outcome, recorded after submission | A document or an officer trace, never the citizen's word |
| **U** | Citizen confirms the outcome | Callback only, and only after a read-back of the answer |

The status shown (`headline`) is derived from these checks: submitted, acknowledged, investigating,
authority_resolved, resolution_mismatch, citizen_confirmed (not yet verified), disputed, verified_closed.
**"Not received" after an authority resolution reopens the case** as disputed.

## 3. The ledger

Every change is an event appended to a SHA-256 hash chain (canonical JSON, sorted keys). Before each append the chain
is re-verified. Writers send `expectedSeq`; a stale writer gets 409. A rule violation (wrong actor, wrong order, Shesh
writing officer evidence) gets 422. Who may write what:

| Actor | Events |
|---|---|
| shesh | intake, meaning_confirmed, consent, submitted, evidence (document), note |
| officer | accepted, identity_verified, info_requested, action_recorded, resolution_returned, evidence (always labelled officer), note |
| callback | callback_result |

Storage: the same store as calls (`channels/store.mjs`, AES-GCM), in memory or Upstash. Cases expire after
`CASE_RETENTION_DAYS` (default 90). A case holds the issue, language, the fictional record and its origin label. It
never holds a phone number, name, UAN, Aadhaar or bank details written by Shesh; officer notes are free text
(up to 500 characters) and the console asks for no real names or numbers.

## 4. Officer console (`/authority.html`)

- PIN on every console read and officer write (the simulated intake above is the one exception: help-desk PIN instead, or none on a demo server). In demo mode (no Twilio account) the PIN is `demo` and the banner says so. On a server
  with Twilio, the console is closed unless `OFFICER_PIN` (8+ characters) is set.
- Shows the six checks with the reason each is not yet true, facts grouped by source (record, citizen, officer,
  callback), the raw ledger, and whether its hash chain verifies.
- Actions: accept, record identity verified, request information, record corrective action, return a resolution,
  record payment evidence. Every officer event is stamped "demo officer (not EPFO)".

## 5. Callback

After the officer returns a resolution, Shesh calls the citizen back. It names the case by its last four characters,
never the amount. It asks whether the money arrived and reads the answer back before recording it. Two unclear
answers (or two silences) hand over to a person and record nothing that closes the case.

- **Simulated** (console, any server): the citizen's replies come from the fictional caller.
- **By phone** (console → "Call the citizen", `POST /api/call/callback-start`): the help desk **re-enters the number**.
  Shesh never kept it from the first call, and the callback keeps only the masked form, so the promise in
  [CALLS.md](CALLS.md) holds. Same help-desk PIN, allowed-numbers list and daily cap as an intake call; the citizen
  hears who is calling and presses 1 before anything is asked. The answer is appended to the ledger as
  `callback_result` (via phone). Without a Twilio account the button is disabled and the route returns 503.

## Keypad fallback

During every yes/no question on a phone call (the handoff and the callback), keys 1 and 2 also end the recording.
After the first unclear answer Shesh says so out loud: "press 1 for yes, 2 for no" (at the callback's first question:
1 if the money arrived, 2 if not). A keypress skips speech recognition entirely; the recording is still deleted.
The keypad is mapped onto the same yes/no rules, so a 1 at the callback's first question still needs a second 1
after the read-back. Words that also mean a plain "okay" (ठीक है) are deliberately not counted as yes.

## 6. Incoming calls

`POST /api/call/incoming` (Twilio-signed, set as the number's voice webhook). It applies a per-caller daily limit
(`CALL_CALLER_DAILY`, default 3; the number is HMAC'd and never written to the call state) and the global
`CALL_DAILY_LIMIT`. Then the same intro, press-1 consent, conversation and handoff as an outbound call. There is no
caller lookup: every incoming call plays the fictional record named by `INBOUND_PERSONA` (default Ramesh), and the
intro says it is a fictional demo.

## 7. IdentityResolve (guidance only)

`identityGuide()` asks three yes/no questions: do you know your UAN (don't say it), is your current mobile linked, is
your old employer reachable. It points the citizen to the EPFO member portal's "Know Your UAN", the employer's HR, or
the EPFO facilitation counter. It never collects a number and never sets I.

## Limits (not established)

- No connection to EPFO, EPFiGMS, CPGRAMS or any bank. "Officer" means the console PIN holder.
- **No real phone call has been placed.** The call, callback and keypad paths are tested against a fake Twilio
  (signed webhooks, TwiML, recording deletion). A real call needs a Twilio account set up as in [CALLS.md](CALLS.md).
- **Telugu lines need a native speaker.** All 18 fixed Telugu handoff and callback lines, with their Hindi twins and
  the English meaning each must keep, are in [native-review/resolution-te.csv](native-review/resolution-te.csv)
  (regenerate with `node tools/resolution-review-sheet.mjs`). Hindi lines have not been tested with real callers.
- Yes/no hearing is keyword-based (`hearYesNo`). An answer outside its lists comes out "unclear": on a phone call
  Shesh then offers the keypad; a second unclear answer goes to a person instead of guessing.
- The resolution `FITS` table is our reading of which actions address which problem; an EPFO officer may disagree.
- Storage: without Upstash (`UPSTASH_REDIS_REST_URL`/`TOKEN`) cases live in one server instance's memory. On Vercel
  they disappear when the instance is recycled and may not appear on another instance.

## Callback messages and the document check (12 Dec 2026)

**What Shesh says on the callback is chosen by the officer, never typed.** `callback_message` (officer-only event) is one of:

| Choice | Slot (checked) | Allowed when | What the caller can answer |
|---|---|---|---|
| Credited on [date] | an ISO date, not in the future | a resolution that pays (`PAYMENT_RESOLUTIONS`) | arrived → read-back → U true · not arrived → read-back → dispute, back to the officer |
| Re-sent, expect it within N working days | N ∈ {3, 5, 7, 10, 15} | a resolution that pays | arrived → U true · not yet → read-back → `not_yet`: no dispute, Shesh may call again |
| We need one more detail | one of 3 fixed documents (passbook front page, cancelled cheque, employer letter) | after the officer accepted | understood → `info_heard` (nothing about money recorded) · unclear twice → a person follows up |

Dates and numbers are spoken as words; the amount is never said. The detail line tells the caller to show the document at the help desk and not to say any number on the phone. The console previews the exact Hindi/Telugu line before anything is set. Telugu lines are in `docs/native-review/resolution-te.csv` (not native-reviewed).

**Document check.** `/api/cases/attach-passbook` (officer PIN): the server reads the passbook photo (Tesseract on the Mac/Docker, or a vision model), PassbookMatch compares it with the case's claim, and Shesh appends an `evidence` event with source `document`. Only `MATCH_FULL`, `MATCH_TDS` or `MATCH_SPLIT` (which require an EPF/EPFO description) become `credit_seen = true` (V). Any other verdict is recorded as `passbook_check` and never makes V false: a page without the credit supports the complaint but does not prove non-payment. The photo and the transactions are not stored; only the verdict, the matched credit and the page's date range. Synthetic photos: `public/sample-passbook-ramesh.png` (re-sent credit found), `public/sample-passbook-lakshmi.png` (no credit).

Found while building it: the passbook reader took its Deposit column position from any word "CR", including "NEFT CR …" inside a row, so a PF credit could be read as a withdrawal. Columns now come from header lines only (test added).
