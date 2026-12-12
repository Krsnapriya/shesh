// A small WebSocket (RFC 6455) server side, enough for Exotel's Voicebot stream: text frames, fragmentation, ping/pong,
// close. No dependencies, like the rest of the server. Also exports the frame encoder/decoder for the tests' client.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 2 * 1024 * 1024;   // Exotel sends ~100 ms of audio per message; anything near this is not Exotel

export function encodeFrame(opcode, payload, mask = false) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
  const n = data.length, head = [0x80 | opcode];
  const m = mask ? 0x80 : 0;
  if (n < 126) head.push(m | n);
  else if (n < 65536) head.push(m | 126, n >> 8, n & 255);
  else { head.push(m | 127); const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); head.push(...b); }
  if (!mask) return Buffer.concat([Buffer.from(head), data]);
  const key = Buffer.from([1, 2, 3, 4].map(() => Math.floor(Math.random() * 256)));
  const out = Buffer.from(data); for (let i = 0; i < out.length; i++) out[i] ^= key[i & 3];
  return Buffer.concat([Buffer.from(head), key, out]);
}

/* Incremental frame parser: feed bytes, get complete frames { fin, opcode, payload }. */
export function frameParser(requireMask) {
  let buf = Buffer.alloc(0);
  return function feed(chunk) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    const frames = [];
    for (;;) {
      if (buf.length < 2) break;
      const fin = !!(buf[0] & 0x80), opcode = buf[0] & 0x0f, masked = !!(buf[1] & 0x80);
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) break; const big = buf.readBigUInt64BE(2); if (big > BigInt(MAX_MESSAGE)) throw new Error('frame too large'); len = Number(big); off = 10; }
      if (len > MAX_MESSAGE) throw new Error('frame too large');
      if (requireMask && !masked) throw new Error('client frames must be masked');
      const keyLen = masked ? 4 : 0;
      if (buf.length < off + keyLen + len) break;
      let payload = Buffer.from(buf.subarray(off + keyLen, off + keyLen + len));
      if (masked) { const key = buf.subarray(off, off + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= key[i & 3]; }
      frames.push({ fin, opcode, payload });
      buf = buf.subarray(off + keyLen + len);
    }
    return frames;
  };
}

/* Accept an HTTP upgrade. Returns a connection: { send(text), close(code), onMessage, onClose } or null if refused. */
export function acceptWebSocket(req, socket, head) {
  const key = req.headers['sec-websocket-key'];
  if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key) { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return null; }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const conn = { open: true, onMessage: () => {}, onClose: () => {} };
  const feed = frameParser(true);
  let parts = [], partOp = 0, size = 0;
  const finish = (code = 1000) => {
    if (!conn.open) return; conn.open = false;
    try { const b = Buffer.alloc(2); b.writeUInt16BE(code); socket.write(encodeFrame(8, b)); } catch { /* gone */ }
    socket.end(); conn.onClose(code);
  };
  conn.send = text => { if (conn.open) socket.write(encodeFrame(1, text)); };
  conn.close = code => finish(code);
  const onData = chunk => {
    let frames; try { frames = feed(chunk); } catch { return finish(1009); }
    for (const f of frames) {
      if (f.opcode === 8) return finish(1000);
      if (f.opcode === 9) { socket.write(encodeFrame(10, f.payload)); continue; }
      if (f.opcode === 10) continue;
      if (f.opcode === 1 || f.opcode === 2) { parts = [f.payload]; partOp = f.opcode; size = f.payload.length; }
      else if (f.opcode === 0) { parts.push(f.payload); size += f.payload.length; }
      if (size > MAX_MESSAGE) return finish(1009);
      if (f.fin && parts.length) { const msg = Buffer.concat(parts); parts = []; size = 0; if (partOp === 1) { try { conn.onMessage(msg.toString('utf8')); } catch (e) { console.error('ws: handler', e?.message); } } }
    }
  };
  socket.on('data', onData);
  socket.on('close', () => { if (conn.open) { conn.open = false; conn.onClose(1006); } });
  socket.on('error', () => { /* close follows */ });
  if (head?.length) onData(head);
  return conn;
}
