export const DEMO_DATE = '2026-11-13';
export const DEMO_EVIDENCE = Object.freeze({
  id:'doc-epfo-fiction-001', fictional:true, claimId:'DEMO-PF-01', amount:48500,
  settledDate:'2026-11-10', disposedDate:'2026-11-12', status:'Settled', grievanceStatus:'Disposed',
  reply:'Your withdrawal claim has been settled.', label:'Fictional EPFO-style response',
});
export const MONTH_HI = {'01':'जनवरी','02':'फ़रवरी','03':'मार्च','04':'अप्रैल','05':'मई','06':'जून','07':'जुलाई','08':'अगस्त','09':'सितंबर','10':'अक्टूबर','11':'नवंबर','12':'दिसंबर'};
export function spokenDate(iso) {if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||''))return 'तारीख स्पष्ट नहीं';let [y,m,d]=iso.split('-');return `${Number(d)} ${MONTH_HI[m]||m} ${y}`;}
export const rupees = n=>`₹${Number(n).toLocaleString('en-IN')}`;

// What Vision reads from the fictional sample images (sample-screenshot.png, sample-passbook*.png, sample-epfo.png).
// One copy, used by the test stand-in (providers/mock.mjs) and by the web app when no reader is available. Always labelled as sample values.
const row = (date, description, credit, debit) => ({ date, description, credit: credit ?? null, debit: debit ?? null });
export const SAMPLE_READS = Object.freeze({
  document: { amount: 48500, status: 'Settled', settledDate: '2026-11-10', grievanceStatus: 'Disposed', disposedDate: '2026-11-12', claimId: 'DEMO0012345', remarks: null, fictional: true },
  epfo: { payouts: [
    { label: 'PF final settlement (Form 19)', type: 'pf', amount: 31200, settledDate: '2026-11-10', status: 'Settled' },
    { label: 'Pension withdrawal benefit (Form 10C)', type: 'pension', amount: 17300, settledDate: '2026-11-12', status: 'Settled' } ] },
  passbook1: { bank: 'Demo Bank (fictional)', transactions: [
    row('2026-10-12', 'NEFT-SAL-ACME TEXTILES OCT', 18200), row('2026-10-20', 'UPI/GROCERY', null, 640), row('2026-11-02', 'UPI/ELECTRICITY', null, 1150),
    row('2026-11-08', 'UPI/RECHARGE', null, 299), row('2026-11-12', 'NEFT-SAL-ACME TEXTILES NOV', 18200), row('2026-11-13', 'ATM WDL', null, 2000),
    row('2026-11-18', 'UPI/SCHOOL FEE', null, 1500), row('2026-11-21', 'UPI/MEDICAL', null, 410), row('2026-11-25', 'INT.CR SB', 62) ] },
  passbook2: { bank: 'Demo Bank (fictional)', transactions: [
    row('2026-10-12', 'NEFT-SAL-ACME TEXTILES OCT', 18200), row('2026-11-02', 'UPI/ELECTRICITY', null, 1150), row('2026-11-12', 'NEFT-SAL-ACME TEXTILES NOV', 18200),
    row('2026-11-13', 'NEFT EPFO PF SETTL DEMO-PF-01A', 31200), row('2026-11-15', 'ATM WDL', null, 2000), row('2026-11-21', 'UPI/MEDICAL', null, 410), row('2026-11-28', 'UPI/GROCERY', null, 640) ] },
});
