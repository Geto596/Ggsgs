import type {
  AuthUser,
  ChatMessage,
  GangJoinPrompt,
  KidnapInfo,
  MpStatus,
  MultiplayerRoomInfo,
  NpcNetItem,
  RemotePlayer,
  SurvivorRecord,
  WorldEventPayload,
  WorldSyncSnapshot,
  ZombieNetItem,
} from '../game/types';

const LOCAL_HISTORY_KEY = 'zs_history';

// Auth token kept strictly in JS memory (never localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function clearAuthToken(): void {
  memoryAuthToken = null;
}

export async function registerAccount(
  username: string,
  password: string
): Promise<{ user?: AuthUser; error?: string }> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
    if (!res.ok || !data.token || !data.user) {
      return { error: data.error || 'تعذر إنشاء الحساب' };
    }
    memoryAuthToken = data.token;
    return { user: data.user };
  } catch {
    return { error: 'تعذر الاتصال بالسيرفر' };
  }
}

export async function loginAccount(
  username: string,
  password: string
): Promise<{ user?: AuthUser; error?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
    if (!res.ok || !data.token || !data.user) {
      return { error: data.error || 'بيانات الدخول غير صحيحة' };
    }
    memoryAuthToken = data.token;
    return { user: data.user };
  } catch {
    return { error: 'تعذر الاتصال بالسيرفر' };
  }
}

export async function createRoomApi(
  name: string,
  difficulty: string,
  isPublic: boolean
): Promise<{ room?: MultiplayerRoomInfo; error?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (memoryAuthToken) headers.Authorization = `Bearer ${memoryAuthToken}`;
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name, difficulty, isPublic }),
    });
    const data = (await res.json()) as { room?: MultiplayerRoomInfo; error?: string };
    if (!res.ok || !data.room) {
      return { error: data.error || 'تعذر إنشاء الروم' };
    }
    return { room: data.room };
  } catch {
    return { error: 'تعذر الاتصال بالسيرفر' };
  }
}

export async function resolveRoomByCode(
  code: string
): Promise<{ room?: MultiplayerRoomInfo; error?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (memoryAuthToken) headers.Authorization = `Bearer ${memoryAuthToken}`;
    const res = await fetch('/api/rooms/resolve', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code }),
    });
    const data = (await res.json()) as { room?: MultiplayerRoomInfo; error?: string };
    if (!res.ok || !data.room) {
      return { error: data.error || 'كود الدعوة غير صحيح' };
    }
    return { room: data.room };
  } catch {
    return { error: 'تعذر الاتصال بالسيرفر' };
  }
}

export function loadLocalHistory(): SurvivorRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SurvivorRecord[];
  } catch {
    return [];
  }
}

export function mergeHistory(local: SurvivorRecord[], remote: SurvivorRecord[]): SurvivorRecord[] {
  const map = new Map<string, SurvivorRecord>();
  for (const r of local) {
    if (r && r.id) map.set(r.id, r);
  }
  for (const r of remote) {
    if (r && r.id) map.set(r.id, r);
  }
  const merged = Array.from(map.values());
  merged.sort((a, b) => b.timeSec - a.timeSec || b.kills - a.kills);
  return merged.slice(0, 50);
}

export function saveLocalHistory(rec: SurvivorRecord): SurvivorRecord[] {
  const cur = loadLocalHistory();
  const next = mergeHistory(cur, [rec]);
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearLocalHistory(): void {
  try {
    localStorage.removeItem(LOCAL_HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export async function fetchServerHistory(): Promise<SurvivorRecord[]> {
  try {
    const res = await fetch('/api/history');
    if (!res.ok) return [];
    const data = (await res.json()) as { records?: SurvivorRecord[] };
    return Array.isArray(data.records) ? data.records : [];
  } catch {
    return [];
  }
}

export async function postServerHistory(rec: SurvivorRecord): Promise<SurvivorRecord[] | null> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (memoryAuthToken) headers.Authorization = `Bearer ${memoryAuthToken}`;
    const res = await fetch('/api/history', {
      method: 'POST',
      headers,
      body: JSON.stringify(rec),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { records?: SurvivorRecord[] };
    return Array.isArray(data.records) ? data.records : null;
  } catch {
    return null;
  }
}

export async function fetchRooms(): Promise<MultiplayerRoomInfo[]> {
  try {
    const res = await fetch('/api/rooms');
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms?: MultiplayerRoomInfo[] };
    return Array.isArray(data.rooms) ? data.rooms : [];
  } catch {
    return [];
  }
}

export type LocalPlayerNetSnapshot = Omit<RemotePlayer, 'id' | 'updatedAt'>;

export interface MultiplayerSnapshot {
  status: MpStatus;
  roomId: string | null;
  roomCode: string | null;
  roomName: string | null;
  isPublic: boolean;
  playerId: string | null;
  hostId: string | null;
  worldSeed: number | null;
  pendingPrompt: GangJoinPrompt | null;
  players: RemotePlayer[];
  chat: ChatMessage[];
  error: string | null;
}

export interface JoinRoomParams {
  roomId?: string;
  code?: string;
  roomName?: string;
  difficulty: string;
  isPublic?: boolean;
  create?: boolean;
}

export interface GangMembershipInfo {
  teamId: string;
  bossId: string;
  bossName: string;
  gangName: string;
  col?: string;
  basePos?: { x: number; y: number } | null;
}

export interface MultiplayerCallbacks {
  onSnapshot: (snap: MultiplayerSnapshot) => void;
  onRemotePlayersSync: (players: RemotePlayer[]) => void;
  onRemotePlayerUpsert: (player: RemotePlayer) => void;
  onRemotePlayerRemove: (id: string) => void;
  onRemoteShot: (shot: { x: number; y: number; ang: number; speed: number }) => void;
  onDamaged: (dmg: number, attackerName: string) => void;
  onHistoryUpdated: (records: SurvivorRecord[]) => void;
  onRoomJoinedWorld?: (info: {
    isHost: boolean;
    playerId: string;
    worldSeed: number;
    snapshot: WorldSyncSnapshot;
  }) => void;
  onHostChanged?: (isHost: boolean) => void;
  onWorldEvent?: (ev: WorldEventPayload) => void;
  onZombiesSync?: (zombies: ZombieNetItem[], worldTimeSec?: number) => void;
  onNpcsSync?: (npcs: NpcNetItem[], deadNpcs: number[]) => void;
  onGangMembership?: (team: GangMembershipInfo | null) => void;
  onKidnapState?: (kidnappedBy: KidnapInfo | null) => void;
  onToast?: (msg: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private cb: MultiplayerCallbacks;
  private status: MpStatus = 'offline';
  private roomId: string | null = null;
  private roomCode: string | null = null;
  private roomName: string | null = null;
  private isPublic = true;
  private playerId: string | null = null;
  private hostId: string | null = null;
  private worldSeed: number | null = null;
  private pendingPrompt: GangJoinPrompt | null = null;
  private players: Map<string, RemotePlayer> = new Map();
  private chat: ChatMessage[] = [];
  private error: string | null = null;
  private desiredJoin: {
    params: JoinRoomParams;
    getPlayer: () => LocalPlayerNetSnapshot;
  } | null = null;
  private manualLeave = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private retryCount = 0;

  constructor(cb: MultiplayerCallbacks) {
    this.cb = cb;
  }

  private emit(): void {
    this.cb.onSnapshot({
      status: this.status,
      roomId: this.roomId,
      roomCode: this.roomCode,
      roomName: this.roomName,
      isPublic: this.isPublic,
      playerId: this.playerId,
      hostId: this.hostId,
      worldSeed: this.worldSeed,
      pendingPrompt: this.pendingPrompt,
      players: Array.from(this.players.values()),
      chat: [...this.chat],
      error: this.error,
    });
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public connectAndJoin(
    params: JoinRoomParams,
    getPlayer: () => LocalPlayerNetSnapshot
  ): void {
    if (!memoryAuthToken) {
      this.status = 'error';
      this.error = 'يجب تسجيل الدخول أولاً';
      this.cb.onToast?.('❌ يجب تسجيل الدخول أولاً للانضمام للأونلاين');
      this.emit();
      return;
    }
    this.manualLeave = false;
    this.error = null;
    this.desiredJoin = { params, getPlayer };
    this.retryCount = 0;
    this.openSocket();
  }

  private openSocket(): void {
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    this.status = 'connecting';
    this.emit();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    let sock: WebSocket;
    try {
      sock = new WebSocket(url);
    } catch {
      this.status = 'error';
      this.error = 'تعذر الاتصال بخادم اللعب الجماعي';
      this.emit();
      return;
    }
    this.ws = sock;

    sock.onopen = () => {
      this.retryCount = 0;
      this.error = null;
      if (this.desiredJoin) {
        const snap = this.desiredJoin.getPlayer();
        const jp = this.desiredJoin.params;
        this.sendRaw({
          type: 'room:join',
          token: memoryAuthToken,
          roomId: jp.roomId,
          code: jp.code,
          roomName: jp.roomName,
          difficulty: jp.difficulty,
          isPublic: jp.isPublic,
          create: jp.create,
          player: snap,
        });
      }
      this.pingTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.sendRaw({ type: 'ping' });
        }
      }, 20000);
    };

    sock.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'room:error') {
        this.status = 'error';
        this.error = typeof msg.message === 'string' ? msg.message : 'تعذر دخول الغرفة';
        this.desiredJoin = null;
        this.cb.onToast?.(`❌ ${this.error}`);
        this.emit();
        return;
      }

      if (type === 'room:joined') {
        this.status = 'connected';
        this.roomId = String(msg.roomId || 'public-1');
        this.roomCode = String(msg.roomCode || this.roomId);
        this.roomName = String(msg.roomName || this.roomId);
        this.isPublic = Boolean(msg.isPublic);
        this.playerId = String(msg.playerId || '');
        this.hostId = typeof msg.hostId === 'string' ? msg.hostId : null;
        this.worldSeed = typeof msg.worldSeed === 'number' ? msg.worldSeed : null;
        this.pendingPrompt = null;
        if (this.desiredJoin) {
          this.desiredJoin.params.roomId = this.roomId;
          this.desiredJoin.params.code = this.roomCode;
          this.desiredJoin.params.create = false;
        }
        this.players.clear();
        const list = Array.isArray(msg.players) ? (msg.players as RemotePlayer[]) : [];
        const remotes: RemotePlayer[] = [];
        for (const rp of list) {
          if (rp && rp.id) {
            this.players.set(rp.id, rp);
            if (rp.id !== this.playerId) remotes.push(rp);
          }
        }
        this.chat = Array.isArray(msg.chat) ? (msg.chat as ChatMessage[]) : [];
        this.cb.onRemotePlayersSync(remotes);
        if (this.worldSeed !== null) {
          const snapshot: WorldSyncSnapshot = (msg.worldSnapshot as WorldSyncSnapshot | undefined) || {
            worldSeed: this.worldSeed,
            worldTimeSec: typeof msg.worldTimeSec === 'number' ? msg.worldTimeSec : 25,
            containers: [],
            doors: [],
            wins: [],
            cars: [],
            zombies: [],
            camps: [],
            bases: [],
            npcs: [],
            deadNpcs: [],
          };
          this.cb.onRoomJoinedWorld?.({
            isHost: this.hostId === this.playerId,
            playerId: this.playerId,
            worldSeed: this.worldSeed,
            snapshot,
          });
        }
        this.cb.onToast?.(`🌐 انضممت إلى: ${this.roomName} (كود: ${this.roomCode})`);
        this.emit();
        return;
      }

      if (type === 'player:joined') {
        const rp = msg.player as RemotePlayer | undefined;
        if (!rp || !rp.id) return;
        this.players.set(rp.id, rp);
        if (rp.id !== this.playerId) {
          this.cb.onRemotePlayerUpsert(rp);
          this.cb.onToast?.(`🟢 انضم اللاعب ${rp.name}`);
        }
        this.emit();
        return;
      }

      if (type === 'player:left') {
        const leftId = typeof msg.playerId === 'string' ? msg.playerId : '';
        const prevHost = this.hostId;
        if (typeof msg.hostId === 'string') this.hostId = msg.hostId;
        const prev = this.players.get(leftId);
        this.players.delete(leftId);
        if (leftId && leftId !== this.playerId) {
          this.cb.onRemotePlayerRemove(leftId);
          if (prev) this.cb.onToast?.(`🔴 غادر اللاعب ${prev.name}`);
        }
        if (prevHost !== this.hostId) {
          this.cb.onHostChanged?.(this.hostId === this.playerId);
        }
        this.emit();
        return;
      }

      if (type === 'player:state') {
        const rp = msg.player as RemotePlayer | undefined;
        if (!rp || !rp.id) return;
        this.players.set(rp.id, rp);
        if (rp.id !== this.playerId) {
          this.cb.onRemotePlayerUpsert(rp);
        }
        return;
      }

      if (type === 'player:shoot') {
        const pid = typeof msg.playerId === 'string' ? msg.playerId : '';
        if (!pid || pid === this.playerId) return;
        this.cb.onRemoteShot({
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          ang: Number(msg.ang) || 0,
          speed: Number(msg.speed) || 900,
        });
        return;
      }

      if (type === 'player:damaged') {
        const dmg = Number(msg.dmg) || 0;
        const attackerName = typeof msg.attackerName === 'string' ? msg.attackerName : 'لاعب آخر';
        if (dmg > 0) this.cb.onDamaged(dmg, attackerName);
        return;
      }

      if (type === 'world:event') {
        const event = msg.event as WorldEventPayload | undefined;
        if (event) this.cb.onWorldEvent?.(event);
        return;
      }

      if (type === 'zombies:sync') {
        const zombies = Array.isArray(msg.zombies) ? (msg.zombies as ZombieNetItem[]) : [];
        const worldTimeSec = typeof msg.worldTimeSec === 'number' ? msg.worldTimeSec : undefined;
        this.cb.onZombiesSync?.(zombies, worldTimeSec);
        return;
      }

      if (type === 'npcs:sync') {
        const npcs = Array.isArray(msg.npcs) ? (msg.npcs as NpcNetItem[]) : [];
        const deadNpcs = Array.isArray(msg.deadNpcs) ? (msg.deadNpcs as number[]) : [];
        this.cb.onNpcsSync?.(npcs, deadNpcs);
        return;
      }

      if (type === 'kidnap:state') {
        const kb = (msg.kidnappedBy as KidnapInfo | null | undefined) ?? null;
        this.cb.onKidnapState?.(kb);
        this.emit();
        return;
      }

      if (type === 'gang:prompt') {
        const prompt = msg.prompt as GangJoinPrompt | undefined;
        if (prompt && prompt.fromId) {
          this.pendingPrompt = prompt;
          this.cb.onToast?.(
            prompt.kind === 'request'
              ? `🏴 ${prompt.fromName} يطلب الانضمام إلى تيمك`
              : `📨 ${prompt.fromName} يدعوك للانضمام لعصابة ${prompt.gangName}`
          );
          this.emit();
        }
        return;
      }

      if (type === 'gang:membership') {
        const team = (msg.team as GangMembershipInfo | null | undefined) ?? null;
        this.cb.onGangMembership?.(team);
        this.emit();
        return;
      }

      if (type === 'gang:notice') {
        if (typeof msg.message === 'string' && msg.message) {
          this.cb.onToast?.(msg.message);
        }
        return;
      }

      if (type === 'chat:msg') {
        const cm = msg.message as ChatMessage | undefined;
        if (!cm || !cm.id) return;
        this.chat = [...this.chat.slice(-29), cm];
        this.emit();
        return;
      }

      if (type === 'history:updated') {
        const records = Array.isArray(msg.records) ? (msg.records as SurvivorRecord[]) : [];
        this.cb.onHistoryUpdated(records);
      }
    };

    sock.onclose = () => {
      this.clearTimers();
      this.ws = null;
      if (this.manualLeave || !this.desiredJoin) {
        this.status = 'offline';
        this.emit();
        return;
      }
      this.status = 'connecting';
      this.retryCount++;
      const delay = Math.min(8000, 1000 * Math.pow(1.6, Math.min(this.retryCount, 5)));
      this.emit();
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.manualLeave && this.desiredJoin) this.openSocket();
      }, delay);
    };

    sock.onerror = () => {
      // onclose handles reconnect
    };
  }

  private sendRaw(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public sendState(player: LocalPlayerNetSnapshot): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'player:state', player });
  }

  public sendShoot(shot: { x: number; y: number; ang: number; speed: number; dmg: number; weapon: string }): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'player:shoot', ...shot });
  }

  public sendHit(targetId: string, dmg: number): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'player:hit', targetId, dmg });
  }

  public sendWorldEvent(event: WorldEventPayload): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'world:event', event });
  }

  public sendZombiesSync(zombies: ZombieNetItem[]): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'zombies:sync', zombies });
  }

  public sendNpcsSync(npcs: NpcNetItem[], deadNpcs: number[]): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'npcs:sync', npcs, deadNpcs });
  }

  public sendKidnapAttempt(targetId: string): void {
    if (this.status !== 'connected' || !targetId) return;
    this.sendRaw({ type: 'kidnap:attempt', targetId });
  }

  public sendKidnapRelease(targetId: string, selfEscape = false): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'kidnap:release', targetId, selfEscape });
  }

  public sendGangRequest(targetBossId: string): void {
    if (this.status !== 'connected' || !targetBossId) return;
    this.sendRaw({ type: 'gang:request', targetBossId });
  }

  public sendGangInvite(targetPlayerId: string): void {
    if (this.status !== 'connected' || !targetPlayerId) return;
    this.sendRaw({ type: 'gang:invite', targetPlayerId });
  }

  public respondGangPrompt(accept: boolean): void {
    const prompt = this.pendingPrompt;
    this.pendingPrompt = null;
    if (prompt && this.status === 'connected') {
      this.sendRaw({
        type: 'gang:respond',
        kind: prompt.kind,
        fromId: prompt.fromId,
        accept,
      });
    }
    this.emit();
  }

  public leaveGang(): void {
    if (this.status !== 'connected') return;
    this.sendRaw({ type: 'gang:leave' });
  }

  public sendChat(text: string): void {
    const clean = text.trim();
    if (!clean || this.status !== 'connected') return;
    this.sendRaw({ type: 'chat:send', text: clean });
  }

  public leave(): void {
    this.manualLeave = true;
    this.desiredJoin = null;
    this.clearTimers();
    if (this.ws) {
      try {
        this.sendRaw({ type: 'room:leave' });
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.status = 'offline';
    this.roomId = null;
    this.roomCode = null;
    this.roomName = null;
    this.isPublic = true;
    this.hostId = null;
    this.worldSeed = null;
    this.pendingPrompt = null;
    this.players.clear();
    this.chat = [];
    this.error = null;
    this.cb.onRemotePlayersSync([]);
    this.emit();
  }

  public destroy(): void {
    this.leave();
  }
}
