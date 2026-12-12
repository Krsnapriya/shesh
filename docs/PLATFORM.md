# Shesh as a platform: one engine, many channels

The web demo proved the decisions. This branch turns it into something that can reach workers where they already are.

## Architecture

```
 WhatsApp voice note / photo ─┐                       ┌─ VAANI SraVaani (speech → text) · Tesseract (photos)
 Web app (mic, screenshots)  ─┼─► public/conversation.js ─► MeaningLock (rules reader; a model may only propose)
 Phone line (Twilio)         ─┘   one controller,       ├─ PassbookMatch / two-ledger check
                                  pure & testable       ├─ bank-merger + cross-script name checks
                                                        └─ case ladder (EPFiGMS → 14470 → RTI → CPGRAMS)
 Replies ◄── output gate (checked fixed lines; facts must match the verified Hindi) ◄── VAANI DhVaani voice + text
```

- `public/conversation.js`: the conversation controller. It takes a turn and returns replies plus effects (draft, case, ledger). It has no UI or audio and no storage; the model call is injected.
- `channels/whatsapp.mjs`: Meta Cloud API webhook: voice notes, images, text and buttons. It handles consent, deletion, duplicate deliveries and signature checks.
- `channels/store.mjs`: server state for channels without a browser. Keyed by a salted phone hash, AES-256-GCM, 30-day expiry. Upstash Redis or in-memory.
- `POST /api/turn`: a stateless turn for any client that keeps its own state.
- `sarvam-mock.mjs` + `tools/wa-sim.mjs` + `tools/cost.mjs`: the full journey runs with **zero API credits**.

## What a worker sees on WhatsApp

1. "Namaste", then a consent message with buttons. Nothing is transcribed before "हाँ, शुरू करें".
2. A photo of the claim status. Shesh reads it back by voice note and text.
3. Voice notes in Hindi, Hinglish or another language. Every reply is a voice note plus the same words as text, and every voice note is echoed back as "🎙 मैंने सुना: …" so a mishearing is visible.
4. A bank passbook photo. PassbookMatch says which credit was salary and whether the PF amount arrived. An EPFO passbook photo captioned "epfo" plus a bank photo runs the two-ledger check.
5. The complaint text to paste into EPFiGMS, the bank and name checks, then the full escalation ladder with dates and links.
6. "file kar diya, number …", "UTR mila …", "aage kya karun?", "share" (a helper link with no names), "rti", "mera data hatao".

## Measured cost per case (simulated, zero credits spent; Sarvam prices, before the move to VAANI)

`node tools/cost.mjs 300 [--no-cache]`: 300 simulated workers with different claim amounts, dates, banks and names. Each completes the WhatsApp journey (about 12 messages in, 35 out, 11.6 voice notes). Units are metered exactly as Sarvam bills them and priced at Sarvam's published list prices (docs.sarvam.ai/api/pricing, read 6 Dec 2026; excl. GST).

| Per case (INR) | No speech cache | With shared speech cache |
|---|---|---|
| Speech-to-text (Saaras, ₹0.49/min, 17 s) | 0.14 | 0.14 |
| Voice replies (Bulbul v4-flash, ₹2/1K chars, 12.2 voice notes) | 3.17 | 1.47 |
| Understanding (Sarvam-105B, ₹10/₹25 per M tokens, 5 calls) | 0.06 | 0.06 |
| Screenshot + passbook reading (gemma4, ₹35/₹90 per M tokens) | 0.08 | 0.08 |
| **Total** | **3.45** | **1.75** |

- **Voice is 90% of the cost.** 55% of what Shesh says is a fixed sentence ("आपका खाता किस बैंक में है?"), so a cache pays for those once. The simulation runs in one process, which equals a fully shared cache; in production that needs the Upstash store (per-instance caches alone save less). It caches only Shesh's own sentences, never what a worker said.
- **WhatsApp:** Meta does not charge for replies inside the 24-hour customer-service window, which covers this whole journey. Proactive reminders (day 15, day 21) would be paid utility templates; we have not built them yet.
- **Limits:**
  - Token counts in the simulation are estimates (about 3 characters per token, image input not modelled exactly).
  - ASR seconds assume 2.2 words per second; real voice notes include pauses.
  - Sarvam-105B is on "introductory" pricing through the end of 2026.
  - Our own Round 2 spend was higher per session, because development and test runs were billed too.

## Not done yet (honest list)

- A real WhatsApp number needs the owner's Meta developer account, a token and a verified business. The channel is built and tested in the simulator; no real phone has used it.
- Voice replies go out as MP3 audio messages. WhatsApp shows a voice-note bubble only for OGG/Opus, and Sarvam's docs disagree on whether Opus output works on REST.
- The web app (`web/`, built into `public/`) is now a thin client over `conversation.js`: it loads the engine files at runtime and keeps no decision logic of its own. The older page stays at `/classic.html` and still runs its own turn loop. The controller has its own fuzz test (2,000 random model outputs, 0 bad actions, 99.95% of journeys completed).
- A real WhatsApp deployment refuses to run without Upstash, `SESSION_KEY` and `PHONE_SALT`: Vercel runs many instances, so memory state would lose conversations.
- Webhook signature verification has not been tested against Meta's real bytes on Vercel. If the platform has already consumed the body, the request fails loudly rather than skipping the check.
- Graph API version `v23.0` is a configurable default (`WA_GRAPH_VERSION`), not checked against Meta's current docs.
- Opt-in reminders need the number stored, encrypted, and an approved Meta utility template.
- A missed-call/IVR line for feature phones would use the same controller behind a telephony provider.

## Speech and language provider

Shesh's decisions never depend on a vendor: the engine (`public/*.js`) only sees transcripts and readings. The server talks to one provider at a time, chosen by `SPEECH_PROVIDER`:

- **VAANI** (`providers/vaani.mjs`, what runs now): self-hosted SraVaani (listening) and DhVaani (speaking, non-commercial licence), no language model, no live translation (English and Telugu replies are checked fixed lines in `public/reply-i18n-data.js`), Tesseract for photos. See [VAANI.md](VAANI.md).
- **Sarvam** (removed 12 Dec 2026): Saaras, Bulbul, Sarvam-105B, Mayura, Sarvam Vision. The cost figures above were measured with it; on VAANI the per-call cost is the Mac's electricity.
- **Google Gemini** (`providers/gemini.mjs`): one key for listening, speaking (WAV), understanding, translation and reading images. On the free tier Google may use and human-review what is sent, so the consent text says so and only fictional data should be used; set `GEMINI_PAID=1` on a paid project. WhatsApp plays only MP3/OGG, so with Gemini WhatsApp replies are text only.

`/api/capabilities` reports the provider and its model labels, and every interface takes its wording from there. Any refusal that means the provider is unusable (credits, quota, invalid key) comes back with `providerDown: true`, and every channel switches to the browser's speech and the rules reader. The live check (`tools/sarvam-smoke.mjs`) runs against either provider: `.github/workflows/sarvam.yml` and `.github/workflows/gemini.yml` (manual, needs the `GEMINI_API_KEY` secret, and saves spoken samples to listen to).

A Wispr adapter would be one more file in `providers/` with the same five functions.
