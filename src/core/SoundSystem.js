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
      a.preload = 'none';
      this.preloadedVoices.set(k, a);
    }
    this.preloadedSfx = new Map();
    for (const [k, url] of Object.entries(SFX_CLIPS)) {
      const a = new Audio(url);
      a.preload = 'none';
      this.preloadedSfx.set(k, a);
    }
    this._bgPreloaded = false;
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
    this.outputDeviceId = '';
    this.masterGain = null;
    this.netBroadcast = null;
    this.suppressNetBroadcast = false;
    this.onVoiceToast = null;
    this.peerVoiceState = new Map();
  }

  setNetBroadcast(fn) {
    this.netBroadcast = typeof fn === 'function' ? fn : null;
  }

  emitNetSound(payload) {
    if (!this.netBroadcast || this.suppressNetBroadcast || !payload) return;
    const msg = { ...payload };
    if (msg.pos) {
      msg.pos = {
        x: Number((msg.pos.x ?? 0).toFixed(2)),
        y: Number((msg.pos.y ?? 0).toFixed(2)),
        z: Number((msg.pos.z ?? 0).toFixed(2)),
      };
    }
    if (msg.farPos) {
      msg.farPos = {
        x: Number((msg.farPos.x ?? 0).toFixed(2)),
        y: Number((msg.farPos.y ?? 0).toFixed(2)),
        z: Number((msg.farPos.z ?? 0).toFixed(2)),
      };
    }
    this.netBroadcast(msg);
  }

  isWithinListenerRange(pos, maxDistance = 36) {
    if (!pos || !this.listenerPos) return true;
    return Math.hypot(pos.x - this.listenerPos.x, pos.z - this.listenerPos.z) <= maxDistance;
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

  applySinkId(target, sinkId = this.outputDeviceId) {
    if (!target || typeof target.setSinkId !== 'function') return false;
    try {
      const res = target.setSinkId(sinkId || '');
      if (res && typeof res.catch === 'function') res.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  async setAudioOutputDevice(deviceId = '') {
    this.outputDeviceId = deviceId || '';
    let applied = false;
    if (this.ctx && typeof this.ctx.setSinkId === 'function') {
      try {
        await this.ctx.setSinkId(this.outputDeviceId);
        applied = true;
      } catch {}
    }
    const elements = [
      this.ambienceAudio,
      this.dramaAudio,
      this.introMysteryAudio,
      this.introEngineAudio,
      this.currentVoice,
      this.introAudio,
      ...this.preloadedVoices.values(),
      ...this.preloadedSfx.values(),
    ];
    for (const el of elements) {
      if (this.applySinkId(el, this.outputDeviceId)) applied = true;
    }
    return applied;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.02);
    }
    const loops = [this.ambienceAudio, this.dramaAudio, this.introMysteryAudio, this.introEngineAudio];
    if (this.muted) {
      for (const a of loops) {
        try { a?.pause?.(); } catch {}
      }
      try { this.currentVoice?.pause?.(); } catch {}
      this.activeSpeaker = null;
    } else {
      if (this.ambienceAudio) {
        this.ambienceAudio.volume = 0.24 * this.masterVolume;
        this.ambienceAudio.play().catch(() => {});
      }
      if (this.dramaAudio) {
        this.dramaAudio.volume = 0.22 * this.masterVolume;
        this.dramaAudio.play().catch(() => {});
      }
    }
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
      fadeInSec = 0,
      fadeOutSec = 0,
      maxDurationSec = 0,
      lowpassHz = 0,
      onEnded = null,
    } = {}
  ) {
    if (this.muted || !pos) return false;
    if (!this.isWithinListenerRange(pos, maxDistance)) return false;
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

      const targetVol = Math.max(0.05, Math.min(1.5, volume));
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const dur = maxDurationSec > 0 ? Math.min(buf.duration, maxDurationSec) : buf.duration;
      if (fadeInSec > 0) {
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(targetVol, now + Math.min(fadeInSec, dur * 0.4));
      } else {
        gain.gain.setValueAtTime(targetVol, now);
      }
      if (fadeOutSec > 0 && dur > 0.08) {
        const outStart = Math.max(now + 0.02, now + dur - fadeOutSec);
        gain.gain.setValueAtTime(targetVol, outStart);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      }

      let lastNode = src;
      if (lowpassHz > 0) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(lowpassHz, now);
        lastNode.connect(lp);
        lastNode = lp;
      }
      lastNode.connect(panner);
      panner.connect(gain);
      gain.connect(this.getOutputNode());
      const safetyMs = Math.ceil((dur + 0.6) * 1000);
      const timerId = setTimeout(releaseChannel, safetyMs);
      src.onended = () => {
        clearTimeout(timerId);
        releaseChannel();
      };
      src.start(now);
      if (maxDurationSec > 0 && dur < buf.duration) {
        src.stop(now + dur + 0.02);
      }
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

  playSfx(key, volume = 0.85, cooldownSec = 0, pos = null, { sync = true, maxDistance = 46 } = {}) {
    if (this.muted) return false;
    const base = this.preloadedSfx.get(key);
    if (!base) return false;

    if (cooldownSec > 0) {
      const now = performance.now() / 1000;
      const last = this.voiceCooldowns.get(`sfx_${key}`) ?? -999;
      if (now - last < cooldownSec) return false;
      this.voiceCooldowns.set(`sfx_${key}`, now);
    }

    if (sync && !this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'sfx', key, volume, pos, maxDistance });
    }

    if (pos && SFX_CLIPS[key]) {
      return this.playSpatialUrl(SFX_CLIPS[key], pos, { volume, refDistance: 6, maxDistance });
    }

    const inst = base.cloneNode();
    this.applySinkId(inst);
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
      this.applySinkId(this.ambienceAudio);
      this.ambienceAudio.volume = 0.24 * this.masterVolume;
      this.ambienceAudio.play().catch(() => {});
    }
    const dramaBase = this.preloadedSfx.get('drama_music');
    if (dramaBase) {
      if (!this.dramaAudio) {
        this.dramaAudio = dramaBase.cloneNode();
        this.dramaAudio.loop = true;
      }
      this.applySinkId(this.dramaAudio);
      this.dramaAudio.volume = 0.22 * this.masterVolume;
      this.dramaAudio.play().catch(() => {});
    }
  }

  playVoice(key, cooldownSec = 3, volume = 0.9, pos = null, { sync = true, toast = null, maxDistance = null } = {}) {
    if (this.muted) return false;
    if (!this.isChannelAvailable('voice')) return false;
    const audio = this.preloadedVoices.get(key);
    if (!audio) return false;

    const now = performance.now() / 1000;
    const last = this.voiceCooldowns.get(key) ?? -999;
    if (now - last < cooldownSec) return false;

    const resolvedMaxDist = maxDistance ?? (key.startsWith('j_') ? 26 : 22);
    const speaker = this.getSpeakerForKey(key);
    const effectiveVol = Math.max(0, Math.min(1.3, volume * this.voiceVolume));

    this.voiceCooldowns.set(key, now);
    if (sync && !this.suppressNetBroadcast) {
      this.channelCooldowns.set('voice', now + 2.5);
      this.emitNetSound({
        type: 'voice',
        key,
        volume: Math.min(1.0, volume),
        pos,
        maxDistance: resolvedMaxDist,
        toast,
      });
    }

    if (this.activeSpeaker) return !sync;

    if (pos && VOICE_CLIPS[key]) {
      const started = this.playSpatialUrl(VOICE_CLIPS[key], pos, {
        volume: effectiveVol,
        refDistance: 3.5,
        maxDistance: resolvedMaxDist,
        channel: 'voice',
        channelCooldownSec: 2.2,
        onEnded: () => {
          if (this.activeSpeaker === speaker) this.activeSpeaker = null;
        },
      });
      if (!started) return false;
      this.activeSpeaker = speaker;
      if (toast && this.suppressNetBroadcast) this.onVoiceToast?.(toast);
      return true;
    }
    this.activeSpeaker = speaker;
    if (toast && this.suppressNetBroadcast) this.onVoiceToast?.(toast);
    if (this.currentVoice && this.currentVoice !== audio) {
      try {
        this.currentVoice.pause();
        this.currentVoice.currentTime = 0;
      } catch {}
    }
    this.applySinkId(audio);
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

  preloadInBackground() {
    if (this._bgPreloaded) return;
    this._bgPreloaded = true;
    const priorityUrls = [
      SFX_CLIPS.jungle_night,
      SFX_CLIPS.drama_music,
      SFX_CLIPS.intro_mystery,
      SFX_CLIPS.shotgun_fire,
      SFX_CLIPS.shotgun_reload,
      SFX_CLIPS.enemy_alert,
      SFX_CLIPS.step_grass,
      SFX_CLIPS.step_crouch,
      SFX_CLIPS.human_hit,
    ];
    priorityUrls.forEach((url, idx) => {
      if (!url) return;
      setTimeout(() => {
        fetch(url).catch(() => {});
      }, idx * 90);
    });
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        if (this.outputDeviceId) this.applySinkId(this.ctx);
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
    if (!this.playSfx(key, vol, 0.14, null, { sync: false })) {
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

  playSuspicious(pos = null) {
    // Crujido orgánico breve en la maleza (sin pitidos electrónicos)
    const now = performance.now() / 1000;
    const last = this.voiceCooldowns.get('sfx_suspicious') ?? -999;
    if (now - last < 1.2) return;
    this.voiceCooldowns.set('sfx_suspicious', now);
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'suspicious', pos });
    }
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    if (pos && !this.isWithinListenerRange(pos, 26)) return;
    this.playFilteredNoise({ duration: 0.08, freqStart: 950, freqEnd: 420, q: 2.2, gain: 0.08, worldPos: pos, maxDistance: 26 });
  }

  createSpatialPanner(worldPos, maxDistance = 32) {
    const ctx = this.ctx;
    if (!ctx || !worldPos) return null;
    if (this.listenerPos) {
      const dist = Math.hypot(worldPos.x - this.listenerPos.x, worldPos.z - this.listenerPos.z);
      if (dist > maxDistance) return null;
    }
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'linear';
    panner.refDistance = 3.5;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1.0;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, ctx.currentTime);
      panner.positionY.setValueAtTime((worldPos.y ?? 0) + 1.3, ctx.currentTime);
      panner.positionZ.setValueAtTime(worldPos.z, ctx.currentTime);
    } else if (panner.setPosition) {
      panner.setPosition(worldPos.x, (worldPos.y ?? 0) + 1.3, worldPos.z);
    }
    panner.connect(this.getOutputNode());
    return panner;
  }

  getNoiseBuffer(durationSec = 1.6) {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const len = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    if (!this._noiseBuf || this._noiseBuf.length < len) {
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this._noiseBuf = buf;
    }
    return this._noiseBuf;
  }

  playFilteredNoise({ duration = 0.3, freqStart = 600, freqEnd = 220, q = 3.5, gain = 0.14, delay = 0, worldPos = null, maxDistance = 32 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return false;
    const dest = worldPos ? this.createSpatialPanner(worldPos, maxDistance) : this.getOutputNode();
    if (!dest) return false;

    const buf = this.getNoiseBuffer(Math.max(1.6, duration + 0.1));
    if (!buf) return false;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(q, t);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.002, gain), t + Math.min(0.06, duration * 0.22));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(dest);
    src.start(t);
    src.stop(t + duration + 0.03);
    return true;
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
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'victory' });
    }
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

  playShotgunReload(pos = null) {
    this.playSfx('shotgun_reload', 0.8, 0.35, pos, { maxDistance: 18 });
  }

  playVskShot(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    // 1. Crack supersónico + golpe de cámara de gas táctico (multi-banda + compresor)
    const dur = 0.145;
    const bufLen = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      const env = i < 40 ? i / 40 : Math.exp(-(i - 40) / (bufLen * 0.22));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1750, now);
    hp.frequency.exponentialRampToValueAtTime(480, now + dur);
    hp.Q.value = 0.85;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 8;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.68, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(comp);
    comp.connect(dest);
    noise.start(now);

    // 2. Golpe grave de cerrojo + resonancia metálica
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sawtooth';
    bodyOsc.frequency.setValueAtTime(240, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(46, now + 0.095);
    bodyGain.gain.setValueAtTime(0.38, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(comp);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.105);

    const mechOsc = ctx.createOscillator();
    const mechGain = ctx.createGain();
    mechOsc.type = 'triangle';
    mechOsc.frequency.setValueAtTime(3200, now + 0.025);
    mechOsc.frequency.exponentialRampToValueAtTime(980, now + 0.065);
    mechGain.gain.setValueAtTime(0.11, now + 0.025);
    mechGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    mechOsc.connect(mechGain);
    mechGain.connect(dest);
    mechOsc.start(now + 0.025);
    mechOsc.stop(now + 0.075);
  }

  playVskReload(pos = null) {
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'vsk_reload', pos });
    }
    if (pos && !this.isWithinListenerRange(pos, 18)) return;
    this.playTone({ freq: 420, endFreq: 680, duration: 0.12, type: 'square', gain: 0.14 });
    setTimeout(() => {
      if (!this.muted) this.playTone({ freq: 560, endFreq: 310, duration: 0.1, type: 'triangle', gain: 0.16 });
    }, 320);
  }

  playBowShot(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos) || out : out;

    // 1. Chasquido de madera/cuerda + resonancia grave de arco tenso
    const woodOsc = ctx.createOscillator();
    const woodGain = ctx.createGain();
    woodOsc.type = 'triangle';
    woodOsc.frequency.setValueAtTime(265, now);
    woodOsc.frequency.exponentialRampToValueAtTime(72, now + 0.19);
    woodGain.gain.setValueAtTime(0.34, now);
    woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    woodOsc.connect(woodGain);
    woodGain.connect(dest);
    woodOsc.start(now);
    woodOsc.stop(now + 0.21);

    const twangOsc = ctx.createOscillator();
    const twangGain = ctx.createGain();
    twangOsc.type = 'sine';
    twangOsc.frequency.setValueAtTime(145, now + 0.01);
    twangOsc.frequency.exponentialRampToValueAtTime(92, now + 0.26);
    twangGain.gain.setValueAtTime(0.22, now + 0.01);
    twangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    twangOsc.connect(twangGain);
    twangGain.connect(dest);
    twangOsc.start(now + 0.01);
    twangOsc.stop(now + 0.28);

    // 2. Corte agudo de plumas y aire de la flecha
    const dur = 0.17;
    const bufLen = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.34));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, now);
    bp.frequency.exponentialRampToValueAtTime(780, now + dur);
    bp.Q.value = 1.9;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.32, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
  }

  playRouletteTick(freq = 640) {
    this.playTone({ freq, endFreq: freq * 0.82, duration: 0.04, type: 'triangle', gain: 0.1 });
  }

  playRouletteWin() {
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      setTimeout(() => this.playTone({ freq: f, duration: 0.18, type: 'triangle', gain: 0.14 }), idx * 75);
    });
  }

  playDemonRoar(cooldownSec = 1.5, pos = null) {
    if (!this.isChannelAvailable('demon_roar')) return false;
    const keys = ['demon_roar', 'demon_roar_2', 'demon_roar_3', 'demon_growl_2', 'demon_giant_roar'];
    const pick = keys[Math.floor(Math.random() * keys.length)];
    const now = performance.now() / 1000;
    this.channelCooldowns.set('demon_roar', now + Math.max(1.8, cooldownSec));
    return this.playSfx(pick, 0.8, cooldownSec, pos);
  }

  playDemonTaunt(kind, pos, { prob = 0.65, minInterval = 4.5, clipCooldown = 12, maxDistance = 36 } = {}) {
    if (this.muted || !pos) return false;
    if (!this.isChannelAvailable('demon_taunt')) return false;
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

    this.voiceCooldowns.set(pick, now);
    this.lastDemonClipKey = pick;
    this.channelCooldowns.set('demon_taunt', now + minInterval);

    if (!this.suppressNetBroadcast) {
      this.emitNetSound({
        type: 'spatial_url',
        key: pick,
        url,
        pos,
        volume: 1.05,
        refDistance: 6,
        maxDistance,
        channel: 'demon_taunt',
        channelCooldownSec: minInterval,
      });
    }

    return this.playSpatialUrl(url, pos, {
      volume: 1.05,
      refDistance: 6,
      maxDistance,
      channel: 'demon_taunt',
      channelCooldownSec: minInterval,
    });
  }

  playEnemyHit({ isBoss = false, isTransformed = false, pos = null } = {}) {
    if (this.muted) return;
    const now = performance.now() / 1000;
    const lastHit = this.voiceCooldowns.get('sfx_enemy_hit') ?? -999;
    if (now - lastHit < 0.11) return;
    this.voiceCooldowns.set('sfx_enemy_hit', now);

    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'enemy_hit', isBoss: Boolean(isBoss), isTransformed: Boolean(isTransformed), pos });
    }
    if (pos && !this.isWithinListenerRange(pos, 38)) return;

    // 1. Golpe orgánico suave (sin corte abrupto ni pitidos al disparar rápido)
    this.playFilteredNoise({
      duration: 0.11,
      freqStart: isTransformed ? 460 : 580,
      freqEnd: 140,
      q: 1.6,
      gain: 0.16,
      worldPos: pos,
      maxDistance: 34,
    });

    // 2. Quejido atenuado con fade-in/out y cooldown de 0.7s para evitar gritos abruptos repetidos
    const lastVocal = this.voiceCooldowns.get('sfx_enemy_hit_vocal') ?? -999;
    if (now - lastVocal >= 0.7) {
      this.voiceCooldowns.set('sfx_enemy_hit_vocal', now);
      const key = isBoss ? 'diana_hit' : isTransformed ? 'demon_pain' : 'human_hit';
      const url = SFX_CLIPS[key];
      if (url && pos) {
        this.playSpatialUrl(url, pos, {
          volume: isTransformed ? 0.36 : 0.44,
          refDistance: 5,
          maxDistance: 34,
          fadeInSec: 0.06,
          fadeOutSec: 0.24,
          maxDurationSec: 0.72,
          lowpassHz: 2400,
        });
      }
    }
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
      this.applySinkId(this.introMysteryAudio);
      this.introMysteryAudio.volume = 0.34 * this.masterVolume;
      this.introMysteryAudio.play().catch(() => {});
    }
    const engineBase = this.preloadedSfx.get('car_engine_loop');
    if (engineBase) {
      this.introEngineAudio = engineBase.cloneNode();
      this.introEngineAudio.loop = true;
      this.applySinkId(this.introEngineAudio);
      this.introEngineAudio.volume = 0.14 * this.masterVolume;
      this.introEngineAudio.play().catch(() => {});
    }

    this.applySinkId(audio);
    audio.currentTime = 0;
    audio.volume = Math.max(0, Math.min(1, this.voiceVolume * this.masterVolume));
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
        this.applySinkId(reply);
        reply.currentTime = 0;
        reply.volume = Math.max(0, Math.min(1, this.voiceVolume * this.masterVolume));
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
    if (this.muted) return;
    const maxDist = 24;
    if (worldPos && !this.isWithinListenerRange(worldPos, maxDist)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner(worldPos, maxDist) : out;
    if (!dest) return;

    // Doble ladrido corto ("¡Guau, guau!") con formante vocal y soplo de aire
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.2;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(255 + i * 28, t);
      osc.frequency.exponentialRampToValueAtTime(108, t + 0.14);
      osc2.frequency.setValueAtTime(450 + i * 38, t);
      osc2.frequency.exponentialRampToValueAtTime(170, t + 0.14);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(720, t);
      filter.frequency.exponentialRampToValueAtTime(420, t + 0.14);
      filter.Q.setValueAtTime(2.0, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.38, t + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + 0.17);
      osc2.stop(t + 0.17);
    }
  }

  playWitchSpell(isTransform = false, worldPos = null) {
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'witch_spell', isTransform: Boolean(isTransform), pos: worldPos });
    }
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    if (worldPos && !this.isWithinListenerRange(worldPos, 36)) return;
    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos, 36) || out : out;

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
    if (this.muted) return;
    const now = performance.now() / 1000;
    const last = this.voiceCooldowns.get('quad_stalk') ?? -999;
    if (now - last < 3.5) return;
    this.voiceCooldowns.set('quad_stalk', now);
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'quad_stalk', pos: worldPos });
    }
    if (worldPos && this.playSpatialUrl(SFX_CLIPS.demon_growl_2, worldPos, {
      volume: 0.42,
      refDistance: 4,
      maxDistance: 30,
      channel: 'monster_roar',
      channelCooldownSec: 6.5,
    })) {
      return;
    }
    this.playFilteredNoise({
      duration: 0.65,
      freqStart: 220,
      freqEnd: 95,
      q: 4.5,
      gain: 0.16,
      worldPos,
      maxDistance: 30,
    });
  }

  playQuadrupedScreech(worldPos = null, forcedClipIndex = null) {
    if (this.muted) return;
    // Sin pitidos de oscilador: usar rugido visceral real + respiración cavernosa
    const clips = [SFX_CLIPS.demon_giant_roar, SFX_CLIPS.demon_roar_2, SFX_CLIPS.demon_pain];
    const clipIndex = Number.isInteger(forcedClipIndex) ? (forcedClipIndex % clips.length) : Math.floor(Math.random() * clips.length);
    const clip = clips[clipIndex];
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'quad_screech', clipIndex, pos: worldPos });
    }
    if (worldPos) {
      this.playSpatialUrl(clip, worldPos, {
        volume: 0.88,
        refDistance: 5,
        maxDistance: 40,
        channel: 'monster_roar',
        channelCooldownSec: 3.5,
      });
    } else {
      this.playSfx('demon_giant_roar', 0.85, 3.5, null, { sync: false });
    }
    this.playFilteredNoise({
      duration: 0.55,
      freqStart: 480,
      freqEnd: 135,
      q: 3.0,
      gain: 0.22,
      worldPos,
      maxDistance: 36,
    });
  }

  /**
   * Golpe dramático de terror cinematográfico al avistar al monstruo por primera vez.
   */
  playMonsterSighting(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return false;
    if (!this.isChannelAvailable('horror_sting')) return false;
    this.channelCooldowns.set('horror_sting', performance.now() / 1000 + 18.0);
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'monster_sighting', pos: worldPos });
    }
    if (worldPos && !this.isWithinListenerRange(worldPos, 54)) return false;

    const now = ctx.currentTime;
    const out = this.getOutputNode();

    // 1. Sub-bajo cinematográfico ("BRAAAM") con barrido de filtro grave
    [36.7, 38.9, 55.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.84, now + 2.1);

      filter.type = 'lowpass';
      filter.Q.setValueAtTime(3.2, now);
      filter.frequency.setValueAtTime(idx === 2 ? 360 : 190, now);
      filter.frequency.exponentialRampToValueAtTime(58, now + 2.1);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(idx === 2 ? 0.14 : 0.22, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 2.2);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 2.25);
    });

    // 2. Tensión de aire disonante (ruido filtrado estilo arco de violín oscuro)
    this.playFilteredNoise({ duration: 1.55, freqStart: 520, freqEnd: 1180, q: 7.5, gain: 0.11, delay: 0.04 });
    this.playFilteredNoise({ duration: 1.35, freqStart: 780, freqEnd: 310, q: 6.5, gain: 0.09, delay: 0.2 });

    // 3. Rugido lejano del monstruo localizado
    if (worldPos) {
      this.playSpatialUrl(SFX_CLIPS.demon_distant, worldPos, {
        volume: 0.58,
        refDistance: 6,
        maxDistance: 44,
        channel: 'monster_roar',
        channelCooldownSec: 5.0,
      });
    }
    return true;
  }

  /**
   * Sonidos ambientales aleatorios de terror en 3D (crujidos, gritos lejanos, ramas, susurros).
   */
  playRandomHorrorAmbience(playerPos, playerYaw = 0, forced = null) {
    if (this.muted || (!playerPos && !forced?.pos)) return false;
    if (!forced && !this.isChannelAvailable('ambient_scare')) return false;
    this.channelCooldowns.set('ambient_scare', performance.now() / 1000 + 15.0);

    let pos = forced?.pos;
    let farPos = forced?.farPos;
    let kind = forced?.kind;
    let screamClipKey = forced?.screamClipKey;

    if (!forced) {
      // Colocar el sonido mayormente atrás o a los lados en la oscuridad
      const behindAngle = playerYaw + (Math.random() < 0.7 ? Math.PI : 0) + (Math.random() - 0.5) * 1.9;
      const dist = 13 + Math.random() * 14;
      pos = {
        x: playerPos.x - Math.sin(behindAngle) * dist,
        y: playerPos.y ?? 0,
        z: playerPos.z - Math.cos(behindAngle) * dist,
      };
      farPos = {
        x: playerPos.x - Math.sin(behindAngle) * (dist + 9),
        y: playerPos.y ?? 0,
        z: playerPos.z - Math.cos(behindAngle) * (dist + 9),
      };
      const kinds = ['creak', 'twig_snap', 'distant_scream', 'whisper'];
      kind = kinds[Math.floor(Math.random() * kinds.length)];
      screamClipKey = Math.random() < 0.55 ? 'demon_distant' : 'demon_pain';
    }

    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'horror_ambience', kind, screamClipKey, pos, farPos });
    }

    if (kind === 'creak') {
      this.playFilteredNoise({ duration: 0.42, freqStart: 310, freqEnd: 165, q: 9.0, gain: 0.22, delay: 0, worldPos: pos, maxDistance: 36 });
      this.playFilteredNoise({ duration: 0.55, freqStart: 240, freqEnd: 130, q: 10.5, gain: 0.18, delay: 0.34, worldPos: pos, maxDistance: 36 });
      return true;
    }

    if (kind === 'twig_snap') {
      this.playFilteredNoise({ duration: 0.045, freqStart: 1650, freqEnd: 620, q: 2.5, gain: 0.28, delay: 0, worldPos: pos, maxDistance: 34 });
      this.playFilteredNoise({ duration: 0.055, freqStart: 1280, freqEnd: 480, q: 2.8, gain: 0.22, delay: 0.16, worldPos: pos, maxDistance: 34 });
      return true;
    }

    if (kind === 'distant_scream') {
      const targetFar = farPos || pos;
      const url = SFX_CLIPS[screamClipKey] || SFX_CLIPS.demon_distant;
      this.playSpatialUrl(url, targetFar, {
        volume: 0.46,
        refDistance: 5,
        maxDistance: 48,
        channel: 'monster_roar',
        channelCooldownSec: 6.0,
      });
      this.playFilteredNoise({ duration: 1.1, freqStart: 920, freqEnd: 380, q: 5.5, gain: 0.12, delay: 0.1, worldPos: targetFar, maxDistance: 48 });
      return true;
    }

    // Susurro / jadeo largo en la oscuridad
    this.playFilteredNoise({ duration: 1.45, freqStart: 780, freqEnd: 320, q: 4.5, gain: 0.16, delay: 0, worldPos: pos, maxDistance: 36 });
    return true;
  }

  playLiquidSplash(worldPos = null) {
    if (this.muted) return;
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'liquid_splash', pos: worldPos });
    }
    if (worldPos && !this.isWithinListenerRange(worldPos, 32)) return;
    this.playFilteredNoise({ duration: 0.28, freqStart: 1350, freqEnd: 320, q: 2.0, gain: 0.24, delay: 0, worldPos, maxDistance: 32 });
    this.playFilteredNoise({ duration: 0.35, freqStart: 780, freqEnd: 210, q: 3.5, gain: 0.16, delay: 0.08, worldPos, maxDistance: 32 });
  }

  /**
   * Acorde resonante sagrado + chillido de dolor cuando el Crucifijo ahuyenta al cuadrúpedo.
   */
  playCrucifixRepel(worldPos = null) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    if (!this.isChannelAvailable('crucifix_repel')) return;
    this.channelCooldowns.set('crucifix_repel', performance.now() / 1000 + 2.5);
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'crucifix_repel', pos: worldPos });
    }
    if (worldPos && !this.isWithinListenerRange(worldPos, 42)) return;

    const now = ctx.currentTime;
    const out = this.getOutputNode();
    const dest = worldPos ? this.createSpatialPanner?.(worldPos, 42) || out : out;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.04);
      gain.gain.setValueAtTime(0.001, now + idx * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.04 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.04 + 1.25);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now + idx * 0.04);
      osc.stop(now + idx * 0.04 + 1.3);
    });

    if (worldPos) {
      this.playSpatialUrl(SFX_CLIPS.demon_pain, worldPos, {
        volume: 0.9,
        refDistance: 5,
        maxDistance: 42,
        channel: 'monster_roar',
        channelCooldownSec: 2.8,
      });
    }
  }

  /**
   * Sonido de combustión y crujido cuando el Crucifijo se quema al agotarse los 3 usos.
   */
  playCrucifixBurn(worldPos = null) {
    if (this.muted) return;
    if (!this.suppressNetBroadcast) {
      this.emitNetSound({ type: 'crucifix_burn', pos: worldPos });
    }
    if (worldPos && !this.isWithinListenerRange(worldPos, 28)) return;
    this.playFilteredNoise({ duration: 0.95, freqStart: 950, freqEnd: 240, q: 1.8, gain: 0.24, delay: 0, worldPos, maxDistance: 28 });
    this.playFilteredNoise({ duration: 0.55, freqStart: 1850, freqEnd: 620, q: 3.2, gain: 0.16, delay: 0.18, worldPos, maxDistance: 28 });
  }

  /**
   * Reproduce un evento de audio sincronizado recibido desde otro jugador/host sin re-emitirlo.
   */
  playFromNetwork(ev) {
    if (!ev || !ev.type || this.muted) return;
    this.suppressNetBroadcast = true;
    try {
      switch (ev.type) {
        case 'sfx':
          this.playSfx(ev.key, ev.volume ?? 0.85, 0, ev.pos || null, { sync: false, maxDistance: ev.maxDistance ?? 46 });
          break;
        case 'enemy_hit':
          this.playEnemyHit({
            isBoss: Boolean(ev.isBoss),
            isTransformed: Boolean(ev.isTransformed),
            pos: ev.pos || null,
          });
          break;
        case 'voice':
          this.playVoice(ev.key, 0, ev.volume ?? 0.95, ev.pos || null, {
            sync: false,
            toast: ev.toast || null,
            maxDistance: ev.maxDistance ?? null,
          });
          break;
        case 'spatial_url':
          if (ev.url && ev.pos) {
            this.playSpatialUrl(ev.url, ev.pos, {
              volume: ev.volume ?? 0.95,
              refDistance: ev.refDistance ?? 4,
              maxDistance: ev.maxDistance ?? 26,
              channel: ev.channel ?? null,
              channelCooldownSec: ev.channelCooldownSec ?? 0,
            });
          }
          break;
        case 'suspicious':
          this.playSuspicious(ev.pos || null);
          break;
        case 'witch_spell':
          this.playWitchSpell(Boolean(ev.isTransform), ev.pos || null);
          break;
        case 'liquid_splash':
          this.playLiquidSplash(ev.pos || null);
          break;
        case 'quad_stalk':
          this.playQuadrupedStalk(ev.pos || null);
          break;
        case 'quad_screech':
          this.playQuadrupedScreech(ev.pos || null, ev.clipIndex ?? 0);
          break;
        case 'crucifix_repel':
          this.playCrucifixRepel(ev.pos || null);
          break;
        case 'crucifix_burn':
          this.playCrucifixBurn(ev.pos || null);
          break;
        case 'monster_sighting':
          this.playMonsterSighting(ev.pos || null);
          break;
        case 'horror_ambience':
          this.playRandomHorrorAmbience(ev.pos || null, 0, ev);
          break;
        case 'vsk_reload':
          this.playVskReload(ev.pos || null);
          break;
        case 'victory':
          this.playVictory();
          break;
        default:
          break;
      }
    } finally {
      this.suppressNetBroadcast = false;
    }
  }

  /**
   * Reproduce un fragmento de chat de voz recibido por red de forma continua y espacializada en 3D.
   */
  playRemoteVoiceAudio(peerId, dataUrl, worldPos = null) {
    if (!dataUrl || this.muted) return;
    if (worldPos && !this.isWithinListenerRange(worldPos, 30)) return;
    const ctx = this.ensureContext();
    const vol = Math.max(0, Math.min(1.2, 0.9 * this.voiceVolume * this.masterVolume));
    if (!ctx) {
      const audio = new Audio(dataUrl);
      this.applySinkId(audio);
      audio.volume = Math.min(1, vol);
      audio.play().catch(() => {});
      return;
    }

    fetch(dataUrl)
      .then((r) => r.arrayBuffer())
      .then((arr) => ctx.decodeAudioData(arr))
      .then((buf) => {
        if (this.muted) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;

        const gain = ctx.createGain();
        gain.gain.value = Math.max(0.05, Math.min(1.4, 0.92 * this.voiceVolume));
        const dest = worldPos ? this.createSpatialPanner(worldPos, 30) : this.getOutputNode();
        if (!dest) return;

        src.connect(gain);
        gain.connect(dest);

        const prevEnd = this.peerVoiceState.get(peerId) || 0;
        const startAt = Math.max(ctx.currentTime + 0.015, prevEnd);
        this.peerVoiceState.set(peerId, startAt + Math.max(0.05, buf.duration - 0.01));
        src.start(startAt);
      })
      .catch(() => {
        const audio = new Audio(dataUrl);
        this.applySinkId(audio);
        audio.volume = Math.min(1, vol);
        audio.play().catch(() => {});
      });
  }
}

export const soundSystem = new SoundSystem();
