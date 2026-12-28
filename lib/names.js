import fs from 'node:fs';
const blocked = fs.readFileSync(new URL('../data/blocked-names.txt', import.meta.url), 'utf8')
  .split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(s => s && !s.startsWith('#'));

// Returns { name } or { error }.
export function cleanName(raw) {
  const s = String(raw ?? '').normalize('NFC').trim();
  if (!s) return { error: 'Enter a first name.' };
  if (/\s/.test(s)) return { error: 'Enter just the first name, without spaces.' };
  if (!/^[\p{L}][\p{L}\p{M}'’-]*$/u.test(s)) return { error: 'Use letters only.' };
  const len = [...s].length;
  if (len < 2 || len > 14) return { error: 'Use a name between 2 and 14 letters.' };
  const flat = s.toLowerCase().replace(/[^\p{L}\p{M}]/gu, '');
  // Short terms must match exactly, so real names such as "Kalund" are not caught.
  if (blocked.some(b => b.length <= 5 ? flat === b : flat.includes(b))) return { error: 'Shubman can’t say that one. Enter a first name.' };
  const lower = s.toLocaleLowerCase();
  return { name: lower.replace(/(^|[-'’])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase()) };
}

export function cleanPhone(raw) {
  let d = String(raw ?? '').replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? { phone: '91' + d } : { error: 'Enter a 10-digit Indian mobile number.' };
}
