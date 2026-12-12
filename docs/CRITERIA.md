# Shesh against the judging criteria (finale, 13 Dec 2026)

Every row points at something a mentor or juror can open or run. Where the honest answer is "not yet", it says so.

## Round 1 · mentors · 100 points

| Criterion | Weight | What Shesh has | Check it | Not yet |
|---|---|---|---|---|
| **Build depth**: logic, data and fallbacks beyond the APIs | 50% | **MeaningLock** (`public/meaninglock.js`): every plausible reading must lead to the same action or Shesh asks; **PassbookMatch** + two-ledger match (`public/reconcile.js`); merged-bank IFSC and cross-script name checks for nine scripts (`public/diagnose.js`); output gate: amounts and dates in English/Telugu replies come only from checked lines (`public/speech-text.js`); case ladder with RTI, helper sheet, HR message (`public/casefile.js`); hash-chained case ledger and officer console; voice filing with field-by-field read-back. No language model decides anything: the rules reader runs alone. | `npm test` (257), `npm run breaker` (2,269 attacks, 1 published limit), `/breaker.html` | Accuracy on real field recordings |
| **Live reliability**: mentors use it off-script | 20% | Two ways in, both on **Vercel at one fixed address** (https://shesh-alpha.vercel.app, Mumbai): the web app (browser voice) and **the phone number +91 80642 72179**, whose tool calls Vercel; call state in Upstash so any instance can answer. `docker compose up` adds self-hosted VAANI voice and photo reading anywhere. Every provider has a fallback: no VAANI → browser speech; uncached voice → waits, never switches voice mid-reply; translation missing → checked fixed line, else Hindi; Sarvam tool down → "एक पल, फिर से बोलिए।". Rate limits and daily caps keep one user from exhausting the demo. | `node tools/sarvam-check.mjs`; `/api/capabilities`; off-script prompts in `docs/BREAKER.md` | Photo reading and VAANI voice are not on Vercel (self-host only). Sarvam's model relays the caller's words and speaks Shesh's text: word for word in tests (12 Dec 2026), not guaranteed |
| **Voice-first flow**: how much of the core task is voice | 15% | The whole task runs by voice: tell the problem, interrupt, correct yourself, confirm the read-back, answer the bank and name checks, accept the message, hear the ladder, file the complaint field by field on a call. **On the phone there is no screen at all.** Typing is a fallback, never required. | Call the number; `/call.html` simulated call; `DEMO_SCRIPT.md` | |
| **User fit for voice**: clear user, real pain, why voice | 15% | EPFO members whose PF withdrawal says **Settled** but the money isn't in their bank: factory, retail, security, logistics, nurses, teachers on private payrolls (`docs/USERS.md`). 1,052 public complaints; in a hand-labelled 300, 72.6% of settled-but-unpaid posts give no cause (`docs/EVIDENCE.md` §1). Voice wins because they explain out loud, mid-correction, in Hindi/Hinglish/Telugu, and many can't fill English forms. | `docs/EVIDENCE.md`, `docs/USERS.md` | No real users yet; Telugu lines not native-reviewed |

## Round 2 · jury · 100 points

| Criterion | Weight | Shesh's answer | Evidence |
|---|---|---|---|
| **Problem and market** | 25% | 8.31 crore EPFO claims settled in FY 2025-26; 16,01,202 EPFiGMS grievances in FY 2024-25 (+1,74,328 on CPGRAMS); ₹9,330 crore in inoperative EPF accounts (as reported). Beachhead: PF. Next: every payment the state marks as sent (1,206 DBT schemes, ₹6.83 lakh crore in 2024-25, as reported). Buyers: union and NGO help desks, CSCs, payroll firms, state grievance cells. Free for workers. | `docs/EVIDENCE.md` §2, deck slides 2 and 9 |
| **Competitive edge and adoption** | 25% | EPFO's own channels (UMANG, EPFiGMS, 14470) take a complaint but don't diagnose it; chatbots and IVRs answer FAQs; dictation tools write text. Shesh's moat: **MeaningLock** (the model proposes, code decides; Breaker-tested), evidence from the worker's own passbook, India-specific root causes, and a phone number that needs no app or literacy. Adoption borrows trust: help desks and CSCs, a helper sheet for the OTP step. | deck slides 3, 6, 9; `docs/BREAKER.md` |
| **Technical depth and relevance** | 25% | Zero-dependency Node server, shared conversation controller for web, phone and Sarvam; self-hosted VAANI speech; on-server OCR; hash-chained ledger; Docker Compose with no keys; CI builds and smoke-tests the image. | `docs/WORKFLOW.md`, README, CI badge |
| **Risks and challenges** | 25% | Named with their mitigations in deck slide 8: Sarvam's model rewording (instructed, temperature "Compliant", read-back confirms, logged replies to compare); vendor and price risk (phone line from ₹3/min plus a monthly number; web speech is self-hosted); DhVaani voice is non-commercial (CC-BY-NC-4.0: a licensed voice before any paid use); hosting (Vercel at a fixed address, checked each morning with a three-turn call; the same image runs on any Docker host); data (consent first, OTP redaction, nothing filed automatically, Sarvam keeps recordings and summaries in India: disclosed in the greeting); no real-user data yet (pilot plan). | deck slide 8, `docs/CALLS.md`, `docs/ACTION_POLICY.md` |

## Submission rules

| Rule | Status |
|---|---|
| Voice-first, working prototype | Web (VAANI or browser voice) and a real phone number |
| `docker compose up` shows the main screen with no `.env` or keys | Yes; CI builds and smoke-tests the image with no keys |
| `.env.example` lists every variable | Yes, including `SARVAM_TOOL_TOKEN` |
| Public repo, public deployed link | github.com/Krsnapriya/shesh; https://shesh-alpha.vercel.app (web + phone tool) |
| Deck covers problem/solution, market, third-party dependencies with cost/availability risk, go-to-market | `deck/Shesh_Finale_Deck.pdf` and `.pptx` (10 slides: workflow, flowchart, architecture; all text, no screenshots needed; source `deck/finale/build.js`) |
