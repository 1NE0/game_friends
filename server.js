import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 80);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.mpeg': 'audio/mpeg',
  '.woff2': 'font/woff2',
};

const CHARACTERS = ['Sebas', 'Brayan', 'Wiliam', 'Albeiro'];
const rooms = new Map(); // code -> { code, hostId, started, isPublic, peers: Map<id, { id, name, character, socket }> }
const connectedPeers = new Map(); // id -> peerState

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

// --- RFC 6455 minimal WebSocket frame helpers ---
function sendWsFrame(socket, data) {
  if (!socket || socket.destroyed || !socket.writable) return;
  const payload = Buffer.from(typeof data === 'string' ? data : JSON.stringify(data), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function sendPong(socket, payload) {
  if (!socket || socket.destroyed || !socket.writable) return;
  const len = Math.min(payload.length, 125);
  const header = Buffer.from([0x8a, len]);
  socket.write(Buffer.concat([header, payload.subarray(0, len)]));
}

function parseWsFrames(buffer, onMessage, onClose, socket) {
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b1 = buffer[offset];
    const b2 = buffer[offset + 1];
    const opcode = b1 & 0x0f;
    const masked = (b2 & 0x80) !== 0;
    let payloadLen = b2 & 0x7f;
    let pos = offset + 2;

    if (payloadLen === 126) {
      if (pos + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(pos);
      pos += 2;
    } else if (payloadLen === 127) {
      if (pos + 8 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(pos));
      pos += 8;
    }

    const maskOffset = pos;
    if (masked) pos += 4;
    if (pos + payloadLen > buffer.length) break;

    const payload = Buffer.allocUnsafe(payloadLen);
    if (masked) {
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buffer[pos + i] ^ buffer[maskOffset + (i & 3)];
      }
    } else {
      buffer.copy(payload, 0, pos, pos + payloadLen);
    }

    offset = pos + payloadLen;

    if (opcode === 0x8) {
      onClose();
      return Buffer.alloc(0);
    }
    if (opcode === 0x9) {
      sendPong(socket, payload);
    } else if (opcode === 0x1 || opcode === 0x2) {
      onMessage(payload.toString('utf8'));
    }
  }
  return offset > 0 ? buffer.subarray(offset) : buffer;
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    started: room.started,
    isPublic: room.isPublic !== false,
    mapId: room.mapId || 'rescue',
    mazeSeed: room.mazeSeed || 12345,
    players: Array.from(room.peers.values()).map((p) => ({
      id: p.id,
      name: p.name,
      character: p.character,
      isHost: p.id === room.hostId,
    })),
  };
}

function getRoomsListPayload() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.isPublic === false) continue;
    const hostPeer = room.peers.get(room.hostId);
    list.push({
      code: room.code,
      hostName: hostPeer?.name || 'Anfitrión',
      mapId: room.mapId || 'rescue',
      playerCount: room.peers.size,
      maxPlayers: 4,
      started: Boolean(room.started),
    });
  }
  return list;
}

function broadcastRoomsList() {
  const payload = JSON.stringify({ type: 'rooms_list', rooms: getRoomsListPayload() });
  for (const peer of connectedPeers.values()) {
    if (!peer.roomCode) {
      sendWsFrame(peer.socket, payload);
    }
  }
}

function broadcastRoom(room, payload, excludeId = null) {
  const msg = JSON.stringify(payload);
  for (const peer of room.peers.values()) {
    if (peer.id !== excludeId) {
      sendWsFrame(peer.socket, msg);
    }
  }
}

function pickFreeCharacter(room) {
  const taken = new Set(Array.from(room.peers.values()).map((p) => p.character));
  return CHARACTERS.find((c) => !taken.has(c)) || null;
}

function leaveRoom(peerState) {
  if (!peerState.roomCode) return;
  const room = rooms.get(peerState.roomCode);
  peerState.roomCode = null;
  if (!room) return;
  room.peers.delete(peerState.id);
  if (room.peers.size === 0) {
    rooms.delete(room.code);
    broadcastRoomsList();
    return;
  }
  if (room.hostId === peerState.id) {
    const nextHost = room.peers.values().next().value;
    room.hostId = nextHost.id;
  }
  broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
  broadcastRoomsList();
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }
  if (urlPath === '/api/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify({ rooms: getRoomsListPayload() }));
    return;
  }

  let filePath;
  if (urlPath === '/' || urlPath === '/index.html') {
    filePath = path.join(__dirname, 'index.html');
  } else if (urlPath.startsWith('/src/')) {
    filePath = path.join(__dirname, urlPath);
  } else {
    const pubPath = path.join(__dirname, 'public', urlPath);
    filePath = fs.existsSync(pubPath) && fs.statSync(pubPath).isFile()
      ? pubPath
      : path.join(__dirname, urlPath);
  }

  const normalized = path.normalize(filePath);
  if (!normalized.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(normalized, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(normalized).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const isCode = ext === '.html' || ext === '.js' || ext === '.css';
    const isSw = urlPath === '/sw.js';
    const isHeavyAsset =
      urlPath.startsWith('/models/') ||
      urlPath.startsWith('/audio/') ||
      urlPath.startsWith('/img/') ||
      urlPath.startsWith('/skybox/');
    const compressible =
      isCode || ext === '.json' || ext === '.svg' || ext === '.fbx' || ext === '.glb' || ext === '.gltf' || ext === '.wav';
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const useGzip = compressible && stat.size > 1024 && /\bgzip\b/i.test(acceptEnc);

    const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    const lastModified = stat.mtime.toUTCString();
    const cacheControl =
      isSw || isCode
        ? 'no-cache, must-revalidate'
        : isHeavyAsset
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=604800';

    const headers = {
      'Content-Type': mime,
      'Vary': 'Accept-Encoding',
      'ETag': etag,
      'Last-Modified': lastModified,
      'Cache-Control': cacheControl,
    };
    if (isSw) {
      headers['Service-Worker-Allowed'] = '/';
    }

    const ifNoneMatch = req.headers['if-none-match'];
    const ifModSince = req.headers['if-modified-since'];
    if (ifNoneMatch === etag || (!ifNoneMatch && ifModSince && new Date(ifModSince).getTime() >= Math.floor(stat.mtimeMs / 1000) * 1000)) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
    } else {
      headers['Content-Length'] = stat.size;
    }

    if (req.method === 'HEAD') {
      res.writeHead(200, headers);
      res.end();
      return;
    }

    res.writeHead(200, headers);
    const stream = fs.createReadStream(normalized);
    if (useGzip) {
      stream.pipe(zlib.createGzip({ level: 1 })).pipe(res);
    } else {
      stream.pipe(res);
    }
  });
});

server.on('upgrade', (req, socket) => {
  const urlPath = (req.url || '').split('?')[0];
  if (urlPath !== '/ws') {
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const peerState = {
    id: crypto.randomBytes(4).toString('hex'),
    name: 'Jugador',
    character: 'Sebas',
    roomCode: null,
    socket,
  };
  connectedPeers.set(peerState.id, peerState);

  sendWsFrame(socket, { type: 'welcome', id: peerState.id });

  let rxBuffer = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    rxBuffer = Buffer.concat([rxBuffer, chunk]);
    rxBuffer = parseWsFrames(
      rxBuffer,
      (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw);
        } catch {
          return;
        }
        if (msg.type === 'list_rooms') {
          sendWsFrame(socket, { type: 'rooms_list', rooms: getRoomsListPayload() });
        } else if (msg.type === 'create_room') {
          leaveRoom(peerState);
          const code = generateRoomCode();
          peerState.name = String(msg.name || 'Anfitrión').slice(0, 18);
          peerState.character = CHARACTERS.includes(msg.character) ? msg.character : 'Sebas';
          peerState.roomCode = code;
          const room = {
            code,
            hostId: peerState.id,
            started: false,
            isPublic: msg.isPublic !== false,
            mapId: ['maze', 'slum'].includes(msg.mapId) ? msg.mapId : 'rescue',
            mazeSeed: Math.floor(Math.random() * 999999) + 1,
            peers: new Map(),
          };
          room.peers.set(peerState.id, peerState);
          rooms.set(code, room);
          sendWsFrame(socket, { type: 'room_joined', room: serializeRoom(room), selfId: peerState.id });
          broadcastRoomsList();
        } else if (msg.type === 'join_room') {
          const code = String(msg.code || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            sendWsFrame(socket, { type: 'room_error', message: `Sala "${code}" no encontrada.` });
            return;
          }
          if (room.started) {
            sendWsFrame(socket, { type: 'room_error', message: 'La partida ya comenzó en esa sala.' });
            return;
          }
          if (room.peers.size >= 4) {
            sendWsFrame(socket, { type: 'room_error', message: 'La sala está llena (máx. 4 jugadores).' });
            return;
          }
          leaveRoom(peerState);
          const freeChar = pickFreeCharacter(room);
          if (!freeChar) {
            sendWsFrame(socket, { type: 'room_error', message: 'No hay personajes disponibles.' });
            return;
          }
          peerState.name = String(msg.name || 'Jugador').slice(0, 18);
          peerState.character = freeChar;
          peerState.roomCode = code;
          room.peers.set(peerState.id, peerState);
          const roomData = serializeRoom(room);
          sendWsFrame(socket, { type: 'room_joined', room: roomData, selfId: peerState.id });
          broadcastRoom(room, { type: 'room_update', room: roomData }, peerState.id);
          broadcastRoomsList();
        } else if (msg.type === 'select_character') {
          const room = rooms.get(peerState.roomCode);
          if (!room || room.started) return;
          const charName = msg.character;
          if (!CHARACTERS.includes(charName)) return;
          const takenByOther = Array.from(room.peers.values()).some(
            (p) => p.id !== peerState.id && p.character === charName
          );
          if (takenByOther) return;
          peerState.character = charName;
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
        } else if (msg.type === 'select_map') {
          const room = rooms.get(peerState.roomCode);
          if (!room || room.hostId !== peerState.id || room.started) return;
          room.mapId = ['maze', 'slum'].includes(msg.mapId) ? msg.mapId : 'rescue';
          room.mazeSeed = Math.floor(Math.random() * 999999) + 1;
          broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
          broadcastRoomsList();
        } else if (msg.type === 'start_game') {
          const room = rooms.get(peerState.roomCode);
          if (!room || room.hostId !== peerState.id) return;
          room.started = true;
          if (!room.mazeSeed) room.mazeSeed = Math.floor(Math.random() * 999999) + 1;
          broadcastRoom(room, { type: 'game_started', room: serializeRoom(room) });
          broadcastRoomsList();
        } else if (msg.type === 'leave_room') {
          leaveRoom(peerState);
        } else if (msg.type === 'relay' && peerState.roomCode) {
          const room = rooms.get(peerState.roomCode);
          if (!room) return;
          broadcastRoom(room, {
            type: 'relay',
            from: peerState.id,
            event: msg.event,
            data: msg.data,
          }, peerState.id);
        }
      },
      () => {
        connectedPeers.delete(peerState.id);
        leaveRoom(peerState);
      },
      socket
    );
  });

  socket.on('close', () => {
    connectedPeers.delete(peerState.id);
    leaveRoom(peerState);
  });
  socket.on('error', () => {
    connectedPeers.delete(peerState.id);
    leaveRoom(peerState);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Villagorgona 3D server listening on port ${PORT}`);
});
