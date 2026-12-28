// Makes the Gujarat Titans QR code: npm run qr -- https://your-site.example
// Writes an SVG for print and, when Chrome or Edge is installed, a PNG for slides. Files go in qr/.
import QR from 'qrcode';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const url = process.argv[2];
if (!/^https:\/\//.test(url || '')) { console.error('Give the public https address, for example: npm run qr -- https://juniortitans.example'); process.exit(1); }
const NAVY = '#0B1D34', GOLD = '#D4AC42';
// Level H still reads with 30% covered, which leaves room for the logo in the middle.
const { size: n, data } = QR.create(url, { errorCorrectionLevel: 'H' }).modules;
const corner = (x, y) => (x < 7 || x >= n - 7) && y < 7 || x < 7 && y >= n - 7;
const lw = n * .29, lh = lw * 526 / 716;
const inLogo = (x, y) => Math.abs(x + .5 - n / 2) < lw / 2 + .4 && Math.abs(y + .5 - n / 2) < lh / 2 + .4;
let dots = '';
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (data[y * n + x] && !corner(x, y) && !inLogo(x, y)) dots += `M${x} ${y}h1v1h-1z`;
// Corners stay square: rounding them made one reader miss the code at some sizes.
const eye = (x, y) => `<rect x="${x + .5}" y="${y + .5}" width="6" height="6" fill="none" stroke="${NAVY}"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="${NAVY}"/>`;
const logo = fs.readFileSync('public/assets/brand/logo.svg', 'utf8').replace('<svg width="716" height="526"', `<svg x="${n / 2 - lw / 2}" y="${n / 2 - lh / 2}" width="${lw}" height="${lh}"`);
const edge = 6, side = n + edge * 2;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-edge} ${-edge} ${side} ${side}"><rect x="${-edge}" y="${-edge}" width="${side}" height="${side}" fill="#fff"/><rect x="${1.4 - edge}" y="${1.4 - edge}" width="${side - 2.8}" height="${side - 2.8}" rx="2.6" fill="none" stroke="${GOLD}" stroke-width=".35"/><path d="${dots}" fill="${NAVY}" shape-rendering="crispEdges"/>${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}${logo}</svg>`;
fs.mkdirSync('qr', { recursive: true });
fs.writeFileSync('qr/junior-titans-qr.svg', svg);

const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(f => fs.existsSync(f));
if (chrome) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-')), page = path.join(tmp, 'qr.html'), shot = path.join(tmp, 'qr.png');
  fs.writeFileSync(page, `<!doctype html><style>*{margin:0}svg{display:block}body>svg{width:1000px}</style>${svg}`);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(tmp, 'p')}`, '--force-device-scale-factor=2', '--window-size=1000,1000', `--screenshot=${shot}`, pathToFileURL(page).href], { stdio: 'ignore', timeout: 40000 });
  fs.copyFileSync(shot, 'qr/junior-titans-qr.png');
}
console.log('Made the QR code for', url, chrome ? '(SVG and PNG)' : '(SVG only: install Chrome or Edge for the PNG)');
