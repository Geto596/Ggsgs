import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.join(__dirname, '.data');
const HISTORY_FILE = path.join(DATA_DIR, 'survivor_history.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

// Signing secret read from env with an ephemeral in-memory CSPRNG fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface StoredUser {
  id: string;
  username: string;
  normalizedUsername: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

interface TokenPayload {
  uid: string;
  username: string;
  exp: number;
}

interface SurvivorRecord {
  id: string;
  name: string;
  job: string;
  jobName: string;
  difficulty: string;
  difficultyName: string;
  timeSec: number;
  timeSurvived: string;
  day: number;
  kills: number;
  cause: string;
  gangName?: string;
  baseBuilt?: boolean;
  dateIso: string;
}

interface NetPlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  ang: number;
  hp: number;
  maxHp: number;
  weapon: string;
  inCar: boolean;
  carId?: number | null;
  carType?: string | null;
  carColor?: string | null;
  carAng?: number;
  carSiren?: boolean;
  floor: number;
  sprinting: boolean;
  sneaking: boolean;
  swing: number;
  flash: number;
  walk: number;
  isBoss?: boolean;
  teamId?: string;
  gangName?: string;
  gangCol?: string;
  bossId?: string;
  bossName?: string;
  basePos?: { x: number; y: number } | null;
  kidnappedBy?: StoredKidnapInfo | null;
  kills: number;
  day: number;
  charCfg: {
    name: string;
    skin: string;
    hair: string;
    shirt: string;
    hairStyle: string;
    outfitStyle: string;
    job: string;
    difficulty: string;
  };
  updatedAt: number;
}

interface StoredKidnapInfo {
  bossId: string;
  bossName: string;
  gangName: string;
  cellX: number;
  cellY: number;
  cellW: number;
  cellH: number;
}

interface StoredNpcNet {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  face: number;
  col: string;
  bandit?: boolean;
  boss?: number;
  sv?: number;
  army?: boolean;
  gun?: boolean;
  arm?: 'gun' | 'melee' | null;
  wk?: string | null;
  name?: string;
  tacticalRole?: 'sniper' | 'medic' | 'guard' | 'none';
  mode?: 'threat' | 'fight' | 'flee' | null;
  campId?: number | null;
  prisonCampId?: number | null;
  mine?: number;
  squad?: 'me';
  inside?: boolean;
}

interface StoredCampState {
  id: number;
  name: string;
  col: string;
  ownerId?: string | null;
  gClosed: boolean;
  prisonClosed: boolean;
  down: boolean;
  st: number;
}

interface StoredPlayerBaseState {
  ownerId: string;
  ownerName: string;
  x: number;
  y: number;
  name: string;
  col: string;
  gClosed: boolean;
  prisonClosed: boolean;
  st: number;
  demolished?: boolean;
}

interface StoredContainerDelta {
  cid: number;
  searched: boolean;
  loot: string[];
}

interface StoredDoorDelta {
  did: number;
  st: 'open' | 'locked' | 'broken';
  hp: number;
}

interface StoredWinDelta {
  wid: number;
  st: 'glass' | 'broken' | 'cleared';
}

interface StoredCarState {
  id: number;
  x: number;
  y: number;
  cx: number;
  cy: number;
  ang: number;
  hp: number;
  fuel: number;
  gl: number;
  siren: boolean;
  driverId: string | null;
}

interface StoredZombieNet {
  id: number;
  x: number;
  y: number;
  type: string;
  hp: number;
  max: number;
  ang: number;
  alert: number;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  at: string;
}

interface Room {
  id: string;
  code: string;
  name: string;
  difficulty: string;
  isPublic: boolean;
  maxPlayers: number;
  hostId: string;
  hostName: string;
  worldSeed: number;
  worldStartedAt: number;
  players: Map<string, NetPlayerState>;
  sockets: Map<string, WebSocket>;
  chat: ChatMessage[];
  containers: Map<number, StoredContainerDelta>;
  doors: Map<number, StoredDoorDelta>;
  wins: Map<number, StoredWinDelta>;
  cars: Map<number, StoredCarState>;
  zombies: StoredZombieNet[];
  camps: Map<number, StoredCampState>;
  bases: Map<string, StoredPlayerBaseState>;
  npcs: StoredNpcNet[];
  deadNpcs: Set<number>;
}

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  // Strip control characters
  const cleaned = val.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function loadJsonArray<T>(filePath: string): T[] {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as T[];
    }
  } catch {
    // Ignore read errors
  }
  return [];
}

function saveJsonArray(filePath: string, data: unknown[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Ignore write errors on read-only environments
  }
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { salt: useSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signToken(payload: TokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: unknown): TokenPayload | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.username !== 'string') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearer(req: express.Request): TokenPayload | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

const users: StoredUser[] = loadJsonArray<StoredUser>(USERS_FILE);
const historyRecords: SurvivorRecord[] = loadJsonArray<SurvivorRecord>(HISTORY_FILE);

function upsertHistoryRecord(rec: SurvivorRecord): SurvivorRecord[] {
  const existingIdx = historyRecords.findIndex((r) => r.id === rec.id);
  if (existingIdx >= 0) {
    historyRecords[existingIdx] = rec;
  } else {
    historyRecords.push(rec);
  }
  historyRecords.sort((a, b) => b.timeSec - a.timeSec || b.kills - a.kills);
  if (historyRecords.length > 50) historyRecords.length = 50;
  saveJsonArray(HISTORY_FILE, historyRecords);
  return historyRecords;
}

const rooms = new Map<string, Room>();

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    const taken = Array.from(rooms.values()).some((r) => r.code === code);
    if (!taken) return code;
  }
  return `R${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

function createRoomObject(params: {
  id: string;
  code: string;
  name: string;
  difficulty: string;
  isPublic: boolean;
  hostId: string;
  hostName: string;
}): Room {
  return {
    id: params.id,
    code: params.code,
    name: params.name,
    difficulty: params.difficulty,
    isPublic: params.isPublic,
    maxPlayers: 16,
    hostId: params.hostId,
    hostName: params.hostName,
    worldSeed: crypto.randomInt(1000, 2_147_483_647),
    worldStartedAt: Date.now(),
    players: new Map(),
    sockets: new Map(),
    chat: [],
    containers: new Map(),
    doors: new Map(),
    wins: new Map(),
    cars: new Map(),
    zombies: [],
    camps: new Map(),
    bases: new Map(),
    npcs: [],
    deadNpcs: new Set(),
  };
}

function getRoomWorldTimeSec(r: Room): number {
  return 25 + Math.max(0, (Date.now() - r.worldStartedAt) / 1000);
}

function buildWorldSnapshot(r: Room) {
  return {
    worldSeed: r.worldSeed,
    worldTimeSec: getRoomWorldTimeSec(r),
    containers: Array.from(r.containers.values()),
    doors: Array.from(r.doors.values()),
    wins: Array.from(r.wins.values()),
    cars: Array.from(r.cars.values()),
    zombies: r.zombies,
    camps: Array.from(r.camps.values()),
    bases: Array.from(r.bases.values()),
    npcs: r.npcs,
    deadNpcs: Array.from(r.deadNpcs.values()),
  };
}

function ensureDefaultRoom(): Room {
  let r = rooms.get('public-1');
  if (!r) {
    r = createRoomObject({
      id: 'public-1',
      code: 'PUB001',
      name: 'العالم العام #1',
      difficulty: 'normal',
      isPublic: true,
      hostId: '',
      hostName: 'السيرفر',
    });
    rooms.set(r.id, r);
  }
  return r;
}

ensureDefaultRoom();

function toRoomInfo(r: Room) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    difficulty: r.difficulty,
    isPublic: r.isPublic,
    hostName: r.hostName,
    playerCount: r.players.size,
    maxPlayers: r.maxPlayers,
  };
}

function listPublicRoomsInfo() {
  ensureDefaultRoom();
  return Array.from(rooms.values())
    .filter((r) => r.isPublic)
    .map(toRoomInfo);
}

function findRoomByIdOrCode(idOrCode: string): Room | undefined {
  const byId = rooms.get(idOrCode);
  if (byId) return byId;
  const upper = idOrCode.trim().toUpperCase();
  for (const r of rooms.values()) {
    if (r.code.toUpperCase() === upper) return r;
  }
  return undefined;
}

function sendJson(ws: WebSocket, data: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcastRoom(room: Room, data: unknown, exceptId?: string): void {
  const payload = JSON.stringify(data);
  for (const [pid, sock] of room.sockets.entries()) {
    if (exceptId && pid === exceptId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

function broadcastAll(data: unknown): void {
  const payload = JSON.stringify(data);
  for (const room of rooms.values()) {
    for (const sock of room.sockets.values()) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, users: users.length, historyCount: historyRecords.length });
  });

  // ===== Authentication (Username + Password only, strict unique username) =====
  app.post('/api/auth/register', (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown } | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'بيانات غير صالحة' });
      return;
    }
    const username = sanitizeText(body.username, 20, '');
    const password = typeof body.password === 'string' ? body.password : '';

    if (username.length < 2 || username.length > 20) {
      res.status(400).json({ error: 'يجب أن يكون الاسم بين حرفين و 20 حرفاً' });
      return;
    }
    if (password.length < 4 || password.length > 64) {
      res.status(400).json({ error: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل' });
      return;
    }

    const normalizedUsername = username.toLowerCase();
    const duplicate = users.find((u) => u.normalizedUsername === normalizedUsername);
    if (duplicate) {
      res.status(409).json({ error: 'هذا الاسم مستخدم بالفعل، اختر اسماً آخر' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const user: StoredUser = {
      id: `u-${crypto.randomUUID()}`,
      username,
      normalizedUsername,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    users.push(user);
    saveJsonArray(USERS_FILE, users);

    const token = signToken({
      uid: user.id,
      username: user.username,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    res.status(201).json({
      token,
      user: { id: user.id, username: user.username },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { username?: unknown; password?: unknown } | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'بيانات غير صالحة' });
      return;
    }
    const username = sanitizeText(body.username, 20, '');
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'أدخل الاسم وكلمة المرور' });
      return;
    }

    const normalizedUsername = username.toLowerCase();
    const user = users.find((u) => u.normalizedUsername === normalizedUsername);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'الاسم أو كلمة المرور غير صحيحة' });
      return;
    }

    const token = signToken({
      uid: user.id,
      username: user.username,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    res.json({
      token,
      user: { id: user.id, username: user.username },
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const claims = extractBearer(req);
    if (!claims) {
      res.status(401).json({ error: 'غير مسجل الدخول' });
      return;
    }
    const user = users.find((u) => u.id === claims.uid);
    if (!user) {
      res.status(401).json({ error: 'الحساب غير موجود' });
      return;
    }
    res.json({ user: { id: user.id, username: user.username } });
  });

  // ===== Survivor History =====
  app.get('/api/history', (_req, res) => {
    res.json({ records: historyRecords });
  });

  app.post('/api/history', (req, res) => {
    const claims = extractBearer(req);
    const body = req.body as Partial<SurvivorRecord> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid survivor record' });
      return;
    }
    const rec: SurvivorRecord = {
      id: sanitizeText(body.id, 64, `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      name: claims ? claims.username : sanitizeText(body.name, 24, 'ناجي'),
      job: sanitizeText(body.job, 24, 'none'),
      jobName: sanitizeText(body.jobName, 36, 'ناجي عادي'),
      difficulty: sanitizeText(body.difficulty, 24, 'normal'),
      difficultyName: sanitizeText(body.difficultyName, 24, 'عادي'),
      timeSec: clampNum(body.timeSec, 0, 10_000_000, 0),
      timeSurvived: sanitizeText(body.timeSurvived, 48, '0 يوم و 0 ساعة'),
      day: clampNum(body.day, 1, 9999, 1),
      kills: clampNum(body.kills, 0, 999999, 0),
      cause: sanitizeText(body.cause, 120, 'انتهت الرحلة'),
      gangName: body.gangName ? sanitizeText(body.gangName, 40) : undefined,
      baseBuilt: Boolean(body.baseBuilt),
      dateIso: sanitizeText(body.dateIso, 40, new Date().toISOString()),
    };
    const updated = upsertHistoryRecord(rec);
    broadcastAll({ type: 'history:updated', records: updated });
    res.json({ ok: true, records: updated });
  });

  // ===== Multiplayer Rooms (Public listing & Invite Code resolution) =====
  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: listPublicRoomsInfo() });
  });

  app.post('/api/rooms', (req, res) => {
    const claims = extractBearer(req);
    if (!claims) {
      res.status(401).json({ error: 'يجب تسجيل الدخول لإنشاء غرفة' });
      return;
    }
    const body = req.body as { name?: unknown; difficulty?: unknown; isPublic?: unknown } | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'بيانات الغرفة غير صالحة' });
      return;
    }
    const roomName = sanitizeText(body.name, 36, `غرفة ${claims.username}`);
    const difficulty = sanitizeText(body.difficulty, 20, 'normal');
    const isPublic = typeof body.isPublic === 'boolean' ? body.isPublic : true;
    const code = generateInviteCode();
    const id = `r-${crypto.randomBytes(4).toString('hex')}`;
    const room = createRoomObject({
      id,
      code,
      name: roomName,
      difficulty,
      isPublic,
      hostId: claims.uid,
      hostName: claims.username,
    });
    rooms.set(room.id, room);
    res.status(201).json({ room: toRoomInfo(room) });
  });

  app.post('/api/rooms/resolve', (req, res) => {
    const claims = extractBearer(req);
    if (!claims) {
      res.status(401).json({ error: 'يجب تسجيل الدخول للانضمام بالكود' });
      return;
    }
    const body = req.body as { code?: unknown } | null;
    const code = sanitizeText(body?.code, 16, '').toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'أدخل كود الدعوة أولاً' });
      return;
    }
    const room = findRoomByIdOrCode(code);
    if (!room) {
      res.status(404).json({ error: 'لم يتم العثور على غرفة بهذا الكود' });
      return;
    }
    res.json({ room: toRoomInfo(room) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let clientId = '';
    let verifiedUsername = '';
    let currentRoom: Room | null = null;
    let isAlive = true;

    ws.on('pong', () => {
      isAlive = true;
    });

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      const r = currentRoom;
      for (const car of r.cars.values()) {
        if (car.driverId === clientId) {
          car.driverId = null;
          broadcastRoom(r, { type: 'world:event', fromId: clientId, event: { kind: 'car', ...car } }, clientId);
        }
      }
      if (r.bases.has(clientId)) {
        const oldBase = r.bases.get(clientId)!;
        r.bases.delete(clientId);
        broadcastRoom(
          r,
          {
            type: 'world:event',
            fromId: clientId,
            event: { kind: 'base', base: { ...oldBase, demolished: true } },
          },
          clientId
        );
      }
      for (const pl of r.players.values()) {
        if (pl.kidnappedBy && pl.kidnappedBy.bossId === clientId) {
          pl.kidnappedBy = null;
          const captiveWs = r.sockets.get(pl.id);
          if (captiveWs) {
            sendJson(captiveWs, { type: 'kidnap:state', kidnappedBy: null });
            sendJson(captiveWs, { type: 'room:notice', text: '🔓 غادر الخاطف الغرفة — تم تحريرك من الأسر!' });
          }
          broadcastRoom(r, { type: 'player:state', player: pl }, clientId);
        }
      }
      r.players.delete(clientId);
      r.sockets.delete(clientId);
      if (r.hostId === clientId) {
        const nextHost = r.players.keys().next().value;
        r.hostId = nextHost || '';
        const nextPlayer = nextHost ? r.players.get(nextHost) : undefined;
        if (nextPlayer) r.hostName = nextPlayer.name;
      }
      broadcastRoom(r, { type: 'player:left', playerId: clientId, hostId: r.hostId });
      if (r.id !== 'public-1' && r.players.size === 0) {
        rooms.delete(r.id);
      }
      currentRoom = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'room:list') {
        sendJson(ws, { type: 'room:list', rooms: listPublicRoomsInfo() });
        return;
      }

      if (type === 'room:join') {
        const claims = verifyToken(msg.token);
        if (!claims) {
          sendJson(ws, { type: 'room:error', message: 'يجب تسجيل الدخول بحسابك أولاً للعب أونلاين' });
          return;
        }
        clientId = claims.uid;
        verifiedUsername = claims.username;

        const requestedCode = sanitizeText(msg.code, 20, '').toUpperCase();
        const requestedId = sanitizeText(msg.roomId, 32, '');
        const lookupKey = requestedCode || requestedId || 'public-1';

        let room = findRoomByIdOrCode(lookupKey);

        if (!room && msg.create) {
          const roomName = sanitizeText(msg.roomName, 36, `غرفة ${verifiedUsername}`);
          const diff = sanitizeText(msg.difficulty, 20, 'normal');
          const isPublic = typeof msg.isPublic === 'boolean' ? msg.isPublic : true;
          const code = generateInviteCode();
          const newId = `r-${crypto.randomBytes(4).toString('hex')}`;
          room = createRoomObject({
            id: newId,
            code,
            name: roomName,
            difficulty: diff,
            isPublic,
            hostId: clientId,
            hostName: verifiedUsername,
          });
          rooms.set(room.id, room);
        }

        if (!room) {
          sendJson(ws, { type: 'room:error', message: 'الغرفة غير موجودة أو انتهت صلاحية الكود' });
          return;
        }

        if (currentRoom && currentRoom.id !== room.id) {
          leaveCurrentRoom();
        }

        if (room.players.size >= room.maxPlayers && !room.players.has(clientId)) {
          sendJson(ws, { type: 'room:error', message: 'الغرفة ممتلئة حالياً' });
          return;
        }

        const prevSock = room.sockets.get(clientId);
        if (prevSock && prevSock !== ws && prevSock.readyState === WebSocket.OPEN) {
          try {
            prevSock.close();
          } catch {
            // Ignore
          }
        }

        const pRaw = (msg.player && typeof msg.player === 'object' ? msg.player : {}) as Record<string, unknown>;
        const cfgRaw = (pRaw.charCfg && typeof pRaw.charCfg === 'object' ? pRaw.charCfg : {}) as Record<string, unknown>;

        const baseRaw = (pRaw.basePos && typeof pRaw.basePos === 'object' ? pRaw.basePos : null) as Record<string, unknown> | null;
        const cleanBasePos = baseRaw
          ? {
              x: clampNum(baseRaw.x, 120, 19880, 10000),
              y: clampNum(baseRaw.y, 120, 19880, 10000),
            }
          : null;
        // Require an HQ / base before claiming gang/team leadership
        const isBossJoin = Boolean(pRaw.isBoss && cleanBasePos);
        const playerState: NetPlayerState = {
          id: clientId,
          name: verifiedUsername,
          x: clampNum(pRaw.x, 0, 20000, 10000),
          y: clampNum(pRaw.y, 0, 20000, 10000),
          ang: clampNum(pRaw.ang, -10, 10, 0),
          hp: clampNum(pRaw.hp, 0, 1000, 100),
          maxHp: clampNum(pRaw.maxHp, 1, 1000, 100),
          weapon: sanitizeText(pRaw.weapon, 20, 'fists'),
          inCar: Boolean(pRaw.inCar),
          carId: typeof pRaw.carId === 'number' && Number.isFinite(pRaw.carId) ? clampNum(pRaw.carId, 0, 5000, 0) : null,
          carType: pRaw.carType ? sanitizeText(pRaw.carType, 20) : null,
          carColor: pRaw.carColor ? sanitizeText(pRaw.carColor, 20) : null,
          carAng: clampNum(pRaw.carAng, -10, 10, 0),
          carSiren: Boolean(pRaw.carSiren),
          floor: clampNum(pRaw.floor, 0, 2, 0),
          sprinting: Boolean(pRaw.sprinting),
          sneaking: Boolean(pRaw.sneaking),
          swing: clampNum(pRaw.swing, 0, 1, 0),
          flash: clampNum(pRaw.flash, 0, 1, 0),
          walk: clampNum(pRaw.walk, 0, 100000, 0),
          isBoss: isBossJoin,
          teamId: isBossJoin ? `team-${clientId}` : undefined,
          gangName: pRaw.gangName ? sanitizeText(pRaw.gangName, 36) : undefined,
          gangCol: pRaw.gangCol ? sanitizeText(pRaw.gangCol, 16) : undefined,
          bossId: isBossJoin ? clientId : undefined,
          bossName: isBossJoin ? verifiedUsername : undefined,
          basePos: cleanBasePos,
          kidnappedBy: null,
          kills: clampNum(pRaw.kills, 0, 999999, 0),
          day: clampNum(pRaw.day, 1, 9999, 1),
          charCfg: {
            name: verifiedUsername,
            skin: sanitizeText(cfgRaw.skin, 16, '#e0b48a'),
            hair: sanitizeText(cfgRaw.hair, 16, '#2b1d14'),
            shirt: sanitizeText(cfgRaw.shirt, 16, '#2f5d8a'),
            hairStyle: sanitizeText(cfgRaw.hairStyle, 16, 'short'),
            outfitStyle: sanitizeText(cfgRaw.outfitStyle, 16, 'tactical'),
            job: sanitizeText(cfgRaw.job, 16, 'none'),
            difficulty: sanitizeText(cfgRaw.difficulty, 16, room.difficulty),
          },
          updatedAt: Date.now(),
        };

        if (!room.hostId) {
          room.hostId = clientId;
          room.hostName = verifiedUsername;
        }
        room.players.set(clientId, playerState);
        room.sockets.set(clientId, ws);
        currentRoom = room;

        sendJson(ws, {
          type: 'room:joined',
          roomId: room.id,
          roomCode: room.code,
          roomName: room.name,
          isPublic: room.isPublic,
          difficulty: room.difficulty,
          hostId: room.hostId,
          playerId: clientId,
          worldSeed: room.worldSeed,
          worldTimeSec: getRoomWorldTimeSec(room),
          worldSnapshot: buildWorldSnapshot(room),
          players: Array.from(room.players.values()),
          chat: room.chat,
        });

        broadcastRoom(
          room,
          {
            type: 'player:joined',
            player: playerState,
          },
          clientId
        );
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom();
        return;
      }

      if (!currentRoom || !clientId) return;

      if (type === 'player:state') {
        const existing = currentRoom.players.get(clientId);
        if (!existing) return;
        const pRaw = (msg.player && typeof msg.player === 'object' ? msg.player : msg) as Record<string, unknown>;
        const baseRaw = (pRaw.basePos && typeof pRaw.basePos === 'object' ? pRaw.basePos : null) as Record<string, unknown> | null;
        existing.name = verifiedUsername;
        existing.x = clampNum(pRaw.x, 0, 20000, existing.x);
        existing.y = clampNum(pRaw.y, 0, 20000, existing.y);
        existing.ang = clampNum(pRaw.ang, -10, 10, existing.ang);
        existing.hp = clampNum(pRaw.hp, 0, 1000, existing.hp);
        existing.maxHp = clampNum(pRaw.maxHp, 1, 1000, existing.maxHp);
        existing.weapon = sanitizeText(pRaw.weapon, 20, existing.weapon);
        existing.inCar = Boolean(pRaw.inCar);
        existing.carId = typeof pRaw.carId === 'number' && Number.isFinite(pRaw.carId) ? clampNum(pRaw.carId, 0, 5000, 0) : null;
        existing.carType = pRaw.carType ? sanitizeText(pRaw.carType, 20) : null;
        existing.carColor = pRaw.carColor ? sanitizeText(pRaw.carColor, 20) : null;
        existing.carAng = clampNum(pRaw.carAng, -10, 10, existing.carAng || 0);
        existing.carSiren = Boolean(pRaw.carSiren);
        existing.floor = clampNum(pRaw.floor, 0, 2, 0);
        existing.sprinting = Boolean(pRaw.sprinting);
        existing.sneaking = Boolean(pRaw.sneaking);
        existing.swing = clampNum(pRaw.swing, 0, 1, 0);
        existing.flash = clampNum(pRaw.flash, 0, 1, 0);
        existing.walk = clampNum(pRaw.walk, 0, 100000, existing.walk);
        existing.basePos = baseRaw
          ? {
              x: clampNum(baseRaw.x, 120, 19880, 10000),
              y: clampNum(baseRaw.y, 120, 19880, 10000),
            }
          : null;
        // Enforce cell bounds & prevent self-releasing when kidnapped
        if (existing.kidnappedBy) {
          const kb = existing.kidnappedBy;
          existing.x = clampNum(existing.x, kb.cellX + 24, kb.cellX + kb.cellW - 24, kb.cellX + 80);
          existing.y = clampNum(existing.y, kb.cellY + 24, kb.cellY + kb.cellH - 24, kb.cellY + 75);
          existing.inCar = false;
          existing.carId = null;
        }
        // Preserve server-verified subordinate team membership; require HQ to become boss
        if (existing.teamId && existing.bossId && existing.bossId !== clientId) {
          existing.isBoss = false;
        } else if (pRaw.isBoss && existing.basePos) {
          existing.isBoss = true;
          existing.teamId = `team-${clientId}`;
          existing.bossId = clientId;
          existing.bossName = verifiedUsername;
          existing.gangName = pRaw.gangName ? sanitizeText(pRaw.gangName, 36) : existing.gangName || `فريق ${verifiedUsername}`;
          existing.gangCol = pRaw.gangCol ? sanitizeText(pRaw.gangCol, 16) : existing.gangCol || '#2ecc71';
        } else {
          existing.isBoss = false;
          existing.teamId = undefined;
          existing.bossId = undefined;
          existing.bossName = undefined;
          existing.gangName = pRaw.gangName ? sanitizeText(pRaw.gangName, 36) : undefined;
          existing.gangCol = pRaw.gangCol ? sanitizeText(pRaw.gangCol, 16) : undefined;
        }
        existing.kills = clampNum(pRaw.kills, 0, 999999, existing.kills);
        existing.day = clampNum(pRaw.day, 1, 9999, existing.day);
        existing.updatedAt = Date.now();

        broadcastRoom(currentRoom, { type: 'player:state', player: existing }, clientId);
        return;
      }

      if (type === 'player:shoot') {
        const sender = currentRoom.players.get(clientId);
        if (!sender) return;
        broadcastRoom(
          currentRoom,
          {
            type: 'player:shoot',
            playerId: clientId,
            x: clampNum(msg.x, 0, 20000, sender.x),
            y: clampNum(msg.y, 0, 20000, sender.y),
            ang: clampNum(msg.ang, -10, 10, sender.ang),
            speed: clampNum(msg.speed, 100, 2500, 900),
            dmg: clampNum(msg.dmg, 1, 150, 25),
            weapon: sanitizeText(msg.weapon, 20, sender.weapon),
          },
          clientId
        );
        return;
      }

      if (type === 'player:hit') {
        const attacker = currentRoom.players.get(clientId);
        const targetId = sanitizeText(msg.targetId, 64, '');
        const target = currentRoom.players.get(targetId);
        if (!attacker || !target || targetId === clientId) return;
        // Enforce server-side friendly fire protection for teammates
        if (attacker.teamId && target.teamId && attacker.teamId === target.teamId) return;
        const dist = Math.hypot(attacker.x - target.x, attacker.y - target.y);
        if (dist > 950) return;
        const dmg = clampNum(msg.dmg, 1, 90, 15);
        target.hp = Math.max(0, target.hp - dmg);
        const targetSock = currentRoom.sockets.get(targetId);
        if (targetSock) {
          sendJson(targetSock, {
            type: 'player:damaged',
            dmg,
            attackerId: clientId,
            attackerName: attacker.name,
            attackerX: attacker.x,
            attackerY: attacker.y,
          });
        }
        broadcastRoom(currentRoom, { type: 'player:state', player: target });
        return;
      }

      if (type === 'world:event') {
        const ev = msg.event as Record<string, unknown> | undefined;
        if (!ev || typeof ev !== 'object' || typeof ev.kind !== 'string') return;
        if (ev.kind === 'container') {
          const cid = Math.floor(clampNum(ev.cid, 0, 50000, -1));
          if (cid < 0) return;
          const lootArr = Array.isArray(ev.loot)
            ? ev.loot.slice(0, 20).map((it) => sanitizeText(it, 24)).filter(Boolean)
            : [];
          const clean = { cid, searched: Boolean(ev.searched), loot: lootArr };
          currentRoom.containers.set(cid, clean);
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'container', ...clean } }, clientId);
          return;
        }
        if (ev.kind === 'door') {
          const did = Math.floor(clampNum(ev.did, 0, 50000, -1));
          if (did < 0) return;
          const st: StoredDoorDelta['st'] =
            ev.st === 'open' || ev.st === 'locked' || ev.st === 'broken' ? ev.st : 'open';
          const clean: StoredDoorDelta = { did, st, hp: clampNum(ev.hp, 0, 500, 100) };
          currentRoom.doors.set(did, clean);
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'door', ...clean } }, clientId);
          return;
        }
        if (ev.kind === 'win') {
          const wid = Math.floor(clampNum(ev.wid, 0, 50000, -1));
          if (wid < 0) return;
          const st: StoredWinDelta['st'] =
            ev.st === 'glass' || ev.st === 'broken' || ev.st === 'cleared' ? ev.st : 'broken';
          const clean: StoredWinDelta = { wid, st };
          currentRoom.wins.set(wid, clean);
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'win', ...clean } }, clientId);
          return;
        }
        if (ev.kind === 'car') {
          const id = Math.floor(clampNum(ev.id, 0, 5000, -1));
          if (id < 0) return;
          const existingCar = currentRoom.cars.get(id);
          const wantDriver = ev.driverId ? clientId : null;
          if (existingCar && existingCar.driverId && existingCar.driverId !== clientId && currentRoom.players.has(existingCar.driverId)) {
            return;
          }
          const clean: StoredCarState = {
            id,
            x: clampNum(ev.x, 0, 20000, 10000),
            y: clampNum(ev.y, 0, 20000, 10000),
            cx: clampNum(ev.cx, 0, 20000, 10000),
            cy: clampNum(ev.cy, 0, 20000, 10000),
            ang: clampNum(ev.ang, -10, 10, 0),
            hp: clampNum(ev.hp, 0, 2000, 100),
            fuel: clampNum(ev.fuel, 0, 1000, 50),
            gl: clampNum(ev.gl, 0, 500, 100),
            siren: Boolean(ev.siren),
            driverId: wantDriver,
          };
          currentRoom.cars.set(id, clean);
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'car', ...clean } }, clientId);
          return;
        }
        if (ev.kind === 'zombie_hit') {
          const zid = Math.floor(clampNum(ev.zid, 0, 1_000_000, -1));
          if (zid < 0 || !currentRoom.hostId || currentRoom.hostId === clientId) return;
          const hostSock = currentRoom.sockets.get(currentRoom.hostId);
          if (hostSock) {
            sendJson(hostSock, {
              type: 'world:event',
              fromId: clientId,
              event: {
                kind: 'zombie_hit',
                zid,
                dmg: clampNum(ev.dmg, 1, 300, 20),
                ang: clampNum(ev.ang, -10, 10, 0),
                kb: clampNum(ev.kb, 0, 600, 90),
              },
            });
          }
          return;
        }
        if (ev.kind === 'npc_hit') {
          const nid = Math.floor(clampNum(ev.nid, 0, 1_000_000, -1));
          if (nid < 0 || !currentRoom.hostId || currentRoom.hostId === clientId) return;
          const hostSock = currentRoom.sockets.get(currentRoom.hostId);
          if (hostSock) {
            sendJson(hostSock, {
              type: 'world:event',
              fromId: clientId,
              event: {
                kind: 'npc_hit',
                nid,
                isArmy: Boolean(ev.isArmy),
                dmg: clampNum(ev.dmg, 1, 300, 20),
                ang: clampNum(ev.ang, -10, 10, 0),
              },
            });
          }
          return;
        }
        if (ev.kind === 'camp' && ev.camp && typeof ev.camp === 'object') {
          const cRaw = ev.camp as Record<string, unknown>;
          const id = Math.floor(clampNum(cRaw.id, 1, 500, -1));
          if (id < 0) return;
          const cleanCamp: StoredCampState = {
            id,
            name: sanitizeText(cRaw.name, 36, `عصابة ${id}`),
            col: sanitizeText(cRaw.col, 16, '#d9534f'),
            ownerId: cRaw.ownerId ? sanitizeText(cRaw.ownerId, 64) : null,
            gClosed: Boolean(cRaw.gClosed),
            prisonClosed: Boolean(cRaw.prisonClosed),
            down: Boolean(cRaw.down),
            st: clampNum(cRaw.st, 0, 5000, 0),
          };
          currentRoom.camps.set(id, cleanCamp);
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'camp', camp: cleanCamp } }, clientId);
          return;
        }
        if (ev.kind === 'base' && ev.base && typeof ev.base === 'object') {
          const bRaw = ev.base as Record<string, unknown>;
          const demolished = Boolean(bRaw.demolished);
          const cleanBase: StoredPlayerBaseState = {
            ownerId: clientId,
            ownerName: verifiedUsername,
            x: clampNum(bRaw.x, 450, 19550, 10000),
            y: clampNum(bRaw.y, 450, 19550, 10000),
            name: sanitizeText(bRaw.name, 36, `مقر ${verifiedUsername}`),
            col: sanitizeText(bRaw.col, 16, '#2ecc71'),
            gClosed: Boolean(bRaw.gClosed),
            prisonClosed: Boolean(bRaw.prisonClosed),
            st: clampNum(bRaw.st, 0, 5000, 0),
            demolished,
          };
          if (demolished) {
            currentRoom.bases.delete(clientId);
          } else {
            currentRoom.bases.set(clientId, cleanBase);
          }
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'base', base: cleanBase } }, clientId);
          return;
        }
        return;
      }

      if (type === 'zombies:sync') {
        if (currentRoom.hostId !== clientId) return;
        const list = Array.isArray(msg.zombies) ? msg.zombies : [];
        const cleanZ: StoredZombieNet[] = [];
        for (const zRaw of list.slice(0, 80)) {
          if (!zRaw || typeof zRaw !== 'object') continue;
          const z = zRaw as Record<string, unknown>;
          const id = Math.floor(clampNum(z.id, 0, 1_000_000, -1));
          if (id < 0) continue;
          cleanZ.push({
            id,
            x: clampNum(z.x, 0, 20000, 10000),
            y: clampNum(z.y, 0, 20000, 10000),
            type: sanitizeText(z.type, 12, 'n'),
            hp: clampNum(z.hp, 0, 5000, 40),
            max: clampNum(z.max, 1, 5000, 40),
            ang: clampNum(z.ang, -10, 10, 0),
            alert: clampNum(z.alert, 0, 60, 0),
          });
        }
        currentRoom.zombies = cleanZ;
        broadcastRoom(
          currentRoom,
          { type: 'zombies:sync', zombies: cleanZ, worldTimeSec: getRoomWorldTimeSec(currentRoom) },
          clientId
        );
        return;
      }

      if (type === 'npcs:sync') {
        if (currentRoom.hostId !== clientId) return;
        const list = Array.isArray(msg.npcs) ? msg.npcs : [];
        const cleanNpcs: StoredNpcNet[] = [];
        for (const nRaw of list.slice(0, 180)) {
          if (!nRaw || typeof nRaw !== 'object') continue;
          const n = nRaw as Record<string, unknown>;
          const id = Math.floor(clampNum(n.id, 0, 1_000_000, -1));
          if (id < 0) continue;
          cleanNpcs.push({
            id,
            x: clampNum(n.x, 0, 20000, 10000),
            y: clampNum(n.y, 0, 20000, 10000),
            hp: clampNum(n.hp, 0, 2000, 100),
            maxHp: clampNum(n.maxHp, 1, 2000, 100),
            face: clampNum(n.face, -10, 10, 0),
            col: sanitizeText(n.col, 16, '#8a4b2f'),
            bandit: Boolean(n.bandit),
            boss: n.boss ? 1 : undefined,
            sv: n.sv ? 1 : undefined,
            army: Boolean(n.army),
            gun: Boolean(n.gun),
            arm: n.arm === 'gun' || n.arm === 'melee' ? n.arm : null,
            wk: typeof n.wk === 'string' ? sanitizeText(n.wk, 16, '') || null : null,
            name: typeof n.name === 'string' && n.name ? sanitizeText(n.name, 24, '') : undefined,
            tacticalRole:
              n.tacticalRole === 'sniper' || n.tacticalRole === 'medic' || n.tacticalRole === 'guard' || n.tacticalRole === 'none'
                ? n.tacticalRole
                : undefined,
            mode: n.mode === 'threat' || n.mode === 'fight' || n.mode === 'flee' ? n.mode : null,
            campId: typeof n.campId === 'number' && Number.isFinite(n.campId) ? Math.floor(clampNum(n.campId, 0, 1000, 0)) : null,
            prisonCampId:
              typeof n.prisonCampId === 'number' && Number.isFinite(n.prisonCampId)
                ? Math.floor(clampNum(n.prisonCampId, 0, 1000, 0))
                : null,
            mine: n.mine ? 1 : undefined,
            squad: n.squad === 'me' ? 'me' : undefined,
            inside: Boolean(n.inside),
          });
        }
        const deadRaw = Array.isArray(msg.deadNpcs) ? msg.deadNpcs : [];
        for (const dId of deadRaw.slice(0, 600)) {
          if (typeof dId === 'number' && Number.isFinite(dId) && dId > 0) {
            currentRoom.deadNpcs.add(Math.floor(dId));
          }
        }
        if (currentRoom.deadNpcs.size > 600) {
          const trim = Array.from(currentRoom.deadNpcs).slice(-600);
          currentRoom.deadNpcs = new Set(trim);
        }
        const deadArr = Array.from(currentRoom.deadNpcs);
        currentRoom.npcs = cleanNpcs;
        broadcastRoom(currentRoom, { type: 'npcs:sync', npcs: cleanNpcs, deadNpcs: deadArr }, clientId);
        return;
      }

      if (type === 'kidnap:attempt') {
        const attacker = currentRoom.players.get(clientId);
        const targetId = sanitizeText(msg.targetId, 64, '');
        const target = currentRoom.players.get(targetId);
        const targetSock = currentRoom.sockets.get(targetId);
        if (!attacker || !target || !targetSock || targetId === clientId) return;
        if (attacker.teamId && target.teamId && attacker.teamId === target.teamId) {
          sendJson(ws, { type: 'gang:notice', message: '❌ لا يمكنك خطف فرد من تيمك!' });
          return;
        }
        if (!attacker.basePos) {
          sendJson(ws, { type: 'gang:notice', message: '❌ يجب بناء مقر به حبس أولاً لتتمكن من خطف اللاعبين!' });
          return;
        }
        const d = Math.hypot(attacker.x - target.x, attacker.y - target.y);
        if (d > 185) {
          sendJson(ws, { type: 'gang:notice', message: '⚠️ اقترب أكثر من اللاعب لخطفه!' });
          return;
        }
        const inAttackerBase =
          Math.abs(target.x - attacker.basePos.x) <= 420 && Math.abs(target.y - attacker.basePos.y) <= 350;
        if (target.hp > target.maxHp * 0.68 && !inAttackerBase) {
          sendJson(ws, {
            type: 'gang:notice',
            message: '⚠️ أضعف اللاعب أولاً (أقل من 68% صحة) أو أدخله مقرك لخطفه!',
          });
          return;
        }
        // Release any car the target was driving
        if (target.carId != null) {
          const car = currentRoom.cars.get(target.carId);
          if (car && car.driverId === targetId) {
            car.driverId = null;
            broadcastRoom(currentRoom, { type: 'world:event', fromId: targetId, event: { kind: 'car', ...car } });
          }
        }
        const cellX = Math.round(attacker.basePos.x - 365);
        const cellY = Math.round(attacker.basePos.y - 75);
        const cellW = 160;
        const cellH = 150;
        const kidnapInfo: StoredKidnapInfo = {
          bossId: clientId,
          bossName: attacker.name,
          gangName: attacker.gangName || `عصابة ${attacker.name}`,
          cellX,
          cellY,
          cellW,
          cellH,
        };
        target.kidnappedBy = kidnapInfo;
        target.inCar = false;
        target.carId = null;
        target.x = cellX + Math.round(cellW / 2);
        target.y = cellY + Math.round(cellH / 2);

        const baseEntry = currentRoom.bases.get(clientId);
        if (baseEntry && !baseEntry.prisonClosed) {
          baseEntry.prisonClosed = true;
          broadcastRoom(currentRoom, { type: 'world:event', fromId: clientId, event: { kind: 'base', base: baseEntry } });
        }

        sendJson(targetSock, { type: 'kidnap:state', kidnappedBy: kidnapInfo });
        sendJson(targetSock, {
          type: 'gang:notice',
          message: `⛓ خطفك ${attacker.name} ووضعك في حبس مقره!`,
        });
        sendJson(ws, {
          type: 'gang:notice',
          message: `⛓ خطفت ${target.name} وحبسته في زنزانة مقرك!`,
        });
        broadcastRoom(currentRoom, { type: 'player:state', player: target });
        return;
      }

      if (type === 'kidnap:release') {
        const actor = currentRoom.players.get(clientId);
        const targetId = sanitizeText(msg.targetId, 64, '') || clientId;
        const selfEscape = Boolean(msg.selfEscape);
        const target = currentRoom.players.get(targetId);
        const targetSock = currentRoom.sockets.get(targetId);
        if (!actor || !target || !target.kidnappedBy) return;

        const isCaptor = target.kidnappedBy.bossId === clientId;
        const isRescuer = targetId !== clientId && Math.hypot(actor.x - target.x, actor.y - target.y) <= 185;
        const isSelfEscape = selfEscape && targetId === clientId;
        if (!isCaptor && !isRescuer && !isSelfEscape) return;

        target.kidnappedBy = null;
        if (isSelfEscape) {
          target.x = target.x + 120;
        }
        if (targetSock) {
          sendJson(targetSock, { type: 'kidnap:state', kidnappedBy: null });
          sendJson(targetSock, {
            type: 'gang:notice',
            message: isSelfEscape
              ? '🔓 كسرت القفل وهربت من الحبس!'
              : isCaptor
              ? `🔓 أطلق ${actor.name} سراحك!`
              : `🔓 حررك اللاعب ${actor.name} من الحبس!`,
          });
        }
        if (actor.id !== targetId) {
          sendJson(ws, { type: 'gang:notice', message: `🔓 تم تحرير ${target.name} من الحبس` });
        }
        broadcastRoom(currentRoom, { type: 'player:state', player: target });
        return;
      }

      if (type === 'gang:request') {
        const targetBossId = sanitizeText(msg.targetBossId, 64, '');
        const boss = currentRoom.players.get(targetBossId);
        const bossSock = currentRoom.sockets.get(targetBossId);
        if (!boss || !bossSock || boss.id === clientId || !boss.isBoss || !boss.basePos) {
          sendJson(ws, { type: 'gang:notice', message: '❌ هذا اللاعب ليس قائداً بمقر أو غير متاح حالياً' });
          return;
        }
        const teamId = boss.teamId || `team-${boss.id}`;
        const gangName = boss.gangName || `فريق ${boss.name}`;
        sendJson(bossSock, {
          type: 'gang:prompt',
          prompt: {
            id: `gp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'request',
            fromId: clientId,
            fromName: verifiedUsername,
            gangName,
            teamId,
          },
        });
        return;
      }

      if (type === 'gang:invite') {
        const sender = currentRoom.players.get(clientId);
        const targetId = sanitizeText(msg.targetPlayerId, 64, '');
        const target = currentRoom.players.get(targetId);
        const targetSock = currentRoom.sockets.get(targetId);
        if (!sender || !target || !targetSock || target.id === clientId || !sender.isBoss || !sender.basePos) {
          sendJson(ws, { type: 'gang:notice', message: '❌ يجب أن تمتلك مقراً وتكون قائداً لدعوة اللاعبين' });
          return;
        }
        const teamId = sender.teamId || `team-${clientId}`;
        const gangName = sender.gangName || `فريق ${verifiedUsername}`;
        sendJson(targetSock, {
          type: 'gang:prompt',
          prompt: {
            id: `gp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'invite',
            fromId: clientId,
            fromName: verifiedUsername,
            gangName,
            teamId,
          },
        });
        return;
      }

      if (type === 'gang:respond') {
        const kind = msg.kind === 'invite' ? 'invite' : 'request';
        const fromId = sanitizeText(msg.fromId, 64, '');
        const accept = Boolean(msg.accept);
        const fromPlayer = currentRoom.players.get(fromId);
        const fromSock = currentRoom.sockets.get(fromId);
        const responder = currentRoom.players.get(clientId);
        if (!responder || !fromPlayer || !fromSock) return;

        if (!accept) {
          sendJson(fromSock, { type: 'gang:notice', message: `❌ رفض ${verifiedUsername} طلب الانضمام` });
          return;
        }

        const boss = kind === 'request' ? responder : fromPlayer;
        const member = kind === 'request' ? fromPlayer : responder;
        const memberSock = kind === 'request' ? fromSock : ws;
        const bossSock = kind === 'request' ? ws : fromSock;
        if (!boss.isBoss || !boss.basePos) return;

        const teamId = boss.teamId || `team-${boss.id}`;
        const gangName = boss.gangName || `فريق ${boss.name}`;
        const col = boss.gangCol || '#2ecc71';
        boss.teamId = teamId;
        boss.bossId = boss.id;
        boss.bossName = boss.name;
        boss.gangName = gangName;
        boss.gangCol = col;

        member.isBoss = false;
        member.teamId = teamId;
        member.bossId = boss.id;
        member.bossName = boss.name;
        member.gangName = gangName;
        member.gangCol = col;

        if (member.kidnappedBy && member.kidnappedBy.bossId === boss.id) {
          member.kidnappedBy = null;
          sendJson(memberSock, { type: 'kidnap:state', kidnappedBy: null });
        }

        sendJson(memberSock, {
          type: 'gang:membership',
          team: {
            teamId,
            bossId: boss.id,
            bossName: boss.name,
            gangName,
            col,
            basePos: boss.basePos || null,
          },
        });
        sendJson(bossSock, {
          type: 'gang:notice',
          message: `✅ انضم ${member.name} إلى تيمك / عصابتك!`,
        });
        broadcastRoom(currentRoom, { type: 'player:state', player: boss });
        broadcastRoom(currentRoom, { type: 'player:state', player: member });
        return;
      }

      if (type === 'gang:leave') {
        const sender = currentRoom.players.get(clientId);
        if (!sender) return;
        sender.teamId = undefined;
        sender.bossId = undefined;
        sender.bossName = undefined;
        sender.gangName = undefined;
        sender.gangCol = undefined;
        sender.isBoss = false;
        sendJson(ws, { type: 'gang:membership', team: null });
        broadcastRoom(currentRoom, { type: 'player:state', player: sender });
        return;
      }

      if (type === 'chat:send') {
        const sender = currentRoom.players.get(clientId);
        const text = sanitizeText(msg.text, 160, '');
        if (!sender || !text) return;
        const chatMsg: ChatMessage = {
          id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          senderId: clientId,
          senderName: sender.name,
          text,
          at: new Date().toISOString(),
        };
        currentRoom.chat.push(chatMsg);
        if (currentRoom.chat.length > 30) currentRoom.chat.shift();
        broadcastRoom(currentRoom, { type: 'chat:msg', message: chatMsg });
        return;
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });

    const hb = setInterval(() => {
      if (!isAlive) {
        clearInterval(hb);
        ws.terminate();
        return;
      }
      isAlive = false;
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    }, 25000);

    ws.on('close', () => clearInterval(hb));
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Last Survivors server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
