// Root-cause checks for "Settled but not received". Pure functions, no network.
//
// 1. Merged-bank IFSC: PF is paid by NEFT to the bank account seeded in the UAN. Banks merged in 2017–2020
//    retired their IFSC prefixes; a UAN still carrying one can make the payment bounce back to EPFO.
// 2. Cross-script name matching: the same person is "Ramakrishna" on the bank passbook, "रामकृष्ण" in
//    Aadhaar, "R. Krishna" at the employer. India writes one name in many scripts and spellings; exact-match
//    systems reject that. matchNames() decides whether two renderings are the same name.

export const MERGED_BANKS = [
  {codes:['ANDB'], names:['andhra bank','आंध्रा बैंक','ఆంధ్రా బ్యాంక్','ఆంధ్ర బ్యాంక్'], into:'Union Bank of India', year:2020},
  {codes:['CORP'], names:['corporation bank','कॉरपोरेशन बैंक','కార్పొరేషన్ బ్యాంక్'], into:'Union Bank of India', year:2020},
  {codes:['SYNB'], names:['syndicate bank','सिंडिकेट बैंक','సిండికేట్ బ్యాంక్'], into:'Canara Bank', year:2020},
  {codes:['ALLA'], names:['allahabad bank','इलाहाबाद बैंक'], into:'Indian Bank', year:2020},
  {codes:['ORBC'], names:['oriental bank of commerce','oriental bank','ओरिएंटल बैंक'], into:'Punjab National Bank', year:2020},
  {codes:['UTBI'], names:['united bank of india','united bank','यूनाइटेड बैंक'], into:'Punjab National Bank', year:2020},
  {codes:['BKDN'], names:['dena bank','देना बैंक'], into:'Bank of Baroda', year:2019},
  {codes:['VIJB'], names:['vijaya bank','विजया बैंक','ವಿಜಯಾ ಬ್ಯಾಂಕ್'], into:'Bank of Baroda', year:2019},
  {codes:['SBBJ'], names:['state bank of bikaner and jaipur','state bank of bikaner','स्टेट बैंक ऑफ बीकानेर'], into:'State Bank of India', year:2017},
  {codes:['SBHY'], names:['state bank of hyderabad','స్టేట్ బ్యాంక్ ఆఫ్ హైదరాబాద్'], into:'State Bank of India', year:2017},
  {codes:['SBMY'], names:['state bank of mysore'], into:'State Bank of India', year:2017},
  {codes:['STBP'], names:['state bank of patiala'], into:'State Bank of India', year:2017},
  {codes:['SBTR'], names:['state bank of travancore'], into:'State Bank of India', year:2017},
  {codes:['BMBL'], names:['bharatiya mahila bank','mahila bank'], into:'State Bank of India', year:2017},
  {codes:['LAVB'], names:['lakshmi vilas bank'], into:'DBS Bank India', year:2020},
];

export function checkIfsc(raw){
  const code=String(raw||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(!code)return {status:'missing'};
  if(!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code))return {status:'invalid',code,why:'An IFSC has 11 characters: 4 letters, a zero, then 6 letters or digits.'};
  const bank=MERGED_BANKS.find(b=>b.codes.includes(code.slice(0,4)));
  if(bank)return {status:'retired',code,bank,why:`${code.slice(0,4)} belonged to a bank merged into ${bank.into} in ${bank.year}. A PF payment sent to this IFSC can bounce back.`};
  return {status:'ok',code};
}

export function detectMergedBank(text){
  const t=String(text||'').toLowerCase().normalize('NFC');
  const ifsc=t.toUpperCase().match(/\b[A-Z]{4}0[A-Z0-9]{6}\b/);
  if(ifsc){const r=checkIfsc(ifsc[0]);if(r.status==='retired')return r.bank;}
  return MERGED_BANKS.find(b=>b.names.some(n=>t.includes(n.toLowerCase())))||null;
}

/* ---------- Brahmic → Latin, for all nine major Indic scripts ----------
   Unicode laid out Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam
   in parallel 128-code-point blocks (inherited from ISCII). Folding each block onto Devanagari's offsets
   gives one transliterator for all of them. */
const BLOCKS=[0x0900,0x0980,0x0A00,0x0A80,0x0B00,0x0B80,0x0C00,0x0C80,0x0D00];
const V={0x05:'a',0x06:'aa',0x07:'i',0x08:'ii',0x09:'u',0x0A:'uu',0x0B:'ri',0x0E:'e',0x0F:'e',0x10:'ai',0x12:'o',0x13:'o',0x14:'au'};
const M={0x3E:'aa',0x3F:'i',0x40:'ii',0x41:'u',0x42:'uu',0x43:'ri',0x46:'e',0x47:'e',0x48:'ai',0x4A:'o',0x4B:'o',0x4C:'au'};
const C={0x15:'k',0x16:'kh',0x17:'g',0x18:'gh',0x19:'n',0x1A:'ch',0x1B:'chh',0x1C:'j',0x1D:'jh',0x1E:'n',0x1F:'t',0x20:'th',0x21:'d',0x22:'dh',0x23:'n',0x24:'t',0x25:'th',0x26:'d',0x27:'dh',0x28:'n',0x29:'n',0x2A:'p',0x2B:'ph',0x2C:'b',0x2D:'bh',0x2E:'m',0x2F:'y',0x30:'r',0x31:'r',0x32:'l',0x33:'l',0x34:'zh',0x35:'v',0x36:'sh',0x37:'sh',0x38:'s',0x39:'h',0x58:'q',0x59:'kh',0x5A:'g',0x5B:'z',0x5C:'r',0x5D:'rh',0x5E:'f',0x5F:'y'};
const VIRAMA=0x4D, ANUSVARA=0x02, CANDRA=0x01, VISARGA=0x03, NUKTA=0x3C;
function offsetOf(cp){for(const b of BLOCKS)if(cp>=b&&cp<b+0x80)return cp-b;return -1;}
const CHILLU={0x0D7A:'n',0x0D7B:'n',0x0D7C:'r',0x0D7D:'l',0x0D7E:'l',0x0D7F:'k'};
export function toLatin(text){
  const s=String(text||'').normalize('NFC');let out='';const cps=[...s].map(ch=>ch.codePointAt(0));
  for(let i=0;i<cps.length;i++){
    if(CHILLU[cps[i]]){out+=CHILLU[cps[i]];continue;}
    if(cps[i]===0x0A70){out+='n';continue;}   // Gurmukhi tippi (nasal)
    if(cps[i]===0x0A71)continue;              // Gurmukhi addak (gemination)
    const off=offsetOf(cps[i]);
    if(off<0){out+=String.fromCodePoint(cps[i]);continue;}
    if(C[off]){
      out+=C[off];let j=i+1;if(offsetOf(cps[j])===NUKTA)j++;
      const next=offsetOf(cps[j]);
      if(next===VIRAMA){i=j;continue;}
      if(M[next]){out+=M[next];i=j;continue;}
      // inherent vowel, except at the end of a word (schwa deletion, as in "Ram" not "Rama")
      const atEnd=j>=cps.length||offsetOf(cps[j])<0;
      if(!atEnd)out+='a';
      i=j-1;continue;
    }
    if(V[off]){out+=V[off];continue;}
    if(off===ANUSVARA||off===CANDRA)out+='n';else if(off===VISARGA)out+='h';
  }
  return out;
}

/* ---------- Indic name normalisation and matching ---------- */
const HONORIFICS=new Set(['shri','sri','shree','smt','shrimati','mr','mrs','ms','miss','kumari','km','kum','dr','late','md','mohd','mohammad','muhammad','s/o','d/o','w/o']);
const OPTIONAL=new Set(['kumar','kumari','devi','bai','ben','bhai','lal','singh','kaur','begum','khatun','rani']);
// Phonetic folding for the ways Indian names get spelled in Latin script.
export function phonetic(token){
  let t=String(token).toLowerCase().replace(/[^a-z]/g,'');
  if(!t)return '';
  t=t.replace(/ksh/g,'x').replace(/x/g,'ks')
     .replace(/chh/g,'c').replace(/ch/g,'c').replace(/sh/g,'s').replace(/zh/g,'l')
     .replace(/ph/g,'f').replace(/bh/g,'b').replace(/dh/g,'d').replace(/th/g,'t').replace(/kh/g,'k').replace(/gh/g,'g').replace(/jh/g,'j')
     .replace(/w/g,'v').replace(/z/g,'j').replace(/q/g,'k').replace(/ck/g,'k')
     .replace(/ee|ii|ie/g,'i').replace(/oo|uu|ou/g,'u').replace(/aa/g,'a').replace(/y$/,'i')
     .replace(/ri(?=[^aeiou]|$)/g,'r').replace(/ru(?=[^aeiou]|$)/g,'r')
     .replace(/(.)\1+/g,'$1');
  t=t.replace(/(?<=.)a$/,'');           // Rama ~ Ram, Krishna ~ Krishn
  t=t.replace(/(?<=[^aeiou])a(?=[^aeiou])/g,'');  // drop medial schwa: Raamachandra ~ Ramchandra
  return t;
}
// First sounds rarely change between spellings of one name (Bikash/Vikas and Kavita/Cavita are the exceptions).
const FIRST_EQ=[['b','v'],['k','c'],['j','z','y'],['s','x']];
function sameStart(a,b){if(!a||!b)return false;if(a[0]===b[0])return true;return FIRST_EQ.some(g=>g.includes(a[0])&&g.includes(b[0]));}
function jaroWinkler(a,b){
  if(a===b)return 1;if(!a||!b)return 0;
  const md=Math.max(0,Math.floor(Math.max(a.length,b.length)/2)-1);const am=new Array(a.length).fill(false),bm=new Array(b.length).fill(false);let m=0;
  for(let i=0;i<a.length;i++)for(let j=Math.max(0,i-md);j<Math.min(b.length,i+md+1);j++)if(!bm[j]&&a[i]===b[j]){am[i]=bm[j]=true;m++;break;}
  if(!m)return 0;let k=0,tr=0;for(let i=0;i<a.length;i++)if(am[i]){while(!bm[k])k++;if(a[i]!==b[k])tr++;k++;}
  const jaro=(m/a.length+m/b.length+(m-tr/2)/m)/3;let p=0;while(p<4&&a[p]&&a[p]===b[p])p++;return jaro+p*0.1*(1-jaro);
}
export function nameTokens(raw){
  const latin=toLatin(String(raw||'').replace(/([a-z])([A-Z])/g,'$1 $2')).toLowerCase().replace(/[.,]/g,' ').replace(/\s+/g,' ').trim();
  return latin.split(' ').filter(t=>t&&!HONORIFICS.has(t.replace(/[^a-z/]/g,'')));
}
/* matchNames(a, b) → {verdict:'same'|'variant'|'mismatch', score, pairs, notes}
   - transliterates both to Latin (any Brahmic script), drops honorifics
   - matches tokens order-insensitively; an initial ("K") matches a token starting with that letter
   - tries joined forms so "Rama Krishna" = "Ramakrishna"
   - optional tokens (Kumar, Devi, Singh…) missing on one side are reported, not failed */
export function matchNames(a,b){
  const A=nameTokens(a),B=nameTokens(b);
  if(!A.length||!B.length)return {verdict:'mismatch',score:0,pairs:[],notes:['One of the names is empty.']};
  const jA=phonetic(A.join('')),jB=phonetic(B.join(''));
  const joinedSim=A.length!==B.length&&sameStart(jA,jB)?jaroWinkler(jA,jB):0;
  const pairs=[],usedB=new Set(),notes=[];let sum=0,count=0;
  for(const ta of A){
    let best=-1,bi=-1;
    B.forEach((tb,j)=>{if(usedB.has(j))return;
      let s;const pa=phonetic(ta),pb=phonetic(tb);if(ta.length===1||tb.length===1)s=ta[0]===tb[0]?0.9:0;else s=sameStart(pa,pb)?jaroWinkler(pb[0]+pa.slice(1),pb):0;
      if(s>best){best=s;bi=j;}});
    if(bi>=0&&best>=0.84){usedB.add(bi);pairs.push([ta,B[bi],Math.round(best*100)/100]);sum+=best;count++;if(ta.length===1||B[bi].length===1)notes.push(`Initial “${ta.length===1?ta:B[bi]}” stands for “${ta.length===1?B[bi]:ta}”.`);}
    else if(OPTIONAL.has(ta))notes.push(`“${ta}” appears only in the first name.`);
    else{pairs.push([ta,null,0]);count++;}
  }
  B.forEach((tb,j)=>{if(!usedB.has(j)){if(OPTIONAL.has(tb))notes.push(`“${tb}” appears only in the second name.`);else{pairs.push([null,tb,0]);count++;}}});
  const tokenScore=count?sum/count:0;
  const score=Math.max(tokenScore,joinedSim>=0.95?joinedSim:0);
  const unmatched=pairs.filter(p=>!p[0]||!p[1]).length;
  let verdict;
  if(joinedSim>=0.95||(!unmatched&&tokenScore>=0.92&&!notes.some(n=>n.startsWith('Initial'))))verdict='same';
  else if(!unmatched&&tokenScore>=0.84)verdict='variant';
  else verdict='mismatch';
  if(verdict==='same'&&A.join(' ')!==B.join(' '))notes.unshift('Same name written differently (spelling or script).');
  return {verdict,score:Math.round(score*100)/100,pairs,notes,latin:[A.join(' '),B.join(' ')]};
}

/* Partial amounts: reasons worth asking EPFO about (not conclusions). */
export function partialReasons({claimed,received}){
  if(!(typeof received==='number'&&typeof claimed==='number'&&received<claimed))return [];
  const reasons=[
    {id:'eps',hi:'पेंशन (EPS) का हिस्सा अक्सर अलग क्लेम (फ़ॉर्म 10C) से अलग आता है।',en:'The pension (EPS) part is usually a separate claim (Form 10C) and pays separately.'},
    {id:'breakup',hi:'EPFO से भुगतान का ब्रेक-अप माँगें: कर्मचारी हिस्सा, नियोक्ता हिस्सा, ब्याज, कटौती।',en:'Ask EPFO for the payment break-up: employee share, employer share, interest, deductions.'},
  ];
  if(claimed>50000)reasons.unshift({id:'tds',hi:'₹50,000 से ज़्यादा निकासी पर, 5 साल से कम सेवा हो तो TDS कट सकता है।',en:'Withdrawals above ₹50,000 with under 5 years of service can have TDS deducted.'});
  return reasons;
}

// EPFO's own claim status for a bounced payment: "Settled But Returned", "Payment sent via NEFT has been returned on …".
export function detectReturned(...texts) {
  const t = texts.filter(Boolean).join(' ');
  const m = t.match(/settled\s*but\s*returned|has been returned|payment\s+(was\s+)?returned|returned\s+(to|by)\s+(epfo|bank|pf)/i);
  if (!m) return null;
  const d = t.match(/returned\s+on\s+(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/i);
  const date = d ? `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : null;
  return { returned: true, date, quote: m[0] };
}
