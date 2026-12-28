// Makes the greeting into an MP4 on the family's own device: the same picture, voice and timing as greeting.js.
// Nothing is uploaded, so it costs the server nothing. Needs WebCodecs (Chrome, Edge, Samsung Internet, Safari 16.4+).
import { cutout, confetti, LEAD, PAUSE, OPENING } from './greeting.js';
const $ = id => document.getElementById(id);
const FPS = 25, WIDTH = 720, HEIGHT = 1280, HOLD = 1.2; // seconds the last picture stays after the voice ends
const image = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };

export async function makeVideo(g, onProgress = () => {}) {
  const unsupported = () => Object.assign(new Error('This browser can’t make MP4 video'), { unsupported: true });
  if (!g.clip || typeof VideoEncoder === 'undefined') throw unsupported();
  const { Input, MP4, BlobSource, VideoSampleSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeVideo, canEncodeAudio } = await import('mediabunny');
  const picture = { bitrate: 3e6, width: WIDTH, height: HEIGHT };
  if (!await canEncodeVideo('avc', picture)) throw unsupported();
  if (!await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: 48000, bitrate: 128e3 })) (await import('@mediabunny/aac-encoder')).registerAacEncoder();

  const joins = g.intro ? LEAD + g.intro.length + PAUSE : OPENING, end = joins + g.main.length, length = end + HOLD;
  const sound = new OfflineAudioContext(1, Math.ceil(length * 48000), 48000);
  if (g.intro) g.schedule(g.intro, LEAD, sound);
  g.schedule(g.main, joins, sound);
  const voice = await sound.startRendering();

  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const draw = await painter(g, canvas.getContext('2d', { alpha: false }), joins - g.from);
  const input = new Input({ source: new BlobSource(g.clip), formats: [MP4] });
  const track = await input.getPrimaryVideoTrack(), last = await track.computeDuration() - .5 / FPS;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target: new BufferTarget() });
  const frames = new CanvasSource(canvas, { codec: 'avc', bitrate: picture.bitrate, keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: 'aac', bitrate: 128e3 });
  // Room for the index is set aside at the front, so finishing the file takes no big copy while the greeting plays.
  const total = Math.ceil(length * FPS);
  output.addVideoTrack(frames, { frameRate: FPS, maximumPacketCount: total + 10 }); output.addAudioTrack(audio, { maximumPacketCount: Math.ceil(length * 48000 / 1024) + 20 });
  try {
    await output.start();
    const times = Array.from({ length: total }, (_, i) => Math.min(last, Math.max(g.from, i / FPS - (joins - g.from))));
    const picturesDone = (async () => {
      let i = 0;
      const shots = new VideoSampleSink(track), first = await shots.getSample(g.from);
      draw(joins + .3, first); first?.close(); // the first drawing of him is slow, so it is done before the greeting starts
      for await (const shot of shots.samplesAtTimestamps(times)) {
        try { draw(i / FPS, shot); } finally { shot?.close(); }
        await frames.add(i / FPS, 1 / FPS);
        onProgress(++i / total);
        await steady(g, total);
      }
      frames.close();
    })();
    await Promise.all([picturesDone, audio.add(voice).then(() => audio.close())]);
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; } finally { input.dispose(); }
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}

// While the greeting plays, the work is spread out to finish just before it ends, and eases off if the greeting itself
// starts to stutter. Once it has ended, whatever is left is made at full speed.
let due = 0;
async function steady(g, total) {
  if (!g.playing) return;
  due = Math.max(performance.now(), due + g.length * 1000 * .8 / total);
  const rest = due - performance.now() + (g.gap > 45 ? 80 : 0);
  if (rest > 1) await Promise.race([g.playing, new Promise(r => setTimeout(r, rest))]);
}

// Downloads the video library early, so loading it never interrupts the greeting.
export const warmUp = () => import('mediabunny').catch(() => {});

// Draws one moment of the greeting. Positions come from scene.json and movements repeat those in style.css.
async function painter(g, c, tBody) {
  const l = g.scene.phone, W = Math.max(WIDTH, HEIGHT * 916 / 1717), H = W * 1717 / 916, left = (WIDTH - W) / 2;
  const [room, shout, jersey] = await Promise.all([image(l.background), image('assets/aava-de.webp'), l.jersey && image(g.scene.jersey.src)]);
  await document.fonts.ready;
  const box = s => [s.x / 100 * W, s.y / 100 * H, s.w / 100 * W, s.h / 100 * H];
  const person = document.createElement('canvas'), paint = cutout(person);
  const words = [['kid-name', l.name], ['kid-number', l.number]].filter(([id, s]) => s && $(id).textContent).map(([id, s]) => lettering($(id), s, g, W, H));
  const cheerAt = g.body.cues.find(q => /^a+va de/i.test(q.text))?.t + tBody, bits = confetti();
  // The glow is slow to draw, so the lettering is drawn with it once, before the greeting starts.
  const tall = .19 * H, across = tall * shout.width / shout.height, edge = WIDTH * .06, glowing = document.createElement('canvas');
  glowing.width = across + 2 * edge; glowing.height = tall + 2 * edge;
  const ink = glowing.getContext('2d'); ink.shadowColor = '#0B1D34'; ink.shadowBlur = WIDTH * .03; ink.drawImage(shout, edge, edge, across, tall);
  const zoomIn = bezier(.3, 0, .1, 1), rise = bezier(.2, .8, .3, 1), inOut = bezier(.42, 0, .58, 1), pop = bezier(.2, 1.6, .4, 1), fall = bezier(.3, .2, .7, 1);
  const wideAt = tBody + g.from - .12, driftAt = tBody + g.from + 1;
  const part = (now, start, span) => Math.min(1, Math.max(0, (now - start) / span));

  return (now, shot) => {
    c.setTransform(1, 0, 0, 1, left, 0);
    c.save();
    const drifting = now >= driftAt, [ox, oy] = drifting ? [.62, .6] : [l.name.x / 100, l.name.y / 100];
    const zoom = drifting ? 1 + .03 * part(now, driftAt, 15) : l.introZoom + (1 - l.introZoom) * zoomIn(part(now, wideAt, .7));
    c.translate(ox * W, oy * H); c.scale(zoom, zoom); c.translate(-ox * W, -oy * H);
    c.drawImage(room, 0, 0, W, H);
    if (jersey) { const [x, y, w, h] = box(l.jersey), k = Math.min(w / jersey.width, h / jersey.height); c.drawImage(jersey, x + (w - jersey.width * k) / 2, y + (h - jersey.height * k) / 2, jersey.width * k, jersey.height * k); }
    for (const write of words) write(c);
    if (l.glass) glint(c, box(l.glass), inOut(part(now, .35, 1.3)));
    if (shot && now >= wideAt) {
      const frame = shot.toCanvasImageSource(); paint(frame, shot.codedWidth, shot.codedHeight);
      const [x, y, w, h] = box(l.shubman), k = Math.min(w / person.width, h / person.height), pw = person.width * k, ph = person.height * k;
      c.drawImage(person, x + (w - pw) / 2, y + h - ph + 1.1 * h * (1 - rise(part(now, wideAt, .55))), pw, ph);
    }
    c.restore();
    if (!(now >= cheerAt)) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    const u = WIDTH / 100, since = now - cheerAt;
    for (const b of bits) {
      const p = part(since, b.delay, b.time); if (!p || p === 1) continue;
      const k = b.slow ? p : fall(p);
      c.save(); c.translate(b.left / 100 * WIDTH + 1.2 * u + b.x * u * k, -.04 * HEIGHT + 2 * u + 1.05 * HEIGHT * k); c.rotate(b.turn * k * Math.PI / 180);
      c.fillStyle = b.color; c.fillRect(-1.2 * u, -2 * u, 2.4 * u, 4 * u); c.restore();
    }
    const p = part(since, 0, .45), size = .2 + .8 * pop(p), w = glowing.width * size, h = glowing.height * size;
    c.globalAlpha = Math.min(1, Math.max(0, pop(p)));
    c.drawImage(glowing, WIDTH / 2 - w / 2, (l.shout ?? 13) / 100 * H - h / 2, w, h); c.globalAlpha = 1;
  };
}

// Copies the size the page settled on, including its narrower letters, which some browsers can't set on a canvas.
function lettering(el, s, g, W, H) {
  const size = parseFloat(el.style.fontSize) / 100 * W, wide = el.offsetWidth / $('scene').clientWidth * W;
  const framed = $('stage').classList.contains('framed'), text = framed ? el.textContent.toUpperCase() : el.textContent;
  const font = `condensed 800 ${size}px Anek, "Noto Sans Devanagari", "Nirmala UI", sans-serif`;
  return c => {
    c.save(); c.font = font; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = s.color ?? g.scene.lettering;
    const m = c.measureText(text);
    c.translate(s.x / 100 * W, s.y / 100 * H); if (framed) c.transform(1, 0, Math.tan(-9 * Math.PI / 180), 1, 0, 0);
    c.scale(wide / m.width, 1); c.fillText(text, 0, (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2); c.restore();
  };
}

function glint(c, [x, y, w, h], p) {
  if (p <= 0 || p >= 1) return;
  const a = 110 * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), half = (3 * w * Math.abs(dx) + h * Math.abs(dy)) / 2;
  const cx = x - 2 * w * (1 - p) + 1.5 * w, cy = y + h / 2, shine = c.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  shine.addColorStop(.42, '#fff0'); shine.addColorStop(.5, '#ffffff8c'); shine.addColorStop(.58, '#fff0');
  c.fillStyle = shine; c.fillRect(x, y, w, h);
}

// The same easing curves as CSS cubic-bezier().
function bezier(x1, y1, x2, y2) {
  const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return x => { if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1; let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; at(x1, x2, mid) < x ? lo = mid : hi = mid; } return at(y1, y2, lo); };
}

export const videoFile = (blob, name) => new File([blob], `${name}-Junior-Titan.mp4`, { type: 'video/mp4' });
export const canShare = file => !!navigator.canShare?.({ files: [file] });

// Opens the device's share menu with the video itself, for WhatsApp, Instagram, Facebook and any other app installed.
// No caption is added, because some apps then send only the words. Gives false if the menu couldn't open.
export async function shareVideo(file) {
  try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') { console.error(e); return false; } }
  return true;
}

// iPhones only put a video in Photos through the share menu; everything else downloads the file.
export async function saveVideo(file) {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple && canShare(file) && await shareVideo(file)) return;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
