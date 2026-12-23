import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT || 3001);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Run "npm run build" first.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map();

function randomCode() {
  const prefixes = ['EKO', 'NAI', 'OYA', 'LAG', 'ABJ', 'JOS'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  return `${p}${Math.floor(1 + Math.random() * 9)}`;
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    roundIndex: room.roundIndex,
    players: [...room.clients.values()].map((c) => ({
      id: c.id,
      name: c.name,
      charId: c.charId,
      isHost: c.id === room.hostId,
    })),
  };
}

function broadcast(room, payload, excludeId = null) {
  const raw = JSON.stringify(payload);
  for (const c of room.clients.values()) {
    if (c.id !== excludeId && c.ws.readyState === 1) {
      c.ws.send(raw);
    }
  }
}

let nextClientId = 1;

wss.on('connection', (ws) => {
  const clientId = `p${nextClientId++}`;
  let activeRoom = null;

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (msg.type === 'join') {
      const requested = String(msg.roomCode || '').trim().toUpperCase();
      let room = requested ? rooms.get(requested) : null;
      if (!room || room.clients.size >= 4) {
        let code = requested && !rooms.has(requested) ? requested : randomCode();
        while (rooms.has(code)) code = randomCode();
        room = {
          code,
          hostId: clientId,
          phase: 'lobby',
          roundIndex: 0,
          clients: new Map(),
        };
        rooms.set(code, room);
      }

      activeRoom = room;
      room.clients.set(clientId, {
        id: clientId,
        ws,
        name: String(msg.name || 'Player').slice(0, 12),
        charId: String(msg.charId || 'sade'),
      });

      ws.send(JSON.stringify({ type: 'welcome', selfId: clientId, room: serializeRoom(room) }));
      broadcast(room, { type: 'room', room: serializeRoom(room) }, clientId);
    } else if (msg.type === 'profile' && activeRoom) {
      const me = activeRoom.clients.get(clientId);
      if (me) {
        me.name = String(msg.name || me.name).slice(0, 12);
        me.charId = String(msg.charId || me.charId);
        broadcast(activeRoom, { type: 'room', room: serializeRoom(activeRoom) });
      }
    } else if (msg.type === 'start' && activeRoom && activeRoom.hostId === clientId) {
      activeRoom.phase = 'playing';
      broadcast(activeRoom, {
        type: 'start',
        seed: msg.seed || Date.now(),
        playlist: Array.isArray(msg.playlist) ? msg.playlist : undefined,
      });
    } else if (msg.type === 'state' && activeRoom) {
      broadcast(
        activeRoom,
        {
          type: 'state',
          id: clientId,
          x: msg.x,
          y: msg.y,
          z: msg.z,
          facing: msg.facing,
          anim: msg.anim,
          roundScore: msg.roundScore,
        },
        clientId
      );
    }
  });

  ws.on('close', () => {
    if (!activeRoom) return;
    activeRoom.clients.delete(clientId);
    if (activeRoom.clients.size === 0) {
      rooms.delete(activeRoom.code);
    } else {
      if (activeRoom.hostId === clientId) {
        activeRoom.hostId = activeRoom.clients.keys().next().value;
      }
      broadcast(activeRoom, { type: 'room', room: serializeRoom(activeRoom) });
    }
  });
});

server.listen(PORT, () => {
  console.log(`OYA! PARTY live at http://localhost:${PORT}`);
});
