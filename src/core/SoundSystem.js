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
  }

  getSpeakerForKey(key) {
    if (key.startsWith('a_')) return 'Albeiro';
    if (key.startsWith('b_')) return 'Brayan';
    return 'Wiliam';
  }

  updateListener(pos, yaw) {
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

  playSpatialUrl(url, pos, { volume = 0.85, refDistance = 5, maxDistance = 42, onEnded = null } = {}) {
    if (this.muted || !pos) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.getDecodedBuffer(url).then((buf) => {
      if (!buf || this.muted) {
        onEnded?.();
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = refDistance;
      panner.maxDistance = maxDistance;
      panner.rolloffFactor = 1.25;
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
      gain.connect(ctx.destination);
      if (onEnded) src.onended = onEnded;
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
    inst.volume = Math.max(0.05, Math.min(1, volume));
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
        this.ambienceAudio.volume = 0.24;
      }
      this.ambienceAudio.play().catch(() => {});
    }
    const dramaBase = this.preloadedSfx.get('drama_music');
    if (dramaBase) {
      if (!this.dramaAudio) {
        this.dramaAudio = dramaBase.cloneNode();
        this.dramaAudio.loop = true;
        this.dramaAudio.volume = 0.22;
      }
      this.dramaAudio.play().catch(() => {});
    }
  }

  playVoice(key, cooldownSec = 3, volume = 0.9, pos = null) {
    if (this.muted) return false;
    const audio = this.preloadedVoices.get(key);
    if (!audio) return false;

    const now = performance.now() / 1000;
    const last = this.voiceCooldowns.get(key) ?? -999;
    if (now - last < cooldownSec) return false;

    this.voiceCooldowns.set(key, now);
    const speaker = this.getSpeakerForKey(key);
    this.activeSpeaker = speaker;
    if (pos && VOICE_CLIPS[key]) {
      return this.playSpatialUrl(VOICE_CLIPS[key], pos, {
        volume,
        refDistance: 4,
        maxDistance: 22,
        onEnded: () => {
          if (this.activeSpeaker === speaker) this.activeSpeaker = null;
        },
      });
    }
    if (this.currentVoice && this.currentVoice !== audio) {
      try {
        this.currentVoice.pause();
        this.currentVoice.currentTime = 0;
      } catch {}
    }
    audio.currentTime = 0;
    audio.volume = Math.max(0.1, Math.min(1, volume));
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
      if (AudioCtx) this.ctx = new AudioCtx();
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
    amp.connect(ctx.destination);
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
      comp.connect(ctx.destination);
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

  playDemonRoar(cooldownSec = 1.5, pos = null) {
    const keys = ['demon_roar', 'demon_roar_2', 'demon_roar_3', 'demon_growl_2', 'demon_giant_roar'];
    const pick = keys[Math.floor(Math.random() * keys.length)];
    this.playSfx(pick, 0.85, cooldownSec, pos);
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
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || ctx.destination : ctx.destination;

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
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || ctx.destination : ctx.destination;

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
}

export const soundSystem = new SoundSystem();
