# Evidence behind Shesh

What we measured, how, and what it does **not** show. Raw sources stay outside this repository; only aggregates are published.

## 1. The problem is real and recurring: 1,052 public worker complaints

**Source:** first-level comments on two public advice pages about "PF claim settled but not credited" (hrcabin.com, basunivesh.com), Dec 2017 – Mar 2026. Both sites' robots.txt permit crawling; two pages were fetched once. Site-author replies were excluded. Names, phone numbers, UANs, emails, account numbers and sign-offs were removed before analysis. The corpus is kept locally and is not published.

**Coding:** transparent keyword rules (`code_corpus.py`), then a human spot-check of 40 random posts to measure agreement *(pending; numbers below are preliminary)*.

| Code (keyword rules) | Posts | Share |
|---|---|---|
| "Settled / sent" but **not received** | 352 | 33.5% |
| **Partial amount** (only part arrived, pension/EPS, TDS) | 140 | 13.3% |
| **Bounced / returned / reversed** | 67 | 6.4% |
| **Bank / IFSC / merged or closed account** | 65 | 6.2% |
| Grievance closed with no real answer | 17 | 1.6% |
| Name / KYC mismatch | 10 | 1.0% |
| **Any root cause Shesh detects** | 246 | 23.4% |

**Limits:** forum writers skew literate and English-typing (only ~2% Hinglish), so this under-represents the voice-first users Shesh is for. Keyword rules miss paraphrases, so the shares are lower bounds.

## 2. Scale (government sources)

- EPFO settled **8.31 crore** claims in FY 2025-26 and **5.08 crore (₹2.06 lakh crore)** in FY 2024-25 (Ministry of Labour / EPFO press releases).
- **16,01,202** grievances on EPFiGMS and **1,74,328** on CPGRAMS in FY 2024-25 (PIB).
- About **174 lakh of ~796 lakh claims were rejected** in FY 2024-25 (~22%), per EPFO's annual report as reported by Business Today. KYC, name and bank mismatches are among the stated causes, which Shesh checks before filing.
- **₹9,330.56 crore** in inoperative EPF accounts as of 31 Mar 2026 (Lok Sabha reply, as reported by Moneylife); ₹8,505.23 crore across 21.55 lakh accounts in 2023-24 (Lok Sabha reply, as reported by Business Standard).

## 3. PassbookMatch on 4,500 simulated passbooks

`node tools/sim-passbook.mjs 1500 <seed>` generates passbooks with known answers: monthly salary, UPI noise, interest credits, exact / TDS / split / partial / bounced / pre-settlement credits, a salary equal to the claim (adversarial), and pages that end too early. Reading noise is injected: 15% unreadable descriptions, 3% misread digits, 5% dates off by a day. **These are simulated, not real accounts.**

| Seed | False "PF arrived" (dangerous) | False "not found" (dangerous) | PF found when it arrived | Asked instead |
|---|---|---|---|---|
| 7 | 0 / 900 | 0 / 600 | 96.3% | 7.2% |
| 99 | 0 / 900 | 0 / 600 | 96.3% | 7.3% |
| 2026 | 0 / 900 | 0 / 600 | 96.5% | 6.7% |

Design rule behind the zeros: PassbookMatch never says "not found" when anything close to the claim arrived, and never says "found" when the best match also looks like salary or a second credit fits equally well. It asks instead. Both rules are covered by `tests/reconcile.test.mjs`, which also runs the simulation.

**Limits:** real passbooks and vision-reading errors may differ from the simulated noise. Real redacted pages are the next step.

## 4. Two-reader gate on real complaint wording *(pending human labels)*

60 real complaint sentences, labelled by a human with what the writer meant. We then compare the rules reader alone, Sarvam-105B alone, and Shesh's gate, counting **wrong paid/unpaid commitments** and how often each system asked instead. Results will be added here with every failure listed.
