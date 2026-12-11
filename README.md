# shesh.

[![CI](https://github.com/Krsnapriya/shesh/actions/workflows/ci.yml/badge.svg)](https://github.com/Krsnapriya/shesh/actions/workflows/ci.yml) [![Sarvam live check](https://github.com/Krsnapriya/shesh/actions/workflows/sarvam.yml/badge.svg)](https://github.com/Krsnapriya/shesh/actions/workflows/sarvam.yml)

**When the system says “Settled,” but the person isn’t.**
India Runs on Voice · Scaler × Wispr Flow · Round 2 · Civic Services

**Live:** https://shesh-alpha.vercel.app · **Not an official government app.** Fictional data only.

An EPFO member’s PF withdrawal shows **Settled**. Their bank shows nothing they can identify. The grievance reply just repeats “settled.” Shesh is a voice-first companion for that moment: the worker talks in their own language, Shesh works out what they *mean*, asks only the question that changes the next step, and hands them a follow-up they control.

## What it does

| | |
|---|---|
| **Talk in your language** | Sarvam **Saaras v4** transcribes and auto-detects the language (Hindi, Hinglish, Telugu, Tamil, Bengali, Marathi, Kannada, Gujarati, English…). Shesh replies in that language: Sarvam **Mayura** translates, Sarvam **Bulbul** speaks with a native voice per language. |
| **Two readers, one gate (MeaningLock)** | Every utterance is read twice, independently: by deterministic rules and by **Sarvam-105B** (structured JSON output, phase-scoped intents, competing readings with likelihoods). If they agree, Shesh acts. If they disagree on anything consequential (paid vs. not paid, PF vs. salary), or the model itself sees competing readings, Shesh **asks instead of guessing**, at most twice, then records `UNKNOWN`. |
| **Meaning Lens** | The ambiguity is visible: when one sentence could mean two things with different next steps, the branches appear, then lock or strike out as the worker answers. Blocked conclusions (“Settled ≠ credited”) are shown. |
| **Reads the screenshot** | Upload the reply screenshot: **Sarvam Vision** extracts amount, status and dates, and Shesh reads them back for spoken confirmation before using them. |
| **Hands-free, interruptible** | Voice-activity detection ends a turn when you pause; Shesh listens again after it speaks; talk over it (headphones) or tap to interrupt. |
| **Leaves with the right message** | With consent, an editable Hindi/English request for settlement date, amount and UTR. It's read aloud, can be explained in the worker's language, and can be copied or shared on WhatsApp. Nothing is filed automatically. |
| **Where it goes next** | Once the message exists, Shesh opens a **case** with a ladder: fix records (if needed) → EPFiGMS (read by the EPFO regional office's grievance cell) → day 15 reminder + helpline 14470 → day 21 RTI (Shesh drafts it: payment date, IFSC used, UTR, bounced?) → day 30 CPGRAMS / district camp; with a UTR, bank branch → RBI complaint portal. Voice commands: “file kar diya, number …”, “UTR mila …”, “aage kya karun?”. Calendar reminders (.ics) and a **helper link** for a union desk/NGO/family. The case lives in the link's #fragment and on the worker's phone, never on a server. |
| **PassbookMatch (evidence, not memory)** | The worker photographs the passbook page or pastes the bank SMS. Sarvam Vision reads every row; [`public/reconcile.js`](public/reconcile.js) scores each credit on amount (= claim, claim − TDS only above ₹50,000, or 2–3 credits that sum to it), date (after settlement, NEFT window), description (EPF/EPFO vs SAL), monthly recurrence and page coverage. Verdicts: found / found after TDS / split / partial / ambiguous / **not found** (attached to the grievance and RTI as evidence). It answers “PF tha ya salary?” from evidence, and the worker confirms. A salary equal to the claim is never called PF. |
| **Built for India's diversity** | Two root-cause checks by voice: **merged banks** (15 banks merged 2017–2020; a UAN with their old IFSC can make NEFT bounce) and **names across scripts**: one transliterator for all nine major Brahmic scripts (Unicode's parallel blocks), Indian spelling folding (Lakshmi/Laxmi, Mohd/Mohammad, Bikash/Vikas), initials, Kumar/Devi, and guards that never merge different people (Priya ≠ Riya). [`public/diagnose.js`](public/diagnose.js) |
| **For workers who can't read: assisted filing** | Nobody can file for a worker without their UAN login and an OTP, so Shesh does everything else by voice, then hands a trusted helper (CSC, union desk, family) a **helper sheet**: for each remaining step, the portal, the exact menu path from EPFO's own booklet, what to type, and which Shesh text to paste. The worker sits beside the helper for the OTP. The sheet has no UAN, Aadhaar, OTP or names. Say “पर्चा”, tap the button, print it, or get it on WhatsApp ([`public/helpsheet.js`](public/helpsheet.js)). |
| **Before the portal opens** | Most workers get stuck before filing: the OTP goes only to the Aadhaar-linked mobile, the UAN is unknown or not activated, the password is forgotten, the SIM changed, there are two UANs. Say “OTP nahi aata” or “UAN nahi pata” at any point: Shesh answers from EPFO's own booklet (Q3–Q40) and every helper sheet starts with this check. Mobile and Aadhaar numbers are hidden even when you say “number”. |
| **Telugu, end to end** | A Telugu speaker can tell the story, answer yes/no, plan nominees (“భార్య మరియు ఇద్దరు పిల్లలు”) and reach every route with the rules reader alone. Words not yet native-reviewed. |
| **A phone call, not an app** | `/call.html`: a help desk starts a call and Shesh asks its questions by voice, with two fictional callers (a Hindi factory worker, a Telugu nurse). The simulated call needs no phone; real calls need Twilio. [docs/CALLS.md](docs/CALLS.md) |
| **Tracked to resolution** | A call ends with a case only after the caller confirms Shesh's read-back and agrees to send it. A demo officer console (`/authority.html`) acts on the case; a callback (simulated, or by phone with the number re-entered by the help desk) asks the citizen whether the money arrived; on a call, 1/2 on the keypad also answer. The case closes only when six checks hold (identity by officer, meaning, consent, resolution fits, independent evidence, citizen confirms), recorded in a hash-chained ledger; "not received" reopens it. [docs/RESOLUTION.md](docs/RESOLUTION.md) |
| **VAANI instead of Sarvam** | `SPEECH_PROVIDER=vaani`: speech recognition by your own SraVaani fine-tune and the voice by DhVaani, both self-hosted on one Mac (`tools/vaani-local.sh`). Understanding falls back to the rules reader, translation to checked fixed phrases, document reading is off. Measured and limits: [docs/VAANI.md](docs/VAANI.md) |
| **Who it serves** | Checked group by group against the brief, gaps included: [docs/USERS.md](docs/USERS.md) |
| **Nominees and death claims** | “Nominee jodna hai”: Shesh asks who (relations only, never names), splits shares to exactly 100%, flags minors (guardian needed), outside-family nominees (invalid if the member has a family) and how pension really works (spouse, max 2 children up to 25), then gives the e-nomination sheet. “Ghar mein death ho gayi”: which forms (20, 10D, 5(IF) on one composite form), who claims, what the family can get, large families (more than five members on an attested sheet). A death with a settled but unpaid claim becomes the claimant's own complaint, after a "haan". Every rule is sourced in [docs/FACTS.md](docs/FACTS.md) rows 21–36. |
| **Safe by design** | OTPs, passwords and account numbers are redacted from transcripts; conversations are not stored server-side; cases sent to the demo officer console are kept encrypted for up to 90 days; Shesh writes no phone number, name or ID number into a case (officer notes are free text); per-IP rate limits protect the demo key. |

## Architecture

```text
mic ──VAD──► /api/transcribe ─► Saaras v4 (language auto-detect)
                                   │ transcript + language
              ┌────────────────────┴───────────────────┐
        rules reader                          /api/understand ─► Sarvam-105B (JSON schema)
              └──────────► reconcileIntent (MeaningLock gate) ◄──┘
                                   │ agree → commit · disagree → ask · twice → UNKNOWN
                          MeaningLock state machine (pure, tested)
                                   │ Hindi reply + receipts + facts
                 /api/translate ─► Mayura (if the worker spoke another language)
                 /api/speak ────► Bulbul v4 Flash / v3 (per-language voice), sentence-pipelined
screenshot ─► /api/read-document ─► Sarvam Vision ─► fields to confirm
```

The Sarvam key lives only on the server (`SARVAM_API_KEY`), never in the browser. Without a key the app still runs: browser speech recognition/synthesis and the rules reader take over.

## Run it

```bash
docker compose up                  # one command (docker-compose.yml); no keys or .env needed
SARVAM_API_KEY=sk_... docker compose up --build   # full Sarvam experience
# or: npm start  (Node 20+, zero npm dependencies)
```

Deploy: Vercel (`vercel.json` + `api/index.js`, auto-deploys from `main`) or any Docker host (`railway.json` included). Set `SARVAM_API_KEY` as an environment variable.

## Verified

- `npm test`: 224 tests: PassbookMatch (exact, TDS, split, partial, not found, coverage, salary-equals-claim safety, SMS parsing), Indian number idioms (dedh, dhai, sava, paune), the case ladder, RTI/ICS/helper link, the cross-script name matcher, merged banks, every conversation branch, false-commitment guards, the dual-reader gate, screenshot documents, spoken amounts (“das hazaar”), redaction and server boundaries.
- **CI** builds the Docker image, runs it with no keys and smoke-tests it ([ci.yml](.github/workflows/ci.yml)).
- **Sarvam live check** ([sarvam.yml](.github/workflows/sarvam.yml), [tools/sarvam-smoke.mjs](tools/sarvam-smoke.mjs)) runs the real server against Sarvam with the repo secret: TTS in 6 languages, STT round-trips with language detection, 10 understanding cases, translation in 4 languages, and Vision reading the [fictional sample screenshot](public/sample-screenshot.png).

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
public/classic.html     the earlier interface (public/app.js); also used by the demo recorder
public/speech-text.js   text → natural spoken Hindi (amounts, dates, acronyms)
server.mjs              zero-dependency server + Sarvam proxy (STT, TTS, LLM, translate, vision)
tools/                  Sarvam live check, demo recorder, video finisher, sample screenshot source
deck/                   pitch deck (HTML source + PDF)
```

Not affiliated with EPFO or the Government of India. No bank access, OTP collection, payment verification or automatic filing.
