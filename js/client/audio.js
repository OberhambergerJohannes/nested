'use strict';
// All sound is synthesised with the Web Audio API: effects, bird songs and lofi hip-hop (lofi.js).
// (Named Audio2 to avoid clashing with the browser's built-in Audio constructor.)

const Audio2 = {
  ctx: null, master: null, sfxGain: null, musicGain: null, ambGain: null,
  vol: { music: 0.5, sfx: 0.8 },
  unlocked: false,
  noiseBuf: null,
  listener: { x: 0, y: 0 },
  rainNode: null,
  radio: null,
  amb: null,

  loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem('nested.audio') || '{}');
      if (typeof p.music === 'number') this.vol.music = p.music;
      if (typeof p.sfx === 'number') this.vol.sfx = p.sfx;
    } catch (e) { /* ignore */ }
  },
  savePrefs() { try { localStorage.setItem('nested.audio', JSON.stringify(this.vol)); } catch (e) { /* ignore */ } },

  unlock() {
    if (this.unlocked) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) { return; }
    this.unlocked = true;
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master);
    this.sfxGain = c.createGain(); this.sfxGain.connect(comp);
    this.musicGain = c.createGain(); this.musicGain.connect(comp);
    this.ambGain = c.createGain(); this.ambGain.connect(comp);
    this.applyVolumes();
    const len = c.sampleRate * 1.5;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  },

  applyVolumes() {
    if (!this.ctx) return;
    this.sfxGain.gain.value = this.vol.sfx;
    this.musicGain.gain.value = this.vol.music * 0.56;   // the radio's songs sit around -16 LUFS
    this.ambGain.gain.value = this.vol.sfx * 0.6;
  },

  // --------------------------------------------------------------- primitives
  // Where a sound at (x, y) goes: a gain node, with volume and pan by distance to the listener;
  // null when there is no sound or it is too far away to hear
  _out(x, y) {
    const c = this.ctx;
    if (!c) return null;
    const g = c.createGain();
    let v = 1;
    if (x != null) {
      const dx = x - this.listener.x, dy = y - this.listener.y, d = Math.hypot(dx, dy);
      v = clamp(1 - d / 260, 0, 1);
      if (c.createStereoPanner) {
        const p = c.createStereoPanner();
        p.pan.value = clamp(dx / 200, -0.8, 0.8);
        g.connect(p); p.connect(this.sfxGain);
      } else g.connect(this.sfxGain);
    } else g.connect(this.sfxGain);
    g.gain.value = v;
    return v > 0.01 ? g : null;
  },

  tone(dest, t, f0, f1, dur, vol, type, attack) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    const a = attack || 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  },

  noise(dest, t, dur, vol, ftype, f0, f1, q) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = ftype || 'bandpass';
    f.frequency.setValueAtTime(f0 || 2000, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q || 1;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.0); s.stop(t + dur + 0.02);
  },

  // --------------------------------------------------------------- effects
  sfx(name, x, y) {
    const d = this._out(x, y);
    if (!d) return;
    const t = this.ctx.currentTime + 0.01;
    switch (name) {
      case 'step': this.noise(d, t, 0.06, 0.05, 'lowpass', 900, 400, 0.7); break;
      case 'stepw': this.noise(d, t, 0.1, 0.07, 'bandpass', 1400, 600, 1.5); break;
      case 'rustle': this.noise(d, t, 0.22, 0.25, 'bandpass', 3200, 1800, 0.8); this.noise(d, t + 0.08, 0.18, 0.15, 'bandpass', 4200, 2400, 1); break;
      case 'shake': for (let i = 0; i < 4; i++) this.noise(d, t + i * 0.06, 0.12, 0.2, 'bandpass', 2600 + i * 300, 1600, 0.9); break;
      case 'pop': this.tone(d, t, 620, 990, 0.09, 0.22, 'sine'); this.tone(d, t + 0.05, 990, 1320, 0.08, 0.14, 'triangle'); break;
      case 'pickup': this.tone(d, t, 880, 880, 0.07, 0.18, 'square'); this.tone(d, t + 0.06, 1320, 1320, 0.1, 0.12, 'square'); break;
      case 'mud': this.noise(d, t, 0.25, 0.3, 'lowpass', 600, 180, 1.2); this.tone(d, t, 180, 90, 0.2, 0.18, 'sine'); break;
      case 'scrape': for (let i = 0; i < 5; i++) this.noise(d, t + i * 0.035, 0.05, 0.15, 'highpass', 3000, 0, 0.7); break;
      case 'dig': this.noise(d, t, 0.18, 0.3, 'lowpass', 1200, 300, 1); this.tone(d, t, 140, 80, 0.12, 0.2, 'triangle'); break;
      case 'splash': this.noise(d, t, 0.45, 0.35, 'bandpass', 1800, 500, 0.8); this.noise(d, t + 0.05, 0.3, 0.2, 'highpass', 4000, 0, 1); break;
      case 'silk': for (let i = 0; i < 4; i++) this.tone(d, t + i * 0.05, 2400 + i * 400, 2600 + i * 400, 0.12, 0.05, 'sine'); break;
      case 'crumble': for (let i = 0; i < 6; i++) this.noise(d, t + i * 0.04, 0.06, 0.18, 'bandpass', 900 + Math.random() * 600, 0, 2); break;
      case 'place': this.tone(d, t, 220, 160, 0.12, 0.3, 'triangle'); this.noise(d, t, 0.1, 0.2, 'lowpass', 800, 0, 1); break;
      case 'plant': this.noise(d, t, 0.15, 0.2, 'lowpass', 900, 300, 1); this.tone(d, t + 0.08, 520, 780, 0.12, 0.1, 'sine'); break;
      case 'build': [523, 659, 784, 1046].forEach((f, i) => this.tone(d, t + i * 0.09, f, f, 0.25, 0.14, 'triangle')); this.noise(d, t, 0.3, 0.15, 'bandpass', 2400, 1200, 1); break;
      case 'craft': [392, 523, 659].forEach((f, i) => this.tone(d, t + i * 0.08, f, f, 0.18, 0.13, 'square')); this.noise(d, t, 0.08, 0.3, 'lowpass', 1500, 0, 1); break;
      case 'coin': this.tone(d, t, 988, 988, 0.08, 0.15, 'square'); this.tone(d, t + 0.07, 1319, 1319, 0.22, 0.13, 'square'); break;
      case 'click': this.tone(d, t, 1400, 1100, 0.04, 0.08, 'square'); break;
      case 'tick': this.tone(d, t, 1800, 1800, 0.02, 0.05, 'square'); break;
      case 'open': this.tone(d, t, 440, 660, 0.1, 0.1, 'triangle'); this.noise(d, t, 0.12, 0.08, 'bandpass', 3000, 2000, 1); break;
      case 'close': this.tone(d, t, 660, 440, 0.1, 0.1, 'triangle'); break;
      case 'error': this.tone(d, t, 180, 140, 0.18, 0.18, 'sawtooth'); break;
      case 'page': this.noise(d, t, 0.18, 0.15, 'bandpass', 5000, 2500, 0.6); break;
      case 'clue': [784, 988, 1175, 1568].forEach((f, i) => this.tone(d, t + i * 0.1, f, f, 0.3, 0.12, 'sine')); break;
      case 'arrive': [659, 784, 988].forEach((f, i) => this.tone(d, t + i * 0.12, f, f * 1.01, 0.3, 0.12, 'triangle')); break;
      case 'chime': [880, 1175, 1568].forEach((f, i) => this.tone(d, t + i * 0.09, f, f, 0.35, 0.07, 'triangle', 0.005)); break;
      case 'fanfare': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(d, t + i * 0.13, f, f, i === 6 ? 0.6 : 0.2, 0.15, 'square')); break;
      case 'chirps': for (let i = 0; i < 6; i++) this.tone(d, t + i * 0.07 + Math.random() * 0.03, 3600 + Math.random() * 900, 4200, 0.05, 0.05, 'sine'); break;
      case 'brush': for (let i = 0; i < 3; i++) this.noise(d, t + i * 0.1, 0.12, 0.12, 'bandpass', 2200, 1600, 1); break;
      case 'sleep': [392, 330, 262].forEach((f, i) => this.tone(d, t + i * 0.25, f, f, 0.5, 0.12, 'sine', 0.05)); break;
      case 'mail': this.tone(d, t, 880, 880, 0.12, 0.12, 'sine'); this.tone(d, t + 0.14, 1175, 1175, 0.2, 0.12, 'sine'); break;
      case 'quack': for (let i = 0; i < 2; i++) { const o = this.tone(d, t + i * 0.22, 420, 300, 0.16, 0.12, 'sawtooth'); void o; } break;
      case 'neigh': this.tone(d, t, 600, 900, 0.3, 0.06, 'sawtooth'); this.tone(d, t + 0.3, 900, 500, 0.4, 0.06, 'sawtooth'); break;
      case 'baa': this.tone(d, t, 330, 300, 0.4, 0.07, 'sawtooth', 0.04); break;
      case 'knock': for (let i = 0; i < 3; i++) { this.noise(d, t + i * 0.16, 0.06, 0.4, 'lowpass', 500, 120, 2); this.tone(d, t + i * 0.16, 160, 110, 0.06, 0.2, 'triangle'); } break;
      case 'cluck': for (let i = 0; i < 3; i++) this.tone(d, t + i * 0.1, 700, 500, 0.06, 0.08, 'square'); break;
      // nestlings begging: thin, urgent cheeps; bigger chicks peep lower; owlets hiss
      case 'cheep': for (let i = 0; i < 9; i++) { const f = 5200 + ((i * 7) % 5) * 380; this.tone(d, t + i * 0.065 + (i % 3) * 0.012, f, f * 1.18, 0.045, 0.035, 'sine'); } break;
      case 'peep': for (let i = 0; i < 5; i++) { const f = 2300 + (i % 2) * 300; this.tone(d, t + i * 0.13, f, f * 1.25, 0.09, 0.05, 'triangle'); } break;
      case 'hiss': this.noise(d, t, 0.55, 0.09, 'bandpass', 5200, 4200, 0.8); this.noise(d, t + 0.7, 0.5, 0.07, 'bandpass', 5000, 4000, 0.8); break;
    }
  },

  // --------------------------------------------------------------- bird songs
  song(spId, x, y) {
    const d = this._out(x, y);
    if (!d) return;
    // a bird singing close by: the music makes room for it
    if (this.radio && d.gain.value > 0.3) this.radio.duckForBird(this.ctx.currentTime, 1.5);
    const t = this.ctx.currentTime + 0.02;
    const R = Math.random;
    const T = (dt, f0, f1, dur, v, type) => this.tone(d, t + dt, f0, f1, dur, v == null ? 0.07 : v, type || 'sine');
    switch (spId) {
      case 'blackbird': { // mellow fluting phrase ending in a squeaky twitter
        let k = 0;
        for (let i = 0; i < 5; i++) { const f = 1400 + R() * 900; T(k, f, f * (0.9 + R() * 0.25), 0.18 + R() * 0.12, 0.08); k += 0.22 + R() * 0.08; }
        for (let i = 0; i < 4; i++) T(k + i * 0.05, 4500 + R() * 1500, 5200, 0.04, 0.035);
        break;
      }
      case 'robin': { let k = 0; for (let i = 0; i < 7; i++) { const f = 3000 + R() * 3500; T(k, f, f * (R() < 0.5 ? 0.7 : 1.3), 0.08 + R() * 0.1, 0.05); k += 0.12 + R() * 0.1; } break; }
      case 'greattit': for (let i = 0; i < 3; i++) { T(i * 0.42, 5600, 5400, 0.14, 0.06); T(i * 0.42 + 0.18, 4100, 4000, 0.16, 0.06); } break;
      case 'bluetit': { T(0, 6800, 6600, 0.12, 0.04); T(0.18, 6800, 6600, 0.12, 0.04); for (let i = 0; i < 8; i++) T(0.4 + i * 0.06, 4600, 4300, 0.05, 0.045); break; }
      case 'songthrush': { let k = 0; for (let p = 0; p < 3; p++) { const f = 2200 + R() * 2500, f2 = f * (0.8 + R() * 0.5), n = 2 + Math.floor(R() * 2); for (let r = 0; r < n; r++) { T(k, f, f2, 0.09, 0.07); T(k + 0.1, f2, f, 0.08, 0.06); k += 0.24; } k += 0.15; } break; }
      case 'woodpigeon': { const s = [[0, 0.35, 380], [0.45, 0.5, 420], [1.0, 0.3, 380], [1.4, 0.3, 360], [1.75, 0.25, 340]]; for (const [k, dur, f] of s) T(k, f, f * 0.92, dur, 0.13, 'sine'); break; }
      case 'wren': { let k = 0; for (let i = 0; i < 26; i++) { const f = 4000 + R() * 3500; T(k, f, f * (0.85 + R() * 0.3), 0.04, 0.07); k += 0.045 + (i % 9 === 8 ? 0.12 : 0); } break; }
      case 'swallow': { let k = 0; for (let i = 0; i < 12; i++) { const f = 3000 + R() * 2500; T(k, f, f * (0.8 + R() * 0.4), 0.05, 0.045); k += 0.07 + R() * 0.06; } for (let i = 0; i < 6; i++) this.noise(d, t + k + i * 0.025, 0.02, 0.05, 'bandpass', 3500, 0, 4); break; }
      case 'martin': for (let i = 0; i < 4; i++) { T(i * 0.2, 2800, 3600, 0.06, 0.05); T(i * 0.2 + 0.07, 3600, 2900, 0.06, 0.04); } break;
      case 'mallard': for (let i = 0; i < 4; i++) { const k = i * 0.25; const v = 0.12 - i * 0.02; this.tone(d, t + k, 520, 360, 0.18, v, 'sawtooth'); this.noise(d, t + k, 0.15, v * 0.6, 'bandpass', 1100, 700, 3); } break;
      case 'goldfinch': { let k = 0; for (let i = 0; i < 16; i++) { const f = 3500 + R() * 3500; T(k, f, f * (0.85 + R() * 0.35), 0.05, 0.05); k += 0.06 + R() * 0.04; } break; }
      case 'longtailed': { for (let i = 0; i < 3; i++) T(i * 0.12, 7500, 7300, 0.08, 0.04); for (let i = 0; i < 5; i++) this.noise(d, t + 0.45 + i * 0.03, 0.03, 0.06, 'bandpass', 3000, 0, 5); break; }
      case 'woodpecker': { for (let i = 0; i < 16; i++) this.noise(d, t + i * 0.045, 0.03, 0.4 - i * 0.015, 'bandpass', 700, 0, 3); T(1.0, 2600, 2200, 0.05, 0.06, 'square'); break; }
      case 'reedwarbler': { let k = 0; for (let i = 0; i < 18; i++) { const harsh = R() < 0.35; if (harsh) this.noise(d, t + k, 0.05, 0.08, 'bandpass', 2500, 0, 3); else T(k, 2500 + R() * 2500, 2200 + R() * 2000, 0.06, 0.05); k += 0.08 + (i % 3 === 2 ? 0.05 : 0); } break; }
      case 'crossbill': for (let i = 0; i < 4; i++) T(i * 0.14, 3200, 2600, 0.05, 0.07, 'square'); break;
      case 'kingfisher': for (let i = 0; i < 3; i++) T(i * 0.25, 6000, 7000, 0.12, 0.07); break;
      case 'barnowl': { this.noise(d, t, 1.4, 0.18, 'bandpass', 2600, 3400, 2.2); this.noise(d, t, 1.2, 0.1, 'bandpass', 4500, 5200, 3); break; }
      case 'penduline': T(0, 6500, 4200, 0.6, 0.05); T(0.9, 6400, 4300, 0.55, 0.04); break;
      case 'cuckoo': for (let i = 0; i < 3; i++) { T(i * 0.9, 700, 690, 0.22, 0.13, 'sine'); T(i * 0.9 + 0.3, 580, 570, 0.32, 0.13, 'sine'); } break;
      case 'stork': { for (let i = 0; i < 22; i++) { const g = Math.sin(i / 22 * Math.PI); this.noise(d, t + i * 0.06 - g * 0.01, 0.025, 0.12 + g * 0.2, 'bandpass', 1400, 0, 2); } break; }
      case 'nuthatch': for (let i = 0; i < 6; i++) T(i * 0.13, 2300, 3300, 0.07, 0.08); break;
      case 'skylark': { let k = 0; for (let i = 0; i < 46; i++) { const f = 2600 + R() * 3200; T(k, f, f * (0.85 + R() * 0.3), 0.045, 0.045); k += 0.05 + (R() < 0.08 ? 0.08 : 0); } break; }
      case 'plover': T(0, 3700, 2700, 0.32, 0.07); T(0.6, 3700, 2700, 0.3, 0.06); break;
      case 'swift': for (let i = 0; i < 3; i++) { T(i * 0.45, 5400, 6600, 0.32, 0.04); this.noise(d, t + i * 0.45, 0.32, 0.05, 'bandpass', 6200, 5600, 6); } break;
      case 'tawny': { // the male's quavering hoot
        T(0, 560, 520, 0.42, 0.13, 'sine');
        for (let i = 0; i < 3; i++) T(1.0 + i * 0.12, 600, 560, 0.09, 0.09, 'sine');
        for (let i = 0; i < 9; i++) T(1.45 + i * 0.09, 590 - i * 6, 570 - i * 6, 0.09, 0.12 - i * 0.008, 'sine');
        break;
      }
      case 'heron': this.tone(d, t, 320, 220, 0.38, 0.1, 'sawtooth'); this.noise(d, t, 0.38, 0.16, 'bandpass', 900, 600, 2); break;
      case 'shrike': { for (let i = 0; i < 3; i++) this.noise(d, t + i * 0.16, 0.06, 0.12, 'bandpass', 2800, 0, 3); let k = 0.6; for (let i = 0; i < 7; i++) { const f = 2400 + R() * 2600; T(k, f, f * (0.85 + R() * 0.3), 0.07, 0.04); k += 0.1; } break; }
      case 'beeeater': for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) T(i * 0.42 + j * 0.026, 2250 + j * 50, 2350 + j * 50, 0.024, 0.05, 'triangle'); break;
      case 'flycatcher': { T(0, 5200, 5000, 0.08, 0.05); T(0.12, 4400, 4600, 0.07, 0.05); T(0.24, 5200, 5000, 0.08, 0.05); T(0.36, 3800, 4200, 0.12, 0.05); break; }
      case 'nightingale': {
        let k = 0;
        for (let i = 0; i < 4; i++) { T(k, 1300, 1250, 0.32, 0.03 + i * 0.02, 'sine'); k += 0.42; }
        for (let i = 0; i < 6; i++) { this.tone(d, t + k + i * 0.06, 900, 700, 0.05, 0.1, 'square'); }
        k += 0.5;
        for (let i = 0; i < 10; i++) { const f = 2500 + R() * 3500; T(k, f, f * (0.8 + R() * 0.4), 0.06, 0.06); k += 0.08; }
        break;
      }
      case 'dipper': { let k = 0; for (let i = 0; i < 3; i++) { T(k, 6000, 5200, 0.04, 0.06); k += 0.12; } for (let i = 0; i < 8; i++) { const f = 3500 + R() * 2500; T(k, f, f * 0.9, 0.05, 0.04); k += 0.07; } break; }
      case 'sandmartin': for (let i = 0; i < 8; i++) this.noise(d, t + i * 0.09 + R() * 0.03, 0.05, 0.08, 'bandpass', 3800, 3000, 4); break;
      case 'jackdaw': for (let i = 0; i < 2; i++) { this.tone(d, t + i * 0.32, 1300, 1100, 0.09, 0.08, 'square'); this.noise(d, t + i * 0.32, 0.08, 0.1, 'bandpass', 1600, 1200, 3); } break;
      case 'nightjar': { for (let i = 0; i < 60; i++) this.tone(d, t + i * 0.035, i % 2 ? 1550 : 1750, i % 2 ? 1500 : 1700, 0.03, 0.05, 'square'); break; }
      case 'longeared': T(0, 330, 310, 0.35, 0.12, 'sine'); T(2.4, 330, 310, 0.35, 0.12, 'sine'); break;
      case 'corncrake': for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) this.noise(d, t + i * 0.6 + j * 0.2, 0.14, 0.14, 'bandpass', 2400, 2600, 5); break;
      case 'eagleowl': T(0, 210, 230, 0.25, 0.16, 'sine'); T(0.45, 240, 200, 0.4, 0.14, 'sine'); break;
      case 'littleowl': T(0, 1400, 1050, 0.4, 0.08, 'sine'); T(1.2, 1450, 1080, 0.38, 0.07, 'sine'); break;
      case 'woodcock': T(0, 600, 560, 0.12, 0.06, 'sawtooth'); T(0.14, 600, 560, 0.12, 0.06, 'sawtooth'); T(0.5, 6500, 7200, 0.08, 0.04); break;
      // ---- added species
      case 'goldcrest': { let k = 0; for (let i = 0; i < 4; i++) { T(k, 7600, 7000, 0.07, 0.03); T(k + 0.08, 8200, 7600, 0.06, 0.03); k += 0.17; } for (let i = 0; i < 5; i++) T(k + i * 0.05, 7400 - i * 300, 6800 - i * 300, 0.04, 0.03); break; }
      case 'treecreeper': { let k = 0; for (let i = 0; i < 9; i++) { T(k, 7000 - i * 300, 6700 - i * 300, 0.06, 0.035); k += 0.07; } T(k + 0.05, 5200, 7200, 0.12, 0.035); break; }
      case 'bullfinch': T(0, 1900, 1700, 0.28, 0.07, 'sine'); T(0.9, 1850, 1650, 0.3, 0.06, 'sine'); break;
      case 'yellowhammer': { for (let i = 0; i < 7; i++) T(i * 0.11, 5600, 5400, 0.06, 0.05); T(0.85, 4400, 4500, 0.12, 0.06); T(1.0, 3500, 3300, 0.45, 0.06); break; }
      case 'kestrel': for (let i = 0; i < 6; i++) { T(i * 0.13, 3300, 3000, 0.09, 0.07, 'triangle'); } break;
      case 'lapwing': { T(0, 1600, 2900, 0.18, 0.08); T(0.2, 2900, 1800, 0.22, 0.07); T(0.9, 1700, 3000, 0.16, 0.07); T(1.08, 3000, 1900, 0.2, 0.06); break; }
      case 'waterrail': { // "sharming": grunts, then a piglet-like squeal
        for (let i = 0; i < 3; i++) this.noise(d, t + i * 0.16, 0.1, 0.1, 'bandpass', 900, 700, 3);
        this.tone(d, t + 0.55, 2400, 1300, 0.7, 0.07, 'sawtooth'); this.noise(d, t + 0.55, 0.7, 0.06, 'bandpass', 2600, 1600, 2);
        break;
      }
      case 'scopsowl': T(0, 1220, 1180, 0.22, 0.08, 'sine'); T(2.6, 1220, 1180, 0.22, 0.08, 'sine'); break;
      case 'hoopoe': for (let i = 0; i < 3; i++) T(i * 0.2, 520, 500, 0.12, 0.12, 'sine'); break;
      case 'oriole': { T(0, 1500, 1900, 0.14, 0.08); T(0.15, 1900, 1400, 0.12, 0.08); T(0.3, 1700, 2200, 0.2, 0.08); T(0.52, 2200, 1600, 0.18, 0.07); break; }
      case 'waxwing': for (let i = 0; i < 3; i++) { for (let j = 0; j < 8; j++) T(i * 0.5 + j * 0.03, 6200, 5900, 0.025, 0.035); } break;
      case 'osprey': for (let i = 0; i < 6; i++) T(i * 0.16, 2600 + i * 60, 2300 + i * 60, 0.1, 0.06); break;
      case 'bluethroat': { let k = 0; for (let i = 0; i < 4; i++) { T(k, 4200, 4200, 0.06, 0.05); k += 0.09; } for (let i = 0; i < 8; i++) { const f = 2500 + R() * 4000; T(k, f, f * (0.8 + R() * 0.4), 0.07, 0.05); k += 0.09; } this.noise(d, t + k, 0.05, 0.08, 'bandpass', 3000, 0, 4); break; }
      case 'hawfinch': T(0, 7200, 6400, 0.05, 0.07, 'square'); T(0.5, 7200, 6400, 0.05, 0.06, 'square'); break;
      // ---- fifth update
      case 'chaffinch': { // a rattling run that speeds up and ends in a flourish
        let k = 0, f = 5200;
        for (let i = 0; i < 11; i++) { T(k, f, f * 0.92, 0.05, 0.05); k += Math.max(0.045, 0.11 - i * 0.007); f -= 180; }
        T(k + 0.03, 3600, 4800, 0.07, 0.06); T(k + 0.12, 4800, 2800, 0.12, 0.06);
        break;
      }
      case 'blackcap': { let k = 0; for (let i = 0; i < 4; i++) { const f = 3000 + R() * 1200; T(k, f, f * 1.05, 0.07, 0.03 + i * 0.008); k += 0.09; } for (let i = 0; i < 6; i++) { const f = 2000 + R() * 1800; T(k, f, f * (0.85 + R() * 0.35), 0.13, 0.07, 'sine'); k += 0.15; } break; }
      case 'wagtail': for (let i = 0; i < 2; i++) { T(i * 0.14, 5200, 4400, 0.05, 0.06); this.noise(d, t + i * 0.14, 0.05, 0.05, 'bandpass', 4800, 0, 5); } break;
      case 'greenwoodpecker': for (let i = 0; i < 10; i++) T(i * 0.1, 1700 - i * 25, 1500 - i * 25, 0.08, 0.09, 'triangle'); break;
      case 'jay': for (let i = 0; i < 2; i++) { this.noise(d, t + i * 0.45, 0.28, 0.16, 'bandpass', 2100, 1600, 2); this.tone(d, t + i * 0.45, 900, 750, 0.26, 0.04, 'sawtooth'); } break;
      case 'redstart': { T(0, 4200, 4100, 0.18, 0.06); T(0.24, 3600, 3300, 0.1, 0.05); T(0.36, 3300, 3000, 0.1, 0.05); for (let i = 0; i < 5; i++) { const f = 3000 + R() * 2500; T(0.5 + i * 0.06, f, f * 0.9, 0.05, 0.04); } break; }
      case 'grebe': for (let i = 0; i < 4; i++) { this.tone(d, t + i * 0.13, 420, 360, 0.1, 0.09, 'sawtooth'); this.noise(d, t + i * 0.13, 0.09, 0.06, 'bandpass', 900, 700, 3); } break;
      case 'tern': for (let i = 0; i < 2; i++) { this.tone(d, t + i * 0.6, 3400, 2300, 0.35, 0.06, 'sawtooth'); this.noise(d, t + i * 0.6, 0.3, 0.05, 'bandpass', 3000, 2400, 4); } break;
      case 'stonecurlew': T(0, 1300, 2100, 0.28, 0.09, 'sine'); T(0.3, 2100, 1650, 0.32, 0.09, 'sine'); T(1.0, 1350, 2150, 0.26, 0.07, 'sine'); T(1.28, 2150, 1700, 0.3, 0.07, 'sine'); break;
      case 'marshharrier': for (let i = 0; i < 3; i++) T(i * 0.32, 2700, 1900, 0.22, 0.06); break;
      case 'redkite': T(0, 2300, 2600, 0.25, 0.07); T(0.27, 2600, 1700, 0.4, 0.07); T(0.75, 1800, 2400, 0.15, 0.05); T(0.92, 2400, 1700, 0.3, 0.05); break;
      case 'goose': for (let i = 0; i < 3; i++) { const k = i * 0.32 + R() * 0.08; this.tone(d, t + k, 330, 300, 0.16, 0.07, 'sawtooth'); this.tone(d, t + k, 660, 560, 0.14, 0.03, 'square'); } break;
      case 'tsip': for (let i = 0; i < 3; i++) T(i * 0.28 + R() * 0.1, 6200, 5400, 0.05, 0.04); break;
      case 'crane': for (let i = 0; i < 3; i++) { this.tone(d, t + i * 0.38, 760, 700, 0.3, 0.1, 'triangle'); this.tone(d, t + i * 0.38, 1520, 1400, 0.3, 0.03, 'sawtooth'); } break;
      case 'wallcreeper': for (let i = 0; i < 4; i++) T(i * 0.3, 3800 + i * 300, 4600 + i * 300, 0.2, 0.04); break;
      case 'crow': for (let i = 0; i < 3; i++) { this.tone(d, t + i * 0.42, 620, 520, 0.28, 0.08, 'sawtooth'); this.noise(d, t + i * 0.42, 0.26, 0.12, 'bandpass', 1100, 800, 2); } break;
      case 'gull': for (let i = 0; i < 3; i++) { this.tone(d, t + i * 0.3, 1900, 1100, 0.24, 0.07, 'sawtooth'); this.noise(d, t + i * 0.3, 0.22, 0.04, 'bandpass', 1800, 1200, 3); } break;
      // ---- sixth update
      case 'chiffchaff': for (let i = 0; i < 8; i++) T(i * 0.28, i % 2 ? 4300 : 5200, i % 2 ? 4100 : 5000, 0.09, 0.06); break;
      case 'moorhen': { this.tone(d, t, 1300, 900, 0.12, 0.08, 'square'); this.noise(d, t, 0.12, 0.06, 'bandpass', 1500, 1000, 3); T(0.5, 2200, 1700, 0.06, 0.05, 'square'); break; }
      case 'stockdove': for (let i = 0; i < 4; i++) { T(i * 0.62, 330, 360, 0.18, 0.12, 'sine'); T(i * 0.62 + 0.2, 380, 300, 0.26, 0.1, 'sine'); } break;
      case 'turtledove': for (let i = 0; i < 3; i++) for (let j = 0; j < 12; j++) T(i * 0.75 + j * 0.035, 560 + (j % 2) * 40, 540, 0.03, 0.08, 'sine'); break;
      case 'spottedfly': T(0, 7600, 7200, 0.08, 0.04); T(0.5, 7400, 7000, 0.06, 0.04); this.noise(d, t + 0.62, 0.03, 0.06, 'bandpass', 3000, 0, 4); break;
      case 'blackredstart': { for (let i = 0; i < 4; i++) T(i * 0.1, 3800 - i * 200, 3600 - i * 200, 0.07, 0.05); for (let i = 0; i < 10; i++) this.noise(d, t + 0.6 + i * 0.03, 0.025, 0.06, 'bandpass', 4500, 0, 6); T(1.0, 3000, 2600, 0.15, 0.05); break; }
      case 'wheatear': { this.noise(d, t, 0.05, 0.1, 'bandpass', 4000, 0, 5); this.noise(d, t + 0.15, 0.05, 0.1, 'bandpass', 4000, 0, 5); let k = 0.5; for (let i = 0; i < 6; i++) { const f = 2500 + R() * 2500; T(k, f, f * 0.9, 0.06, 0.04); k += 0.08; } break; }
      case 'greywagtail': for (let i = 0; i < 2; i++) T(i * 0.12, 6200, 5600, 0.05, 0.06); break;
      case 'siskin': { let k = 0; for (let i = 0; i < 12; i++) { const f = 4000 + R() * 3000; T(k, f, f * (0.8 + R() * 0.4), 0.05, 0.04); k += 0.06; } T(k + 0.05, 3000, 5200, 0.35, 0.04); break; }
      case 'swan': { this.noise(d, t, 0.5, 0.1, 'bandpass', 2500, 1800, 1.5); for (let i = 0; i < 6; i++) this.noise(d, t + 0.8 + i * 0.12, 0.08, 0.08, 'bandpass', 500, 0, 2); break; }
      case 'buzzard': T(0, 2400, 1700, 0.7, 0.07); T(1.1, 2300, 1650, 0.6, 0.05); break;
      case 'tengmalm': for (let i = 0; i < 7; i++) T(i * 0.14, 720 + i * 8, 700 + i * 8, 0.09, 0.1, 'sine'); break;
      case 'spoonbill': this.noise(d, t, 0.2, 0.08, 'bandpass', 600, 400, 2); break;
      case 'seaeagle': for (let i = 0; i < 6; i++) T(i * 0.13, 2600 - i * 80, 2300 - i * 80, 0.09, 0.07); break;
      case 'rosystarling': { let k = 0; for (let i = 0; i < 10; i++) { if (R() < 0.4) this.noise(d, t + k, 0.05, 0.06, 'bandpass', 3500, 0, 5); else T(k, 2000 + R() * 3000, 2000 + R() * 3000, 0.07, 0.05); k += 0.1; } break; }
      case 'collareddove': { T(0, 520, 500, 0.2, 0.1, 'sine'); T(0.28, 620, 600, 0.38, 0.12, 'sine'); T(0.75, 480, 460, 0.28, 0.1, 'sine'); break; }
      case 'rook': for (let i = 0; i < 2; i++) { this.tone(d, t + i * 0.5, 540, 480, 0.3, 0.08, 'sawtooth'); this.noise(d, t + i * 0.5, 0.28, 0.12, 'bandpass', 900, 700, 2); } break;
      case 'sparrow': for (let i = 0; i < 5; i++) { const f = 3200 + R() * 600; T(i * 0.22, f, f * 0.85, 0.08, 0.06, 'triangle'); } break;
      case 'starling': { let k = 0; for (let i = 0; i < 10; i++) { const r = R(); if (r < 0.3) this.noise(d, t + k, 0.05, 0.06, 'bandpass', 3000 + R() * 2000, 0, 6); else T(k, 1500 + R() * 4000, 1500 + R() * 4000, 0.1 + R() * 0.15, 0.05); k += 0.14 + R() * 0.1; } break; }
      case 'magpie': for (let i = 0; i < 6; i++) { this.noise(d, t + i * 0.11, 0.07, 0.16, 'bandpass', 1900, 1500, 2.5); this.tone(d, t + i * 0.11, 900, 700, 0.06, 0.04, 'sawtooth'); } break;
      // the females' own calls (js/data/sexes.js: fsong)
      case 'dunnock': { let k = 0; for (let i = 0; i < 18; i++) { const f = 4300 + R() * 1700; T(k, f, f * (0.85 + R() * 0.3), 0.05, 0.045); k += 0.055 + R() * 0.02; } break; } // a hurried, squeaky warble
      case 'greenfinch': { for (let i = 0; i < 7; i++) T(i * 0.09, 3300 + (i % 2) * 500, 3100, 0.07, 0.05); T(0.8, 3200, 4200, 0.75, 0.022, 'sawtooth'); this.noise(d, t + 0.8, 0.75, 0.035, 'bandpass', 3600, 4400, 4); break; } // twitters, then the long, wheezing "dzweee"
      case 'coaltit': for (let i = 0; i < 4; i++) { T(i * 0.28, 7200, 7000, 0.08, 0.045); T(i * 0.28 + 0.11, 5600, 5300, 0.1, 0.045); } break; // a fast, high "tee-chu, tee-chu"
      case 'mistlethrush': { let k = 0; for (let p = 0; p < 3; p++) { const n = 3 + Math.floor(R() * 2); for (let i = 0; i < n; i++) { const f = 2100 + R() * 1500; T(k, f, f * (0.85 + R() * 0.3), 0.12, 0.08); k += 0.15; } k += 0.4; } break; } // loud, wild phrases with pauses
      case 'treesparrow': for (let i = 0; i < 4; i++) { const f = 3900 + R() * 500; T(i * 0.18, f, f * 0.8, 0.06, 0.055, 'triangle'); } break; // higher, sharper chirps than a House Sparrow's
      case 'reedbunting': T(0, 4800, 4400, 0.12, 0.05); T(0.3, 4800, 4400, 0.12, 0.05); T(0.55, 5300, 4700, 0.1, 0.05); for (let i = 0; i < 4; i++) T(0.75 + i * 0.07, 6000, 5200, 0.04, 0.04); break; // short and jerky
      case 'coot': T(0, 2700, 2000, 0.05, 0.08, 'square'); this.noise(d, t, 0.05, 0.05, 'highpass', 3000, 3000, 1); T(0.4, 2800, 2100, 0.05, 0.07, 'square'); break; // his high, sharp "pix"
      case 'cootF': this.tone(d, t, 720, 520, 0.16, 0.09, 'square'); this.noise(d, t, 0.16, 0.06, 'bandpass', 900, 700, 2); break; // her croaking "krök"
      case 'reedling': for (let i = 0; i < 3; i++) T(i * 0.28 + R() * 0.05, 3400, 3200, 0.07, 0.06, 'triangle'); break; // a metallic "ping"
      case 'oystercatcher': { let k = 0; for (let i = 0; i < 9; i++) { T(k, 3100, 2500, 0.1, 0.08); k += Math.max(0.09, 0.24 - i * 0.02); } break; } // loud piping: "kleep, kleep"
      case 'wryneck': for (let i = 0; i < 10; i++) T(i * 0.16, 1450 + i * 12, 1250 + i * 12, 0.11, 0.035, 'sawtooth'); break; // a nasal "kyee-kyee-kyee"
      case 'sparrowhawk': for (let i = 0; i < 8; i++) T(i * 0.1, 2400, 2100, 0.06, 0.07, 'triangle'); break; // a rapid "kek-kek-kek"
      case 'goldeneye': T(0, 1800, 2600, 0.12, 0.04, 'sawtooth'); this.noise(d, t + 0.14, 0.25, 0.05, 'bandpass', 1400, 1100, 3); break; // the drake's nasal, rattling courtship call
      case 'goldeneyeF': for (let i = 0; i < 2; i++) { this.tone(d, t + i * 0.3, 540, 440, 0.18, 0.06, 'sawtooth'); this.noise(d, t + i * 0.3, 0.18, 0.05, 'bandpass', 700, 600, 2); } break; // her hoarse "garr, garr"
      case 'blackwoodpecker': { for (let i = 0; i < 30; i++) this.noise(d, t + i * 0.06, 0.04, 0.5 - i * 0.008, 'bandpass', 450, 0, 3); for (let i = 0; i < 5; i++) T(2.2 + i * 0.22, 1900, 1600, 0.13, 0.07, 'triangle'); break; } // long drumming, then ringing calls
      case 'peregrine': for (let i = 0; i < 6; i++) T(i * 0.2, 1700, 1400, 0.15, 0.04, 'sawtooth'); break; // a harsh "kek-kek-kek"
      case 'fieldfare': for (let i = 0; i < 4; i++) this.noise(d, t + i * 0.12, 0.08, 0.08, 'bandpass', 2400, 1800, 3); break; // a chattering "chack-chack"
      case 'redwing': T(0, 7400, 6800, 0.3, 0.03); break; // the thin "tseep" heard on autumn nights
      case 'cuckooF': for (let i = 0; i < 14; i++) { const f = 1500 - i * 18 + R() * 80; T(i * 0.07, f, f * 0.82, 0.05, 0.07 - i * 0.002, 'sine'); } break; // the bubbling call
      case 'tawnyF': T(0, 1250, 1450, 0.07, 0.09, 'triangle'); T(0.1, 1450, 2050, 0.17, 0.11, 'triangle'); this.noise(d, t + 0.1, 0.17, 0.03, 'bandpass', 1900, 1900, 3); break; // "ke-wick"
      default: T(0, 4000, 3500, 0.1, 0.05);
    }
  },

  // --------------------------------------------------------------- ambience
  setRain(on) {
    if (!this.ctx) return;
    if (on && !this.rainNode) {
      const c = this.ctx;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      const g = c.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 2);
      s.connect(f); f.connect(g); g.connect(this.ambGain); s.start();
      this.rainNode = { s, g };
    } else if (!on && this.rainNode) {
      const r = this.rainNode; this.rainNode = null;
      r.g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 1.5);
      r.s.stop(this.ctx.currentTime + 1.6);
    }
  },

  // Background sounds of the place you're standing in: water babbling near the river and ponds,
  // crickets and frogs on warm nights, wind in winter. Called every frame while playing.
  updateAmbience(S, me, dt) {
    if (!this.ctx || !this.noiseBuf || !S || !me) return;
    const c = this.ctx, now = c.currentTime;
    const a = this.amb || (this.amb = this._makeAmbience());
    a.on = true;
    a.t -= dt;
    if (a.t <= 0) {
      a.t = 400;
      // how much water there is within ~6 tiles, and on which side
      const tx = Math.floor(me.x / TS), ty = Math.floor(me.y / TS);
      let w = 0, sx = 0;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        const x = tx + dx, y = ty + dy, d = Math.hypot(dx, dy);
        if (d > 6.5 || !inBounds(x, y) || !isWaterT(S.tiles[tIdx(x, y)])) continue;
        const k = 1 - d / 6.5;
        w += k; sx += dx * k;
      }
      const winter = S.time.season === WINTER;
      a.water = clamp(w / 9, 0, 1) * (winter ? 0.6 : 1);   // half-frozen in winter
      a.pan = w ? clamp(sx / w / 4, -0.7, 0.7) : 0;
      const m = S.clock();
      a.night = m >= 21 * 60 || m < 5 * 60 ? 1 : m >= 19 * 60 ? (m - 19 * 60) / 120 : m < 6 * 60 + 30 ? 1 - (m - 5 * 60) / 90 : 0;
      a.season = S.time.season; a.wet = S.weather === 'rain' || S.weather === 'snow';
      a.waterG.gain.setTargetAtTime(a.water * 0.09, now, 0.8);
      a.waterP.pan.setTargetAtTime(a.pan, now, 0.8);
      a.windG.gain.setTargetAtTime(winter ? 0.035 + 0.035 * a.night + (S.weather === 'snow' ? 0.03 : 0) : 0, now, 2);
    }
    // little plips and gurgles over the water's hush
    if (a.water > 0.08 && now >= a.nextPlip) {
      a.nextPlip = now + 0.08 + Math.random() * 0.35 / a.water;
      const d = this._ambOut(a.pan + (Math.random() - 0.5) * 0.4, 1);
      const f = 900 + Math.random() * 1600;
      this.tone(d, now + 0.01, f, f * (1.3 + Math.random() * 0.5), 0.03 + Math.random() * 0.03, 0.012 * a.water, 'sine', 0.004);
    }
    // crickets on warm, dry nights (late spring to early autumn)
    const warm = !a.wet && (a.season === SUMMER || (a.season === SPRING && S.time.day > 3) || (a.season === AUTUMN && S.time.day < 4));
    if (warm && a.night > 0.3 && now >= a.nextCricket) {
      a.nextCricket = now + 0.35 + Math.random() * 0.9;
      const d = this._ambOut((Math.random() - 0.5) * 1.4, a.night);
      const f = 4200 + Math.random() * 500, n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) this.tone(d, now + 0.02 + i * 0.045, f, f, 0.022, 0.009, 'sine', 0.003);
    }
    // frogs calling from the water on spring and summer evenings
    if ((a.season === SPRING || a.season === SUMMER) && a.water > 0.15 && a.night > 0.2 && now >= a.nextFrog) {
      a.nextFrog = now + 1.2 + Math.random() * 3.5;
      const d = this._ambOut(a.pan + (Math.random() - 0.5) * 0.5, a.water);
      const f = 230 + Math.random() * 90, n = 3 + (Math.random() * 4 | 0);
      for (let i = 0; i < n; i++) this.tone(d, now + 0.02 + i * 0.05, f, f * 0.85, 0.035, 0.022, 'sawtooth', 0.004);
    }
  },
  // Fade the background sounds out (back to the title screen)
  stopAmbience() {
    const a = this.amb;
    if (!a || !a.on) return;
    a.on = false;
    const now = this.ctx.currentTime;
    a.waterG.gain.setTargetAtTime(0, now, 0.4);
    a.windG.gain.setTargetAtTime(0, now, 0.4);
  },
  _makeAmbience() {
    const c = this.ctx;
    const loop = (rate) => { const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    // water: a soft hiss and a low rush, two loops at different rates so the 1.5 s buffer doesn't repeat audibly
    const waterG = c.createGain(); waterG.gain.value = 0;
    const waterP = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (!waterP.pan) waterP.pan = { setTargetAtTime() {} };
    const hiss = c.createBiquadFilter(); hiss.type = 'bandpass'; hiss.frequency.value = 1500; hiss.Q.value = 0.8;
    const rush = c.createBiquadFilter(); rush.type = 'lowpass'; rush.frequency.value = 420;
    loop(0.93).connect(hiss); loop(1.07).connect(rush);
    const rushG = c.createGain(); rushG.gain.value = 1.6; rush.connect(rushG);
    hiss.connect(waterG); rushG.connect(waterG);
    // a slow swell, like water over stones
    const lfo = c.createOscillator(); lfo.frequency.value = 0.23;
    const depth = c.createGain(); depth.gain.value = 350; lfo.connect(depth); depth.connect(hiss.frequency); lfo.start();
    waterG.connect(waterP); waterP.connect(this.ambGain);
    // wind: low-passed noise whose pitch drifts
    const windG = c.createGain(); windG.gain.value = 0;
    const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 380; wf.Q.value = 1.2;
    loop(0.81).connect(wf); wf.connect(windG); windG.connect(this.ambGain);
    const wl = c.createOscillator(); wl.frequency.value = 0.06;
    const wd = c.createGain(); wd.gain.value = 220; wl.connect(wd); wd.connect(wf.frequency); wl.start();
    return { waterG, waterP, windG, t: 0, water: 0, pan: 0, night: 0, season: 0, wet: false, on: true, nextPlip: 0, nextCricket: 0, nextFrog: 0 };
  },
  // A short-lived output for one ambient sound, panned and scaled
  _ambOut(pan, vol) {
    const c = this.ctx, g = c.createGain();
    g.gain.value = vol;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9); g.connect(p); p.connect(this.ambGain); }
    else g.connect(this.ambGain);
    return g;
  },

  // --------------------------------------------------------------- music
  // Lofi hip-hop (js/client/lofi.js): the radio picks songs for the mood and is scheduled a little
  // ahead every frame. mood: 'title', 'night' or a season name.
  updateMusic(mood) {
    if (!this.ctx) return;
    if (this.vol.music <= 0.001) { if (this.radio && this.radio.song) this.radio.silence(this.ctx.currentTime); return; }
    if (!this.radio) this.radio = new LofiRadio(this.ctx, this.musicGain);
    this.radio.setMood(mood);
    this.radio.scheduleUntil(this.ctx.currentTime + 0.3);
    this.radio.warmUp(2);   // render upcoming instrument notes a little at a time
  },
  // Nights have their own songs; by day it's the season's
  musicMood(season, minute) { return minute >= 20 * 60 || minute < 6 * 60 ? 'night' : SEASONS[season]; },
  // The song that just started, for a few seconds: {title, a (opacity)}, or null
  nowPlaying() {
    const np = this.radio && this.radio.song && this.radio.nowPlaying;
    if (!np) return null;
    const k = this.ctx.currentTime - np.t;
    if (k < 0 || k > 7) return null;
    return { title: np.title, a: Math.min(1, k / 0.6, (7 - k) / 1.2) };
  },
};
