# Telugu handoff and callback lines: AI review (not a native review)

Reviewed by Claude on 12 Dec 2026, line by line against the English meaning and the Hindi. **This is not a native
speaker's review.** It fixes clear problems; a native Telugu speaker should still go through `resolution-te.csv`
(the sheet now shows the fixed lines) before real callers hear them.

## Changed

| Line | Was | Now | Why |
|---|---|---|---|
| Read-back question (all read-backs) | సరేనా? | **ఇది సరైనదేనా?** | "సరేనా" asks "is that okay?" (agreement or permission), not "is that correct?". A caller could answer "సరే" meaning "fine, go ahead" without confirming the problem. The read-back must ask whether it is *correct*. |
| "Say yes or no" (all) | అవును లేదా కాదు చెప్పండి | **అవును లేదా కాదు అని చెప్పండి** | Spoken Telugu quotes what to say with "అని". |
| Read-back opening | నాకు అర్థమైనది: | **నాకు అర్థమైంది ఏమిటంటే,** | The written-style noun form reads like a heading; the spoken form is "what I understood is…". |
| Settled, not received | సెటిల్ అయినట్లు ఉంది | **సెటిల్ అయినట్లు చూపిస్తోంది** | The claim *shows* settled on EPFO (Hindi "दिखता है"); "అయినట్లు ఉంది" is "it seems settled", weaker than what the record says. |
| Claim rejected | తిరస్కరించబడింది | **రిజెక్ట్ అయింది** | Formal written passive. Workers and EPFO status screens say "రిజెక్ట్"; the Hindi line also says "रिजेक्ट". |
| Wrong read-back | …మళ్ళీ అర్థం చేసుకుంటుంది | **…మళ్ళీ అడిగి తెలుసుకుంటుంది** | "will understand again" is odd; the help desk will *ask again and find out*. |
| Callback opening | చర్య తీసుకున్నామని అధికారి చెప్పారు | **చర్య తీసుకున్నట్లు అధికారి చెప్పారు** | "తీసుకున్నామని" puts Shesh in the officer's "we". The meaning is "the officer says action has been taken". |
| Callback opening | మీ ఖాతాలో డబ్బులు వచ్చాయా? | **మీ ఖాతాలోకి డబ్బులు వచ్చాయా?** | Money comes *into* the account; matches the read-back lines. |
| Callback, reopened | ఇది మూసివేయబడదు | **దీన్ని మూసివేయరు** | Formal passive; the spoken form is "they will not close it". |
| Callback intro | మీ మాట … అది Twilio కు … వెళ్తుంది, అర్థం అయిన వెంటనే… | **మీ మాటలు అర్థం చేసుకోవడానికి మీ గొంతు Twilio కు, వాయిస్ సేవకు వెళ్తుంది. అర్థం అయిన వెంటనే…** | "అది" (it) had no clear referent; it is the caller's *voice* (Hindi "आपकी आवाज़") that goes to Twilio. Split into two sentences. |

With VAANI, "Twilio" and the English bank names and claim statuses are now spoken in Telugu letters (ట్విలియో,
యూనియన్ బ్యాంక్ ఆఫ్ ఇండియా, సెటిల్డ్ బట్ రిటర్న్‌డ్): DhVaani drops Latin words (see `docs/VAANI.md`).

## Checked, unchanged

- Consent (పరిశీలన కోసం అధికారికి పంపమంటారా?), consent again (పంపనా?), declined, unclear, submitted, callback again,
  closed, human hand-over, partial payment, returned payment: meaning matches the English and the Hindi.
- Shesh speaks as a woman in Hindi (कर रही हूँ). Telugu first-person verbs do not mark gender, so nothing to change.
- "ఒక్క క్షణం." (one moment, played while a phone line renders) is natural.

## For the native reviewer

- Register: are "క్లెయిమ్", "సెటిల్", "రిజెక్ట్", "హెల్ప్ డెస్క్" what a Telugu-speaking worker would say, or is a Telugu
  word better on a phone line?
- "నిర్ధారణ" (confirmation, in "మీ నిర్ధారణ నమోదు చేశాను") may sound bookish; "మీరు చెప్పింది నమోదు చేశాను" is plainer.
- Telangana vs. Andhra usage (e.g. డబ్బులు / పైసలు).
