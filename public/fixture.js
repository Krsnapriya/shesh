export const DEMO_DATE = '2026-11-13';
export const DEMO_EVIDENCE = Object.freeze({
  id:'doc-epfo-fiction-001', fictional:true, claimId:'DEMO-PF-01', amount:48500,
  settledDate:'2026-11-10', disposedDate:'2026-11-12', status:'Settled', grievanceStatus:'Disposed',
  reply:'Your withdrawal claim has been settled.', label:'Fictional EPFO-style response',
});
export const MONTH_HI = {'01':'जनवरी','02':'फ़रवरी','03':'मार्च','04':'अप्रैल','05':'मई','06':'जून','07':'जुलाई','08':'अगस्त','09':'सितंबर','10':'अक्टूबर','11':'नवंबर','12':'दिसंबर'};
export function spokenDate(iso) {if(!/^\d{4}-\d{2}-\d{2}$/.test(iso||''))return 'तारीख स्पष्ट नहीं';let [y,m,d]=iso.split('-');return `${Number(d)} ${MONTH_HI[m]||m} ${y}`;}
export const rupees = n=>`₹${Number(n).toLocaleString('en-IN')}`;
