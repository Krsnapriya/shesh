# VAANI instead of Sarvam

`SPEECH_PROVIDER=vaani` replaces Sarvam's speech with self-hosted VAANI models. No Sarvam call is made.

| Job | Sarvam (default) | With VAANI |
|---|---|---|
| Speech recognition | Saaras v4 | **Your SraVaani fine-tune** (`.nemo`, NeMo), self-hosted |
| Voice | Bulbul v4 | **DhVaani-0.5** (ARTPARK-IISc), self-hosted, bundled synthetic reference voice |
| Understanding | Sarvam-105B + rules reader | **Rules reader only** (MeaningLock's offline path) |
| Translation | Mayura, number-gated | **Checked fixed phrases** (read-backs, handoff, callback), else Hindi |
| Document reading | Sarvam Vision | **Off**: type the amount instead |

Code: [`providers/vaani.mjs`](../providers/vaani.mjs) (adapter), `server.mjs` (switch), the service itself is
`vaani_service/app.py` in the shesh-portals repo. Languages: Hindi, Telugu, Kannada, English; other languages fall
back to the browser's own speech, as when no provider is configured.

## Run it (one Mac, no internet needed for speech)

```bash
tools/vaani-local.sh          # recognition :8766, voice :8765, Shesh :3000 — all on 127.0.0.1
SHESH=http://localhost:3000 node tools/vaani-warm.mjs     # once: renders the demo's lines into the voice cache
```

The launcher expects `~/shesh-vaani` (Python environments, DhVaani checkout, reference clip, cache), the service code
in `~/shesh-portals`, and the `.nemo` in `~/Downloads`; each path can be overridden. It creates a random key per run;
the VAANI processes refuse any request without it (`X-Vaani-Key`).

## Measured on this Mac (M-series, 11 Dec 2026)

| What | Result |
|---|---|
| Model load at start-up | `.nemo` ~40 s, DhVaani ~5 s (the launcher does both before it says ready) |
| Recognition, one caller answer (8 kHz) | median **0.7–1.2 s** when the Mac is otherwise idle; 6–8 s while DhVaani was rendering at the same time |
| DhVaani voice, uncached | **~190 ms per character** (a 100-character line ≈ 13–19 s); short sentences (≤40 chars) median 6.0 s |
| DhVaani voice, cached | instant (served from disk) |
| Both simulated calls (Ramesh hi, Lakshmi te), synthetic voice → 8 kHz → SraVaani → rules reader | **both reach a case and both handoff yeses are heard**; a replay gives identical transcripts |
| Full Ramesh call on `/call.html` in Chrome, warmed, playback off | 44 s, case sent to the console |
| Warm-up for the demo (both calls, both scripted phone calls, every handoff/callback sentence in hi + te) | ~23 min once; 165 clips, 29 MB in `~/shesh-vaani/cache` |

Findings from the run:
- **"PF" is still lost**: "पता नहीं PF था या सैलरी" was heard as "पता नहीं था या सैलरी" (the same weakness the shesh-portals
  evaluation found). The engine still moved on correctly in this script.
- **Wrong script on short answers**: "सिंडिकेट बैंक" came back in Kannada letters, a Telugu bank name and "లక్ష్మి పి"
  in Devanagari. The adapter now moves such output to the caller's script; the result has small artefacts
  ("सिंडिकेट् ब्यांक्").
- Lines that contain a case number are new every time, so on the web that one sentence is rendered live (10–20 s).

## What this means for each surface

- **Web app and simulated call:** works. An uncached Shesh line waits for DhVaani; the warm-up script renders the
  demo's lines once, and the cache makes repeats instant. Because the caller's cached audio is identical each run,
  recognition is identical too, so a warmed demo replays the same way.
- **Phone call (Twilio):** Twilio waits 15 s for each answer. With VAANI each sentence is its own clip: cached
  sentences play in DhVaani's voice; a sentence not cached within `VAANI_CALL_BUDGET_MS` (9 s) is spoken by Twilio's
  built-in voice instead, and DhVaani keeps rendering it into the cache for next time. Sentences with a case's last
  characters are always rendered live. Real callers say unscripted things, so expect a mix of voices on real calls.
- **Vercel (shesh-alpha):** VAANI cannot run there. It could only reach VAANI through a tunnel to this Mac
  (`VAANI_URL` + `VAANI_KEY` in Vercel), which changes on every restart and needs the Mac awake. The live site stays on
  Sarvam unless you set `SPEECH_PROVIDER=vaani` yourself.

## Licences and data

- **DhVaani-0.5 is CC-BY-NC-4.0: non-commercial use only.** A hackathon demo is non-commercial; a paid deployment
  would need another voice.
- The reference voice is DhVaani's own bundled synthetic sample, not a recording of a real person.
- The `.nemo` is your private fine-tune; it is not uploaded anywhere. The voice cache (`~/shesh-vaani/cache`) and any
  audio are never committed.
