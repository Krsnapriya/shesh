# Evidence behind Shesh

What we measured, how, and what it does **not** show. Raw sources stay outside this repository; only aggregates are published.

> Measurements that name Sarvam (Sarvam-105B, Mayura, Saaras) were made with that stack, which was removed on 12 Dec 2026 ([VAANI.md](VAANI.md)). They are kept as measured; they do not describe the speech models running now. The rules-only results (§1, §3, §7, the breaker) do not depend on any provider.

## 1. The problem is real and recurring: 1,052 public worker complaints

**Source:** first-level comments on two public advice pages about "PF claim settled but not credited" (hrcabin.com, basunivesh.com), Dec 2017 – Mar 2026. Both sites' robots.txt permit crawling; two pages were fetched once. Site-author replies were excluded. Names, phone numbers, UANs, emails, account numbers and sign-offs were removed before analysis. The corpus is kept locally and is not published.

**Coding, corrected 6 Dec 2026.** The first pass used keyword rules ([`tools/corpus/code_corpus.py`](../tools/corpus/code_corpus.py)) and reported that 33.5% of posts were "settled but not received" and that 88.6% of those gave no cause. A hand-labelled random sample of 300 posts showed the keyword rules **missed most paraphrases**: they found 93 of the sample's posts, the labels found 183. The figures below replace the keyword ones. Labels were written by Claude (an AI model) from the post text alone, before any system output was seen; the codebook is in §7. A human check of the labels is still pending.

Hand-labelled sample: **300 of 1,052 posts**, drawn at random.

| What the post describes | Posts | Share of 300 |
|---|---|---|
| Settled / sent, nothing received | 183 | 61.0% |
| Payment returned or bounced | 15 | 5.0% |
| Part arrived, part missing | 17 | 5.7% |
| Claim still under process | 34 | 11.3% |
| Claim rejected | 9 | 3.0% |
| Transfer between PF accounts | 18 | 6.0% |
| Other (questions, thanks, off-topic) | 24 | 8.0% |

Among the 215 posts where money was settled but did not (fully) arrive, **156 (72.6%) give no cause at all**. **35 of 300 (11.7%)** say the bank details were wrong, the account changed or closed, or a digit was missing.

**What this shows, and what it doesn't.** These posts come from two advice pages *about this exact problem*, so the shares describe these writers, not all EPFO members. The writers skew literate and English-typing (about 2% Hinglish), so they under-represent Shesh's voice-first users. What the sample does show: most people in this situation cannot say why their money is stuck, and about 3 in 10 posts are a *different* problem (under process, rejected, transfer), which Shesh must recognise rather than force into its one flow (§7).

## 2. Scale (government sources)

- EPFO settled **8.31 crore** claims in FY 2025-26 and **5.08 crore (₹2.06 lakh crore)** in FY 2024-25 (Ministry of Labour / EPFO press releases).
- **16,01,202** grievances on EPFiGMS and **1,74,328** on CPGRAMS in FY 2024-25 (PIB).
- About **174 lakh of ~796 lakh claims were rejected** in FY 2024-25 (~22%), per EPFO's annual report as reported by Business Today. An EPFO statement elsewhere cites a 0.21% rejection rate for a narrower category, so we quote the 22% only "as reported". KYC, name and bank mismatches are among the stated causes, which Shesh checks before filing.
- **₹9,330.56 crore** in inoperative EPF accounts as of 31 Mar 2026 (Lok Sabha reply, as reported by Moneylife); ₹8,505.23 crore across 21.55 lakh accounts in 2023-24 (Lok Sabha reply, as reported by Business Standard).

## 3. PassbookMatch: design rules checked under injected noise (simulation, not accuracy)

`node tools/sim-passbook.mjs 1500 <seed> [--adversarial]` generates passbooks with known answers. **These are simulated, not real accounts.** We wrote both the generator and the reconciler, so these runs check that the design rules hold. They are not an accuracy claim.

**Standard set** (seed 99): monthly salary, UPI noise, exact / TDS / split / partial / bounced / pre-settlement credits, a salary equal to the claim, pages that end too early. Reading noise: 15% unreadable descriptions, 3% misread digits, 5% dates off by a day.

**Adversarial set** (seed 41), built on assumptions the reconciler was not tuned for: the worker left the job (no salary pattern), an employer full-and-final payment near the PF date, an unrelated credit exactly equal to the claim, and two unrelated credits that add up to it.

| | Standard | Adversarial |
|---|---|---|
| Said "PF arrived" when it did not (dangerous) | 0 / 900 | 0 / 800 |
| Said "not found" when PF did arrive (dangerous) | 0 / 600 | 0 / 400 |
| PF confirmed (EPF/EPFO in the description) | 45% of paid | 0% of paid |
| "Probably PF, confirm the sender with your bank" | 54% of paid | 100% of paid |

**What broke, and the fix:** the first adversarial run reported a look-alike credit (same amount, generic description) as "PF found" in 82% of cases, and two unrelated credits as a split PF payment in 92%. Amount and date alone cannot tell a PF credit from a look-alike. So "found" now requires an EPF/EPFO-type description; otherwise the answer is **LIKELY** with an instruction to confirm the sender with the bank. Shesh never tells a worker their money arrived on circumstantial evidence. The cost is more "confirm with your bank" answers. Both rules are covered by `tests/reconcile.test.mjs`.

**Limits:** how often real EPFO credits carry an identifiable description is unmeasured. Only 81 of the 1,052 complaint posts describe how a credit or status appeared, and those mostly quote the EPFO portal, not the bank's description. That is why "probably PF, confirm the sender with your bank" is a first-class answer. Vision accuracy on real passbook photos is also unmeasured; real redacted pages are the next step.

**Found in the corpus and built in:** 42 posts (about 6% of the 680 mentioning a settled/sent claim) quote EPFO's own status for a bounced payment: "Settled But Returned" / "Payment sent via NEFT has been returned on <date>". Shesh now recognises that status on the claim screenshot and puts "fix bank details, then re-claim" first: a grievance alone does not fix a returned payment.

### 3b. Two-ledger match (EPFO passbook ↔ bank passbook)

EPFO pays PF (Form 19) and pension (Form 10C) as separate claims, so a worker who expected the total sees a "missing" amount that may be a pending claim, or a part that really did not arrive. Shesh reads the EPFO document's payouts (merging repeats across sections) and matches each part separately; a bank credit can be used for only one part.

`node tools/sim-passbook.mjs 1500 <seed> --ledger` (simulated; both arrived, pension missing, pension not yet paid, both missing, a look-alike next to a missing pension, a PF credit with a generic description; plus EPFO-side reading noise: 10% misread part amounts, 5% of payouts read twice with a slightly different amount). Seeds 5, 77 and 2026:

| | Result |
|---|---|
| Said a part arrived when it did not (dangerous) | 0 / 1,250 on each seed |
| Said a part is missing when it arrived (dangerous) | 0 / 1,500 on each seed |

Adding EPFO-side noise first broke this (up to 24 false "arrived" and 14 false "missing" per 1,500 cases), because a payout read twice with a slightly different amount grabbed the real credit. Fixes: same-kind payouts within 2% merge; a part is never called missing when an unused non-salary credit within 5% arrived after its settlement; and if the parts don't add up to the total on the claim screen, Shesh says the EPFO page may not have been read cleanly. The live check runs Vision on fictional samples and must give PF ₹31,200 arrived and pension ₹17,300 missing. The first live run failed because Vision listed the PF payout twice (passbook row + claims table); repeated payouts of the same kind are now merged.

## 4. Two-reader gate on real complaint wording *(model-labelled; human check pending)*

60 real complaint posts (public forums, anonymised, not published) were read by the rules reader, by Sarvam-105B, and by Shesh's decision rule, as if each post were the worker's answer to "tell me the problem with your PF claim". Two conditions: the original text, and synthetic speech (Mayura Hinglish → Bulbul → Saaras transcript). Predictions were made once and cached; the labels and the scorer were frozen before scoring.

**Who labelled:** Claude (Opus 5.5), from the post text only, without seeing either system's output. Nine posts were borderline; each is listed with its reason in `gate_labels_meta.json`. A human check of those nine is still to do. Label counts: 43 money not received, 11 not about receiving money, 4 returned, 2 partly received, 0 "a payment came but whose?", 0 "it all arrived".

**Result as labelled** (wrong = committed to a meaning the label does not support):

| System | Text: correct / WRONG / asked | Speech: correct / WRONG / asked |
|---|---|---|
| Rules reader alone | 28 / 4 / 28 | 39 / 3 / 18 |
| Sarvam-105B alone | 47 / 10 / 3 | 48 / 8 / 4 |
| Shesh gate v1 (confidence thresholds) | 44 / 7 / 9 | 47 / 6 / 7 |
| Shesh MeaningLock v2 (action agreement, current) | 47 / 10 / 3 | 46 / 9 / 5 |

**What this shows, plainly:** at *reading* meaning, the current decision rule is no better than Sarvam-105B alone on this set. Almost every misreading is a post about a claim still "under process", or a question about a status, read as "money not received".

**What the app does with those misreadings** (`replay_gate.mjs` runs each one through the real engine with the cached model output): every one (10 of 10 on text, 9 of 9 on speech) is read back as a yes/no question ("आप कह रहे हैं कि पैसा खाते में नहीं दिखा… मैं सही समझी?"). None reached the draft or the case before the worker's "haan", and a "nahi" removed it completely. While the question is open, the reading is shown in the facts panel as something the worker said.

**The label convention matters.** If "money has not arrived for any reason" (including still under process) counts as not received, which is literally true for those writers, seven labels change and the wrong readings fall to 3 (text) and 2–3 (speech) for both Sarvam-105B and Shesh. We report both rows rather than pick one.

| Same, with under-process and status-only posts counted as not received | Text | Speech |
|---|---|---|
| Sarvam-105B alone | 54 / 3 / 3 | 54 / 2 / 4 |
| Shesh MeaningLock v2 | 54 / 3 / 3 | 52 / 3 / 5 |

**Limits:** one speech "misreading" (b213561) is a scorer artefact: the reading "correction: money not received" matches its label but is not in the scorer's list; the scorer was left unchanged. The set contains no "a payment came, whose was it?" and no "it all arrived" posts, so it tests reading non-receipt, not the ambiguity the two-reader gate was built for; that is covered by the Breaker (section 6) with synthetic cases. All model numbers are for Sarvam-105B; they must be re-run for any other model.

## 5. Output gate: what Shesh says is checked against its evidence

Shesh already has a gate on what it *hears* (two independent readers). The output gate covers what it *says*.

- **Measured:** every fact-bearing sentence Shesh can say (state-machine replies, passbook and two-ledger verdicts, case steps) was translated by Sarvam Mayura into Telugu, Tamil, Bengali and Marathi. **0 of 40** translations changed an amount, date or ID (`~/shesh-study/outgate/measure.mjs`, run on the live service).
- **Guaranteed at runtime anyway:** before speaking a translation, Shesh compares every number in it with the verified Hindi, in any digit script. On a mismatch it retries with the facts locked as placeholders; if that still fails it speaks the verified Hindi and says so. The English subtitle is hidden if its facts differ. Covered by `tests/outgate.test.mjs`. Building it caught a bug where locking "₹31,200 13 नवंबर" would have restored as "₹31,20013".
- **Evidence beats a claim:** if the worker says "poora paisa aa gaya" while their passbook shows no matching credit, or "PF tha" about a credit the passbook marks as monthly salary, Shesh points out the conflict. If the worker insists, it records their statement and notes in the case that it contradicts the passbook. It never silently overrides evidence.

**Limit:** the gate checks facts (numbers, dates, IDs), not meaning. Live, Mayura once rendered "EPFO sent it" in Telugu as roughly "I sent the payment through EPFO", and an English subtitle turned "your bank merged into Canara Bank" into "you have successfully enrolled with Canara Bank". The amounts stayed right in both. Checking meaning for the key verdict sentences, with native-speaker review of a fixed set of verdict phrases, is the next step.

## 6. Adversarial Breaker: the model proposes, code decides

Full results: [BREAKER.md](BREAKER.md). Policy: [ACTION_POLICY.md](ACTION_POLICY.md).

The gate no longer uses model confidence to decide anything. Every plausible reading is run through the state machine, and Shesh acts only when all of them lead to the same action. A consequential reading that only the model understood is read back first, and closing a case is read back.

- **Random model outputs (2,000 per seed × 3 seeds; any kind, any confidence, any rival readings), with the worker answering Shesh's questions truthfully:** 29 invariant violations on the previous code (`fd334f5`) → **0**. Tasks completed 98.9% → 99.6%; cost ≈ 0.17 extra turns per answer.
- **Hand-built attack suite (269 cases):** 35 violations → **1**. The remaining one is published as a known limit: speech recognition turning "nahi" into "haan" at the consent question creates an on-screen draft (nothing is sent).
- **Reviewing the suite found a rules-reader bug:** negation after the verb ("पैसा आया नहीं") was heard as "a payment came". It's fixed and now in the suite.
- **Limits:** this tests Shesh's policy, not Sarvam's accuracy; the simulated worker is assumed to understand the read-backs; the hand-built suite was written by the same team after the first fixes. Runs in CI (`npm run breaker`) and live at `/breaker.html`.

## 7. Scope: does Shesh know which complaints it can solve? (1,052 real posts, rules only)

**Why.** About 3 in 10 real posts are not "settled but not received" (§1). Forcing them into that flow drafts the wrong complaint.

**What was built.** [`public/scope.js`](../public/scope.js) reads the worker's first story and recognises: not received, returned, partial, under process, rejected, transfer, other. For under process, rejected and transfer, Shesh **asks first** ("is your claim still under process?") and gives the route only after "haan". A "nahi" returns to the normal flow with the worker's original words. A worker who says the bank details were wrong gets "check and fix the bank details" as the first case step.

**Method.** 300 random posts were hand-labelled (codebook below), split into 150 dev and 150 test. The rules were tuned on dev only, frozen (SHA-256 `1e37aa48…3c2c`), then scored once on test. The reply wording in `scope.js` was changed after freezing during the fact audit (docs/FACTS.md); the rules were not, and re-scoring test gave an identical result (current SHA-256 `89283eef…7326`). Then every one of the 1,052 posts was replayed through the real conversation controller with three scripted workers, rules reader only (no model, no network).

| Held-out test (150 posts, scored once) | Result |
|---|---|
| Exact category | 128/150 (85.3%) |
| Genuine settled/returned/partial posts wrongly asked "is it something else?" | **1/109** (a question, never a dismissal) |
| Under process / rejected / transfer recognised | 23/31 (74%) |
| "Bank details were wrong" cue found | 18/19, 1 false alarm |

| Replay of all 1,052 posts × 3 scripted workers | Result |
|---|---|
| Draft, case or referral created on a turn where the worker did not say "haan" | **0** of 3,156 conversations |
| Worker who wants a complaint: ends with a case / a referral / stuck | 880 / 172 / **0** |
| Worker who says "nahi" or "pata nahi" to everything: drafts, cases, referrals | **0 / 0 / 0** |
| Returned posts (hand-labelled) whose case starts with "returned: fix bank, re-claim" | 15/15 |
| Bank-details posts whose case starts with the bank fix | 27/30 |
| Posts where Shesh had to ask the worker to say it again (rules reader alone) | **319 (30%)** |

**Limits.**
- The last row is the honest weak spot: without a language model, Shesh's rules miss about 3 in 10 written stories on the first try and ask again. With the model on, both readers run, but this replay doesn't measure that.
- The scripted workers answer every question cleanly. Real people don't.
- The posts are written English, not speech. The 13 Hinglish and Devanagari checks in `tests/scope.test.mjs` are synthetic sentences, labelled as such.
- The labels are model-made; a human check is pending.

**7 Dec: two new routes (nominee, death claim) and family claims.** The same frozen test set was re-scored once with the new rules (SHA-256 `f48d863c…1518`): **unchanged** (128/150, 1/109, 23/31, 18/19). Across all 1,052 posts the new rules fire rarely: 0 nominee or death-claim routes, and 2 family-claim questions (a widow whose settled claim was not paid; an employer asking about a deceased employee's pension). On dev, one post changed: that employer post now gets the family-claim question first (a "nahi" carries on as before). **The new routes are therefore checked only by synthetic sentences** (`tests/family-helper.test.mjs`); public forum posts contain almost no death or nominee cases, so this corpus cannot measure them.

**Codebook.** S = settled/approved/"NEFT sent", nothing received. R = returned, bounced, reversed, or re-authorisation asked. P = part arrived, part missing (one of Form 19/10C, or less than claimed). U = not settled yet (under process, status not available). J = rejected. T = transfer between PF accounts. N/O = name question or anything else. Each post gets one code, by the **latest** status the writer reports. Hints: `b` = bank details wrong, account changed or closed. Corrections made before test scoring: test rows 75–149 were re-labelled after an off-by-one alignment error, and two dev rows were re-coded to match the codebook.

## 8. Field conditions without users (headless Chrome, local build, mock provider)

Run with `node tools/field-check.mjs` (no dependencies). Results on 6 Dec 2026:

| Condition | What was simulated | Result |
|---|---|---|
| Cheap phone, bad network | 360 px screen, CPU 4× slower, DevTools "Slow 3G" (2 s latency, 50 kB/s), empty cache | Usable after **29.5 s**, 1.29 MB (was 42 s and 1.93 MB before an unused font axis was removed). The classic page: 16.6 s, 503 kB; **18.6 s, 530 kB on 7 Dec** after it gained the helper sheets, login help and the shared redactor (19.7 s, 594 kB in a first version that loaded the whole engine) |
| Listen and tap only | No typing, no microphone: only the on-screen answer buttons | Case opened in **6 taps**. Before this check there was no "no payment came" button, so tap-only workers had to choose "don't know"; added |
| Scope question, by tapping | Worker types "settled but returned", then only taps | Asked "was it sent and returned?" first, with yes/no buttons; case opens with "You said the payment was returned" (not "EPFO says"); 5 source links shown |
| Provider fails mid-conversation | Every `/api` call after the first turn answers "No credits available" | Conversation carries on; status pill changes from "Sarvam live" to "Browser speech"; next answer buttons shown |
| Microphone refused | `getUserMedia` and speech recognition both say "not allowed" | Worker is told the microphone is blocked and to type; the text box still works |
| Nominee, death claim, helper sheet with no typing and no microphone (7 Dec) | Only the on-screen buttons. (A worker who can't read uses the voice path: spoken questions and replies, and saying “पर्चा”. The buttons test the flow, not literacy.) | Nominee: 5 taps to a plan (wife and 2 children, 34/33/33%) and the e-nomination sheet with what to bring. Death claim: 2 taps to the sheet naming Forms 20, 10D and 5(IF). Case: the “पर्चा” button opens the helper sheet, with Print. **Helper's shared link**: opens read-only; its “Helper sheet” button shows the sheet with the complaint to paste; no names, no “undefined” |
| Before the portal: login help and the classic page (7 Dec) | Web: tap “OTP नहीं आता / UAN नहीं पता”. Classic page: type a nominee story, “password bhool gaya”, a death story, and a sentence with a mobile number | Web: the answer is spoken and the login sheet opens (Aadhaar Service Centre first). Classic: nominee, login and death-claim sheets all open on the page; the mobile number never appears on screen |
| Screen reader's view | Chrome accessibility tree | 23 controls, **0 unnamed**; 0 unlabelled images; 3 live regions for Shesh's replies; 9 headings; page language `hi` |

**Limits.** Emulated, not a real ₹6,000 phone. On Slow 3G the new interface is still slow; the classic page or WhatsApp is the better channel for that worker, and the web interface suits helpers and desks better. Screen-reader check is structural (names, roles, live regions), not a session with a blind user.

## 9. Languages: a Telugu-speaking worker, end to end (scripted, not native-reviewed)

**Why.** The pitch is in Telangana. Before 7 Dec the rules reader knew Hindi, Hinglish and English only, so without a language model a Telugu speaker could not reach the nominee, death-claim or login routes, and could not answer yes/no.

**What was built.** Telugu words in the rules reader (yes/no, "don't know", money, "came" / "didn't come" with the negation fused into the verb, wait/stop, PF, salary), in the scope reader (settled, under process, returned, death, nominee), in the nominee planner (relations, person-counting numbers such as ఇద్దరు, "equal", stop), and in login help ("ఓటీపీ రావడం లేదు").

**Checked by** `tests/login-telugu.test.mjs`: scripted Telugu workers complete every route: settled-not-received to an open case, the nominee planner to the e-nomination sheet (wife and two children, 34/33/33), stopping the planner, the death-claim route (yes and no), the family claim, and login help.

**Limits.**
- The Telugu words were written by the developer's AI assistant and are **not native-reviewed**. A native speaker should check them (list: `public/meaninglock.js`, `public/scope.js`, `public/helpsheet.js`, lines marked “Telugu”).
- Scripted sentences are clean; real Telugu speech will vary (dialect, English mixing, ASR spelling).
- Replies are written in Hindi. With a provider, they are translated to Telugu and number-checked (§5). **Without one, a Telugu speaker hears Hindi.**
- Tamil, Bengali, Marathi, Kannada and Gujarati still rely on the language model for understanding.

