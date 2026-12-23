# Conversational understanding: audit, changes, results (23 Dec 2026)

## The path from speech to action (audited)

1. **Speech → text.** Sarvam ASR, or the browser's speech recognition, or typed text.
2. **`conversation.js turn()`**:
   - redacts OTPs and passwords;
   - handles scope (is this a PF-not-received problem?), the nominee aside and the bank-check steps;
   - calls `interpret()`.
3. **`interpret()`** asks the language model, when one is configured (`/api/understand`), for one intent kind.
   - It sends the phase, the last question, the session date and the document's claim amount.
   - Since this change it also sends the facts already said.
4. **`lockIntent()` (MeaningLock v2):**
   - The rules reader and the model's readings are each run through the state machine on a copy of the state.
   - A reading is committed only if every reading leads to the same outcome. Otherwise Shesh reads one back or asks again.
5. **`stepSession()`, the phase planner:** a fixed sequence of questions (problem → confirm → payment source → amount → draft consent), with an event log, corrections that supersede earlier events, and receipts.

## What was wrong (baseline, before this change)

Most of the misses are in the dev table below (38 dialogues).

**Context discarded.** Each utterance was read only as the answer to the current phase's question. Facts said outside that slot were lost:
- claim status;
- claim amount;
- "I withdrew";
- how long the person has waited;
- which evidence they checked.

**"Yes" or "no" read before the content.**
- At "the money did not come, right?", the answer "haan, paisa aa gaya" (yes, the money came) **confirmed non-receipt**.
- At the draft offer, "haan ruko, abhi mat banao" (yes, wait, don't make it now) **created the draft**.

**A question taken as consent.** At the draft offer, "reference number kya hota hai?" and "complaint ka matlab kya hai" **created the draft**, because the keywords "reference" and "complaint" counted as a draft request.

**Claim amount and amount received were confused.** While Shesh asked how much came, "Maine 40,000 nikale the" (I withdrew 40,000) was stored as **received**. The follow-up "nahi, 45,000 the" then **declined the draft**.

**A date was invented.** "ek payment aaya" with no date was stored as yesterday, and Shesh said "कल" (yesterday).

**"wait kar raha hoon" read as a correction.** "do mahine se wait kar raha hoon, PF abhi tak nahi aaya" (I've been waiting two months, the PF hasn't come) was read as *correcting the payment to PF*.

**Ellipsis missed.** "haan lekin mila nahi", "paisa nai aya", "kani account lo ledu" and "ಹಣ ಬಂದಿಲ್ಲ" were not understood.

**The model's role.** It is not stateless: it gets the phase and the last question. But it could not see what had already been established.

**MeaningLock and the planner.** They did not conflict, but the outcome comparison ignored facts. Two readings that differed only on a claim amount would have looked identical.

## What changed

**`public/context.js` (new): contextual interpretation.**
- It extracts volunteered facts from any utterance:
  - claim status (settled, rejected, returned, pending; a negated status is not recorded);
  - that a withdrawal was made;
  - the claim amount;
  - elapsed time;
  - evidence (bank statement, passbook, bank SMS).
- `setFact` keeps the source (`user_reported`), the turn and the history.
- A change that came without a correction word is flagged as a contradiction.
- The document's fields stay on `state.document` and are never overwritten.

**`meaninglock.js`: dialogue state and interpretation fixes.**
- `state.facts` and `state.lastSlot` are recorded on every non-command turn.
- A bare amount right after "maine PF nikala" is the claim amount. "nahi, 45,000 the" right after a claim amount corrects it.
- Content outranks a "haan" or "nahi" particle:
  - at the critical-negation read-back, "haan, paisa aa gaya" is a payment;
  - at the draft offer, a refusal ("mat banao", "abhi nahi", "pehle bank se poochunga") outranks "haan".
- A question is answered, then the open question is repeated. The new action is `EXPLAIN_TERM`, and it never counts as an answer or as consent. A question is not assumed when the person says they don't know ("pata nahi kya hai").
- While Shesh asks how much came, a claim amount is recorded as the claim amount, and the amount received is asked again.
- Ellipsis is read in context: in the problem phase, "mila nahi" refers to the PF money.
- ASR spellings are handled ("nai", "pement").
- Romanised Telugu and Kannada negation is recognised. Each is still read back before anything is committed.
- A bare "PF" answers the question about the payment source.
- No invented date: "कल" (yesterday) only when the person said kal or yesterday.

**MeaningLock verdict.** Every reading carries `reader.verdict`:
- **ACCEPT**: committed.
- **CLARIFY**: a read-back, or the question asked again.
- **REJECT**: a model proposal was refused.

The outcome comparison now includes the facts.

**The model sees the established facts** (labelled "reported, not verified"). There is still one model call per utterance and no extra calls. The model still only proposes; the code authorises.

## A second pass after review (same day)

A review of the first version found cases the benchmark did not cover. All of these were confirmed by running them, then fixed:
- **Non-receipt restated at its own read-back.** At "the money did not come, right?", "nahi aaya" now confirms. Before, it rejected the read-back.
- **Statements at the draft offer.** "paisa abhi nahi aaya", "complaint pehle kar chuka hoon" and "reference number mere paas hai" no longer decline or create the draft. Shesh notes the statement and asks again. Only a yes or an explicit request ("bana do") makes the draft.
- **Hindi in Devanagari script.** The corrections, the bare amounts ("पचास हज़ार"), "सेटल नहीं हुआ" and "रेफरेंस नंबर क्या है" were not handled: JavaScript's `\b` does not work next to Devanagari letters.
- **A claim amount the person said was ignored when comparing.** It is now used to compare with the amount received ("जबकि आपके अनुसार क्लेम ₹50,000 का था"). It is also written into the draft, marked as the worker's own figure.
- **A rejected claim** is checked once with the existing "your claim was rejected?" question before going on.
- **The model path.** The model may now report `claim_amount`. A proposal the model is not allowed to make at a step is a REJECT. The verdict is set explicitly at every return, not inferred from the explanation text.

## Results

The benchmark is in `eval/dialogues.mjs`, run with `node eval/run-dialogues.mjs --split dev|heldout|fresh|all [--model agree|wrong|abstain]`. All dialogues are **synthetic and written by the team**.

**About the held-out split.** It was written together with the dev split, by the same author. Its baseline failures were seen before the fixes were written, and some patterns are close to its sentences. **It is not an independent test.**

**About the fresh split.** 25 dialogues, mostly in Devanagari and Telugu script, written after the fixes. It was scored once and that result is reported below. One miss was fixed afterwards: the Telugu number words for elapsed time. That makes it a dev set now, too.

| set | checks | before: ok / missing / wrong | after |
|---|---|---|---|
| dev, first 38 dialogues | 129 | 89 / 32 / 8 | 129 / 0 / 0 |
| dev, 12 dialogues added after review | 31 | not run before | 31 / 0 / 0 |
| held-out (16, see caveat) | 48 | 31 / 14 / 3 | 48 / 0 / 0 |
| **fresh (25), first and only blind run** | 79 | not run before | **78 / 1 missing / 0 wrong** |

What the 8 wrong items in the dev baseline were:
- 4 drafts created after a question or a refusal;
- 2 amount mix-ups (a claim amount stored as received, then the draft declined);
- 1 invented date;
- 1 refusal ignored.

**With a stand-in listening model next to the rules reader** (all 75 dialogues, so 208 checks):

| stand-in model | correct | asked again | wrong facts or actions |
|---|---|---|---|
| always agrees with the rules | 208 / 208 | 0 | 0 |
| always abstains | 208 / 208 | 0 | 0 |
| always proposes the wrong reading (yes↔no, paid↔not paid, PF↔salary, amount + ₹1,000) | 126 | 82 | 0 |

With the wrong model, Shesh asks again instead of acting on it.

Other checks:
- **Single-utterance set:** 44 → 47 of 54, 0 wrong actions.
- **Breaker:** 2,293 cases, still only the 1 documented violation.
- **Tests:** 308 pass.

## Limits (not hidden)

- **Rules, not a learned model.** The interpreter is pattern-based: word forms and clause structure, not meaning. A phrasing outside its patterns falls back to asking again, which is safe but slow.
- **Language coverage:**
  - romanised Telugu still answers 1 of 3 bare yes/no items in the single-utterance set;
  - Kannada answers 2 of 5;
  - neither has been native-reviewed.
- **No real callers yet.** Every number above comes from team-written text, not real speech. The imported Sarvam call transcripts will be the first real test set. They are blocked until the Sarvam analytics key works.

## From a real stumble to a permanent safeguard (23 Dec)

On /transcripts.html → Review, each finding now has **Real problem / False alarm / Undo** (stored sealed on the server, never published) and, for a real problem, **Draft a test from this**:

1. The draft proposes a made-up conversation of the same shape: each caller line becomes a team-written line that Shesh's rules read the same way. The line where Shesh stumbled is marked; the reviewer rewrites it so it fails the same way, and sets what Shesh *should* do on each line.
2. "See what Shesh does now" replays the draft through the live engine.
3. "Approve test" is refused if any line repeats the caller (4 words in a row, or a whole line of 3+ words) or holds a long number. The original is looked up on the server, so caller words never travel back from the browser.
4. `MONITOR_TOKEN=… node tools/pull-regressions.mjs` downloads approved tests into `eval/regressions.json` (no reviewer names). Tests Shesh already passes are `regression` and run in the deploy gate **strictly** (any mismatch blocks the release); the rest are `regression-open`, the fix list. After a fix, `--recheck` moves them into the gate.

Proven once, end to end on a local server: a made-up upload with a frustrated caller → flagged → marked real → a copied line was refused → a rewritten line ("yaar rakam khate mein pahunchi hi nahi") showed Shesh asking the problem again → approved → pulled as open → `neverReceived` fixed for "<verb> hi nahi" → `--recheck` made it a guard → undoing the fix made the deploy gate BLOCK. That seed test (r-11135c68) is labelled as developer-written.

Limits: the suggested lines come from a fixed bank of team-written lines, not a model; the person still writes the stumbling line. Website findings have no words, so their tests are written from scratch.
