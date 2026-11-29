# shesh.

[![CI](https://github.com/Krsnapriya/shesh/actions/workflows/ci.yml/badge.svg)](https://github.com/Krsnapriya/shesh/actions/workflows/ci.yml) [![Live site](https://github.com/Krsnapriya/shesh/actions/workflows/pages.yml/badge.svg)](https://krsnapriya.github.io/shesh/)

**Live:** https://krsnapriya.github.io/shesh/
### When the system says “Settled,” but the person isn't.

**Round 2 / Civic Services — India Runs on Voice · Scaler × Wispr Flow**

A functional, voice-led grievance-follow-up prototype for Indian EPFO members who cannot reconcile a withdrawal marked **Settled** with bank activity. A worker speaks Hindi/Hinglish, corrects an earlier statement, clarifies an unidentified deposit, and leaves with a reviewed follow-up requesting the payment date and UTR/transaction reference. No real financial data is needed or wanted.

**Important:** **Not an official government app.** Not affiliated with EPFO. It cannot read banking records, prove settlement, submit a government grievance, or release PF money.

## Run with one command (Docker)

```bash
docker compose up --build
# open http://localhost:3000
```

No secret keys are needed to start. CI builds this image, starts it with no keys and smoke-tests it on every push ([CI workflow](.github/workflows/ci.yml)). Optional natural Hindi voice: `SARVAM_API_KEY=your_key docker compose up --build`.

## Run in 20 seconds — no package installation needed

Prerequisite: **Node.js 20+**.

```bash
cd shesh-round2
npm start
# open http://localhost:3000
```

The app runs with **zero third-party npm dependencies**. `localhost` is a secure context for microphone permission in compatible browsers. For use on a phone over the network, deploy behind **HTTPS**.

Check the decision engine:

```bash
npm test
npm run check
```

The typed fictional demo works completely offline from paid AI services. There is **no pretend ASR**: quick-reply example chips are explicitly labelled typed demo inputs.

## Speak, don't fill a form

1. Click **Use fictional response** (optional; **Start with voice only** also works).
2. Confirm the ₹48,500 fictional claim and date using speech **“haan”** or the Hindi tap option.
3. Say **“Complaint close ho gayi, par paise nahi aaye.”** Confirm the read-back.
4. Interrupt Shesh by tapping the mic and say **“Ruko, kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi.”**
5. Choose any branch **by voice**:
   - **“Haan PF ka tha” → “48500”**: Shesh does **not** draft a false nonpayment allegation.
   - **“Haan PF ka tha” → “10000”**: Shesh keeps the ₹38,500 discrepancy unresolved and offers reconciliation.
   - **“Nahi, salary thi”**: Shesh offers a reference-request message.
   - **“Pata nahi”**: Shesh preserves the unidentified source as `UNKNOWN`.
6. Say **“haan”** to approve drafting, or **“nahi”** to decline. Say **“dobara sunao”**, **“English mein”**, **“short karo”**, or **“badlo”** to review/revise.
7. Review, listen, and optionally copy the message to use on the official grievance portal. The app never files anything.

The intentional fictional demo is dated **13 November 2026**; “kal” is interpreted as **12 November 2026** rather than the current real date.

## Voice providers

**Natural speech output.** Every reply is rewritten for the ear before it is spoken ([`public/speech-text.js`](public/speech-text.js)): `₹48,500` is said as “अड़तालीस हज़ार पाँच सौ रुपये”, `10 नवंबर 2026` as “दस नवंबर”, `PF`/`EPFO`/`UTR` letter by letter, and quotes/slashes are removed. Speech is split at sentence boundaries so it does not stall or clip. In the browser, Shesh prefers neural/network Hindi voices (Edge “Swara Online (Natural)”, Chrome “Google हिन्दी”) over compact device voices. On the live site, every line Shesh can say (all conversation branches, found by walking the MeaningLock state machine) is pre-rendered with Sarvam Bulbul in CI ([`tools/prerender-voice.mjs`](tools/prerender-voice.mjs)); the API key is a GitHub Actions secret and never reaches the browser. Lines that depend on unusual user input fall back to the browser voice. When self-hosting with a Sarvam key, it uses Bulbul v4 Flash live (`simran_hi_conversation`, conversational style), with responses cached so replays are instant.

The audio and speech UI are real, not pre-recorded simulation.

**A. Browser speech (no key):** On supported Chrome environments, use the **Browser voice** dropdown. It uses the browser's actual SpeechRecognition service and browser speechSynthesis. Browser recognition may use the browser vendor's remote servers; the app requests consent. A supported Hindi voice may not be installed on every machine. It is not the same as Saaras and cannot promise code-mixing accuracy.

**B. Sarvam API (optional, better suited to Hindi/Hinglish):**

```bash
# Never commit your key or share it with the browser
export SARVAM_API_KEY='YOUR_OWN_SARVAM_API_KEY'
npm start
```

Then select **Sarvam voice**. The server-side endpoints integrate:

- `POST /api/transcribe` → `POST https://api.sarvam.ai/speech-to-text` with `model=saaras:v4`, `mode=codemix`, and 25-second maximum clips in the frontend.
- `POST /api/speak` → `POST https://api.sarvam.ai/text-to-speech` with `model=bulbul:v4-flash`, `speaker=simran_hi_conversation`.

Server keys never enter the browser bundle. Supported audio includes WebM/Opus. Browser echo cancellation, noise suppression and automatic gain control are requested for the Sarvam recording path. A local 8-second low-volume prompt is a heuristic, not an ASR confidence score.

**These live provider paths have not been tested with a real API key in this environment.** Integrate/test on your own device before claiming them as demonstrated.

## What MeaningLock actually implements

The app is **not just a chat mockup**. [`public/meaninglock.js`](public/meaninglock.js) is a dependency-free state machine with:

- Provenance-tagged event history, append-only corrections, immutable original fictional evidence;
- Evidence rules: `Settled ≠ credited`, `Disposed ≠ resolved`, `unidentified payment ≠ PF receipt`, `worker report ≠ bank verification`;
- Clarification when candidate interpretations imply different preferred actions: `PF → verify full amount`, `salary → request transaction reference`, `unknown → preserve uncertainty`;
- A decision receipt showing competing interpretations, rejected conclusions, action and reason;
- Two unsuccessful attempts per fact before a safe `UNKNOWN` fallback;
- Separate outcomes for full credit, partial credit, salary and unknown origin, plus user consent before drafting;
- Hindi and English follow-up drafts with worker-reported uncertainty represented as uncertainty.

The **offline prototype uses a deterministic Hindi/Hinglish intent parser and three explicit counterfactual candidates**. It does **not claim** to run an LLM or infer every real dialect, and should not be described as having generalizable measured AI accuracy. A future LLM interpretation proposer can be substituted behind the typed gate after rigorous annotation and testing. The deterministic rule engine does not independently establish semantic truth.

## Privacy and limitations

- Demo data and fake documents only. Do **not** upload real EPFO records, banking screenshots, account numbers, OTPs or passwords.
- Browser recognizes speech through its provider; Sarvam processes recorded audio if its configured mode is selected. **Audio necessarily reaches that STT provider before transcript redaction**. This prototype does not make any promise that all spoken secrets can be removed before speech-provider processing.
- Client-side redaction attempts to obscure detected OTPs/account numbers before showing recognized text; these filters are heuristic and cannot be considered comprehensive protection. All conversations remain only in memory in the browser session. Clear session wipes this state. The server does not save recordings or transcripts.
- Screenshot upload is a **local preview**. OCR/vision is not configured in the dependency-free demo. The user must review/enter fields manually; uploaded images are not silently treated as verified documents.
- Payment origin and received amount are always **reported by the worker**, not independently verified. This is not financial advice.
- Sarvam service availability, Android audio-device behavior, accent coverage and performance on real recorded speech have not been independently verified in this environment.
- The trace shows **decision-policy evidence**, never model private reasoning or invented confidence scores.

## Project structure

```text
shesh-round2/
├── public/
│   ├── index.html             Accessible, responsive conversation and evidence UI
│   ├── styles.css             Mobile-first design system
│   ├── app.js                 Mic, playback, transcripts, facts, audit, drafts
│   ├── fixture.js             Explicitly fictional claim and date
│   └── meaninglock.js         Independent pure-JS decision state machine
├── server.mjs                 Zero-dependency static server + secure Sarvam proxy
├── tests/
│   ├── meaninglock.test.mjs   Deterministic adversarial conversation tests
│   └── server.test.mjs        HTTP behavior and privacy/error boundary tests
├── SUBMISSION.md             Competition description, tech claims and limitations
├── DEMO_SCRIPT.md            Judge-facing 90-second demo and backup
├── .env.example              Configuration template
└── package.json
```

## Architecture

```text
Human speech ──┬── Browser SpeechRecognition (when supported)
               └── MediaRecorder → Node server → Saaras v4 (when configured)
                             ↓
                   Transcript review/redaction
                             ↓
                Deterministic intent candidates
                             ↓
                     MeaningLock policy
             ┌───────────────┴────────────────┐
         Uncertain fact                   Authorized action
          Clarify or UNKNOWN             Spoken response + draft
             └───────────────┬────────────────┘
                  Hindi speech + fact cards
               Browser voice / Bulbul v4 Flash
```

## Submission checklist

- [x] Single theme: **Civic Services**.
- [x] Specific task completed mainly through speech: follow-up grievance composition.
- [x] Works with a functional local demo; not a slides-only app.
- [x] Multiple outcomes and consequential spoken corrections.
- [x] MeaningLock audit and evidence provenance.
- [x] Hindi/Hinglish responses, tap to interrupt, alternate input.
- [x] No false official integration or automatic grievance submission.
- [x] Automated pure-engine tests.
- [ ] Test microphone, Hindi ASR, Android audio and synthesis on a physical device.
- [ ] Configure Sarvam key (optional), test with live API, and record actual demo.
- [ ] Deploy to an HTTPS public host and fill the dashboard URL (if requested).
- [ ] Review organizer's exact Round 2 upload/link/video requirements in your authenticated dashboard.

### Official integration documentation

- Saaras v4 REST: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api
- Bulbul v4 Flash REST: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api
- EPFiGMS portal (external, manual use only): https://epfigms.gov.in/
