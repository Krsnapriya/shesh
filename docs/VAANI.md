# VAANI: self-hosted speech

`SPEECH_PROVIDER=vaani` runs Shesh's speech on self-hosted VAANI models. No cloud speech call is made. (Sarvam was removed on 12 Dec 2026: its account had no credits left and every call was failing.)

| Job | Before (Sarvam, removed) | With VAANI |
|---|---|---|
| Speech recognition | Saaras v4 | **Your SraVaani fine-tune** (`.nemo`, NeMo), self-hosted |
| Voice | Bulbul v4 | **DhVaani-0.5** (ARTPARK-IISc), self-hosted, bundled synthetic reference voice |
| Understanding | Sarvam-105B + rules reader | **Rules reader only** (MeaningLock's offline path) |
| Translation | Mayura, number-gated | **Checked fixed lines**: every reply the conversation can say has an English and a Telugu line (`public/reply-i18n-data.js`, 253 each; numbers, dates and IDs are lifted out and put back, then `sameFacts` checks them). Other languages hear Hindi. Telugu awaits native review: `docs/native-review/reply-te.csv` |
| Document reading | Sarvam Vision | **Tesseract OCR + rules on the server** (providers/ocr.mjs); reads the fictional samples and a photographed test page field for field |

Code: [`providers/vaani.mjs`](../providers/vaani.mjs) (adapter), `server.mjs` (switch), the service itself is
`vaani_service/app.py` in the shesh-portals repo. Languages: Hindi, Telugu, Kannada, English; other languages fall
back to the browser's own speech, as when no provider is configured.

## Run it (one Mac, no internet needed for speech)

```bash
tools/vaani-local.sh          # recognition :8766, voice :8765, Shesh :3000 — all on 127.0.0.1
tools/vaani-local.sh --tunnel # the same, plus a public https address for a phone, a judge, or Twilio
SHESH=http://localhost:3000 node tools/vaani-warm.mjs     # once: renders the demo's lines into the voice cache
```

The launcher expects `~/shesh-vaani` (Python environments, DhVaani checkout, reference clip, cache), the service code
in `~/shesh-portals`, and the `.nemo` in `~/Downloads`; each path can be overridden. It creates a random key per run;
the VAANI processes refuse any request without it (`X-Vaani-Key`).

## Measured on this Mac (M-series, 11 Dec 2026)

| What | Result |
|---|---|
| Model load at start-up | `.nemo` ~40 s, DhVaani ~5 s (the launcher does both before it says ready) |
| Recognition, one caller answer (8 kHz) | median **0.7–1.2 s** when the Mac is otherwise idle; 6–11 s while DhVaani renders at the same time (they share the GPU) |
| DhVaani voice, uncached | **~94 ms per character at 8 steps** (`VAANI_TTS_STEPS=8`, the launcher's default; DhVaani's own 16 steps: ~195 ms/char). 30 Shesh lines (hi + te) through 8 kHz and SraVaani: character error rate 0.5 % at both 8 and 16 steps |
| DhVaani voice, cached | instant (served from disk) |
| Both simulated calls (Ramesh hi, Lakshmi te), synthetic voice → 8 kHz → SraVaani → rules reader | **both reach a case and both handoff yeses are heard**; a replay gives identical transcripts |
| Full Ramesh call on `/call.html` in Chrome, warmed, playback off | 44 s, case sent to the console |
| Warm-up for the demo (both calls, both scripted phone calls, every handoff/callback sentence in hi + te) | ~8 min once at 8 steps (23 min at 16) |

Findings from the run:
- **"PF" was lost in the voice, not the recogniser**: DhVaani does not voice Latin letters, so the caller's audio of
  "पता नहीं PF था" had no "PF" in it. Shesh now spells letters, digits and rupee amounts in the line's own script before
  DhVaani (`providers/vaani-voice-text.mjs`); the same line is now heard as "पता नहीं पीएफ था या सैलरी".
- **Wrong script on short answers**: "सिंडिकेट बैंक" came back in Kannada letters, a Telugu bank name and "లక్ష్మి పి"
  in Devanagari. The adapter moves such output to the caller's script word by word and fixes word endings
  ("सिंडिकेट ब्यांक", "బ్యాంక్"). Spelling inside a word can still differ ("ब्यांक" for "बैंक").
- Lines that contain a case number are new every time, so on the web that one sentence is rendered live (10–20 s).

## What this means for each surface

- **Web app and simulated call:** works. An uncached Shesh line waits for DhVaani; the warm-up script renders the
  demo's lines once, and the cache makes repeats instant. Because the caller's cached audio is identical each run,
  recognition is identical too, so a warmed demo replays the same way.
- **Phone call (Twilio):** Twilio waits 15 s for each answer. With VAANI each sentence is its own clip: cached
  sentences play at once; a new one renders within `VAANI_CALL_BUDGET_MS` (9 s; at 8 steps that covers about 95
  characters). A sentence still not ready plays a cached "एक पल।" and Twilio comes back to `/api/call/more` for it,
  then carries on (listening comes after it). Only after three such waits does Twilio's own voice read the rest.
  Tested with a fake slow VAANI (`tests/call-real.test.mjs`); not yet on a real call.
- **Vercel (shesh-alpha):** VAANI cannot run there. Instead run everything on the Mac with
  `tools/vaani-local.sh --tunnel`: a Cloudflare quick tunnel gives Shesh a public https address (printed at start,
  new on every start; the Mac must stay awake). On that address Shesh is public, so the fake Twilio is off; real calls
  work if you export the Twilio settings yourself and point the number's webhook at the printed address. One process
  keeps the call state in memory, so Upstash is not needed (`SHESH_SINGLE_PROCESS=1`). The public Vercel link has no VAANI and no Tesseract: browser voice and the rules reader, no document reading.
- **Real calls from the Mac:** fill in `~/shesh-vaani/twilio.env` yourself (the launcher refuses it unless it is
  `chmod 600`; it is never committed). With `TWILIO_SET_WEBHOOK=1` the launcher points your Twilio number's incoming
  calls at each run's new tunnel address, through Twilio's API with your credentials. On a trial account Twilio plays
  its own trial notice first, and can only call numbers you verified in the Twilio console. With Twilio set, a
  simulated call on that address also needs the help-desk PIN (typed in the real-call form).

## Licences and data

- **DhVaani-0.5 is CC-BY-NC-4.0: non-commercial use only.** A hackathon demo is non-commercial; a paid deployment
  needs either a commercial licence from ARTPARK-IISc or another voice.
- **Tried: Indic Parler-TTS** (ai4bharat, Apache-2.0, gated on Hugging Face; pinned 660bc53). The same 30 Shesh lines
  through 8 kHz and SraVaani: character error rate **1.1 %** (Hindi 0.3 %, Telugu 2.1 %) against DhVaani's 0.5 %, so
  quality is usable. But on this Mac (MPS) it took **~1,850 ms per character**, about 20× DhVaani at 8 steps (median
  50 s per short line; one 31-character Telugu line ran 10.5 min); float16 was no faster. Too slow for a live call or
  the web on this Mac; it would need a CUDA GPU server. Not wired in.
- The reference voice is DhVaani's own bundled synthetic sample, not a recording of a real person.
- The `.nemo` is your private fine-tune; it is not uploaded anywhere. The voice cache (`~/shesh-vaani/cache`) and any
  audio are never committed.

## Running it as the main deployment (12 Dec 2026)

`tools/shesh-service.sh install` writes `~/Library/LaunchAgents/com.shesh.vaani.plist`, which runs
`tools/vaani-local.sh --service` at login and again whenever it exits. In service mode the launcher clears its own
leftover processes, keeps the Mac from idle sleep while serving (`caffeinate -ims`; a closed lid on battery still
sleeps), writes the public address to `~/shesh-vaani/public-url.txt`, shows a notification with it, and exits as soon
as any part (ASR, voice, Shesh, tunnel) stops, so launchd restarts all of them (measured: about a minute, new address).
`status`, `url`, `restart` and `uninstall` do what they say.

- The address is a Cloudflare **quick tunnel**: it changes on every start, and Cloudflare offers quick tunnels for
  testing, without an uptime promise. A fixed address needs a Cloudflare account and a domain (named tunnel).
- The model is read from `~/shesh-vaani/models/` (a hard link to the file in Downloads: macOS does not let a
  background agent read `~/Downloads`).
- The Mac server sends the same security headers as Vercel (CSP, frame, referrer, permissions, nosniff) on every
  response, and HSTS behind the tunnel.
- Cases and member history survive restarts (`~/shesh-vaani/state`).
