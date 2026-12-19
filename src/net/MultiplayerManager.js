export const PLAYABLE_CHARACTERS = [
  { id: 'Sebas', modelKey: 'player', role: 'Líder / Explorador', x: 0, z: 281.5, rotY: 0 },
  { id: 'Brayan', modelKey: 'friendBrayan', role: 'Explorador / Voz de apoyo', x: -5.2, z: 278.0, rotY: 0.5 },
  { id: 'Wiliam', modelKey: 'friendWiliam', role: 'Apoyo táctico', x: 4.8, z: 277.5, rotY: -0.6 },
  { id: 'Albeiro', modelKey: 'friendAlbeiro', role: 'Sigilo y rastreo', x: 1.8, z: 279.2, rotY: -0.25 },
];

export class MultiplayerManager {
  constructor() {
    this.ws = null;
    this.bc = null;
    this.mode = 'none'; // 'ws' | 'local' | 'none'
    this.selfId = Math.random().toString(36).slice(2, 10);
    this.room = null; // { code, hostId, started, isPublic, players: [{ id, name, character, isHost }] }
    this.localRooms = new Map(); // solo para fallback BroadcastChannel
    this.discoveredRooms = new Map();
    this.listeners = new Map();
    this.connectPromise = null;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) fn(payload);
  }

  get isActive() {
    return Boolean(this.room);
  }

  get isHost() {
    return !this.room || this.room.hostId === this.selfId;
  }

  getSelfPlayer() {
    return this.room?.players?.find((p) => p.id === this.selfId) ?? null;
  }

  getSelfCharacter() {
    return this.getSelfPlayer()?.character || 'Sebas';
  }

  getRemotePlayers() {
    if (!this.room) return [];
    return this.room.players.filter((p) => p.id !== this.selfId);
  }

  getBotCharacterIds() {
    if (!this.room) return ['Brayan', 'Wiliam', 'Albeiro'];
    const taken = new Set(this.room.players.map((p) => p.character));
    return PLAYABLE_CHARACTERS.map((c) => c.id).filter((id) => !taken.has(id));
  }

  async ensureConnected() {
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) return 'ws';
    if (this.mode === 'local' && this.bc) return 'local';
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = new Promise((resolve) => {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${location.host}/ws`;
      let settled = false;

      try {
        const ws = new WebSocket(url);
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { ws.close(); } catch {}
          this.initLocalFallback();
          resolve('local');
        }, 1200);

        ws.addEventListener('open', () => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          this.ws = ws;
          this.mode = 'ws';
          this.bindWs(ws);
          resolve('ws');
        });

        ws.addEventListener('error', () => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          this.initLocalFallback();
          resolve('local');
        });
      } catch {
        this.initLocalFallback();
        resolve('local');
      }
    }).finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  bindWs(ws) {
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        this.selfId = msg.id;
      } else if (msg.type === 'rooms_list') {
        this.emit('rooms_list', msg.rooms || []);
      } else if (msg.type === 'room_joined' || msg.type === 'room_update') {
        if (msg.selfId) this.selfId = msg.selfId;
        this.room = msg.room;
        this.emit('room_update', this.room);
      } else if (msg.type === 'game_started') {
        this.room = msg.room;
        this.emit('game_started', this.room);
      } else if (msg.type === 'room_error') {
        this.emit('room_error', msg.message);
      } else if (msg.type === 'relay') {
        this.emit(`net:${msg.event}`, { from: msg.from, data: msg.data });
      }
    });

    ws.addEventListener('close', () => {
      if (this.ws === ws) {
        this.ws = null;
        this.mode = 'none';
      }
    });
  }

  initLocalFallback() {
    if (this.bc) return;
    this.mode = 'local';
    this.bc = new BroadcastChannel('villagorgona-mp-v1');
    this.bc.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || msg.sender === this.selfId) return;

      if (msg.type === 'bc_list_req' && this.room && this.isHost && this.room.isPublic !== false) {
        const hostPlayer = this.room.players.find((p) => p.id === this.room.hostId);
        this.bc.postMessage({
          type: 'bc_list_res',
          target: msg.sender,
          room: {
            code: this.room.code,
            hostName: hostPlayer?.name || 'Anfitrión',
            mapId: this.room.mapId || 'rescue',
            playerCount: this.room.players.length,
            maxPlayers: 4,
            started: Boolean(this.room.started),
          },
        });
      } else if (msg.type === 'bc_list_res' && msg.target === this.selfId && msg.room) {
        this.discoveredRooms.set(msg.room.code, msg.room);
        this.emit('rooms_list', Array.from(this.discoveredRooms.values()));
      } else if (msg.type === 'bc_join_req' && this.room && this.isHost && this.room.code === msg.code) {
        if (this.room.started) {
          this.bc.postMessage({ type: 'bc_join_err', target: msg.sender, message: 'La partida ya comenzó en esa sala.' });
          return;
        }
        if (this.room.players.length >= 4) {
          this.bc.postMessage({ type: 'bc_join_err', target: msg.sender, message: 'La sala está llena (máx. 4).' });
          return;
        }
        const taken = new Set(this.room.players.map((p) => p.character));
        const free = PLAYABLE_CHARACTERS.find((c) => !taken.has(c.id));
        if (!free) return;
        this.room.players.push({
          id: msg.sender,
          name: String(msg.name || 'Jugador').slice(0, 18),
          character: free.id,
          isHost: false,
        });
        this.bc.postMessage({ type: 'bc_room_state', room: this.room });
        this.emit('room_update', this.room);
      } else if (msg.type === 'bc_join_err' && msg.target === this.selfId) {
        this.emit('room_error', msg.message);
      } else if (msg.type === 'bc_select_char' && this.room && this.isHost && this.room.code === msg.code) {
        const takenByOther = this.room.players.some((p) => p.id !== msg.sender && p.character === msg.character);
        if (!takenByOther) {
          const p = this.room.players.find((pl) => pl.id === msg.sender);
          if (p) {
            p.character = msg.character;
            this.bc.postMessage({ type: 'bc_room_state', room: this.room });
            this.emit('room_update', this.room);
          }
        }
      } else if (msg.type === 'bc_leave' && this.room && this.isHost && this.room.code === msg.code) {
        this.room.players = this.room.players.filter((p) => p.id !== msg.sender);
        this.bc.postMessage({ type: 'bc_room_state', room: this.room });
        this.emit('room_update', this.room);
      } else if (msg.type === 'bc_select_map' && this.room && this.isHost && this.room.code === msg.code) {
        this.room.mapId = ['maze', 'slum'].includes(msg.mapId) ? msg.mapId : 'rescue';
        this.room.mazeSeed = msg.mazeSeed || Math.floor(Math.random() * 999999) + 1;
        this.bc.postMessage({ type: 'bc_room_state', room: this.room });
        this.emit('room_update', this.room);
      } else if (msg.type === 'bc_room_state' && msg.room) {
        if (msg.room.players.some((p) => p.id === this.selfId)) {
          this.room = msg.room;
          this.emit('room_update', this.room);
        }
      } else if (msg.type === 'bc_start_game' && msg.room) {
        if (this.room && this.room.code === msg.room.code) {
          this.room = msg.room;
          this.emit('game_started', this.room);
        }
      } else if (msg.type === 'relay' && this.room && msg.code === this.room.code) {
        this.emit(`net:${msg.event}`, { from: msg.sender, data: msg.data });
      }
    });
  }

  async listRooms() {
    const mode = await this.ensureConnected();
    if (mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'list_rooms' }));
      return;
    }
    this.discoveredRooms.clear();
    if (this.room && this.room.isPublic !== false) {
      const hostPlayer = this.room.players.find((p) => p.id === this.room.hostId);
      this.discoveredRooms.set(this.room.code, {
        code: this.room.code,
        hostName: hostPlayer?.name || 'Anfitrión',
        mapId: this.room.mapId || 'rescue',
        playerCount: this.room.players.length,
        maxPlayers: 4,
        started: Boolean(this.room.started),
      });
    }
    this.emit('rooms_list', Array.from(this.discoveredRooms.values()));
    if (this.bc) {
      this.bc.postMessage({ type: 'bc_list_req', sender: this.selfId });
    }
  }

  async createRoom(playerName = 'Anfitrión', character = 'Sebas', mapId = 'rescue', isPublic = true) {
    const mode = await this.ensureConnected();
    if (mode === 'ws') {
      this.ws.send(JSON.stringify({ type: 'create_room', name: playerName, character, mapId, isPublic }));
      return;
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    this.room = {
      code,
      hostId: this.selfId,
      started: false,
      isPublic,
      mapId,
      mazeSeed: Math.floor(Math.random() * 999999) + 1,
      players: [{ id: this.selfId, name: String(playerName || 'Anfitrión').slice(0, 18), character, isHost: true }],
    };
    this.emit('room_update', this.room);
  }

  selectMap(mapId) {
    if (!this.room || !this.isHost || this.room.started) return;
    const cleanMap = ['maze', 'slum'].includes(mapId) ? mapId : 'rescue';
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'select_map', mapId: cleanMap }));
      return;
    }
    if (this.mode === 'local' && this.bc) {
      this.room.mapId = cleanMap;
      this.room.mazeSeed = Math.floor(Math.random() * 999999) + 1;
      this.bc.postMessage({ type: 'bc_room_state', room: this.room });
      this.emit('room_update', this.room);
    }
  }

  async joinRoom(code, playerName = 'Jugador') {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) {
      this.emit('room_error', 'Ingresa un código de sala.');
      return;
    }
    const mode = await this.ensureConnected();
    if (mode === 'ws') {
      this.ws.send(JSON.stringify({ type: 'join_room', code: clean, name: playerName }));
      return;
    }
    this.bc.postMessage({ type: 'bc_join_req', sender: this.selfId, code: clean, name: playerName });
    setTimeout(() => {
      if (!this.room || this.room.code !== clean) {
        this.emit('room_error', `No se encontró la sala "${clean}" en esta sesión.`);
      }
    }, 900);
  }

  selectCharacter(character) {
    if (!this.room || this.room.started) return;
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'select_character', character }));
      return;
    }
    if (this.mode === 'local' && this.bc) {
      if (this.isHost) {
        const takenByOther = this.room.players.some((p) => p.id !== this.selfId && p.character === character);
        if (!takenByOther) {
          const self = this.getSelfPlayer();
          if (self) self.character = character;
          this.bc.postMessage({ type: 'bc_room_state', room: this.room });
          this.emit('room_update', this.room);
        }
      } else {
        this.bc.postMessage({ type: 'bc_select_char', sender: this.selfId, code: this.room.code, character });
      }
    }
  }

  startGame() {
    if (!this.room || !this.isHost) return;
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'start_game' }));
      return;
    }
    if (this.mode === 'local' && this.bc) {
      this.room.started = true;
      if (!this.room.mazeSeed) this.room.mazeSeed = Math.floor(Math.random() * 999999) + 1;
      this.bc.postMessage({ type: 'bc_start_game', room: this.room });
      this.emit('game_started', this.room);
    }
  }

  leaveRoom() {
    if (!this.room) return;
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    } else if (this.mode === 'local' && this.bc) {
      this.bc.postMessage({ type: 'bc_leave', sender: this.selfId, code: this.room.code });
    }
    this.room = null;
    this.emit('room_update', null);
  }

  sendRelay(event, data) {
    if (!this.room) return;
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'relay', event, data }));
    } else if (this.mode === 'local' && this.bc) {
      this.bc.postMessage({ type: 'relay', sender: this.selfId, code: this.room.code, event, data });
    }
  }
}

export const multiplayer = new MultiplayerManager();
