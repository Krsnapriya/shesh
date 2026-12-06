# Facts Shesh states to workers, and where each comes from

Audited 6 Dec 2026. **Verified** = read in a government or regulator source. **Secondary** = consistent across several
reputable secondary sources, government original not read. **Not stated** = Shesh deliberately does not give a number.
Case steps show a source link in the app (`public/casefile.js`, field `src`) where one was verified: returned, merged-bank (2019 and 2020 mergers), EPFiGMS, remind, RTI, escalate and UTR-to-bank. The name-fix step, the general bank-fix step and the 2017 and Lakshmi Vilas merger steps have no link yet (secondary sources only).

| # | What Shesh says | Where | Source | Status |
|---|---|---|---|---|
| 1 | EPFO helpline is **14470** | Case step "remind", replies | [DoT letter: short code 14470 allotted to EPFO](https://dotws.cdot.in/sites/default/files/Short%20code%2014470%20to%20EPFO.pdf); EPFO site headers | Verified |
| 2 | Grievances go on **EPFiGMS**, read by the regional office's grievance cell | Case step "file" | [epfigms.gov.in](https://epfigms.gov.in/) | Verified (portal) |
| 3 | No useful answer after **15 days** → remind and call | Case step "remind" | Ministry of Labour instruction that no CPGRAMS/EPFiGMS grievance stay pending over 15 days (seen as quoted; original PDF unreadable). General government standard is 21 days ([DARPG, Aug 2024](https://pgportal.gov.in/Home/Preview/Q29tcHJlaGVuc2l2ZUd1aWRlbGluZXNGb3JIYW5kbGluZ1RoZVB1YmxpY0dyaWV2YW5jZXMucGRm)) | Secondary. Used only as a reminder date, never as a promise |
| 4 | RTI costs **₹10** | Case step "rti" | [RTI Rules 2012, rule 3](https://ncte.gov.in/website/pdf/RTI/RTI_Rules_2012_31_07_2012.pdf) | Verified (copy of the gazetted rules) |
| 5 | The information officer must reply within **30 days** | Case step "rti" | RTI Act 2005, s.7(1) | Secondary (statute well documented; text not re-read) |
| 6 | Escalate on **CPGRAMS** (pgportal.gov.in) | Case step "escalate" | [pgportal.gov.in](https://pgportal.gov.in/) | Verified (portal) |
| 7 | Monthly district EPFO camp: **ask 14470 for the date** | Case step "escalate" | Sources disagreed on the day, so Shesh gives no date | Not stated |
| 8 | Andhra, Corporation → Union Bank; Syndicate → Canara; Allahabad → Indian Bank; Oriental, United → PNB (1 Apr 2020) | Bank check | [PIB, 4 Mar 2020](https://pib.gov.in/PressReleasePage.aspx?PRID=1605147); RBI notices | Verified |
| 9 | Vijaya, Dena → Bank of Baroda (1 Apr 2019) | Bank check | [RBI press release, 30 Mar 2019](https://website.rbi.org.in/documents/87730/39872377/PR2329EN30032019.pdf) | Verified |
| 10 | SBI associate banks and Bharatiya Mahila Bank → SBI (2017); Lakshmi Vilas → DBS Bank India (2020) | Bank check | Widely reported; government original not re-read in this audit | Secondary |
| 11 | A **returned** payment goes back to EPFO, not lost; fix bank details first, then ask EPFO to pay again; **ask 14470 whether a fresh claim is needed** | Scope reply, case step "returned", document panel | Sources **disagree** on re-claim vs re-payment (practical guides, bank blogs); EPFO's claim SOP link now returns 404 | Secondary. **Changed in this audit**: Shesh used to say "file the claim again" |
| 12 | A **rejected** claim's money stays in the PF account; the rejection message gives the reason | Scope reply | Follows from rejection (no payment made); reasons listed in EPFO rejection texts quoted by workers | Secondary |
| 13 | A **transfer** goes to the new PF account, not to the bank | Scope reply | Nature of Form 13 transfer | Secondary |
| 14 | Bank details in UAN KYC need **employer approval** | Case steps "kyc-bank" | EPFO member portal flow (KYC → employer approves), widely documented | Secondary |
| 15 | **TDS** may be cut when service is under 5 years and the withdrawal is ₹50,000 or more | Passbook check (an expected credit can be smaller) | Income-tax Act s.192A, consistent across sources | Secondary |
| 16 | After a UTR, ask the bank; if it doesn't resolve in **30 days**, complain to the **RBI Ombudsman** (cms.rbi.org.in) | Case step "bank" | [RBI complaint portal](https://cms.rbi.org.in/); 30-day wait from the RBI Integrated Ombudsman Scheme 2021 | Secondary (scheme text not re-read) |
| 17 | Name mismatch is fixed by **Joint Declaration** / modify basic details, verified by the employer | Case step "kyc-name" | EPFO member portal flow, widely documented | Secondary |
| 18 | **PF (Form 19)** and **pension (Form 10C)** are paid as separate credits | Two-ledger check | Separate claim forms; workers' posts confirm separate credits | Secondary |
| 19 | An expected credit may be the claim minus **10% TDS** (with PAN) or **20%** (without) | Passbook check (only as alternatives to look for, never stated to the worker as fact) | s.192A; the 20% no-PAN rate per Finance Act 2023 (reported) | Secondary, used as hypotheses only |
| 20 | Claim settlement time | — | Shesh gives **no number** for "under process" claims; it says "ask 14470 if it takes too long" | Not stated |

**What changed because of this audit:**
- The returned-payment advice (row 11) no longer tells workers to re-file.
- Every case step now shows its source link in the app.
- The document panel's wording now matches the engine's.

**Still open:**
- Read the Ministry of Labour 15-day circular (row 3) and EPFO's claim-settlement SOP (row 11) in the original.
- Have an EPFO facilitation-centre officer confirm row 11 for returned payments.
