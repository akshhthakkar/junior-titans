import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanName, cleanPhone } from './lib/names.js';
import { OtpStore, sendMsg91 } from './lib/otp.js';
import { sarvamVoice } from './lib/voice.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const JERSEY_NUMBER = 77; // the same for every child
const spellings = JSON.parse(await fs.readFile(path.join(root, 'data', 'name-spellings.json'), 'utf8')); // names to say a certain way
const CONSENT_VERSION = '2026-12-draft';

export function createApp({ env = process.env, signups = path.join(root, 'data', 'signups.jsonl'),
  voice = env.SARVAM_API_KEY ? sarvamVoice({ env, cache: path.join(root, 'cache', 'voice'), approved: path.join(root, 'voices', 'approved'), spellings }) : null } = {}) {
  const demoOtp = env.OTP_PROVIDER !== 'msg91';
  const need = (demoOtp ? [] : ['MSG91_AUTHKEY', 'MSG91_TEMPLATE_ID']).filter(k => !env[k]);
  if (need.length) throw new Error('Missing settings: ' + need.join(', '));
  if (env.NODE_ENV === 'production' && demoOtp)
    throw new Error('Demo OTP is not allowed in production.');

  const otp = new OtpStore({ limitSends: !demoOtp, send: demoOtp ? async () => {} : sendMsg91, maxPerIp: +env.MAX_SENDS_PER_IP_HOUR || 300 });
  const names = new Map(); // one-time links to a spoken name, given out only when a code is sent, so code limits also limit voice credits
  setInterval(() => { otp.sweep(); for (const [k, n] of names) if (Date.now() > n.expires) names.delete(k); }, 60e3).unref();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', +env.TRUST_PROXY || 0);
  app.use((_, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' }); next(); });
  app.use(express.json({ limit: '4kb' }));

  app.get('/api/config', (_, res) => res.json({ demo: demoOtp }));

  app.post('/api/otp/send', async (req, res) => {
    const n = cleanName(req.body?.name); if (n.error) return res.status(400).json({ field: 'name', error: n.error });
    const p = cleanPhone(req.body?.phone); if (p.error) return res.status(400).json({ field: 'phone', error: p.error });
    if (req.body?.consent !== true) return res.status(400).json({ field: 'consent', error: 'A parent or guardian needs to tick this box.' });
    const r = await otp.start({ ...n, ...p, ip: req.ip });
    if (r.error) return res.status(r.status).json({ error: r.error });
    // The name is made while the parent waits for the code. The parent has already agreed by this point.
    let spoken = null;
    if (voice) {
      const token = crypto.randomBytes(24).toString('base64url');
      const audio = voice(n.name).catch(e => { console.error('Spoken name:', e.message); return null; });
      names.set(token, { audio, expires: Date.now() + 10 * 60e3 });
      spoken = `/api/spoken-name/${token}`;
    }
    res.json({ id: r.id, name: n.name, spoken, ...(demoOtp && { demoCode: r.code }) });
  });

  app.post('/api/otp/verify', async (req, res) => {
    const r = otp.verify(String(req.body?.id ?? ''), req.body?.code);
    if (r.error) return res.status(r.status).json({ error: r.error });
    const number = JERSEY_NUMBER;
    await fs.appendFile(signups, JSON.stringify({ at: new Date().toISOString(), name: r.name, phone: r.phone, number, consent: CONSENT_VERSION }) + '\n');
    res.json({ name: r.name, number });
  });

  app.get('/api/spoken-name/:token', async (req, res) => {
    const audio = await names.get(req.params.token)?.audio;
    if (!audio) return res.status(404).json({ error: 'No spoken name.' });
    res.set('Cache-Control', 'no-store').type('audio/mpeg').send(audio);
  });

  // The two libraries that make the downloadable video in the browser.
  for (const [file, dir] of [['mediabunny.min.mjs', 'mediabunny'], ['mediabunny-aac-encoder.min.mjs', '@mediabunny/aac-encoder']])
    app.get('/vendor/' + file, (_, res) => res.sendFile(file, { root: path.join(root, 'node_modules', dir, 'dist', 'bundles'), maxAge: '1d' }));

  app.use(express.static(path.join(root, 'public')));
  app.use((err, _req, res, _next) => { console.error(err.message); res.status(err.status || 500).json({ error: 'Something went wrong. Try again.' }); });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = +process.env.PORT || 4310;
  createApp().listen(port, () => console.log(`Junior Titans is running at http://localhost:${port}`));
}
