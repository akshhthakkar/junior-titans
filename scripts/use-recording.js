// npm run use-recording -- path/to/shubman.mov          (transparent .mov or .webm)
// npm run use-recording -- path/to/shubman.mp4 --green   (green-screen footage)
// The recording should start at "Mara Junior Titan!".
// iPhone and Android support different transparent formats, so this makes one ordinary MP4 with
// the picture on top and its transparency below. The website joins the two while it plays.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { LINES } from './lines.js';
const src = process.argv[2], green = process.argv.includes('--green');
if (!src || !fs.existsSync(src)) { console.error('Give the path of the recording.'); process.exit(1); }
const probe = (...a) => execFileSync('ffprobe', ['-v', 'error', ...a, '-of', 'json', src]).toString();
const info = JSON.parse(probe('-show_streams', '-show_format'));
const v = info.streams.find(s => s.codec_type === 'video'), hasAudio = info.streams.some(s => s.codec_type === 'audio');
const alpha = /yuva|rgba|bgra|argb|abgr|gbrap/.test(v.pix_fmt) || v.tags?.alpha_mode === '1' || v.tags?.ALPHA_MODE === '1';
if (!alpha && !green) { console.error('This file has no transparency. Export it as a transparent .mov or .webm, or add --green if it has a green screen.'); process.exit(1); }
if (!hasAudio) { console.error('This file has no sound. The fixed message needs its voice track.'); process.exit(1); }
const decoder = v.codec_name === 'vp9' ? ['-c:v', 'libvpx-vp9'] : v.codec_name === 'vp8' ? ['-c:v', 'libvpx'] : [];
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...decoder, '-i', src, ...a], { stdio: 'inherit' });
const key = green ? 'chromakey=0x00FF00:0.16:0.06,despill=type=green,' : '';
ff('-filter_complex', `[0:v]fps=30,scale=720:-2,${key}format=rgba,split[a][b];[b]alphaextract,format=gray,format=yuv420p[m];color=black:s=16x16[k];[k][a]scale2ref[k2][a2];[k2][a2]overlay=shortest=1,format=yuv420p[c];[c][m]vstack,setsar=1[o]`,
  '-map', '[o]', '-an', '-c:v', 'libx264', '-crf', '22', '-g', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'public/assets/shubman.mp4');
ff('-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '128k', 'public/media/body.m4a');
const dur = +info.format.duration, total = LINES.join('').length; let n = 0;
const cues = LINES.map(text => { const t = +(dur * n / total).toFixed(2); n += text.length; return { t, text }; });
const edit = (f, fn) => fs.writeFileSync(f, JSON.stringify(fn(JSON.parse(fs.readFileSync(f))), null, 2));
edit('public/media/body.json', o => ({ ...o, audio: 'media/body.m4a', cues }));
edit('public/scene.json', o => { o.shubman.src = 'assets/shubman.mp4'; return o; });
console.log('Recording is in place. Caption times in public/media/body.json are estimates; adjust them by ear.');
