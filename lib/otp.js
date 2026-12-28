import crypto from 'node:crypto';
const TTL = 5 * 60e3, COOLDOWN = 30e3, HOUR = 3600e3, MAX_TRIES = 5, MAX_PER_PHONE = 5;
const secret = crypto.randomBytes(32);
const hash = (id, code) => crypto.createHmac('sha256', secret).update(id + ':' + code).digest();

export async function sendMsg91(phone, code) {
  const u = new URL('https://control.msg91.com/api/v5/otp');
  u.search = new URLSearchParams({ template_id: process.env.MSG91_TEMPLATE_ID, mobile: phone, otp: code, otp_expiry: '5' });
  const r = await fetch(u, { method: 'POST', headers: { authkey: process.env.MSG91_AUTHKEY }, signal: AbortSignal.timeout(10e3) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.type !== 'success') throw new Error('MSG91 refused the message: ' + (body.message || r.status));
}

export class OtpStore {
  constructor({ send, maxPerIp = 300, now = Date.now, limitSends = true }) {
    Object.assign(this, { send, maxPerIp, now, limitSends });
    this.pending = new Map(); this.sends = new Map();
  }
  recent(key) {
    const list = (this.sends.get(key) || []).filter(t => this.now() - t < HOUR);
    this.sends.set(key, list); return list;
  }
  async start({ name, phone, ip }) {
    const p = this.recent('p' + phone), i = this.recent('i' + ip), now = this.now();
    if (this.limitSends && p.length && now - p.at(-1) < COOLDOWN) return { status: 429, error: 'Wait a few seconds before asking for another code.' };
    if (this.limitSends && (p.length >= MAX_PER_PHONE || i.length >= this.maxPerIp)) return { status: 429, error: 'Too many codes sent. Try again in an hour.' };
    p.push(now); i.push(now);
    const id = crypto.randomUUID(), code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    try { await this.send(phone, code); }
    catch (e) { console.error(e.message); return { status: 502, error: 'The code didn’t send. Check the number, then try again in 30 seconds.' }; }
    // A newer code replaces any earlier one for this phone.
    for (const [k, v] of this.pending) if (v.phone === phone) this.pending.delete(k);
    this.pending.set(id, { name, phone, hash: hash(id, code), expires: now + TTL, tries: 0 });
    return { id, code };
  }
  verify(id, code) {
    const e = this.pending.get(id);
    if (!e || this.now() > e.expires) { this.pending.delete(id); return { status: 410, error: 'That code has expired. Send a new one.' }; }
    if (++e.tries > MAX_TRIES) { this.pending.delete(id); return { status: 429, error: 'Too many wrong tries. Send a new code.' }; }
    if (!crypto.timingSafeEqual(e.hash, hash(id, String(code ?? '')))) return { status: 400, error: 'That code doesn’t match. Check the SMS and try again.' };
    this.pending.delete(id);
    return { name: e.name, phone: e.phone };
  }
  sweep() {
    const now = this.now();
    for (const [k, v] of this.pending) if (now > v.expires) this.pending.delete(k);
    for (const k of this.sends.keys()) if (!this.recent(k).length) this.sends.delete(k);
  }
}
