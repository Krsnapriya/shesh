# Shesh: project overview and options to extend

Status as of 17 Dec 2026. Finalist, Scaler × Wispr "India Runs on Voice".

- Live site: https://shesh-alpha.vercel.app
- Code: https://github.com/Krsnapriya/shesh (branch `main`; the version we submitted is tagged `submission-2026-12-13`)
- Helpline: **080 6427 2179** (runs on Sarvam; answers in Hindi, English and Telugu)
- Slides: `deck/Shesh_Finale_Deck.pptx` (9 slides)

## 1. The problem

EPFO says a PF claim is **"Settled"**, but the money never reaches the worker's bank. The worker, or the family of a worker who has died, gets no reason and has nowhere useful to turn.

- **Size:** EPF member accounts updated in FY 2024-25: 33.5 crore. Grievances on EPFiGMS in FY 2024-25: 16 lakh.
- **Our evidence:** 1,052 public complaints from hrcabin.com and basunivesh.com (Dec 2017 – Mar 2026). We labelled 300 of them; the labels were made by Claude and no person has checked them yet. Of the 215 cases where the claim was "settled" but the money never (fully) arrived, **156 (72.6%) gave no reason at all**. 35 of 300 (11.7%) mention wrong or changed bank details. Details are in `docs/EVIDENCE.md`.
- **Users:** factory, retail, security, logistics and private-payroll workers, and nominees or dependants of members who have died (`docs/USERS.md`). Many can't use an app or fill an English form.

## 2. What Shesh does

1. **The worker speaks.** They call the helpline or use the site from any phone and explain in their own words, in Hindi, Hinglish, English or Telugu.
2. **Shesh finds the cause from the worker's own documents:** the claim status, the PF passbook and the bank statement. Typical causes are an old IFSC from a bank merger, a closed account, or a name that doesn't match.
3. **Shesh writes the request** to the right office. The worker sends it themselves; Shesh never files anything on its own.
4. **A help desk takes over** (a union, CSC or payroll firm). They see the case, the evidence and the call transcript.
5. **A case closes only when it is really fixed.** "Paid" in a government system is not enough. Closing needs all of:
   - the money visible in the worker's records;
   - the authority's action;
   - the worker confirming the problem is fixed.

   If the worker says it isn't fixed, the case goes back to the authority.

**What Shesh never asks for:** UAN, Aadhaar, OTP, passwords or bank account numbers. It shows no login pages.

## 3. Technical summary

| Part | What it is |
|---|---|
| Server | `server.mjs`: Node with no dependencies, deployed on Vercel. Every push to `main` deploys. |
| Storage | Upstash. Every change to a case is a numbered entry in a log, and each entry is chained to the one before by a hash, so tampering is visible (`CaseLedger`). Two edits at once are rejected (HTTP 409). |
| Closure rule | `foldCase` checks six conditions; a case resolves only when the money arrived, the authority acted and the worker confirmed. |
| Voice | Phone: Sarvam agent (currently v4) calls the `shesh_turn` tool. Browser: speech to text in the browser. On the Mac: the VAANI speech model we fine-tuned. |
| Meaning checks | MeaningLock and "the Breaker": a decision layer that runs after any speech engine. It reads back amounts, dates and names, and asks for confirmation. The Breaker is a set of attacks we can re-run to test it. |
| Documents | A local server reads them with Tesseract plus rules. Vercel has no OCR, so the public demo recognises only our fictional sample images, matched by file fingerprint. |
| Roles | Help desk, officer, admin. Sign-in by passkeys and invites. The public demo PIN 12345 can only see fictional cases. |
| Phone calls tab | The officer console shows call transcripts, kept 7 days. Saying "मेरा डेटा हटाओ" erases them. A caller who redials within 48 hours continues where they left off. |
| Tests | 284 tests, all passing at the submission tag. |

**Measured speech accuracy:** our fine-tuned model on 240 clips from the Vaani test split, which it never saw in training. Word / character error rate:

| Language | Word error rate | Character error rate |
|---|---|---|
| Hindi | 12.4% | 5.0% |
| Telugu | 25.8% | 7.1% |
| Kannada | 43.5% | 12.9% |

Results are in `reports/speech_eval_vaani_2026-12-11.json`.

## 4. Proof so far

- **Real calls:**
  - 13 Dec, 13:57: 3-minute call, all 25 lines transcribed, help-desk case created automatically.
  - 13 Dec, 16:37: test call; the recording is in `docs/real-call/`.
  - Earlier, 09:15: a call dropped after 144 s. That is why redial-resume and prompts after silence exist.
- **Guided demo in the officer console:**
  - Scenario A ends "Resolved and verified".
  - Scenario B shows Shesh refusing a false closure.
- **Data:** the Vaani transcripts showed our rupee-amount reader picking the wrong number. After the fix it went from 7 wrong out of 11 to 15 out of 15 correct.

## 5. Known gaps (be honest about these)

- No real users or pilot yet.
- Telugu lines have not been reviewed by a native speaker.
- The 300 labels have not been checked by a person.
- Recordings can't be played on the site: Sarvam's recordings API rejects our key (HTTP 401). Officers see transcripts only.
- One English call produced a Hindi request document.
- No automatic callback or SMS. Shesh never receives the caller's number, and SMS in India needs DLT registration.
- Not yet tested on mobile.
- Vercel is missing `SESSION_KEY` and `PHONE_SALT`. The values are generated locally; the user must paste them in.
- The market numbers are estimates: the 5% share and ₹50 per case are guesses the pilot must test.

## 6. Options to extend

### A. Prove it (next 4–8 weeks, highest value)
1. **Pilot with 100 cases at one union or CSC desk.** Measure:
   - share of cases where we found the cause;
   - days from "settled" to money received;
   - share closed with the worker's confirmation.

   This is what's missing for any jury, funder or partner.
2. **Native review of Telugu, and a person checking the 300 labels.**
3. **Fix the language mismatch:** the request document should be in the caller's language.
4. **Get recordings working** with the correct Sarvam workspace key, or keep transcripts only, which is better for privacy.

### B. Wider reach
5. **More languages:** Kannada, Tamil, Marathi, Bengali, Odia. Sarvam supports 11. Each needs native review first.
6. **WhatsApp channel:** a voice note in, a written request out. Many workers already use WhatsApp more than calls.
7. **Callback or SMS:** register for DLT, or use a missed-call flow so that the caller gives their number with consent.
8. **Offline / low-bandwidth help-desk mode** for CSCs with patchy internet.

### C. Same engine, new problems
The core idea is: "the government says it paid; the person says they didn't get it; find why from their own evidence; close only when they confirm." It applies to:

9. **EPFO pension (EPS)** and other PF problems: transfers, name mismatches, KYC rejections.
10. **DBT schemes:** 1,206 schemes, ₹6.83 lakh crore in 2024-25 (as reported). Examples: PM-KISAN, scholarships, old-age and widow pensions, LPG subsidy.
11. **ESIC benefits, insurance claims and gratuity.**
12. **State welfare payments**, through state helpline partnerships.

### D. Partners and business model
13. **Paid by help desks, not workers:** about ₹50 per case to unions, CSCs, payroll and HR firms. Our cost is about ₹12 for a 4-minute phone case.
14. **Payroll and HR firms:** offer Shesh to their employees when they leave a job; that is when PF withdrawals happen.
15. **EPFO or state labour departments:** a way to find the causes behind "settled" complaints and fix them at scale. Needs an MoU and a security review.
16. **CSR or foundations:** fund the free tier for workers without a help desk.
17. **Project Vaani / ARTPARK-IISc case study:** we said yes in their feedback form. Its value is visibility and data partnerships.

### E. Technology
18. **OCR on the hosted server** (or a small document model), so any real passbook photo can be read online, not only our samples.
19. **Fine-tune speech on phone audio** (8 kHz) with words like PF, UAN and "claim settled". Vaani has almost none.
20. **Officer analytics:** causes by region and by bank, so problems that repeat get fixed at the source.
21. **Security review** before real data arrives: penetration test, an audit of data deletion, and a DPDP Act compliance check.

### Suggested order
1. Pilot (1), plus fixes 2–3.
2. Then WhatsApp (6) and one more language (5).
3. Then the first DBT scheme (10) with a help-desk partner (13–14).

Do not start a government partnership (15) until the pilot has numbers.
