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

MEASURED_TABLE

## What this means for each surface

- **Web app and simulated call:** works. An uncached Shesh line waits for DhVaani; the warm-up script renders the
  demo's lines once, and the cache makes repeats instant. Because the caller's cached audio is identical each run,
  recognition is identical too, so a warmed demo replays the same way.
- **Phone call (Twilio):** Twilio waits 15 s for each answer. With VAANI each sentence is its own clip: cached
  sentences play in DhVaani's voice; a sentence not cached within `VAANI_CALL_BUDGET_MS` (6 s) is spoken by Twilio's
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
