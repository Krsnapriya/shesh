// Writes docs/native-review/resolution-te.csv: every fixed Telugu line of the handoff and the callback next to its
// Hindi twin and the English meaning it must keep, for one pass by a native Telugu speaker. Regenerate after edits:
//   node tools/resolution-review-sheet.mjs
import { writeFileSync } from 'node:fs';
import { CALLBACK_LINES, MESSAGE_LINES, DETAILS, startHandoff, handoffStep, submittedLine } from '../public/resolution.js';

const ID = 'SH-261211-AB12CD';
const lines = [];
const add = (key, en, hi, te) => lines.push({ key, en, hi, te });
const ISSUES = { settled_not_received: 'Settled', returned_payment: 'Settled But Returned', claim_rejected: 'Rejected' };
const EN = { settled_not_received: 'your PF claim shows settled, but the money has not reached your account', returned_payment: 'your PF payment came back from the bank, and you did not get the money', claim_rejected: 'your PF claim was rejected' };
for (const [issue, status] of Object.entries(ISSUES)) {
  const h = lang => startHandoff({ record: { status }, lang });
  add(`handoff.readback.${issue}`, `I understood: ${EN[issue]}. Is that right? Say yes or no.`, h('hi-IN').say, h('te-IN').say);
}
const step = (lang, replies) => { let { h } = startHandoff({ record: { status: 'Settled' }, lang }); let r; for (const x of replies) { r = handoffStep(h, x); h = r.h; } return r.say; };
add('handoff.readback.again', '<problem>, is that right? Say yes or no, or press 1 for yes, 2 for no.', step('hi-IN', ['?']), step('te-IN', ['?']));
add('handoff.consent', 'Do you want this case sent to an officer for review? Say yes or no.', step('hi-IN', ['yes']), step('te-IN', ['yes']));
add('handoff.consent.again', 'Should I send this case to an officer? Say yes or no, or press 1 for yes, 2 for no.', step('hi-IN', ['yes', '?']), step('te-IN', ['yes', '?']));
add('handoff.wrong', 'Okay, I have sent nothing. The help desk will go over your problem again.', step('hi-IN', ['no']), step('te-IN', ['no']));
add('handoff.declined', 'Okay, nothing was sent. Your details are on the help desk screen.', step('hi-IN', ['yes', 'no']), step('te-IN', ['yes', 'no']));
add('handoff.unclear', 'I could not understand, so I sent nothing. The help desk will talk to you.', step('hi-IN', ['?', '?']), step('te-IN', ['?', '?']));
add('handoff.submitted', 'I have sent your case to an officer. The last characters of the case number are: <last 4 characters>. The help desk will tell you when there is an answer. Thank you.', submittedLine(ID, 'hi-IN'), submittedLine(ID, 'te-IN'));
const H = CALLBACK_LINES['hi-IN'], T = CALLBACK_LINES['te-IN'];
add('callback.intro', 'Hello, I am Shesh, calling about your PF complaint. This is a demo call. Your voice goes to Twilio and the voice service to be understood, and the recording is deleted once understood. Press 1 to continue, otherwise hang up.', H.intro, T.intro);
add('callback.intro.exotel', 'The same intro on an Exotel call: Twilio is replaced by Exotel.', H.intro.replace(/Twilio/g, 'Exotel'), T.intro.replace(/Twilio/g, 'Exotel'));
add('callback.open', 'Hello, I am Shesh, calling about your PF complaint. Last characters of the complaint: <4 characters>. The officer says action has been taken. Has the money reached your account?', H.open(ID), T.open(ID));
add('callback.readback.received', 'You said the money has arrived. Is that right? Say yes or no.', H.readback.received, T.readback.received);
add('callback.readback.not_received', 'You said the money has not arrived yet. Is that right? Say yes or no.', H.readback.not_received, T.readback.not_received);
add('callback.again', 'Sorry, I did not understand. Has the money arrived? Say it arrived or it did not, or press 1 if it arrived, 2 if not.', H.again, T.again);
add('callback.closed', 'Thank you. Your confirmation is recorded.', H.closed, T.closed);
add('callback.reopened', 'I recorded that the money did not arrive. Your complaint goes back to the officer. It will not be closed.', H.reopened, T.reopened);
add('callback.human', 'I could not understand, so I recorded nothing. A person will contact you.', H.human, T.human);

// Officer-chosen callback messages (one checked slot each: a date, a number of working days, a fixed document).
const MH = MESSAGE_LINES['hi-IN'], MT = MESSAGE_LINES['te-IN'];
add('message.credited', 'The officer says the money was credited to your account on <11 December>. Has the money reached your account?', MH.credited('2026-12-11'), MT.credited('2026-12-11'));
for (const d of [3, 5, 7, 10, 15]) add(`message.resent.${d}`, `The officer says the payment was sent again. The money should reach your account within ${d} working days. Has it arrived already?`, MH.resent(d), MT.resent(d));
add('message.not_yet', 'Okay, I recorded that the money has not arrived yet. It should come within <7> working days; after that I will call again. The complaint will not be closed until the money arrives.', MH.notYet(7), MT.notYet(7));
for (const k of Object.keys(DETAILS)) {
  add(`message.detail.${k}`, `To take your complaint forward the officer needs one more document: ${DETAILS[k].en}. Please show it at the help desk. Do not say any number on the phone. Did you understand? Say yes or no.`, MH.detail(k), MT.detail(k));
  add(`message.detail_again.${k}`, `I will say it again: the officer needs ${DETAILS[k].en}. Show it at the help desk. Understood? Press 1 for yes, 2 for no.`, MH.detailAgain(k), MT.detailAgain(k));
}
add('message.detail_done', 'Thank you. After you show it at the help desk, the officer will take your complaint forward.', MH.detailDone, MT.detailDone);
for (let d = 1; d <= 31; d++) add(`message.date.${d}`, `December ${d} (date as spoken)`, MH.credited(`2026-12-${String(d).padStart(2, '0')}`).split(' आपके')[0], MT.credited(`2026-12-${String(d).padStart(2, '0')}`).split(' మీ ఖాతాలో')[0]);

const q = s => `"${String(s).replace(/"/g, '""')}"`;
const csv = ['key,english_meaning,hindi,telugu,reviewer_ok(yes/no),reviewer_fix,reviewer_note', ...lines.map(l => [l.key, l.en, l.hi, l.te, '', '', ''].map(q).join(','))].join('\n') + '\n';
writeFileSync(new URL('../docs/native-review/resolution-te.csv', import.meta.url), csv);
console.log(`${lines.length} lines → docs/native-review/resolution-te.csv`);
