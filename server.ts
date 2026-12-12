import fs from 'fs';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

interface OnlinePlayer {
  id: string;
  ws: WebSocket;
  isAlive: boolean;
  clubName: string;
  nationCode: string;
  elo: number;
  squadRating: number;
  roomId: string | null;
}

interface MatchRoom {
  id: string;
  code: string;
  hostId: string;
  guestId: string | null;
  hostNation: string;
  guestNation: string | null;
  hostCountryId: string;
  eraId: string;
  status: 'waiting' | 'playing' | 'finished';
  createdAt: number;
}

const clients = new Map<string, OnlinePlayer>();
const rooms = new Map<string, MatchRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function safeSend(ws: WebSocket, data: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function getPublicLobbySnapshot() {
  const openRooms = Array.from(rooms.values())
    .filter((r) => r.status === 'waiting')
    .map((r) => {
      const host = clients.get(r.hostId);
      return {
        id: r.id,
        code: r.code,
        hostName: host?.clubName || 'Club Host',
        hostNation: r.hostNation,
        hostElo: host?.elo || 1200,
        hostCountryId: r.hostCountryId,
        eraId: r.eraId,
      };
    });

  return {
    type: 'lobby_update',
    onlineCount: clients.size,
    openRooms,
  };
}

function broadcastLobby() {
  const snapshot = getPublicLobbySnapshot();
  for (const player of clients.values()) {
    safeSend(player.ws, snapshot);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (ALLOWED_ORIGINS.length === 0) {
      res.setHeader('Access-Control-Allow-Origin', origin || '*');
    } else if (origin && ALLOWED_ORIGINS.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      onlinePlayers: clients.size,
      activeRooms: rooms.size,
    });
  });

  app.get('/api/lobby', (_req, res) => {
    res.json(getPublicLobbySnapshot());
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info, done) => {
      if (ALLOWED_ORIGINS.length === 0) {
        done(true);
        return;
      }
      const origin = info.origin;
      done(Boolean(origin && ALLOWED_ORIGINS.includes(origin)), 403, 'Origin not allowed');
    },
  });

  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    for (const [id, p] of clients.entries()) {
      if (!p.isAlive) {
        p.ws.terminate();
        clients.delete(id);
        continue;
      }
      p.isAlive = false;
      if (p.ws.readyState === WebSocket.OPEN) {
        p.ws.ping();
      }
    }
    for (const [rid, r] of rooms.entries()) {
      if (r.status === 'waiting' && now - r.createdAt > 30 * 60 * 1000) {
        rooms.delete(rid);
      }
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  wss.on('connection', (ws) => {
    const clientId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const player: OnlinePlayer = {
      id: clientId,
      ws,
      isAlive: true,
      clubName: 'Challenger FC',
      nationCode: 'JPN',
      elo: 1200,
      squadRating: 78,
      roomId: null,
    };
    clients.set(clientId, player);

    ws.on('pong', () => {
      player.isAlive = true;
    });

    const snap = getPublicLobbySnapshot();
    safeSend(ws, {
      clientId,
      onlineCount: snap.onlineCount,
      openRooms: snap.openRooms,
      type: 'welcome',
    });
    broadcastLobby();

    ws.on('message', (raw) => {
      player.isAlive = true;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        safeSend(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'register') {
        player.clubName = String(msg.clubName || 'Challenger FC').slice(0, 40);
        player.nationCode = String(msg.nationCode || 'JPN').slice(0, 8);
        player.elo = Number(msg.elo) || 1200;
        player.squadRating = Number(msg.squadRating) || 78;
        broadcastLobby();
        return;
      }

      if (msg.type === 'create_room') {
        if (player.roomId && rooms.has(player.roomId)) {
          rooms.delete(player.roomId);
        }
        const roomId = `room_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const code = generateRoomCode();
        const room: MatchRoom = {
          id: roomId,
          code,
          hostId: clientId,
          guestId: null,
          hostNation: String(msg.nationCode || player.nationCode),
          guestNation: null,
          hostCountryId: String(msg.hostCountryId || 'qat'),
          eraId: String(msg.eraId || '2022'),
          status: 'waiting',
          createdAt: Date.now(),
        };
        rooms.set(roomId, room);
        player.roomId = roomId;
        safeSend(ws, { type: 'room_created', room });
        broadcastLobby();
        return;
      }

      if (msg.type === 'join_room') {
        const code = String(msg.code || '').toUpperCase().trim();
        const room = Array.from(rooms.values()).find(
          (r) => (r.code === code || r.id === msg.roomId) && r.status === 'waiting' && r.hostId !== clientId
        );
        if (!room) {
          safeSend(ws, { type: 'room_error', message: '指定されたルームが見つからないか、すでに対戦が開始されています。' });
          return;
        }
        room.guestId = clientId;
        room.guestNation = String(msg.nationCode || player.nationCode);
        room.status = 'playing';
        player.roomId = room.id;

        const host = clients.get(room.hostId);
        const startPayload = {
          type: 'match_ready',
          room: {
            ...room,
            hostName: host?.clubName || 'Host Club',
            hostElo: host?.elo || 1200,
            guestName: player.clubName,
            guestElo: player.elo,
          },
        };
        if (host) safeSend(host.ws, { ...startPayload, role: 'home' });
        safeSend(ws, { ...startPayload, role: 'away' });
        broadcastLobby();
        return;
      }

      if (msg.type === 'quick_match') {
        const waitingRoom = Array.from(rooms.values()).find(
          (r) => r.status === 'waiting' && r.hostId !== clientId
        );
        if (waitingRoom) {
          waitingRoom.guestId = clientId;
          waitingRoom.guestNation = String(msg.nationCode || player.nationCode);
          waitingRoom.status = 'playing';
          player.roomId = waitingRoom.id;
          const host = clients.get(waitingRoom.hostId);
          const startPayload = {
            type: 'match_ready',
            room: {
              ...waitingRoom,
              hostName: host?.clubName || 'Host Club',
              hostElo: host?.elo || 1200,
              guestName: player.clubName,
              guestElo: player.elo,
            },
          };
          if (host) safeSend(host.ws, { ...startPayload, role: 'home' });
          safeSend(ws, { ...startPayload, role: 'away' });
          broadcastLobby();
        } else {
          const roomId = `room_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const room: MatchRoom = {
            id: roomId,
            code: generateRoomCode(),
            hostId: clientId,
            guestId: null,
            hostNation: String(msg.nationCode || player.nationCode),
            guestNation: null,
            hostCountryId: String(msg.hostCountryId || 'qat'),
            eraId: String(msg.eraId || '2022'),
            status: 'waiting',
            createdAt: Date.now(),
          };
          rooms.set(roomId, room);
          player.roomId = roomId;
          safeSend(ws, { type: 'room_created', room });
          broadcastLobby();
        }
        return;
      }

      if (msg.type === 'match_sync' || msg.type === 'guest_input' || msg.type === 'match_goal') {
        if (!player.roomId) return;
        const room = rooms.get(player.roomId);
        if (!room) return;
        const peerId = room.hostId === clientId ? room.guestId : room.hostId;
        if (!peerId) return;
        const peer = clients.get(peerId);
        if (peer) {
          safeSend(peer.ws, msg);
        }
        return;
      }

      if (msg.type === 'leave_room') {
        if (player.roomId) {
          const room = rooms.get(player.roomId);
          if (room) {
            const peerId = room.hostId === clientId ? room.guestId : room.hostId;
            if (peerId) {
              const peer = clients.get(peerId);
              if (peer) {
                safeSend(peer.ws, { type: 'peer_left' });
                peer.roomId = null;
              }
            }
            rooms.delete(room.id);
          }
          player.roomId = null;
          broadcastLobby();
        }
      }
    });

    ws.on('close', () => {
      if (player.roomId) {
        const room = rooms.get(player.roomId);
        if (room) {
          const peerId = room.hostId === clientId ? room.guestId : room.hostId;
          if (peerId) {
            const peer = clients.get(peerId);
            if (peer) {
              safeSend(peer.ws, { type: 'peer_left' });
              peer.roomId = null;
            }
          }
          rooms.delete(room.id);
        }
      }
      clients.delete(clientId);
      broadcastLobby();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(path.join(distPath, 'index.html'))) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({ ok: true, service: 'World Cup 3D WebSocket Server' });
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`World Cup 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
