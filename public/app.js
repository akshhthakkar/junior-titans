import { Greeting, fetchName } from './greeting.js';
import { makeVideo, videoFile, canShare, shareVideo, saveVideo, warmUp } from './keepsake.js';
const $ = id => document.getElementById(id);
const state = { name: '', id: null };
let ctx;
const loading = Greeting.preload(); // the fixed message downloads while the form is filled in

async function post(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, ...await r.json() };
  } catch { return { error: 'No connection. Check your internet and try again.' }; }
}
function show(id) {
  $('join').dataset.step = id;
  for (const s of document.querySelectorAll('.step')) s.hidden = s.id !== id;
  $(id).querySelector('input').focus();
}
async function busy(form, text, job) {
  const b = form.querySelector('button:not([type])'), old = b.textContent;
  b.disabled = true; b.textContent = text;
  try { return await job(); } finally { b.disabled = false; b.textContent = old; }
}

$('name').addEventListener('input', () => { $('name-err').textContent = ''; });
$('step-name').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('name').value.trim();
  const err = !v ? 'Enter a first name.' : /\s/.test(v) ? 'Enter just the first name, without spaces.'
    : !/^\p{L}[\p{L}\p{M}'’-]+$/u.test(v) ? 'Use at least 2 letters, and no numbers or symbols.' : '';
  $('name-err').textContent = err; if (err) return;
  state.name = v[0].toLocaleUpperCase() + v.slice(1); show('step-phone');
});

async function sendCode() {
  const r = await post('/api/otp/send', { name: state.name, phone: $('phone').value, consent: $('consent').checked });
  if (r.ok) {
    state.id = r.id; state.name = r.name; state.voice = fetchName(r.spoken); warmUp();
    $('sent').textContent = `Sent to +91 ${$('phone').value.replace(/\D/g, '').slice(-10)}`;
    $('demo').hidden = !r.demoCode;
    $('demo').textContent = r.demoCode ? `Demo mode: no SMS was sent, so the code is filled in for you.` : '';
    $('code').value = r.demoCode || '';
  }
  return r;
}
$('step-phone').addEventListener('submit', async e => {
  e.preventDefault(); $('phone-err').textContent = '';
  const r = await busy(e.target, 'Sending code', sendCode);
  if (r.ok) return show('step-code');
  if (r.field === 'name') { show('step-name'); $('name-err').textContent = r.error; }
  else $('phone-err').textContent = r.error;
});
$('resend').addEventListener('click', async () => { const r = await sendCode(); $('code-err').textContent = r.error || ''; });
for (const b of document.querySelectorAll('[data-back]')) b.addEventListener('click', () => show(b.dataset.back));

// A looping clip too quiet to hear, started by the tap. It stops iPhones muting the greeting when the silent
// switch is on, and keeps speakers and earbuds awake so they don't miss the first word.
let hum;
function keepAwake() {
  if (!hum) {
    const rate = 8000, wav = new DataView(new ArrayBuffer(44 + rate * 2));
    const text = (at, t) => [...t].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); wav.setUint32(4, 36 + rate * 2, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true);
    wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true);
    wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); text(36, 'data'); wav.setUint32(40, rate * 2, true);
    for (let i = 0; i < rate; i++) wav.setInt16(44 + i * 2, Math.round((Math.random() - .5) * 8), true);
    hum = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }))); hum.loop = true;
  }
  hum.play().catch(() => {});
  return () => hum.pause();
}
// Shown until the child's voice line and the video are both ready. Skipped when they already are.
async function buffering(ready, name) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  if (await Promise.race([ready.then(() => true), wait(250)])) return;
  const lines = ['Shubman has something exciting for you', 'Putting your name on the jersey', 'Warming up the crowd', 'Almost time to play'];
  let i = 0; const say = () => { $('buffer-line').textContent = lines[i++ % lines.length]; };
  $('buffer-name').textContent = `Get ready, ${name}!`; say(); $('buffer').hidden = false;
  const turn = setInterval(say, 1800);
  try { await Promise.all([ready, wait(1200)]); } finally { clearInterval(turn); $('buffer').hidden = true; }
}

// The video is made while the greeting plays, so it can be downloaded as soon as the message ends.
let made; // undefined, then 'making', then 'ready', 'failed', or 'none' when this browser can't
function keepsake(g, name) {
  if (made && made !== 'failed') return Promise.resolve();
  const save = $('save'), progress = p => { save.style.setProperty('--done', p); save.textContent = `Making video ${Math.round(p * 100)}%`; };
  made = 'making'; save.disabled = true; progress(0);
  let begun; const started = new Promise(r => { begun = r; });
  makeVideo(g, p => { progress(p); begun(); }).then(video => {
    const file = videoFile(video, name), share = $('share');
    made = 'ready'; save.textContent = 'Download video'; save.onclick = () => saveVideo(file);
    if (canShare(file)) share.onclick = async () => { if (!await shareVideo(file)) $('save-note').textContent = 'Sharing didn’t open. Download the video, then share it from your phone.'; };
    if (!g.playing) offerVideo();
  }, e => {
    console.error(e);
    made = e.unsupported ? 'none' : 'failed'; save.textContent = 'Try the video again'; save.onclick = () => keepsake(g, name);
    if (!g.playing) offerVideo();
  }).finally(() => { save.disabled = false; save.style.removeProperty('--done'); begun(); });
  return started; // the slow setting-up is over
}
function offerVideo() {
  $('save').hidden = made === 'none';
  $('share').hidden = !$('share').onclick; // set once there is a video this device can share
  $('save-note').textContent = made === 'none' ? 'To download the video, open this page in Chrome or Safari.' : '';
}

$('step-code').addEventListener('submit', async e => {
  e.preventDefault(); $('code-err').textContent = '';
  // Phones only allow sound that starts from a tap, so sound is switched on here.
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPhones: play even with the silent switch on
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
  const hush = keepAwake();
  const r = await busy(e.target, 'Checking code', () => post('/api/otp/verify', { id: state.id, code: $('code').value.trim() }));
  if (!r.ok) { hush(); $('code-err').textContent = r.error; return; }
  $('join').hidden = true; $('show').hidden = false; document.documentElement.classList.add('showing');
  const play = $('play'), save = $('save');
  let g;
  const start = async () => { play.hidden = save.hidden = $('share').hidden = true; $('save-note').textContent = ''; $('show').classList.add('playing'); keepAwake(); await ctx.resume(); await g.play(); hush(); play.textContent = 'Play again'; play.hidden = false; offerVideo(); };
  play.addEventListener('click', start);
  try {
    const ready = (async () => { g = new Greeting(ctx, await loading, { ...r, voice: state.voice }); await g.prepare(); await Promise.race([keepsake(g, r.name), new Promise(r => setTimeout(r, 2000))]); })();
    await buffering(ready, r.name);
  } catch (err) {
    console.error(err); hush();
    $('caption').textContent = 'The greeting didn’t load. Check your internet, then reload this page.'; return;
  }
  if (ctx.state === 'running') start(); else { $('caption').textContent = 'Your greeting is ready'; play.hidden = false; }
});
