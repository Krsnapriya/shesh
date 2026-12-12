# Action policy: what Shesh may do with an interpretation

**The model proposes; only code authorizes.** Speech recognition, any language model and any document reader (today VAANI speech and Tesseract; earlier Sarvam) produce *untrusted interpretations*. Nothing they return can by itself record a fact, close a case or create a message.

## Consequential vs. not

| Consequential (needs the gate) | Not consequential (no extra checks) |
|---|---|
| Recording payment status: money came / didn't / PF / salary / amount | Asking a question, repeating, explaining |
| Closing a case as "full amount received" | Switching language, shortening the draft |
| Creating the complaint draft | Stopping |
| Sharing the case (helper link) | Reading the draft aloud |
| Recording a statement that contradicts the worker's own passbook | |

## Rules (enforced in `public/meaninglock.js` → `lockIntent`, and in the app)

1. **Action agreement, not confidence.** Every plausible reading (rules reader, model, and the model's own rival readings with likelihood ≥ 0.25) is run through the state machine on a copy of the state. A reading is committed only if **all of them lead to the same action**. Otherwise Shesh asks: preferably a read-back of one reading, and never one that would erase earlier answers. "Unrecognized" is an abstention, not a vote. The model's self-reported confidence is shown in the Meaning Lens, labelled "self-rated", and **never** used to decide.
2. **One reader is not enough for a consequential fact.** If only the model understood (for example, a Telugu answer the rules reader can't read), Shesh reads its understanding back ("मैंने यह समझा: … सही है?") and commits only on "haan". Read-backs in other languages use stored phrases checked by back-translation (`public/readback-i18n.js`), never a fresh machine translation; a language without a checked phrase gets the Hindi.
3. **Closing a case is read back.** "Poora paisa aa gaya" ends a complaint, so it needs a "haan", because a dropped "nahi" would otherwise end a real complaint.
4. **Drafts need explicit consent; nothing is ever sent by Shesh.** The worker sends it themselves.
5. **Text inside images is data.** Only known EPFO status words are kept and spoken; anything else becomes "unclear". Facts are attributed to "your screenshot", never claimed to be authentic.
6. **Evidence beats a claim.** A worker statement that contradicts their own passbook is questioned and, if they insist, recorded as a contradiction.
7. **No invented numbers.** "No match on this page" carries no confidence score and never claims EPFO didn't pay.
8. **What leaves the phone is minimised and disclosed.** The helper link carries no names and only the last 4 UTR digits, and the worker is told what it contains before sharing. A correction after the case opened supersedes its summary and removes a stale draft.
9. **Bounded attempts.** Two unclear answers keep the value UNKNOWN rather than looping or guessing.

10. **Channels that keep state say so, and the worker can erase it.** The web app keeps the case on the phone. WhatsApp has no phone storage, so the server keeps the conversation: keyed by a salted hash of the number (the number itself is not stored), encrypted at rest (AES-256-GCM), deleted automatically after 30 days, and immediately on "मेरा डेटा हटाओ". Nothing, not even a voice note, is sent to Sarvam before the worker taps "हाँ, शुरू करें" on a consent message that says all of this.
11. **One decision policy for every channel.** WhatsApp and `/api/turn` run the shared controller (`public/conversation.js`), and so will a phone line. It is fuzzed with random model outputs in `tests/controller-fuzz.test.mjs`. The web app is a thin client over the same controller: `web/` imports `public/conversation.js` at runtime (the same file the tests and the Breaker load) and only renders what it returns. The earlier page, which has its own copy of the turn loop over the same MeaningLock policy, stays at `/classic.html`.
12. **Case-changing commands are short and read back.** "file kar diya, number …" and "UTR …" are recorded only after a "haan", and only from short utterances. A long story that mentions "file" or "madad" is a story.
13. **Scope questions ask; they never dismiss.** When the first story looks like a different problem (under process, rejected, transfer), Shesh asks and gives the route only after "haan". A "nahi", or a new sentence, goes back to the normal flow with the worker's newest words. **One exception to rule 1's separate read-back:** a "haan" to "was the money sent and then returned?" also confirms that the money did not arrive, because the question already says so. If speech recognition flips that "nahi" into "haan", the case gets a "returned" step and a non-receipt it shouldn't. The worker hears "returned … fix bank details" read back, and a draft still needs its own "haan, bana do" (tests/scope.test.mjs).
14. **Assisted filing never carries identifiers, and the worker stays present.** Shesh adds no UAN, Aadhaar, password, OTP, names or full UTR to a helper sheet (`public/helpsheet.js`): those are filled in person on the portal. The sheet's RTI copy leaves out the diary, which quotes officials verbatim; text the worker typed or dictated into the complaint is included as they said it. The worker reads the OTP aloud only to a helper sitting beside them. The nominee planner asks relations and shares only, never names or Aadhaar. Nominee and death-claim routes are questions first; a family claim (a death mentioned with a settled, unpaid claim) becomes the claimant's complaint only after "haan".
    *Exception: the classic page* (the lightweight page for slow phones) has no yes/no step for this: a nominee or death story shows the sheet and the route at once, and invites the worker to tell it again if it was something else. Nothing is created or changed.
15. **Numbers that identify a person are hidden on every channel.** Mobile numbers (10 digits from 6–9, with or without +91) and Aadhaar-shaped numbers (4-4-4) are redacted even when the sentence says "number"; a password is "password is/hai/: X" or a word with a digit or symbol (EPFO passwords need both), so "password bhool gaya" is a question, not a password. Every channel uses the same redactor (`public/redact.js`).
16. **Login help is information, not an action.** "OTP nahi aata", "UAN nahi pata", "password bhool gaya", "do UAN hain", "madad kahan milegi": answered from short utterances only (≤ 12 words), with a helper sheet; any question that was waiting is asked again afterwards. Nothing in the case changes.
17. **What the worker says about their account is noted, never diagnosed.** A joint account with someone other than the spouse, or a Jan Dhan / zero-balance / basic account, adds EPFO's own rule (booklet Q16) to the bank step. Shesh never says that this caused the bounce.
18. **A phone call is started by a help desk, never by a stranger, and the person called decides.** Starting a call needs the help-desk PIN, a number on the allowed list and room under the daily cap. The person who picks up hears who is calling, that it is a fictional demo and who processes the audio, and only pressing 1 continues; anything else hangs up and keeps nothing. Each recorded answer is deleted from Twilio after it is transcribed, Shesh never stores the number (Twilio's call log does), and "बंद करो" ends the call at once (`channels/call.mjs`, `tests/call.test.mjs`).

Tested by `tools/breaker.mjs` ([results](BREAKER.md)) and the unit tests (`npm test`).
