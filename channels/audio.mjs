// Audio helpers for the Exotel stream: WAV in/out, 8 kHz resampling, mu-law, and end-of-turn detection.
// Pure functions, no dependencies (an MP3 clip, from Gemini's voice, goes through ffmpeg if it is installed).

/* WAV bytes → mono 16-bit samples and their rate. PCM 8/16/24/32-bit and 32-bit float. */
export function wavToPcm(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let off = 12, fmt = null, data = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4), body = off + 8;
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === 'data') { data = buf.subarray(body, Math.min(buf.length, body + size)); break; }
    off = body + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('WAV without fmt or data');
  const fmtCode = fmt.format === 0xfffe ? (fmt.bits === 32 ? 3 : 1) : fmt.format;   // WAVE_FORMAT_EXTENSIBLE
  const bps = fmt.bits / 8, frames = Math.floor(data.length / (bps * fmt.channels)), out = new Int16Array(frames);
  const read = i => fmtCode === 3 ? Math.max(-1, Math.min(1, data.readFloatLE(i))) * 32767
    : fmt.bits === 16 ? data.readInt16LE(i) : fmt.bits === 8 ? (data[i] - 128) << 8 : fmt.bits === 24 ? data.readIntLE(i, 3) >> 8 : data.readInt32LE(i) >> 16;
  for (let f = 0; f < frames; f++) { let s = 0; for (let c = 0; c < fmt.channels; c++) s += read((f * fmt.channels + c) * bps); out[f] = Math.round(s / fmt.channels); }
  return { rate: fmt.rate, samples: out };
}

/* Resample with a moving-average low-pass first when going down (keeps speech intelligible at 8 kHz without aliasing
 * hiss), then linear interpolation. */
export function resample(samples, from, to) {
  if (from === to) return samples;
  let src = samples;
  if (to < from) {
    const w = Math.max(1, Math.round(from / to)); const lp = new Int16Array(samples.length); let acc = 0;
    for (let i = 0; i < samples.length; i++) { acc += samples[i]; if (i >= w) acc -= samples[i - w]; lp[i] = Math.round(acc / Math.min(i + 1, w)); }
    src = lp;
  }
  const n = Math.floor(src.length * to / from), out = new Int16Array(n), step = from / to;
  for (let i = 0; i < n; i++) { const x = i * step, j = Math.floor(x), t = x - j; const a = src[j] ?? 0, b = src[j + 1] ?? a; out[i] = Math.round(a + (b - a) * t); }
  return out;
}

export function pcmToWav(samples, rate) {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
export const pcmBytes = samples => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
export const bytesToPcm = b => { const c = Buffer.from(b); return new Int16Array(c.buffer, c.byteOffset, Math.floor(c.length / 2)); };

// G.711 mu-law
export function mulawDecode(b) {
  const out = new Int16Array(b.length);
  for (let i = 0; i < b.length; i++) { const u = ~b[i] & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f; let s = ((man << 3) + 0x84) << exp; s -= 0x84; out[i] = sign ? -s : s; }
  return out;
}
export function mulawEncode(samples) {
  const out = Buffer.alloc(samples.length);
  for (let i = 0; i < samples.length; i++) {
    let s = samples[i]; const sign = s < 0 ? 0x80 : 0; if (sign) s = -s; s = Math.min(32635, s) + 0x84;
    let exp = 7; for (let m = 0x4000; (s & m) === 0 && exp > 0; m >>= 1) exp--;
    out[i] = ~(sign | (exp << 4) | ((s >> (exp + 3)) & 0x0f)) & 0xff;
  }
  return out;
}

/* Split outgoing audio into messages: each a multiple of 320 bytes (20 ms of 8 kHz 16-bit), the last padded with
 * silence, at least 3200 bytes, as Exotel asks. */
export function chunkAudio(bytes, size = 3200, unit = 320, silence = 0) {
  const pad = (Math.ceil(Math.max(bytes.length, size) / unit) * unit) - bytes.length;
  const all = pad ? Buffer.concat([bytes, Buffer.alloc(pad, silence)]) : bytes;
  const out = []; for (let i = 0; i < all.length; i += size) out.push(all.subarray(i, i + size));
  if (out.length > 1 && out.at(-1).length < size) { const last = out.pop(); out[out.length - 1] = Buffer.concat([out.at(-1), last]); }
  return out;
}

/* End of turn by energy, on 20 ms frames: speech starts after 3 loud frames; the turn ends after `endMs` of quiet
 * once speech started, at `maxMs`, or as "no input" if nothing was said within `waitMs`. The threshold follows the
 * line's own noise floor. Pure: push frames, read the result. */
export function endpointer({ rate = 8000, endMs = 900, maxMs = 25000, waitMs = 6000, minRms = 350 } = {}) {
  const frame = rate / 50; let pending = new Int16Array(0);
  let floor = 0, frames = 0, loudRun = 0, quietMs = 0, started = false, heardMs = 0, done = null; const kept = [], pre = [];   // pre: the last 200 ms before speech, so the first syllable is not cut
  return {
    push(samples) {
      if (done) return done;
      const all = new Int16Array(pending.length + samples.length); all.set(pending); all.set(samples, pending.length);
      let i = 0;
      for (; i + frame <= all.length && !done; i += frame) {
        const f = all.subarray(i, i + frame); let e = 0; for (const s of f) e += s * s; const rms = Math.sqrt(e / frame);
        frames++; const loud = rms > Math.max(minRms, floor * 3);
        if (!loud) floor = floor * 0.95 + rms * 0.05;   // the line's noise, learned from quiet frames only
        if (started) { kept.push(Int16Array.from(f)); heardMs += 20; quietMs = loud ? 0 : quietMs + 20; if (quietMs >= endMs) done = { reason: 'end' }; else if (heardMs >= maxMs) done = { reason: 'max' }; }
        else { loudRun = loud ? loudRun + 1 : 0; pre.push(Int16Array.from(f)); if (pre.length > 10) pre.shift(); if (loudRun >= 3) { started = true; heardMs = pre.length * 20; kept.push(...pre); } else if (frames * 20 >= waitMs) done = { reason: 'silence' }; }
      }
      pending = all.slice(i);
      if (done && done.reason !== 'silence') { const n = kept.reduce((t, k) => t + k.length, 0); const pcm = new Int16Array(n); let o = 0; for (const k of kept) { pcm.set(k, o); o += k.length; } done.pcm = pcm; }
      return done;
    },
    get started() { return started; },
    // What was said so far (a key ended the turn early), or null if speech never started.
    take() { if (!started) return null; const n = kept.reduce((t, k) => t + k.length, 0); const pcm = new Int16Array(n); let o = 0; for (const k of kept) { pcm.set(k, o); o += k.length; } return pcm; },
  };
}
