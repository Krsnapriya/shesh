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
| **Safe by design** | OTPs, passwords and account numbers are redacted from transcripts; nothing is stored server-side; per-IP rate limits protect the demo key. |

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
docker compose up --build          # one command; no keys needed to start
SARVAM_API_KEY=sk_... docker compose up --build   # full Sarvam experience
# or: npm start  (Node 20+, zero npm dependencies)
```

Deploy: Vercel (`vercel.json` + `api/index.js`, auto-deploys from `main`) or any Docker host (`railway.json` included). Set `SARVAM_API_KEY` as an environment variable.

## Verified

- `npm test`: 44 tests: every conversation branch, false-commitment guards, the dual-reader gate, screenshot documents, spoken amounts (“das hazaar”), redaction and server boundaries.
- **CI** builds the Docker image, runs it with no keys and smoke-tests it ([ci.yml](.github/workflows/ci.yml)).
- **Sarvam live check** ([sarvam.yml](.github/workflows/sarvam.yml), [tools/sarvam-smoke.mjs](tools/sarvam-smoke.mjs)) runs the real server against Sarvam with the repo secret: TTS in 6 languages, STT round-trips with language detection, 10 understanding cases, translation in 4 languages, and Vision reading the [fictional sample screenshot](public/sample-screenshot.png).

Not established: accuracy on real field recordings, Android device coverage, outcomes with real workers.

## Files

```text
public/meaninglock.js   decision state machine + dual-reader gate (pure JS, tested)
public/app.js           voice loop, orb, Meaning Lens, facts, draft
public/speech-text.js   text → natural spoken Hindi (amounts, dates, acronyms)
server.mjs              zero-dependency server + Sarvam proxy (STT, TTS, LLM, translate, vision)
tools/                  Sarvam live check, demo recorder, video finisher, sample screenshot source
deck/                   pitch deck (HTML source + PDF)
```

Not affiliated with EPFO or the Government of India. No bank access, OTP collection, payment verification or automatic filing.
