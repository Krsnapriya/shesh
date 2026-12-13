# shesh.

[![CI](https://github.com/Krsnapriya/shesh/actions/workflows/ci.yml/badge.svg)](https://github.com/Krsnapriya/shesh/actions/workflows/ci.yml)

**When the system says “Settled,” but the person isn’t.**
India Runs on Voice · Scaler × Wispr Flow · Round 2 · Civic Services

**☎ Call Shesh from any phone in India: 080 6427 2179** (a Bengaluru landline; +91 80 6427 2179 with the country code) (a real number; a Sarvam voice agent carries the call, Shesh's rules decide every reply: [docs/CALLS.md](docs/CALLS.md)).

**Live: https://shesh-alpha.vercel.app** (Vercel, Mumbai): the web app (browser voice) and the phone line's tool at one address that never changes. **Code:** https://github.com/Krsnapriya/shesh. Self-hosted VAANI voice and photo reading run with `docker compose up` or on a Mac (`tools/vaani-local.sh --tunnel`) · **Not an official government app.** Fictional data only.

An EPFO member’s PF withdrawal shows **Settled**. Their bank shows nothing they can identify. The grievance reply just repeats “settled.” Shesh is a voice-first companion for that moment: the worker talks in their own language, Shesh works out what they *mean*, asks only the question that changes the next step, and hands them a follow-up they control.

## Try it in two minutes (mentors)

1. Open **https://shesh-alpha.vercel.app/authority.html** (officer console, simulated government process).
2. In **Guided demo**, pick a scenario and press **Start demo case**, then **Next step** until it says Done. No sign-in needed: the guided demo uses the public **demo PIN 12345** (type it in the PIN box to use the rest of the console).
   - **A · re-paid, proved, confirmed:** fictional Savitri (nominee, ₹1,32,400) → identity → guest ID matched → passbook: no credit → officer takes it forward → corrective action → payment re-made → new passbook page: EPFO credit found → callback: she confirms → all six ResolutionLock checks ✓ → **Resolved and verified**.
   - **B · false closure blocked:** authority says “paid”, no bank proof, callback: she says it has not come → **closure refused** (G ✗, V ?, U ✗), case goes back to the authority.
   Every Next Step is a real case-engine transition appended to the hash-chained ledger shown on the right; the next step is read from the ledger (refresh-safe, double-click-safe, `expectedSeq` guards concurrent writes). Reset forgets the case in your browser; nothing is deleted.
3. **Download the final case record** at the end (events, hashes, the six checks).
4. Sample documents to upload: **/samples.html** (five fictional profiles). On Vercel there is no OCR: those exact files are recognised by SHA-256 fingerprint and labelled “known fictional sample, not read by OCR”; other photos need the Docker build (Tesseract).
5. Call **080 6427 2179** (dial the 0; +91 80 6427 2179) for the real phone agent. Anyone may talk to it; **the call recording is not shown on the site** (it stays with Sarvam), officers see the transcript and the help-desk document.
   Verified on a real call (13 Dec 2026, 13:57 IST, 3 min): all 25 lines appeared in the console's **Phone calls** tab (phone-calls or officer PIN, never 12345) and on the help-desk case it opened, with the request document and a link to the recording, which stays in Sarvam and needs a Sarvam login. No audio is stored by Shesh or committed here.

**What 12345 can and cannot do:** it acts as an officer on fictional profile cases only. It never lists or opens real callers' cases, website filings, phone calls, or passkey enrolment (tested in `tests/e2e-console.test.mjs`). Real staff use passkeys or `OFFICER_PIN` / `HELPDESK_PIN`.

## What it does

| | |
|---|---|
| **Talk in your language** | Self-hosted **VAANI** speech: a SraVaani speech-recognition fine-tune and the DhVaani voice, run on one Mac (`tools/vaani-local.sh`). Hindi and Telugu end to end; without it the browser's own speech is used. No paid cloud account. |
| **MeaningLock** | Every utterance is read by deterministic rules (and, if an operator configures one, a second reader: a language model). Shesh acts only on a reading that is unambiguous; if a sentence could mean two things with different next steps (paid vs. not paid, PF vs. salary), Shesh **asks instead of guessing**, and before anything consequential it reads back what it understood and waits for a yes. |
| **Meaning Lens** | The ambiguity is visible: when one sentence could mean two things with different next steps, the branches appear, then lock or strike out as the worker answers. Blocked conclusions (“Settled ≠ credited”) are shown. |
| **Reads the document on the server** | Upload a claim-status screenshot, an EPFO passbook or a bank passbook photo: Tesseract OCR plus fixed rules on the server ([providers/ocr.mjs](providers/ocr.mjs)) extract amount, status, dates and passbook rows; a field it cannot find stays empty. Shesh reads them back for spoken confirmation before using them. |
| **Hands-free, interruptible** | Voice-activity detection ends a turn when you pause; Shesh listens again after it speaks; talk over it (headphones) or tap to interrupt. |
| **Leaves with the right message** | With consent, an editable Hindi/English request for settlement date, amount and UTR. It's read aloud, can be explained in the worker's language, and can be copied or shared on WhatsApp. Nothing is filed automatically. |
| **Where it goes next** | Once the message exists, Shesh opens a **case** with a ladder: fix records (if needed) → EPFiGMS (read by the EPFO regional office's grievance cell) → day 15 reminder + helpline 14470 → day 21 RTI (Shesh drafts it: payment date, IFSC used, UTR, bounced?) → day 30 CPGRAMS / district camp; with a UTR, bank branch → RBI complaint portal. Voice commands: “file kar diya, number …”, “UTR mila …”, “aage kya karun?”. Calendar reminders (.ics) and a **helper link** for a union desk/NGO/family. The case lives in the link's #fragment and on the worker's phone, never on a server. |
| **PassbookMatch (evidence, not memory)** | The worker photographs the passbook page or pastes the bank SMS. the document reader reads every row; [`public/reconcile.js`](public/reconcile.js) scores each credit on amount (= claim, claim − TDS only above ₹50,000, or 2–3 credits that sum to it), date (after settlement, NEFT window), description (EPF/EPFO vs SAL), monthly recurrence and page coverage. Verdicts: found / found after TDS / split / partial / ambiguous / **not found** (attached to the grievance and RTI as evidence). It answers “PF tha ya salary?” from evidence, and the worker confirms. A salary equal to the claim is never called PF. |
| **Built for India's diversity** | Two root-cause checks by voice: **merged banks** (15 banks merged 2017–2020; a UAN with their old IFSC can make NEFT bounce) and **names across scripts**: one transliterator for all nine major Brahmic scripts (Unicode's parallel blocks), Indian spelling folding (Lakshmi/Laxmi, Mohd/Mohammad, Bikash/Vikas), initials, Kumar/Devi, and guards that never merge different people (Priya ≠ Riya). [`public/diagnose.js`](public/diagnose.js) |
| **For workers who can't read: assisted filing** | Nobody can file for a worker without their UAN login and an OTP, so Shesh does everything else by voice, then hands a trusted helper (CSC, union desk, family) a **helper sheet**: for each remaining step, the portal, the exact menu path from EPFO's own booklet, what to type, and which Shesh text to paste. The worker sits beside the helper for the OTP. The sheet has no UAN, Aadhaar, OTP or names. Say “पर्चा”, tap the button, print it, or get it on WhatsApp ([`public/helpsheet.js`](public/helpsheet.js)). |
| **Before the portal opens** | Most workers get stuck before filing: the OTP goes only to the Aadhaar-linked mobile, the UAN is unknown or not activated, the password is forgotten, the SIM changed, there are two UANs. Say “OTP nahi aata” or “UAN nahi pata” at any point: Shesh answers from EPFO's own booklet (Q3–Q40) and every helper sheet starts with this check. Mobile and Aadhaar numbers are hidden even when you say “number”. |
| **Telugu, end to end** | A Telugu speaker can tell the story, answer yes/no, plan nominees (“భార్య మరియు ఇద్దరు పిల్లలు”) and reach every route with the rules reader alone. Words not yet native-reviewed. |
| **Voice filing, on a phone call** | `/call.html`: Shesh calls a fictional member from the demo registry (or the member calls Shesh), understands the problem, matches the caller to the profile with one question (birth year; never a UAN, and never "identity verified"), then **fills the complaint form by voice**: each field is read back, and a "no" is followed by the caller's own correction. Only after a final yes is it filed on a **simulated grievance portal** (labelled demo, not EPFO) with a DEMO-GRV number. Real calls need Twilio. [public/filing.js](public/filing.js), [docs/CALLS.md](docs/CALLS.md) |
| **A real helpline number** | **080 6427 2179**, answered 24×7 by a Sarvam voice agent whose only job is to be Shesh's voice: on every turn it calls Shesh's `shesh_turn` tool, and Shesh's rules (the same MeaningLock, read-backs and checked English/Telugu lines as the web) decide the reply. Consent first (the greeting says Sarvam keeps a recording, a transcript and a call summary in India), OTPs never repeated, "बंद करो" ends the call. Sarvam's model relays the caller's words and speaks Shesh's text; that it does so word for word is instructed and tested, not guaranteed. |
| **Tracked to resolution** | A call ends with a case only after the caller confirms Shesh's read-back and agrees to send it. A demo officer console (`/authority.html`) acts on the case; a callback (simulated, or by phone with the number re-entered by the help desk) asks the citizen whether the money arrived; on a call, 1/2 on the keypad also answer. The case closes only when six checks hold (identity by officer, meaning, consent, resolution fits, independent evidence, citizen confirms), recorded in a hash-chained ledger; "not received" reopens it. [docs/RESOLUTION.md](docs/RESOLUTION.md) |
| **Officer console and member records** | `/authority.html`: the officer accepts, investigates, records action and returns a resolution; the portal's status is read off the same case ledger. **Member records** list every case filed for each fictional member. The officer **picks what Shesh says on the callback** from fixed lines in Hindi and Telugu ("credited on [date]", "re-sent, expect it within N working days", "we need one more detail"); nothing typed is spoken, and the case still closes only when the caller confirms the money arrived. A **document check** attaches the caller's passbook photo: it is read on the server and matched to the claim, and only a clear EPF/EPFO match becomes independent evidence. On the Mac demo the ledger is kept, encrypted, across restarts. Measured VAANI limits: [docs/VAANI.md](docs/VAANI.md) |
| **Who it serves** | Checked group by group against the brief, gaps included: [docs/USERS.md](docs/USERS.md) |
| **Nominees and death claims** | “Nominee jodna hai”: Shesh asks who (relations only, never names), splits shares to exactly 100%, flags minors (guardian needed), outside-family nominees (invalid if the member has a family) and how pension really works (spouse, max 2 children up to 25), then gives the e-nomination sheet. “Ghar mein death ho gayi”: which forms (20, 10D, 5(IF) on one composite form), who claims, what the family can get, large families (more than five members on an attested sheet). A death with a settled but unpaid claim becomes the claimant's own complaint, after a "haan". Every rule is sourced in [docs/FACTS.md](docs/FACTS.md) rows 21–36. |
| **Safe by design** | OTPs, passwords and account numbers are redacted from transcripts; conversations are not stored server-side; cases sent to the demo officer console are kept encrypted for up to 90 days; Shesh writes no phone number, name or ID number into a case (officer notes are free text); per-IP rate limits protect the demo server. |

Languages (which run on Sarvam, which on VAANI), the tech stack and the security risks Shesh handles: [docs/STACK_AND_SECURITY.md](docs/STACK_AND_SECURITY.md).

## Architecture

```text
phone / browser mic ─► /api/transcribe ─► VAANI SraVaani (self-hosted)      or the browser's speech
                                   │ transcript
                          rules reader ─► MeaningLock gate (pure, tested): unambiguous → act · ambiguous → ask
                                   │ Hindi / Telugu reply, facts, case
                 /api/speak ────► VAANI DhVaani (self-hosted), cached per sentence
document ─► /api/read-* ─► Tesseract OCR + rules on the server ─► fields to confirm by voice
phone ─► 080 6427 2179 ─► Sarvam voice agent (its ASR, model, voice) ─► tool shesh_turn ─► POST /api/sarvam/turn
                                   (bearer token) ─► same turn() + MeaningLock ─► {say, end_call} ─► spoken by Sarvam
end of call ─► voice filing (public/filing.js) ─► case ledger (hash-chained) ─► simulated portal stages
           ─► officer console ─► callback ─► ResolutionLock (six checks) ─► member records
```

Providers: phone calls in India through a Sarvam voice agent (`SARVAM_TOOL_TOKEN`, off when unset), `SPEECH_PROVIDER=vaani` (self-hosted), optional Google Gemini if an operator sets `GEMINI_API_KEY`, `SHESH_MOCK=1` for tests, or none (browser voice + rules reader). No key is ever sent to the browser.

## Run it

```bash
docker compose up                  # one command; no keys or .env needed (browser voice + rules reader)
tools/vaani-local.sh --tunnel      # the full demo on a Mac: VAANI speech, document reading, phone calls
tools/shesh-service.sh install     # the same, as a login agent: starts at login, restarts if anything stops
# or: npm start  (Node 20+, zero npm dependencies; document reading needs `tesseract` installed)
```

Deploy: Vercel (`vercel.json` + `api/index.js`, auto-deploys from `main`) or any Docker host. On Vercel there is no VAANI and no Tesseract, so the public link runs on browser voice and cannot read documents; case history there needs Upstash (`UPSTASH_REDIS_REST_URL/TOKEN`).

## Verified

- `npm test`: 283 tests, including `tests/e2e-console.test.mjs` (real HTTP server: all five profiles through every console button, the role matrix, both guided scenarios, demo-PIN scoping) (including on-server OCR of the fictional samples, voice filing, the simulated portal and member records): PassbookMatch (exact, TDS, split, partial, not found, coverage, salary-equals-claim safety, SMS parsing), Indian number idioms (dedh, dhai, sava, paune), the case ladder, RTI/ICS/helper link, the cross-script name matcher, merged banks, every conversation branch, false-commitment guards, the dual-reader gate, screenshot documents, spoken amounts (“das hazaar”), redaction and server boundaries.
- **CI** builds the Docker image, runs it with no keys and smoke-tests it ([ci.yml](.github/workflows/ci.yml)).
- **Provider check** ([tools/provider-smoke.mjs](tools/provider-smoke.mjs)) exercises whichever speech provider a server has (VAANI, Gemini or the test stand-in) through the real endpoints.

Not established: accuracy on real field recordings, Android device coverage, outcomes with real workers.

## Files

```text
public/meaninglock.js   decision state machine + dual-reader gate (pure JS, tested)
public/diagnose.js      merged-bank IFSC + cross-script Indic name matching
public/reconcile.js     PassbookMatch: where did the PF money go
public/casefile.js      case ladder, RTI, reminders, helper link, HR message, diary, SMS summary, help desk
public/conversation.js  shared conversation controller (web, WhatsApp, /api/turn)
public/resolution.js    ResolutionLock: six checks, case fold, call handoff, callback, identity guidance
channels/ledger.mjs     append-only hash-chained case ledger
channels/cases.mjs      case API behind the officer PIN; public/authority.html is the demo console
web/                    the app's interface (Next.js, static export); loads the engine above at runtime
                        build: npm run build:web  (copies into public/ and writes the CSP hashes into vercel.json)
                        keep the script name build:web, not build: if Vercel rebuilt web/ on deploy, new chunk
                        hashes would no longer match the CSP in vercel.json and the page would not start
public/filing.js        voice filing: registry match, field-by-field read-back and corrections, consent, form view
public/personas.js      the fictional callers and the demo member registry
providers/ocr.mjs       on-server document reader (Tesseract + rules)
providers/vaani.mjs     self-hosted VAANI speech
public/speech-text.js   text → natural spoken Hindi (amounts, dates, acronyms)
server.mjs              zero-dependency server: speech providers, document reader, cases, calls
tools/                  VAANI launcher and warm-up, provider check, field check, sample screenshot source
deck/                   finale deck (Shesh_Finale_Deck.pdf/.pptx, source deck/finale/build.js) + earlier decks
```

Not affiliated with EPFO or the Government of India. No bank access, OTP collection, payment verification or automatic filing.
