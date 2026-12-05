# Complaint-corpus scripts

These scripts contain **no data**. They expect public pages saved locally under `raw/` (outside this repository) and write the anonymised corpus next to them. The corpus itself is never committed or published; only aggregates appear in `docs/EVIDENCE.md`.

1. Save the two public advice pages to `raw/` (robots.txt of both sites permits it; fetch once, politely).
2. `python3 build_corpus.py` keeps first-level worker posts, excludes site-author replies, and strips names, phone numbers, UANs, emails and account numbers.
3. `python3 code_corpus.py` applies the transparent keyword rules and writes `spotcheck_40.csv` for a human agreement check.
