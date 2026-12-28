// Makes the themed QR code and poster with Shubman: npm run qr-poster -- https://your-site.example
// Draws them with the Chrome or Edge already on this computer. Files go in qr/.
import QR from 'qrcode';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const url = process.argv[2];
if (!/^https:\/\//.test(url || '')) { console.error('Give the public https address, for example: npm run qr-poster -- https://juniortitans.example'); process.exit(1); }
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(f => fs.existsSync(f));
if (!chrome) { console.error('Install Chrome or Edge first.'); process.exit(1); }
const asset = f => pathToFileURL(path.resolve('public', f)).href;

// Level H still reads with 30% covered, which leaves room for the logo in the middle.
const { size: n, data } = QR.create(url, { errorCorrectionLevel: 'H' }).modules;
const corner = (x, y) => (x < 7 || x >= n - 7) && y < 7 || x < 7 && y >= n - 7;
const lw = n * .27, lh = lw * 526 / 716, inLogo = (x, y) => Math.abs(x + .5 - n / 2) < lw / 2 + .5 && Math.abs(y + .5 - n / 2) < lh / 2 + .5;
let dots = '';
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (data[y * n + x] && !corner(x, y) && !inLogo(x, y)) dots += `<rect x="${x - .01}" y="${y - .01}" width="1.02" height="1.02" rx=".2"/>`;
const eye = (x, y) => `<rect x="${x + .5}" y="${y + .5}" width="6" height="6" rx="1" fill="none" stroke="#0B1D34"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".5"/>`;
const code = `<svg class="code" viewBox="-4 -4 ${n + 8} ${n + 8}" fill="#0B1D34">${dots}${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}<image href="${asset('assets/brand/logo.svg')}" x="${n / 2 - lw / 2}" y="${n / 2 - lh / 2}" width="${lw}" height="${lh}"/></svg>`;

const symbols = /<symbol[\s\S]*<\/symbol>/.exec(fs.readFileSync('public/index.html', 'utf8'))[0];
const kit = '<svg class="bat l" viewBox="0 0 44 170"><use href="#bat"/></svg><svg class="bat r" viewBox="0 0 44 170"><use href="#bat"/></svg><svg class="ball l" viewBox="0 0 60 60"><use href="#ball"/></svg><svg class="ball r" viewBox="0 0 60 60"><use href="#ball"/></svg>';
const cloud = (x, y, r, c = '#fff') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const page = (w, h, css, body) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: 'Public Sans'; src: url(${asset('fonts/PublicSans-ExtraBold.woff2')}); font-weight: 800; }
* { box-sizing: border-box; margin: 0; }
body { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; background: #8CCBF3; color: #0B1D34; font: 800 40px/1.15 'Public Sans', sans-serif; text-align: center; }
body > * { position: absolute; }
.panel { left: 0; right: 0; bottom: 0; background: linear-gradient(#0B1D34e0, #0B1D34e0), url(${asset('assets/brand/pattern.webp')}) center/390px, #0B1D34; border-top: 10px solid #D4AC42; }
.tile { left: 50%; translate: -50% 0; background: #fff; border: 12px solid #FFD012; border-radius: 48px; }
.code { display: block; width: 100%; height: 100%; }
.man { left: 50%; translate: -50% 0; }
.clouds { left: 0; width: 100%; }
${css}</style><svg width="0" height="0">${symbols}</svg>${body}`;

const poster = page(1200, 1800, `
.logo { width: 330px; left: 435px; top: 44px; }
.bat { width: 74px; height: 286px; top: 28px; } .bat.l { left: 236px; rotate: 38deg; } .bat.r { right: 236px; rotate: -38deg; }
.ball { width: 92px; top: 64px; } .ball.l { left: 100px; } .ball.r { right: 100px; }
h1 { left: 0; right: 0; top: 312px; font-size: 122px; line-height: 1; letter-spacing: -.035em; }
.sub { left: 0; right: 0; top: 446px; font-size: 50px; letter-spacing: -.01em; }
.man { width: 900px; top: 528px; } .panel { height: 700px; } .clouds { top: 900px; height: 210px; }
.tile { width: 640px; height: 640px; top: 988px; }
.cta { left: 0; right: 0; bottom: 48px; color: #fff; font-size: 56px; letter-spacing: -.02em; }`,
`${kit}<img class="logo" src="${asset('assets/brand/logo.svg')}"><h1>Hey Junior Titan!</h1><p class="sub">Shubman has something exciting for you</p>
<img class="man" src="${asset('assets/shubman-cheer.webp')}"><svg class="clouds" viewBox="0 0 1200 210">${cloud(250, 150, 90, '#D9EEFC')}${cloud(960, 150, 95, '#D9EEFC')}${cloud(60, 170, 130)}${cloud(190, 215, 90)}${cloud(1140, 170, 130)}${cloud(1010, 215, 90)}</svg>
<div class="panel"></div><div class="tile">${code}</div><p class="cta">Scan to hear him say your name</p>`);

const square = page(1600, 1600, `
.logo { width: 300px; left: 60px; top: 56px; }
.man { width: 1080px; top: 40px; } .panel { height: 1010px; } .clouds { top: 440px; height: 210px; }
.tile { width: 1010px; height: 1010px; top: 540px; }`,
`<img class="man" src="${asset('assets/shubman-cheer.webp')}"><svg class="clouds" viewBox="0 0 1600 210">${cloud(330, 170, 100, '#D9EEFC')}${cloud(1270, 170, 100, '#D9EEFC')}${cloud(70, 190, 150)}${cloud(220, 230, 100)}${cloud(1530, 190, 150)}${cloud(1380, 230, 100)}</svg>
<div class="panel"></div><div class="tile">${code}</div>`);

fs.mkdirSync('qr', { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-'));
for (const [name, html, w, h, scale] of [['poster', poster, 1200, 1800, 2], ['square', square, 1600, 1600, 1.5]]) {
  const file = path.join(tmp, name + '.html'), out = path.resolve('qr', `junior-titans-qr-${name}.png`);
  fs.writeFileSync(file, html);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', `--user-data-dir=${path.join(tmp, 'p')}`, `--force-device-scale-factor=${scale}`, `--window-size=${w},${h}`, '--virtual-time-budget=4000', `--screenshot=${path.join(tmp, name + '.png')}`, pathToFileURL(file).href], { stdio: 'ignore', timeout: 40000 });
  fs.copyFileSync(path.join(tmp, name + '.png'), out);
  console.log('Made', path.relative('.', out));
}
