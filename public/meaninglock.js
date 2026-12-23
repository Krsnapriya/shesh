/* MeaningLock: pure, dependency-free, auditable state machine.
 * This engine evaluates user reports; it never verifies a payment or government record.
 * All response statements are authored frames (not unconstrained model output).
 */
import { DEMO_DATE, DEMO_EVIDENCE, rupees, spokenDate } from './fixture.js';
import { HI_0_99 } from './speech-text.js';
import { claimStatusSaid, withdrawalSaid, evidenceSaid, elapsedDays, claimCue, receivedCue, correctionLead, setFact } from './context.js';
export const PHASES = Object.freeze({WELCOME:'welcome',EVIDENCE:'evidence',EVIDENCE_EDIT:'evidence_edit',PROBLEM:'problem',PROBLEM_CONFIRM:'problem_confirm',SOURCE:'source',AMOUNT:'amount',FULL_CONFIRM:'full_confirm',CONSENT:'consent',REVIEW:'review',SUMMARY:'summary'});
const has = (s, re)=>re.test(String(s||'').normalize('NFKC'));
const norm = s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[।!?.,:;]+/g,' ').replace(/\s+/g,' ').trim();
const yes = s=>has(norm(s),/(?:^|\s)(?:haan|han|ha|yes|yeah|yep|ji|जी|हाँ|हां|सही|ठीक|theek|bilkul|बिल्कुल|అవును|అవునండి|ఔను|సరే|సరేనండి|అవ్)(?:\s|$)/i);
const no = s=>has(norm(s),/(?:^|\s)(?:nahi|nahin|nhi|nai|no|nope|नहीं|नही|गलत|లేదు|లేదండి|కాదు|కాదండి|వద్దు|వద్దండి|తప్పు)(?:\s|$)/i);
const unsure=s=>has(norm(s),/pata\s*nahi|dont\s*know|don't\s*know|not\s*sure|unsure|पता\s*नहीं|समझ\s*नहीं|unknown|maloom\s*nahi|తెలియదు|తెలీదు|తెలియట్లేదు|గుర్తు\s*లేదు/i);
const salary=s=>has(norm(s),/salary|वेतन|सैलरी|tankhwa|तनख्वाह|wages|జీతం|జీతము|శాలరీ|సాలరీ/i);
const pf=s=>has(norm(s),/(?:^|\s)(?:pf|epfo|provident)(?:\s|$)|पीएफ|ईपीएफओ|పీఎఫ్|పిఎఫ్|ఈపీఎఫ్ఓ/i);
const payment=s=>has(norm(s),/payment|deposit|credit|पेमेंट|भुगतान|पैसा|पैसे|आया|aaya|aayi|aaya\s*tha|డబ్బు|పైసలు|పేమెంట్|అమౌంట్|వచ్చింది|వచ్చాయి/i);
const observed=s=>observedEnglish(s)||has(norm(s),/(payment|पेमेंट|credit|deposit|पैसा|पैसे).{0,35}(aaya|aayi|आया|आई|आये|मिला|received|credited|receive\s*(?:kar|ho)\s*(?:liya|liye|gaya|gaye|gayi))|(?:aaya|आया).{0,25}(payment|पेमेंट|credit|पैसा)|(డబ్బు|పైసలు|పేమెంట్|అమౌంట్|క్రెడిట్).{0,35}(వచ్చింది|వచ్చాయి|వచ్చాయ్|పడింది|పడ్డాయి|జమ\s*అయ్యింది|జమ\s*అయింది|క్రెడిట్\s*అయింది|క్రెడిట్\s*అయ్యింది)/i);
const neverReceived=s=>negEnglish(s)||has(norm(s),/(paisa|paise|payment|pement|paymnt|pf|पीएफ|पैसे|पैसा|पेमेंट|amount|रकम|rakam|kuch|कुछ|credit).{0,40}(nahi|nahin|nhi|nai|नहीं|नही).{0,12}(aaya|aya|आया|आए|aaye|mila|मिला|dikha|dikhe|दिखा|दिखे|pahuncha|pahucha|पहुँचा|पहुंचा|credit|hua|हुआ)|(?:nahi|nai|नहीं).{0,14}(paisa|paise|payment|pement|पैसा|पैसे)|(paisa|paise|payment|rakam|रकम|पैसा|पैसे|amount).{0,40}(aaya|aayi|aai|pahunch[a-z]*|पहुँच\S*|पहुंच\S*|आया|आई|mila|mili|मिला|मिली)\s+(?:hi|ही)\s+(?:nahi|nahin|नहीं)/i)
  // Romanised Telugu and Kannada (not native-reviewed): "dabbulu raledu", "account lo ledu", "ಹಣ ಬಂದಿಲ್ಲ".
  ||has(norm(s),/(dabbu|dabbulu|amount|paisa|money|credit|payment|account|pf).{0,40}\b(raledu|raaledu|ledu|padaledu|kaledu|jama\s*kaledu)\b|(ಹಣ|ದುಡ್ಡು|ಪೇಮೆಂಟ್|ಅಮೌಂಟ್|ಖಾತೆ|ಅಕೌಂಟ್).{0,30}(ಬಂದಿಲ್ಲ|ಬರಲಿಲ್ಲ|ಆಗಿಲ್ಲ|ಇಲ್ಲ)/i)
  // Hindi often puts the negation AFTER the verb: "पैसा आया नहीं", "paise aaye hi nahi", "paisa mila nahi".
  ||has(norm(s),/(paisa|paise|payment|पैसे|पैसा|पेमेंट|amount|रकम|rakam|kuch|कुछ).{0,40}(aaya|aya|aaye|aayi|आया|आए|आये|आई|mila|mile|मिला|मिले|dikha|dikhe|दिखा|दिखे|pahuncha|पहुँचा|पहुंचा|credit)\s*(?:hi\s*|ही\s*)?(?:abhi\s*tak\s*|अभी\s*तक\s*)?(nahi|nahin|nhi|नहीं|नही)(?:\s|$)/i)
  // Telugu (not native-reviewed): the negation is fused into the verb: రాలేదు (didn't come), పడలేదు, జమ కాలేదు, అందలేదు.
  ||has(norm(s),/(డబ్బు|పైసలు|పేమెంట్|అమౌంట్|క్రెడిట్|ఏమీ|ఏం|ఏ\s*పేమెంట్|ఇంకా|ఇప్పటి\s*వరకు).{0,40}(రాలేదు|రాలే|పడలేదు|జమ\s*కాలేదు|క్రెడిట్\s*కాలేదు|అందలేదు|రావడం\s*లేదు)/i);
// Ellipsis: in answer to "tell me about your PF money", "mila nahi" / "abhi tak nahi aaya" has no subject because the
// subject is the question's. Only used in the PROBLEM phases, where the open question is about the PF money.
const bareNotArrived=s=>has(norm(s),/\b(?:mila|mile|mili|aaya|aaye|aya|aye|pahuncha|credit\s*hua|hua)\s*(?:hi\s*)?(?:abhi\s*tak\s*)?(?:nahi|nahin|nhi|nai)\b|\b(?:nahi|nahin|nhi|nai)\s+(?:mila|mile|aaya|aaye|aya|pahuncha)\b|(?:मिला|आया|आए|आये)\s*(?:ही\s*)?(?:नहीं|नही)|(?:नहीं|नही)\s*(?:मिला|आया|आए)|\bnothing\s+(?:came|in\s+(?:my\s+)?(?:the\s+)?account)|\bstill\s+nothing\b/i);
// A question about a word is not an answer: "reference number kya hota hai?", "what is a UTR?", "complaint ka matlab?".
const isQuestion=s=>/\?\s*$/.test(String(s||'').trim())||has(norm(s),/\bkya\s+(?:hota|hoti|hai|hain)\b|\bmatlab\b|\bmeaning\b|\bwhat\s+(?:is|are|does)\b|\bwhat'?s\b|(?:^|\s)क्या\s+(?:है|हैं|होता|होती)(?:\s|$)|\bkaun\s*sa\b|\bkyon\b|\bkyun\b|\bwhy\b|\bhow\b|\bkaise\b|क्या\s+होता|मतलब|क्यों|కి\s*అర్థం|అంటే\s*ఏమిటి|ఏమిటి/i);
// "mat banao", "ruko, abhi nahi", "don't", "pehle ... pooch": a refusal or a hold, even after a "haan".
const refuse=s=>has(norm(s),/\b(?:mat|na)\s+(?:banao|banaiye|banana|karo|bhejo)\b|मत\s*(?:बनाओ|बनाइए|करो)|\babhi\s+(?:nahi|nahin|mat)\b(?!\s*(?:aaya|aaye|aya|mila|mile|hua|pahuncha))|अभी\s*नहीं(?!\s*(?:आया|आए|मिला))|\bdon'?t\b|\bdo\s+not\b|\bnot\s+now\b|\blater\b|\bbaad\s+mein\b|बाद\s*में|\bpehle\b.{0,30}\b(?:pooch|puchh|dekh|baat)|వద్దు|ఇప్పుడు\s*కాదు|ಬೇಡ/i);
// English (mentors, English-speaking workers): "did not get any money", "money not credited", "still waiting for my PF".
const negEnglish=s=>has(norm(s),/\b(?:did\s*not|didn'?t|have\s*not|haven'?t|has\s*not|hasn'?t|not|never|yet\s*to)\s+(?:yet\s+|even\s+|been\s+)?(?:get|got|gotten|receive|received|come|came|reach|reached|arrive|arrived|credited|deposited|see|seen|show|shown|showing)\b|\b(?:money|payment|amount|pf|fund|funds|settlement|credit)\b.{0,30}\b(?:not|never)\s+(?:yet\s+)?(?:been\s+)?(?:come|came|received|credited|reached|arrived|deposited|showing|shown|visible)\b|\bno\s+(?:money|payment|credit|amount|deposit)\b|\bstill\s+waiting\b|\bwaiting\s+for\s+(?:my\s+)?(?:pf|money|payment|amount|fund|settlement)\b|\bnothing\s+(?:came|has\s+come|arrived|was\s+credited|credited)\b/i);
const observedEnglish=s=>!negEnglish(s)&&has(norm(s),/\b(?:got|received|came|arrived|credited|deposited|saw)\b.{0,25}\b(?:payment|money|amount|credit|deposit|transfer)\b|\b(?:payment|money|amount|credit|deposit|transfer)\b.{0,25}\b(?:came|arrived|credited|deposited|received|showed\s+up|appeared)\b/i);
// "kal aa gaya" / "it came" with no money word, and NOT directly negated ("nahi aaya", "not received").
const arrivedBare=s=>{const t=norm(s);
 return /(aa\s*gay[aei]|aa\s*gaye|aa\s*gya|\baaya\b|\baaye\b|\baayi\b|mil\s*gay[aei]|\bcame\b|\barrived\b|\breceived\b|आ\s*गय[ाीे]|आ\s*गए|आया|मिल\s*गय|వచ్చింది|వచ్చాయి)/i.test(t)
  &&!/(nahi|nahin|nhi|not|never|didn'?t|नहीं|नही)\s+(aa|aaya|aaye|aayi|mil|mila|came|arrived|received|आ|आया|आए|मिल|मिला)/i.test(t)
  &&!/(aaya|aaye|aayi|aa\s*gaya|mila|आया|मिला)\s+(nahi|nahin|नहीं)/i.test(t)&&!/రాలేదు|not\s+yet|abhi\s+tak/i.test(t);};
// "it is not that I did not get it" / "aisa nahi ki paisa nahi aaya": two negations cancel. Never guess: ask.
const doubleNeg=s=>{const t=norm(s);return /\b(?:it\s*is\s*not|it'?s\s*not|not\s*that|not\s*true\s*that)\b.{0,40}\b(?:not|didn'?t|never|no)\b/i.test(t)||/(aisa|ऐसा)\s*(nahi|नहीं)\s*(hai\s*)?(ki|कि).{0,40}(nahi|नहीं)/i.test(t);};
const correction=s=>has(norm(s),/ruko|रुको|(?:^|\s)wait(?!\s*(?:kar|karna|karte|karta|kiya|for|ing))(?:\s|$)|actually|सुनो|correction|नहीं नहीं|nahi nahi|ek minute|एक मिनट|ఆగండి|ఆగు|ఒక్క\s*నిమిషం/i);
// Only explicit stop commands. "Complaint बंद हो गई" (complaint closed) is NOT a command to stop.
const isStop=s=>has(norm(s),/\bband\s*kar(o|do|dijiye)\b|बंद\s*कर(ो|\s*दो|\s*दीजिए)|^\s*(stop|ruko\s+mat\s+bolo|chup)\b|रोक\s*दो|\bcancel\b|(?:^|\s)(?:ఆపు|ఆపండి|ఆపేయి|ఆపేయండి)(?:\s|$)/i);
// Latin command words are whole-word only: "already" must not read as "read", nor "credited" as "edit".
const repeat=s=>has(norm(s),/\b(dobara|repeat|phir\s*sunao)\b|दुबारा|दोबारा|फिर\s*सुनाओ|మళ్ళీ\s*చెప్ప|మళ్లీ\s*చెప్ప/i);
const english=s=>has(norm(s),/\b(english|inglish|angrezi)\b|अंग्रेज़ी|अंग्रेजी|ఇంగ్లీష్|ఇంగ్లిష్/i);
const hindi=s=>has(norm(s),/\bhindi\b|हिंदी|हिन्दी/i);
const short=s=>has(norm(s),/\b(short|chhota)\b|छोटा|संक्षिप्त|कम\s*शब्द|చిన్నగా|క్లుప్తంగా|తగ్గించు/i);
const edit=s=>has(norm(s),/\b(badlo|edit|change\s*(karo|kar\s*do|it))\b|बदलो|सुधार|बदल\s*(दो|दीजिए)|మార్చు|మార్చండి/i);
const makeDraft=s=>has(norm(s),/message|मेसज|मैसेज|draft|संदेश|शिकायत|complaint|reference|रेफरेंस|utr|बनाओ|banao|మెసేజ్|మెసెజ్|ఫిర్యాదు|కంప్లైంట్|తయారు\s*చేయ/i);
const makeDraftNow=s=>has(norm(s),/\b(?:bana|banao|bana\s*do|banaiye|make\s*it|go\s*ahead)\b|बना\s*दो|बनाओ|బనాయించు|తయారు\s*చేయండి/i)&&!has(norm(s),/\b(?:mat|na|don'?t)\s+\S*\s*(?:bana|make)|मत\s*बना/i);
const copy=s=>has(norm(s),/\bcopy\b|कॉपी/i);
const readout=s=>has(norm(s),/\b(sunao|padho|read\s*(it|out|aloud)?)\b|सुनाओ|पढ़ो|వినిపించు|వినిపించండి|చదివి\s*విని|చదవండి/i);
// One amount from a clause: a 4–7 digit number, a ₹ figure, or spoken words ("das hazaar", "2 lakh").
const clauseAmount=t=>{
 const cleaned=String(t||'').replace(/(\d)\s+(?=\d{3}(?!\d))/g,'$1');
 const found=cleaned.match(/(?:₹|rs\.?\s*)?\b(\d{4,7})\b/i)||cleaned.match(/₹\s*(\d{1,7})/);
 return found?Number(found[1]):spokenAmount(cleaned);
};
// Takes the RAW utterance (commas and dots matter): "1.2 lakh" = 1,20,000; "1,20,000" and "120,000" = 1,20,000;
// "48500 nahi 45800" / "45800, not 48500" = 45,800 (the negated figure is dropped). Two different figures left over
// ("48500 milne the par 45000 aaye") = null, so Shesh asks again instead of picking one.
const MULT_RX='(lakhs?|lac|लाख|crores?|करोड़|k|thousand|hazaa?r|hajar|हज़ार|हजार)';
const MULT_OF=w=>/^(lakhs?|lac|लाख)$/i.test(w)?1e5:/^(crores?|करोड़)$/i.test(w)?1e7:1e3;
// The claim amount only from a document the worker showed; never a default.
const claimOf=s=>{const n=Number(s?.document?.amount);if(Number.isFinite(n)&&n>0)return n;const f=Number(s?.facts?.claimAmount?.value);return Number.isFinite(f)&&f>0?f:null;};
// True when the claim amount is only the worker's own figure (no document): replies and the draft say so.
const claimTold=s=>!(Number(s?.document?.amount)>0)&&Number(s?.facts?.claimAmount?.value)>0;
const amounts=s=>{
 const devanagari='०१२३४५६७८९';
 let t=String(s||'').normalize('NFKC').replace(/[०-९]/g,ch=>String(devanagari.indexOf(ch)));
 t=t.replace(new RegExp('(\\d+\\.\\d+)\\s*'+MULT_RX,'gi'),(m,n,w)=>String(Math.round(parseFloat(n)*MULT_OF(w))));
 t=t.replace(/\d{1,3}(?:,\d{2,3})+(?!\d)/g,m=>m.replace(/,/g,''));
 t=t.replace(/(\d+)\.\d+/g,'$1');
 // Split into clauses. "nahi"/"no"/"sorry"/"i mean" cancel the figure BEFORE them; "not" cancels the figure AFTER it.
 const parts=t.split(/(\bnot\b|\bnahi\b|\bnahin\b|\bnhi\b|नहीं|\bno\b|\bsorry\b|\bi mean\b|\bmatlab\b|\bbalki\b|बल्कि|\bpar\b|\bbut\b|\blekin\b|लेकिन|\bपर\b|[,;।])/i);
 if(parts.length===1)return clauseAmount(t);
 const segs=[];let negNext=false;
 for(let i=0;i<parts.length;i+=2){
  const v=clauseAmount(parts[i]);const marker=(parts[i+1]||'').toLowerCase().trim();
  const negBefore=/^(nahi|nahin|nhi|नहीं|no|sorry|i mean|matlab|balki|बल्कि)$/.test(marker);
  if(v!==null)segs.push({v,neg:negNext||negBefore});else if(negBefore&&segs.length)segs[segs.length-1].neg=true;
  if(v!==null||marker)negNext=marker==='not';
 }
 if(!segs.length)return null;
 const kept=[...new Set(segs.filter(x=>!x.neg).map(x=>x.v))];
 return kept.length===1?kept[0]:null;
};
// Spoken amounts: "das hazaar", "दस हज़ार", "10 हज़ार", "sadhe das hazaar", "ek lakh bees hazaar".
const ROMAN_NUM={ek:1,do:2,teen:3,tin:3,char:4,chaar:4,paanch:5,panch:5,chhe:6,chhah:6,che:6,saat:7,sat:7,aath:8,ath:8,nau:9,das:10,dus:10,gyarah:11,barah:12,terah:13,chaudah:14,pandrah:15,solah:16,satrah:17,atharah:18,unnis:19,bees:20,bis:20,pachchis:25,pachis:25,tees:30,tis:30,chalis:40,chaalis:40,pachas:50,pachaas:50,saath:60,sath:60,sattar:70,assi:80,nabbe:90};
const DEV_NUM=Object.fromEntries(HI_0_99.map((w,i)=>[w.normalize('NFKC'),i]));
// English and Telugu number words (Telugu not native-reviewed): "forty eight thousand five hundred", "నలభై ఎనిమిది వేల ఐదు వందలు".
const EN_NUM={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fourty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const TE_NUM=Object.fromEntries(Object.entries({'ఒకటి':1,'ఒక':1,'రెండు':2,'మూడు':3,'నాలుగు':4,'ఐదు':5,'అయిదు':5,'ఆరు':6,'ఏడు':7,'ఎనిమిది':8,'తొమ్మిది':9,'పది':10,'పదకొండు':11,'పన్నెండు':12,'పదమూడు':13,'పద్నాలుగు':14,'పదిహేను':15,'పదహారు':16,'పదిహేడు':17,'పద్దెనిమిది':18,'పందొమ్మిది':19,'ఇరవై':20,'ముప్పై':30,'నలభై':40,'యాభై':50,'అరవై':60,'డెబ్బై':70,'ఎనభై':80,'తొంభై':90}).map(([k,v])=>[k.normalize('NFKC'),v]));
const MULT={sau:100,'सौ':100,hundred:100,hundreds:100,hazaar:1000,hazar:1000,hajar:1000,thousand:1000,thousands:1000,'हज़ार':1000,'हजार':1000,k:1000,lakh:100000,lakhs:100000,lac:100000,'लाख':100000,...Object.fromEntries(Object.entries({'వంద':100,'వందలు':100,'వందల':100,'నూరు':100,'వెయ్యి':1000,'వేలు':1000,'వేల':1000,'లక్ష':100000,'లక్షలు':100000,'లక్షల':100000}).map(([k,v])=>[k.normalize('NFKC'),v]))};
// Indian numeral idioms: dedh 1.5, dhai 2.5, sava N = N+¼, paune N = N−¼, saadhe N = N+½.
// "paune pachaas hazaar" = 49,750 · "sava lakh" = 1,25,000 · "dedh lakh" = 1,50,000 · "saadhe das hazaar" = 10,500.
const FRACTION_WORDS={dedh:1.5,'डेढ़':1.5,'डेढ':1.5,dhai:2.5,dhaai:2.5,adhai:2.5,'ढाई':2.5,'अढ़ाई':2.5};
const MODIFIERS={sava:0.25,savaa:0.25,'सवा':0.25,paune:-0.25,pone:-0.25,paun:-0.25,'पौने':-0.25,sadhe:0.5,saadhe:0.5,sade:0.5,'साढ़े':0.5,'साढे':0.5};
function spokenAmount(text){
 const words=String(text).normalize('NFKC').toLowerCase().replace(/[₹,.।]/g,' ').replace(/(\d)(k)\b/g,'$1 $2').split(/\s+/).filter(Boolean);
 let total=0,current=0,seen=false,mod=0;
 for(const raw of words){
  const w=raw.normalize('NFKC');
  if(MODIFIERS[w]!==undefined){mod=MODIFIERS[w];continue;}
  if(FRACTION_WORDS[w]!==undefined){current+=FRACTION_WORDS[w];seen=true;continue;}
  const n=/^\d+$/.test(w)?Number(w):(ROMAN_NUM[w]??DEV_NUM[w]??EN_NUM[w]??TE_NUM[w]);
  if(n!==undefined){current+=n;seen=true;continue;}
  const m=MULT[w];
  if(m){
   // "sava lakh" / "paune hazaar": a modifier with no number means one unit
   if(!seen&&mod){current=1;seen=true;}
   if(!seen)continue;
   const base=(current||1)+mod;mod=0;
   if(m===100)current=base*100;else{total+=base*m;current=0;}
   continue;
  }
 }
 if(mod&&current)current+=mod;
 const value=Math.round(total+current);
 return seen&&value>=100?value:null;
}
export function classifyUtterance(input,phase,state=null){
 const s=norm(input);
 // Distinguish a bare no from a statement that the deposit was salary.
 if(!s)return {kind:'empty'};
 if(doubleNeg(s))return {kind:'unrecognized'};
 // Spoken commands are short. A long story that happens to contain "read" or "copy" is not a command.
 const commandLike=phase===PHASES.REVIEW||s.split(' ').length<=8;
 if(isStop(s)&&commandLike)return {kind:'stop'};
 if(commandLike){
  if(repeat(s))return {kind:'repeat'};
  if(copy(s))return {kind:'copy'};
  if(english(s))return {kind:'english'};
  if(hindi(s))return {kind:'hindi'};
  if(short(s))return {kind:'short'};
  if(readout(s))return {kind:'readout'};
 }
 if(phase===PHASES.REVIEW&&makeDraft(s))return {kind:'edit_draft'};
 if(phase===PHASES.REVIEW&&edit(s))return {kind:'edit_draft'};
 if(phase===PHASES.EVIDENCE_EDIT){const amount=amounts(input);return {kind:'evidence_edit',amount};}
 // A question is answered, never taken as an answer: "reference number kya hota hai?" is not consent.
 const content=neverReceived(s)||observed(s)||arrivedBare(s);
 if(isQuestion(input)&&!content&&!unsure(s)&&phase!==PHASES.WELCOME&&phase!==PHASES.PROBLEM)return {kind:'question'};
 // A claim amount is not an amount received. "Maine 40,000 nikale the" while Shesh asks how much came.
 if(phase===PHASES.AMOUNT||phase===PHASES.CONSENT||phase===PHASES.FULL_CONFIRM){
   const a=amounts(input);
   if(a!==null&&a>0&&claimCue(s)&&!receivedCue(s.replace(/\bnikal\w*|निकाल\S*/g,'')))return {kind:'claim_amount',amount:a};
   // "nahi, 45,000 the" right after a claim amount corrects that claim amount, not the money received.
   if(a!==null&&a>0&&state?.lastSlot==='claimAmount'&&correctionLead(s)&&!receivedCue(s))return {kind:'claim_amount',amount:a,correction:true};
 }
 // At "the money did not come, right?", restating it ("nahi aaya", "haan, paisa nahi aaya") confirms it.
 if(phase===PHASES.PROBLEM_CONFIRM&&(neverReceived(s)||bareNotArrived(s))&&!observed(s)&&!unsure(s)&&!correction(s))return {kind:'yes',restated:true};
 // At the draft offer, a sentence about the money or a keyword ("reference number mere paas hai") is neither yes nor no.
 if(phase===PHASES.CONSENT&&!makeDraftNow(s)&&!yes(s)&&(neverReceived(s)||bareNotArrived(s)||observed(s)||(makeDraft(s)&&!refuse(s))))return {kind:'statement'};
 if(phase===PHASES.CONSENT&&!makeDraftNow(s)&&yes(s)&&(neverReceived(s)||bareNotArrived(s)))return {kind:'statement'};
 // "haan ruko, abhi mat banao": the refusal outranks the "haan".
 if(phase===PHASES.CONSENT&&refuse(s)&&!makeDraftNow(s))return {kind:'no'};
 // "haan, paisa aa gaya" to "the money did not come, right?": the content outranks the "haan".
 if(phase===PHASES.PROBLEM_CONFIRM&&(observed(s)||(arrivedBare(s)&&(payment(s)||/\b(?:paisa|paise|money|dabbu|dabbulu|pf)\b/i.test(s))))&&!neverReceived(s)&&!unsure(s))return {kind:'payment_observed',unknownOrigin:!salary(s)&&!pf(s)};
 // "nahi nahi, kal aa gaya actually": a correction that says the money DID come is never read as "no payment".
 if((phase===PHASES.EVIDENCE||phase===PHASES.PROBLEM||phase===PHASES.PROBLEM_CONFIRM||phase===PHASES.SOURCE)&&arrivedBare(s)&&(correction(s)||/^(?:nahi|nahin|no|नहीं|नही)\b/i.test(s))&&!neverReceived(s)&&!unsure(s))return {kind:'payment_observed',unknownOrigin:true};
 if(phase===PHASES.EVIDENCE||phase===PHASES.PROBLEM_CONFIRM||phase===PHASES.CONSENT){
   if(yes(s)&&!no(s))return {kind:'yes'};
   if(no(s)&&!yes(s)&&!salary(s))return {kind:'no'};
 }
 if(phase===PHASES.AMOUNT){const amount=amounts(input);if(amount!==null)return {kind:'amount',amount};if(unsure(s))return {kind:'unknown'};const notAll=has(norm(s),/\b(?:not|nahi|nahin|nhi|na|never|only|bas|sirf)\b|नहीं|सिर्फ़|सिर्फ|केवल|కాదు|లేదు|రాలేదు|మాత్రమే/);if(!notAll&&has(norm(s),/poora|pura|poore|pure|purey|पूरा|पूरे|पूरी|full|entire|\ball\b|everything|whole|sab|सारा|सारे|పూర్తి|మొత్తం|అంతా/))return {kind:'amount',amount:-1};}
 // A mid-sentence correction outranks a trailing 'pata nahi' even during SOURCE questioning.
 if(correction(s)&&observed(s))return {kind:'payment_observed',unknownOrigin:true};
 if(correction(s)&&salary(s)&&!unsure(s))return {kind:'correct_origin',origin:'salary'};
 if(correction(s)&&pf(s)&&!unsure(s)&&!neverReceived(s))return {kind:'correct_origin',origin:'pf'};
 if(correction(s)&&neverReceived(s))return {kind:'correct_nonreceipt'};
 if(phase===PHASES.SOURCE){
   if(unsure(s))return {kind:'unknown'};
   if(salary(s))return {kind:'salary'};
   if(pf(s)&&(yes(s)||has(s,/tha|थी|था|credit|आया|mila|पेमेंट|\bwas\b|\bit'?s\b|\bmoney\b|\bpayment\b/)))return {kind:'pf'};
   // The bare answer to "PF, salary, or don't know?" (Latin or Devanagari only; Telugu keeps the model read-back).
   if(/^(?:pf|epfo|पीएफ|ईपीएफओ)(?:\s+(?:ka|का|wala|वाला))?$/i.test(s))return {kind:'pf'};
   if(neverReceived(s)||/(koi|कोई|kuch|कुछ)\s*(bhi\s*|भी\s*)?(payment|पेमेंट|paisa|पैसा|credit)?\s*(nahi|नहीं)/i.test(s))return {kind:'nonreceipt'};
   if((no(s)&&!salary(s))||s==='nahi')return {kind:'ambiguous_no'};
 }
 if(correction(s)&&observed(s))return {kind:'payment_observed',unknownOrigin:!salary(s)&&!pf(s)};
 if(observed(s)&&!neverReceived(s))return {kind:'payment_observed',unknownOrigin:!salary(s)&&!pf(s)};
 if(neverReceived(s))return {kind:'nonreceipt'};
 if(phase===PHASES.PROBLEM&&bareNotArrived(s)&&!observed(s)&&!unsure(s))return {kind:'nonreceipt'};
 if(phase===PHASES.PROBLEM&&payment(s))return {kind:'nonreceipt_unconfirmed'};
 if(makeDraft(s))return {kind:'draft_request'};
 if(yes(s)&&!no(s))return {kind:'yes'};
 if(no(s)&&!yes(s))return {kind:'no'};
 if(edit(s))return {kind:'edit'};
 return {kind:'unrecognized'};
}
// The facts a person volunteers (context.js), recorded with their turn. A bare amount right after "maine PF nikala"
// is the claim amount; corrections ("nahi, 45,000 the") replace the last claim amount and keep its history.
const FILLER=new Set(['ka','ke','ki','the','tha','thi','rupees','rupee','rupaye','rs','nahi','nahin','no','sorry','matlab','haan','ji','and','aur','का','के','की','थे','था','थी','रुपये','रुपए','नहीं','हाँ','जी','और']);
// "pachaas hazaar", "पचास हज़ार", "nahi, 45,000 the": nothing but a figure (and filler words).
function isBareAmount(input){const w=String(input||'').normalize('NFKC').toLowerCase().replace(/[।!?.:;,₹]+/g,' ').split(/\s+/).filter(Boolean);
 return w.length>0&&w.every(x=>/^\d+$/.test(x)||ROMAN_NUM[x]!==undefined||DEV_NUM[x]!==undefined||EN_NUM[x]!==undefined||TE_NUM[x]!==undefined||MULT[x]||MODIFIERS[x]!==undefined||FRACTION_WORDS[x]!==undefined||FILLER.has(x));}
function noteFacts(s,input,intent){
 const turn=s.receipts.length+1;const t=norm(input);
 const st=claimStatusSaid(input);if(st)setFact(s,'claimStatus',st,turn);
 if(withdrawalSaid(input))setFact(s,'withdrawal',true,turn);
 const ev=evidenceSaid(input);if(ev)setFact(s,'evidence',ev,turn);
 const d=elapsedDays(input);if(d)setFact(s,'elapsedDays',d,turn);
 if(intent.kind==='claim_amount'){setFact(s,'claimAmount',intent.amount,turn,intent.correction?'correction':'said');return;}
 if(s.phase===PHASES.AMOUNT||s.phase===PHASES.FULL_CONFIRM){   // there, a figure is the amount received, unless it is called the claim
   const a=amounts(input);if(a>0&&claimCue(t)&&!receivedCue(t.replace(/nikal\w*|निकाल\S*/g,'')))setFact(s,'claimAmount',a,turn);return;}
 let a=amounts(input);
 // "48,500 ka claim settled hai par paisa nahi aaya": the figure is in a clause of its own; drop the negated-receipt clause.
 if((a===null||a<=0)&&claimCue(input)){const v=[...new Set(String(input).split(/\bpar\b|\bbut\b|\blekin\b|लेकिन|\bkani\b|,(?!\d)|;/i).filter(c=>!neverReceived(c)&&!bareNotArrived(c)).map(c=>amounts(c)).filter(x=>x>0))];if(v.length===1)a=v[0];}
 if(a===null||a<=0)return;
 const bare=isBareAmount(input);
 if(claimCue(input)&&(!receivedCue(input.replace(/nikal\w*|निकाल\S*/gi,''))||neverReceived(t)||bareNotArrived(t)))setFact(s,'claimAmount',a,turn);
 else if(bare&&s.facts?.withdrawal&&!s.facts?.claimAmount&&s.phase===PHASES.PROBLEM)setFact(s,'claimAmount',a,turn);
 else if(bare&&s.lastSlot==='claimAmount'&&correctionLead(input))setFact(s,'claimAmount',a,turn,'correction');
}
const TERMS=[
 [/utr|reference|रेफरेंस|రెఫరెన్స్/i,'UTR या रेफरेंस नंबर बैंक का नंबर है, जिससे पता चलता है कि पैसा किस खाते में और कब भेजा गया।'],
 [/complaint|shikayat|शिकायत|message|मैसेज|grievance|ఫిర్యాదు/i,'शिकायत का संदेश एक लिखा हुआ संदेश है जिसे आप खुद EPFO को भेजते हैं। मैं कुछ भी नहीं भेजती।'],
 [/settle|सेटल|సెటిల్/i,'“Settled” का मतलब है कि EPFO ने भुगतान मंज़ूर किया। इससे यह पक्का नहीं होता कि पैसा खाते में आया।'],
];
function explainTerm(input){const hit=TERMS.find(([rx])=>rx.test(String(input||'')));return hit?hit[1]:'यह सवाल मैं ठीक से नहीं समझ पाई। मैंने कोई कदम नहीं उठाया।';}
function evt(state,type,value,source='citizen_voice',supersedes=null){
 const e={id:`e${state.events.length+1}`,type,value,source,at:state.sessionDate,supersedes};state.events.push(e);return e;
}
function receipt(state,action,reason,alternatives=[],blocked=[]){
 const r={id:`r${state.receipts.length+1}`,action,reason,alternatives,blocked,phase:state.phase,
 authorizedEvidenceIds:state.events.map(x=>x.id).concat(state.document?['doc-epfo-fiction-001']:[]),at:state.sessionDate};
 state.receipts.push(r);return r;
}
const result=(state,reply='',receiptInfo={action:'EXPLAIN',reason:'STATE_TRANSITION'})=>{
 const r=receipt(state,receiptInfo.action,receiptInfo.reason,receiptInfo.alternatives||[],receiptInfo.blocked||[]);
 return {state,reply,receipt:r,draft:state.draft,sourceCards:getCards(state)};
};
const attempts=(state,slot)=>{state.attempts[slot]=(state.attempts[slot]||0)+1;return state.attempts[slot];};
const draftConsentReply='क्या भुगतान की तारीख, राशि और UTR या रेफरेंस माँगने का संदेश तैयार करूँ?';
export function newSession(){
 return {sessionDate:DEMO_DATE,phase:PHASES.WELCOME,document:null,documentConfirmed:false,evidenceEdits:[],events:[],receipts:[],attempts:{},
   worker:{nonreceipt:'unknown',paymentObserved:'unknown',paymentDate:'unknown',origin:'unknown',amountReceived:'unknown',draftConsented:false},
   draft:null,draftLanguage:'hi',draftShort:false,lastReply:'',final:'none',welcomeSeen:false,unknowns:[],pending:null};
}
export function getCards(state){
 const cards=[];
 if(state.document){
   cards.push({id:'doc-status',tag:'Document says',label:'Claim status',value:state.document.status,sourceId:state.document.id});
   cards.push({id:'doc-amount',tag:'Document says',label:'Claimed amount',value:rupees(state.document.amount),sourceId:state.document.id});
   cards.push({id:'doc-settlement',tag:'Document says',label:'Settlement shown',value:spokenDate(state.document.settledDate),sourceId:state.document.id});
   cards.push({id:'doc-grievance',tag:'Document says',label:'Grievance',value:state.document.grievanceStatus,sourceId:state.document.id});
 }
 const w=state.worker;
 if(w.nonreceipt!=='unknown')cards.push({id:'worker-initial',tag:'You said',label:'Earlier report',value:w.nonreceipt==='yes'?'Money not identifiable in bank':'Payment seen',sourceId:state.events.find(e=>e.type==='nonreceipt')?.id||'citizen'});
 if(w.paymentObserved==='yes')cards.push({id:'worker-observed',tag:'You said',label:'Payment observed',value:spokenDate(w.paymentDate),sourceId:state.events.findLast(e=>e.type==='payment_observed')?.id||'citizen'});
 if(w.origin!=='unknown')cards.push({id:'worker-origin',tag:'You said',label:'Payment identified as',value:w.origin==='pf'?'PF (worker-reported)':'Salary (worker-reported)',sourceId:state.events.findLast(e=>e.type==='payment_origin')?.id||'citizen'});
 if(typeof w.amountReceived==='number')cards.push({id:'worker-credited',tag:'You said',label:'PF amount reported',value:rupees(w.amountReceived),sourceId:state.events.findLast(e=>e.type==='payment_amount')?.id||'citizen'});
 cards.push({id:'unknown-bank',tag:'Not known yet',label:'Independent bank verification',value:'Not available — Shesh cannot check bank records',sourceId:'unknown'});
 if(w.origin==='unknown')cards.push({id:'unknown-origin',tag:'Not known yet',label:'Observed payment source',value:'UNKNOWN',sourceId:'unknown'});
 else if(w.origin==='salary')cards.push({id:'unknown-pf',tag:'Not known yet',label:'PF credit status',value:'Not independently verified',sourceId:'unknown'});
 if(w.origin==='pf' && w.amountReceived==='unknown')cards.push({id:'unknown-amount',tag:'Not known yet',label:'PF amount received',value:'UNKNOWN',sourceId:'unknown'});
 return cards;
}
export function buildDraft(state,lang=state.draftLanguage){
 const d=state.document;const told=!d&&Number(state.facts?.claimAmount?.value)>0?Number(state.facts.claimAmount.value):null;const amount=d?rupees(d.amount):told?rupees(told):'राशि स्पष्ट नहीं';
 const part=typeof state.worker.amountReceived==='number' && (d||told) && state.worker.amountReceived<(d?d.amount:told);
 const settledSaid=state.facts?.claimStatus?.value==='settled';
 const source=state.worker.origin;
 // A nominee or family member claiming after the member's death: same request, about the late member's claim.
 const fam=!!state.familyClaim;
 const textHi=([
 fam?'विषय: स्वर्गीय PF सदस्य के डेथ क्लेम के भुगतान विवरण की पुष्टि का अनुरोध':'विषय: PF निकासी के भुगतान विवरण की पुष्टि का अनुरोध',
 '',
 fam?`मैं अपने स्वर्गीय परिवार-सदस्य (UAN: ____________) के PF का दावेदार/नॉमिनी हूँ। ${d?`डेथ क्लेम में ${amount} “Settled” दिखाया गया है${d?.settledDate?' ('+spokenDate(d.settledDate)+')':''}।`:'डेथ क्लेम “Settled” दिखाया गया है।'}`:
 d?`मेरे उपलब्ध क्लेम रिकॉर्ड में ${amount} की निकासी “Settled” दिखाई गई है${d?.settledDate?' ('+spokenDate(d.settledDate)+')':''}।`:told?`मैंने ${rupees(told)} की PF निकासी का क्लेम किया था${settledSaid?', जो “Settled” दिखाया गया है':''}। मैं इसके भुगतान के विवरण की पुष्टि चाहता/चाहती हूँ।`:'मैं अपने PF निकासी भुगतान के विवरण की पुष्टि चाहता/चाहती हूँ।',
 source==='salary'?'मेरे अनुसार हाल का एक बैंक क्रेडिट वेतन का था; PF भुगतान की पहचान अभी नहीं हुई है।':
 part?`मेरे अनुसार PF के रूप में ${rupees(state.worker.amountReceived)} प्राप्त हुए हैं, जबकि दावा ${amount} का दिख रहा है। शेष राशि स्पष्ट नहीं है।`:
 state.worker.paymentObserved==='yes'?'मैंने बैंक में एक भुगतान देखा है, लेकिन अभी पुष्टि नहीं कर पा रहा/रही कि वह PF का है।':'यह राशि अभी तक मेरे बैंक खाते में जमा नहीं दिखी है।',
 'कृपया भुगतान आरंभ करने की तारीख, दर्ज भुगतान राशि और UTR/ट्रांज़ैक्शन रेफरेंस उपलब्ध कराएँ, ताकि बैंक रिकॉर्ड से मिलान किया जा सके।',
 '', 'धन्यवाद।'
 ]).join('\n');
 const textEn=([
 fam?'Subject: Request to clarify the payment of a death claim (PF of a deceased member)':'Subject: Request to clarify PF withdrawal payment details','',
 fam?`I am the claimant/nominee for the PF of my late family member (UAN: ____________). ${d?`The death claim reports ${rupees(d.amount)} as “Settled”${d?.settledDate?' on '+d.settledDate:''}.`:'The death claim is shown as “Settled”.'}`:
 d?`My available claim record reports a withdrawal of ${rupees(d.amount)} as “Settled”${d?.settledDate?' on '+d.settledDate:''}.`:told?`I made a PF withdrawal claim of ${rupees(told)}${settledSaid?', which is shown as “Settled”':''}. I am requesting clarification of its payment details.`:'I am requesting clarification of my PF withdrawal payment details.',
 source==='salary'?'I believe a recent credit was salary, and I have not identified the PF credit.':
 part?`I report receiving ${rupees(state.worker.amountReceived)} as PF against a reported claim amount of ${amount}; the remainder is unclear.`:
 state.worker.paymentObserved==='yes'?'I observed a bank credit but cannot confirm whether it was my PF payment.':'This amount has not yet appeared in my bank account.',
 'Please provide the payment initiation date, recorded remitted amount and UTR/transaction reference so I can reconcile the bank entry.','', 'Thank you.'
 ]).join('\n');
 let value=lang==='en'?textEn:textHi;
 if(state.draftShort){const a=value.split('\n');value=[a[0],a[2],a[4]].filter(Boolean).join('\n\n');}
 return value;
}
export function startDemo(state){
 const s=structuredClone(state);s.document={...DEMO_EVIDENCE};s.phase=PHASES.EVIDENCE;
 const reply=`${rupees(s.document.amount)} का क्लेम ${spokenDate(s.document.settledDate)} को ‘Settled’ दिख रहा है। शिकायत ${spokenDate(s.document.disposedDate)} को बंद हुई। सही है?`;
 s.lastReply=reply;return result(s,reply,{action:'CONFIRM_DOCUMENT',reason:'USER_SELECTED_FICTIONAL_EVIDENCE'});
}
export function startVoiceOnly(state){
 const s=structuredClone(state);s.document=null;s.documentConfirmed=false;s.phase=PHASES.PROBLEM;
 const reply='अपनी PF की परेशानी बताइए। आप रकम और तारीख भी बोल सकते हैं। स्क्रीनशॉट ज़रूरी नहीं है।';s.lastReply=reply;
 return result(s,reply,{action:'ASK_PROBLEM',reason:'VOICE_ONLY_PATH'});
}
export function setDocumentField(state,field,value){
 const s=structuredClone(state);if(!s.document)return result(s,'पहले कोई दस्तावेज़ चुनें।');
 const allowed=['amount','settledDate','disposedDate','status','grievanceStatus'];if(!allowed.includes(field))return result(s,'यह विवरण बदला नहीं जा सकता।');
 if(field==='amount'&&(!Number.isFinite(Number(value))||Number(value)<=0))return result(s,'रकम ठीक से लिखें।');
 if((field==='settledDate'||field==='disposedDate')&&!/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return result(s,'तारीख YYYY-MM-DD में दें।');
 const previous=s.document[field];s.document[field]=field==='amount'?Number(value):String(value);
 s.evidenceEdits.push({field,previous,corrected:value,at:s.sessionDate,source:'citizen_edit',originalDocumentId:'doc-epfo-fiction-001'});
 const reply=`आपने ${field==='amount'?'रकम':field==='settledDate'?'सेटलमेंट तारीख':'दस्तावेज़ का विवरण'} बदला है। अब ${field==='amount'?rupees(s.document.amount):String(s.document[field])} दर्ज है। सही है?`;
 s.phase=PHASES.EVIDENCE;s.lastReply=reply;
 return result(s,reply,{action:'CONFIRM_DOCUMENT',reason:'EVIDENCE_EXTRACTION_CORRECTION'});
}
export function finalizeEditedDraft(state, text){
 const s=structuredClone(state);if(s.phase!==PHASES.REVIEW)return result(s,'पहले संदेश तैयार करें।');
 s.draft=String(text||'').slice(0,4500);evt(s,'draft_edit',{length:s.draft.length},'citizen_edit');
 const reply='आपके बताए अनुसार संदेश बदल दिया है। फिर सुनना चाहेंगे?';s.lastReply=reply;
 return result(s,reply,{action:'EDIT_DRAFT',reason:'USER_EDITED_DRAFT'});
}
export function speechPlanFor(state){return {approvedFactualClaimIds:getCards(state).filter(c=>c.tag!=='Not known yet').map(x=>x.sourceId),phase:state.phase,lastReply:state.lastReply};}
export function stepSession(state,raw,opts={}){
 const s=structuredClone(state);const input=String(raw||'').slice(0,1500);
 const intent=opts.intent&&INTENT_KINDS.includes(opts.intent.kind)?opts.intent:classifyUtterance(input,s.phase,s);
 s.reader=opts.reader||{mode:'rules',agreed:true};
 const source=raw?.source||'citizen_voice';
 const reply=(value,action,reason,options={})=>{s.lastReply=value;return result(s,value,{action,reason,...options});};
 // ProofChain: a consequential reading that only the language model supports is read back before it is committed.
 if(s.pending){
   const pend=s.pending;s.pending=null;
   if(intent.kind==='yes'){evt(s,'reading_confirmed',{kind:pend.intent.kind},source);return stepSession(s,raw,{intent:pend.intent,reader:{...(opts.reader||{}),mode:'confirmed',agreed:true,why:'worker confirmed the read-back'}});}
   if(intent.kind==='no'||intent.kind==='ambiguous_no'){evt(s,'reading_rejected',{kind:pend.intent.kind},source);return reply(`ठीक है, वह नहीं मानूँगी। ${pend.question||''}`.trim(),'ASK_AGAIN','READBACK_REJECTED');}
   // "dobara", language switches and silence keep the read-back armed.
   if(['repeat','empty','english','hindi','copy','readout','short','edit_draft'].includes(intent.kind))s.pending=pend;
 }
 if(intent.kind==='confirm_reading'){
   s.pending={intent:intent.proposed,question:s.lastReply||''};
   return reply(`मैंने यह समझा: ${readbackText(intent.proposed,s)}। सही है?`,'CONFIRM_MODEL_READING','SINGLE_READER_NEEDS_CONFIRMATION',{blocked:['A reading supported only by the language model is not committed without the worker']});
 }
 if(intent.kind==='empty')return reply('आवाज़ या शब्द नहीं मिले। एक बार फिर बोलिए।','RETRY','EMPTY_INPUT');
 if(intent.kind==='stop')return reply('ठीक है, रुक गई। आपकी जानकारी यहीं है; आप चाहें तो बाद में जारी रख सकते हैं।','STOP','USER_STOP');
 if(intent.kind==='repeat')return result(s,s.lastReply||'मैं सुन रही हूँ।',{action:'REPEAT',reason:'USER_REQUEST'});
 if(intent.kind==='english'||intent.kind==='hindi'){
   s.draftLanguage=intent.kind==='english'?'en':'hi'; if(s.phase===PHASES.REVIEW&&s.draft)s.draft=buildDraft(s,s.draftLanguage);
   return reply(intent.kind==='english'?'अब संदेश अंग्रेज़ी में दिखाया है।':'अब संदेश हिंदी में दिखाया है।','SWITCH_LANGUAGE','USER_REQUEST');
 }
 if(intent.kind==='short'&&s.phase===PHASES.REVIEW){s.draftShort=true;s.draft=buildDraft(s);return reply('संदेश छोटा कर दिया है।','EDIT_DRAFT','USER_REQUEST');}
 if(intent.kind==='copy')return reply(s.draft?'संदेश तैयार है। कॉपी बटन दबाइए।':'पहले संदेश तैयार करेंगे।','COPY_OFFER','CLIPBOARD_REQUIRES_USER_GESTURE');
 if(intent.kind==='readout'&&s.phase===PHASES.REVIEW)return reply(s.draft||'अभी संदेश तैयार नहीं है।','READ_DRAFT','USER_REQUEST');
 // Dialogue state: facts the person volunteered, whatever was asked. Never a decision on its own.
 if(!COMMANDS.has(intent.kind)&&intent.kind!=='empty')noteFacts(s,input,intent);
 if(intent.kind==='statement')return result(s,`यह बात दर्ज है। ${s.lastReply||''}`.trim(),{action:'ASK_DRAFT_CONSENT',reason:'STATEMENT_IS_NOT_CONSENT',blocked:['Only a yes or an explicit request makes the draft']});
 if(intent.kind==='question'){const r=result(s,`${explainTerm(input)} ${s.lastReply||''}`.trim(),{action:'EXPLAIN_TERM',reason:'QUESTION_IS_NOT_AN_ANSWER',blocked:['A question is never taken as consent or as an answer']});return r;}
 if(intent.kind==='claim_amount'){
   if(s.phase===PHASES.AMOUNT)return reply(`ठीक है, क्लेम ${rupees(intent.amount)} का था। इसमें से कितनी रकम आपके खाते में आई? जैसे “दस हज़ार”, “कुछ नहीं”, या “पता नहीं”।`,'ASK_AMOUNT','CLAIM_AMOUNT_IS_NOT_AMOUNT_RECEIVED');
   return result(s,`ठीक है, क्लेम ${rupees(intent.amount)} का था। ${s.lastReply||''}`.trim(),{action:'NOTE_FACT',reason:'CLAIM_AMOUNT_RECORDED'});
 }
 // Corrections can occur at ANY point, including after a draft. The document is immutable.
 if(intent.kind==='correct_origin') {
   const old=s.events.findLast(e=>e.type==='payment_origin');
   evt(s,'payment_origin',{origin:intent.origin,status:'citizen_correction'},source,old?.id||null);
   s.worker.origin=intent.origin; s.worker.amountReceived='unknown';s.draft=null;s.worker.draftConsented=false;s.final='none';
   if(intent.origin==='pf'){s.phase=PHASES.AMOUNT;return reply('सुधार दर्ज है: आपने पेमेंट को PF बताया है। कितनी रकम आई थी?','ASK_AMOUNT','CORRECTION_REOPENS_DECISION');}
   s.phase=PHASES.CONSENT;return reply('सुधार दर्ज है: आपके अनुसार पेमेंट सैलरी था। PF क्रेडिट अभी पुष्ट नहीं है। रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','CORRECTION_REOPENS_DECISION');
 }
 if(intent.kind==='correct_nonreceipt') {
   const old=s.events.findLast(e=>e.type==='nonreceipt');evt(s,'nonreceipt',{reported:true,confirmed:false},source,old?.id||null);
   s.worker.nonreceipt='yes';s.worker.origin='unknown';s.worker.amountReceived='unknown';s.draft=null;s.final='none';s.phase=PHASES.PROBLEM_CONFIRM;
   return reply('आपने अपनी बात सुधारी: पैसा नहीं आया। क्या मैं सही समझी?','CONFIRM_CRITICAL_NEGATION','CORRECTION_REQUIRES_CONFIRMATION');
 }
 // A spontaneous correction overrides the current question. It does NOT modify the document.
 if(intent.kind==='payment_observed' && (s.phase===PHASES.PROBLEM||s.phase===PHASES.PROBLEM_CONFIRM||s.phase===PHASES.SOURCE||s.phase===PHASES.AMOUNT)){
   const before=s.events.findLast(e=>e.type==='nonreceipt');const said=/(?:^|\s)(?:kal|yesterday|कल|నిన్న|ನಿನ್ನೆ)(?:\s|$)/i.test(norm(input));const pDate=/^\d{4}-\d{2}-\d{2}$/.test(intent.date||'')?intent.date:said?dayBefore(s.sessionDate):'unknown';evt(s,'payment_observed',{observed:true,reportedDate:pDate,origin:'unknown'},source,before?.id||null);
   s.worker.paymentObserved='yes';s.worker.paymentDate=pDate;s.worker.origin='unknown';s.phase=PHASES.SOURCE;
   return reply(`${pDate!=='unknown'&&pDate===dayBefore(s.sessionDate)?'कल एक पेमेंट आया':'एक पेमेंट आया'}, लेकिन किसका था, यह स्पष्ट नहीं है। क्या बैंक मैसेज में PF या EPFO लिखा है?`,'ASK_PAYMENT_ORIGIN','DISTINCT_ACTIONS_REQUIRE_CLARIFICATION',{alternatives:[{id:'H1',meaning:'Observed deposit was PF',bestAction:'VERIFY_AMOUNT'},{id:'H2',meaning:'Observed deposit was salary',bestAction:'REQUEST_REFERENCE'},{id:'H3',meaning:'Origin unknown',bestAction:'ASK_PAYMENT_ORIGIN'}],blocked:['SETTLED does not verify bank credit','Unidentified deposit does not prove PF receipt']});
 }
 if(s.phase===PHASES.WELCOME){return reply('पहले डेमो स्क्रीनशॉट चुनिए, या बिना स्क्रीनशॉट बोलकर शुरू कीजिए।','START_REQUIRED','NO_EVIDENCE_OR_VOICE_PATH');}
 if(s.phase===PHASES.EVIDENCE){
   if(intent.kind==='yes'){s.documentConfirmed=true;s.phase=PHASES.PROBLEM;return reply('ठीक है। अब अपने PF क्लेम की परेशानी बताइए।','ASK_PROBLEM','DOCUMENT_CONFIRMED');}
   if(intent.kind==='no'||intent.kind==='edit'){s.phase=PHASES.EVIDENCE_EDIT;return reply('कौन सा विवरण गलत है? रकम या तारीख? नीचे फ़ील्ड भी बदल सकते हैं।','EDIT_EVIDENCE','USER_REJECTED_EXTRACTION');}
   // Bounded: after two unclear answers, move on without treating the screenshot as confirmed (rule 9).
   if(attempts(s,'evidence')>=3){s.phase=PHASES.PROBLEM;return reply('ठीक है, स्क्रीनशॉट की जानकारी को अभी पक्का नहीं मान रही। अब अपने PF क्लेम की परेशानी बताइए।','ASK_PROBLEM','BOUNDED_FALLBACK');}
   return reply('स्क्रीन के विवरण सही हैं? हाँ या बदलें कहिए।','CONFIRM_DOCUMENT','CRITICAL_FIELDS_NEED_CONFIRMATION');
 }
 if(s.phase===PHASES.EVIDENCE_EDIT)return reply('नीचे स्क्रीनशॉट के विवरण बदलें, फिर पुष्टि करें।','EDIT_EVIDENCE','MANUAL_EDIT_REQUIRED');
 if(s.phase===PHASES.PROBLEM){
   if(intent.kind==='nonreceipt'||intent.kind==='nonreceipt_unconfirmed'){
     const old=s.events.findLast(e=>e.type==='nonreceipt');evt(s,'nonreceipt',{reported:true,confirmed:false},source,old?.id||null);s.worker.nonreceipt='yes';s.phase=PHASES.PROBLEM_CONFIRM;
     return reply('आप कह रहे हैं कि पैसा खाते में नहीं दिखा। “Settled” से यह पक्का नहीं होता कि पैसा आया। मैं सही समझी?','CONFIRM_CRITICAL_NEGATION','NEGATION_IS_CONSEQUENTIAL',{blocked:['Claim status is not proof of payment']});
   }
   if(intent.kind==='yes')return reply('PF का क्या सवाल है? आप अपने शब्दों में बताइए।','ASK_PROBLEM','NEEDS_PROBLEM_STATEMENT');
   const ca=s.facts?.claimAmount;const ack=ca&&ca.turn===s.receipts.length+1?`ठीक है, क्लेम ${rupees(ca.value)} का था। `:'';
   return reply(`${ack}कृपया बताइए कि PF का पैसा कहाँ तक पहुँचा है या क्या स्पष्ट नहीं है।`,'ASK_PROBLEM','NEEDS_CONTEXT');
 }
 if(s.phase===PHASES.PROBLEM_CONFIRM){
   if(intent.kind==='yes'){
     evt(s,'nonreceipt_confirmed',{reported:true,confirmedByCitizen:true},source);s.phase=PHASES.SOURCE;
     return reply('समझ गई। क्या किसी तारीख़ को कोई बैंक पेमेंट आया था?','ASK_PAYMENT_ORIGIN','CONFIRMED_WORKER_REPORT');
   }
   if(intent.kind==='no'){evt(s,'nonreceipt_correction',{reported:'unknown'},source);s.worker.nonreceipt='unknown';s.phase=PHASES.PROBLEM;
     return reply('ठीक है, अपनी बात फिर बताइए। मैं पुराने शब्द नहीं मानूँगी।','ASK_PROBLEM','CORRECTION_PRESERVED');}
   if(attempts(s,'problem')>=2){s.phase=PHASES.SOURCE;return reply('इसे अभी पक्का नहीं मानती। क्या कोई पेमेंट दिखा था? हाँ, नहीं, या पता नहीं।','ASK_PAYMENT_ORIGIN','BOUNDED_FALLBACK');}
   return reply('क्या आपने कहा पैसा नहीं दिखा? हाँ, नहीं, या पता नहीं।','CONFIRM_CRITICAL_NEGATION','REPEAT_CONFIRMATION');
 }
 if(s.phase===PHASES.SOURCE){
   if(s.worker.paymentObserved!=='yes'&&(intent.kind==='nonreceipt'||intent.kind==='no'||intent.kind==='ambiguous_no')){
     evt(s,'payment_observed',{observed:false,status:'citizen_report'},source);s.worker.paymentObserved='no';s.phase=PHASES.CONSENT;
     return reply(`ठीक है, कोई पेमेंट नहीं आया। ${s.document?.amount?`यानी ${rupees(s.document.amount)} का कोई क्रेडिट नहीं दिखा। `:''}भुगतान की तारीख, राशि और UTR माँगने का संदेश बनाऊँ?`,'OFFER_DRAFT','NO_PAYMENT_REPORTED');
   }
   if(intent.kind==='pf'){
     const old=s.events.findLast(e=>e.type==='payment_origin');evt(s,'payment_origin',{origin:'pf',status:'citizen_report'},source,old?.id||null);
     s.worker.paymentObserved='yes';s.worker.origin='pf';s.phase=PHASES.AMOUNT;
     return reply(claimOf(s)?`आपके अनुसार वह PF पेमेंट था। कितना पैसा आया? पूरे ${rupees(claimOf(s))} या कम?`:'आपके अनुसार वह PF पेमेंट था। कितनी रकम मिली? जैसे “दस हज़ार”, “पूरे पैसे”, या “पता नहीं”।','ASK_AMOUNT','PF_ORIGIN_REPORTED_AMOUNT_REQUIRED',{alternatives:[{id:'H1',meaning:'Full PF amount',bestAction:'SUMMARY_NO_COMPLAINT'},{id:'H2',meaning:'Partial PF amount',bestAction:'OFFER_RECONCILIATION_DRAFT'}]});
   }
   if(intent.kind==='salary'){
     const old=s.events.findLast(e=>e.type==='payment_origin');evt(s,'payment_origin',{origin:'salary',status:'citizen_report'},source,old?.id||null);
     s.worker.paymentObserved='yes';s.worker.origin='salary';s.phase=PHASES.CONSENT;
     return reply('आपके अनुसार वह सैलरी थी। PF क्रेडिट अभी पुष्ट नहीं है। रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','SALARY_PAYMENT_REPORTED',{blocked:['Salary receipt cannot establish PF bank credit']});
   }
   if(intent.kind==='unknown'||intent.kind==='ambiguous_no'||intent.kind==='no'){
     if(intent.kind==='ambiguous_no' && attempts(s,'source')<2)return reply('“नहीं” से स्रोत साफ नहीं हुआ। क्या पेमेंट सैलरी था, PF था, या पता नहीं?','ASK_PAYMENT_ORIGIN','BARE_NEGATION_AMBIGUOUS',{blocked:['Bare nahi does not establish salary']});
     s.worker.origin='unknown';s.phase=PHASES.CONSENT;
     return reply('अभी पेमेंट का स्रोत पता नहीं है। रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','UNKNOWN_PRESERVED',{blocked:['Unidentified payment cannot establish receipt or nonreceipt']});
   }
   if(intent.kind==='yes'){
     if(attempts(s,'source')<2)return reply('हाँ, पर क्या लिखा था? PF, सैलरी, या पता नहीं?','ASK_PAYMENT_ORIGIN','YES_NOT_SOURCE');
     s.phase=PHASES.CONSENT;return reply(draftConsentReply,'OFFER_DRAFT','BOUNDED_FALLBACK');
   }
   if(attempts(s,'source')>=2){s.phase=PHASES.CONSENT;return reply('स्रोत स्पष्ट नहीं है। इसे UNKNOWN रखूँगी। क्या रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','BOUNDED_FALLBACK');}
   return reply('एक बात स्पष्ट करें: PF था, सैलरी थी, या पता नहीं?','ASK_PAYMENT_ORIGIN','SOURCE_UNCLEAR');
 }
 if(s.phase===PHASES.AMOUNT){
   if(intent.kind==='amount'){
     const claimed=claimOf(s);
     // No document means no known claim amount: never compare against an invented figure.
     if(!claimed){
       if(intent.amount===-1){evt(s,'payment_amount',{amount:'full',status:'citizen_report'},source);s.worker.amountReceived='full';s.phase=PHASES.FULL_CONFIRM;
         return reply('आपने कहा कि PF की पूरी रकम आपके खाते में आ गई। इसलिए मैं शिकायत नहीं बनाऊँगी। क्या यह सही है?','CONFIRM_FULL_RECEIPT','CLOSING_A_CASE_NEEDS_CONFIRMATION',{blocked:['A full-receipt report closes the case only after confirmation']});}
       evt(s,'payment_amount',{amount:intent.amount,status:'citizen_report'},source);s.worker.amountReceived=intent.amount;s.phase=PHASES.CONSENT;
       return reply(`आपने ${rupees(intent.amount)} PF पेमेंट बताया। क्लेम की राशि मुझे पता नहीं है, इसलिए यह मिलान नहीं हो सकता। मिलान के लिए रेफरेंस माँगने का संदेश बनाऊँ?`,'OFFER_DRAFT','CLAIM_AMOUNT_UNKNOWN');
     }
     const am=intent.amount===-1?claimed:intent.amount;
     evt(s,'payment_amount',{amount:am,status:'citizen_report'},source);
     s.worker.amountReceived=am;
     // Closing the case is consequential (a dropped "nahi" would end a real complaint), so it is read back first.
     if(am===claimed){s.phase=PHASES.FULL_CONFIRM;return reply(`आपने कहा कि PF की पूरी रकम ${rupees(am)} आपके खाते में आ गई। इसलिए मैं शिकायत नहीं बनाऊँगी। क्या यह सही है?`,'CONFIRM_FULL_RECEIPT','CLOSING_A_CASE_NEEDS_CONFIRMATION',{blocked:['A full-receipt report closes the case only after confirmation']});}
     s.phase=PHASES.CONSENT;
     return reply(am<claimed?`आपने ${rupees(am)} PF पेमेंट बताया, जबकि ${claimTold(s)?'आपके अनुसार ':''}क्लेम ${rupees(claimed)} ${claimTold(s)?'का था':'है'}। बाकी राशि स्पष्ट नहीं है। रेफरेंस माँगने का संदेश बनाऊँ?`:`आपने ${rupees(am)} बताया, जो क्लेम की राशि से अलग है। मिलान के लिए रेफरेंस माँगने का संदेश बनाऊँ?`,'OFFER_DRAFT','PARTIAL_OR_MISMATCHED_AMOUNT_ISSUE_OPEN');
   }
   if(intent.kind==='unknown'){s.worker.amountReceived='unknown';s.phase=PHASES.CONSENT;return reply('राशि स्पष्ट नहीं है। मामला खुला रहेगा। क्या रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','UNKNOWN_AMOUNT_ISSUE_OPEN');}
   if(attempts(s,'amount')>=2){s.phase=PHASES.CONSENT;return reply('राशि UNKNOWN रखती हूँ। रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','BOUNDED_FALLBACK');}
   return reply('कितनी रकम मिली? जैसे “दस हज़ार”, “पूरे पैसे”, या “पता नहीं”।','ASK_AMOUNT','AMOUNT_NEEDED');
 }
 if(s.phase===PHASES.FULL_CONFIRM){
   const am=s.worker.amountReceived;
   if(intent.kind==='yes'){evt(s,'full_receipt_confirmed',{amount:am},source);s.phase=PHASES.SUMMARY;s.final='reported_full';return reply(`${typeof am==='number'?`ठीक है: आपने पूरे ${rupees(am)} PF पेमेंट मिलने की पुष्टि की।`:'ठीक है: आपने पूरा PF पेमेंट मिलने की पुष्टि की।'} यह आपकी पुष्टि है, बैंक की स्वतंत्र जाँच नहीं। गैर-भुगतान की शिकायत नहीं बनाऊँगी।`,'SUMMARY','REPORTED_FULL_CREDIT_AVOIDS_FALSE_COMPLAINT',{blocked:['False complaint blocked: do not draft nonpayment complaint after reported full receipt']});}
   if(intent.kind==='no'||intent.kind==='ambiguous_no'||intent.kind==='nonreceipt'){s.worker.amountReceived='unknown';s.phase=PHASES.AMOUNT;return reply('ठीक है। तो कितनी रकम आई? जैसे “दस हज़ार”, “कुछ नहीं”, या “पता नहीं”।','ASK_AMOUNT','FULL_RECEIPT_REJECTED');}
   if(attempts(s,'full')>=2){s.worker.amountReceived='unknown';s.phase=PHASES.CONSENT;return reply('यह पक्का नहीं हुआ, इसलिए मामला खुला रखती हूँ। रेफरेंस माँगने का संदेश बनाऊँ?','OFFER_DRAFT','BOUNDED_FALLBACK');}
   return reply(claimOf(s)?`क्या पूरे ${rupees(claimOf(s))} आ गए? हाँ या नहीं।`:'क्या पूरे पैसे आ गए? हाँ या नहीं।','CONFIRM_FULL_RECEIPT','REPEAT_CONFIRMATION');
 }
 if(s.phase===PHASES.CONSENT){
   if(intent.kind==='yes'||intent.kind==='draft_request'){
     evt(s,'draft_consent',{yes:true},source);s.worker.draftConsented=true;s.phase=PHASES.REVIEW;s.draft=buildDraft(s);
     return reply('आपकी जानकारी के आधार पर संदेश तैयार है। मैं इसे पढ़कर सुनाती हूँ। कुछ बदलना हो तो “बदलो” कहिए।','DRAFT_CREATED','EXPLICIT_CONSENT');
   }
   if(intent.kind==='no'){evt(s,'draft_consent',{yes:false},source);s.phase=PHASES.SUMMARY;s.final='declined';return reply('ठीक है। कोई संदेश नहीं बनाऊँगी। स्क्रीन पर आपकी बात और बाकी अनिश्चित जानकारी देख सकते हैं।','SUMMARY','DECLINED_DRAFT');}
   if(attempts(s,'consent')>=2){s.phase=PHASES.SUMMARY;s.final='no_consent';return reply('अनुमति स्पष्ट नहीं है, इसलिए संदेश नहीं बनाऊँगी।','SUMMARY','NO_CONSENT_FALLBACK');}
   return reply('संदेश बनाऊँ? हाँ या नहीं बताइए।','ASK_DRAFT_CONSENT','CONSENT_UNCLEAR');
 }
 if(s.phase===PHASES.REVIEW){
   if(intent.kind==='edit_draft')return reply('कहिए “English में”, “छोटा करो”, या नीचे संदेश सुधारें।','EDIT_DRAFT','USER_REQUEST');
   if(intent.kind==='no'){s.phase=PHASES.SUMMARY;return reply('ठीक है। संदेश नहीं भेजा गया।','SUMMARY','USER_DECLINED_SEND');}
   return reply('संदेश नीचे तैयार है। “दोबारा सुनाओ”, “English में” या “बदलो” कहिए।','REVIEW_DRAFT','SAFE_DEFAULT');
 }
 if(s.phase===PHASES.SUMMARY){
   if(intent.kind==='draft_request'&&s.final!=='reported_full'){s.phase=PHASES.CONSENT;return reply(draftConsentReply,'OFFER_DRAFT','USER_REOPENED_DRAFT');}
   return reply('अभी तक यही जानकारी है। अगर कुछ बदल गया हो, तो “बदलो” कहकर नई जानकारी दे सकते हैं।','SUMMARY','END_STATE');
 }
 return reply('कृपया एक बार फिर कहें।','RETRY','UNHANDLED_STATE');
}
export function explainState(state){
 const last=state.receipts.at(-1)||{};
 return {phase:state.phase,reason:last.reason||'NOT_YET_STARTED',action:last.action||'NONE',alternatives:last.alternatives||[],blocked:last.blocked||[],eventCount:state.events.length,events:state.events,reader:state.reader||null};
}

function dayBefore(iso){const d=new Date(`${iso}T00:00:00Z`);if(Number.isNaN(d.getTime()))return 'unknown';d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);}

// Every intent the gate understands. A language model may only propose one of these.
// What the listening model may return in each phase. Anything else is treated as 'unrecognized' (it abstains).
export const COMMAND_KINDS=['english','hindi','short','repeat','readout','copy','stop','edit_draft','edit','draft_request'];
export const PHASE_KINDS={
  welcome:['nonreceipt','payment_observed','unrecognized'],
  evidence:['yes','no','edit','unrecognized'],
  evidence_edit:['amount','yes','no','unrecognized'],
  problem:['nonreceipt','payment_observed','yes','no','unrecognized'],
  problem_confirm:['yes','no','payment_observed','correct_nonreceipt','correct_origin','unknown','unrecognized'],
  source:['pf','salary','unknown','no','payment_observed','correct_nonreceipt','unrecognized'],
  amount:['amount','claim_amount','unknown','correct_origin','correct_nonreceipt','unrecognized'],
  full_confirm:['yes','no','amount','unknown','unrecognized'],
  consent:['yes','no','correct_origin','correct_nonreceipt','unrecognized'],
  review:['no','correct_origin','correct_nonreceipt','unrecognized'],
  summary:['correct_origin','correct_nonreceipt','unrecognized'],
};
export const INTENT_KINDS=Object.freeze(['confirm_reading','empty','stop','repeat','copy','english','hindi','short','readout','edit_draft','evidence_edit','yes','no','amount','unknown','payment_observed','correct_origin','correct_nonreceipt','pf','salary','ambiguous_no','nonreceipt','nonreceipt_unconfirmed','draft_request','edit','question','statement','claim_amount','unrecognized']);
const COMMANDS=new Set(['stop','repeat','copy','english','hindi','short','readout','edit_draft','question','statement']);
const CONSEQUENTIAL=new Set(['yes','no','amount','unknown','payment_observed','correct_origin','correct_nonreceipt','pf','salary','nonreceipt','nonreceipt_unconfirmed','draft_request']);

/* v1 gate (confidence thresholds). NOT used by the app since MeaningLock v2 (lockIntent below);
   kept only so the Breaker and tests can compare against it. See docs/BREAKER.md.
   Dual-reader MeaningLock gate.
   Two independent readers interpret each utterance: deterministic rules and a language model, when one is configured.
   - Agreement → commit.
   - Rules found nothing, the model is confident and unambiguous → commit the model's reading.
   - The model itself sees competing readings, or the readers disagree on something consequential → do not commit;
     return 'unrecognized' so the current question is asked again (bounded by the two-attempt limit). */
export function reconcileIntent(rules,llm){
  if(!llm||!llm.kind||!INTENT_KINDS.includes(llm.kind))return {intent:rules,reader:{mode:'rules',agreed:true,rulesKind:rules.kind,why:'rules only (no language model)'}};
  if(llm.kind==='unrecognized'&&rules.kind!=='unrecognized')return {intent:rules,reader:{mode:'dual',model:llm.model||'language model',llmKind:'unrecognized',rulesKind:rules.kind,confidence:Number(llm.confidence??0),readings:[],gloss:llm.gloss||'',agreed:true,why:'model abstained; rules reading used'}};
  const conf=Number(llm.confidence??0);
  const readings=Array.isArray(llm.readings)?llm.readings.filter(r=>r&&INTENT_KINDS.includes(r.kind)):[];
  const rival=readings.find(r=>r.kind!==llm.kind&&CONSEQUENTIAL.has(r.kind)&&Number(r.likelihood??0)>=0.25);
  const base={mode:'dual',model:llm.model||'language model',llmKind:llm.kind,rulesKind:rules.kind,confidence:conf,readings,gloss:llm.gloss||''};
  if(COMMANDS.has(rules.kind)){
    // A keyword command (e.g. 'बंद') must not override a confident, specific reading of the whole sentence.
    const specificContent=['nonreceipt','payment_observed','pf','salary','amount','correct_origin','correct_nonreceipt'].includes(llm.kind);
    const commandRival=readings.some(r=>r.kind===rules.kind&&Number(r.likelihood??0)>=0.25);
    if(specificContent&&conf>=0.85&&!commandRival)return {intent:llm,reader:{...base,agreed:true,why:'sentence meaning outranks a command keyword'}};
    return {intent:rules,reader:{...base,agreed:true,why:'explicit command'}};
  }
  const same=llm.kind===rules.kind||(llm.kind==='no'&&rules.kind==='ambiguous_no')||(llm.kind==='nonreceipt'&&rules.kind==='nonreceipt_unconfirmed');
  if(same){
    if(llm.kind==='amount'&&typeof rules.amount==='number'&&typeof llm.amount==='number'&&rules.amount!==llm.amount&&!(rules.amount===-1||llm.amount===-1))
      return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,why:'readers heard different amounts'}};
    return {intent:{...llm,...rules},reader:{...base,agreed:true,why:'both readers agree'}};
  }
  if(rival&&CONSEQUENTIAL.has(llm.kind))return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,why:`competing reading: ${rival.kind}`}};
  // A bare yes/no keyword from the rules reader is less specific than a confident, unrivalled content reading
  // (e.g. rules hear only "nahi" in "paisa nahi dikha"; the model hears non-receipt).
  const bare=rules.kind==='yes'||rules.kind==='no'||rules.kind==='ambiguous_no';
  const specific=!['yes','no','ambiguous_no','unknown','unrecognized'].includes(llm.kind)&&CONSEQUENTIAL.has(llm.kind);
  const rulesRival=readings.some(r=>r.kind===rules.kind&&Number(r.likelihood??0)>=0.25);
  if(bare&&specific&&conf>=0.85&&!rulesRival)return {intent:llm,reader:{...base,agreed:true,why:'model reading is more specific than a yes/no keyword'}};
  if(rules.kind==='unrecognized'||rules.kind==='empty'){
    if(conf>=0.6)return {intent:llm,reader:{...base,agreed:true,why:'model reading, rules silent'}};
    return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,why:'model unsure'}};
  }
  if(CONSEQUENTIAL.has(llm.kind)&&CONSEQUENTIAL.has(rules.kind))return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,why:'readers disagree'}};
  return conf>=0.75?{intent:llm,reader:{...base,agreed:true,why:'model reading preferred'}}:{intent:rules,reader:{...base,agreed:true,why:'rules reading preferred'}};
}

/* MeaningLock v2: action agreement instead of confidence thresholds.
   The model proposes; only this code authorizes. Every plausible reading (rules, model, and the model's own rivals
   with likelihood >= 0.25) is run through the state machine on a copy of the state. A reading is committed only if
   every reading leads to the same outcome. Otherwise Shesh asks: preferably the read-back of one reading, which settles
   it directly. Model confidence is shown, never used to authorize. "Unrecognized" is an abstention, not a vote. */
const ABSTAIN=new Set(['unrecognized','empty']);
const READBACK=new Set(['payment_observed','correct_origin','correct_nonreceipt','pf','salary','amount']);
const CONFIRMING=new Set(['CONFIRM_CRITICAL_NEGATION','CONFIRM_FULL_RECEIPT','CONFIRM_MODEL_READING','CONFIRM_DOCUMENT']);
function outcome(state,raw,intent){const r=stepSession(state,raw,{intent});const s=r.state;
  return {action:r.receipt.action,sig:JSON.stringify([s.phase,r.receipt.action,s.worker,s.final,!!s.draft,s.pending?.intent?.kind||null,Object.fromEntries(Object.entries(s.facts||{}).map(([k,v])=>[k,v.value]))])};}
// MeaningLock verdict on every reading, carried in reader.verdict (and so in the reading effect and the receipts):
// ACCEPT  the reading is committed (every reader leads to the same action, or the rules alone are clear);
// CLARIFY Shesh asks: a read-back, or the question again, because readings lead to different actions;
// REJECT  a model proposal was refused (it would act where the rules found an explicit command, or readers disagree on it).
export function lockIntent(state,raw,llm){
  const r=lockIntentCore(state,raw,llm);const k=r.intent.kind;
  if(!r.reader.verdict)r.reader.verdict=k==='confirm_reading'||ABSTAIN.has(k)?'CLARIFY':'ACCEPT';
  // A proposal refused before it reached the gate (a kind not allowed in this phase) is a REJECT.
  if(llm?.rejectedKind&&k!==llm.rejectedKind&&r.reader.verdict!=='CLARIFY')r.reader.verdict='REJECT';
  if(llm?.rejectedKind){r.reader.verdict='REJECT';r.reader.why=`the model proposed “${llm.rejectedKind}”, which cannot happen at this step; ${r.reader.why}`;}
  return r;
}
function lockIntentCore(state,raw,llm){
  const rules=classifyUtterance(String(raw||''),state.phase,state);
  if(!llm||!llm.kind||!INTENT_KINDS.includes(llm.kind)||llm.kind==='confirm_reading')return {intent:rules,reader:{mode:'rules',agreed:true,rulesKind:rules.kind,why:'rules only (no language model)'}};
  const readings=(Array.isArray(llm.readings)?llm.readings:[]).filter(r=>r&&INTENT_KINDS.includes(r.kind)&&r.kind!=='confirm_reading');
  const base={mode:'dual',model:llm.model||'language model',llmKind:llm.kind,rulesKind:rules.kind,confidence:Number(llm.confidence??0),readings,gloss:llm.gloss||''};
  if(COMMANDS.has(rules.kind)){
    if(CONSEQUENTIAL.has(llm.kind))return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,verdict:'REJECT',why:`a command word, but the sentence reads as ${llm.kind}: asked again`}};
    return {intent:rules,reader:{...base,agreed:true,why:'explicit command (not consequential)'}};
  }
  const H=[];
  if(!ABSTAIN.has(rules.kind))H.push({src:'rules',intent:rules});
  if(!ABSTAIN.has(llm.kind)&&!COMMANDS.has(llm.kind))H.push({src:'model',intent:llm.kind===rules.kind?{...llm,...rules}:{kind:llm.kind,amount:llm.amount,origin:llm.origin,date:llm.date}});
  for(const r of readings)if(r.kind!==llm.kind&&r.kind!==rules.kind&&Number(r.likelihood??0)>=0.25&&!ABSTAIN.has(r.kind)&&!COMMANDS.has(r.kind))H.push({src:'model rival',intent:{kind:r.kind,amount:r.kind==='amount'?llm.amount:undefined}});
  if(!H.length)return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,why:'neither reader understood'}};
  // Two readings of an amount must hear the same number.
  if(rules.kind==='amount'&&llm.kind==='amount'&&typeof rules.amount==='number'&&typeof llm.amount==='number'&&rules.amount!==llm.amount&&rules.amount!==-1&&llm.amount!==-1)
    return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,verdict:'CLARIFY',why:'readers heard different amounts'}};
  const outs=H.map(h=>({...h,...outcome(state,raw,h.intent)}));
  const sigs=[...new Set(outs.map(o=>o.sig))];
  const support=outs.map(o=>`${o.src}: ${o.intent.kind} → ${o.action}`).join(' · ');
  if(sigs.length>1){
    // Prefer a read-back only if it is non-destructive: a correction (correct_*) clears earlier answers, so it is just asked about.
    const confirms=outs.filter(o=>CONFIRMING.has(o.action)&&!String(o.intent.kind).startsWith('correct_'));
    if(confirms.length&&new Set(confirms.map(o=>o.sig)).size===1)return {intent:confirms[0].intent,reader:{...base,agreed:false,why:`readings differ, so Shesh reads one back to confirm (${support})`}};
    return {intent:{kind:'unrecognized'},reader:{...base,agreed:false,why:`readings lead to different actions, so Shesh asks (${support})`}};
  }
  const chosen=(outs.find(o=>o.src==='model'&&rules.kind===llm.kind)||outs[0]).intent;
  const onlyModel=ABSTAIN.has(rules.kind)&&!state.pending;
  const consentLike=state.phase===PHASES.CONSENT&&(chosen.kind==='yes'||chosen.kind==='draft_request');
  if(onlyModel&&(READBACK.has(chosen.kind)||consentLike)&&(!CONFIRMING.has(outs[0].action)||String(chosen.kind).startsWith('correct_')))
    return {intent:{kind:'confirm_reading',proposed:chosen},reader:{...base,agreed:true,why:'only the model understood this, so Shesh reads it back before committing'}};
  return {intent:chosen,reader:{...base,agreed:true,why:H.length>1?`every reading leads to the same action (${support})`:`${outs[0].src} reading (${support})`}};
}
// Read-backs are explicit sentences (subject, object, negation spelled out) so they survive translation.
// The exact wording is keyed in public/readback-i18n.js; change both together.
function readbackText(intent,s){
  if(intent.kind==='pf'||(intent.kind==='correct_origin'&&intent.origin==='pf'))return 'आपके खाते में आया पेमेंट PF का पैसा था';
  if(intent.kind==='salary'||(intent.kind==='correct_origin'&&intent.origin==='salary'))return 'आपके खाते में आया पेमेंट आपकी सैलरी थी, PF नहीं';
  if(intent.kind==='amount')return intent.amount===-1?(claimOf(s)?`आपके खाते में PF की पूरी रकम ${rupees(claimOf(s))} आई`:'आपके खाते में PF की पूरी रकम आई'):`आपके खाते में ${rupees(Number(intent.amount))} की रकम आई`;
  if(intent.kind==='payment_observed')return 'आपके खाते में एक पेमेंट आया था';
  if(intent.kind==='yes'||intent.kind==='draft_request')return 'आप चाहते हैं कि मैं शिकायत का संदेश बनाऊँ';
  if(intent.kind==='correct_nonreceipt')return 'PF का पैसा आपके खाते में नहीं आया';
  return 'आपने अपनी बात बदली है';
}

const CLAIM_STATUSES=['Settled But Returned','Settled','Rejected','Returned','Pending at Field Office','Under Process','In Process','Pending','Approved','Claim Received'];
const GRIEVANCE_STATUSES=['Disposed','Closed','Resolved','Reopened','Under Process','Pending'];
export function knownStatus(v,list){const t=String(v||'').replace(/\s+/g,' ').trim().toLowerCase();if(!t)return 'unclear';
  const hit=list.find(k=>t===k.toLowerCase())||(t.length<=40?list.find(k=>t.startsWith(k.toLowerCase())):null);return hit||'unclear';}

// A document read from the worker's own screenshot. Fields are proposals until the worker confirms them.
export function startFromDocument(state,doc){
  const s=structuredClone(state);
  const amount=Number(doc?.amount);
  if(!Number.isFinite(amount)||amount<=0)return result(s,'स्क्रीनशॉट से रकम साफ नहीं पढ़ी गई। कृपया रकम बोलकर बताइए या फ़ील्ड में लिखिए।',{action:'EDIT_EVIDENCE',reason:'UNREADABLE_DOCUMENT'});
  const iso=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?String(v):'';
  // Text read from an image is untrusted: only known status words are kept and spoken; anything else becomes 'unclear'.
  s.document={id:'doc-screenshot-001',fictional:!!doc.fictional,claimId:/^[A-Z0-9][A-Z0-9\/-]{3,39}$/i.test(String(doc.claimId||''))?String(doc.claimId):'',amount,settledDate:iso(doc.settledDate),disposedDate:iso(doc.disposedDate),status:knownStatus(doc.status,CLAIM_STATUSES),grievanceStatus:doc.grievanceStatus?knownStatus(doc.grievanceStatus,GRIEVANCE_STATUSES):'',source:'screenshot_read'};
  s.phase=PHASES.EVIDENCE;
  const when=s.document.settledDate?` ${spokenDate(s.document.settledDate)} को`:'';
  const closed=s.document.disposedDate?` शिकायत ${spokenDate(s.document.disposedDate)} को बंद हुई।`:'';
  const st=s.document.status==='unclear'?'की स्थिति साफ नहीं पढ़ी गई':`‘${s.document.status}’ दिख रहा है`;
  // On a phone call there is no screenshot: a help desk loaded the record, so Shesh says where the fields came from.
  const reply=doc?.source==='record'?`आपके रिकॉर्ड में ${rupees(amount)} का क्लेम${when} ${st}।${closed} क्या यह सही है?`:`स्क्रीनशॉट में ${rupees(amount)} का क्लेम${when} ${st}।${closed} सही पढ़ा?`;
  s.lastReply=reply;return result(s,reply,{action:'CONFIRM_DOCUMENT',reason:'SCREENSHOT_FIELDS_NEED_CONFIRMATION'});
}

// The amount a person says ("48500 रुपये", "₹48,500", "अड़तालीस हज़ार पाँच सौ"), or null.
export const amountSaid=s=>amounts(String(s||""));
