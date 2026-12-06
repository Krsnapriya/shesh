// WhatsApp simulator: sends Meta-shaped webhook payloads to a running Shesh server (SARVAM_MOCK=1, WA_MOCK=1)
// and prints what Shesh sent back. Usage: node tools/wa-sim.mjs [baseUrl] [--quiet]
// Start the server with SHESH_TODAY=2026-11-13 so "kal" lands on the fictional passbook's dates.
const BASE = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://localhost:3111';
const quiet = process.argv.includes('--quiet');
const FROM = '919800000001';   // fictional
let n = 0;
const wrap = m => ({ object: 'whatsapp_business_account', entry: [{ id: 'sim', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', contacts: [{ wa_id: FROM }], messages: [{ from: FROM, id: `wamid.sim.${Date.now()}.${n++}`, timestamp: String(Date.now() / 1000 | 0), ...m }] } }] }] });
export const voice = said => ({ type: 'audio', audio: { id: 'sim-voice:' + Buffer.from(said).toString('base64url'), mime_type: 'audio/ogg; codecs=opus', voice: true } });
export const text = body => ({ type: 'text', text: { body } });
export const button = id => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: id } } });
export const image = (which, caption = '') => ({ type: 'image', image: { id: 'sim-image:' + which, mime_type: 'image/png', caption } });

export async function send(m, base = BASE) {
  const r = await fetch(`${base}/api/whatsapp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wrap(m)) });
  if (!r.ok) throw new Error(`webhook HTTP ${r.status}`);
  return (await (await fetch(`${base}/api/whatsapp/outbox`)).json()).messages;
}
const show = (label, out) => { if (quiet) return; console.log(`\n👤 ${label}`); for (const m of out) console.log(m.type === 'audio' ? `   🔊 [voice note ${m.audio.bytes} bytes]` : m.type === 'interactive' ? `   🤖 ${m.interactive.body.text.split('\n')[0]} … [${m.interactive.action.buttons.map(b => b.reply.title).join(' | ')}]` : `   🤖 ${m.text.body.replace(/\n/g, '\n      ')}`); };

export const JOURNEY = [
  ['"Namaste"', text('Namaste')],
  ['[taps] हाँ, शुरू करें', button('consent_yes')],
  ['[claim screenshot]', image('claim')],
  ['🎙 haan sahi hai', voice('haan sahi hai')],
  ['🎙 complaint band ho gayi par paise nahi aaye', voice('Complaint band ho gayi, par paise nahi aaye')],
  ['🎙 haan', voice('haan')],
  ['🎙 ruko, kal ek payment aaya tha…', voice('ruko, kal ek payment aaya tha, PF tha ya salary pata nahi')],
  ['[bank passbook photo]', image('passbook', 'bank passbook')],
  ['🎙 haan', voice('haan')],
  ['🎙 haan bana do', voice('haan bana do')],
  ['🎙 Syndicate Bank', voice('Syndicate Bank')],
  ['🎙 Ramesh Kumar Yadav', voice('Ramesh Kumar Yadav')],
  ['🎙 R. K. Yadav', voice('R. K. Yadav')],
  ['🎙 file kar diya, number EPFIGMS/E/2026/0012345', voice('file kar diya, number EPFIGMS/E/2026/0012345')],
  ['🎙 haan', voice('haan')],
  ['"mera data hatao"', text('mera data hatao')],
];
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [label, m] of JOURNEY) show(label, await send(m));
}
