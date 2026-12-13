# Who Shesh serves, checked against the user groups in the brief

Honest status per group: **served** (built, tested), **partly** (some of their problems), **not served** (not built).
Evidence points to tests and docs in this repo. All testing so far uses fictional data; nothing has been tried with real users.

## EPFO members (salaried, formal private sector)

| Group | Status | What Shesh does for them | Gap |
|---|---|---|---|
| Factory and manufacturing workers | **Served** | The core case: "Settled" but no money. Voice in Hindi/Hinglish (rules + model), WhatsApp voice notes, a phone call from a help desk, tap-only use. Fictional caller Ramesh (`public/personas.js`). Merged banks, name mismatches, PassbookMatch. | Contract workers: the HR message goes to the employer's HR, but KYC approval for a contractor's worker goes through the contractor. Not modelled. |
| Corporate and IT professionals | **Partly** | Same diagnosis in English; login help (two UANs, Forgot Password, e-KYC); TDS on withdrawals in PassbookMatch. | Their most common problem, moving PF between employers (Form 13), is referred elsewhere, not handled. |
| Service and retail staff on a payroll (clerks, hotel staff, guards, drivers, delivery staff) | **Served** | Same as factory workers; voice-first, no reading needed. | Delivery and gig workers who are *not* on a company payroll are not EPFO members, so not in scope. |
| Healthcare and education staff | **Served** | Fictional caller Lakshmi, a nurse: a returned payment, a merged bank, a joint account with her father, in Telugu. | Staff of exempted establishments (many school and hospital trusts) have no EPFO passbook; Shesh says so (booklet Q39) but cannot check their trust's records. |

## Families of members who have died (nominees and dependants)

When a member dies, the PF, pension and insurance are claimed by the nominee or a dependant: a spouse, a parent, an
adult child, often with less paperwork knowledge than the member had. Shesh recognises a death or family claim in the
caller's words, explains which forms apply (Form 20, 10D, 5(IF)), and on the phone asks only the caller's relation to
the member, never names. The help-desk case says *Filed by: nominee or dependant (relation)* and tells the officer to
check the caller's own ID, the nomination or relation proof, and the death certificate. Tested in
`tests/family-helper.test.mjs` and `tests/sarvam-agent.test.mjs`; not yet tried with a real family.

## Civic services staff using voice tools

| Group | Status | What Shesh does for them | Gap |
|---|---|---|---|
| Field workers and help-desk operators (CSCs, EPFO counters) | **Partly** | Helper sheets per step (menu path, text to paste, login checks), the help-desk view with cases and overdue follow-ups, and the phone call a desk starts for a worker. Speaks the worker's language. | Cannot fill the portal itself: filing needs the worker's OTP, by design. |
| Grievance redressal officers | **Not served** | Indirectly: complaints arrive pre-diagnosed, with what was checked and what is still unknown. | No officer console: no dictating official replies, no queue. Built only for the worker's side. |
| Data-entry and clerical staff | **Not served** | Indirectly: the helper sheet tells a clerk what to type in which field. | No record updating, no drafting of routine correspondence. |

## What this means for the pitch

Shesh is the worker's side and the help desk's side of the same case. The officer's side (receiving pre-diagnosed cases,
dictating the reply) is the natural next product, and it is where Wispr-style dictation fits best. It is not built.
