import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { cleanName, cleanPhone } from '../lib/names.js';
import { OtpStore } from '../lib/otp.js';
import { sarvamVoice, closeness } from '../lib/voice.js';
import http from 'node:http';
import { matches, byRule, group } from '../lib/spelling.js';

test('names', () => {
  assert.equal(cleanName(' aarav ').name, 'Aarav');
  assert.equal(cleanName('આરવ').name, 'આરવ');
  for (const bad of ['', 'A', 'Aarav Shah', '<b>', 'R2D2', 'x'.repeat(15), 'chutiya']) assert.ok(cleanName(bad).error, bad);
});
test('phones', () => {
  for (const ok of ['9876543210', '+91 98765 43210', '09876543210']) assert.equal(cleanPhone(ok).phone, '919876543210');
  for (const bad of ['1234567890', '98765', '+14155550123']) assert.ok(cleanPhone(bad).error);
});
test('code limits', async () => {
  let now = 1e12; const s = new OtpStore({ send: async () => {}, now: () => now });
  const who = { name: 'Aarav', phone: '919876543210', ip: 'x' };
  const a = await s.start(who);
  assert.equal((await s.start(who)).status, 429, 'cooldown');
  const wrong = a.code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal(s.verify(a.id, wrong).status, 400);
  assert.equal(s.verify(a.id, a.code).status, 429, 'locked after five wrong tries');
  now += 31e3; const b = await s.start(who); now += 6 * 60e3;
  assert.equal(s.verify(b.id, b.code).status, 410, 'expired');
});
test('demo mode is refused in production', () => assert.throws(() => createApp({ env: { NODE_ENV: 'production' } }), /not allowed/));
test('full flow', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-')), signups = path.join(dir, 's.jsonl');
  const srv = createApp({ env: {}, signups }).listen(0); t.after(() => srv.close());
  const base = `http://localhost:${srv.address().port}`;
  const post = async (u, b) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, ...await r.json() }; };
  assert.equal((await post('/api/otp/send', { name: 'Aarav', phone: '9876543210' })).field, 'consent');
  const s = await post('/api/otp/send', { name: 'aarav', phone: '9876543210', consent: true });
  const v = await post('/api/otp/verify', { id: s.id, code: s.demoCode });
  assert.equal(v.name, 'Aarav'); assert.equal(v.number, 77);
  assert.equal((await post('/api/otp/verify', { id: s.id, code: s.demoCode })).status, 410, 'code works once');
  assert.match(fs.readFileSync(signups, 'utf8'), /919876543210/);
});
test('the page can load what it needs to make the video', async t => {
  const srv = createApp({ env: {}, signups: path.join(os.tmpdir(), 'unused') }).listen(0); t.after(() => srv.close());
  const base = `http://localhost:${srv.address().port}`, page = await (await fetch(base)).text();
  const { imports } = JSON.parse(/<script type="importmap">(.*?)<\/script>/s.exec(page)[1]);
  for (const url of ['/keepsake.js', ...Object.values(imports)]) {
    const r = await fetch(base + url); await r.arrayBuffer();
    assert.equal(r.status, 200, url); assert.match(r.headers.get('content-type'), /javascript/, url);
  }
});
test('spoken name through Sarvam', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-')), calls = [], heard = []; let broken = 0;
  const fake = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    calls.push({ url: req.url, key: req.headers['api-subscription-key'], body });
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (broken-- > 0) return send(500, { error: { message: 'down' } });
    if (req.url.startsWith('/voices?')) return send(200, { data: { voices: [{ id: 'svc-old', name: 'Shubhman gill2', status: 'active' }, { id: 'svc-new', name: 'Shubhman New', status: 'active' }] } });
    if (req.url === '/transliterate') return send(200, { transliterated_text: { Aarav: 'आरव', Hetvi: 'हेतवी', Zeel: 'ज़ील' }[JSON.parse(body).input] ?? 'ध्रुव' });
    if (req.url === '/speech-to-text') return send(200, { transcript: heard.shift() ?? 'हे आरव' });
    send(200, { audio_b64: Buffer.from('audio').toString('base64') });
  }).listen(0); t.after(() => fake.close());
  const env = { SARVAM_API_KEY: 'k', SARVAM_URL: `http://localhost:${fake.address().port}` };
  const srv = createApp({ env, signups: path.join(dir, 's.jsonl'), voice: sarvamVoice({ env, cache: path.join(dir, 'c'), pause: 5 }) }).listen(0); t.after(() => srv.close());
  const base = `http://localhost:${srv.address().port}`;
  const post = async (u, b) => (await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
  const join = async (name, phone) => { const s = await post('/api/otp/send', { name, phone, consent: true }); return { ...await post('/api/otp/verify', { id: s.id, code: s.demoCode }), spoken: s.spoken }; };
  const a = await join('aarav', '9876543210');
  assert.equal(await (await fetch(base + a.spoken)).text(), 'audio');
  const made = calls.filter(c => c.url === '/voices/clone');
  assert.equal(made.length, 1); assert.equal(made[0].key, 'k');
  assert.match(made[0].body, /svc-new/); assert.match(made[0].body, /हे आरव!/); assert.match(made[0].body, /hi-IN/);
  assert.ok(!calls.some(c => c.body.includes('9876543210')), 'phone number is never sent');
  await fetch(base + (await join('Aarav', '9876543211')).spoken);
  assert.equal(calls.filter(c => c.url === '/voices/clone').length, 1, 'same name is made once');
  heard.push('हे कुछ और', 'हे योग', 'हे ज़ील', 'હેઝીલ', 'हे ज़ील', 'હે ઝીલ');
  assert.equal(await (await fetch(base + (await join('Zeel', '9876543214')).spoken)).text(), 'audio');
  assert.deepEqual(calls.filter(c => c.url === '/voices/clone').slice(1).map(c => /(hi|gu|en)-IN/.exec(c.body)[1]), ['hi', 'hi', 'gu'], 'tries again until the name is heard right');
  heard.push(...Array(20).fill('हे कुछ और'));
  assert.equal((await fetch(base + (await join('Zeel', '9876543215')).spoken)).status, 200, 'a confirmed take is reused');
  heard.length = 0; heard.push(...Array(20).fill('हे कुछ और'));
  assert.equal((await fetch(base + (await join('Dhruv', '9876543216')).spoken)).status, 404, 'a wrong name is not played');
  heard.length = 0;
  broken = 1;
  assert.equal(await (await fetch(base + (await join('Hetvi', '9876543213')).spoken)).text(), 'audio', 'one failure is retried');
  broken = 99;
  const d = await join('Dhruv', '9876543212');
  assert.equal(d.name, 'Dhruv', 'sign-up still works'); assert.equal((await fetch(base + d.spoken)).status, 404);
  assert.equal((await fetch(base + '/api/spoken-name/nope')).status, 404);
});
test('checking a spoken name', () => {
  for (const [heard, name] of [['हे शुभमन।', 'शुभमन'], ['हे हेत्वी', 'हेतवी'], ['हेज़ील।', 'ज़ील'], ['हे झील', 'ज़ील'], ['Hey આરવ!', 'आरव']]) assert.equal(closeness(heard, name), 1, heard);
  for (const [heard, name] of [['हे शुभमान', 'शुभमन'], ['हे धोनी', 'ध्वनि'], ['हे योग', 'युग'], ['हे यक्ष', 'यक्षा'], ['हे यक्ष', 'अक्ष'], ['हे प्रत्यक्ष प', 'प्रत्यक्ष'], ['', 'आरव']]) assert.ok(closeness(heard, name) < 1, heard);
  assert.ok(closeness('हे जनिल', 'जैनिल') > closeness('हे चैनल', 'जैनिल'), 'closer take scores higher');
});
test('spelling check', () => {
  const list = JSON.parse(fs.readFileSync(new URL('../data/name-spellings.json', import.meta.url)));
  const odd = Object.entries(list).filter(([n, h]) => !matches(n, h)).map(([n]) => n);
  assert.ok(odd.length < 8, 'too many good spellings rejected: ' + odd);
  for (const [n, h] of [['Hridaan', 'ह्रदय'], ['Rutvij', 'ऋत्विक'], ['Mahek', 'महक']]) assert.ok(!matches(n, h), n);
  for (const n of Object.keys(list)) assert.ok(/^[\u0900-\u097F]+$/.test(byRule(n)), n);
  assert.equal(byRule('Hridaan'), 'हृदान'); assert.equal(byRule('Mahek'), 'महेक'); assert.equal(byRule('Rutvij'), 'रुत्विज');
});
test('same name typed differently shares a clip, and approved clips always play', async () => {
  for (const [a, b] of [['Aarav', 'Arav'], ['Dhwani', 'Dhvani'], ['Yaksha', 'yakshaa'], ['Riya', 'Ria'], ['Pooja', 'Puja']]) assert.equal(group(a), group(b), a);
  for (const [a, b] of [['Yaksh', 'Yaksha'], ['Daksha', 'Yaksha'], ['Asha', 'Asa'], ['आरव', 'आर्या']]) assert.notEqual(group(a), group(b), a);
  const approved = fs.mkdtempSync(path.join(os.tmpdir(), 'ok-'));
  fs.writeFileSync(path.join(approved, 'yaksha.mp3'), 'approved clip');
  const say = sarvamVoice({ env: { SARVAM_URL: 'http://127.0.0.1:1', SARVAM_API_KEY: 'x' }, cache: approved, approved });
  assert.equal(String(await say('Yaksha')), 'approved clip');
  assert.equal(String(await say('Yakshaa')), 'approved clip');
});
