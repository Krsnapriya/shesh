// Anonymous activity for the site owner: page views and which buttons or links were pressed. No names, no typed text,
// no IP address (the server keeps only device type and country). A random session id lives in this tab only.
// Beta testers who tick the opt-in on the test page also send what they typed there, with secrets removed.
const KEY = 'shesh-sid';
let sid = '';
try { sid = sessionStorage.getItem(KEY) || ''; if (!sid) { sid = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join(''); sessionStorage.setItem(KEY, sid); } } catch { sid = 'nostorage' + Date.now().toString(36); }

export function track(action, detail = '', extra = {}) {
  const body = JSON.stringify({ sid, page: location.pathname + (location.hash || '').slice(0, 20), action, detail: String(detail || '').slice(0, 160), ...extra });
  try { if (navigator.sendBeacon?.('/api/activity', new Blob([body], { type: 'application/json' }))) return; } catch { /* fall back */ }
  fetch('/api/activity', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

const label = el => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.id || '').replace(/\s+/g, ' ').trim().slice(0, 60);
document.addEventListener('click', e => {
  const el = e.target.closest?.('button, a, [role=tab], [role=button], summary, select');
  if (!el || el.closest('[data-no-track]')) return;
  track(el.tagName === 'A' ? 'link' : 'click', label(el));
}, true);
document.addEventListener('change', e => {
  const el = e.target; if (el?.tagName !== 'SELECT' || el.closest('[data-no-track]')) return;
  track('choose', `${el.getAttribute('aria-label') || el.id}: ${el.selectedOptions?.[0]?.textContent?.trim().slice(0, 60) || ''}`);
}, true);
track('view', document.title.slice(0, 80));
window.sheshTrack = track;
