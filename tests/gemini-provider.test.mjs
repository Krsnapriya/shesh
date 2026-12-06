import test from 'node:test';
import assert from 'node:assert/strict';
import { createGemini, readOutput, parseJSON } from '../providers/gemini.mjs';

// A fake network: records each request and answers with the given body.
function fakeFetch(reply, status = 200) {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: status < 400, status, json: async () => reply }; };
  return { fn, calls };
}
const textReply = (obj) => ({ id: 'x', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(obj) }] }] });

test('requests go to the Interactions endpoint with the key in a header, never the URL', async () => {
  const f = fakeFetch(textReply({ kind: 'nonreceipt', confidence: 0.9 }));
  const g = createGemini({ key: 'test-key', fetchImpl: f.fn });
  await g.understand('system', 'Worker said: paisa nahi aaya');
  assert.equal(f.calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(f.calls[0].init.headers['x-goog-api-key'], 'test-key');
  assert.ok(!f.calls[0].url.includes('test-key'));
  assert.equal(f.calls[0].body.model, 'gemini-3.8-flash');
  assert.equal(f.calls[0].body.response_format.mime_type, 'application/json');
  assert.equal(f.calls[0].body.input[0].type, 'user_input');
});

test('reads JSON from the output steps and ignores the echoed input', () => {
  const resp = { input: [{ type: 'user_input', content: [{ type: 'text', text: '{"kind":"WRONG"}' }] }], steps: [{ content: [{ type: 'text', text: '{"kind":"yes"}' }] }] };
  assert.deepEqual(parseJSON(readOutput(resp).text, 't'), { kind: 'yes' });
});

test('also reads the older generateContent shape', () => {
  const resp = { candidates: [{ content: { parts: [{ text: '{"text":"నమస్తే"}' }, { inlineData: { mimeType: 'audio/wav', data: 'UklGRg==' } }] } }] };
  const out = readOutput(resp);
  assert.equal(parseJSON(out.text, 't').text, 'నమస్తే');
  assert.equal(out.audio, 'UklGRg==');
});

test('speech comes back as WAV and asks for the configured voice', async () => {
  const f = fakeFetch({ steps: [{ content: [{ type: 'audio', mime_type: 'audio/wav', data: 'UklGRg==' }] }] });
  const g = createGemini({ key: 'k', fetchImpl: f.fn, voice: 'Kore' });
  const out = await g.speak('नमस्ते');
  assert.deepEqual(out, { audio: 'UklGRg==', codec: 'wav' });
  assert.equal(f.calls[0].body.model, 'gemini-3.8-flash-tts');
  assert.equal(f.calls[0].body.response_format.type, 'audio');
  assert.deepEqual(f.calls[0].body.generation_config.speech_config, [{ voice: 'Kore' }]);
});

test('no audio in the reply is an error, not silence', async () => {
  const f = fakeFetch(textReply({}));
  await assert.rejects(createGemini({ key: 'k', fetchImpl: f.fn }).speak('x'), /no audio/);
});

test('transcription sends the recording inline and keeps only known language codes', async () => {
  const f = fakeFetch(textReply({ transcript: 'पैसा नहीं आया', language_code: 'xx-YY', language_probability: 0.8 }));
  const g = createGemini({ key: 'k', fetchImpl: f.fn });
  const out = await g.transcribe(Buffer.from('abc'), 'audio/mp4;codecs=mp4a', 'auto', ['hi-IN', 'te-IN']);
  assert.equal(out.transcript, 'पैसा नहीं आया');
  assert.equal(out.language_code, null);
  const audio = f.calls[0].body.input[0].content.find((c) => c.type === 'audio');
  assert.equal(audio.mime_type, 'audio/m4a');
  assert.equal(audio.data, Buffer.from('abc').toString('base64'));
});

test('a quota error is flagged so every channel switches to the browser', async () => {
  const f = fakeFetch({ error: { message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED' } }, 429);
  await assert.rejects(createGemini({ key: 'k', fetchImpl: f.fn }).translate('a', 'hi-IN', 'te-IN'), (e) => e.providerDown === true && e.status === 429);
});

test('a non-quota error is not mistaken for running out', async () => {
  const f = fakeFetch({ error: { message: 'Invalid argument' } }, 400);
  await assert.rejects(createGemini({ key: 'k', fetchImpl: f.fn }).translate('a', 'hi-IN', 'te-IN'), (e) => !e.providerDown && e.status === 502);
});

test('images are sent as inline data with their own type', async () => {
  const f = fakeFetch(textReply({ amount: 48500 }));
  const out = await createGemini({ key: 'k', fetchImpl: f.fn }).readImage('read it', 'data:image/png;base64,iVBORw0=');
  assert.equal(out.amount, 48500);
  const img = f.calls[0].body.input[0].content.find((c) => c.type === 'image');
  assert.deepEqual(img, { type: 'image', data: 'iVBORw0=', mime_type: 'image/png' });
});

test('an invalid key (Google sends errors as an array) also switches to the browser', async () => {
  const f = fakeFetch([{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }], 400);
  await assert.rejects(createGemini({ key: 'k', fetchImpl: f.fn }).speak('x'), (e) => e.providerDown === true && /API key not valid/.test(e.message));
});
