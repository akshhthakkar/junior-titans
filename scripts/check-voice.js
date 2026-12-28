// Makes "Hey <name>!" for each name so you can listen before launch: npm run check-voice -- Aarav Dhruv Hetvi
import fs from 'node:fs/promises';
import { sarvamVoice } from '../lib/voice.js';
if (!process.env.SARVAM_API_KEY) { console.error('Add your Sarvam key to .env first, after SARVAM_API_KEY='); process.exit(1); }
const picks = {}, spellings = JSON.parse(await fs.readFile('data/name-spellings.json', 'utf8'));
const say = sarvamVoice({ cache: 'cache/voice', approved: 'voices/approved', timeout: 15000, spellings, onPick: p => { picks[p.name] = p; } });
await fs.mkdir('voices/check', { recursive: true });
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['Aarav'];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (names.length) {
    const name = names.shift(), from = Date.now();
    try {
      await fs.writeFile(`voices/check/${name}.mp3`, await say(name));
      const p = picks[name];
      console.log(`${name}: ${p ? `${p.score === 1 ? 'OK' : 'CHECK BY EAR'}, meant ${p.hindi}, heard ${p.heard.join(' / ')}, ${p.tries} tries` : 'approved or made earlier'} (${((Date.now() - from) / 1000).toFixed(1)}s)`);
    } catch (e) { console.error(`${name}: ${e.message}`); process.exitCode = 1; }
  }
}));
