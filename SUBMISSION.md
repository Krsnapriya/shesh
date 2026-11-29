# Round 2 — Shesh Submission

**Project:** Shesh — Speak your problem. Clarify what matters. Leave with the right grievance.

**Theme:** Civic Services

**Problem:** EPFO withdrawal claim shows “Settled,” but the worker cannot identify the bank credit; the existing grievance reply merely repeats the claim status. Workers often must interpret official English, type a follow-up, and decide which financial facts can responsibly be stated.

**Actual voice-first task:** Shesh turns the worker's spoken story into a reviewed, editable Hindi or English payment-reference request, without making them fill a complaint form. A document upload is optional. They confirm details, interrupt, correct themselves, answer focused questions, approve or refuse a draft, request a shortened or translated version, and hear it read aloud through speech.

**Target users:** Factory, security and retail workers who use budget Android devices and speak natural Hindi/Hinglish with regional accent influences. Demo uses only fabricated claim information, not actual worker records.

**Distinctive technical piece:** MeaningLock. A worker says money has not arrived, then remembers a deposit whose origin is unclear. Shesh does not assume the deposit is PF, or claim it was not paid. It tracks citizen-sourced facts separately from the fictional document, evaluates three alternative meanings and their different next actions, asks one targeted clarification, then either avoids a false nonpayment draft or prepares a non-accusatory reconciliation request. Decision receipts and source-labelled fact cards make the commitment policy inspectable.

**Worked scenario:** Fictional PF withdrawal ₹48,500 marked settled Nov 10, grievance disposed Nov 12. Demo date Nov 13. Voice: “Complaint close ho gayi, par paise nahi aaye” → “Ruko, kal ek payment aaya, PF ka tha ya salary ka pata nahi” → answer PF, salary, unknown or partial → appropriate next action → consent → speech-editable Hindi/English draft → optional copy.

**What was built:** Responsive one-screen app; real browser voice hooks; optional Sarvam Saaras v4 / Bulbul v4 Flash server routes; event-based interpretation policy; editable source facts; consent-based draft generation; Hindi/English text and spoken output; tap-to-interrupt; progress preservation; redaction heuristics; automated tests; honest offline typed fallback.

**Measured verification:** Automated state-machine tests and local HTTP smoke checks are included with exact results. Speech API endpoints are wired but were not exercised with live credentials here. Device-level listening, actual ASR performance, privacy protections, and generalization are not established by the offline tests. No claims about improved real-world grievance resolution or official EPFO integration.

**What the judge should observe:** Speaking changes the actual grievance artifact, not merely a transcript. If the worker corrects the payment origin or reports only ₹10,000 against ₹48,500, Shesh changes the draft appropriately instead of making an unsupported claim. If the worker declines consent, no draft is produced. Every conclusion can be inspected in the MeaningLock trace.

**Not affiliated with EPFO or the Indian government.** No bank access, OTP collection, payment verification, automatic filing or promise of payment.

**Official site:** https://epfigms.gov.in/ (user opens it independently).

**Source:** GitHub repository. `docker compose up --build`, or `npm start` with Node 20+. No secret keys required.

**Deployment/demo URL:** Not provided. A local build is not a public hosted submission; add a verified deployed URL if the dashboard requires one.
