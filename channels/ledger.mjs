// CaseLedger: one append-only, hash-chained list of events per case. The case itself is never stored; it is folded
// from these events by public/resolution.js, so every status can be traced to who recorded what, and when.
//  - Each event's hash covers a canonical (sorted-key) serialisation of the event and the previous hash: editing,
//    deleting or reordering any stored event makes verify() fail.
//  - append() takes the sequence number the writer last saw and refuses if someone else appended in between
//    (an officer action and a callback racing on shared storage must not overwrite each other).
//  - An event that breaks the case rules (wrong actor, out of order) is refused before it is stored.
// Storage: channels/store.mjs (encrypted at rest when SESSION_KEY is set, shared via Upstash in production).
import { createHash, randomBytes } from 'node:crypto';
import * as store from './store.mjs';
import { foldCase } from '../public/resolution.js';

const NS = 'case', INDEX = 'case-index', TTL = Number(process.env.CASE_RETENTION_DAYS || 90) * 86400;

export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
const hashOf = (e, prev) => createHash('sha256').update(prev + '|' + canonical({ seq: e.seq, at: e.at, actor: e.actor, type: e.type, data: e.data })).digest('hex');

export function verify(events) {
  let prev = 'genesis';
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.seq !== i || e.prev !== prev || e.hash !== hashOf(e, prev)) return { ok: false, brokenAt: i };
    prev = e.hash;
  }
  return { ok: true, head: prev, length: events.length };
}

export function newCaseId(now = new Date()) {
  return `SH-${now.toISOString().slice(2, 10).replaceAll('-', '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function read(caseId) { return (await store.loadAny(NS, caseId)) || []; }

// Append one event. expectedSeq = number of events the writer saw. Returns the stored event and the folded case.
export async function append(caseId, { actor, type, data = {}, at = new Date().toISOString() }, expectedSeq) {
  // Compare-and-set (store.updateAny): two writers at once cannot both append on top of the same event.
  let e, folded;
  const next = await store.updateAny(NS, caseId, cur => {
    const events = cur || [];
    if (expectedSeq !== undefined && expectedSeq !== events.length) { const err = new Error('The case changed since you loaded it. Reload and try again.'); err.status = 409; throw err; }
    const chain = verify(events);
    if (!chain.ok) { const err = new Error(`Case ledger failed verification at event ${chain.brokenAt}`); err.status = 500; throw err; }
    // Time never runs backwards in a ledger, even if a client clock does.
    const last = events[events.length - 1]; let when = at;
    if (last && when < last.at) when = last.at;
    e = { seq: events.length, at: when, actor, type, data: JSON.parse(JSON.stringify(data)), prev: events.length ? last.hash : 'genesis' };
    const n = [...events, e];
    try { folded = foldCase(n); } catch (x) { const err = new Error(x.message); err.status = 422; throw err; }
    e.hash = hashOf(e, e.prev);
    return n;
  }, TTL);
  if (type === 'intake') await addToIndex(caseId);
  return { event: e, case: folded, events: next };
}

async function addToIndex(caseId) {
  await store.updateAny(INDEX, 'all', cur => { const ids = cur || []; if (!ids.includes(caseId)) ids.unshift(caseId); return ids.slice(0, 500); }, TTL);
}
// The citizen's right to erase: drops the whole case and its index entry (used when a caller says "delete my data").
export async function erase(caseId) {
  await store.forgetAny(NS, caseId);
  await store.updateAny(INDEX, 'all', ids => (ids || []).filter(x => x !== caseId), TTL);
}
export async function list() { return (await store.loadAny(INDEX, 'all')) || []; }
