import {audioPath} from './loader.js';
// Original, locally synthesized score and foley. The long cues are pre-rendered
// in stereo. Mono one-shots are panned here, with a shared room response.
const tracks = ['chamber', 'duel', 'victory', 'defeat'];
const level = [.34, .38, .44, .36];
const fireVolume = phase => phase ? .043 : .119;
const pitch = () => .94 + Math.random() * .12;
const settingsKey = 'chatgpt-astra-6-3-battle-sim.sound.v1';
const defaults = {
  master:40, music:100, swings:100, combat:100, voices:100, footsteps:100,
  wind:100, fire:100, water:100, signals:100, cheers:100, items:100
};
const percentage = n => Math.round(Math.max(0, Math.min(100, n)));

// The player and other actors use the same cue categories at all distances.
function category(key) {
  if (/^(sand)?(walk|run|land)/.test(key)) return 'footsteps';
  if (/^(fighter|rival)/.test(key)) return 'voices';
  if (key.startsWith('wet')) return 'water';
  if (/^(bell|chain|gate)$/.test(key)) return 'signals';
  if (/^swing|^lift$|-string$/.test(key)) return 'swings';
  if (/-(coins|glass|drink|crack|shatter)$/.test(key)) return 'items';
  return 'combat';
}

export class Sound {
  constructor() {
    this.phase = -1;
    this.muted = this.paused = false;
    this.levels = {...defaults};
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey));
      for (const key of Object.keys(defaults)) {
        const value = saved?.levels?.[key];
        if (Number.isFinite(value)) this.levels[key] = percentage(value);
      }
      this.muted = saved?.muted === true;
      // The old mixer stored 75 even when only a category was adjusted.
      // Mark the migration so a subsequent choice of 75 is respected.
      if (saved?.version == null && saved?.levels?.master === 75) {
        this.levels.master = defaults.master;
        this.saveLevels();
      }
    } catch {} // Storage may be disabled or contain an incomplete save.
    this.cache = new Map();
    this.prev = null;
    this.feet = [0, 0];
    this.nextVoice = [0, 0];
  }

  saveLevels() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({version:2, levels:this.levels, muted:this.muted}));
    } catch {} // The in-memory mixer still works in a private session.
  }

  setLevel(key, value) {
    if (!Object.hasOwn(defaults, key) || !Number.isFinite(value)) return;
    this.levels[key] = percentage(value);
    if (key === 'master' && this.levels.master > 0) this.muted = false;
    this.syncLevel(key);
    this.saveLevels();
  }

  resetLevels() {
    this.muted = false;
    Object.assign(this.levels, defaults);
    for (const key of Object.keys(defaults)) this.syncLevel(key);
    this.saveLevels();
  }

  toggleMute() {
    if (this.levels.master === 0) this.setLevel('master', defaults.master);
    else this.mute(!this.muted);
  }

  mute(value) {
    this.muted = !!value;
    this.syncLevel('master');
    this.saveLevels();
  }

  syncLevel(key, initial = false) {
    if (!this.channels) return;
    const c = this.ctx, now = c.currentTime;
    const value = key === 'master' && this.muted ? 0 : this.levels[key] / 100;
    for (const node of [this.channels[key], this.farChannels[key], key === 'cheers' && this.salute?.duck?.depth]) {
      if (!node) continue;
      const gain = node.gain;
      if (initial || c.state !== 'running') {
        gain.cancelScheduledValues(now);
        gain.value = value;
      } else {
        // Hold the current gain on rapid drags and reach digital silence at 0%.
        if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
        else {
          const current = gain.value;
          gain.cancelScheduledValues(now);
          gain.setValueAtTime(current, now);
        }
        gain.linearRampToValueAtTime(value, now + .016);
      }
    }
    if (key === 'voices' && this.speaking) this.speechFocus(true);
  }

  connectMixer(limiter) {
    const c = this.ctx;
    // Preserve the original headroom before compression. Master adjusts
    // the final output after the limiter.
    this.sum = c.createGain();
    this.sum.gain.value = .75;
    this.master = c.createGain();
    this.sum.connect(limiter).connect(this.master).connect(c.destination);
    this.bed = c.createGain();
    this.bed.connect(this.sum);
    this.channels = {master:this.master};
    this.farChannels = {};
    this.voiceWet = c.createGain();
    this.cheerWet = c.createGain();
    this.voiceWet.connect(this.room);
    this.cheerWet.connect(this.room);
    if (this.distant) {
      this.distant.connect(this.sum);
      this.distant.connect(this.room);
    }
    // Apply each category before the dry/wet split. A distant sound passes
    // through a matching gain before the shared distance filter and echoes.
    for (const key of Object.keys(defaults)) {
      if (key === 'master') continue;
      const bus = this.channels[key] = c.createGain();
      if (key === 'music' || key === 'wind' || key === 'fire') {
        bus.connect(this.bed);
        continue;
      }
      bus.connect(this.sum);
      bus.connect(key === 'voices' ? this.voiceWet : key === 'cheers' ? this.cheerWet : this.room);
      if (this.distant && key !== 'cheers') {
        this.farChannels[key] = c.createGain();
        this.farChannels[key].connect(this.distant);
      }
    }
    for (const key of Object.keys(defaults)) this.syncLevel(key, true);
  }

  cueBus(key, far = false) {
    return (far ? this.farChannels : this.channels)[category(key)];
  }

  unlock() {
    if (this.ctx) {
      if (!this.paused && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    if (!window.AudioContext) return;
    const c = this.ctx = new AudioContext();
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 6;
    // A short stereo impulse places dry sounds inside the vaulted hall.
    this.room = c.createConvolver();
    const impulse = c.createBuffer(2, Math.round(c.sampleRate * 1.1), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = Math.floor(c.sampleRate * .027); i < data.length; i++)
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    }
    this.room.buffer = impulse;
    const wet = c.createGain();
    wet.gain.value = .15;
    this.connectMixer(limiter);
    this.room.connect(wet).connect(this.sum);
    this.pause(this.paused);
    this.ambient('fire', fireVolume(0));
    this.ambient('wind', .085);
    for (const key of ['chamber','walkL','walkR','runL','runR','lift',
                        'swing0','swing1','swing2','chain','gate','bell','duel',
                        'iron','bone','shield','heavy','body']) this.load(key);
  }

  load(key) {
    if (!this.cache.has(key)) {
      // Optional tracks and missing sound files should never interrupt play.
      this.cache.set(key, fetch(audioPath(key))
        .then(res => res.ok ? res.arrayBuffer() : null)
        .then(bytes => bytes && this.ctx.decodeAudioData(bytes))
        .catch(() => null));
    }
    return this.cache.get(key);
  }

  pause(value) {
    this.paused = !!value;
    if (this.ctx) {
      const request = this.paused ? this.ctx.suspend() : this.ctx.resume();
      request.catch(() => {});
    }
  }

  // Ease the score and looping ambience under a spoken line. Leave
  // positional footsteps and encounter cues at their normal level.
  speechFocus(active) {
    this.speaking = active;
    const amount = active ? this.levels.voices / 100 : 0;
    if (this.bed) this.bed.gain.setTargetAtTime(1 - .54 * amount, this.ctx.currentTime, amount ? .045 : .28);
  }

  async ambient(key, volume) {
    const clip = await this.load(key);
    if (!clip) return;
    const c = this.ctx, source = c.createBufferSource(), gain = c.createGain();
    source.buffer = clip;
    source.loop = true;
    source.connect(gain).connect(this.channels[key]);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(volume, c.currentTime, .35);
    source.start();
    if (key === 'fire') {
      this.fire = gain;
      if (this.phase > 0) gain.gain.setTargetAtTime(fireVolume(this.phase), c.currentTime, .35);
    }
  }

  async music(phase) {
    const c = this.ctx;
    if (this.playing) {
      this.playing.gain.gain.setTargetAtTime(0, c.currentTime, .14);
      this.playing.source.stop(c.currentTime + .85);
      this.playing = null;
    }
    const ticket = this.ticket = Symbol();
    const clip = await this.load(tracks[phase]);
    if (!clip || ticket !== this.ticket) return;
    const source = c.createBufferSource(), gain = c.createGain();
    this.playing = {source, gain};
    source.buffer = clip;
    source.loop = phase < 2;
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(level[phase], c.currentTime, phase === 0 ? .44 : .12);
    source.connect(gain).connect(this.channels.music);
    source.start(c.currentTime + (phase >= 2 ? .38 : 0));
  }

  async cue(key, volume, pan = 0, rate = 1, delay = 0) {
    const c = this.ctx, when = c.currentTime + delay;
    const clip = await this.load(key);
    if (!clip || c.currentTime - when > .24) return;
    const source = c.createBufferSource(), gain = c.createGain(), stereo = c.createStereoPanner();
    source.buffer = clip;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    stereo.pan.value = pan;
    source.connect(gain).connect(stereo).connect(this.cueBus(key));
    source.start(Math.max(when, c.currentTime));
  }

  tick(s, dt) {
    if (!this.ctx || this.paused) return;
    const phase = s[0], prev = this.prev ??= new Float32Array(s.length);
    if (this.phase !== phase) {
      if (this.phase === -1 || !phase) {
        prev.set(s);
        this.feet.fill(.6);
        this.nextVoice.fill(0);
      }
      this.phase = phase;
      this.music(phase);
      if (this.fire) this.fire.gain.setTargetAtTime(fireVolume(phase), this.ctx.currentTime, .4);
      if (phase === 1) {
        // The gate sample's heavy impact lands as the portcullis hits the floor.
        this.cue('chain', .155, 0, 1.25);
        this.cue('gate', .45, 0, .96);
        this.cue('bell', .24, 0, .99, .78);
      }
    }

    // A successful guard can absorb the entire hit. Use the simulation's event
    // counter independently of lost health, so the clang only plays once.
    const blocked = s[42] > prev[42];
    if (blocked) {
      const rate = pitch();
      this.cue('iron', .19, -.19, rate * .94);
      this.cue('shield', .41, -.23, rate * 1.07);
    } else if (s[40] >= .42 && prev[40] < .42) {
      this.cue('lift', .14, -.21, pitch() * 1.18);
    }

    const dx = s[24] - s[8], dy = s[25] - s[9];
    const dist = Math.max(1, Math.hypot(dx, dy));
    const right = (dx * Math.cos(s[11]) - dy * Math.sin(s[11])) / dist;
    for (let i = 0; i < 2; i++) {
      const k = 8 + 16 * i;
      const pan = i ? .79 * right : 0;
      const vol = i ? .92 / Math.hypot(1, dist / 270) : 1;
      const running = s[k+15] > 0;
      const sideways = Math.abs(s[k+7]) > Math.abs(s[k+6]);
      const stride = sideways ? (running ? 104 : 113) : (running ? 208 : 154);
      const before = Math.floor(this.feet[i]);
      this.feet[i] += 2 * Math.max(0, s[k+14] - prev[k+14]) / stride;
      const foot = Math.floor(this.feet[i]);
      const sand = phase || i;
      if (prev[k+12] > 0 && !s[k+12]) {
        this.cue(sand ? 'sandland' : 'land', .31 * vol, pan, pitch());
        this.feet[i] = foot;
      } else if (foot !== before && s[k+4] > 0) {
        const step = (running ? 'run' : 'walk') + (foot % 2 ? 'L' : 'R');
        this.cue((sand ? 'sand' : '') + step, (running ? .155 : .126) * vol, pan, pitch());
      }
      if (s[4+i] > prev[4+i]) {
        const style = s[k+9], strength = s[k+13];
        // Start the short whoosh close to contact, after the wind-up.
        const impact = [.4, .333, .267][style] * (.57 + .43 * strength);
        this.cue('swing' + style, (.21 + .12 * strength) * vol, pan, pitch(), Math.max(0, impact - .15));
      }
      this.nextVoice[i] -= dt;
      if (s[k+4] < prev[k+4]) {
        const heavy = s[6+i] >= 20;
        const guarded = i === 0 && blocked;
        if (guarded) this.cue('body', .075, 0, pitch());
        else this.cue(heavy ? 'heavy' : i ? 'bone' : 'iron', .34 * vol, pan, pitch());
        if ((!guarded && this.nextVoice[i] <= 0) || s[k+4] <= 0) {
          const key = (i ? 'rival' : 'fighter') + Math.floor(Math.random() * 3);
          this.cue(key, .185 * vol, pan, pitch(), .055);
          this.nextVoice[i] = 1.65 + Math.random() * .7;
        }
      }
      if (s[k+11] >= .76 && prev[k+11] < .76)
        this.cue('fall', .39 * vol, pan, pitch());
    }
    prev.set(s);
  }
}
