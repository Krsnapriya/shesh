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
- A question is answered, then the open question is repeated. The new action is `EXPLAIN_TERM`, and it never counts as an answer or as consent.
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

## Results

The benchmark is in `eval/dialogues.mjs` and runs with `node eval/run-dialogues.mjs --split dev|heldout`.
- 54 multi-turn dialogues covering 14 categories.
- **Synthetic, written by the team.** The held-out split was written at the same time as the dev split, by the same author, so it is not an independent test.
- Results are saved in `eval/baseline-*.json` (before) and `eval/after-*.json` (after).

| split | checks | before: ok / missing / wrong | after: ok / missing / wrong |
|---|---|---|---|
| dev (38 dialogues) | 129 | 89 / 32 / 8 | 129 / 0 / 0 |
| held-out (16) | 48 | 31 / 14 / 3 | 48 / 0 / 0 |

Wrong items at baseline:
- **Dev:**
  - 4 authorisation errors: drafts created after a question or a refusal;
  - 2 amount mix-ups (claim amount stored as received, then the draft declined);
  - 1 invented date;
  - 1 refusal ignored.
- **Held-out:** 2 authorisation errors and 1 invented date.

Other checks:
- **Single-utterance set** (`eval/run-multilingual.mjs`): 44 → 47 of 54 correct, 0 wrong actions both before and after.
- **Breaker:** 2,293 cases, still only the 1 documented violation.
- **Tests:** all pass, including the new `tests/understanding.test.mjs`.

## Limits (not hidden)

- **Rules, not a learned model.** The interpreter is pattern-based. It generalises over word forms and clause structure, not over meaning. Phrasings outside its patterns fall back to asking again, which is safe but slow.
- **Language coverage:**
  - romanised Telugu still answers 1 of 3 bare yes/no items;
  - Kannada answers 2 of 5;
  - neither has been native-reviewed.
- **Claim amounts the person states** are recorded and acknowledged. They are not yet written into the complaint draft and not compared with the amount received. Only a document's amount is compared.
- **Real conversations:** none of this has been measured on real callers' speech yet. The Sarvam transcripts, once imported, are the next evaluation set.
