// npm run qr -- https://your-site.example
import QR from 'qrcode';
const url = process.argv[2];
if (!/^https:\/\//.test(url || '')) { console.error('Give the public https address, for example: npm run qr -- https://juniortitans.example'); process.exit(1); }
await QR.toFile('qr.svg', url, { type: 'svg', errorCorrectionLevel: 'Q', margin: 4 });
await QR.toFile('qr.png', url, { width: 2000, errorCorrectionLevel: 'Q', margin: 4 });
console.log('Made qr.svg and qr.png for', url);
