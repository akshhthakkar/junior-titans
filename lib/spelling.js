// Checks that a Hindi spelling really matches the name typed in English letters, and spells it by rule when it doesn't.
const LATIN = [['ksh', 'ks'], ['chh', 'c'], ['x', 'ks'], ['ch', 'c'], ['gn', 'gy'], ['kh', 'k'], ['gh', 'g'], ['jh', 'j'], ['th', 't'], ['dh', 'd'], ['ph', 'p'], ['bh', 'b'], ['sh', 's'],
  ['aa', ''], ['ee', 'i'], ['oo', 'u'], ['ai', 'e'], ['ei', 'e'], ['au', 'o'], ['ou', 'o'], ['ii', 'i'], ['uu', 'u'], ['a', ''], ['f', 'p'], ['z', 'j'], ['w', 'v'], ['c', 'k'], ['q', 'k'], ['m', 'n']];
const HINDI = { क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n', प: 'p', फ: 'p', ब: 'b', भ: 'b', म: 'n', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 's', ष: 's', स: 's', ह: 'h',
  इ: 'i', ई: 'i', 'ि': 'i', 'ी': 'i', उ: 'u', ऊ: 'u', 'ु': 'u', 'ू': 'u', ए: 'e', ऐ: 'e', 'े': 'e', 'ै': 'e', ओ: 'o', औ: 'o', 'ो': 'o', 'ौ': 'o', 'ॉ': 'o', ऑ: 'o', ऋ: 'r', 'ृ': 'r', 'ं': 'n', 'ँ': 'n' };
const tidy = s => s.replace(/iy/g, 'i').replace(/r[iu]/g, 'r').replace(/(.)\1+/g, '$1');
function split(name, table) {
  const s = name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''), out = [];
  for (let i = 0; i < s.length;) { const hit = table.find(([k]) => s.startsWith(k, i)); out.push(hit ?? [s[i], s[i]]); i += (hit?.[0] ?? s[i]).length; }
  return out;
}
// The sounds that must agree: every consonant, and every vowel except a.
export const matches = (latin, hindi) => tidy(split(latin, LATIN).map(x => x[1]).join('')) === tidy([...hindi.normalize('NFD').replace(/ज्ञ/g, 'ग्य')].map(c => HINDI[c] ?? '').join(''));

const CONSONANTS = [['ksh', 'क्ष'], ['chh', 'छ'], ['ch', 'च'], ['gn', 'ज्ञ'], ['kh', 'ख'], ['gh', 'घ'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'], ['x', 'क्ष'],
  ...Object.entries({ k: 'क', g: 'ग', c: 'क', j: 'ज', t: 'त', d: 'द', n: 'न', p: 'प', b: 'ब', m: 'म', y: 'य', r: 'र', l: 'ल', v: 'व', w: 'व', s: 'स', h: 'ह', f: 'फ़', z: 'ज़', q: 'क' })].map(([k, v]) => [k, v, 'c']);
const VOWELS = [['aa', 'आ', 'ा'], ['ee', 'ई', 'ी'], ['ii', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['uu', 'ऊ', 'ू'], ['ai', 'ऐ', 'ै'], ['ei', 'ए', 'े'], ['au', 'औ', 'ौ'], ['ou', 'औ', 'ौ'], ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो']];
export function byRule(latin) {
  const parts = split(latin.replace(/([^aeiou])\1/gi, '$1'), [...CONSONANTS, ...VOWELS]);
  let out = '';
  parts.forEach(([k, letter, sign], i) => {
    const before = parts[i - 1], after = parts[i + 1], last = i === parts.length - 1;
    if (sign === 'c') out += (before?.[2] === 'c' ? '्' : '') + letter;
    else if (before?.[2] !== 'c') out += i && sign ? (/[iु]/.test(before[0]) ? 'य' + (k === 'a' ? 'ा' : sign) : letter) : i && /^(i|ee)$/.test(before[0]) ? 'या' : letter;
    else out += last ? { a: 'ा', i: 'ी', u: 'ू' }[k] ?? sign : sign;
  });
  return out.replace(/अ$/, 'आ').replace(/ह्रि/g, 'हृ').replace(/क्रि(?=[^\u0900-\u0903])/g, 'कृ').normalize('NFC');
}

// Different ways to type the same name give the same group, so they share one voice clip: Aarav and Arav, Dhwani and Dhvani, Yaksha and Yakshaa.
// Real differences stay apart: Yaksh and Yaksha, Asha and Asa, Tara and Thara.
export const group = name => {
  const s = name.trim().toLowerCase().normalize('NFC');
  if (/[^\p{Script=Latin}\p{M}'’\s-]/u.test(s)) return s;
  return s.normalize('NFD').replace(/[^a-z]/g, '').replace(/x/g, 'ksh').replace(/w/g, 'v').replace(/q/g, 'k').replace(/ph/g, 'f').replace(/bh/g, 'b').replace(/chh/g, 'ch')
    .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1').replace(/iy(?=[aeou])/g, 'i').replace(/([^aeiou])y$/, '$1i');
};
