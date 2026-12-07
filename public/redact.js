/* Hides what must never reach a model, a log or a case: OTPs, passwords, mobile, Aadhaar and account numbers.
 * One redactor for every channel (web, classic page, WhatsApp). Small on purpose: the classic page loads only this. */
export function sanitize(raw) {
  let s = String(raw || ''); let hit = false;
  s = s.replace(/(?<![A-Za-z])(?:otp|one\s*time\s*password|pin|ओटीपी|पिन)\s*(?:is|hai|है|:)?\s*(?:[0-9०-९][ -]?){3,7}[0-9०-९]/gi, () => { hit = true; return '[REDACTED]'; });
  // Any word after "password" is treated as the password (speech turns "@" into "at the rate"), except question words:
  // "password bhool gaya" (forgot the password) is a question, not a password.
  s = s.replace(/(?<![A-Za-z])(?:password|पासवर्ड|పాస్‌?వర్డ్)\s*(?:is|hai|है|:)?\s*(?!(?:bhoo?l|bhul|yaad|reset|forgot|change|badal|kaise|kya|nahi|nhi|kho|galat|wrong|wala|vala|भूल|याद|बदल|कैसे|क्या|नहीं|खो|गलत|वाला|रीसेट|రీసెట్|మర్చిపో|గుర్తు|మార్చ|ఎలా|తెలియ))\S{4,}/gi, () => { hit = true; return '[REDACTED]'; });
  // Mobile numbers (10 digits from 6–9, with or without +91) and Aadhaar-shaped numbers (4-4-4) are hidden even when the
  // sentence says "number": "mera naya mobile number 98765 43210" must not reach the model or the case.
  const D = '[0-9०-९]';
  s = s.replace(new RegExp(`(?<![0-9०-९A-Za-z])(?:\\+?91[ -]?)?[6-9६-९]${D}{4}[ -]?${D}{5}(?![0-9०-९])`, 'g'), () => { hit = true; return '[REDACTED]'; });
  if (/aadha?ar|आधार|ఆధార్/i.test(s) || !/utr|यूटीआर|यू टी आर/i.test(s)) s = s.replace(new RegExp(`(?<![0-9०-९A-Za-z])${D}{4}[ -]?${D}{4}[ -]?${D}{4}(?![0-9०-९])`, 'g'), () => { hit = true; return '[REDACTED]'; });
  if (!/utr|यूटीआर|यू टी आर|registration|रजिस्ट्रेशन|number|नंबर|epfigms/i.test(s)) s = s.replace(/(?:[0-9०-९][ -]?){9,18}[0-9०-९]/g, () => { hit = true; return '[REDACTED]'; });
  return { text: s, hit };
}
