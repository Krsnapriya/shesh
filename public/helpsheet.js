/* Assisted filing. Many workers can't read a portal, and nobody can file for them without their UAN login and an OTP.
 * So Shesh does everything it can by voice, then hands a trusted helper (a CSC operator, a union desk, a family member)
 * a sheet that says exactly where to go, what to type and which Shesh text to paste, while the worker sits beside them
 * for the OTP. The sheet never contains a UAN, Aadhaar number, password, OTP or anyone's name: those are filled in
 * person, on the portal, and never pass through Shesh.
 * Every rule here is in docs/FACTS.md with its source; menu labels are quoted only where EPFO's own documents give them.
 */
import { buildLadder, rtiDraft, addWorkingDays } from './casefile.js';
export { addWorkingDays };

export const SRC = {
  booklet: { label: 'EPFO Employees’ Information Booklet', url: 'https://www.epfo.gov.in/wp-content/themes/epfo-child/assets/pdfs/Employees_Information_Booklet.pdf' },
  charter: { label: 'EPFO Citizens’ Charter (Nov 2022)', url: 'https://pmvbry-cdn.epfindia.gov.in/wp-content/uploads/2025/11/CitizenCharter.pdf' },
  edli: { label: 'EPFO EDLI Manual (composite death claim form, e-nomination, payment without nomination)', url: 'https://www.epfo.gov.in/wp-content/uploads/2025/11/EDLI_Manual.pdf' },
  epfigms: { label: 'EPFiGMS home page (menus, OTP, fraud warning)', url: 'https://epfigms.gov.in/' },
  faq: { label: 'EPFO FAQ', url: 'https://www.epfo.gov.in/faq-epfo/' },
  rti: { label: 'RTI Rules 2012: ₹10 fee (rule 3)', url: 'https://ncte.gov.in/website/pdf/RTI/RTI_Rules_2012_31_07_2012.pdf' },
  rbi: { label: 'RBI complaint portal', url: 'https://cms.rbi.org.in/' },
};
export const MEMBER_PORTAL = 'https://unifiedportal-mem.epfindia.gov.in/memberinterface/';
export const HELPLINES = '14470 or 1800118005 (EPFO, toll-free)';

// Read aloud to the worker and printed for the helper. Each line is either EPFO's own warning or a rule Shesh keeps.
export const SAFETY = [
  { hi: 'मदद करने वाले के पास बैठकर ही काम कराइए। OTP आपके फ़ोन पर आएगा; उसे सिर्फ़ पास बैठे मददगार को बताइए, फ़ोन या WhatsApp पर कभी किसी को नहीं।',
    en: 'The worker sits beside the helper the whole time. The OTP comes to the worker’s phone; they say it only to the helper sitting with them, never on a call or WhatsApp.' },
  { hi: 'EPFO या उसके कर्मचारी कभी फ़ोन, मैसेज या WhatsApp पर UAN, पासवर्ड, आधार, बैंक खाता या OTP नहीं माँगते।',
    en: 'EPFO says its staff never ask for UAN, password, PAN, Aadhaar, bank details or OTP over messages, calls, WhatsApp or social media (EPFiGMS home page).' },
  { hi: 'मददगार आपका पासवर्ड, आधार कार्ड, ATM कार्ड या PIN अपने पास न रखे। काम के बाद पोर्टल से लॉग-आउट करवाइए।',
    en: 'The helper keeps none of: UAN password, Aadhaar card, ATM card, PIN. Log out of every portal at the end.' },
  { hi: 'UAN चालू करना मुफ़्त है। EPFO के हर दफ़्तर में मदद-केंद्र है, वहाँ भी यह काम हो सकता है।',
    en: 'UAN activation is free (EPFO booklet, Q18). Every EPFO field office has a facilitation centre (Citizens’ Charter).' },
  { hi: 'जो UAN चालू करने के पैसे माँगे, फ़ोन या WhatsApp पर OTP माँगे, या आपका फ़ोन, आधार या ATM कार्ड अपने पास रखे, उससे काम मत कराइए।',
    en: 'Walk away from anyone who charges to activate a UAN (it is free), asks for the OTP on a call or WhatsApp, or keeps the worker’s phone, Aadhaar or ATM card.' },
  { hi: 'शेष यह नहीं जाँच सकती कि मददगार कौन है। किसी भरोसेमंद को ही चुनिए: यूनियन, CSC, या परिवार।',
    en: 'Shesh cannot vouch for the helper. The worker chooses someone they trust.' },
];

// ---------- before the portal opens: can the worker log in at all? (EPFO Employees' Information Booklet, FAQs) ----------
// Spoken answers are short; the sheet carries the steps. All by voice, at any point, from short utterances only.
export const LOGIN = [
  { id: 'otp', q: 'Q30–32, Q34',
    rx: /otp\s*(?:nahi|nahin|nhi|na)\s*(?:aa|aata|aati|aaya|aayi|raha|rahi|mil)|otp\s*नहीं|ओटीपी\s*नहीं|(?:otp|ఓటీపీ)\s*(?:రావడం\s*లేదు|రాలేదు|రాదు|రావట్లేదు)|otp\s*(?:is\s*|was\s*)?(?:not|isn.?t|doesn.?t|never)\s*(?:com|receiv|arriv)|not\s*(?:getting|receiving)\s*(?:the\s*)?otp|mobile\s*(?:number\s*)?(?:badal|change|kho|lost|band)|(?:naya|new)\s*(?:mobile|sim)|purana\s*(?:mobile|sim)|sim\s*(?:band|kho|lost)|मोबाइल\s*(?:नंबर\s*)?(?:बदल|खो|बंद)|नया\s*(?:मोबाइल|सिम)|mobile.{0,20}(?:aadhaa?r|आधार).{0,15}(?:link|जुड़|seed).{0,10}(?:nahi|नहीं|not)|ఓటీపీ\s*(?:రావడం\s*లేదు|రాలేదు|రావట్లేదు)|ఓటిపి\s*(?:రావడం\s*లేదు|రాలేదు)|(?:నంబర్|మొబైల్)\s*(?:నంబర్\s*)?మారింది/i,
    hi: 'OTP सिर्फ़ उसी मोबाइल पर आता है जो आपके आधार से जुड़ा है; उसके बिना ऑनलाइन क्लेम नहीं हो सकता। मोबाइल आधार से नहीं जुड़ा, तो पहले आधार सेवा केंद्र जाइए। नंबर बदल गया है, तो पोर्टल पर “Forgot Password” में दूसरे मोबाइल का विकल्प चुनिए: नाम, जन्मतिथि, लिंग और आधार या PAN मिलने पर OTP नए नंबर पर आता है। नया नंबर मुझे मत बताइए।',
    en: ['The claim OTP goes only to the mobile linked with the worker’s Aadhaar; with no linked mobile, no online claim is possible (Q31).', 'Mobile not linked with Aadhaar: go to an Aadhaar Service Centre first (Q32, uidai.gov.in).', 'Registered mobile changed and can log in: Member Profile → change mobile (Q30).', 'Registered mobile changed and cannot log in: “Forgot Password” → UAN and captcha → choose the other mobile → name, date of birth and gender → Aadhaar or PAN → OTP to the new mobile → set a new password (Q34).'] },
  { id: 'uan', q: 'Q3, Q5',
    rx: /uan\s*(?:number\s*)?(?:nahi|nahin|nhi)\s*(?:pata|maloom|yaad)|uan\s*(?:pata|maloom|yaad)\s*(?:nahi|nahin|nhi)|uan\s*(?:number\s*)?(?:bhool|bhul)|(?:don.?t|do\s*not)\s*know\s*(?:my\s*)?uan|forgot\s*(?:my\s*)?uan|uan\s*kya\s*hai|(?:uan|यूएएन)\s*(?:नंबर\s*)?(?:नहीं\s*पता|पता\s*नहीं|याद\s*नहीं)|(?:uan|యూఏఎన్)\s*(?:నంబర్\s*)?(?:తెలియదు|తెలీదు|గుర్తు\s*లేదు)/i,
    hi: 'UAN पता करने के लिए पोर्टल पर “Know your UAN” है: EPFO वाला मोबाइल नंबर, फिर PIN, फिर नाम, जन्मतिथि और आधार या PAN। आपकी कंपनी के पास भी आपका UAN होता है। और रजिस्टर्ड मोबाइल से 9966044425 पर मिस्ड कॉल देने से SMS में PF बैलेंस और जुड़े KYC आते हैं।',
    en: ['Member portal → “Know your UAN”: mobile number as per EPFO records → “Get Authorization Pin” → enter the PIN → name and date of birth as per EPFO, and one of Aadhaar, PAN or Member ID → “Show my UAN” (Q5).', 'The employer generates and links the UAN, so HR can tell the worker (Q3).', 'No login needed: a missed call to 9966044425 from the registered mobile returns the PF balance and which KYC is linked (booklet, member benefits).'] },
  { id: 'password', q: 'Q33–34',
    rx: /password\s*(?:bhool|bhul|yaad\s*nahi|nahi\s*yaad)|forgot\s*(?:my\s*)?password|पासवर्ड\s*(?:भूल|याद\s*नहीं)|పాస్‌?వర్డ్\s*(?:మర్చిపోయా|గుర్తు\s*లేదు)/i,
    hi: 'पोर्टल पर “Forgot Password” दबाइए, UAN और कैप्चा डालिए; OTP आपके रजिस्टर्ड मोबाइल पर आएगा। अगर वह नंबर बदल गया है, तो दूसरे मोबाइल का विकल्प चुनिए: नाम, जन्मतिथि, लिंग और आधार या PAN मिलने पर OTP नए नंबर पर आता है।',
    en: ['“Forgot Password” on the member portal → UAN and captcha → OTP to the mobile seeded with UAN → reset (Q33).', 'If that mobile has changed: choose the other-mobile option → name, date of birth, gender → Aadhaar or PAN → new mobile → OTP → reset (Q34).'] },
  { id: 'activate', q: 'Q6, Q18–19',
    rx: /uan\s*(?:\S+\s*){0,2}(?:activate|active|chalu|चालू|एक्टिव)|activate\s*(?:my\s*)?uan|(?:uan|यूएएन)\s*(?:\S+\s*){0,2}(?:चालू|एक्टिव)|(?:uan|యూఏఎన్)\s*(?:యాక్టివేట్|యాక్టివ్)/i,
    hi: 'UAN एक ही बार चालू करना होता है, और यह मुफ़्त है। पोर्टल पर “Activate UAN”, या UMANG ऐप: UAN या आधार चुनिए, नाम, जन्मतिथि और मोबाइल डालिए, PIN आएगा, फिर “Validate OTP and Activate UAN”। पासवर्ड मोबाइल पर आता है।',
    en: ['Member portal → “Activate UAN” (or UMANG app) → choose UAN, Member ID, Aadhaar or PAN → name, date of birth, mobile → “Get Authorization PIN” → “Validate OTP and Activate UAN”; the password comes to the mobile (Q6).', 'It is free (Q18). It cannot be done by SMS; it can be done in UMANG (Q19). Once is enough, even after changing jobs (Q17).'] },
  { id: 'two_uan', q: 'Q40',
    rx: /(?:\b(?:do|two|2)|दो)\s*uan|uan\s*(?:do|2)\s*(?:hai|hain|he)|two\s*uans|दो\s*यूएएन|రెండు\s*(?:uan|యూఏఎన్)/i,
    hi: 'दो UAN हों तो अपनी कंपनी को बताइए, और EPFO को uanepf@epfindia.gov.in पर ईमेल कीजिए, दोनों UAN लिखकर। जाँच के बाद पुराना UAN बंद होता है और नया चालू रहता है।',
    en: ['Tell the current employer, and email EPFO at uanepf@epfindia.gov.in giving both the current and the previous UAN(s). After verification the old UAN is blocked and the current one stays active (Q40).'] },
  { id: 'aadhaar_seed', q: 'Q11, Q13',
    rx: /(?:uan|pf|पीएफ|यूएएन).{0,20}(?:aadhaa?r|आधार).{0,15}(?:link|जुड़|seed).{0,10}(?:nahi|nahin|नहीं|not)|(?:aadhaa?r|आधार).{0,15}(?:link|जुड़).{0,10}(?:nahi|नहीं|not).{0,20}(?:uan|pf)|(?:uan|యూఏఎన్).{0,20}ఆధార్.{0,20}(?:లింక్\s*(?:లేదు|కాలేదు))/i,
    hi: 'UAN को आधार से जोड़ने के लिए: पोर्टल पर लॉग-इन करके “Manage” में KYC में आधार डालिए, फिर कंपनी मंज़ूरी देती है। या EPFO वेबसाइट के e-KYC पोर्टल या UMANG ऐप से, कंपनी के बिना भी हो सकता है।',
    en: ['Log in → Manage → KYC → Aadhaar → Save; the employer approves (“Digitally approved by the employer”), then “Verified by UIDAI” appears (Q11, Q13).', 'Without the employer: the “e-KYC Portal” under Online Services on EPFO’s home page, or e-KYC in UMANG (Q11).'] },
  // Only about the EPFO passbook on the portal: "bank passbook nahi mil rahi" is a different thing.
  { id: 'exempted', q: 'Q39', need: /portal|uan|epfo|pf\b|पोर्टल|यूएएन|पीएफ|online|ऑनलाइन|exempted|పోర్టల్|ఆన్‌?లైన్/i,
    rx: /passbook\s*(?:\S+\s*){0,2}(?:nahi|nahin|नहीं)\s*(?:dikh|khul|mil|aa)|passbook\s*(?:is\s*)?not\s*(?:available|showing|visible)|पासबुक\s*(?:\S+\s*){0,2}नहीं\s*(?:दिख|खुल|मिल)|\bexempted\b|పాస్‌?బుక్\s*(?:కనిపించడం\s*లేదు|రావడం\s*లేదు)/i,
    hi: 'अगर आपकी कंपनी का अपना PF ट्रस्ट है (exempted), तो पासबुक UAN पोर्टल पर नहीं दिखती। PF का स्टेटमेंट अपनी कंपनी या उसके PF ट्रस्ट से माँगिए।',
    en: ['Workers in an exempted establishment (the employer runs its own PF trust) cannot see the passbook on the UAN portal; ask the establishment for the PF statement (Q39).'] },
];
/** The login problem in a short utterance, or null. A long story that mentions OTP or password is a story, not a request. */
export function loginHelp(text) {
  const t = String(text || '').trim(); if (!t || t.split(/\s+/).length > 12) return null;
  if (/file\s*kar|फ़ाइल|फाइल|\butr\b|यूटीआर|registration|रजिस्ट्रेशन|epf\w*\/|grievance|शिकायत\s*दर्ज/i.test(t)) return null;   // case commands stay case commands
  return LOGIN.find(x => x.rx.test(t) && (!x.need || x.need.test(t))) || null;
}
const PREFLIGHT = { id: 'login', title: 'Before you start: can the worker log in?', where: 'UAN member portal (or the UMANG app)', url: MEMBER_PORTAL,
  steps: ['The worker’s mobile must be linked with their Aadhaar: the OTP goes only to that mobile, and no online claim is possible without it (Q31). Not linked? Go to an Aadhaar Service Centre first (Q32).',
    'UAN not known: “Know your UAN” on the member portal (mobile number as per EPFO, then PIN, then name, date of birth and Aadhaar/PAN/Member ID), or ask the employer (Q3, Q5).',
    'UAN never activated: “Activate UAN” on the portal or in the UMANG app. It is free (Q6, Q18).',
    'Password forgotten: “Forgot Password” → UAN and captcha → OTP. If the registered mobile has changed, choose the other mobile: once name, date of birth, gender and Aadhaar/PAN match, the OTP goes to the new number (Q33–34).',
    'Two UANs: tell the employer and email uanepf@epfindia.gov.in with both UANs (Q40).',
    'Quick check with no login: a missed call to 9966044425 from the registered mobile returns the PF balance and which KYC is linked.'],
  src: SRC.booklet, sure: 'verified' };
/** A sheet for a login problem: the matching topic first, then the full check. */
export function loginSheet(id) {
  const x = LOGIN.find(l => l.id === id) || LOGIN[0];
  return { kind: 'login', topic: x.id, title: 'Helper sheet: getting into the UAN portal', safety: SAFETY,
    blocks: [{ id: 'login-' + x.id, title: 'This problem', where: 'UAN member portal (or the UMANG app)', url: MEMBER_PORTAL, steps: x.en, src: SRC.booklet, sure: 'verified' }, PREFLIGHT],
    forWorker: x.hi };
}

// Where a worker can find help to fill it in, and what should make them walk away.
export const HELPER_WHERE = { hi: 'मदद यहाँ मिल सकती है: हर EPFO दफ़्तर में मदद-केंद्र है, जहाँ यह काम हो सकता है; UAN चालू करना मुफ़्त है। यूनियन या परिवार का कोई भरोसेमंद व्यक्ति भी मदद कर सकता है। सावधान: जो UAN चालू करने के पैसे माँगे, फ़ोन या WhatsApp पर OTP माँगे, या आपका फ़ोन, आधार या ATM कार्ड अपने पास रखे, उससे काम मत कराइए। शेष मददगार की जाँच नहीं कर सकती; चुनाव आपका है।',
  rx: /where\s*(?:can|do|will)\s*i\s*(?:get|find)\s*(?:help|a\s*helper)|who\s*(?:can|will)\s*(?:help|fill)|madad\s*(?:kahan|kahaan|kaha)|helper\s*(?:kahan|kaha|kaun)|kaun\s*bhar(?:ega|egi|e)|kis(?:se|ko)\s*(?:se\s*)?bhar(?:wa|va)|csc\s*kahan|मदद\s*कहाँ|मदद\s*कहां|कौन\s*भरेगा|किससे\s*भरवा|సహాయం\s*ఎక్కడ|ఎవరు\s*నింపుతారు/i };

// ---------- one block per step the worker still has to do ----------
const BLANKS = ['UAN: ____________ (the worker says it, or reads it from their UAN card)', 'Password: typed by the worker, or reset with “Forgot password” (OTP to their mobile)'];
function block(r, c) {
  const fam = !!c.diagnosis?.familyClaim;
  switch (r.id) {
    case 'returned': return { id: r.id, title: 'The payment came back: fix the bank details, then ask EPFO to pay again', where: 'UAN member portal, then EPFiGMS', url: 'https://epfigms.gov.in/',
      steps: ['Do the “bank details” step below first, so the next payment does not bounce too. (Bank details cannot be changed while a claim is pending, Q15; if the portal refuses, ask 14470.)', 'Then file on EPFiGMS (step below) with Shesh’s message, adding: “The payment was returned; please pay it again to the corrected account.”', `Call ${HELPLINES} and ask whether a fresh claim is needed. Sources disagree on this; EPFO decides.`],
      src: SRC.epfigms, sure: 'secondary' };
    case 'kyc-bank': return fam
      ? { id: r.id, title: 'Check the bank account given in the death claim', where: 'Your EPFO regional office, through EPFiGMS', url: 'https://epfigms.gov.in/',
          steps: ['In the EPFiGMS complaint (step below), give EPFO the claimant’s correct account number and IFSC (the new IFSC if the bank merged).', `Ask ${HELPLINES} which proof of the account they need.`],
          src: SRC.epfigms, sure: 'secondary' }
      : { id: r.id, title: 'Correct the bank details in UAN', where: 'UAN member portal', url: MEMBER_PORTAL,
          steps: ['Log in with UAN, password and captcha.', 'Open the KYC / bank section (under “Manage”; labels can change, follow the screen).', 'Use an active account in the worker’s own name, or joint only with their spouse. EPFO also warns about accounts with a deposit cap: ask the bank whether this account has a limit (Q16).', 'Bank details cannot be changed while a claim is pending (Q15). Whether a “Settled but returned” claim still counts as pending is not stated: if the portal refuses the change, ask 14470.', 'Type the account number and IFSC exactly as in the passbook. If the bank merged, ask the branch for the new IFSC first.', 'Save. The employer approves it online; an SMS comes when it is approved (EPFO booklet, Q27–28).', 'If the employer does not approve: give HR Shesh’s HR message; if nobody responds, complain on EPFiGMS (EPFO booklet, Q26).'],
          blanks: BLANKS, src: SRC.booklet, sure: 'verified' };
    case 'kyc-name': return fam
      ? { id: r.id, title: 'Name in the claim and in the bank passbook differ', where: 'Your EPFO regional office, through EPFiGMS', url: 'https://epfigms.gov.in/',
          steps: ['Mention the difference in the EPFiGMS complaint and ask what EPFO needs to accept it.', `Or ask ${HELPLINES}.`], src: SRC.epfigms, sure: 'secondary' }
      : { id: r.id, title: 'Correct the name in EPFO records', where: 'UAN member portal → Manage → Modify Basic Details', url: MEMBER_PORTAL,
          steps: ['Log in with UAN, password and captcha.', 'Manage → Modify Basic Details.', 'Enter Aadhaar number, name and date of birth exactly as on Aadhaar. Save / Submit, then “Yes”.', 'Tell the employer to approve the name change request (EPFO booklet, Q42).'],
          blanks: BLANKS, src: SRC.booklet, sure: 'verified' };
    case 'file': return { id: r.id, title: 'File the complaint on EPFiGMS', where: 'epfigms.gov.in → Register Grievance', url: 'https://epfigms.gov.in/',
      steps: [fam ? 'Register Grievance. Choose the category that fits the claimant (if unsure which, ask 14470).' : 'Register Grievance → PF Member.',
        'Enter the UAN and captcha, check the details shown, and get the OTP. It goes to the mobile registered with that UAN.',
        'Choose the PF account, and paste Shesh’s message (below) as the complaint.',
        c.passbook && ['NOT_FOUND', 'PARTIAL', 'MATCH_SPLIT'].includes(c.passbook.verdict) ? 'Attach a photo of the passbook page (there is also an “Upload Grievance Document” menu on the home page).' : 'Attach nothing unless EPFO asks; the “Upload Grievance Document” menu is on the home page.',
        'Submit. The registration number comes by SMS and email. Then tell Shesh: “file kar diya, number …”.'],
      blanks: ['UAN of the member: ____________', fam ? 'Claimant’s mobile for OTP: the one EPFO has for this claim' : 'OTP: read aloud by the worker, here, in person'],
      paste: c.draft ? { label: 'Paste this as the complaint', text: c.draft } : null, src: SRC.epfigms, sure: 'secondary' };
    case 'remind': return { id: r.id, title: 'No useful answer? Send a reminder and call', where: 'epfigms.gov.in → Send Reminder / View Status', url: 'https://epfigms.gov.in/',
      steps: [`EPFO’s Citizens’ Charter sets 7 working days for a grievance. After that${r.due ? ` (from ${r.due})` : ''}, use “Send Reminder” with the registration number${c.regNo ? ` (${c.regNo})` : ''}.`, `Call ${HELPLINES}. Ask for the payment date, the account and IFSC used, and the UTR. Tell Shesh what they said: “14470 ne bola …”.`],
      src: SRC.charter, sure: 'verified' };
    case 'rti': return { id: r.id, title: 'Ask for the facts under RTI', where: 'rtionline.gov.in', url: 'https://rtionline.gov.in/',
      steps: ['Submit a request to EPFO (Employees’ Provident Fund Organisation) as the public authority; follow the screen.', 'Paste Shesh’s RTI text (below) and fill the name, UAN and address fields in person.', 'Pay the ₹10 fee online and keep the registration number. EPFO must reply within 30 days.'],
      // The diary quotes officials verbatim and may carry names, so this copy leaves it out; the full RTI stays in the case.
      paste: { label: 'Paste this as the RTI request (the diary of what officials said is in the full RTI in the case, not here)', text: rtiDraft({ ...c, diary: [] }) }, src: SRC.rti, sure: 'secondary' };
    case 'escalate': return { id: r.id, title: 'Escalate', where: 'pgportal.gov.in (CPGRAMS)', url: 'https://pgportal.gov.in/',
      steps: ['Lodge a grievance on CPGRAMS (EPFO’s charter lists it next to EPFiGMS).', 'Give the EPFiGMS number, the RTI reply if any, and Shesh’s case summary.'], src: SRC.charter, sure: 'verified' };
    case 'bank': return { id: r.id, title: 'Ask the bank where the UTR went', where: 'Your bank branch, then cms.rbi.org.in', url: SRC.rbi.url,
      steps: [`Show the branch the UTR ending …${String(c.utr || '').slice(-4)} and ask which account it was credited to, or why it was returned.`, 'If the bank does not resolve it in 30 days, complain to the RBI Ombudsman at cms.rbi.org.in.'], src: SRC.rbi, sure: 'secondary' };
    default: return null;
  }
}

/** The sheet for an open case: one block per step not yet done. Contains no names and no full UTR. */
export function caseSheet(c) {
  const rungs = buildLadder(c).filter(r => !r.done);
  const blocks = [PREFLIGHT, ...rungs.map(r => block(r, c)).filter(Boolean)];
  return { kind: 'case', id: c.id, title: `Helper sheet for case ${c.id}`, family: !!c.diagnosis?.familyClaim, safety: SAFETY, blocks,
    forWorker: 'मदद करने वाले के लिए पर्चा तैयार है: हर कदम पर किस पोर्टल पर क्या भरना है, और शेष का कौन-सा संदेश चिपकाना है। OTP आपके फ़ोन पर आएगा; उसे सिर्फ़ पास बैठे मददगार को बताइए।' };
}

// ---------- nominees: Shesh helps decide WHO and WHAT SHARE by voice; the helper types it into e-nomination ----------
const REL = [
  { k: 'wife', hi: 'पत्नी', en: 'Wife', fam: 'yes', rx: /wife|patni|पत्नी|biwi|बीवी|gharwali|घरवाली|భార్య/i },
  { k: 'husband', hi: 'पति', en: 'Husband', fam: 'yes', rx: /husband|\bpati\b|पति(?!्)|gharwala|घरवाला|భర్త/i },
  { k: 'daughter', hi: 'बेटी', en: 'Daughter', fam: 'yes', rx: /daughter|\bbeti|betiy|बेटी|बेटियाँ|बेटियां|ladki|लड़की|लड़कियाँ|putri|पुत्री|కూతుర|కూతుళ్|కుమార్తె/i },
  { k: 'son', hi: 'बेटा', en: 'Son', fam: 'yes', rx: /\bsons?\b|\bbet[ae]\b|बेटा|बेटे|ladk[ae]\b|लड़का|लड़के|putra|पुत्र|కొడుకు|కొడుకుల|కుమారుడ/i },
  { k: 'child', hi: 'बच्चा', en: 'Child', fam: 'yes', rx: /child|children|kids?\b|bachch?[ae]|baccha|bache|बच्चा|बच्चे|बच्चों|పిల్లల|పిల్లలు|బిడ్డ/i },
  { k: 'mother', hi: 'माँ', en: 'Mother', fam: 'parent', rx: /mother|\bmaa\b|\bma\b|mummy|mata|माँ|मां|माता|अम्मा|amma|అమ్మ|తల్లి/i },
  { k: 'father', hi: 'पिता', en: 'Father', fam: 'parent', rx: /father|papa|pita|पिता|पापा|बाबूजी|abba|నాన్న|తండ్రి/i },
  { k: 'brother', hi: 'भाई', en: 'Brother', fam: 'check', rx: /brother|bhai|भाई|అన్న|తమ్ముడు|సోదరుడు/i },
  { k: 'sister', hi: 'बहन', en: 'Sister', fam: 'check', rx: /sister|beh?en|bahan|बहन|అక్క|చెల్లి|సోదరి/i },
];
const NUM = { ek: 1, one: 1, 'एक': 1, do: 2, two: 2, 'दो': 2, teen: 3, three: 3, 'तीन': 3, char: 4, chaar: 4, four: 4, 'चार': 4, paanch: 5, panch: 5, five: 5, 'पाँच': 5, 'पांच': 5, chhe: 6, che: 6, six: 6, 'छह': 6, 'छः': 6, saat: 7, seven: 7, 'सात': 7,
  // Telugu (not native-reviewed): person-counting forms and plain numbers
  'ఒక': 1, 'ఒకటి': 1, 'ఒక్క': 1, 'ఇద్దరు': 2, 'రెండు': 2, 'ముగ్గురు': 3, 'మూడు': 3, 'నలుగురు': 4, 'నాలుగు': 4, 'ఐదుగురు': 5, 'ఐదు': 5, 'ఆరుగురు': 6, 'ఆరు': 6, 'ఏడుగురు': 7, 'ఏడు': 7 };
const toDigits = s => String(s).replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));

/** "patni aur do betiyan" → [{rel:'wife'}, {rel:'daughter'}, {rel:'daughter'}]. Returns [] when nothing is recognised. */
export function parseNominees(raw) {
  const people = [];
  for (const seg of toDigits(raw).split(/\s*(?:,|\band\b|\baur\b|और|तथा|&|\+|\/|మరియు|ఇంకా)\s*/i)) {
    // Every relation in the segment, left to right ("అమ్మ నాన్న", "maa papa"), without overlaps.
    const hits = [];
    for (const r of REL) { const m = seg.match(r.rx); if (m) hits.push({ r, i: m.index, end: m.index + m[0].length }); }
    hits.sort((a, b) => a.i - b.i);
    let last = -1;
    for (const { r, i, end } of hits) {
      if (i < last) continue; last = end;
      // The count comes right before the relation ("do betiyan", "2 sons", "ఇద్దరు పిల్లలు"); "beti 18 saal ki" is an age, not a count.
      const before = seg.slice(0, i).trim().split(/\s+/).filter(Boolean);
      const w = before[before.length - 1] || '';
      const n = /^\d$/.test(w) ? Number(w) : (NUM[w.toLowerCase()] || 1);
      for (let k = 0; k < n; k++) people.push({ rel: r.k, hi: r.hi, en: r.en, fam: r.fam });
    }
  }
  return people.slice(0, 12);
}
/** Equal shares that add up to exactly 100 (the portal needs a total of 100%). */
export function equalShares(n) {
  if (!n) return []; const base = Math.floor(100 / n), extra = 100 - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}
/** "50, 30, 20" → [50,30,20] when there is one number per nominee and they add up to 100; otherwise null. */
export function parseShares(raw, n) {
  const nums = (toDigits(raw).match(/\d{1,3}/g) || []).map(Number).filter(x => x > 0 && x <= 100);
  return nums.length === n && nums.reduce((a, b) => a + b, 0) === 100 ? nums : null;
}
/** Warnings about the plan, all from EPFO's booklet (family rule) or EPS rules (pension). */
export function nomineeNotes(plan) {
  const notes = [];
  const hasFamily = plan.people.some(p => p.fam === 'yes');
  const outside = plan.people.filter(p => p.fam === 'check');
  if (outside.length) notes.push({ hi: `${[...new Set(outside.map(p => p.hi))].join(', ')}: अगर आपकी शादी हुई है या बच्चे हैं, तो नॉमिनी परिवार से ही होना चाहिए, वरना नॉमिनेशन अमान्य होगा। पक्का न हो तो EPFO दफ़्तर से पूछिए।`,
    en: 'If the member has a family (spouse, children), a nominee outside the family makes the nomination INVALID (EPFO booklet). Brother/sister: check with the EPFO office.' });
  if (plan.people.some(p => p.fam === 'parent')) notes.push({ hi: 'माता-पिता परिवार में तभी गिने जाते हैं जब वे आप पर निर्भर हों।', en: 'Parents count as family when they are dependent on the member (EPF Scheme para 2(g)).' });
  if (plan.minor) notes.push({ hi: '18 साल से कम उम्र के हर नॉमिनी के लिए एक अभिभावक का नाम, रिश्ता और पता देना होगा।', en: 'For each nominee under 18, give a guardian’s name, relationship and address (EPFO booklet, step 7).' });
  if (hasFamily) notes.push({ hi: 'पेंशन इस बँटवारे से नहीं मिलती: वह EPS के नियम से पति या पत्नी को, और ज़्यादा से ज़्यादा दो बच्चों को 25 साल की उम्र तक मिलती है। यह बँटवारा PF और बीमा के लिए है।',
    en: 'Pension is not split by these shares: EPS pays the spouse, and children (maximum 2, up to age 25). The shares apply to the PF amount (and EDLI insurance).' });
  notes.push({ hi: 'शादी के बाद नया नॉमिनेशन ज़रूरी है; पुराना अमान्य हो जाता है। जब चाहें बदल सकते हैं, आख़िरी नॉमिनेशन ही मान्य होता है।', en: 'A nomination made before marriage becomes invalid on marriage. Members can re-file any number of times; only the latest is valid (EPFO booklet).' });
  return notes;
}

export function enominationSheet(plan = null) {
  const rows = plan?.people?.length ? plan.people.map((p, i) => ({ n: i + 1, rel: p.en, relHi: p.hi, share: plan.shares?.[i] ?? null })) : [];
  return { kind: 'enomination', title: 'Helper sheet: e-nomination (EPF Form 2)', safety: SAFETY, rows, minor: !!plan?.minor, notes: plan ? nomineeNotes(plan) : nomineeNotes({ people: [] }),
    blocks: [PREFLIGHT,
      { id: 'enom-ready', title: 'Have these ready', where: 'Before opening e-nomination', url: MEMBER_PORTAL,
        steps: ['The UAN is activated and linked with Aadhaar (step 1); e-sign needs the member’s own Aadhaar OTP.', 'Member’s profile photo (JPG, under 100 KB) and permanent/current address are updated (View → Profile).',
          'For EACH nominee, bring: Aadhaar number, name and date of birth as on Aadhaar, relationship, address, bank account number with IFSC, and a photo (JPG, under 100 KB).', 'For a nominee under 18: the guardian’s name, relationship and address.',
          'No computer? EPFO field offices file e-nomination online for members who visit (EDLI Manual 10.2.1.1).'], src: SRC.booklet, sure: 'verified' },
      { id: 'enom-steps', title: 'File the e-nomination', where: 'UAN member portal → Manage → E-nomination', url: MEMBER_PORTAL,
        steps: ['Log in with UAN, password and captcha. EPFO advises a desktop browser.', 'Manage → E-nomination. Check the details shown (name, date of birth, address, joining dates) and click “Proceed”.',
          'Click “Yes” to update the family declaration, then “Add family details” for each nominee (“Add Row” for more). Save family details.', 'Under “Nomination details”, enter each nominee’s share in %. The shares must add up to 100. Click “Save EPF nomination”.',
          'Click “e-sign”, enter the member’s Aadhaar Virtual ID (VID) to get an OTP on the Aadhaar-linked mobile, and enter the OTP. The worker reads the OTP out here, in person.', 'Done: the nomination is registered. Give a copy to the employer for their record.'],
        blanks: BLANKS, src: SRC.booklet, sure: 'verified' },
    ],
    forWorker: 'नॉमिनेशन का पर्चा तैयार है: हर नॉमिनी के लिए क्या-क्या लाना है, और पोर्टल पर कहाँ भरना है। आख़िर में आधार OTP आपके फ़ोन पर आएगा; उसे सिर्फ़ पास बैठे मददगार को बताइए।' };
}

// ---------- after a member dies: who claims, which forms, what the family can get ----------
export function deathClaimSheet() {
  return { kind: 'death', title: 'Helper sheet: claims after a PF member dies', safety: SAFETY,
    blocks: [
      { id: 'death-login', title: 'Before you start: whose phone gets the OTP', where: 'The claimant’s own mobile', url: MEMBER_PORTAL,
        steps: ['For an online death claim, the OTP goes to the claimant’s own Aadhaar-linked mobile (the nominee’s), not the late member’s (EPFO booklet, e-nomination).',
          'No e-nomination, or the claimant’s mobile is not linked with Aadhaar: use the composite claim form (paper) at the EPFO office, attested by the employer (EDLI Manual 4.1.1). To link a mobile with Aadhaar: an Aadhaar Service Centre (Q32).'],
        src: SRC.booklet, sure: 'verified' },
      { id: 'death-who', title: 'Who claims, and how', where: 'UAN member portal (nominee’s online claim) or the EPFO regional office', url: MEMBER_PORTAL,
        steps: ['The nominee, legal heir or dependant must approach EPFO; the money is not sent automatically (Citizens’ Charter).',
          'If the member had filed e-nomination, the nominee can file the claim online with an OTP on the nominee’s own Aadhaar-linked mobile (EPFO booklet). EPFO’s website links “Death Claim Filing” to the member portal.',
          'If there was no nomination, the insurance (EDLI) goes to the family members in equal shares, with exclusions such as adult sons and married daughters whose husbands are alive (EDLI Manual 5.4.3). Ask the EPFO office how the PF amount will be divided.'],
        src: SRC.charter, sure: 'verified' },
      { id: 'death-forms', title: 'The forms', where: 'Composite Claim Form (death cases)', url: SRC.edli.url,
        steps: ['One composite form covers Form 20 (PF), Form 10D (pension) and Form 5(IF) (insurance); tick what applies (EDLI Manual 4.1.1).',
          'The employer fills some fields (for example non-contributory service) and attests the form.', 'Large family: if there are more than five family members, their details go on a separate sheet attested by the employer (composite form, item 11).',
          'Insurance (EDLI) is paid only if the member died while in service: at least ₹2,50,000 and at most ₹7,00,000 (EPFO booklet).'],
        blanks: ['Name of the deceased member, UAN or PF number, date of death: filled in person from the family’s documents'], src: SRC.edli, sure: 'verified' },
      { id: 'death-pension', title: 'Family pension (EPS): what each person can get', where: 'Form 10D', url: SRC.booklet.url,
        steps: ['Widow/widower: 50% of the member’s pension, or ₹1,000 a month, whichever is higher.', 'Children: a maximum of 2 children up to age 25, each 25% of the widow pension or ₹250, whichever is higher.',
          'A disabled child: for life. Orphans (no parent): 75% of the widow pension or ₹750, maximum 2, up to age 25.', 'Nominee pension and dependent-parent pension exist when there is no family (EPFO booklet, EPS benefits).'],
        src: SRC.booklet, sure: 'verified' },
      { id: 'death-time', title: 'How long it should take, and what if the money does not come', where: 'EPFiGMS, or tell Shesh', url: 'https://epfigms.gov.in/',
        steps: ['EPFO’s Citizens’ Charter: Form 20 and Form 5(IF) claims, 3 working days (20 days under the scheme).', 'If the claim shows “Settled” but the money did not come, tell Shesh “settled hai par paisa nahi aaya”: Shesh then drafts the complaint for the claimant.',
          `Help: any EPFO office’s facilitation centre, or ${HELPLINES}.`], src: SRC.charter, sure: 'verified' },
    ],
    forWorker: 'डेथ क्लेम का पर्चा तैयार है: कौन क्लेम करे, कौन-से फ़ॉर्म, और परिवार को क्या-क्या मिल सकता है। इसे मददगार या EPFO दफ़्तर को दिखाइए।' };
}

/** Plain text for WhatsApp, download and print. */
export function sheetText(s) {
  const L = [s.title, '='.repeat(Math.min(60, s.title.length)), '',
    'FOR THE WORKER AND THE HELPER, BEFORE YOU START', ...s.safety.map(x => `• ${x.en}\n  ${x.hi}`), ''];
  if (s.rows?.length) {
    L.push('NOMINEES (decided with Shesh by voice; type them in “Add family details”)');
    for (const r of s.rows) L.push(`${r.n}. ${r.rel} (${r.relHi})${r.share != null ? `: ${r.share}%` : ': share ____ %'}   Aadhaar no., name and DOB as on Aadhaar, address, bank a/c + IFSC, photo: bring in person`);
    if (!s.rows.some(r => r.share != null)) L.push('Shares: decide together; they must add up to 100%.');
    L.push('');
  }
  if (s.notes?.length) { L.push('RULES TO KNOW'); for (const n of s.notes) L.push(`• ${n.en}\n  ${n.hi}`); L.push(''); }
  s.blocks.forEach((b, i) => {
    L.push(`STEP ${i + 1}. ${b.title}`, `Where: ${b.where}${b.url ? `  (${b.url})` : ''}`);
    b.steps.forEach((t, j) => L.push(`  ${j + 1}) ${t}`));
    if (b.blanks?.length) L.push('  Fill in person, never written here:', ...b.blanks.map(t => `   - ${t}`));
    if (b.paste) L.push(`  ${b.paste.label}:`, '  ----------', ...b.paste.text.split('\n').map(t => `  ${t}`), '  ----------');
    L.push(`  Source: ${b.src.label}${b.sure === 'secondary' ? ' (menu labels not in an EPFO document: follow the screen)' : ''}`, '');
  });
  L.push('Made by Shesh. Shesh adds no UAN, Aadhaar, password, OTP or names; text the worker typed or dictated into the complaint is included as they said it. Fictional demo: not an EPFO app.');
  return L.join('\n');
}
