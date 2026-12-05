# Transparent keyword coding of the complaint corpus. Every rule is a readable regex; a human spot-check measures agreement.
import re, json, random, csv
from collections import Counter
C=json.load(open('corpus.json'))
R={
 'settled_not_received': r'(settled|payment sent|sent via neft|neft (sent|done)|amount (sent|paid|disbursed)|claim (is )?approved).{0,140}(not (yet )?(received|credited|reflect|come|get)|didn.?t (receive|get)|haven.?t (received|got|get)|no (amount|money|credit)|nahi (aaya|mila|hua)|not received)|(not (yet )?(received|credited)|didn.?t (receive|get)|haven.?t (received|got)).{0,140}(settled|payment sent|neft)',
 'bounced_or_returned': r'\b(return(ed)? (back|to epfo)?|bounced?|reversed|reversal|rejected by (the )?bank|transaction failed|payment failed|failed (neft|transaction)|credited back|refunded|returned by bank|wapas)\b',
 'bank_ifsc_account': r'\b(ifsc|merg(ed|er)|amalgamat|old (bank )?account|account (is )?closed|closed account|bank (account )?(changed|details (wrong|incorrect|mismatch))|wrong (bank|account)|inactive account|dormant)\b',
 'name_kyc_mismatch': r'\b(name (mismatch|is different|does ?n.?t match|not match(ing)?|wrong|spelling)|(name|dob|date of birth|details?) mismatch|spelling (mistake|error)|kyc (pending|not (approved|updated|verified)|issue|problem|rejected))\b',
 'partial_amount': r'(only|just)\s+(rs\.?|inr|₹)\s?[\d,]+|(received|credited|got)\s+(only\s+)?(rs\.?|inr|₹)\s?[\d,]+\s+(only|out of|instead)|\b(less (amount|money) (credited|received)|remaining amount (not|yet)|partial(ly)? (amount|payment|credited|received)|pension (amount|part) (not|still|yet)|tds (deducted|cut)|form[- ]?10c (amount|claim) (not|pending|still))\b',
 'grievance_no_answer': r'\b(grievance|complaint|epfigms|cpgrams).{0,120}(closed|disposed|no (response|reply|update|action)|same (reply|answer)|not (resolved|solved|responding)|without)',
 'unidentified_credit': r'(some|an|one) (amount|money|payment) (was |is |has been )?(credited|received|came).{0,100}(not sure|don.?t know|which|whether|confus|identify)|(don.?t know|not sure|unable to (find|identify)).{0,60}(credit|amount|payment)',
}
codes={k:re.compile(v,re.I) for k,v in R.items()}
for o in C: o['codes']=[k for k,r in codes.items() if r.search(o['text'])]
n=len(C); cnt=Counter(k for o in C for k in o['codes'])
any_cause=sum(1 for o in C if set(o['codes'])&{'bounced_or_returned','bank_ifsc_account','name_kyc_mismatch','partial_amount','unidentified_credit'})
print(f'posts={n}  (all codes below as share of ALL posts; see second table for the settled-but-not-received base)')
for k in R: print(f'  {k:24s} {cnt[k]:4d}  {100*cnt[k]/n:5.1f}%')
snr=[o for o in C if 'settled_not_received' in o['codes']]
print(f'  settled-but-not-received posts that ALSO mention a Shesh-detectable cause: {sum(1 for o in snr if set(o["codes"])-{"settled_not_received","grievance_no_answer"})}/{len(snr)}')
print(f'  any detectable root cause: {any_cause} ({100*any_cause/n:.1f}%)')
json.dump(C,open('corpus_coded.json','w'),ensure_ascii=False,indent=0)
# spot-check sample for the human: 40 random posts with the rule codes, to mark agree/disagree
random.seed(11); S=random.sample(C,40)
with open('spotcheck_40.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['id','text','rule_codes','your_codes (edit)','agree? (y/n)'])
    for o in S: w.writerow([o['id'],o['text'],';'.join(o['codes']),';'.join(o['codes']),''])
print('wrote spotcheck_40.csv')

base=[o for o in C if 'settled_not_received' in o['codes']]
print(f'\nBase: {len(base)} posts that say the claim was settled/sent but money was not received')
for k in ['bounced_or_returned','bank_ifsc_account','name_kyc_mismatch','partial_amount','grievance_no_answer','unidentified_credit']:
    m=sum(1 for o in base if k in o['codes']); print(f'  {k:24s} {m:4d}  {100*m/len(base):5.1f}%')
anyc=sum(1 for o in base if set(o['codes'])&{'bounced_or_returned','bank_ifsc_account','name_kyc_mismatch','partial_amount','unidentified_credit'})
print(f'  any cause Shesh checks     {anyc:4d}  {100*anyc/len(base):5.1f}%')
