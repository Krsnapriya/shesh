// What kind of PF problem is the worker describing? Shesh's flow is built for "settled, but the money didn't come".
// Many real complaints are something else (claim still under process, rejected, a transfer between PF accounts).
// This reader recognises them so Shesh can ASK ("is your claim still under process?") and, only after a yes,
// point the worker to the right route instead of drafting the wrong complaint. It never dismisses anyone on its own.
// Rules are readable regexes, tuned on 150 real posts and scored once on 150 held-out posts (docs/EVIDENCE.md §5).

const RX = {
  // "settled" in its many spellings, or other words meaning EPFO has paid out
  settled: /\b(settl|setel|sattl|seattl|shettl|sattel)(ed|d)\b|\b(setteld|setteled|settelled|setled|steeled|smelted|setteled|seattle|settled)\b|(?<!be |to be )\bapproved\b|\bneft\b|\bnift\b|dispatch|payment (was |has been )?sent|amount sent|sent (via|through|by) neft|सेटल|सैटल|सेटेल|अप्रूव|मंज़ूर|settle zale|సెటిల్|సెటిల్డ్|సెటిల్మెంట్\s*అయింది/i,
  notSettled: /\bnot (yet )?(been )?(settl|setel|sattl)\w*|settlement (was |is )?not (yet )?done|under (process|proces|prosess)|in process|status not available|not available|pending|प्रोसेस में|प्रक्रिया में|प्रक्रियेत|अभी तक सेटल नहीं|सेटल नहीं हुआ|process me\b|process mein|ప్రాసెస్\s*లో|అండర్\s*ప్రాసెస్|ఇంకా\s*సెటిల్\s*కాలేదు|సెటిల్\s*కాలేదు/i,
  rejected: /(got|is|was|been|has been|have been|claim|status|shows?|showing|shown|as) (been )?rejected|\brejected (due|with|because|for|without|by epfo|on)|rejection (mail|message|reason)|(was|is) reject\b|(claim|form \w+) reject|रिजेक्ट|अस्वीकार|reject ho/i,
  rejectedByBank: /reject\w* by (the )?bank|bank (has )?reject/i,
  transfer: /(pf |epf |online |fund |auto-initiated )transfer|transfer (request|claim|case|of (my )?(pf|epf|accumulation))|transferr?(ed|ing)? (my )?(pf|epf)( amount| money| account)? from|transferr?ed (to|into) (my )?(new|current|present|2nd|second)|(pf|epf) (amount )?transferr?ed|old (member|pf|company|uan|employer)|previous (employer|company|organi[sz]ation|member)|new (pf|member|uan|employer|company)( id| account)?\b|\btrust\b|annexure ?k|form[- ]?13\b|ट्रांसफर|पुराने (खाते|पीएफ|PF)/i,
  returned: /settled but return|\breturn(ed)?\b|\bretrun|\bretun|bounce|revers|re-?authori[sz]|re-?issue|reissue|back to (the )?(pf|epfo|epf)|(transaction|payment|neft|status)[^.]{0,30}\bfailed|transaction declined|declined|लौट|वापस (आ|चला|गया)|बाउंस|తిరిగి\s*వెళ్ల|తిరిగి\s*వెళ్ళ|వెనక్కి\s*వెళ్ల|వెనక్కి\s*వెళ్ళ|రిటర్న్|బౌన్స్/i,
  partial: /\bonly\b[^.]{0,30}(rs\.?|inr|₹|\d)|less (amount|money)|\bremaining\b|reduction|(received|credited|got)[^.]{0,40}\binstead\b|instead of (rs\.?|inr|₹)|(received|credited|got)[^.]{0,30}\bout of\b|didn.?t (get|got) full|(received|got) (my )?(employee|employer|pf|epf)[^.]{0,40}share|will i get (my )?pension|not (the )?full|10 ?c\b[^.]{0,80}\b(credit|receiv|got|get)\w*[^.]{0,80}\b(19|not)\b|form ?19\b[^.]{0,60}\bnot (yet )?(credit|receiv)|pension[^.]{0,50}(not|didn.?t) (receiv|credit|get)|(got|received|credited) (my )?(pension|eps)[^.]{0,60}(not|didn.?t)[^.]{0,30}(pf|epf)|(i just got|only got|received only)|कम पैसा|कम रकम|आधा|बाकी (पैसा|रकम)|baki/i,
  bankIssue: /\bifsc\b|account (no\.?|number|details?)?[^.]{0,25}(wrong|incorrect|closed|galat|changed|missing|inactive|mistake)|(wrong|incorrect|galat) (bank|account|a\/c|ifsc|details)|bank (account )?details (were |was |are )?(wrong|incorrect)|leading ?0|\b0 (is )?missing|starting (\"?0\"?|digit|zero)|last (\d|four|4|5) digit|account (is |was |got )?(closed|inactive|dormant)|merg(ed|er)|new ifsc|old ifsc|गलत|galat|खाता बंद|बंद खाता/i,
  nameIssue: /name[^.]{0,30}(mismatch|wrong|different|not match|spelling|galat)|wrong name|नाम (गलत|अलग)/i,
  // A PF member has died: the family claims. Checked before everything else (docs/FACTS.md rows 21-30).
  death: /\b(died|dead|death|expired|passed away|demise|deceased|no more|late (father|mother|husband|wife|son|daughter|papa|pati))\b|death claim|guzar ga|gujar ga|guzar chuk|nahi rahe|नहीं रहे|गुज़र|गुजर|मृत्यु|निधन|देहांत|स्वर्गवास|swargwas|\bmaut\b|मौत|form[ -]?20\b|फ़ॉर्म 20|फॉर्म 20|\bedli\b|widow pension|vidhwa|विधवा|చనిపోయ|మరణించ|మరణం|కాలం\s*చేశా|స్వర్గస్థు|వితంతు/i,
  nominee: /nomin|नॉमिनी|नोमिनी|नामिनी|नामांकन|नामनिर्देशन|నామినీ|నామిని|నామినేషన్/i,
  received: /^(yes,? )?i (have )?received (my|the) (amount|money|pf)\b|got (my|the) (amount|money) (credited|today)|both (my )?epf (&|and) eps (has been |got )?credited|(amount|money|pf) (got |has been )?credited (just|today|yesterday)/i,
};

const last = (rx, t) => { let i = -1; const g = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g'); for (const m of t.matchAll(g)) i = m.index; return i; };

/**
 * @returns {{scope: 'not_received'|'returned'|'partial'|'under_process'|'rejected'|'transfer'|'nominee'|'death_claim'|'other', familyClaim: boolean, bankIssue: boolean, nameIssue: boolean, cue: string}}
 */
export function classifyScope(raw) {
  const t = ' ' + String(raw || '').replace(/\s+/g, ' ') + ' ';
  const base = baseScope(t);
  // A family claiming after a member's death. If it is "settled, but the money didn't come", it is still Shesh's
  // problem, with the claimant as the worker (familyClaim). Anything else about a death claim gets its own route.
  if (RX.death.test(t)) {
    const settled = last(RX.settled, t) >= 0;
    if (settled && ['not_received', 'returned', 'partial'].includes(base.scope)) return { ...base, familyClaim: true, cue: t.match(RX.death)[0] };
    return { ...base, scope: 'death_claim', familyClaim: true, cue: t.match(RX.death)[0] };
  }
  // Adding or changing a nominee: a different job (e-nomination), unless the story is really about a settled claim.
  if (RX.nominee.test(t) && !(last(RX.settled, t) >= 0 && ['not_received', 'returned', 'partial'].includes(base.scope))) return { ...base, scope: 'nominee', familyClaim: false, cue: t.match(RX.nominee)[0] };
  return { ...base, familyClaim: false };
}
function baseScope(t) {
  const bankIssue = RX.bankIssue.test(t), nameIssue = RX.nameIssue.test(t);
  const out = (scope, cue) => ({ scope, bankIssue, nameIssue, cue });
  const settledAt = last(RX.settled, t), notSettledAt = last(RX.notSettled, t);
  if (RX.returned.test(t) || RX.rejectedByBank.test(t)) return out('returned', (t.match(RX.returned) || t.match(RX.rejectedByBank))[0]);
  if (RX.rejected.test(t)) {
    // "rejected" earlier, then settled later: go by the latest status
    if (settledAt > last(RX.rejected, t)) return out('not_received', 'settled after rejection');
    return out('rejected', t.match(RX.rejected)[0]);
  }
  if (RX.transfer.test(t)) return out('transfer', t.match(RX.transfer)[0]);
  if (RX.partial.test(t)) return out('partial', t.match(RX.partial)[0]);
  if (notSettledAt >= 0 && notSettledAt >= settledAt) return out('under_process', t.match(RX.notSettled)[0]);
  const head = t.trim().slice(0, 140);
  if (RX.received.test(head) && !/\bnot\b|n['’]?t\b|nahi|नहीं/i.test(head)) return out('other', 'money received');
  if (settledAt >= 0 || /not (yet )?(been )?(credit|receiv|recie|reciv|recv|got|get|transfer)|nahi (aaya|aya|aye|mila)|नहीं (आया|आए|आई|मिला|मिले)|khate me rashi nhin|money not|amount not|didn.?t (get|receive)|haven.?t (got|received)|still not|not credited|not received|రాలేదు|జమ\s*కాలేదు|పడలేదు|అందలేదు/i.test(t)) return out('not_received', settledAt >= 0 ? t.match(RX.settled)[0] : 'not received');
  return out('other', '');
}

// What Shesh says back. Out-of-scope routes are QUESTIONS first; the referral is only given after the worker says yes.
// Every fact here is listed with its source in docs/FACTS.md.
export const SCOPE_TEXT = {
  under_process: {
    ask: 'आपकी बात से लगता है कि आपका क्लेम अभी सेटल नहीं हुआ, “Under process” दिख रहा है। क्या यही बात है?',
    refer: 'तो अभी पैसा न आना गड़बड़ी नहीं है: क्लेम सेटल होने के बाद ही पैसा भेजा जाता है। UAN पोर्टल या UMANG पर स्टेटस देखते रहिए। बहुत देर हो जाए तो 14470 पर पूछिए, या EPFiGMS पर शिकायत कीजिए। जब “Settled” दिखे और फिर भी पैसा न आए, तब मेरे पास आइए।',
  },
  rejected: {
    ask: 'आपकी बात से लगता है कि आपका क्लेम रिजेक्ट हुआ है, पैसा भेजा ही नहीं गया। क्या यही बात है?',
    refer: 'रिजेक्ट होने पर पैसा आपके PF खाते में ही रहता है, खोता नहीं। रिजेक्शन के संदेश में वजह लिखी होती है। वही ठीक करवाइए, अक्सर बैंक, नाम या जन्मतिथि, HR की मंज़ूरी से, फिर नया क्लेम कीजिए। वजह समझ न आए तो 14470 पर पूछिए या EPFiGMS पर शिकायत कीजिए।',
  },
  transfer: {
    ask: 'आपकी बात से लगता है कि यह PF ट्रांसफर का मामला है, यानी पुराने PF खाते से नए में, बैंक में पैसा नहीं। क्या यही बात है?',
    refer: 'ट्रांसफर में पैसा बैंक में नहीं, आपके नए PF खाते में आता है। नए खाते की पासबुक देखिए। वहाँ न दिखे तो EPFiGMS पर शिकायत कीजिए, या 14470 पर पूछिए। मैं अभी बैंक में न आए पैसे की मदद करती हूँ, ट्रांसफर की नहीं।',
  },
  nominee: {
    ask: 'आपकी बात से लगता है कि आप PF में नॉमिनी जोड़ना या बदलना चाहते हैं। क्या यही बात है?',
    refer: 'नॉमिनी UAN पोर्टल पर ई-नॉमिनेशन से जुड़ता है, और आख़िर में आधार OTP से साइन होता है। अगर शादी हुई है या बच्चे हैं, तो नॉमिनी परिवार से ही होना चाहिए। मैं आपके साथ नॉमिनी की सूची बना देती हूँ, फिर मददगार के लिए पर्चा।',
  },
  death_claim: {
    ask: 'बहुत अफ़सोस है। आपकी बात से लगता है कि परिवार में किसी PF सदस्य की मृत्यु के बाद उनका PF, पेंशन या बीमा लेना है। क्या यही बात है?',
    refer: 'इसके लिए डेथ क्लेम भरा जाता है: PF के लिए फ़ॉर्म 20, पेंशन के लिए 10D, और नौकरी के दौरान मृत्यु हुई हो तो बीमा के लिए 5(IF), तीनों एक ही फ़ॉर्म में। नॉमिनेशन हुआ था तो नॉमिनी अपने आधार OTP से ऑनलाइन क्लेम कर सकता है, वरना EPFO दफ़्तर जाना होगा। मददगार के लिए पूरा पर्चा बना दिया है। अगर क्लेम “Settled” दिखता है पर पैसा नहीं आया, तो कहिए: “settled hai par paisa nahi aaya”, फिर मैं उसकी शिकायत बनाऊँगी।',
  },
  family_claim: {
    ask: 'बहुत अफ़सोस है। यह पैसा परिवार के उस सदस्य के PF का है जिनकी मृत्यु हुई, और आप नॉमिनी या परिवार के तौर पर क्लेम कर रहे हैं, सही?',
  },
  returned: {
    ask: 'आपकी बात से लगता है कि पैसा भेजा गया था पर बैंक से वापस लौट गया। क्या यही बात है?',
    note: 'लौटा हुआ पैसा EPFO के पास वापस जाता है, खोता नहीं। पहले बैंक की जानकारी ठीक करवानी होगी, फिर EPFO से दोबारा भुगतान माँगना होगा। यह कदम आपके केस में सबसे ऊपर रहेगा।',
  },
};

export const mentionsNominee = t => RX.nominee.test(String(t || ''));
export const OUT_OF_SCOPE = new Set(['under_process', 'rejected', 'transfer', 'nominee', 'death_claim']);
