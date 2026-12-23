document.getElementById('wipe')?.addEventListener('click', () => {
  let n = 0;
  for (const store of [localStorage, sessionStorage]) for (const k of Object.keys(store)) if (/^shesh/i.test(k)) { store.removeItem(k); n++; }
  document.getElementById('wipeMsg').textContent = n ? `Deleted ${n} item(s) from this browser.` : 'Nothing from Shesh was stored in this browser.';
});
