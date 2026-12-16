const VOICE_CLIPS = {
  que_miras: '/audio/wiliam/que_miras.ogg',
  arriado: '/audio/wiliam/arriado.ogg',
  por_aqui: '/audio/wiliam/por_aqui.ogg',
  que_es_eso: '/audio/wiliam/que_es_eso.ogg',
  sirve_pa_algo: '/audio/wiliam/sirve_pa_algo.ogg',
  vamos_pa_dentro: '/audio/wiliam/vamos_pa_dentro.ogg',
  tan_feos: '/audio/wiliam/tan_feos.ogg',
  cuidado: '/audio/wiliam/cuidado.ogg',
  tengo_hambre: '/audio/wiliam/tengo_hambre.ogg',
  ve_y_juancho: '/audio/wiliam/ve_y_juancho.ogg',
  w_me_pego: '/audio/wiliam/w_me_pego.ogg',
  w_quejido: '/audio/wiliam/w_quejido.ogg',
  w_intro_reply: '/audio/wiliam/w_intro_reply.ogg',
  a_arriero: '/audio/albeiro/a_arriero.ogg',
  a_discurso: '/audio/albeiro/a_discurso.ogg',
  a_que_es_eso: '/audio/albeiro/a_que_es_eso.ogg',
  a_que_mira: '/audio/albeiro/a_que_mira.ogg',
  a_arriado: '/audio/albeiro/a_arriado.ogg',
  a_vamos_pa_dentro: '/audio/albeiro/a_vamos_pa_dentro.ogg',
  a_por_aqui: '/audio/albeiro/a_por_aqui.ogg',
  b_gonorrea: '/audio/brayan/b_gonorrea.ogg',
  b_mira_eso: '/audio/brayan/b_mira_eso.ogg',
  b_son_muchos: '/audio/brayan/b_son_muchos.ogg',
  b_jueputa: '/audio/brayan/b_jueputa.ogg',
  b_camino: '/audio/brayan/b_camino.ogg',
  b_donde_juancho: '/audio/brayan/b_donde_juancho.ogg',
  b_ahgg: '/audio/brayan/b_ahgg.ogg',
  b_intro: '/audio/brayan/b_intro.ogg',
  j_estoy_aqui: '/audio/juancho/j_estoy_aqui.ogg',
  j_muchachos: '/audio/juancho/j_muchachos.ogg',
  j_no_puedo_correr: '/audio/juancho/j_no_puedo_correr.ogg',
};

const SFX_CLIPS = {
  shotgun_fire: '/audio/sfx/shotgun_fire.mp3',
  shotgun_reload: '/audio/sfx/shotgun_reload.mp3',
  demon_roar: '/audio/sfx/demon_roar.mp3',
  demon_roar_2: '/audio/sfx/demon_roar_2.mp3',
  demon_roar_3: '/audio/sfx/demon_roar_3.mp3',
  demon_pain: '/audio/sfx/demon_pain.wav',
  demon_growl_2: '/audio/sfx/demon_growl_2.wav',
  demon_distant: '/audio/sfx/demon_distant.wav',
  demon_giant_roar: '/audio/sfx/demon_giant_roar.wav',
  d_ciego_sebas: '/audio/demon_voices/d_ciego_sebas.mpeg',
  d_negro_brayan: '/audio/demon_voices/d_negro_brayan.mpeg',
  d_detras_brayan: '/audio/demon_voices/d_detras_brayan.mpeg',
  d_william_adicto: '/audio/demon_voices/d_william_adicto.mpeg',
  d_otaku: '/audio/demon_voices/d_otaku.mpeg',
  d_impotente: '/audio/demon_voices/d_impotente.mpeg',
  d_devorador: '/audio/demon_voices/d_devorador.mpeg',
  d_trabajar: '/audio/demon_voices/d_trabajar.mpeg',
  human_hit: '/audio/sfx/human_hit.wav',
  diana_hit: '/audio/sfx/diana_hit.wav',
  rescue_action: '/audio/sfx/rescue_action.mp3',
  drama_music: '/audio/sfx/drama_music.mp3',
  intro_mystery: '/audio/sfx/intro_mystery.mp3',
  car_engine_loop: '/audio/sfx/car_engine_loop.mp3',
  jungle_night: '/audio/sfx/jungle_night.mp3',
  enemy_alert: '/audio/sfx/enemy_alert.mp3',
  step_grass: '/audio/sfx/step_grass.mp3',
  step_crouch: '/audio/sfx/step_crouch.mp3',
};

class SoundSystem {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.voiceCooldowns = new Map();
    this.currentVoice = null;
    this.preloadedVoices = new Map();
    for (const [k, url] of Object.entries(VOICE_CLIPS)) {
      const a = new Audio(url);
      a.preload = 'auto';
      this.preloadedVoices.set(k, a);
    }
    this.preloadedSfx = new Map();
    for (const [k, url] of Object.entries(SFX_CLIPS)) {
      const a = new Audio(url);
      a.preload = 'auto';
      this.preloadedSfx.set(k, a);
    }
    this.ambienceAudio = null;
    this.shotgunBuffer = null;
    this.audioBuffers = new Map();
    this.pendingDecodes = new Map();
    this.activeSpeaker = null;
    this.listenerPos = null;
    this.channelLocks = new Map();
    this.channelCooldowns = new Map();
    this.lastDemonClipKey = null;
    this.masterVolume = 0.85;
    this.voiceVolume = 0.9;
    this.masterGain = null;
  }

  setMasterVolume(vol) {
    this.masterVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
    if (this.ambienceAudio) this.ambienceAudio.volume = 0.24 * this.masterVolume;
    if (this.dramaAudio) this.dramaAudio.volume = 0.22 * this.masterVolume;
    if (this.introMysteryAudio) this.introMysteryAudio.volume = 0.34 * this.masterVolume;
    if (this.introEngineAudio) this.introEngineAudio.volume = 0.14 * this.masterVolume;
  }

  setVoiceVolume(vol) {
    this.voiceVolume = Math.max(0, Math.min(1, Number(vol) || 0));
  }

  getOutputNode() {
    if (!this.ctx) return null;
    return this.masterGain || this.ctx.destination;
  }

  getSpeakerForKey(key) {
    if (key.startsWith('a_')) return 'Albeiro';
    if (key.startsWith('b_')) return 'Brayan';
    if (key.startsWith('j_')) return 'Juancho';
    return 'Wiliam';
  }

  updateListener(pos, yaw) {
    if (pos) {
      this.listenerPos = { x: pos.x, y: pos.y ?? 0, z: pos.z };
    }
    const ctx = this.ctx;
    if (!ctx || !ctx.listener) return;
    const listener = ctx.listener;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (listener.positionX) {
      const t = ctx.currentTime;
      listener.positionX.setValueAtTime(pos.x, t);
      listener.positionY.setValueAtTime(pos.y + 1.6, t);
      listener.positionZ.setValueAtTime(pos.z, t);
      listener.forwardX.setValueAtTime(fx, t);
      listener.forwardY.setValueAtTime(0, t);
      listener.forwardZ.setValueAtTime(fz, t);
      listener.upX.setValueAtTime(0, t);
      listener.upY.setValueAtTime(1, t);
      listener.upZ.setValueAtTime(0, t);
    } else if (listener.setPosition) {
      listener.setPosition(pos.x, pos.y + 1.6, pos.z);
      listener.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  async getDecodedBuffer(url) {
    if (this.audioBuffers.has(url)) return this.audioBuffers.get(url);
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (!this.pendingDecodes.has(url)) {
      this.pendingDecodes.set(
        url,
        fetch(url)
          .then((r) => r.arrayBuffer())
          .then((arr) => ctx.decodeAudioData(arr))
          .then((buf) => {
            this.audioBuffers.set(url, buf);
            return buf;
          })
          .catch(() => null)
      );
    }
    return this.pendingDecodes.get(url);
  }

  isChannelAvailable(channel) {
    if (!channel) return true;
    if (this.channelLocks.get(channel)) return false;
    const now = performance.now() / 1000;
    return now >= (this.channelCooldowns.get(channel) ?? 0);
  }

  playSpatialUrl(
    url,
    pos,
    {
      volume = 0.85,
      refDistance = 4,
      maxDistance = 36,
      channel = null,
      channelCooldownSec = 0,
      onEnded = null,
    } = {}
  ) {
    if (this.muted || !pos) return false;
    if (this.listenerPos) {
      const dist = Math.hypot(pos.x - this.listenerPos.x, pos.z - this.listenerPos.z);
      if (dist > maxDistance) return false;
    }
    if (!this.isChannelAvailable(channel)) return false;

    const ctx = this.ensureContext();
    if (!ctx) return false;

    let released = false;
    const releaseChannel = () => {
      if (released) return;
      released = true;
      if (channel) {
        this.channelLocks.set(channel, false);
        if (channelCooldownSec > 0) {
          this.channelCooldowns.set(channel, performance.now() / 1000 + channelCooldownSec);
        }
      }
      onEnded?.();
    };

    if (channel) {
      this.channelLocks.set(channel, true);
    }

    this.getDecodedBuffer(url).then((buf) => {
      if (!buf || this.muted) {
        releaseChannel();
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'linear';
      panner.refDistance = refDistance;
      panner.maxDistance = maxDistance;
      panner.rolloffFactor = 1.0;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(pos.x, ctx.currentTime);
        panner.positionY.setValueAtTime((pos.y ?? 0) + 1.3, ctx.currentTime);
        panner.positionZ.setValueAtTime(pos.z, ctx.currentTime);
      } else if (panner.setPosition) {
        panner.setPosition(pos.x, (pos.y ?? 0) + 1.3, pos.z);
      }

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0.05, Math.min(1.5, volume));

      src.connect(panner);
      panner.connect(gain);
      gain.connect(this.getOutputNode());
      const safetyMs = Math.ceil((buf.duration + 0.6) * 1000);
      const timerId = setTimeout(releaseChannel, safetyMs);
      src.onended = () => {
        clearTimeout(timerId);
        releaseChannel();
      };
      src.start();
    });
    return true;
  }

  async ensureShotgunBuffer() {
    if (this.shotgunBuffer) return this.shotgunBuffer;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    try {
      const res = await fetch(SFX_CLIPS.shotgun_fire);
      const arr = await res.arrayBuffer();
      this.shotgunBuffer = await ctx.decodeAudioData(arr);
      return this.shotgunBuffer;
    } catch {
      return null;
    }
  }

  playSfx(key, volume = 0.85, cooldownSec = 0, pos = null) {
    if (this.muted) return false;
    const base = this.preloadedSfx.get(key);
    if (!base) return false;

    if (cooldownSec > 0) {
      const now = performance.now() / 1000;
      const last = this.voiceCooldowns.get(`sfx_${key}`) ?? -999;
      if (now - last < cooldownSec) return false;
      this.voiceCooldowns.set(`sfx_${key}`, now);
    }

    if (pos && SFX_CLIPS[key]) {
      return this.playSpatialUrl(SFX_CLIPS[key], pos, { volume, refDistance: 6, maxDistance: 46 });
    }

    const inst = base.cloneNode();
    inst.volume = Math.max(0, Math.min(1, volume * this.masterVolume));
    inst.play().catch(() => {});
    return true;
  }

  startAmbience() {
    if (this.muted) return;
    const base = this.preloadedSfx.get('jungle_night');
    if (base) {
      if (!this.ambienceAudio) {
        this.ambienceAudio = base.cloneNode();
        this.ambienceAudio.loop = true;
      }
      this.ambienceAudio.volume = 0.24 * this.masterVolume;
      this.ambienceAudio.play().catch(() => {});
    }
    const dramaBase = this.preloadedSfx.get('drama_music');
    if (dramaBase) {
      if (!this.dramaAudio) {
        this.dramaAudio = dramaBase.cloneNode();
        this.dramaAudio.loop = true;
      }
      this.dramaAudio.volume = 0.22 * this.masterVolume;
      this.dramaAudio.play().catch(() => {});
    }
  }

  playVoice(key, cooldownSec = 3, volume = 0.9, pos = null) {
    if (this.muted) return false;
    if (this.activeSpeaker || !this.isChannelAvailable('voice')) return false;
    const audio = this.preloadedVoices.get(key);
    if (!audio) return false;

    const now = performance.now() / 1000;
    const last = this.voiceCooldowns.get(key) ?? -999;
    if (now - last < cooldownSec) return false;

    const speaker = this.getSpeakerForKey(key);
    const effectiveVol = Math.max(0, Math.min(1.3, volume * this.voiceVolume));
    if (pos && VOICE_CLIPS[key]) {
      const maxDistance = key.startsWith('j_') ? 26 : 20;
      const started = this.playSpatialUrl(VOICE_CLIPS[key], pos, {
        volume: effectiveVol,
        refDistance: 3.5,
        maxDistance,
        channel: 'voice',
        channelCooldownSec: 2.2,
        onEnded: () => {
          if (this.activeSpeaker === speaker) this.activeSpeaker = null;
        },
      });
      if (!started) return false;
      this.voiceCooldowns.set(key, now);
      this.activeSpeaker = speaker;
      return true;
    }
    this.voiceCooldowns.set(key, now);
    this.activeSpeaker = speaker;
    if (this.currentVoice && this.currentVoice !== audio) {
      try {
        this.currentVoice.pause();
        this.currentVoice.currentTime = 0;
      } catch {}
    }
    audio.currentTime = 0;
    audio.volume = Math.max(0, Math.min(1, volume * this.voiceVolume * this.masterVolume));
    this.currentVoice = audio;
    audio.onended = () => {
      if (this.activeSpeaker === speaker) this.activeSpeaker = null;
    };
    audio.play().catch(() => {
      if (this.activeSpeaker === speaker) this.activeSpeaker = null;
    });
    return true;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone({ freq = 440, endFreq = null, duration = 0.15, type = 'sine', gain = 0.12 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(amp);
    amp.connect(this.getOutputNode());
    osc.start(now);
    osc.stop(now + duration);
  }

  playFootstep(crouching = false) {
    const key = crouching ? 'step_crouch' : 'step_grass';
    const vol = crouching ? 0.36 : 0.52;
    if (!this.playSfx(key, vol, 0.14)) {
      this.playTone({
        freq: crouching ? 95 : 135,
        endFreq: 55,
        duration: 0.06,
        type: 'triangle',
        gain: crouching ? 0.03 : 0.065,
      });
    }
  }

  playPickup() {
    this.playTone({ freq: 523.25, duration: 0.1, type: 'sine', gain: 0.12 });
    setTimeout(() => this.playTone({ freq: 659.25, duration: 0.14, type: 'sine', gain: 0.12 }), 80);
    setTimeout(() => this.playTone({ freq: 783.99, duration: 0.22, type: 'sine', gain: 0.12 }), 160);
  }

  playSuspicious() {
    this.playTone({ freq: 310, endFreq: 420, duration: 0.18, type: 'triangle', gain: 0.09 });
  }

  playAlert(pos = null) {
    if (!this.playSfx('enemy_alert', 0.72, 2.2, pos)) {
      this.playTone({ freq: 110, endFreq: 55, duration: 0.28, type: 'sawtooth', gain: 0.16 });
      setTimeout(() => this.playTone({ freq: 620, endFreq: 440, duration: 0.22, type: 'square', gain: 0.09 }), 60);
    }
  }

  playHit() {
    this.playTone({ freq: 150, endFreq: 45, duration: 0.2, type: 'sawtooth', gain: 0.18 });
  }

  playRescue() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playTone({ freq: f, duration: 0.22, type: 'triangle', gain: 0.13 }), idx * 95);
    });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playTone({ freq: f, duration: 0.35, type: 'sine', gain: 0.15 }), idx * 120);
    });
  }

  playShotgun() {
    const ctx = this.ensureContext();
    if (ctx && this.shotgunBuffer) {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.shotgunBuffer;

      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 140;
      bass.gain.value = 9;

      const gain = ctx.createGain();
      gain.gain.value = 2.6;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 6;

      src.connect(bass);
      bass.connect(gain);
      gain.connect(comp);
      comp.connect(this.getOutputNode());
      src.start(now);

      // Golpe sub-grave adicional para darle pegada
      this.playTone({ freq: 88, endFreq: 26, duration: 0.22, type: 'sawtooth', gain: 0.42 });
      return;
    }
    this.ensureShotgunBuffer();
    this.playSfx('shotgun_fire', 1.0);
    this.playTone({ freq: 88, endFreq: 26, duration: 0.22, type: 'sawtooth', gain: 0.35 });
  }

  playShotgunReload() {
    this.playSfx('shotgun_reload', 0.8);
  }

  playVskShot(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    // Ruido seco de disparo automático con supresor
    const bufLen = Math.floor(ctx.sampleRate * 0.085);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.26));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.setValueAtTime(0.9, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(dest);
    noise.start(now);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
    oGain.gain.setValueAtTime(0.32, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(oGain);
    oGain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playVskReload() {
    this.playTone({ freq: 420, endFreq: 680, duration: 0.12, type: 'square', gain: 0.14 });
    setTimeout(() => {
      if (!this.muted) this.playTone({ freq: 560, endFreq: 310, duration: 0.1, type: 'triangle', gain: 0.16 });
    }, 320);
  }

  playDemonRoar(cooldownSec = 1.5, pos = null) {
    if (!this.isChannelAvailable('demon_voice')) return false;
    const keys = ['demon_roar', 'demon_roar_2', 'demon_roar_3', 'demon_growl_2', 'demon_giant_roar'];
    const pick = keys[Math.floor(Math.random() * keys.length)];
    return this.playSfx(pick, 0.85, cooldownSec, pos);
  }

  playDemonTaunt(kind, pos, { prob = 0.34, minInterval = 8.5, clipCooldown = 26, maxDistance = 26 } = {}) {
    if (this.muted || !pos) return false;
    if (!this.isChannelAvailable('demon_voice')) return false;
    if (this.listenerPos) {
      const dist = Math.hypot(pos.x - this.listenerPos.x, pos.z - this.listenerPos.z);
      if (dist > maxDistance) return false;
    }
    if (Math.random() > prob) return false;

    const pools = {
      behind_brayan: ['d_detras_brayan'],
      spot_sebas: ['d_ciego_sebas', 'd_otaku', 'd_impotente'],
      spot_brayan: ['d_negro_brayan', 'd_otaku', 'd_impotente'],
      spot_william: ['d_william_adicto', 'd_otaku', 'd_impotente'],
      spot_any: ['d_otaku', 'd_impotente'],
      burla: ['d_devorador', 'd_trabajar'],
    };
    const candidates = pools[kind] || pools.spot_any;
    const now = performance.now() / 1000;
    const available = candidates.filter((k) => {
      const last = this.voiceCooldowns.get(k) ?? -999;
      return now - last >= clipCooldown;
    });
    if (available.length === 0) return false;

    const nonRepeat = available.length > 1 ? available.filter((k) => k !== this.lastDemonClipKey) : available;
    const pick = nonRepeat[Math.floor(Math.random() * nonRepeat.length)];
    const url = SFX_CLIPS[pick];
    if (!url) return false;

    const ok = this.playSpatialUrl(url, pos, {
      volume: 0.95,
      refDistance: 4,
      maxDistance,
      channel: 'demon_voice',
      channelCooldownSec: minInterval,
    });
    if (ok) {
      this.voiceCooldowns.set(pick, now);
      this.lastDemonClipKey = pick;
    }
    return ok;
  }

  playEnemyHit({ isBoss = false, isTransformed = false, pos = null } = {}) {
    const key = isBoss ? 'diana_hit' : isTransformed ? 'demon_pain' : 'human_hit';
    this.playSfx(key, 0.85, 0.15, pos);
  }

  playRescueAction() {
    this.playSfx('rescue_action', 0.72, 2.0);
  }

  playIntroVoice(onEnded) {
    const audio = this.preloadedVoices.get('b_intro');
    const reply = this.preloadedVoices.get('w_intro_reply');
    if (!audio || this.muted) {
      if (onEnded) setTimeout(onEnded, 5000);
      return null;
    }
    this.introStopped = false;

    // Iniciar música de misterio larga y sonido suave del auto de fondo
    const mysteryBase = this.preloadedSfx.get('intro_mystery');
    if (mysteryBase) {
      this.introMysteryAudio = mysteryBase.cloneNode();
      this.introMysteryAudio.loop = true;
      this.introMysteryAudio.volume = 0.24;
      this.introMysteryAudio.play().catch(() => {});
    }
    const engineBase = this.preloadedSfx.get('car_engine_loop');
    if (engineBase) {
      this.introEngineAudio = engineBase.cloneNode();
      this.introEngineAudio.loop = true;
      this.introEngineAudio.volume = 0.16;
      this.introEngineAudio.play().catch(() => {});
    }

    audio.currentTime = 0;
    audio.volume = 1.0;
    this.activeSpeaker = 'Brayan';

    const finish = () => {
      this.activeSpeaker = null;
      if (!this.introStopped && onEnded) onEnded();
    };

    const handleBrayanEnd = () => {
      audio.removeEventListener('ended', handleBrayanEnd);
      this.activeSpeaker = null;
      if (this.introStopped) return;
      if (reply) {
        reply.currentTime = 0;
        reply.volume = 1.0;
        const handleReplyEnd = () => {
          reply.removeEventListener('ended', handleReplyEnd);
          finish();
        };
        reply.addEventListener('ended', handleReplyEnd);
        this.introAudio = reply;
        setTimeout(() => {
          if (!this.introStopped) {
            this.activeSpeaker = 'Wiliam';
            reply.play().catch(finish);
          }
        }, 250);
      } else {
        finish();
      }
    };

    audio.addEventListener('ended', handleBrayanEnd);
    audio.play().catch(() => {
      if (onEnded) setTimeout(onEnded, 4000);
    });
    this.introAudio = audio;
    return audio;
  }

  stopIntroBg() {
    for (const bg of [this.introMysteryAudio, this.introEngineAudio]) {
      if (bg) {
        try {
          bg.pause();
          bg.currentTime = 0;
        } catch {}
      }
    }
    this.introMysteryAudio = null;
    this.introEngineAudio = null;
  }

  stopIntroVoice() {
    this.introStopped = true;
    this.activeSpeaker = null;
    this.stopIntroBg();
    for (const k of ['b_intro', 'w_intro_reply']) {
      const a = this.preloadedVoices.get(k);
      if (a) {
        try {
          a.pause();
          a.currentTime = 0;
        } catch {}
      }
    }
    this.introAudio = null;
  }

  playDogBark(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    // Doble ladrido corto ("¡Guau, guau!")
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.19;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(240 + i * 25, t);
      osc.frequency.exponentialRampToValueAtTime(115, t + 0.13);
      osc2.frequency.setValueAtTime(420 + i * 35, t);
      osc2.frequency.exponentialRampToValueAtTime(175, t + 0.13);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(680, t);
      filter.Q.setValueAtTime(2.2, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.32, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.16);
      osc2.stop(t + 0.16);
    }
  }

  playWitchSpell(isTransform = false, worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isTransform ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(isTransform ? 520 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(isTransform ? 980 : 190, now + 0.38);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.28, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  playQuadrupedStalk(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    // Respiración gutural + chasquidos en la oscuridad
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.55);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  playQuadrupedScreech(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    // Chillido agudo + gruñido grave superpuesto al lanzarse o raptar
    [0, 1].forEach((layer) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = layer === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(layer === 0 ? 540 : 140, now);
      osc.frequency.exponentialRampToValueAtTime(layer === 0 ? 220 : 65, now + 0.52);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(layer === 0 ? 0.28 : 0.22, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.58);
    });
  }
}

export const soundSystem = new SoundSystem();
