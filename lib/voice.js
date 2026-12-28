// Says "Hey <name>!" in the cloned voice saved in Sarvam. Only the first name is sent, never the phone number.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { matches, byRule, group } from './spelling.js';

const plain = s => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
// Gujarati and Hindi letters sit in the same order in Unicode, 0x180 apart.
const shift = (s, from, by) => s.replace(from, c => String.fromCodePoint(c.codePointAt(0) + by));
const toHindi = s => shift(s, /[\u0A81-\u0AD0]/gu, -0x180);
const toGujarati = s => shift(s.normalize('NFD').replace(/\u093C/g, ''), /[\u0901-\u0950]/gu, 0x180);
// Spelling differences that sound the same are ignored: long or short i and u, dots, joined letters, n sounds, z and jh, ri, e and ai.
const sound = s => toHindi(s).normalize('NFD').replace(/[\u093C\u094D\s\p{P}]/gu, '').replace(/ी/g, 'ि').replace(/ू/g, 'ु').replace(/ई/g, 'इ').replace(/ऊ/g, 'उ').replace(/ण/g, 'न').replace(/झ/g, 'ज').replace(/ृ/g, 'रि').replace(/ऋ/g, 'रि').replace(/ं$/, 'म').replace(/[ँं]/g, 'न').replace(/ै/g, 'े').replace(/ौ/g, 'ो');
// 1 means heard exactly right, after a "Hey" of up to three letters. Lower means more letters differ.
export function closeness(heard, name) {
  const h = [...sound(heard)], n = [...sound(name)];
  if (!h.length || !n.length) return 0;
  let least = Infinity;
  for (let skip = 0; skip <= Math.min(3, h.length); skip++) {
    let row = n.map((_, i) => i + 1); row.unshift(0);
    for (let i = skip; i < h.length; i++) {
      const next = [row[0] + 1];
      for (let j = 0; j < n.length; j++) next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (h[i] === n[j] ? 0 : 1)));
      row = next;
    }
    least = Math.min(least, row.at(-1));
  }
  return Math.max(0, 1 - least / n.length);
}

export function sarvamVoice({ env = process.env, cache, approved, timeout = 8000, pause = 500, spellings = {}, onPick = () => {} }) {
  const base = env.SARVAM_URL || 'https://api.sarvam.ai';
  const wanted = env.SARVAM_VOICE_NAME || 'shubhman new';
  const jobs = new Map();
  // One spelling per group: an exact entry wins, otherwise a spelling listed for the same name typed another way.
  const listed = new Map(Object.entries(spellings).reverse().map(([n, h]) => [group(n), h]));
  const ownSpelling = name => listed.get(group(name));
  // Clips a person has listened to and approved always play, whichever way the name is typed.
  async function approvedClip(name) {
    if (!approved) return null;
    const file = (await fs.readdir(approved).catch(() => [])).find(f => f.endsWith('.mp3') && group(f.slice(0, -4)) === group(name));
    return file ? fs.readFile(path.join(approved, file)) : null;
  }
  let voiceId;

  async function call(url, options = {}) {
    const r = await fetch(base + url, { ...options, headers: { ...options.headers, 'api-subscription-key': env.SARVAM_API_KEY }, signal: AbortSignal.timeout(timeout) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`Sarvam ${r.status}: ${body.error?.message ?? 'no details'}`), { final: r.status < 500 && r.status !== 429 });
    return body;
  }
  async function findVoice() {
    if (env.SARVAM_VOICE_ID) return env.SARVAM_VOICE_ID;
    const voices = (await call('/voices?limit=200')).data.voices.filter(v => v.status === 'active');
    const match = voices.find(v => plain(v.name) === plain(wanted)); // newest first
    if (!match) throw new Error(`No Sarvam voice is named "${wanted}". Found: ${voices.map(v => v.name).join(', ') || 'none'}`);
    return match.id;
  }
  // English spelling is often said wrongly, so names are written in Hindi letters first.
  async function inHindi(name) {
    const own = ownSpelling(name);
    if (own) return toHindi(own);
    if (!/^[\p{Script=Latin}'’-]+$/u.test(name)) return toHindi(name);
    const r = await call('/transliterate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ input: name, source_language_code: 'en-IN', target_language_code: 'hi-IN' }) });
    // Indian names almost always use the soft t and d, which English letters can't show.
    const hindi = r.transliterated_text?.trim().normalize('NFC').replace(/ं$/, 'म').replace(/[टठडढ]/g, c => ({ ट: 'त', ठ: 'थ', ड: 'द', ढ: 'ध' })[c]);
    // Yaksha comes back spelled as Yaksh, so the last "a" is put back.
    const full = hindi && /a$/i.test(name) && /[क-ह]$/.test(hindi) ? hindi + 'ा' : hindi;
    // It can also swap a name for a common word (Hridaan for Hriday). Then the name is spelled letter by letter instead.
    const spelled = full && matches(name, full) ? full : byRule(name);
    return /.{2}ansh$/i.test(name) ? spelled.replace(/([क-ह])(ंश|न्श)$/, '$1ांश') : spelled; // Nityansh is said Nityaansh
  }
  async function say(id, text, language, pace) {
    const form = new FormData();
    for (const [k, v] of Object.entries({ voice_id: id, text, pace: String(pace), language_code: language, output_audio_codec: 'mp3', speech_sample_rate: '44100' })) form.set(k, v);
    const audio = Buffer.from((await call('/voices/clone', { method: 'POST', body: form })).audio_b64 ?? '', 'base64');
    if (!audio.length) throw new Error('Sarvam sent no audio');
    return audio;
  }
  async function listen(audio, language) {
    const form = new FormData();
    for (const [k, v] of Object.entries({ model: 'saaras:v4', mode: 'verbatim', language_code: language })) form.set(k, v);
    form.set('file', new Blob([audio], { type: 'audio/mpeg' }), 'name.mp3');
    return (await call('/speech-to-text', { method: 'POST', body: form })).transcript ?? '';
  }
  // Says the name, then listens back twice, as Hindi and as Gujarati. If either hears it wrong, more tries follow and the closest wins.
  async function best(id, name) {
    const hindi = await inHindi(name).catch(e => { console.error('Name spelling:', e.message); return ''; });
    if (!hindi) return { audio: await say(id, `Hey ${name}!`, 'en-IN', .8), sure: false };
    // "Hey" in English letters bends the name after it (Aksh turns into Yaksh), so it is written in Hindi too.
    const line = `हे ${hindi}!`, takes = [];
    const rounds = [[[line, 'hi-IN', .8]], [[line, 'hi-IN', 1], [toGujarati(line), 'gu-IN', .8]], [[line, 'hi-IN', .9], [`Hey ${hindi}!`, 'hi-IN', 1]], [[line, 'hi-IN', .8], [line, 'hi-IN', 1]]];
    // The voice tends to swallow a last "a" (Yaksha turns into Yaksh). Ending with a full stop, at normal speed, keeps it more often.
    const calm = `हे ${hindi}।`;
    if (/ा$/.test(hindi)) rounds.splice(0, 2, [[calm, 'hi-IN', 1], [calm, 'hi-IN', .9]], [[line, 'hi-IN', .8], [calm, 'hi-IN', 1]]);
    for (const round of rounds) {
      const done = await Promise.allSettled(round.map(async ([text, language, pace]) => {
        const audio = await say(id, text, language, pace);
        const heard = await Promise.all(['hi-IN', 'gu-IN'].map(l => listen(audio, l).catch(() => null)));
        const known = heard.filter(h => h !== null).map(h => closeness(h, hindi));
        return { audio, heard, score: known.length ? known.reduce((a, x) => a + x, 0) / known.length : null };
      }));
      takes.push(...done.filter(d => d.status === 'fulfilled').map(d => d.value));
      if (!takes.length) throw done[0].reason;
      if (takes.some(t => t.score === 1 || t.score === null)) break; // right, or can't be checked
    }
    const pick = takes.reduce((a, b) => (b.score ?? 0) > (a.score ?? 0) ? b : a);
    onPick({ name, hindi, heard: pick.heard, tries: takes.length, score: pick.score });
    // A wrong name is worse than none: the video then says its own "Hey!".
    if (pick.score !== null && pick.score < .6) throw Object.assign(new Error(`"${name}" kept coming out wrong`), { final: true });
    return { audio: pick.audio, sure: pick.score === 1 };
  }
  async function make(name) {
    const ready = await approvedClip(name);
    if (ready) return ready;
    voiceId ??= findVoice().catch(e => { voiceId = undefined; throw e; });
    const id = await voiceId, key = `sarvam6|${id}|${group(name)}|${ownSpelling(name) ?? ''}`;
    const file = path.join(cache, crypto.createHash('sha256').update(key).digest('hex').slice(0, 32) + '.mp3');
    try { return await fs.readFile(file); } catch { /* not made yet */ }
    const { audio, sure } = await best(id, name);
    if (!sure) return audio; // only takes confirmed right are kept, so the next child with this name gets a fresh try
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(file + '.part', audio); await fs.rename(file + '.part', file);
    return audio;
  }
  // A slow or busy moment at Sarvam gets two more tries. A refused key or empty balance doesn't.
  async function keepTrying(name) {
    for (let tries = 1; ; tries++) {
      try { return await make(name); }
      catch (e) { if (e.final || tries === 3) throw e; await new Promise(r => setTimeout(r, pause * tries)); }
    }
  }
  // Two children with the same name at the same moment share one request.
  return name => {
    const key = group(name);
    if (!jobs.has(key)) jobs.set(key, keepTrying(name).finally(() => jobs.delete(key)));
    return jobs.get(key);
  };
}
