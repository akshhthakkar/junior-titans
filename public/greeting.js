// Opens on the child's name on the jersey while "Hey <name>!" plays, then joins the shared video at "Mara, Junior Titan!".
// If the spoken name can't be made at all, the video plays from its own "Hey!" instead.
// The audio clock drives everything, so the join is exact and the video follows the voice.
const $ = id => document.getElementById(id);
const get = async (u, kind) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r[kind](); };
export const OPENING = 1.3; // silent close-up of the name when the video says "Hey!" itself, in seconds
export const LEAD = .5;     // close-up before the spoken name
export const PAUSE = .12;   // breath between the spoken name and the video
const WAIT = 25000;  // the loading screen shows until the spoken name arrives; after this long something is broken

// Downloads the spoken name during the code step. Gives null when there isn't one.
export async function fetchName(url) {
  for (let tries = 0; url && tries < 3; tries++) {
    try { const r = await fetch(url); return r.ok ? await r.arrayBuffer() : null; }
    catch { await new Promise(r => setTimeout(r, 1000)); } // connection dropped
  }
  return null;
}

export class Greeting {
  static async preload() {
    const [scene, body] = await Promise.all([get('scene.json', 'json'), get('media/body.json', 'json')]);
    const bodyData = await get(body.audio, 'arrayBuffer');
    let video = null, clip = null;
    new Image().src = 'assets/aava-de.webp'; // ready before the last line
    if (scene.shubman.src) {
      video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
      clip = await get(scene.shubman.src, 'blob'); // also used to make the downloadable video
      video.src = URL.createObjectURL(clip);
      video.load();
    }
    return { scene, body, bodyData, video, clip };
  }

  constructor(ctx, media, kid) { Object.assign(this, { ctx, kid }, media); }

  async prepare() {
    this.buildScene();
    const spoken = this.spokenName();
    const buffer = await this.ctx.decodeAudioData(this.bodyData.slice(0));
    this.intro = await spoken;
    // The video's own "Hey!" is skipped when the name has just been spoken.
    this.from = this.intro ? this.body.afterHey : 0;
    this.main = { buffer, start: this.from, length: buffer.duration - this.from, gain: 1 };
    if (this.intro) this.intro.gain = Math.min(4, speech(buffer).level / this.intro.level, .98 / this.intro.peak);
    if (this.video) this.video.currentTime = this.from;
  }

  async spokenName() {
    const late = new Promise(r => setTimeout(r, WAIT, null));
    const data = await Promise.race([this.kid.voice, late]);
    if (!data) return null;
    try {
      const buffer = await this.ctx.decodeAudioData(data.slice(0));
      evenOut(buffer);
      const s = speech(buffer);
      return s.length > .2 && s.length < 4 ? { buffer, ...s } : null;
    } catch (e) { console.error(e); return null; }
  }

  buildScene() {
    const { scene, kid } = this, sh = $('shubman');
    const picture = src => Object.assign(new Image(), { src, alt: '' });
    if (scene.phone.jersey) $('jersey').querySelector('img').src = scene.jersey.src; // otherwise the jersey is part of the background
    if (this.video) { const c = document.createElement('canvas'); sh.replaceChildren(c); const paint = cutout(c); this.paint = () => { if (this.video.readyState > 1) paint(this.video, this.video.videoWidth, this.video.videoHeight); }; }
    else sh.replaceChildren(picture(scene.shubman.photo)); // stands in until the video arrives
    $('kid-name').textContent = kid.name; $('kid-number').textContent = scene.phone.number ? kid.number : '';
    this.layOut(scene.phone);
    this.closeUp(true);
  }

  layOut(l) {
    $('background').replaceChildren(Object.assign(new Image(), { src: l.background, alt: '' }));
    $('jersey').hidden = !l.jersey; $('stage').classList.toggle('framed', !!l.glass);
    if (l.jersey) place($('jersey'), l.jersey);
    place($('sheen'), l.glass ?? l.jersey); place($('shubman'), l.shubman);
    $('cheer').style.setProperty('--shout', (l.shout ?? 13) / 100);
    for (const [id, s] of [['kid-name', l.name], ['kid-number', l.number]]) {
      if (!s) continue; // the line under the name can be part of the background
      const el = $(id);
      Object.assign(el.style, { left: s.x + '%', top: s.y + '%', color: s.color ?? this.scene.lettering, fontSize: s.size + 'cqw' });
      if (s.w) { const max = $('scene').clientWidth * s.w / 100; if (el.offsetWidth > max) el.style.fontSize = s.size * max / el.offsetWidth + 'cqw'; }
    }
    this.zoom = l.introZoom;
    $('scene').style.transformOrigin = `${l.name.x}% ${l.name.y}%`;
  }

  closeUp(on) {
    $('scene').classList.remove('drift');
    $('scene').style.transform = on ? `scale(${this.zoom})` : 'none';
    $('shubman').style.transform = on ? 'translateY(110%)' : 'none';
  }

  schedule(clip, at, ctx = this.ctx) {
    const src = ctx.createBufferSource(), g = ctx.createGain(), end = at + clip.length;
    src.buffer = clip.buffer; src.connect(g).connect(ctx.destination);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(clip.gain, at + .008);
    g.gain.setValueAtTime(clip.gain, end - .02); g.gain.linearRampToValueAtTime(0, end);
    src.start(at, clip.start, clip.length);
  }

  play() {
    const { ctx, video, body } = this;
    this.closeUp(true);
    if (video) { video.pause(); video.currentTime = this.from; }
    const { intro, from } = this, t0 = ctx.currentTime + LEAD;
    const joins = intro ? t0 + intro.length + PAUSE : ctx.currentTime + OPENING, end = joins + this.main.length;
    const tBody = joins - from; // when the video's first frame would have played
    if (intro) this.schedule(intro, t0);
    this.schedule(this.main, joins);
    this.length = end - ctx.currentTime; this.gap = 16;
    let caption = '', wide = false, drifting = false, before = performance.now();
    $('caption').textContent = ''; $('cheer').replaceChildren();
    const mood = m => { $('stage').dataset.mood = m; };
    mood('name');
    return this.playing = new Promise(done => {
      const tick = () => {
        const now = ctx.currentTime, t = now - tBody, clock = performance.now();
        this.gap += (Math.min(200, clock - before) - this.gap) * .1; before = clock; // recent time between pictures, in ms
        if (!wide && t >= from - .12) { wide = true; this.closeUp(false); mood('room'); }
        if (!drifting && t >= from + 1) { drifting = true; $('scene').classList.add('drift'); }
        if (video) {
          if (t >= from && video.paused && !video.ended) video.play().catch(() => {});
          if (t > from + .3 && !video.ended) { // small gaps are closed by a slight change of speed, big ones by a jump
            const ahead = video.currentTime - t;
            if (Math.abs(ahead) > .25) video.currentTime = t;
            else video.playbackRate = Math.abs(ahead) > .02 ? Math.min(1.1, Math.max(.9, 1 - ahead)) : 1;
          }
          this.paint();
        }
        const line = t >= from ? body.cues.findLast(c => c.t <= t)?.text : intro && now >= t0 ? `Hey ${this.kid.name}!` : '';
        if (line && line !== caption) { $('caption').textContent = caption = line; if (/^a+va de/i.test(line)) cheer(); }
        if (now < end) requestAnimationFrame(tick); else { this.playing = null; done(); }
      };
      tick();
    });
  }
}

// The voice says "Hey" loudly and the name more softly, so quiet speech is lifted towards the loud part.
function evenOut(buffer) {
  const d = buffer.getChannelData(0), n = Math.round(buffer.sampleRate * .02), rms = [];
  for (let i = 0; i < d.length; i += n) { let s = 0, e = Math.min(d.length, i + n); for (let j = i; j < e; j++) s += d[j] * d[j]; rms.push(Math.sqrt(s / (e - i))); }
  const top = Math.max(...rms), raw = rms.map(x => x < top * .06 ? 1 : Math.min(2.6, (top * .8 / x) ** .7));
  const gain = raw.map((_, i) => { const near = raw.slice(Math.max(0, i - 2), i + 3); return near.reduce((a, x) => a + x, 0) / near.length; });
  for (let j = 0; j < d.length; j++) { const p = Math.max(0, j / n - .5), i = Math.floor(p), a = gain[i], b = gain[i + 1] ?? a; d[j] *= a + (b - a) * (p - i); }
}

// Where the speech starts and ends in a clip, and how loud it is, so the spoken name joins the video evenly.
function speech(buffer) {
  const d = buffer.getChannelData(0), n = Math.round(buffer.sampleRate * .01), rms = [];
  let peak = 0;
  for (let i = 0; i + n <= d.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) { s += d[j] * d[j]; peak = Math.max(peak, Math.abs(d[j])); } rms.push(Math.sqrt(s / n)); }
  const top = Math.max(...rms), loud = rms.filter(x => x > top * .1);
  const first = Math.max(0, rms.findIndex(x => x > top * .03) - 2), last = Math.min(rms.length, rms.findLastIndex(x => x > top * .1) + 11);
  return { start: first * .01, length: (last - first) * .01, peak, level: Math.sqrt(loud.reduce((a, x) => a + x * x, 0) / loud.length) };
}

// The signature line gets big lettering and one burst of confetti, then a few slow pieces until the greeting is replayed.
function cheer() {
  const shout = Object.assign(new Image(), { src: 'assets/aava-de.webp', alt: '' });
  const bits = confetti().map(b => {
    const s = document.createElement('i');
    if (b.slow) s.className = 'slow';
    s.style.cssText = `left:${b.left}%;background:${b.color};animation-delay:${b.delay}s;animation-duration:${b.time}s;--x:${b.x}cqw;--r:${b.turn}deg`;
    return s;
  });
  $('cheer').replaceChildren(...bits, shout);
}

export const confetti = () => Array.from({ length: 36 }, (_, i) => {
  const slow = i < 6;
  return { slow, left: Math.random() * 100, color: ['#FFD012', '#5BCBF5', '#fff', '#D4AC42'][i % 4], delay: slow ? 1.5 + i * 1.1 : Math.random() * .7, time: slow ? 7 + Math.random() * 3 : 2.6, x: Math.random() * 30 - 15, turn: Math.random() * 900 - 450 };
});

function place(el, s) { if (s.w) Object.assign(el.style, { left: s.x + '%', top: s.y + '%', width: s.w + '%', height: s.h + '%' }); }

// The video holds the picture in its top half and the transparency in its bottom half.
export function cutout(canvas) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true });
  if (!gl) throw new Error('WebGL is unavailable');
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0., 1.); }'));
  // Picture was saved over black, so its colour is already premultiplied.
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 v; uniform sampler2D t; void main(){ float y = clamp(v.y, .002, .998) * .5; float m = smoothstep(.03, .97, texture2D(t, vec2(v.x, y + .5)).r); gl_FragColor = vec4(min(texture2D(t, vec2(v.x, y)).rgb, vec3(m)), m); }'));
  gl.linkProgram(p); gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return (picture, width, height) => {
    if (canvas.width !== width || canvas.height !== height / 2) { canvas.width = width; canvas.height = height / 2; gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}
