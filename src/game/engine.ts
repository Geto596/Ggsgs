import { engUpd, initAudio, isEngActive, isMuted, setMuted, sfx, startEng, stopEng, vib } from './audio';
import {
  BKIND,
  CAR_TYPES,
  CELL,
  CNAME,
  DAY,
  DIFFICULTIES,
  GLASS,
  JOBS,
  LN,
  LOOT,
  MS,
  NPCL,
  ORDER,
  PLAYER_BASE_SPEED,
  SEAY,
  SKN,
  TAU,
  TVCH,
  WEAPONS,
  WORLD,
  ZT,
  angDiff,
  clamp,
  dist,
  pick,
  pick2,
  rnd,
  withSeededRandom,
} from './constants';
import { GameRenderer } from './renderer';
import { getConnectedGamepadSummary, pollConnectedGamepads, type PadState } from './gamepad';
import type {
  BloodStain,
  Building,
  Bullet,
  BulletOwner,
  CampNetState,
  Car,
  CarTypeId,
  CharacterConfig,
  Container,
  Corpse,
  DamageNumber,
  DialogOption,
  DialogState,
  Door,
  GameScreenState,
  GangCamp,
  GangTrainingSkill,
  GroundItem,
  HudSnapshot,
  KidnapInfo,
  NPC,
  NpcNetItem,
  Particle,
  Player,
  PlayerBaseNetState,
  Pump,
  RemoteBullet,
  RemotePlayer,
  SurvivorRecord,
  TVObj,
  ToastItem,
  TrainingModalState,
  WeaponId,
  WindowObj,
  WorldEventPayload,
  WorldSyncSnapshot,
  Zombie,
  ZombieNetItem,
  ZombieType,
} from './types';
import {
  WorldState,
  buildCompoundHQ,
  bulletBlocked,
  collide,
  createWorldState,
  findPath,
  generateWorld,
  hasClearanceLOS,
  hasLineOfSight,
  pointBlocked,
  rectDist,
  sAdd,
  sDel,
  solidFree,
} from './world';

export interface GarageModalState {
  car: Car;
  scrap: number;
  fuelCans: number;
}

export interface EngineCallbacks {
  onHud: (snap: HudSnapshot) => void;
  onToast: (t: ToastItem) => void;
  onDialog: (d: DialogState | null) => void;
  onLoot: (c: Container | null) => void;
  onGarage: (g: GarageModalState | null) => void;
  onCreator: (open: boolean) => void;
  onTraining?: (t: TrainingModalState | null) => void;
  onGameOverRecord?: (rec: SurvivorRecord) => void;
  onLocalShot?: (shot: { x: number; y: number; ang: number; speed: number; dmg: number; weapon: WeaponId }) => void;
  onRemotePlayerHit?: (targetId: string, dmg: number) => void;
  onWorldEvent?: (ev: WorldEventPayload) => void;
  onZombiesSync?: (zombies: ZombieNetItem[]) => void;
  onNpcsSync?: (npcs: NpcNetItem[], deadNpcs: number[]) => void;
  onGangRequest?: (targetBossId: string) => void;
  onGangInvite?: (targetPlayerId: string) => void;
  onGangLeave?: () => void;
  onKidnapAttempt?: (targetId: string) => void;
  onKidnapRelease?: (targetId: string, selfEscape?: boolean) => void;
}

export class GameEngine {
  public ws: WorldState = createWorldState();
  public renderer: GameRenderer = new GameRenderer();
  public charCfg: CharacterConfig = {
    name: 'ناجي',
    skin: '#e0b48a',
    hair: '#2b1d14',
    shirt: '#2f5d8a',
    hairStyle: 'short',
    outfitStyle: 'tactical',
    job: 'none',
    difficulty: 'normal',
    done: false,
  };

  public state: GameScreenState = 'menu';
  public player!: Player;
  public npcs: NPC[] = [];
  public army: NPC[] = [];
  public zombies: Zombie[] = [];
  public corpses: Corpse[] = [];
  public bullets: Bullet[] = [];
  public items: GroundItem[] = [];
  public blood: BloodStain[] = [];
  public parts: Particle[] = [];
  public dmgN: DamageNumber[] = [];
  public radios: Array<{ x: number; y: number }> = [];

  public base: GangCamp | null = null;
  public myGang: { name: string; col: string } | null = null;
  public pKid: NPC[] = [];
  public riders: NPC[] = [];
  public wasCar = false;

  public time = 25;
  public kills = 0;
  public robs = 0;
  public night = false;
  public dark = 0;
  public rain = 0;
  public shake = 0;
  public bigMap = false;
  public portrait = false;

  private nz = 1;
  private nNpc = 1;
  private spawnT = 0;
  private groanT = 2;
  private lastDay = 1;
  private wasNight = false;
  private warned: { h?: number; t?: number } = {};

  private amb: NPC[] | null = null;
  private ambCd = 20;
  private capd: { g: NPC[]; cx: number; cy: number; c: GangCamp; t?: number } | null = null;
  private bm: {
    c: GangCamp;
    done: number;
    cur: { t: string; k?: [string, string]; n?: number; base?: number; x?: number; y?: number; got?: number } | null;
    tot: number;
    ov: NPC | null;
    ovDead?: number;
  } | null = null;

  private gangRank: 'none' | 'member' | 'deputy' | 'boss' = 'none';
  private gangRep = 0;
  private gangMissionsDone = 0;
  private imprisoned = false;
  private deniedFood = false;
  private prisonCallT = 0;
  private prisonGuardDeliveredDay = 0;
  private prisonGuardVisitAt = 0;
  private prisonBossCallAt = 0;
  private huntedByCamp: GangCamp | null = null;
  private hunterGroup: NPC[] = [];
  private huntDialogAt = 0;
  private lastDailyJoinDay = 0;

  private aKnown = false;
  private aRole = false;
  private armyGo = false;
  private armyGear = false;
  private armyWarn = false;
  private waterCut = false;
  private armyTgt: GangCamp | null = null;
  private armyPick = 0;
  private armyRaidDay = 0;
  private sqW: Array<{ x: number; y: number }> = [];
  private NSQ = 10;

  private lootC: Container | null = null;
  private garageOpen: GarageModalState | null = null;
  private dialogOpen = false;
  private lastQ: NPC | null = null;
  private lastPlayerAttacker: { npc: NPC; until: number } | null = null;
  private trainingModalOpen = false;
  public remotePlayers: Map<string, RemotePlayer> = new Map();
  public remoteBullets: RemoteBullet[] = [];
  public worldSeed?: number;
  private initialWorldSnapshot: WorldSyncSnapshot | null = null;
  public isMpConnected = false;
  public isMpHost = false;
  public localPlayerId: string | null = null;
  public localTeamLeader = false;
  public remoteTeam: {
    teamId: string;
    bossId: string;
    bossName: string;
    gangName: string;
    col: string;
    basePos?: { x: number; y: number } | null;
  } | null = null;
  private zSyncAcc = 0;
  private npcSyncAcc = 0;
  private carSyncAcc = 0;
  public remoteBases: Map<string, GangCamp> = new Map();
  private deadNpcIds: Set<number> = new Set();

  // Local Split-Screen & PlayStation Gamepad state
  public splitScreen = false;
  public player2: Player | null = null;
  public charCfg2: CharacterConfig | null = null;
  public p1ControlMode: 'auto' | 'kb' | 'pad0' = 'auto';
  public connectedPads = 0;
  public p2LastPrompt = '';
  public p2Kills = 0;
  private p2Sprinting = false;
  private p2Sneaking = false;

  // Timers inside main loop for deterministic clean updates
  private npcTickAcc = 0;
  private slowTickAcc = 0;
  private hudAcc = 0;
  private toastId = 1;

  // Input state
  public keys: Record<string, boolean> = {};
  public mouse = { x: 0, y: 0, down: false, active: false };
  public sticks = {
    move: { id: null as number | null, ox: 0, oy: 0, dx: 0, dy: 0 },
    aim: { id: null as number | null, ox: 0, oy: 0, dx: 0, dy: 0 },
  };
  public SR = 55;
  public atkHeld = false;
  public sprintHeld = false;
  public sneakOn = false;
  public isTouch = false;

  // Canvas viewport dims
  public W = 1280;
  public H = 720;
  public DPR = 1;
  public zoom = 1;
  public MM = 160;

  private cb: EngineCallbacks;
  private rafId = 0;
  private lastFrame = 0;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor(cb: EngineCallbacks) {
    this.cb = cb;
    this.isTouch =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
    this.reset();
  }

  public get kE(): string {
    return this.isTouch ? 'تفتيش' : 'E';
  }
  public get kG(): string {
    return this.isTouch ? 'باب' : 'G';
  }
  public get kB(): string {
    return this.isTouch ? 'بنزين' : 'B';
  }
  public get kN(): string {
    return this.isTouch ? 'نوم' : 'N';
  }

  public attachCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    this.lastFrame = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - this.lastFrame) / 1000);
      this.lastFrame = t;
      if (this.state === 'play' && !this.portrait && !this.bigMap) {
        this.update(dt);
      }
      if (this.ctx) {
        this.renderer.draw(this.ctx, this.W, this.H, this.DPR, this.zoom, this.MM, dt, {
          ws: this.ws,
          player: this.player,
          charCfg: this.charCfg,
          npcs: this.npcs,
          army: this.army,
          zombies: this.zombies,
          corpses: this.corpses,
          bullets: this.bullets,
          items: this.items,
          blood: this.blood,
          parts: this.parts,
          dmgN: this.dmgN,
          radios: this.radios,
          base: this.base,
          myGang: this.myGang,
          capd: this.capd,
          bm: this.bm,
          aKnown: this.aKnown,
          aRole: this.aRole,
          time: this.time,
          dark: this.dark,
          rain: this.rain,
          shake: this.shake,
          bigMap: this.bigMap,
          isTouch: this.isTouch,
          state: this.state,
          portrait: this.portrait,
          sticks: this.sticks,
          SR: this.SR,
          kE: this.kE,
          remotePlayers: Array.from(this.remotePlayers.values()),
          remoteBullets: this.remoteBullets,
          remoteBases: Array.from(this.remoteBases.values()),
          localTeamId: this.getLocalTeamId(),
          splitScreen: this.splitScreen,
          player2: this.player2,
          charCfg2: this.charCfg2,
        });
      }
      this.hudAcc += dt;
      if (this.hudAcc >= 0.08) {
        this.hudAcc = 0;
        this.emitHud();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    stopEng();
  }

  public resize(): void {
    this.DPR = Math.min(window.devicePixelRatio || 1, this.isTouch ? 1.5 : 2);
    const iw = window.innerWidth;
    const ih = window.innerHeight;
    if (this.isTouch && ih > iw) {
      // Force landscape viewport on portrait mobile by swapping dims to match CSS 90deg rotation
      this.W = ih;
      this.H = iw;
    } else {
      this.W = iw;
      this.H = ih;
    }
    if (this.canvas) {
      this.canvas.width = this.W * this.DPR;
      this.canvas.height = this.H * this.DPR;
      this.canvas.style.width = `${this.W}px`;
      this.canvas.style.height = `${this.H}px`;
    }
    this.renderer.resizeDarkness(this.W, this.H);
    this.zoom = clamp(Math.min(this.W, this.H) / 520, 0.5, 1.15);
    this.MM = clamp(Math.round(Math.min(this.W, this.H) * 0.34), 115, 200);
    this.portrait = false;
  }

  public curDay(): number {
    return Math.floor(this.time / DAY) + 1;
  }

  public toast(text: string): void {
    this.cb.onToast({ id: this.toastId++, text });
  }

  private openDialog(title: string, options: DialogOption[]): void {
    this.dialogOpen = true;
    this.cb.onDialog({
      title,
      options: [
        ...options,
        {
          label: 'إغلاق',
          action: () => {},
        },
      ],
    });
  }

  public closeDialog(): void {
    this.dialogOpen = false;
    this.cb.onDialog(null);
  }

  private createInitialPlayer(x = WORLD / 2, y = WORLD / 2): Player {
    return {
      x,
      y,
      r: 14,
      ang: 0,
      hp: 100,
      maxHp: 100,
      hunger: 100,
      thirst: 100,
      st: 100,
      maxSt: 100,
      stDelay: 0,
      weapon: 'fists',
      owned: { fists: 1 },
      dur: {},
      mag: { pistol: 0, shotgun: 0, rifle: 0, smg: 0, sniper: 0 },
      ammo: { p: 0, s: 0, r: 0 },
      inv: { food: 20, water: 20, bandage: 1, medkit: 0, fuel: 0, bottle: 0, scrap: 2, lockpick: 1 },
      car: null,
      keys: {},
      bag: false,
      floor: 0,
      cs: null,
      cd: 0,
      swing: 0,
      flash: 0,
      search: null,
      hurt: 0,
      walk: 0,
      reload: 0,
      sprinting: false,
      inf: null,
      bleed: 0,
      sn: false,
      mv: false,
      wt: 0,
      cap: 30,
      fillH: 0,
      fillT: 0,
      held: 0,
      rf: false,
      sleep: null,
      kidnappedBy: null,
      sk: { str: [0, 0], fit: [0, 0], aim: [0, 0] },
    };
  }

  public enableSplitScreen(cfg2?: Partial<CharacterConfig>): void {
    this.splitScreen = true;
    this.charCfg2 = {
      name: cfg2?.name || 'لاعب 2',
      skin: cfg2?.skin || '#d9a476',
      hair: cfg2?.hair || '#1b1410',
      shirt: cfg2?.shirt || '#c2410c',
      hairStyle: cfg2?.hairStyle || 'short',
      outfitStyle: cfg2?.outfitStyle || 'tactical',
      job: cfg2?.job || this.charCfg.job || 'none',
      difficulty: this.charCfg.difficulty || 'normal',
      done: true,
    };
    const px = this.player ? this.player.x + 48 : WORLD / 2 + 48;
    const py = this.player ? this.player.y + 10 : WORLD / 2 + 10;
    this.player2 = this.createInitialPlayer(px, py);
    this.player2.owned.knife = 1;
    this.player2.dur.knife = WEAPONS.knife.dur || 60;
    this.player2.owned.pistol = 1;
    this.player2.mag.pistol = 12;
    this.player2.ammo.p = 36;
    this.player2.weapon = 'pistol';
    this.p2Kills = 0;
    this.p2LastPrompt = '';
    this.emitHud();
  }

  public disableSplitScreen(): void {
    this.splitScreen = false;
    if (this.player2?.car) {
      const car = this.player2.car;
      this.player2.car = null;
      car.sp = 0;
      this.parkCar(car);
    }
    this.player2 = null;
    this.p2LastPrompt = '';
    this.emitHud();
  }

  public setP1ControlMode(mode: 'auto' | 'kb' | 'pad0'): void {
    this.p1ControlMode = mode;
    this.emitHud();
  }

  public reset(seed?: number): void {
    stopEng();
    if (seed !== undefined) {
      this.worldSeed = seed;
    }
    const useSeed = seed !== undefined ? seed : this.worldSeed;
    this.ws = createWorldState();
    generateWorld(this.ws, useSeed);
    this.bigMap = false;

    this.player = this.createInitialPlayer(WORLD / 2, WORLD / 2);

    this.npcs = [];
    this.army = [];
    this.zombies = [];
    this.corpses = [];
    this.bullets = [];
    this.items = [];
    this.blood = [];
    this.parts = [];
    this.dmgN = [];
    this.radios = [];
    this.remoteBases.clear();
    this.deadNpcIds.clear();

    this.base = null;
    this.myGang = null;
    this.pKid = [];
    this.riders = [];
    this.wasCar = false;
    this.amb = null;
    this.ambCd = 20;
    this.capd = null;
    this.bm = null;
    this.gangRank = 'none';
    this.gangRep = 0;
    this.gangMissionsDone = 0;
    this.imprisoned = false;
    this.deniedFood = false;
    this.prisonCallT = 0;
    this.prisonGuardDeliveredDay = 0;
    this.prisonGuardVisitAt = 0;
    this.prisonBossCallAt = 0;
    this.huntedByCamp = null;
    this.hunterGroup = [];
    this.huntDialogAt = 0;
    this.lastDailyJoinDay = 0;
    this.aKnown = false;
    this.aRole = false;
    this.armyGo = false;
    this.armyGear = false;
    this.armyWarn = false;
    this.waterCut = false;
    this.armyTgt = null;
    this.armyPick = 0;
    this.armyRaidDay = 0;
    this.lootC = null;
    this.garageOpen = null;
    this.dialogOpen = false;
    this.lastQ = null;
    this.lastPlayerAttacker = null;
    this.trainingModalOpen = false;
    this.remoteBullets = [];
    this.p2Kills = 0;
    this.p2LastPrompt = '';

    this.time = 25;
    this.kills = 0;
    this.robs = 0;
    this.spawnT = 0;
    this.groanT = 2;
    this.warned = {};
    this.lastDay = 1;
    this.wasNight = false;

    this.applyChar(this.player);
    if (this.splitScreen) {
      this.enableSplitScreen(this.charCfg2 || undefined);
    } else {
      this.player2 = null;
    }

    withSeededRandom(useSeed !== undefined ? (useSeed ^ 0x9e3779b9) >>> 0 : undefined, () => {
      this.spawnNPCs();
      this.spawnBanditsAndCamps();
      this.spawnArmy();
    });

    // Start in morning with no zombies (zombies only appear at night in moderate numbers)
    this.zombies = [];

    // Ensure vehicles & NPCs don't sit in the ocean
    this.ws.carsA = this.ws.carsA.filter((c) => c.cy < SEAY - 50);
    for (const q of this.npcs) {
      if (q.y > SEAY - 50) q.y = SEAY - 80;
    }

    if (this.initialWorldSnapshot && useSeed === this.initialWorldSnapshot.worldSeed) {
      this.applyWorldSnapshot(this.initialWorldSnapshot);
    }

    this.cb.onLoot(null);
    this.cb.onGarage(null);
    this.cb.onDialog(null);
    this.cb.onTraining?.(null);
    this.emitHud();
  }

  public startNewWithCreator(): void {
    initAudio();
    if (!this.charCfg.done) {
      this.cb.onCreator(true);
      return;
    }
    this.startGame();
  }

  public confirmCreator(cfg: CharacterConfig): void {
    this.charCfg = { ...cfg, done: true };
    this.cb.onCreator(false);
    this.reset(this.worldSeed);
    this.startGame();
  }

  public startGame(): void {
    initAudio();
    if (this.state === 'over') {
      this.reset();
    }
    this.state = 'play';
    this.lastFrame = performance.now();
    this.toast('فتش البيوت والكراجات عن أكل وماء وسلاح وقطع غيار');
    this.emitHud();
  }

  public pause(): void {
    if (this.state !== 'play') return;
    this.state = 'pause';
    stopEng();
    this.emitHud();
  }

  public resume(): void {
    this.state = 'play';
    if (this.player.car && this.player.car.fuel > 0) startEng();
    this.lastFrame = performance.now();
    this.emitHud();
  }

  public toggleMute(): boolean {
    const next = !isMuted();
    setMuted(next);
    return next;
  }

  public isSoundMuted(): boolean {
    return isMuted();
  }

  private applyChar(p: Player): void {
    const j = this.charCfg.job;
    const w = (k: WeaponId) => {
      p.owned[k] = 1;
      p.dur[k] = WEAPONS[k].dur || 100;
      p.weapon = k;
    };
    if (j === 'cop') {
      p.owned.pistol = 1;
      p.mag.pistol = 12;
      p.ammo.p = 100;
      p.vest = 100;
      p.sk.aim = [2, 0];
      p.weapon = 'pistol';
      const ps = this.ws.buildings.filter((b) => b.kind === 'police');
      if (ps.length && Math.random() < 0.5) {
        const b = pick2(ps);
        for (let t = 0; t < 60; t++) {
          const x = b.x + b.w / 2 + rnd(-b.w / 4, b.w / 4);
          const y = b.y + b.h / 2 + rnd(-b.h / 4, b.h / 4);
          if (!pointBlocked(this.ws, x, y, 16) && !pointBlocked(this.ws, x + 60, y, 24)) {
            p.x = x;
            p.y = y;
            this.radios.push({ x: x + 60, y });
            break;
          }
        }
      }
    } else if (j === 'doc') {
      p.inv.medkit = 2;
      p.inv.bandage = 4;
      p.sk.fit = [2, 0];
    } else if (j === 'build') {
      w('axe');
      p.helmet = 100;
      p.sk.str = [3, 0];
    } else if (j === 'chef') {
      p.inv.food = 6;
      p.inv.water = 3;
      w('knife');
    } else if (j === 'driver') {
      p.inv.fuel = 2;
      p.inv.scrap = 3;
      p.sk.fit = [3, 0];
    } else if (j === 'soldier') {
      p.owned.rifle = 1;
      p.mag.rifle = 30;
      p.ammo.r = 999;
      p.vest = 100;
      p.helmet = 100;
      p.sk.aim = [3, 0];
      p.weapon = 'rifle';
    } else if (j === 'specops') {
      p.maxHp = 300;
      p.hp = 300;
      p.maxSt = 500;
      p.st = 500;
      p.sk.aim = [10, 0];
      p.sk.fit = [4, 0];
      p.owned.rifle = 1;
      p.mag.rifle = 30;
      p.owned.smg = 1;
      p.mag.smg = 30;
      p.owned.pistol = 1;
      p.mag.pistol = 12;
      p.ammo.r = 300;
      p.ammo.p = 240;
      p.vest = 100;
      p.helmet = 100;
      p.weapon = 'rifle';
    }
    const diffName = DIFFICULTIES[this.charCfg.difficulty || 'normal'].name;
    this.toast(`أهلاً ${this.charCfg.name} — ${JOBS[j][0]} (${diffName}) · معك 20 أكل و20 ماء وفاتح أقفال`);
    this.charCfg.done = false;
  }

  private makeZombie(type: ZombieType, x: number, y: number): Zombie {
    const T = ZT[type];
    const day = this.curDay();
    const diff = DIFFICULTIES[this.charCfg.difficulty || 'normal'];
    const hp = Math.round((T.hp + day * T.hpd) * diff.zHp);
    return {
      id: this.nz++,
      x,
      y,
      type,
      T,
      r: T.r,
      hp,
      max: hp,
      speed: rnd(T.sp[0], T.sp[1]) + (type === 'n' || type === 'cop' ? Math.min(day * 1.5, 18) : 0),
      ang: rnd(0, TAU),
      wang: rnd(0, TAU),
      wt: 0,
      idle: false,
      alert: 0,
      atk: 0,
      stuck: 0,
      detour: 0,
      dang: 0,
      hit: 0,
      kx: 0,
      ky: 0,
      ph: rnd(0, TAU),
      bite: 0,
      bq: 0,
      bt: null,
    };
  }

  private inHouse(x: number, y: number): boolean {
    return this.ws.buildings.some((b) => b.kind === 'house' && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
  }

  private spawnZombie(anywhere: boolean): void {
    const day = this.curDay();
    for (let t = 0; t < 25; t++) {
      let x = 0;
      let y = 0;
      if (anywhere) {
        x = rnd(40, WORLD - 40);
        y = rnd(40, SEAY - 60);
        if (dist(x, y, this.player.x, this.player.y) < 520) continue;
      } else {
        const a = rnd(0, TAU);
        const d = rnd(720, 1080);
        x = this.player.x + Math.cos(a) * d;
        y = this.player.y + Math.sin(a) * d;
        if (x < 40 || y < 40 || x > WORLD - 40 || y > SEAY - 60) continue;
      }
      if (pointBlocked(this.ws, x, y, 24)) continue;
      if (this.inHouse(x, y) && Math.random() < 0.85) continue;
      if (
        this.ws.camps.some((c) => Math.abs(x - c.x) < c.hw + 20 && Math.abs(y - c.y) < c.hh + 20) ||
        (this.base && Math.abs(x - this.base.x) < this.base.hw + 20 && Math.abs(y - this.base.y) < this.base.hh + 20)
      ) {
        continue;
      }
      const r = Math.random();
      let type: ZombieType = 'n';
      if (day >= 50) {
        if (r < 0.12) type = 'tank';
        else if (r < 0.30) type = 'bloat';
        else if (r < 0.58) type = 'run';
      } else if (day >= 21) {
        if (r < 0.18) type = 'bloat';
        else if (r < 0.46) type = 'run';
      } else if (day >= 11) {
        if (r < 0.32) type = 'run';
      }
      this.zombies.push(this.makeZombie(type, x, y));
      return;
    }
  }

  private makeNPCBase(x: number, y: number, col: string): NPC {
    return {
      id: this.nNpc++,
      x,
      y,
      dx: 0,
      dy: 0,
      col,
      gift: false,
      ph: Math.random() * 6,
      pause: 0,
      hp: 100,
      maxHp: 100,
      gun: false,
      ammo: 30,
      cd: 0,
      face: rnd(0, TAU),
      inside: false,
      home: null,
      tr: null,
      bag: 0,
      team: 0,
      cmd: 'follow',
      tg: null,
      look: Math.floor(Math.random() * 3),
      ox: rnd(-90, 90),
      oy: rnd(-90, 90),
    };
  }

  private spawnNPCs(): void {
    this.npcs = [];
    const n = Math.round(40 * 40 * 0.09);
    for (let i = 0; i < n; i++) {
      const v = Math.random() < 0.5;
      const line = Math.floor(rnd(1, 40)) * CELL;
      const s = Math.random() < 0.5 ? 1 : -1;
      const x = v ? line + rnd(-25, 25) : rnd(100, WORLD - 100);
      const y = v ? rnd(100, SEAY - 100) : line + rnd(-25, 25);
      if (pointBlocked(this.ws, x, y, 14)) continue;
      const q = this.makeNPCBase(x, y, pick2(['#8a4b2f', '#4b7a52', '#6b4b8a', '#a08a3a']));
      q.dx = v ? 0 : s;
      q.dy = v ? s : 0;
      q.sv = 1;
      q.role = Math.random() < 0.2 ? 'leader' : 'gather';
      q.gift = Math.random() < 0.3;
      q.gun = Math.random() < 0.38;
      q.arm = q.gun ? 'gun' : Math.random() < 0.7 ? 'melee' : null;
      q.am = q.gun ? 24 : 0;
      if (q.role === 'leader') {
        q.dx = q.dy = 0;
        q.col = '#2e4a3a';
      }
      this.npcs.push(q);
    }

    // Survivors inside some houses
    for (const b of this.ws.buildings) {
      if (b.kind !== 'house' || Math.random() > 0.22) continue;
      for (let t = 0; t < 25; t++) {
        const x = rnd(b.x + 30, b.x + b.w - 30);
        const y = rnd(b.y + 30, b.y + b.h - 30);
        if (pointBlocked(this.ws, x, y, 16)) continue;
        const q = this.makeNPCBase(x, y, pick2(['#8a4b2f', '#4b7a52', '#6b4b8a', '#a08a3a']));
        q.sv = 1;
        q.role = 'gather';
        q.gift = Math.random() < 0.6;
        q.hid = 1;
        q.arm = 'melee';
        this.npcs.push(q);
        break;
      }
    }
  }

  private mkBandit(x: number, y: number, gun: boolean): NPC {
    const q = this.makeNPCBase(x, y, '#3a2424');
    q.bandit = true;
    q.gun = gun;
    q.ammo = 60;
    q.hp = 100;
    q.maxHp = 100;
    return q;
  }

  private spawnBanditsAndCamps(): void {
    // Roaming road bandits
    const n = Math.round(40 * 40 * 0.04);
    for (let i = 0; i < n; i++) {
      const v = Math.random() < 0.5;
      const line = Math.floor(rnd(1, 40)) * CELL;
      const s = Math.random() < 0.5 ? 1 : -1;
      const x = v ? line + rnd(-25, 25) : rnd(300, WORLD - 300);
      const y = v ? rnd(300, SEAY - 300) : line + rnd(-25, 25);
      if (dist(x, y, WORLD / 2, WORLD / 2) < 700 || pointBlocked(this.ws, x, y, 14)) continue;
      const q = this.mkBandit(x, y, Math.random() < 0.25);
      q.dx = v ? 0 : s;
      q.dy = v ? s : 0;
      if (this.ws.camps.length) {
        let b = this.ws.camps[0];
        let bd = 1e9;
        for (const c of this.ws.camps) {
          const d = dist(c.x, c.y, x, y);
          if (d < bd) {
            bd = d;
            b = c;
          }
        }
        q.gc = b;
      }
      this.npcs.push(q);
    }

    // Garrison each large Gang HQ with Boss + ~30 armed defenders + food storage & patrol timer
    for (const c of this.ws.camps) {
      c.g = [];
      c.foodStock = 10;
      c.patrolCd = rnd(25, 55);
      c.patrolRun = null;
      const bs = this.mkBandit(c.x + 210, c.y + 40, true);
      bs.boss = 1;
      bs.hp = 180;
      bs.maxHp = 180;
      bs.col = '#5a1a1a';
      bs.camp = 1;
      bs.cp = c;
      bs.gc = c;
      c.g.push(bs);
      this.npcs.push(bs);

      for (let k = 0; k < 30; k++) {
        let x = c.x;
        let y = c.y;
        for (let t = 0; t < 25; t++) {
          x = c.x + rnd(-c.hw + 45, c.hw - 45);
          y = c.y + rnd(-c.hh + 45, c.hh - 45);
          if (c.prison && x > c.prison.x - 16 && x < c.prison.x + c.prison.w + 16 && y > c.prison.y - 16 && y < c.prison.y + c.prison.h + 16) continue;
          if (!pointBlocked(this.ws, x, y, 16)) break;
        }
        const q = this.mkBandit(x, y, k < 20 || Math.random() < 0.6);
        q.camp = 1;
        q.cp = c;
        q.gc = c;
        c.g.push(q);
        this.npcs.push(q);
      }

      // Place 1-2 initial kidnapped survivors inside each gang's prison cell
      if (c.prison) {
        c.prisoners = [];
        const pCount = 1 + Math.floor(Math.random() * 2);
        for (let k = 0; k < pCount; k++) {
          const px = c.prison.x + 48 + k * 42;
          const py = c.prison.y + c.prison.h * 0.52 + (k === 0 ? -12 : 14);
          const sv = this.makeNPCBase(px, py, pick2(['#8a4b2f', '#4b7a52', '#6b4b8a', '#a08a3a']));
          sv.sv = 1;
          sv.role = 'gather';
          sv.prisonerCamp = c;
          c.prisoners.push(sv);
          this.npcs.push(sv);
        }
        this.setPrisonClosed(c, true);
      }
    }
  }

  private mkSoldier(x: number, y: number, sq: number, baseId: number): NPC {
    const q = this.makeNPCBase(x, y, '#4a5a3a');
    q.army = true;
    q.gun = true;
    q.ammo = 999;
    q.hp = 110;
    q.maxHp = 110;
    q.look = 1;
    q.sq = sq;
    q.baseId = baseId;
    return q;
  }

  private spawnArmy(): void {
    this.army = [];
    this.armyGo = false;
    this.sqW = [];
    for (let s = 0; s < this.NSQ; s++) {
      this.sqW.push({ x: rnd(1000, WORLD - 1000), y: rnd(1000, SEAY - 600) });
    }

    let sqCursor = 0;
    for (const ab of this.ws.armyBases) {
      const count = ab.targetSoldiers;
      for (let i = 0; i < count; i++) {
        let sx = ab.x;
        let sy = ab.y;
        for (let tr = 0; tr < 30; tr++) {
          const tx = ab.x + rnd(-ab.hw + 40, ab.hw - 40);
          const ty = ab.y + rnd(-ab.hh + 40, ab.hh - 40);
          if (solidFree(this.ws, tx, ty, 14)) {
            sx = tx;
            sy = ty;
            break;
          }
        }
        const sq = sqCursor % this.NSQ;
        sqCursor++;
        const q = this.mkSoldier(sx, sy, sq, ab.id);
        if (i < 3) {
          q.armyPatrol = {
            originX: ab.x,
            originY: ab.y,
            tx: clamp(ab.x + rnd(-1800, 1800), 180, WORLD - 180),
            ty: clamp(ab.y + rnd(-1800, 1800), 180, SEAY - 180),
            timer: rnd(0, 6),
          };
        }
        this.army.push(q);
      }
    }
  }

  // ===== Wall-aware movement, whisker steering & A* smart navigation =====
  private moveNPC(q: NPC, mx: number, my: number, speed: number, dt: number): void {
    const l = Math.hypot(mx, my);
    if (l < 0.001) return;
    const baseA = Math.atan2(my, mx);
    let dx = Math.cos(baseA);
    let dy = Math.sin(baseA);

    if ((q.detourT || 0) > 0) {
      q.detourT = (q.detourT || 0) - dt;
      const a = q.detourA || baseA;
      dx = Math.cos(a);
      dy = Math.sin(a);
    } else {
      // Proactive local obstacle whisker steering around walls, trees, furniture, and cars
      const probe = Math.max(20, speed * dt + 14);
      if (pointBlocked(this.ws, q.x + dx * probe, q.y + dy * probe, 13)) {
        const offsets = [0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8];
        for (const off of offsets) {
          const candA = baseA + off;
          const cx = Math.cos(candA);
          const cy = Math.sin(candA);
          if (!pointBlocked(this.ws, q.x + cx * probe, q.y + cy * probe, 13)) {
            dx = cx;
            dy = cy;
            break;
          }
        }
      }
    }

    const ox = q.x;
    const oy = q.y;
    q.x += dx * speed * dt;
    q.y += dy * speed * dt;
    collide(this.ws, q, 13);

    const moved = Math.hypot(q.x - ox, q.y - oy);
    if (moved < speed * dt * 0.25) {
      q.stk = (q.stk || 0) + dt;
      if (q.stk > 0.24) {
        q.detourA = baseA + (q.id % 2 === 0 ? 1 : -1) * (Math.PI * 0.6 + rnd(-0.2, 0.2));
        q.detourT = rnd(0.4, 0.75);
        q.stk = 0;
        q.path = undefined;
      }
    } else {
      q.stk = 0;
    }
  }

  private navigateNPC(q: NPC, tx: number, ty: number, speed: number, dt: number): void {
    const d = dist(q.x, q.y, tx, ty);
    if (d < 8) return;

    // Fast direct path only if full walkable corridor is clear of walls, furniture & trees
    if (d < 240 && hasClearanceLOS(this.ws, q.x, q.y, tx, ty, 11)) {
      const a = Math.atan2(ty - q.y, tx - q.x);
      q.face = a;
      this.moveNPC(q, Math.cos(a), Math.sin(a), speed, dt);
      return;
    }

    // Recompute A* path cleanly around walls, trees, fences & compounds
    const needRepath =
      !q.path ||
      q.path.length === 0 ||
      (this.time - (q.pathAt || 0) > 0.7 + (q.id % 4) * 0.12 && dist(tx, ty, q.pathTx || 0, q.pathTy || 0) > 45);

    if (needRepath) {
      q.path = findPath(this.ws, q.x, q.y, tx, ty, 1500);
      q.pathAt = this.time;
      q.pathTx = tx;
      q.pathTy = ty;
    }

    while (q.path && q.path.length > 0 && dist(q.x, q.y, q.path[0].x, q.path[0].y) < 22) {
      q.path.shift();
    }

    const wp = q.path && q.path.length > 0 ? q.path[0] : { x: tx, y: ty };
    const a = Math.atan2(wp.y - q.y, wp.x - q.x);
    q.face = a;
    this.moveNPC(q, Math.cos(a), Math.sin(a), speed, dt);
  }

  // ===== Physical bullets (NO wall piercing!) =====
  private fireBullet(
    x: number,
    y: number,
    ang: number,
    speed: number,
    dmg: number,
    owner: BulletOwner,
    campId?: number,
    shooter?: NPC
  ): void {
    this.bullets.push({
      x: x + Math.cos(ang) * 18,
      y: y + Math.sin(ang) * 18,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      life: 0.72,
      dmg,
      owner,
      campId,
      shooter,
    });
  }

  // ===== Actions & Controls =====
  public selectWeapon(k: WeaponId): void {
    const p = this.player;
    if (!p.owned[k]) {
      this.toast(`ما عندك ${WEAPONS[k].name}`);
      return;
    }
    if (p.weapon !== k) {
      p.weapon = k;
      p.reload = 0;
    }
  }

  public cycleWeapon(dir: number): void {
    const own = ORDER.filter((k) => this.player.owned[k]);
    const i = own.indexOf(this.player.weapon);
    this.selectWeapon(own[(i + dir + own.length) % own.length]);
  }

  private rank(k: WeaponId): number {
    return ORDER.indexOf(k);
  }

  private bestWeapon(): WeaponId {
    const p = this.player;
    let best: WeaponId = 'fists';
    for (const k of ORDER) {
      if (p.owned[k]) {
        const w = WEAPONS[k];
        if (w.type === 'melee') best = k;
        else if (w.ammo && (p.mag[k as keyof Player['mag']] || 0) + (p.ammo[w.ammo] || 0) > 0) best = k;
      }
    }
    return best;
  }

  public nearCar(r = 38): Car | null {
    const p = this.player;
    for (const c of this.ws.carsA) {
      if (!c.drv && !c.remoteDrvId && !c.dead && rectDist(p.x, p.y, c) < r) return c;
    }
    return null;
  }

  public nearRemotePlayer(r = 95): RemotePlayer | null {
    const p = this.player;
    let best: RemotePlayer | null = null;
    let bd = r;
    for (const rp of this.remotePlayers.values()) {
      if (rp.hp <= 0 || rp.floor !== p.floor) continue;
      const d = dist(p.x, p.y, rp.x, rp.y);
      if (d < bd) {
        bd = d;
        best = rp;
      }
    }
    return best;
  }

  private nearDeadCar(): Car | null {
    const p = this.player;
    for (const c of this.ws.carsA) {
      if (c.dead && rectDist(p.x, p.y, c) < 48) return c;
    }
    return null;
  }

  private nearPump(x: number, y: number, r: number): Pump | null {
    for (const pm of this.ws.pumpsA) {
      if (rectDist(x, y, pm) < r) return pm;
    }
    return null;
  }

  public nearGarage(): { pad: Building; car: Car | null } | null {
    const p = this.player;
    for (const b of this.ws.buildings) {
      if (b.kind !== 'garage' || !b.pad) continue;
      const px = p.car ? p.car.cx : p.x;
      const py = p.car ? p.car.cy : p.y;
      if (rectDist(px, py, b.pad) < 95 || (px > b.x - 30 && px < b.x + b.w + 30 && py > b.y - 30 && py < b.y + b.h + 30)) {
        const car = p.car || this.nearCar(110);
        return { pad: b, car };
      }
    }
    return null;
  }

  private nearBed(): boolean {
    const p = this.player;
    if (this.imprisoned && this.capd) return true;
    for (const b of this.ws.buildings) {
      if (p.x < b.x - 50 || p.x > b.x + b.w + 50 || p.y < b.y - 50 || p.y > b.y + b.h + 50) continue;
      for (const f of p.floor ? b.fn2 : b.fn) {
        if ((f.t === 'bed' || f.t === 'sofa') && rectDist(p.x, p.y, f) < 46) return true;
      }
    }
    return false;
  }

  private nearStairs(): Building | null {
    const p = this.player;
    for (const b of this.ws.buildings) {
      if (b.st && p.x > b.x - 40 && p.x < b.x + b.w + 40 && p.y > b.y - 40 && p.y < b.y + b.h + 40 && rectDist(p.x, p.y, b.st) < 34) {
        return b;
      }
    }
    return null;
  }

  private nearTV(): TVObj | null {
    const p = this.player;
    for (const t of this.ws.tvsA) {
      if (Math.abs(t.x - p.x) < 90 && Math.abs(t.y - p.y) < 90) return t;
    }
    return null;
  }

  private nearestContainer(): Container | null {
    let best: Container | null = null;
    let bd = 34;
    for (const c of this.ws.containers) {
      if ((c.fl || 0) !== (this.player.floor || 0)) continue;
      const d = rectDist(this.player.x, this.player.y, c);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  public interact(): void {
    const p = this.player;
    if (p.sleep) {
      p.sleep = null;
      return;
    }
    if (this.garageOpen) {
      this.closeGarage();
      return;
    }
    if (p.car) {
      const g = this.nearGarage();
      if (g && g.car && p.car.sp < 35) {
        this.openGarage(g.car);
        return;
      }
      this.exitCar();
      return;
    }
    if (this.lootC) {
      this.closeLoot();
      return;
    }
    if (p.search || p.cs) return;
    const c = this.nearestContainer();
    if (!c) {
      this.nearAct();
      return;
    }
    if (c.searched) {
      if (c.loot && c.loot.length) {
        this.openLoot(c);
        return;
      }
      this.toast(`${CNAME[c.kind]} فاضية`);
      return;
    }
    p.search = { c, t: 0, dur: c.kind === 'crate' || c.kind === 'locker' ? 1.5 : 1.1 };
    sfx.search();
    this.makeNoise(p.x, p.y, 120);
  }

  public openGarage(car: Car): void {
    this.garageOpen = {
      car,
      scrap: this.player.inv.scrap,
      fuelCans: this.player.inv.fuel,
    };
    this.cb.onGarage({ ...this.garageOpen });
  }

  public closeGarage(): void {
    this.garageOpen = null;
    this.cb.onGarage(null);
  }

  public openNearGarage(): void {
    const gr = this.nearGarage();
    if (gr && gr.car) {
      this.openGarage(gr.car);
    } else {
      this.toast('أوقف سيارة على منصة الكراج الصفراء أولاً');
    }
  }

  public garageRepair(): void {
    if (!this.garageOpen) return;
    const c = this.garageOpen.car;
    const p = this.player;
    if (c.hp >= c.maxHp && c.gl >= GLASS && c.dn.length === 0) {
      this.toast('السيارة بحالة ممتازة بالفعل');
      return;
    }
    if (p.inv.scrap >= 1) {
      p.inv.scrap--;
      c.hp = c.maxHp;
      c.gl = GLASS;
      c.wh = 90;
      c.brk = 0;
      c.dn = [];
      c.fw = 0;
      c.gw = 0;
      sfx.wrench();
      this.toast('تم تصليح السيارة وزجاجها بالكامل!');
    } else if (c.hp < c.maxHp * 0.5) {
      c.hp = Math.min(c.maxHp * 0.5, c.hp + 25);
      c.gl = Math.max(c.gl, 50);
      sfx.wrench();
      this.toast('تصليح مؤقت (تحتاج قطع غيار للتصليح الكامل)');
    } else {
      this.toast('تحتاج 1 قطع غيار للتصليح الكامل — فتش الكراجات والمخازن');
    }
    this.emitCarEvent(c);
    this.openGarage(c);
  }

  public garageUpgrade(kind: 'armor' | 'turbo' | 'tank'): void {
    if (!this.garageOpen) return;
    const c = this.garageOpen.car;
    const p = this.player;
    const cost = kind === 'tank' ? 1 : 2;
    if (c.upg[kind] >= 3) {
      this.toast('هذه الترقية وصلت للحد الأقصى');
      return;
    }
    if (p.inv.scrap < cost) {
      this.toast(`تحتاج ${cost} قطع غيار لهذه الترقية`);
      return;
    }
    p.inv.scrap -= cost;
    c.upg[kind]++;
    if (kind === 'armor') {
      c.maxHp += 40;
      c.hp = Math.min(c.maxHp, c.hp + 40);
      c.ramMult += 0.2;
      this.toast(`تمت ترقية التصفيح إلى المستوى ${c.upg.armor}`);
    } else if (kind === 'turbo') {
      this.toast(`تمت ترقية المحرك التيربو إلى المستوى ${c.upg.turbo}`);
    } else {
      c.maxFuel += 30;
      c.fuel = Math.min(c.maxFuel, c.fuel + 30);
      this.toast(`تمت ترقية خزان الوقود إلى المستوى ${c.upg.tank}`);
    }
    sfx.wrench();
    this.emitCarEvent(c);
    this.openGarage(c);
  }

  public garageRefuel(): void {
    if (!this.garageOpen) return;
    const c = this.garageOpen.car;
    const p = this.player;
    if (c.fuel >= c.maxFuel) {
      this.toast('التانك ممتلئ');
      return;
    }
    if (p.inv.fuel > 0) {
      p.inv.fuel--;
      c.fuel = Math.min(c.maxFuel, c.fuel + 60);
      sfx.pump();
      this.toast('عبّيت السيارة بجركن بنزين');
    } else if (p.inv.scrap > 0) {
      p.inv.scrap--;
      c.fuel = Math.min(c.maxFuel, c.fuel + 45);
      sfx.pump();
      this.toast('استخرجت وقود من الكراج (+45)');
    } else {
      this.toast('تحتاج جركن بنزين أو قطع غيار');
    }
    this.emitCarEvent(c);
    this.openGarage(c);
  }

  public garagePaint(color: string): void {
    if (!this.garageOpen) return;
    this.garageOpen.car.color = color;
    sfx.wrench();
    this.toast('تم تغيير لون السيارة!');
    this.openGarage(this.garageOpen.car);
  }

  public toggleSiren(): void {
    const c = this.player.car;
    if (c && c.type === 'police') {
      c.siren = !c.siren;
      sfx.alarm();
      this.toast(c.siren ? 'شغّلت سرينة الشرطة' : 'طفيت سرينة الشرطة');
      this.emitCarEvent(c);
    }
  }

  private nearAct(): void {
    const p = this.player;
    if (!p.car && p.y > SEAY - 90) {
      if (p.inv.bottle > 0) {
        p.inv.bottle--;
        p.inv.water++;
        sfx.pick();
        this.toast('عبّيت قارورة ماء من البحر');
        return;
      }
      this.toast('البحر — تحتاج قارورة فاضية لتعبيها');
      return;
    }

    if (this.nearStairs()) {
      p.floor = p.floor ? 0 : 1;
      sfx.step();
      this.toast(p.floor ? 'طلعت الدور التاني — الزومبي ما يقدروش يطلعوا' : 'نزلت الدور الأرضي');
      return;
    }

    // Garage repair check on foot
    const gr = this.nearGarage();
    if (gr && gr.car) {
      this.openGarage(gr.car);
      return;
    }

    // Salvage dead wrecked car for scrap
    const deadCar = this.nearDeadCar();
    if (deadCar) {
      const idx = this.ws.carsA.indexOf(deadCar);
      if (idx >= 0) this.ws.carsA.splice(idx, 1);
      sDel(this.ws, deadCar);
      p.inv.scrap += 2;
      sfx.wrench();
      this.toast('فكّكت السيارة المحروقة وأخذت +2 قطع غيار');
      return;
    }

    // HQ gates & leader front-of-HQ conversation
    const allCamps = this.base ? [...this.ws.camps, this.base] : this.ws.camps;
    for (const c of allCamps) {
      if (!c.gs || c.down) continue;
      if (Math.abs(p.x - c.x) < 175 && Math.abs(p.y - (c.y + c.hh - 10)) < 120) {
        const hasGatePerm =
          (p.gang === c && (this.gangRank === 'deputy' || this.gangRank === 'boss')) ||
          c.owner === 'me' ||
          !!c.isPlayerBase ||
          !!c.truce;
        const mem = p.gang === c || !!c.owner || !!c.isPlayerBase || !!c.truce || (this.capd && this.capd.c === c);

        // If player is a gang leader/deputy standing in front of a rival gang HQ
        if (!c.owner && !c.isPlayerBase && p.gang !== c && this.isPlayerGangLeader()) {
          const rivalOpts: DialogOption[] = [];
          if (!c.negDone && !c.truce) {
            rivalOpts.push({
              label: '🤝 تفاوض مع العصابة (مرة واحدة)',
              action: () => this.negotiateCamp(c),
            });
          }
          rivalOpts.push({
            label: `🏴 احتلال العصابة (${this.isPlayerStrongerThanCamp(c) ? 'عصابتك أقوى — 70% نجاح' : 'عصابتك أضعف — قد يقاتلون'})`,
            action: () => this.occupyCampAsLeader(c),
          });
          if (c.gClosed) {
            rivalOpts.push({
              label: 'اطلب منهم يفتحون البوابة (20%)',
              action: () => {
                if ((c.rq || 0) > this.time) {
                  this.toast('"قلنا لك ابعد!" — جرّب بعد شوي');
                  return;
                }
                c.rq = this.time + 20;
                if (Math.random() < 0.2) {
                  c.gm = { m: 'open', u: this.time + 25 };
                  this.toast('وافقوا وفتحوا لك البوابة');
                } else {
                  this.toast('رفضوا: "ابعد عن بوابتنا!"');
                }
              },
            });
          }
          this.openDialog(`🏛️ محادثة رئيس عصابة أمام مقر ${c.name}`, rivalOpts);
          return;
        }

        if (mem) {
          if (this.imprisoned && this.capd?.c === c) {
            this.toast('🔒 البوابة مقفولة عليك — أنت محبوس لرفضك المهمة!');
            return;
          }
          if (p.gang === c && !hasGatePerm && !(this.capd && this.capd.c === c)) {
            this.toast('تحتاج صلاحيات نائب الرئيس أو الرئيس للتحكم في البوابة');
            return;
          }
          this.openDialog(`🚪 بوابة ${c.name} ${c.gClosed ? '(مقفولة)' : '(مفتوحة)'}`, [
            {
              label: c.gClosed ? 'افتح البوابة' : 'اقفل البوابة',
              action: () => {
                c.gm = { m: c.gClosed ? 'open' : 'closed', u: this.time + (c.gClosed ? 40 : 150) };
                this.toast(c.gClosed ? 'فتحت البوابة' : 'قفلت البوابة');
              },
            },
          ]);
          return;
        }
        if (c.gClosed) {
          const gateOpts: DialogOption[] = [
            {
              label: 'اطلب منهم يفتحون (20%)',
              action: () => {
                if ((c.rq || 0) > this.time) {
                  this.toast('"قلنا لك ابعد!" — جرّب بعد شوي');
                  return;
                }
                c.rq = this.time + 20;
                if (Math.random() < 0.2) {
                  c.gm = { m: 'open', u: this.time + 25 };
                  this.toast('وافقوا وفتحوا لك البوابة');
                } else {
                  this.toast('رفضوا: "ابعد عن بوابتنا!"');
                }
              },
            },
          ];
          if (!c.negDone && !c.owner && !c.isPlayerBase && p.gang !== c) {
            gateOpts.unshift({
              label: '🤝 تفاوض مع الزعيم (مرة واحدة)',
              action: () => this.negotiateCamp(c),
            });
          }
          this.openDialog(`🔒 بوابة ${c.name} مقفولة`, gateOpts);
          return;
        }
      }

      // Prison cell door interaction in any HQ
      if (c.prison && rectDist(p.x, p.y, c.prison.door) < 54) {
        if (this.imprisoned && this.capd?.c === c) {
          this.openDialog('⛓ باب الحبس مقفول عليك', [
            {
              label: 'نادِ الحارس / الزعيم',
              action: () => {
                if (this.curDay() > this.prisonGuardDeliveredDay) {
                  this.deliverPrisonRations(c);
                } else {
                  this.promptKidnapMission(c);
                }
              },
            },
            {
              label: 'ارتاح في الحبس (تخطي لليوم التالي)',
              action: () => this.sleepAct(),
            },
          ]);
          return;
        }
        const canControlCell =
          !!c.owner || !!c.isPlayerBase || (p.gang === c && (this.gangRank === 'deputy' || this.gangRank === 'boss'));
        if (canControlCell) {
          this.setPrisonClosed(c, !c.prison.closed);
          sfx.lock();
          this.toast(c.prison.closed ? 'قفلت باب الحبس' : 'فتحت باب الحبس');
          return;
        }
        if (c.prison.closed) {
          const emptyOrTruce = !!c.truce || !c.g.some((m) => m.hp > 0);
          if (p.inv.lockpick > 0) {
            this.setPrisonClosed(c, false);
            sfx.lock();
            this.toast('🔓 فتحت باب الحبس فوراً بفاتح الأقفال! تقدر تحرر المخطوفين');
          } else if (emptyOrTruce) {
            this.setPrisonClosed(c, false);
            sfx.pick();
            this.toast('🔓 فتحت باب الحبس! تقدر تحرر المخطوفين');
          } else {
            this.openDialog(`⛓ حبس ${c.name} مقفول`, [
              {
                label: 'اكسر القفل وحرر الأسرى (تنبه العصابة)',
                action: () => {
                  this.setPrisonClosed(c, false);
                  c.truce = false;
                  for (const m of c.g) {
                    if (m.hp > 0 && dist(m.x, m.y, p.x, p.y) < 550) m.mode = 'fight';
                  }
                  sfx.lock();
                  this.toast('🔓 كسرت باب الحبس! اهرب مع المخطوفين!');
                },
              },
            ]);
          }
          return;
        }
      }
    }

    // Radios
    for (const r of this.radios) {
      if (dist(r.x, r.y, p.x, p.y) < 70) {
        this.radioAct();
        return;
      }
    }

    // Bandits / Bosses / Army / Survivors / Player HQ / Gang Food Storage
    const banditNear = this.npcs.find(
      (q) => q.bandit && !q.ov && !q.inside && q.mode !== 'fight' && q.mode !== 'flee' && dist(q.x, q.y, p.x, p.y) < 75
    );
    if (banditNear) {
      this.talkBandit(banditNear);
      return;
    }

    const armyNear = this.army.find((q) => q.hp > 0 && !q.inside && dist(q.x, q.y, p.x, p.y) < 70);
    if (armyNear) {
      this.armyTalk(armyNear);
      return;
    }

    const nq = this.npcs.find((q) => !q.inside && !q.bandit && dist(q.x, q.y, p.x, p.y) < 65);
    if (nq) {
      this.talkNPC(nq);
      return;
    }

    if (p.gang && dist(p.gang.x, p.gang.y, p.x, p.y) < 120) {
      this.openGangFoodStorage(p.gang);
      return;
    }

    if (this.base && dist(this.base.x, this.base.y, p.x, p.y) < 120) {
      this.baseMenu();
      return;
    }

    if (p.kidnappedBy) {
      const kb = p.kidnappedBy;
      const prisonerOpts: DialogOption[] = [];
      if (p.inv.lockpick > 0) {
        prisonerOpts.push({
          label: `🔓 كسر قفل الحبس والهروب بفاتح الأقفال [معك ${p.inv.lockpick}]`,
          action: () => {
            if (p.inv.lockpick <= 0) return;
            p.inv.lockpick--;
            this.cb.onKidnapRelease?.(this.localPlayerId || '', true);
          },
        });
      }
      prisonerOpts.push({
        label: `🏴 اطلب الانضمام لعصابة ${kb.bossName} لتتحرر`,
        action: () => {
          this.cb.onGangRequest?.(kb.bossId);
          this.toast(`📨 أرسلت طلب انضمام إلى القائد ${kb.bossName}`);
        },
      });
      this.openDialog(`⛓ أنت أسير في حبس مقر ${kb.bossName}`, prisonerOpts);
      return;
    }

    const rpNear = this.nearRemotePlayer(90);
    if (rpNear) {
      this.openRemotePlayerDialog(rpNear);
      return;
    }

    const tv = this.nearTV();
    if (tv) {
      this.tvAct(tv);
      return;
    }

    const cr = this.nearCar();
    if (cr) {
      this.carAct(cr);
      return;
    }

    for (const o of this.ws.winsA) {
      if (rectDist(p.x, p.y, o) < 44) {
        if (o.st === 'broken') {
          o.st = 'cleared';
          if (this.isMpConnected && o.wid !== undefined) {
            this.cb.onWorldEvent?.({ kind: 'win', wid: o.wid, st: o.st });
          }
          sfx.pick();
          this.toast('شيلت القزاز — ادخل بأمان');
          return;
        }
        if (o.st === 'glass') {
          this.toast('اضرب الشباك عشان تكسره');
          return;
        }
      }
    }

    if (this.nearPump(p.x, p.y, 60)) {
      this.toast(`اركب عربيتك وقرّب من الطلمبة وبعدين اضغط ${this.kB}`);
      return;
    }

    for (const d of this.ws.doorsA) {
      if (d.st !== 'broken' && rectDist(p.x, p.y, d) < 56) {
        this.doorAct();
        return;
      }
    }

    this.toast('ما في شي تفتشه هنا');
  }

  private nearHint(): string {
    const p = this.player;
    if (p.kidnappedBy) {
      return `⛓ أنت أسير في حبس ${p.kidnappedBy.bossName} — اضغط ${this.kE} لكسر القفل أو طلب الانضمام`;
    }
    if (p.car) {
      const gr = this.nearGarage();
      if (gr && p.car.sp < 35) return `اضغط ${this.kE} لدخول الكراج (تصليح وتطوير ${p.car.typeName})`;
      const pm = this.nearPump(p.car.cx, p.car.cy, 95);
      return pm
        ? p.rf
          ? 'جاري تعبئة البنزين... وقّف مكانك'
          : `اضغط ${this.kB} لتعبئة البنزين`
        : `${p.car.typeName} — اضغط ${this.kE} للنزول`;
    }
    const rpNear = this.nearRemotePlayer(90);
    if (rpNear) {
      if (rpNear.kidnappedBy) {
        return `⛓ الأسير ${rpNear.name} — اضغط ${this.kE} لتحريره`;
      }
      if (rpNear.isBoss && !this.isTeammate(rpNear)) {
        return `👑 القائد ${rpNear.name} (${rpNear.gangName || 'عصابة'}) — اضغط ${this.kE} للكلام والانضمام لتيمه`;
      }
      return `👤 اللاعب ${rpNear.name}${rpNear.gangName ? ` [${rpNear.gangName}]` : ''} — اضغط ${this.kE} للكلام${this.base ? ' أو الخطف' : ''}`;
    }
    const gr = this.nearGarage();
    if (gr && gr.car) return `اضغط ${this.kE} لفتح ورشة الكراج (${gr.car.typeName})`;
    if (this.nearDeadCar()) return `سيارة محترقة — اضغط ${this.kE} لتفكيكها (+2 قطع غيار)`;
    if (this.nearStairs()) return `اضغط ${this.kE}: ${p.floor ? 'انزل' : 'اطلع'} الدور`;
    const cr = this.nearCar();
    if (cr) {
      return cr.hot || p.keys[cr.id]
        ? `${cr.typeName} (${cr.seats} مقاعد) — اضغط ${this.kE} للركوب`
        : p.inv.lockpick > 0
        ? `${cr.typeName} (${cr.seats} مقاعد) — اضغط ${this.kE} لفتحها بفاتح الأقفال 🔓`
        : cr.brk
        ? `${cr.typeName} — اضغط ${this.kE} لتشغيلها بالأسلاك`
        : `${cr.typeName} — اضغط ${this.kE}: دوّر على المفتاح أو اكسر الشباك`;
    }
    for (const o of this.ws.winsA) {
      if (rectDist(p.x, p.y, o) < 44) {
        if (o.st === 'glass') return 'شباك — اضرب لكسره';
        if (o.st === 'broken') return `قزاز مكسور! اضغط ${this.kE} لشيل القزاز`;
      }
    }
    for (const d of this.ws.doorsA) {
      if (rectDist(p.x, p.y, d) < 56 && d.st !== 'broken') {
        return d.st === 'locked'
          ? d.wl
            ? p.inv.lockpick > 0
              ? `اضغط ${this.kG} لفتح الباب بفاتح الأقفال 🔓`
              : 'باب مقفول — اكسره بالضرب'
            : `اضغط ${this.kG} لفتح الباب`
          : `اضغط ${this.kG} لقفل الباب`;
      }
    }
    if (this.nearPump(p.x, p.y, 60)) return 'طلمبة بنزين — اركب عربيتك وقرّب منها';
    if (this.nearBed()) return `اضغط ${this.kN} للنوم وتخطي اليوم`;
    if (this.isPlayerGangLeader()) {
      for (const c of this.ws.camps) {
        if (!c.owner && !c.isPlayerBase && p.gang !== c && !c.down && Math.abs(p.x - c.x) < 175 && Math.abs(p.y - (c.y + c.hh - 10)) < 120) {
          return `أمام مقر ${c.name} — اضغط ${this.kE} للمحادثة (تفاوض أو احتلال العصابة)`;
        }
      }
    }
    return '';
  }

  private carAct(c: Car): void {
    const p = this.player;
    if (p.keys[c.id] || c.hot) {
      this.enterCar(c);
      return;
    }
    if (p.inv.lockpick > 0) {
      p.keys[c.id] = 1;
      c.hot = 1;
      sfx.lock();
      this.toast('🔓 فتحت العربية فوراً بفاتح الأقفال!');
      this.enterCar(c);
      return;
    }
    if (c.brk) {
      p.cs = { c, part: 'hot', t: 0, dur: 3.2 };
      sfx.search();
      this.toast('بتشغّل العربية بالأسلاك... صوتها عالي');
      return;
    }
    if (!c.su) {
      p.cs = { c, part: 'u', t: 0, dur: 1.2 };
      this.toast('بتدوّر تحت العربية...');
      return;
    }
    if (!c.st) {
      p.cs = { c, part: 't', t: 0, dur: 1.5 };
      this.toast('بتفتح الشنطة...');
      return;
    }
    this.toast('مفيش مفتاح هنا — اكسر الشباك بالضرب وشغّلها بالأسلاك');
  }

  private emitCarEvent(c: Car): void {
    if (!this.isMpConnected) return;
    this.cb.onWorldEvent?.({
      kind: 'car',
      id: c.id,
      x: c.x,
      y: c.y,
      cx: c.cx,
      cy: c.cy,
      ang: c.ang,
      hp: c.hp,
      fuel: c.fuel,
      gl: c.gl,
      siren: !!c.siren,
      driverId: this.player.car === c ? this.localPlayerId : null,
    });
  }

  private enterCar(c: Car): void {
    const p = this.player;
    if (p.car || c.remoteDrvId) return;
    if (p.sleep) p.sleep = null;
    c.drv = 1;
    p.car = c;
    p.cs = null;
    p.rf = false;
    sDel(this.ws, c);
    c.cx = c.x + c.w / 2;
    c.cy = c.y + c.h / 2;
    c.sp = 0;
    p.x = c.cx;
    p.y = c.cy;
    p.sn = false;
    sfx.lock();
    if (c.fuel > 0) startEng();
    this.makeNoise(p.x, p.y, 300);
    this.emitCarEvent(c);
    this.toast(
      c.fuel > 0
        ? `ركبت ${c.typeName} (${c.seats} مقاعد) — ${this.kE} للنزول، الركض = نيترو`
        : `ركبت ${c.typeName} — مفيش بنزين! دوّر على محطة أو جركن`
    );
  }

  private parkCar(c: Car): void {
    const hz = Math.abs(Math.cos(c.ang)) > Math.abs(Math.sin(c.ang));
    const def = CAR_TYPES[c.type] || CAR_TYPES.sedan;
    c.drv = 0;
    c.w = hz ? def.w : def.h;
    c.h = hz ? def.h : def.w;
    c.ang = hz ? (Math.cos(c.ang) > 0 ? 0 : Math.PI) : Math.sin(c.ang) > 0 ? Math.PI / 2 : -Math.PI / 2;
    c.x = c.cx - c.w / 2;
    c.y = c.cy - c.h / 2;
    sAdd(this.ws, c);
  }

  private exitCar(): void {
    const p = this.player;
    const c = p.car;
    if (!c) return;
    if (c.sp > 60) {
      this.toast('وقّف الأول');
      return;
    }
    p.car = null;
    p.rf = false;
    c.sp = 0;
    c.siren = false;
    stopEng();
    this.parkCar(c);
    this.emitCarEvent(c);
    for (const sd of [1, -1]) {
      const a = c.ang + sd * (Math.PI / 2);
      const nx = c.cx + Math.cos(a) * 46;
      const ny = c.cy + Math.sin(a) * 46;
      if (!pointBlocked(this.ws, nx, ny, p.r)) {
        p.x = nx;
        p.y = ny;
        break;
      }
    }
    this.toast(`نزلت من ${c.typeName}`);
  }

  private crumple(c: Car, n = 1): void {
    for (let i = 0; i < n; i++) {
      c.dn.push({ x: rnd(18, 42), y: rnd(-15, 15), r: rnd(6, 12), a: rnd(0, TAU) });
    }
    while (c.dn.length > 18) c.dn.shift();
  }

  private driveCar(c: Car, mx: number, my: number, ml: number, dt: number): void {
    const p = this.player;
    const def = CAR_TYPES[c.type] || CAR_TYPES.sedan;
    const topSpeed = def.speed + c.upg.turbo * 30;
    const nitroSpeed = def.nitro + c.upg.turbo * 35;
    const nit = p.sprinting && p.st > 1 && c.fuel > 0;
    const maxSp = nit ? nitroSpeed : topSpeed;

    if (ml > 0.15 && c.fuel > 0) {
      const d = angDiff(Math.atan2(my, mx), c.ang);
      c.ang += clamp(d, -3.2 * dt, 3.2 * dt);
      c.sp = Math.min(c.sp + maxSp * 0.95 * dt, maxSp);
      c.sp *= 1 - Math.min(0.9, Math.abs(d) * 0.72 * dt);
    } else {
      c.sp = Math.max(0, c.sp - 160 * dt);
    }

    if (c.fuel > 0) {
      c.fuel = Math.max(0, c.fuel - dt * (0.03 + (c.sp / topSpeed) * (nit ? 0.55 : 0.35)));
      if (c.fuel <= 0) {
        stopEng();
        this.toast('البنزين خلص! دوّر على محطة بنزين أو جركن');
      } else if (c.fuel < 20 && !c.lw) {
        c.lw = 1;
        this.toast('البنزين على وشك الخلاص!');
      } else if (c.fuel >= 25) {
        c.lw = 0;
      }
      if (!isEngActive() && ml > 0.15) startEng();
    }

    const px = c.cx;
    const py = c.cy;
    c.cx += Math.cos(c.ang) * c.sp * dt;
    c.cy += Math.sin(c.ang) * c.sp * dt;
    const e = { x: c.cx, y: c.cy };
    collide(this.ws, e, 24);
    c.cx = e.x;
    c.cy = e.y;

    if (c.sp > 70 && Math.hypot(c.cx - px, c.cy - py) < c.sp * dt * 0.55) {
      const dmgScale = Math.max(0.4, 1 - c.upg.armor * 0.2);
      c.hp -= c.sp * 0.045 * dmgScale;
      this.crumple(c, c.sp > 200 ? 2 : 1);
      this.shards(c.cx - 8, c.cy - 8, 16, 16, '#c0c4c8', 8);
      this.shake = Math.max(this.shake, 8);
      sfx.hit();
      sfx.brk();
      c.sp *= 0.35;
      this.damagePlayer(3, false, 0);
      this.makeNoise(c.cx, c.cy, 500);
    }

    if (c.sp > 75) {
      for (const z of this.zombies) {
        if (z.hp > 0 && dist(z.x, z.y, c.cx, c.cy) < z.r + 26) {
          this.hurtZombie(z, c.sp * 0.45 * c.ramMult, c.ang, 260);
          z.bite = 0;
          c.sp *= 0.93;
          c.hp -= 1.0 / c.ramMult;
          sfx.hit();
          if (Math.random() < 0.25) this.crumple(c, 1);
        }
      }
    }

    if (c.hp < c.maxHp * 0.55) {
      c.sm = (c.sm || 0) - dt;
      if (c.sm <= 0) {
        c.sm = c.hp < c.maxHp * 0.25 ? 0.04 : 0.1;
        const fx = c.cx + Math.cos(c.ang) * 32;
        const fy = c.cy + Math.sin(c.ang) * 32;
        this.parts.push({
          x: fx + rnd(-5, 5),
          y: fy + rnd(-5, 5),
          vx: rnd(-15, 15),
          vy: rnd(-15, 15),
          life: 0.8,
          max: 0.8,
          col: c.hp < c.maxHp * 0.25 && Math.random() < 0.5 ? '#ff8a1f' : 'rgba(60,60,60,.75)',
          sz: rnd(3, 6),
          k: 'dot',
        });
      }
    }

    if (c.hp < c.maxHp * 0.2 && c.hp > 0) {
      if (!c.fw) {
        c.fw = 1;
        this.toast('العربية بتولع! انزل بسرعة قبل ما تنفجر');
      }
      c.hp -= dt * 0.9;
    }

    if (c.hp <= 0) {
      this.explode(c.cx, c.cy);
      this.damagePlayer(30, true, 0);
      p.car = null;
      p.rf = false;
      c.dead = 1;
      c.sp = 0;
      c.siren = false;
      stopEng();
      this.parkCar(c);
      this.emitCarEvent(c);
      this.toast('العربية انفجرت!');
      return;
    }

    p.x = c.cx;
    p.y = c.cy;
    p.ang = c.ang;
    engUpd(c.sp);
    this.carSyncAcc += dt;
    if (this.carSyncAcc >= 0.1) {
      this.carSyncAcc = 0;
      this.emitCarEvent(c);
    }
    c.nt = (c.nt || 0) - dt;
    if (c.nt <= 0) {
      c.nt = 0.35;
      this.makeNoise(c.cx, c.cy, (c.siren ? 700 : 300) + c.sp);
    }
  }

  private setDoor(d: Door, st: Door['st'], hp?: number, silentNet = false): void {
    d.st = st;
    if (hp !== undefined) d.hp = hp;
    const has = this.ws.solids.indexOf(d.s) >= 0;
    if (st === 'locked' && !has) sAdd(this.ws, d.s);
    else if (st !== 'locked' && has) sDel(this.ws, d.s);
    if (!silentNet && this.isMpConnected && d.did !== undefined) {
      this.cb.onWorldEvent?.({ kind: 'door', did: d.did, st: d.st, hp: d.hp });
    }
  }

  private shards(x: number, y: number, w: number, h: number, col: string, n: number): void {
    for (let i = 0; i < n; i++) {
      this.parts.push({
        x: x + rnd(0, w),
        y: y + rnd(0, h),
        vx: rnd(-140, 140),
        vy: rnd(-140, 140),
        life: 0.8,
        max: 0.8,
        col,
        sz: rnd(2, 4),
        k: 'dot',
      });
    }
  }

  private spurt(x: number, y: number, a: number, n: number, col: string, sp: number): void {
    for (let i = 0; i < n; i++) {
      const aa = a + rnd(-0.7, 0.7);
      const v = rnd(sp * 0.4, sp);
      this.parts.push({
        x,
        y,
        vx: Math.cos(aa) * v,
        vy: Math.sin(aa) * v,
        life: rnd(0.25, 0.5),
        max: 0.5,
        col,
        sz: rnd(2, 4),
        k: 'dot',
      });
    }
    if (this.parts.length > 300) this.parts.splice(0, this.parts.length - 300);
  }

  private addBlood(x: number, y: number, s: number): void {
    for (let i = 0; i < 3; i++) {
      this.blood.push({ x: x + rnd(-12, 12) * s, y: y + rnd(-12, 12) * s, r: rnd(5, 13) * s, rot: rnd(0, TAU) });
    }
    if (this.blood.length > 180) this.blood.splice(0, this.blood.length - 180);
  }

  private breakDoor(d: Door): void {
    this.setDoor(d, 'broken', 0);
    this.shards(d.x, d.y, d.w, d.h, '#7a4d27', 16);
    sfx.door();
    this.makeNoise(d.x, d.y, 260);
  }

  private breakWin(o: WindowObj, silentNet = false): void {
    o.st = 'broken';
    sDel(this.ws, o.s);
    this.shards(o.x, o.y, o.w, o.h, '#bfe6f0', 14);
    sfx.glass();
    this.makeNoise(o.x, o.y, 300);
    if (!silentNet && this.isMpConnected && o.wid !== undefined) {
      this.cb.onWorldEvent?.({ kind: 'win', wid: o.wid, st: o.st });
    }
  }

  public doorAct(): void {
    const p = this.player;
    let d: Door | null = null;
    let bd = 60;
    for (const q of this.ws.doorsA) {
      const e = rectDist(p.x, p.y, q);
      if (e < bd) {
        bd = e;
        d = q;
      }
    }
    if (!d) {
      this.toast('ما في باب قريب');
      return;
    }
    if (d.st === 'broken') {
      this.toast('الباب مكسور');
      return;
    }
    if (d.st === 'locked') {
      if (d.wl) {
        if (p.inv.lockpick > 0) {
          this.setDoor(d, 'open');
          d.wl = false;
          sfx.lock();
          this.toast('🔓 فتحت الباب المقفول فوراً بفاتح الأقفال!');
          return;
        }
        this.toast('الباب مقفول من زمان — اكسره بالضرب');
        return;
      }
      this.setDoor(d, 'open');
      sfx.lock();
      this.toast('فتحت الباب');
      return;
    }
    if (p.x + p.r > d.x && p.x - p.r < d.x + d.w && p.y + p.r > d.y && p.y - p.r < d.y + d.h) {
      this.toast('ابعد عن مدخل الباب');
      return;
    }
    this.setDoor(d, 'locked', 100);
    d.wl = false;
    sfx.lock();
    this.toast('قفلت الباب — الزومبي ممكن يكسروه');
  }

  public push(): void {
    const p = this.player;
    if ((p.pc || 0) > 0) return;
    p.pc = 0.8;
    p.swing = 0.2;
    sfx.push();
    let n = 0;
    for (const z of this.zombies) {
      const d = dist(p.x, p.y, z.x, z.y);
      const held = z.bite > 0 && z.bt === p;
      if (d < z.r + 46 && (held || Math.abs(angDiff(Math.atan2(z.y - p.y, z.x - p.x), p.ang)) < 1)) {
        const a = Math.atan2(z.y - p.y, z.x - p.x);
        n++;
        z.bite = 0;
        z.atk = 1.5;
        z.kx += Math.cos(a) * 480 * z.T.kb;
        z.ky += Math.sin(a) * 480 * z.T.kb;
        z.stun = 0.9;
      }
    }
    this.shake = Math.max(this.shake, n ? 4 : 1);
  }

  private explode(x: number, y: number): void {
    sfx.boom();
    this.shake = 14;
    this.makeNoise(x, y, 700);
    this.shards(x - 10, y - 10, 20, 20, '#9ab060', 24);
    if (dist(x, y, this.player.x, this.player.y) < 90) this.damagePlayer(22, true, 0);
    for (const z of this.zombies) {
      if (z.hp > 0 && dist(x, y, z.x, z.y) < 90) {
        z.hp -= 30;
        z.alert = 6;
      }
    }
  }

  public eat(): void {
    const p = this.player;
    if (this.deniedFood) {
      this.toast('🚫 ممنوع عليك الأكل اليوم لأنك رفضت المهمة — انتظر حصة الغد');
      return;
    }
    if (p.inv.food <= 0) {
      this.toast('ما عندك أكل، فتش المطابخ والسوبرماركت');
      return;
    }
    if (p.hunger >= 97) {
      this.toast('أنت شبعان');
      return;
    }
    p.inv.food--;
    p.fillH = (p.fillH || 0) + 38;
    sfx.eat();
    this.toast('أكلت — الشبع يرتفع تدريجياً');
  }

  public drink(): void {
    const p = this.player;
    if (p.inv.water <= 0) {
      this.toast('ما عندك ماء، فتش الثلاجات');
      return;
    }
    if (p.thirst >= 97) {
      this.toast('مش عطشان');
      return;
    }
    p.inv.water--;
    p.fillT = (p.fillT || 0) + 42;
    sfx.eat();
    this.toast('شربت ماء — الارتواء تدريجي');
  }

  public heal(): void {
    const p = this.player;
    if (p.hp >= p.maxHp - 1 && !p.bleed) {
      this.toast('صحتك كاملة');
      return;
    }
    if (p.inv.medkit > 0 && (p.hp < p.maxHp * 0.55 || p.inv.bandage <= 0)) {
      p.inv.medkit--;
      p.bleed = 0;
      p.hp = Math.min(p.maxHp, p.hp + Math.max(70, Math.round(p.maxHp * 0.45)));
      sfx.pick();
      this.toast('استعملت حقيبة إسعاف');
      return;
    }
    if (p.inv.bandage > 0) {
      p.inv.bandage--;
      p.bleed = 0;
      p.hp = Math.min(p.maxHp, p.hp + 30);
      sfx.pick();
      this.toast('ربطت ضماد (+30)');
      return;
    }
    this.toast('ما عندك علاج، روح الصيدلية');
  }

  public reload(): void {
    const p = this.player;
    const w = WEAPONS[p.weapon];
    if (w.type !== 'gun' || !w.ammo || !w.mag || !w.reload) {
      this.toast('هذا سلاح أبيض');
      return;
    }
    if (p.reload > 0) return;
    const magKey = p.weapon as keyof Player['mag'];
    if (p.mag[magKey] >= w.mag) {
      this.toast('المخزن مليان');
      return;
    }
    if (p.ammo[w.ammo] <= 0) {
      this.toast('ما في ذخيرة احتياط');
      return;
    }
    p.reload = w.reload;
    p.reloadMax = w.reload;
    sfx.reload();
  }

  public fuelAct(): void {
    const p = this.player;
    if (!p.car) {
      const c = this.nearCar();
      if (!c) {
        this.toast('اركب العربية أو قرّب منها عشان تعبّي');
        return;
      }
      if (p.inv.fuel <= 0) {
        this.toast('ما عندك جركن بنزين — دوّر في المخازن والمحطات');
        return;
      }
      if (c.fuel >= c.maxFuel - 3) {
        this.toast('التانك مليان');
        return;
      }
      p.inv.fuel--;
      c.fuel = Math.min(c.maxFuel, c.fuel + 60);
      sfx.pump();
      this.makeNoise(p.x, p.y, 200);
      this.toast('عبّيت العربية بجركن (+60)');
      return;
    }
    const c = p.car;
    const pm = this.nearPump(c.cx, c.cy, 95);
    if (pm) {
      if (c.fuel >= c.maxFuel - 1) {
        this.toast('التانك مليان');
        return;
      }
      if (pm.f <= 0) {
        this.toast('الطلمبة دي فاضية، جرّب غيرها');
        return;
      }
      if (c.sp > 25) {
        this.toast('وقّف العربية الأول');
        return;
      }
      if (p.rf) {
        p.rf = false;
        this.toast('وقفت التعبئة');
        return;
      }
      p.rf = true;
      this.toast('بتعبّي بنزين... ما تتحركش');
      return;
    }
    if (p.inv.fuel > 0) {
      if (c.fuel >= c.maxFuel - 3) {
        this.toast('التانك مليان');
        return;
      }
      p.inv.fuel--;
      c.fuel = Math.min(c.maxFuel, c.fuel + 60);
      sfx.pump();
      this.toast('استعملت جركن بنزين (+60)');
      return;
    }
    this.toast('مفيش طلمبة قريبة ولا جركن — دوّر على محطة بنزين');
  }

  public sleepAct(): void {
    const p = this.player;
    if (p.sleep) {
      p.sleep = null;
      this.toast('صحيت');
      return;
    }
    if (p.car) {
      this.toast('انزل من العربية الأول');
      return;
    }
    if (!this.nearBed()) {
      this.toast('لازم تكون جنب سرير أو كنبة في بيت أو مقر');
      return;
    }
    if (p.bleed) {
      this.toast('عندك نزيف — اربطه الأول');
      return;
    }
    if (p.hunger < 15 || p.thirst < 15) {
      this.toast('أنت جعان أو عطشان قوي — كل واشرب الأول');
      return;
    }
    if (!p.floor && this.zombies.some((z) => z.hp > 0 && (dist(z.x, z.y, p.x, p.y) < 260 || (z.alert > 0 && dist(z.x, z.y, p.x, p.y) < 500)))) {
      this.toast('في زومبي قريب — مش هتقدر تنام');
      return;
    }
    p.search = null;
    p.cs = null;
    p.rf = false;
    p.sleep = {
      t: 0,
      dur: 4.5,
      t0: this.time,
      tgt: (Math.floor(this.time / DAY) + 1) * DAY + DAY * 0.02,
      h0: p.hunger,
      th0: p.thirst,
    };
    sfx.lock();
    this.toast('نمت... اليوم هيعدّي');
  }

  // ===== Loot =====
  private openLoot(c: Container): void {
    this.lootC = c;
    this.cb.onLoot(c);
  }

  public closeLoot(): void {
    this.lootC = null;
    this.cb.onLoot(null);
  }

  public takeLoot(index: number): void {
    const c = this.lootC;
    if (!c || !c.loot || index < 0 || index >= c.loot.length) return;
    const k = c.loot.splice(index, 1)[0];
    const g = this.giveLoot(k);
    if (g) {
      this.toast(`أخذت: ${g}`);
      sfx.pick();
    }
    if (this.isMpConnected && c.cid !== undefined) {
      this.cb.onWorldEvent?.({
        kind: 'container',
        cid: c.cid,
        searched: c.searched,
        loot: c.loot ? [...c.loot] : [],
      });
    }
    if (!c.loot.length) {
      this.closeLoot();
    } else {
      this.cb.onLoot({ ...c, loot: [...c.loot] });
    }
  }

  public takeAllLoot(): void {
    const c = this.lootC;
    if (!c || !c.loot) return;
    while (c.loot.length) {
      const k = c.loot.shift()!;
      const g = this.giveLoot(k);
      if (g) sfx.pick();
    }
    if (this.isMpConnected && c.cid !== undefined) {
      this.cb.onWorldEvent?.({
        kind: 'container',
        cid: c.cid,
        searched: c.searched,
        loot: [],
      });
    }
    this.toast('أخذت كل الأغراض');
    this.closeLoot();
  }

  public giveLoot(k: string, target: Player = this.player): string | null {
    const p = target;
    switch (k) {
      case 'food':
        p.inv.food++;
        return 'أكل معلب';
      case 'water':
        p.inv.water++;
        return 'قارورة ماء';
      case 'bottle':
        p.inv.bottle++;
        return 'قارورة فاضية';
      case 'bandage':
        p.inv.bandage++;
        return 'ضماد';
      case 'medkit':
        p.inv.medkit++;
        return 'حقيبة إسعاف';
      case 'fuel':
        p.inv.fuel++;
        return 'جركن بنزين';
      case 'scrap':
        p.inv.scrap++;
        return 'قطع غيار سيارة';
      case 'lockpick':
        p.inv.lockpick++;
        return 'فاتح أقفال 🔓';
      case 'ammo_p': {
        const n = Math.floor(rnd(6, 13));
        p.ammo.p += n;
        return `${n} طلقات مسدس`;
      }
      case 'ammo_s': {
        const n = Math.floor(rnd(3, 7));
        p.ammo.s += n;
        return `${n} خرطوش شوزن`;
      }
      case 'ammo_r': {
        const n = Math.floor(rnd(15, 31));
        p.ammo.r += n;
        return `${n} طلقات رشاش`;
      }
      case 'bag':
        if (p.bag) {
          p.inv.food++;
          return 'أكل معلب';
        }
        p.bag = true;
        return 'شنطة ظهر (+12 سعة حمل)';
      case 'vest':
        p.vest = 100;
        return 'درع صدر (يمتص 40% من الضرر)';
      case 'helmet':
        p.helmet = 100;
        return 'خوذة (-15% ضرر)';
      case 'jacket':
        p.jacket = 100;
        return 'جاكيت سميك (-10% ضرر)';
      case 'book': {
        const s = pick2(['str', 'fit', 'aim'] as const);
        if (p === this.player) this.xp(s, 45);
        else p.sk[s][0] = Math.min(10, p.sk[s][0] + 1);
        return `كتاب قرأته (+خبرة ${SKN[s]})`;
      }
      case 'nothing':
        return null;
    }

    const wk = k as WeaponId;
    const w = WEAPONS[wk];
    if (!w) return null;
    if (w.type === 'melee') {
      const had = p.owned[wk];
      p.owned[wk] = 1;
      p.dur[wk] = w.dur || 60;
      if (this.rank(wk) > this.rank(p.weapon) && WEAPONS[p.weapon].type === 'melee') p.weapon = wk;
      return had ? `${w.name} جديد` : `سلاح جديد: ${w.name}`;
    }
    if (p.owned[wk] && w.mag && w.ammo) {
      const n = Math.ceil(w.mag / 2);
      p.ammo[w.ammo] += n;
      return `${n} ذخيرة ${w.name}`;
    }
    p.owned[wk] = 1;
    if (w.mag) p.mag[wk as keyof Player['mag']] = w.mag;
    if (this.rank(wk) > this.rank(p.weapon)) p.weapon = wk;
    return `سلاح جديد: ${w.name}`;
  }

  private xp(k: 'str' | 'fit' | 'aim', n: number): void {
    const s = this.player.sk[k];
    s[1] += n;
    if (s[0] < 10 && s[1] >= 60 * (s[0] + 1)) {
      s[1] = 0;
      s[0]++;
      this.toast(`تطورت مهارة ${SKN[k]} ← ${s[0]}`);
    }
  }

  private makeNoise(x: number, y: number, r: number): void {
    for (const z of this.zombies) {
      if (dist(x, y, z.x, z.y) < r) z.alert = Math.max(z.alert, 6);
    }
  }

  private isGangBoss(): boolean {
    return this.gangRank === 'boss' || !!this.myGang || !!this.base;
  }

  private alertGangAgainstAttacker(attacker: NPC): void {
    if (!attacker || attacker.hp <= 0) return;
    if (!this.isGangBoss()) return;
    this.lastPlayerAttacker = { npc: attacker, until: this.time + 28 };
    let alerted = 0;
    for (const q of this.npcs) {
      if (q.hp <= 0 || q === attacker) continue;
      const isPlayerGang = !!(q.mine || q.team || (this.player.gang && q.cp === this.player.gang && !q.ov));
      if (isPlayerGang) {
        q.targetAttacker = attacker;
        q.targetAttackerUntil = this.time + 28;
        q.pause = 0;
        if (q.bandit && q.cp === this.player.gang) q.mode = 'fight';
        alerted++;
      }
    }
    if (alerted > 0 && attacker.mode !== 'fight') {
      attacker.mode = 'fight';
    }
  }

  private damagePlayer(a: number, big: boolean, zm: number, attacker?: NPC | null): void {
    const p = this.player;
    const diff = DIFFICULTIES[this.charCfg.difficulty || 'normal'];
    if (zm) a *= diff.zDmg;
    if (p.car) a *= 0.35;
    const red = ((p.vest || 0) > 0 ? 0.4 : 0) + ((p.helmet || 0) > 0 ? 0.15 : 0) + ((p.jacket || 0) > 0 ? 0.1 : 0);
    if (red > 0) {
      a *= 1 - red;
      for (const k of ['vest', 'helmet', 'jacket'] as const) {
        if ((p[k] || 0) > 0) p[k] = Math.max(0, (p[k] || 0) - a * 0.6);
      }
    }
    p.hp -= a;
    p.hurt = 0.4;
    if (attacker && attacker.hp > 0) {
      this.alertGangAgainstAttacker(attacker);
    }
    if (zm) {
      const r = Math.random();
      if (p.inf == null && r < 0.05 * diff.bite) {
        p.inf = this.time;
        this.toast('عضّك زومبي! أصبت بعدوى — تتحول بعد 3 أيام');
      } else if (!p.bleed && r < 0.45) {
        p.bleed = 1;
        this.toast('جرح ينزف — استعمل ضماد');
      }
    }
    this.shake = Math.max(this.shake, big ? 10 : 5);
    this.addBlood(p.x, p.y, 0.5);
    sfx.hurt();
    vib(big ? 90 : 40);
    if (p.search) {
      p.search = null;
      this.toast('انقطع التفتيش!');
    }
    if (p.sleep) {
      p.sleep = null;
      this.toast('صحيت مفزوع!');
    }
  }

  private hurtZombie(z: Zombie, dmg: number, a: number, kb: number, fromNet = false): void {
    if (this.isMpConnected && !this.isMpHost && !fromNet) {
      z.hp = Math.max(1, z.hp - dmg);
      this.cb.onWorldEvent?.({ kind: 'zombie_hit', zid: z.id, dmg: Math.round(dmg), ang: a, kb });
    } else {
      z.hp -= dmg;
    }
    z.hit = 0.12;
    z.kx += Math.cos(a) * kb * z.T.kb;
    z.ky += Math.sin(a) * kb * z.T.kb;
    z.alert = 6;
    this.dmgN.push({ x: z.x, y: z.y - 14, v: Math.round(dmg), t: 0.7 });
    this.spurt(z.x, z.y, a, 5, '#8d1410', 160);
    if (Math.random() < 0.5) this.addBlood(z.x, z.y, 0.6);
  }

  private hurtNPC(q: NPC, dmg: number, a: number, byPlayer = true, fromNet = false): void {
    if (q.tacticalRole === 'guard') dmg *= 0.5;
    if (q.training?.endurance) {
      dmg *= Math.max(0.55, 1 - q.training.endurance * 0.06);
    }
    if (this.isMpConnected && !this.isMpHost && !fromNet) {
      q.hp = Math.max(1, q.hp - dmg);
      this.cb.onWorldEvent?.({ kind: 'npc_hit', nid: q.id, isArmy: !!q.army, dmg: Math.round(dmg), ang: a });
      this.dmgN.push({ x: q.x, y: q.y - 14, v: Math.round(dmg), t: 0.7, col: '#ff8787' });
      this.spurt(q.x, q.y, a, 5, '#8d1410', 160);
      return;
    }
    q.hp -= dmg;
    const nx = q.x + Math.cos(a) * 10;
    const ny = q.y + Math.sin(a) * 10;
    if (!pointBlocked(this.ws, nx, ny, 13)) {
      q.x = nx;
      q.y = ny;
    }
    this.dmgN.push({ x: q.x, y: q.y - 14, v: Math.round(dmg), t: 0.7, col: '#ff8787' });
    this.spurt(q.x, q.y, a, 5, '#8d1410', 160);

    if (byPlayer) {
      if (q.bandit) {
        q.mode = 'fight';
        if (q.cp) {
          q.cp.truce = false;
          for (const m of q.cp.g) {
            if (m.hp > 0 && dist(m.x, m.y, q.x, q.y) < 600) m.mode = 'fight';
          }
        }
      } else if (q.army) {
        q.hunt = this.time + 20;
      } else {
        q.mode = 'flee';
        q.fl = 8;
      }
    }

    if (q.hp <= 0) {
      this.killNPC(q);
    }
  }

  private killNPC(q: NPC): void {
    q.hp = 0;
    this.deadNpcIds.add(q.id);
    const i = this.npcs.indexOf(q);
    if (i >= 0) this.npcs.splice(i, 1);
    const ai = this.army.indexOf(q);
    if (ai >= 0) this.army.splice(ai, 1);
    if (q.cp) q.cp.g = q.cp.g.filter((z) => z !== q);

    this.addBlood(q.x, q.y, 1);
    if (q.mine || q.team) this.toast('☠ مات أحد أفراد فريقك!');
    if (!q.army && Math.random() < 0.55) {
      this.items.push({ x: q.x, y: q.y, k: pick2(['food', 'water', 'ammo_p', 'bandage']) });
    }
    if (q.gun && Math.random() < 0.35) {
      this.items.push({ x: q.x + 12, y: q.y, k: 'pistol' });
    }
  }

  private attack(): void {
    const p = this.player;
    const k = p.weapon;
    const w = WEAPONS[k];
    if (w.type === 'melee') {
      const range = w.range || 45;
      const arc = w.arc || 1.2;
      const kb = w.kb || 90;
      p.cd = w.cd;
      p.swing = 0.2;
      let hit = false;
      sfx.swing();

      for (const z of this.zombies) {
        const d = dist(p.x, p.y, z.x, z.y);
        if (d < range + z.r) {
          const a = Math.atan2(z.y - p.y, z.x - p.x);
          if (Math.abs(angDiff(a, p.ang)) < arc / 2 + (d < z.r + p.r + 8 ? 0.7 : 0) && hasLineOfSight(this.ws, p.x, p.y, z.x, z.y)) {
            this.hurtZombie(z, w.dmg * (1 + 0.06 * p.sk.str[0]) * rnd(0.9, 1.15), a, kb);
            hit = true;
          }
        }
      }
      for (const q of this.npcs) {
        if (q.inside || q.hp <= 0) continue;
        const d = dist(p.x, p.y, q.x, q.y);
        const a = Math.atan2(q.y - p.y, q.x - p.x);
        if (d < range + 14 && Math.abs(angDiff(a, p.ang)) < arc / 2 + 0.5 && hasLineOfSight(this.ws, p.x, p.y, q.x, q.y)) {
          this.hurtNPC(q, w.dmg * (1 + 0.06 * p.sk.str[0]), a, true);
          hit = true;
        }
      }
      for (const q of this.army) {
        if (q.inside || q.hp <= 0 || q.squad === 'me') continue;
        const d = dist(p.x, p.y, q.x, q.y);
        const a = Math.atan2(q.y - p.y, q.x - p.x);
        if (d < range + 14 && Math.abs(angDiff(a, p.ang)) < arc / 2 + 0.5 && hasLineOfSight(this.ws, p.x, p.y, q.x, q.y)) {
          this.hurtNPC(q, w.dmg * (1 + 0.06 * p.sk.str[0]), a, true);
          hit = true;
        }
      }
      for (const rp of this.remotePlayers.values()) {
        if (rp.hp <= 0 || this.isTeammate(rp)) continue;
        const d = dist(p.x, p.y, rp.x, rp.y);
        const a = Math.atan2(rp.y - p.y, rp.x - p.x);
        if (d < range + 16 && Math.abs(angDiff(a, p.ang)) < arc / 2 + 0.5 && hasLineOfSight(this.ws, p.x, p.y, rp.x, rp.y)) {
          this.cb.onRemotePlayerHit?.(rp.id, Math.round(w.dmg * (1 + 0.06 * p.sk.str[0])));
          hit = true;
        }
      }

      if (hit) {
        this.xp('str', k === 'fists' ? 1 : 2);
        sfx.hit();
        this.shake = Math.max(this.shake, 2);
        if (k !== 'fists' && p.dur[k] !== undefined) {
          p.dur[k] = (p.dur[k] || 1) - 1;
          if ((p.dur[k] || 0) <= 0) {
            p.owned[k] = 0;
            sfx.brk();
            vib(60);
            this.toast(`انكسر ${w.name}!`);
            p.weapon = this.bestWeapon();
          }
        }
      }

      for (const q of this.ws.doorsA) {
        if (q.st === 'locked' && rectDist(p.x, p.y, q) < range && Math.abs(angDiff(Math.atan2(q.y + q.h / 2 - p.y, q.x + q.w / 2 - p.x), p.ang)) < 1.3) {
          q.hp -= w.dmg * (1 + 0.06 * p.sk.str[0]);
          sfx.knock();
          this.shards(q.x, q.y, q.w, q.h, '#7a4d27', 3);
          hit = true;
          if (q.hp <= 0) this.breakDoor(q);
        }
      }

      for (const o of this.ws.winsA) {
        if (o.st === 'glass' && rectDist(p.x, p.y, o) < range && Math.abs(angDiff(Math.atan2(o.y + o.h / 2 - p.y, o.x + o.w / 2 - p.x), p.ang)) < 1.3) {
          hit = true;
          this.breakWin(o);
        }
      }

      for (const c of this.ws.carsA) {
        if (!c.drv && !c.dead && !c.brk && rectDist(p.x, p.y, c) < range && Math.abs(angDiff(Math.atan2(c.cy - p.y, c.cx - p.x), p.ang)) < 1.3) {
          c.wh -= w.dmg;
          sfx.knock();
          hit = true;
          this.shards(c.cx - 4, c.cy - 4, 8, 8, '#bfe6f0', 2);
          if (c.wh <= 0) {
            c.brk = 1;
            c.gl = Math.min(c.gl, 35);
            c.alarm = 14;
            sfx.glass();
            this.shards(c.x, c.y, c.w, c.h, '#bfe6f0', 12);
            this.toast('كسرت الشباك! الإنذار شغال — الزومبي هيجو، شغّلها بسرعة');
          }
        }
      }
      this.makeNoise(p.x, p.y, hit ? 200 : 90);
    } else if (w.ammo && w.mag && w.speed) {
      if (p.reload > 0) return;
      const magKey = k as keyof Player['mag'];
      if (p.mag[magKey] <= 0) {
        if (p.ammo[w.ammo] > 0) {
          this.reload();
          return;
        }
        p.cd = 0.45;
        sfx.empty();
        this.toast('ما في ذخيرة! بدّل سلاحك');
        return;
      }
      p.mag[magKey]--;
      p.cd = w.cd;
      p.flash = 0.07;
      (sfx[k as keyof typeof sfx] as () => void)();
      const pellets = w.pellets || 1;
      const spread = w.spread || 0.05;
      for (let i = 0; i < pellets; i++) {
        const a = p.ang + rnd(-spread, spread) * (1 - 0.06 * p.sk.aim[0]);
        const s = w.speed * rnd(0.9, 1.1);
        const bx = p.x + Math.cos(p.ang) * 24;
        const by = p.y + Math.sin(p.ang) * 24;
        const bdmg = w.dmg * rnd(0.85, 1.1);
        this.bullets.push({
          x: bx,
          y: by,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 0.65,
          dmg: bdmg,
          owner: 'player',
        });
        this.cb.onLocalShot?.({ x: bx, y: by, ang: a, speed: s, dmg: bdmg, weapon: k });
      }
      const ea = p.ang + Math.PI / 2;
      this.parts.push({
        x: p.x + Math.cos(p.ang) * 14,
        y: p.y + Math.sin(p.ang) * 14,
        vx: Math.cos(ea) * rnd(60, 110),
        vy: Math.sin(ea) * rnd(60, 110),
        life: 0.6,
        max: 0.6,
        col: '#d9b443',
        sz: 3,
        k: 'shell',
        rot: rnd(0, TAU),
      });
      this.makeNoise(p.x, p.y, w.noise || 700);
      this.shake = Math.max(this.shake, pellets > 1 ? 9 : k === 'rifle' ? 3 : 4);
      if (p.mag[magKey] === 0 && p.ammo[w.ammo] > 0) {
        setTimeout(() => {
          if (this.state === 'play' && this.player.weapon === k) this.reload();
        }, 250);
      }
    }
  }

  // ===== Dialogs & Factions =====
  private dirW(x: number, y: number): string {
    const p = this.player;
    const a = Math.atan2(y - p.y, x - p.x);
    return (
      ['شرق', 'جنوب', 'غرب', 'شمال'][((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4] +
      ' حوالي ' +
      Math.round(dist(x, y, p.x, p.y) / 100) * 100 +
      ' متر'
    );
  }

  private dirTo(kind: string, nm: string): string | null {
    const p = this.player;
    let b0: Building | null = null;
    let bd = 1e9;
    for (const b of this.ws.buildings) {
      if (b.kind === kind) {
        const d = dist(b.x, b.y, p.x, p.y);
        if (d < bd) {
          bd = d;
          b0 = b;
        }
      }
    }
    if (!b0) return null;
    return `${nm} ناحية ${this.dirW(b0.x, b0.y)}`;
  }

  private inTeam(): boolean {
    return this.npcs.some((z) => z.team);
  }

  private tmN(): number {
    return this.npcs.filter((z) => z.team).length;
  }

  private hasTeam(q: NPC): boolean {
    return q.bandit
      ? !!(q.camp || q.cp || this.npcs.some((z) => z !== q && z.bandit && !z.ov && dist(z.x, z.y, q.x, q.y) < 220))
      : q.role === 'leader' || this.npcs.some((z) => z !== q && z.sv && !z.bandit && !z.team && dist(z.x, z.y, q.x, q.y) < 160);
  }

  private joinThem(q: NPC): void {
    const p = this.player;
    const nm = q.bandit ? 'قاطع طريق' : 'ناجي';
    if (this.inTeam()) {
      this.toast('أنت عندك تيم بالفعل');
      return;
    }
    if (p.gang) {
      this.toast('أنت بالفعل في العصابة');
      return;
    }
    if (Math.random() < 0.3) {
      this.toast(`${nm}: "ما نثق فيك"`);
      return;
    }
    if (q.bandit) {
      const c =
        q.cp ||
        this.ws.camps.slice().sort((a, b) => dist(a.x, a.y, q.x, q.y) - dist(b.x, b.y, q.x, q.y))[0];
      if (!c) return;
      if (this.capd) this.leaveGang();
      p.gang = c;
      p.bad = 1;
      this.gangRank = 'member';
      this.gangRep = 0;
      this.gangMissionsDone = 0;
      this.imprisoned = false;
      this.deniedFood = false;
      this.ambCd = 1e9;
      this.bm = { c, done: 0, cur: null, tot: 99, ov: null };
      this.giveLoot('ammo_p');
      this.toast('دخلت تيمهم (العصابة) — وزّع أكل للأعضاء وكلّم الرئيس للمهام');
    } else {
      let n = 0;
      for (const z of [
        q,
        ...this.npcs.filter((z) => z !== q && z.sv && !z.bandit && !z.team && dist(z.x, z.y, q.x, q.y) < 160),
      ]) {
        if (n >= 3) break;
        z.team = 1;
        z.cmd = 'follow';
        n++;
      }
      this.toast(`دخلت تيمهم — ${n} ناجين صاروا معك`);
    }
  }

  private armMenu(q: NPC): void {
    const p = this.player;
    const o: DialogOption[] = [];
    for (const k of Object.keys(p.owned) as WeaponId[]) {
      if (p.owned[k] && k !== 'fists' && WEAPONS[k]) {
        o.push({
          label: WEAPONS[k].name,
          action: () => {
            const w = WEAPONS[k];
            p.owned[k] = 0;
            if (p.weapon === k) p.weapon = 'fists';
            q.wk = k;
            q.arm = w.type === 'gun' ? 'gun' : 'melee';
            q.gun = w.type === 'gun';
            if (w.type === 'gun' && w.ammo) {
              const n = Math.min(p.ammo[w.ammo] || 0, 24);
              p.ammo[w.ammo] -= n;
              q.am = (q.am || 0) + n;
            }
            this.toast(`أعطيته ${w.name}`);
          },
        });
      }
    }
    if ((p.ammo.p || 0) >= 6) {
      o.push({
        label: 'اعطه 6 طلقات مسدس',
        action: () => {
          p.ammo.p -= 6;
          q.am = (q.am || 0) + 6;
          q.arm = 'gun';
          q.gun = true;
          this.toast('أعطيته طلقات');
        },
      });
    }
    if (q.wk) {
      o.push({
        label: 'خذ سلاحه',
        action: () => {
          const wk = q.wk!;
          p.owned[wk] = 1;
          p.dur[wk] = p.dur[wk] || 100;
          q.wk = null;
          q.arm = 'melee';
          q.gun = false;
          this.toast('أخذت سلاحه');
        },
      });
    }
    this.openDialog(o.length ? 'سلّح فريقك — اختر' : 'ما عندك سلاح تعطيه', o);
  }

  private ensureGangMemberMeta(q: NPC): void {
    if (!q.name) {
      const names = ['طارق', 'زياد', 'كريم', 'فهد', 'عمر', 'سالم', 'باسل', 'رامي', 'مازن', 'ليث', 'وليد', 'ياسر', 'حسام', 'نادر'];
      q.name = names[q.id % names.length];
    }
    if (!q.training) {
      q.training = { aim: 0, speed: 0, endurance: 0, missionsDone: 0 };
    }
  }

  private joinGang(q: NPC): NPC {
    q.bandit = false;
    q.sv = 1;
    q.team = 1;
    q.cmd = 'follow';
    q.mine = 1;
    q.camp = 0;
    q.pause = 0;
    q.mode = null;
    q.gift = false;
    q.col = this.myGang ? this.myGang.col : '#2ecc71';
    q.arm = q.arm || 'melee';
    q.am = q.am || 0;
    q.bag = 0;
    this.ensureGangMemberMeta(q);
    if (q.cp) {
      q.cp.g = q.cp.g.filter((z) => z !== q);
      q.cp = null;
    }
    return q;
  }

  private inviteG(q: NPC): void {
    if (q.camp) {
      this.toast('"ما أترك عصابتي"');
      return;
    }
    if (Math.random() < 0.6) {
      this.joinGang(q);
      this.toast('وافق وانضم لعصابتك');
    } else {
      this.toast('رفض: "مو مهتم"');
    }
  }

  private joinOrDie(q: NPC): void {
    if (!this.myGang) {
      this.toast('لازم تأسس عصابة أول');
      return;
    }
    if (q.bandit && q.cp && q.cp.g.some((z) => z.boss && z.hp > 0)) {
      for (const z of q.cp.g) {
        z.camp = 0;
        z.pause = 0;
        z.mode = 'fight';
      }
      this.toast('رفض! العصابة كلها هجمت عليك');
      return;
    }
    if (Math.random() < (q.bandit ? 0.5 : 0.75)) {
      this.joinGang(q);
      this.toast('انضم لعصابتك خوفاً منك');
    } else {
      q.mode = 'flee';
      q.fl = 10;
      this.toast('رفض وهرب');
    }
  }

  private abduct(q: NPC): void {
    const p = this.player;
    if (!this.base) {
      this.toast('لازم يكون عندك مقر أول');
      return;
    }
    const c = this.ws.carsA.find((car) => !car.dead && dist(car.cx, car.cy, p.x, p.y) < 170);
    if (!c) {
      this.toast('تحتاج سيارة قريبة منك للخطف');
      return;
    }
    if (this.pKid.length + this.riders.length >= c.seats - 1) {
      this.toast(`السيارة ممتلئة — تتسع لـ ${c.seats} ركاب فقط`);
      return;
    }
    const i = this.npcs.indexOf(q);
    if (i >= 0) this.npcs.splice(i, 1);
    this.pKid.push(q);
    sfx.hit();
    this.toast('خطفته! وصّله لمقرك بالسيارة عشان ينضم');
  }

  private findNearestContainerForTask(x: number, y: number): Container | null {
    let best: Container | null = null;
    let bd = 1e9;
    for (const ct of this.ws.containers) {
      if (ct.fl) continue;
      const d = dist(ct.x, ct.y, x, y) + (ct.searched ? 500 : 0);
      if (d < bd) {
        bd = d;
        best = ct;
      }
    }
    return best;
  }

  private openGatherItemPicker<T extends string>(
    title: string,
    items: ReadonlyArray<readonly [T, string]>,
    onPick: (item: T, label: string) => void
  ): void {
    this.openDialog(
      title,
      items.map(([item, label]) => ({
        label,
        action: () => onPick(item, label),
      }))
    );
  }

  private dispatchPrisonerTask(
    q: NPC,
    camp: GangCamp,
    item: 'food' | 'water' | 'scrap' | 'ammo_p' | 'bandage',
    label: string
  ): void {
    const tg = this.findNearestContainerForTask(camp.x, camp.y);
    if (!tg) {
      this.toast('ما في حاويات قريبة للجمع');
      return;
    }
    q.prisonerCamp = null;
    if (camp.prisoners) camp.prisoners = camp.prisoners.filter((m) => m !== q);
    if (camp.prison) {
      this.setPrisonClosed(camp, false);
      q.x = camp.prison.x + camp.prison.w + 22;
      q.y = camp.prison.y + camp.prison.h * 0.5;
    }
    q.pause = 0;
    q.path = undefined;
    q.prisonTask = {
      camp,
      item,
      label,
      amount: item.startsWith('ammo') ? 1 : 2,
      tg,
      stage: 'go',
      timer: 0,
    };
    this.toast(`🎯 أرسلت الأسير يجمع: ${label}`);
  }

  private talkNPC(q: NPC): void {
    const p = this.player;
    this.lastQ = q;
    q.pause = 4;

    if (q.wantsToJoin) {
      this.openDialog('🙋 ناجي يطلب الانضمام لعصابتك: "سمعت عن قوتكم، تقبلني معكم؟"', [
        {
          label: '✓ اقبله في عصابتك (يتبعك)',
          action: () => {
            q.wantsToJoin = false;
            this.joinGang(q);
            q.cmd = 'follow';
            this.toast('انضم الناجي الجديد لعصابتك!');
          },
        },
        {
          label: '🛡 اقبله كحارس للمقر',
          action: () => {
            q.wantsToJoin = false;
            this.joinGang(q);
            q.cmd = 'guard';
            this.toast('انضم الناجي الجديد كحارس للمقر!');
          },
        },
        {
          label: '✗ ارفض طلبه',
          action: () => {
            q.wantsToJoin = false;
            q.mode = 'flee';
            q.fl = 10;
            this.toast('رفضت انضمامه');
          },
        },
      ]);
      return;
    }

    if (q.escapedFrom) {
      const escCamp = q.escapedFrom;
      this.openDialog(`🚨 أسير هارب من ${escCamp.name}!`, [
        {
          label: '⛓ أمسكه وأرجعه للحبس',
          action: () => {
            q.escapedFrom = null;
            q.mode = null;
            q.path = undefined;
            this.kidnapSurvivorToCamp(q, escCamp);
            this.toast('أمسكت الأسير الهارب وأرجعته للحبس!');
          },
        },
        {
          label: '🤝 اعفُ عنه وجنّده في عصابتك',
          action: () => {
            q.escapedFrom = null;
            q.mode = null;
            q.path = undefined;
            this.joinGang(q);
            this.toast('عفوت عنه وانضم لعصابتك!');
          },
        },
      ]);
      return;
    }

    if (q.prisonerCamp) {
      const camp = q.prisonerCamp;
      if (this.imprisoned && this.capd?.c === camp) {
        this.toast('أسير ناجي: "انخطفت مثلك وحبسوني هنا... لو طلعونا لمهمة ممكن نروح سوا!"');
        return;
      }
      if (camp === this.base) {
        this.openDialog('⛓ مخطوف داخل حبس مقرك:', [
          {
            label: '🎯 أرسله بمهمة جمع غرض (يجيبه ويرجع)',
            action: () =>
              this.openGatherItemPicker(
                'اختر الغرض الذي يجمعه الأسير:',
                [
                  ['food', '🥫 أكل معلب'],
                  ['water', '💧 قارورة ماء'],
                  ['scrap', '🔩 قطع غيار'],
                  ['ammo_p', '🔫 ذخيرة مسدس'],
                  ['bandage', '🩹 ضماد'],
                ] as const,
                (item, label) => this.dispatchPrisonerTask(q, camp, item, label)
              ),
          },
          {
            label: 'جنّده في عصابتك',
            action: () => {
              q.prisonerCamp = null;
              if (camp.prisoners) camp.prisoners = camp.prisoners.filter((m) => m !== q);
              this.joinGang(q);
              this.toast('انضم المخطوف لعصابتك!');
            },
          },
          {
            label: 'أطلق سراحه',
            action: () => {
              q.prisonerCamp = null;
              if (camp.prisoners) camp.prisoners = camp.prisoners.filter((m) => m !== q);
              q.mode = 'flee';
              q.fl = 15;
              this.toast('أطلقت سراح المخطوف');
            },
          },
        ]);
        return;
      }
      this.openDialog('⛓ أسير ناجي: "شكراً إنك فتحت الحبس! تأخذني معك؟"', [
        {
          label: 'تعال معي في فريقي',
          action: () => {
            q.prisonerCamp = null;
            if (camp.prisoners) camp.prisoners = camp.prisoners.filter((m) => m !== q);
            q.team = 1;
            q.cmd = 'follow';
            q.arm = q.arm || 'melee';
            this.toast('انضم الناجي المخطوف لفريقك!');
          },
        },
        {
          label: 'اهرب لحالك بأمان',
          action: () => {
            q.prisonerCamp = null;
            if (camp.prisoners) camp.prisoners = camp.prisoners.filter((m) => m !== q);
            q.mode = 'flee';
            q.fl = 15;
            this.toast('حررت الناجي وهرب بعيداً');
          },
        },
      ]);
      return;
    }

    if (q.team || q.mine) {
      const escapee = this.npcs.find((m) => m.hp > 0 && !!m.escapedFrom);
      const memberOpts: DialogOption[] = [
        {
          label: '📦 كلّفه بمهمة جمع غرض محدد (يرجع يعطيك)',
          action: () =>
            this.openGatherItemPicker(
              'اختر الغرض الذي تريد من العضو جمعه:',
              [
                ['food', '🥫 أكل معلب'],
                ['water', '💧 قارورة ماء'],
                ['scrap', '🔩 قطع غيار'],
                ['ammo_p', '🔫 ذخيرة مسدس'],
                ['ammo_r', '🔫 ذخيرة رشاش'],
                ['medkit', '🩺 حقيبة إسعاف'],
                ['bandage', '🩹 ضماد'],
                ['fuel', '⛽ جركن بنزين'],
              ] as const,
              (item, label) => {
                const tg = this.findNearestContainerForTask(q.x, q.y);
                if (!tg) {
                  this.toast('ما في حاويات متاحة');
                  return;
                }
                q.caretaker = false;
                q.chaseEscapee = null;
                q.pause = 0;
                q.path = undefined;
                q.gatherTask = {
                  item,
                  label,
                  amount: item.startsWith('ammo') ? 1 : 2,
                  tg,
                  stage: 'go',
                  timer: 0,
                };
                this.toast(`📦 كلّفت العضو يجلب لك: ${label}`);
              }
            ),
        },
        {
          label: 'تعال معي',
          action: () => {
            q.gatherTask = null;
            q.caretaker = false;
            q.chaseEscapee = null;
            q.cmd = 'follow';
            this.toast('تمام يا قائد');
          },
        },
        {
          label: 'دوّر على أغراض عشوائية',
          action: () => {
            q.gatherTask = null;
            q.caretaker = false;
            q.chaseEscapee = null;
            q.cmd = 'gather';
            q.tg = null;
            this.toast('رايح أدوّر');
          },
        },
        {
          label: 'احرس هنا',
          action: () => {
            q.gatherTask = null;
            q.chaseEscapee = null;
            q.cmd = 'guard';
            this.toast('أحرس المكان');
          },
        },
      ];
      if (this.base && q.mine) {
        memberOpts.push({
          label: q.caretaker
            ? '🥣 إلغاء حراسة وإطعام الأسرى'
            : '🥣 وظّفه لإطعام الأسرى (2 ماء + 2 أكل يومياً)',
          action: () => {
            q.caretaker = !q.caretaker;
            q.gatherTask = null;
            q.chaseEscapee = null;
            q.pause = 0;
            q.path = undefined;
            this.toast(
              q.caretaker
                ? '🥣 تم توظيفه! سيوصل يومياً 2 أكل و 2 ماء للأسرى في حبس مقرك'
                : 'تم إلغاء تكليف حارس الأسرى'
            );
          },
        });
      }
      if (escapee) {
        memberOpts.push({
          label: '🚓 أرسله لملاحقة وإرجاع الأسير الهارب',
          action: () => {
            q.chaseEscapee = escapee;
            q.gatherTask = null;
            q.caretaker = false;
            q.pause = 0;
            q.path = undefined;
            this.toast('🚓 انطلق العضو لملاحقة الأسير الهارب وإرجاعه للحبس!');
          },
        });
      }
      memberOpts.push(
        {
          label: 'هات الغنيمة',
          action: () => {
            let n = q.bag;
            q.bag = 0;
            while (n-- > 0) this.giveLoot(pick2(['food', 'water', 'bandage']));
            this.toast('سلّمك الغنيمة');
          },
        },
        {
          label: 'سلّحه / اعطه سلاح',
          action: () => this.armMenu(q),
        },
        {
          label: 'اطلع من الفريق',
          action: () => {
            q.team = 0;
            q.mine = 0;
            q.caretaker = false;
            q.gatherTask = null;
            q.chaseEscapee = null;
            q.cmd = 'follow';
          },
        }
      );
      this.openDialog(`${q.mine ? 'عضو عصابتك' : 'فريقك'} — غنيمته: ${q.bag}`, memberOpts);
      return;
    }

    if ((p.bad || p.gang) && !q.team) {
      const o: DialogOption[] = [];
      if (!p.gang) {
        o.push({
          label: 'اعتذر وصلّح الكلام',
          action: () => {
            if (Math.random() < 0.55) {
              p.bad = 0;
              this.toast('الناجين سامحوك — صلّحت الكلام');
            } else {
              this.toast('ناجي: "ما أصدقك — جرّب لاحقاً"');
            }
          },
        });
      }
      if (this.myGang) {
        o.push({ label: 'انضم لعصابتي أو موت', action: () => this.joinOrDie(q) });
        o.push({ label: 'اخطفه (سيارة + مقر)', action: () => this.abduct(q) });
      }
      o.push({ label: 'اسرقه', action: () => this.robNPC(q) });
      this.openDialog('ناجي: "إنت من قطاع الطرق! ابعد عني!"', o);
      return;
    }

    const o: DialogOption[] = [
      {
        label: 'اطلب منه موارد',
        action: () => {
          const k = pick2(MS);
          if ((q.asked || 0) >= 1 || !q.bag || Math.random() < 0.35) {
            q.asked = (q.asked || 0) + 1;
            this.toast('ناجي: "ما عندي شي أعطيك"');
            return;
          }
          q.bag--;
          q.asked = 1;
          this.giveLoot(k[0]);
          this.toast(`أعطاك ${k[1]}`);
        },
      },
    ];

    if (this.myGang) {
      o.push({ label: 'انضم لعصابتي أو موت', action: () => this.joinOrDie(q) });
      o.push({ label: 'اخطفه (سيارة + مقر)', action: () => this.abduct(q) });
    }
    if (this.hasTeam(q)) {
      o.push({ label: 'ادخل تيمك', action: () => this.joinThem(q) });
    }
    if (p.gang || this.myGang) {
      o.push({ label: 'ادعه للعصابة (60%)', action: () => this.inviteG(q) });
    }
    o.push({
      label: 'نسوي تيم',
      action: () => {
        if (this.inTeam()) {
          this.toast('أنت عضو بتيم بالفعل — استعمل "ادعه للتيم"');
          return;
        }
        if (Math.random() < 0.3) {
          this.toast('ناجي: "ما أثق فيك"');
          return;
        }
        q.team = 1;
        q.cmd = 'follow';
        this.toast('كوّنتم تيم! أنت القائد');
      },
    });
    o.push({
      label: 'ادعه للتيم',
      action: () => {
        if (!this.inTeam()) {
          this.toast('لازم تكون عضو في تيم أول');
          return;
        }
        if (this.tmN() >= 3) {
          this.toast('الفريق ممتلئ (3)');
          return;
        }
        if (Math.random() < 0.25) {
          this.toast('ناجي: "لا شكراً، أفضّل أكون لحالي"');
          return;
        }
        q.team = 1;
        q.cmd = 'follow';
        this.toast('انضم لفريقك');
      },
    });
    o.push({ label: 'اسرقه', action: () => this.robNPC(q) });

    if (q.role === 'leader') {
      o.push({
        label: 'مهمة القائد',
        action: () => {
          const m = q.ms || (q.ms = { k: pick2(MS), n: 2 + Math.floor(Math.random() * 2) });
          this.openDialog(`قائد ناجين: "جيب لي ${m.n} ${m.k[1]} وأعطيك مورد"`, [
            {
              label: `سلّمه (${p.inv[m.k[0] as keyof Player['inv']] || 0}/${m.n})`,
              action: () => {
                const invK = m.k[0] as keyof Player['inv'];
                if ((p.inv[invK] || 0) < m.n) {
                  this.toast('ما معك كفاية');
                  return;
                }
                p.inv[invK] -= m.n;
                this.giveLoot('ammo_p');
                this.giveLoot(pick2(['medkit', 'food', 'ammo_s']));
                q.ms = null;
                this.toast('القائد: ممتاز، هذا نصيبك');
              },
            },
            {
              label: 'نصيحة / اتجاه',
              action: () => {
                const tip = this.dirTo('garage', 'كراج سيارات') || this.dirTo('police', 'مركز الشرطة') || pick2(NPCL);
                this.toast(`ناجي: ${tip}`);
              },
            },
          ]);
        },
      });
    }

    this.openDialog(
      `ناجي${(q.hu ?? 100) < 35 || (q.th ?? 100) < 35 ? ' (جوعان/عطشان)' : ''}${q.hp < 40 ? ' (مصاب)' : ''} — اختر:`,
      o
    );
  }

  private robNPC(q: NPC): void {
    const g = q.arm === 'gun' && (q.am || 0) > 0;
    const m = !!q.arm;
    const pr = g ? 0.6 : m ? 0.5 : 0.2;
    if (Math.random() < pr) {
      q.def = 8;
      q.mode = null;
      q.pause = 0;
      q.dsc = 0;
      this.toast('ناجي: "ما راح أسمح لك!" — دافع عن نفسه');
      return;
    }
    let n = q.bag + 1;
    const got: string[] = [];
    while (n-- > 0) {
      const t = this.giveLoot(pick2(['food', 'water', 'bandage', 'ammo_p']));
      if (t) got.push(t);
    }
    q.bag = 0;
    q.mode = 'flee';
    q.fl = 12;
    q.gift = false;
    q.hp -= 8;
    this.robs++;
    this.player.bad = 1;
    sfx.hit();
    this.toast(`سرقته: ${got.join('، ') || 'ما لقيت شي'}`);
  }

  private isPlayerGangLeader(): boolean {
    return !!(this.myGang || (this.player.gang && (this.gangRank === 'boss' || this.gangRank === 'deputy')));
  }

  private isPlayerStrongerThanCamp(c: GangCamp): boolean {
    const p = this.player;
    let wPow = 15;
    if (p.owned.sniper || p.owned.rifle || p.owned.smg) wPow = 90;
    else if (p.owned.shotgun) wPow = 80;
    else if (p.owned.pistol) wPow = 55;
    else if (p.owned.katana || p.owned.axe) wPow = 40;
    else if (p.owned.machete || p.owned.bat || p.owned.cleaver) wPow = 30;

    const armorPow = ((p.vest || 0) > 0 ? 35 : 0) + ((p.helmet || 0) > 0 ? 20 : 0) + ((p.jacket || 0) > 0 ? 10 : 0);
    const skillPow = (p.sk.str[0] + p.sk.aim[0] + p.sk.fit[0]) * 8;
    const alliesCount =
      this.npcs.filter((m) => (m.team || m.mine) && m.hp > 0).length +
      this.army.filter((m) => m.squad === 'me' && m.hp > 0).length;
    const gangAllies =
      p.gang && (this.gangRank === 'boss' || this.gangRank === 'deputy')
        ? p.gang.g.filter((m) => m.hp > 0).length
        : 0;
    const ownedCamps = this.ws.camps.filter((x) => x.owner).length;
    const playerPow =
      35 +
      (p.hp / 100) * 20 +
      wPow +
      armorPow +
      skillPow +
      alliesCount * 42 +
      gangAllies * 12 +
      ownedCamps * 50 +
      (this.myGang ? 35 : 0);

    const alive = c.g.filter((m) => m.hp > 0);
    const bossAlive = alive.some((m) => m.boss);
    const campPow = alive.length * 10 + (bossAlive ? 25 : 0);

    return playerPow > campPow;
  }

  private occupyCampAsLeader(c: GangCamp): void {
    const p = this.player;
    const stronger = this.isPlayerStrongerThanCamp(c);
    if (stronger && Math.random() < 0.7) {
      if (!this.myGang) {
        this.myGang = p.gang ? { name: p.gang.name, col: p.gang.col } : { name: c.name, col: c.col };
      }
      c.owner = 'me';
      this.base = c;
      c.isPlayerBase = true;
      c.truce = false;
      c.gm = { m: 'open', u: this.time + 999999 };
      for (const m of c.g) {
        if (m.hp > 0) {
          m.boss = 0;
          this.joinGang(m);
          m.cmd = 'guard';
        }
      }
      sfx.pick();
      this.emitCampEvent(c);
      this.toast(`🏴 عصابتك أقوى! استسلم مقر ${c.name} (70%) وتم احتلاله بالكامل!`);
    } else {
      c.truce = false;
      c.gm = { m: 'open', u: this.time + 120 };
      for (const z of c.g) {
        if (z.hp > 0) {
          z.camp = 0;
          z.pause = 0;
          z.mode = 'fight';
        }
      }
      sfx.alarm();
      this.toast(stronger ? 'رفضت العصابة الاستسلام رغم قوتكم — بدأت المعركة!' : 'عصابتك ليست أقوى منهم — العصابة هجمت!');
    }
  }

  private openGangFoodStorage(c: GangCamp): void {
    const p = this.player;
    const stock = c.foodStock ?? 10;
    this.openDialog(`📦 مخزن أكل ${c.name} — الرصيد: ${stock} أكل · شعبيتك: ${this.gangRep}`, [
      {
        label: `حط 1 أكل في المخزن (+1 شعبية) [معك ${p.inv.food}]`,
        action: () => {
          if (p.inv.food < 1) {
            this.toast('ما معك أكل معلب');
            return;
          }
          p.inv.food--;
          c.foodStock = (c.foodStock ?? 10) + 1;
          this.gangRep += 1;
          sfx.pick();
          this.toast(`حطّيت أكل في المخزن (${c.foodStock}) — شعبيتك صارت ${this.gangRep}`);
        },
      },
      {
        label: `🍲 اطبخ ووزع أكل كثير للمخزن (-3 أكل ← +4 مخزن، +4 شعبية)`,
        action: () => {
          if (p.inv.food < 3) {
            this.toast('تحتاج 3 أكل معلب لطبخ وجبة كبيرة للعصابة');
            return;
          }
          p.inv.food -= 3;
          c.foodStock = (c.foodStock ?? 10) + 4;
          this.gangRep += 4;
          sfx.eat();
          this.toast(`طبخت أكل كثير للمخزن (${c.foodStock}) — الأعضاء يحبونك (+4 شعبية ← ${this.gangRep})`);
        },
      },
      {
        label: `خذ 1 أكل من مخزن العصابة (${stock})`,
        action: () => {
          if (this.deniedFood || this.imprisoned) {
            this.toast('🚫 ممنوع تأخذ أكل! أنت معاقب لرفضك المهمة');
            return;
          }
          if ((c.foodStock ?? 10) <= 0) {
            this.toast('مخزن الأكل فاضي — أطلق دورية بحث عن الموارد!');
            return;
          }
          c.foodStock = (c.foodStock ?? 10) - 1;
          p.inv.food++;
          sfx.pick();
          this.toast(`أخذت 1 أكل من المخزن (المتبقي: ${c.foodStock})`);
        },
      },
    ]);
  }

  private startGangPatrol(c: GangCamp, withPlayer: boolean): void {
    if (c.patrolRun) {
      this.toast('في دورية بحث عن الموارد شغالة بالفعل!');
      return;
    }
    const candidates = c.g.filter((m) => m.hp > 0 && !m.boss && !m.ov && !m.hunter && m.mode !== 'fight');
    const npcNeed = withPlayer ? 3 : 4;
    if (candidates.length < npcNeed) {
      this.toast('ما في أفراد كافيين في المقر لإطلاق الدورية');
      return;
    }
    let best: Container | null = null;
    let bd = 1e9;
    for (const ct of this.ws.containers) {
      if (ct.searched || ct.fl) continue;
      const d = dist(ct.x, ct.y, c.x, c.y);
      if (d > 450 && d < bd) {
        bd = d;
        best = ct;
      }
    }
    if (!best) {
      best = pick2(this.ws.containers.filter((ct) => !ct.fl)) || this.ws.containers[0];
    }
    if (!best) return;

    const chosen = candidates.slice(0, npcNeed);
    for (const m of chosen) {
      m.run = c;
      m.pause = 0;
    }
    c.gm = { m: 'open', u: this.time + 35 };
    c.patrolRun = {
      members: chosen,
      tg: best,
      stage: 'go',
      timer: 0,
      hasPlayer: withPlayer,
    };
    this.toast(
      withPlayer
        ? `🚓 انطلقت دورية الموارد (أنت + 3 من العصابة = 4) ناحية ${this.dirW(best.x, best.y)}`
        : `🚓 انطلقت دورية موارد من 4 أفراد من ${c.name}`
    );
  }

  private negotiateCamp(c: GangCamp): void {
    const p = this.player;
    if (c.negDone) {
      this.toast('تم التفاوض مع هذه العصابة من قبل — التفاوض مرة واحدة فقط!');
      return;
    }

    const attackCamp = () => {
      c.truce = false;
      c.gm = { m: 'open', u: this.time + 120 };
      for (const z of c.g) {
        if (z.hp > 0) {
          z.camp = 0;
          z.pause = 0;
          z.mode = 'fight';
        }
      }
    };

    const stronger = this.isPlayerStrongerThanCamp(c);

    this.openDialog(`🤝 تفاوض مع زعيم ${c.name} (فرصة واحدة فقط):`, [
      {
        label: `تنضموا لنا أو الموت! (${stronger ? 'أنت أقوى — احتمال موافقة 70%' : 'أنت أضعف منهم'})`,
        action: () => {
          c.negDone = true;
          if (stronger && Math.random() < 0.7) {
            if (!this.myGang) {
              this.myGang = { name: c.name, col: c.col };
            }
            c.owner = 'me';
            this.base = c;
            c.isPlayerBase = true;
            c.truce = false;
            c.gm = { m: 'open', u: this.time + 999999 };
            for (const m of c.g) {
              if (m.hp > 0) {
                m.boss = 0;
                this.joinGang(m);
                m.cmd = 'guard';
              }
            }
            sfx.pick();
            this.emitCampEvent(c);
            this.toast(`💪 أقوى منهم! وافقت العصابة (70%) وانضم مقر ${c.name} بالكامل لك!`);
          } else {
            attackCamp();
            sfx.alarm();
            this.toast(stronger ? 'الزعيم رفض الاستسلام رغم قوتك — العصابة هجمت!' : 'الزعيم: "أنت أضعف من أن تهددنا!" — العصابة هجمت!');
          }
        },
      },
      {
        label: 'نعطيكم موارد مقابل السلام',
        action: () => {
          c.negDone = true;
          const demands: Array<{
            desc: string;
            req: Array<{ type: 'inv' | 'ammo'; key: string; label: string; amt: number }>;
          }> = [
            {
              desc: '6 أكل معلب + 6 ماء + 3 ضماد + 3 قطع غيار',
              req: [
                { type: 'inv', key: 'food', label: 'أكل معلب', amt: 6 },
                { type: 'inv', key: 'water', label: 'ماء', amt: 6 },
                { type: 'inv', key: 'bandage', label: 'ضماد', amt: 3 },
                { type: 'inv', key: 'scrap', label: 'قطع غيار', amt: 3 },
              ],
            },
            {
              desc: '5 أكل معلب + 4 جركن بنزين + 4 قطع غيار',
              req: [
                { type: 'inv', key: 'food', label: 'أكل معلب', amt: 5 },
                { type: 'inv', key: 'fuel', label: 'بنزين', amt: 4 },
                { type: 'inv', key: 'scrap', label: 'قطع غيار', amt: 4 },
              ],
            },
            {
              desc: '5 ماء + 2 حقيبة إسعاف + 25 طلقة مسدس + 4 قطع غيار',
              req: [
                { type: 'inv', key: 'water', label: 'ماء', amt: 5 },
                { type: 'inv', key: 'medkit', label: 'حقيبة إسعاف', amt: 2 },
                { type: 'ammo', key: 'p', label: 'طلقة مسدس', amt: 25 },
                { type: 'inv', key: 'scrap', label: 'قطع غيار', amt: 4 },
              ],
            },
          ];
          const chosen = pick2(demands);
          const haveText = chosen.req
            .map((r) => {
              const cur = r.type === 'inv' ? p.inv[r.key as keyof Player['inv']] : p.ammo[r.key as keyof Player['ammo']];
              return `${r.label} (${cur}/${r.amt})`;
            })
            .join(' · ');
          const hasAll = chosen.req.every((r) => {
            const cur = r.type === 'inv' ? p.inv[r.key as keyof Player['inv']] : p.ammo[r.key as keyof Player['ammo']];
            return cur >= r.amt;
          });

          this.openDialog(`الزعيم يطلب موارد كثيرة: ${chosen.desc}\nمعك الآن: ${haveText}`, [
            {
              label: hasAll ? 'سلّم الموارد الكثيرة للزعيم ✓' : 'ما معي هذه الموارد الكثيرة ✗',
              action: () => {
                if (!hasAll) {
                  this.toast('الزعيم: "ارجع لما تجهّز الموارد — راحت فرصة التفاوض!"');
                  return;
                }
                for (const r of chosen.req) {
                  if (r.type === 'inv') {
                    p.inv[r.key as keyof Player['inv']] -= r.amt;
                  } else {
                    p.ammo[r.key as keyof Player['ammo']] -= r.amt;
                  }
                }
                c.truce = true;
                c.gm = { m: 'open', u: this.time + 999999 };
                for (const m of c.g) {
                  m.mode = null;
                }
                sfx.pick();
                this.toast(`الزعيم قبل الموارد الكثيرة — مقر ${c.name} صار مسالماً معك!`);
              },
            },
          ]);
        },
      },
    ]);
  }

  private talkBandit(q: NPC): void {
    const p = this.player;
    this.lastQ = q;
    q.pause = 4;
    const boss = !!q.boss;
    const mine = !!p.gang && p.gang === q.cp;
    const lock = !!q.camp;
    const cp = q.cp || q.gc;
    const say = (t: string) => this.toast(`${boss ? 'الرئيس' : 'قاطع طريق'}: "${t}"`);
    const fight = () => {
      const g = q.cp ? q.cp.g : [q];
      for (const z of g) {
        z.camp = 0;
        z.pause = 0;
        z.mode = 'fight';
      }
    };
    const defect = () => {
      this.joinGang(q);
      this.toast('انشق عن العصابة وانضم لفريقك');
    };

    const o: DialogOption[] = [];
    if (q.cp && !q.cp.owner && !q.cp.isPlayerBase && p.gang !== q.cp) {
      if (!q.cp.negDone && !q.cp.truce) {
        o.push({ label: '🤝 تفاوض مع العصابة (مرة واحدة)', action: () => this.negotiateCamp(q.cp!) });
      }
      if (this.isPlayerGangLeader()) {
        o.push({
          label: `🏴 احتلال العصابة (${this.isPlayerStrongerThanCamp(q.cp) ? 'أقوى — 70%' : 'أضعف'})`,
          action: () => this.occupyCampAsLeader(q.cp!),
        });
      }
      o.push({
        label: '⚔ اقتل الزعيم والعصابة كلها',
        action: () => {
          q.cp!.truce = false;
          fight();
          sfx.alarm();
          this.toast('بدأت المعركة مع العصابة!');
        },
      });
    }
    if (boss) {
      o.push({ label: 'اطلب مهمة', action: () => this.bossAct(q) });
    }
    if (mine && q.cp) {
      const c = q.cp;
      o.push({
        label: `🥫 اعطه أكل (-1 أكل ← +1 شعبية) [${p.inv.food}]`,
        action: () => {
          if (p.inv.food < 1) {
            this.toast('ما معك أكل معلب');
            return;
          }
          p.inv.food--;
          c.foodStock = (c.foodStock ?? 10) + 1;
          this.gangRep += 1;
          sfx.pick();
          this.toast(`أعطيتهم أكل — الأعضاء يحبونك أكثر! (شعبية: ${this.gangRep}/6)`);
        },
      });
      o.push({
        label: `🍲 سوّي ووزع أكل كثير (-3 أكل ← +4 شعبية)`,
        action: () => {
          if (p.inv.food < 3) {
            this.toast('تحتاج 3 أكل معلب عشان تطبخ وتوزع كمية كبيرة');
            return;
          }
          p.inv.food -= 3;
          c.foodStock = (c.foodStock ?? 10) + 4;
          this.gangRep += 4;
          sfx.eat();
          this.toast(`سوّيت ووزّعت أكل كثير للعصابة! زادت شعبيتك (${this.gangRep}/6)`);
        },
      });
      o.push({
        label: `📦 مخزن أكل العصابة (${c.foodStock ?? 10})`,
        action: () => this.openGangFoodStorage(c),
      });
      if (boss && this.gangRank !== 'boss') {
        o.push({
          label: `👑 الأعضاء يحبوني — أريد أصير الرئيس (${this.gangRep}/20)`,
          action: () => {
            if (this.gangRep < 20) {
              say(`لسه بدري! لازم شعبيتك توصل 20 — اعطيهم أكل وسوّي أكل كثير (شعبيتك ${this.gangRep}/20)`);
              return;
            }
            this.gangRank = 'boss';
            c.owner = 'me';
            this.base = c;
            c.isPlayerBase = true;
            c.boss = this.charCfg.name;
            this.myGang = { name: c.name, col: c.col };
            q.boss = 0;
            c.gm = { m: 'open', u: this.time + 999999 };
            for (const m of c.g) {
              if (m.hp > 0) {
                this.joinGang(m);
                m.cmd = 'guard';
              }
            }
            sfx.pick();
            this.emitCampEvent(c);
            this.toast(`👑 الأعضاء اختاروك! صرت رئيس عصابة ${c.name} ومعك المقر بالكامل!`);
          },
        });
      }
      if (boss && (this.gangRank === 'deputy' || this.gangRank === 'boss')) {
        o.push({
          label: '🚓 أطلق دورية بحث عن الموارد (4 أفراد)',
          action: () => this.startGangPatrol(c, false),
        });
        o.push({
          label: c.gClosed ? '🚪 افتح بوابة المقر (صلاحيات)' : '🚪 اقفل بوابة المقر (صلاحيات)',
          action: () => {
            c.gm = { m: c.gClosed ? 'open' : 'closed', u: this.time + (c.gClosed ? 60 : 180) };
            this.toast(c.gClosed ? 'فتحت البوابة' : 'قفلت البوابة');
          },
        });
      }
    }
    if (this.myGang && !boss && !mine) {
      o.push({ label: 'انضم لعصابتي أو موت', action: () => this.joinOrDie(q) });
    }
    o.push({
      label: 'اطلب منه موارد',
      action: () => {
        if (Math.random() < (mine ? 0.8 : 0.2)) {
          this.giveLoot(pick2(['food', 'water', 'bandage', 'ammo_p']));
          this.toast('أعطاك شي');
        } else {
          say('ابعد عني!');
          if (!mine && Math.random() < 0.25) fight();
        }
      },
    });
    if (boss && q.cp && p.gang === q.cp && (q.cp.st || 0) > 0) {
      o.push({
        label: `خذ حصتك من الغنائم (${q.cp.st})`,
        action: () => {
          const c = q.cp!;
          const n = Math.min(2, c.st || 0);
          c.st = (c.st || 0) - n;
          for (let i = 0; i < n; i++) this.giveLoot(pick2(['food', 'water', 'bandage']));
          this.toast('أخذت حصتك');
        },
      });
    }
    if (this.hasTeam(q)) {
      o.push({ label: 'ادخل تيمك', action: () => this.joinThem(q) });
    }
    if (this.myGang && !q.camp) {
      o.push({ label: 'ادعه للعصابة (60%)', action: () => this.inviteG(q) });
    }
    o.push({
      label: 'نسوي تيم',
      action: () => {
        if (lock) return say('ما أترك عصابتي');
        if (this.inTeam()) return this.toast('أنت عضو بتيم بالفعل — استعمل "ادعه للتيم"');
        if (Math.random() < (mine ? 0.6 : 0.2)) defect();
        else say('لا');
      },
    });
    o.push({
      label: 'ادعه للتيم',
      action: () => {
        if (!this.inTeam()) return this.toast('لازم تكون عضو في تيم أول');
        if (lock) return say('ما أترك عصابتي');
        if (this.tmN() >= 3) return this.toast('الفريق ممتلئ (3)');
        if (Math.random() < (mine ? 0.5 : 0.15)) defect();
        else say('لا شكراً');
      },
    });
    o.push({
      label: 'اسرقه',
      action: () => {
        this.giveLoot(pick2(['food', 'ammo_p', 'bandage']));
        say('تجرؤ تسرقني؟!');
        fight();
        q.mode = 'fight';
        sfx.hit();
      },
    });

    const rankTxt =
      mine
        ? ` (${this.gangRank === 'boss' ? 'أنت الرئيس' : this.gangRank === 'deputy' ? 'نائب الرئيس' : 'عضو'} · شعبية ${this.gangRep}/6)`
        : '';
    this.openDialog(
      `${boss ? `الزعيم ${cp?.boss || ''} — ` : 'قاطع طريق — '}${cp?.name || 'مستقلين'}${rankTxt} — اختر:`,
      o
    );
  }

  private newMission(c: GangCamp) {
    const r = Math.random();
    if (this.player.gang && r < 0.4) return { t: 'rob', n: 2, base: this.robs };
    if (r < 0.4) return { t: 'bring', k: pick2(MS), n: 2 + Math.floor(Math.random() * 3) };
    if (r < 0.7) return { t: 'kill', n: 5 + Math.floor(Math.random() * 6), base: this.kills };
    const a = rnd(0, TAU);
    const d = rnd(600, 900);
    return { t: 'go', x: clamp(c.x + Math.cos(a) * d, 200, WORLD - 200), y: clamp(c.y + Math.sin(a) * d, 200, SEAY - 200), got: 0 };
  }

  private mTxt(m: NonNullable<GameEngine['bm']>['cur']): string {
    if (!m) return '';
    if (m.t === 'rob') return `اسرق ${m.n} ناجين (${Math.max(0, this.robs - (m.base || 0))}/${m.n})`;
    if (m.t === 'bring' && m.k) return `جيب ${m.n} ${m.k[1]}`;
    if (m.t === 'kill') return `اقتل ${m.n} زومبي (${Math.max(0, this.kills - (m.base || 0))}/${m.n})`;
    return m.got ? 'ارجع للرئيس' : 'روح للموقع 🎯 وارجع للرئيس';
  }

  private mDone(m: NonNullable<GameEngine['bm']>['cur']): boolean {
    if (!m) return false;
    if (m.t === 'rob') return this.robs - (m.base || 0) >= (m.n || 1);
    if (m.t === 'bring' && m.k) return (this.player.inv[m.k[0] as keyof Player['inv']] || 0) >= (m.n || 1);
    if (m.t === 'kill') return this.kills - (m.base || 0) >= (m.n || 1);
    return !!m.got;
  }

  private mkOv(): void {
    if (!this.bm) return;
    if (this.bm.ov && this.npcs.includes(this.bm.ov)) return;
    const q = this.mkBandit(this.bm.c.x + 40, this.bm.c.y + 40, true);
    q.ov = 1;
    q.hp = 90;
    q.maxHp = 90;
    q.col = '#161616';
    this.bm.ov = q;
    this.npcs.push(q);
  }

  private clearHunters(): void {
    for (const h of this.hunterGroup) {
      h.hp = 0;
    }
    this.npcs = this.npcs.filter((q) => !q.hunter);
    this.hunterGroup = [];
    this.huntedByCamp = null;
  }

  private leaveGang(): void {
    for (const q of this.npcs) if (q.ov) q.hp = 0;
    this.npcs = this.npcs.filter((q) => !q.ov);
    this.capd = null;
    this.bm = null;
    this.player.gang = null;
    this.gangRank = 'none';
    this.gangRep = 0;
    this.gangMissionsDone = 0;
    this.imprisoned = false;
    this.deniedFood = false;
    this.ambCd = 30;
  }

  private recruit(): void {
    this.openDialog('الرئيس: "شغلك ممتاز! تكمل معنا كقاطع طريق ولا تمشي؟"', [
      {
        label: 'أكمل معهم كقاطع طريق',
        action: () => {
          const c = this.bm!.c;
          this.leaveGang();
          this.player.gang = c;
          this.player.bad = 1;
          this.gangRank = 'member';
          this.gangRep = 0;
          this.gangMissionsDone = 0;
          this.ambCd = 1e9;
          this.bm = { c, done: 0, cur: null, tot: 99, ov: null };
          this.giveLoot('ammo_p');
          this.giveLoot('ammo_p');
          this.toast('انضممت للعصابة — وزّع أكل وسوّي مهام عشان يرتفع مقامك!');
        },
      },
      {
        label: 'امشِ',
        action: () => {
          this.leaveGang();
          this.toast('الرئيس: "امشِ... لكن الناجين ما يثقون فيك"');
        },
      },
    ]);
  }

  private returnToPrisonCell(c: GangCamp): void {
    this.imprisoned = true;
    this.setPrisonClosed(c, true);
    c.gm = { m: 'closed', u: this.time + 99999 };
    for (const q of this.npcs) if (q.ov) q.hp = 0;
    this.npcs = this.npcs.filter((q) => !q.ov);
    if (this.bm) this.bm.ov = null;
    if (c.prison) {
      this.player.x = c.prison.x + c.prison.w * 0.45;
      this.player.y = c.prison.y + c.prison.h * 0.5;
    } else {
      this.player.x = c.x - 140;
      this.player.y = c.y - 100;
    }
    this.prisonBossCallAt = this.time + rnd(12, 20);
  }

  private finishM(): void {
    if (!this.bm || !this.bm.cur) return;
    const p = this.player;
    const m = this.bm.cur;
    if (m.t === 'bring' && m.k) {
      p.inv[m.k[0] as keyof Player['inv']] -= m.n || 0;
      if (m.k[0] === 'food') {
        this.bm.c.foodStock = (this.bm.c.foodStock ?? 10) + (m.n || 0);
      }
    }
    this.bm.done++;
    this.bm.cur = null;
    this.giveLoot('ammo_p');
    this.giveLoot(pick2(['food', 'water', 'bandage']));
    if (this.capd) {
      this.returnToPrisonCell(this.bm.c);
      if (this.bm.done < this.bm.tot) {
        this.toast(`⛓ أنهيت المهمة (${this.bm.done}/${this.bm.tot}) — رجّعوك للحبس لين تجيك المهمة الجاية!`);
        return;
      }
      this.recruit();
      return;
    }
    if (p.gang === this.bm.c) {
      this.gangMissionsDone++;
      this.gangRep += 2;
      if (this.gangRep >= 10 && this.gangRank === 'member') {
        this.gangRank = 'deputy';
        this.toast('🎖 بلغت شعبيتك 10! عيّنك الرئيس نائباً له (معك صلاحيات البوابة والدوريات)!');
        return;
      }
    }
    this.toast(`الرئيس: "أحسنت — مكافأتك" (مهامك: ${this.gangMissionsDone}/3)`);
  }

  private setPrisonClosed(c: GangCamp, closed: boolean, fromNet = false): void {
    if (!c.prison) return;
    if (closed && !c.prison.closed) {
      c.prison.closed = true;
      sAdd(this.ws, c.prison.door);
      this.ws.gridDirty = true;
      if (!fromNet) this.emitCampEvent(c);
    } else if (!closed && c.prison.closed) {
      c.prison.closed = false;
      sDel(this.ws, c.prison.door);
      this.ws.gridDirty = true;
      if (!fromNet) this.emitCampEvent(c);
    }
  }

  private kidnapSurvivorToCamp(q: NPC, c: GangCamp): void {
    if (!c.prison) return;
    q.prisonerCamp = c;
    q.arm = null;
    q.gun = false;
    q.am = 0;
    q.team = 0;
    q.mine = 0;
    q.mode = null;
    q.dx = 0;
    q.dy = 0;
    q.x = c.prison.x + rnd(28, c.prison.w - 28);
    q.y = c.prison.y + rnd(28, c.prison.h - 28);
    if (!c.prisoners) c.prisoners = [];
    if (!c.prisoners.includes(q)) c.prisoners.push(q);
    this.setPrisonClosed(c, true);
  }

  private deliverPrisonRations(c: GangCamp): void {
    const p = this.player;
    p.inv.food += 2;
    p.inv.water += 2;
    this.deniedFood = false;
    this.prisonGuardDeliveredDay = this.curDay();
    for (const m of c.g) m.prisonGuard = false;
    sfx.pick();
    this.toast(`🥣 جاء الحارس عند الحبس وأعطاك +2 أكل و +2 ماء (حصة اليوم ${this.curDay()})`);
  }

  private promptKidnapMission(c: GangCamp): void {
    const bringFood = Math.random() < 0.72;
    const mission = bringFood
      ? { t: 'bring', k: ['food', 'أكل معلب'] as [string, string], n: 2 + Math.floor(Math.random() * 2) }
      : this.newMission(c);

    // Ensure 1-2 kidnapped survivor prisoners exist in cell so boss may send them along
    if (c.prison) {
      c.prisoners = (c.prisoners || []).filter((m) => m.hp > 0 && m.prisonerCamp === c);
      if (c.prisoners.length === 0 && Math.random() < 0.75) {
        const sv = this.makeNPCBase(c.prison.x + 54, c.prison.y + c.prison.h * 0.5, pick2(['#8a4b2f', '#4b7a52', '#6b4b8a']));
        sv.sv = 1;
        sv.role = 'gather';
        sv.prisonerCamp = c;
        c.prisoners.push(sv);
        this.npcs.push(sv);
      }
    }
    const willSendAllies = !!(c.prisoners && c.prisoners.length > 0 && Math.random() < 0.75);

    this.openDialog(
      `🔒 زعيم ${c.name} يأمرك: "${this.mTxt(mission)}"${willSendAllies ? '\n(الزعيم سيسمح لبعض الناجين المخطوفين يطلعون معك)' : ''}`,
      [
        {
          label: 'اقبل المهمة وأطلع أنفذها',
          action: () => {
            this.imprisoned = false;
            this.deniedFood = false;
            for (const m of c.g) m.prisonGuard = false;
            this.setPrisonClosed(c, false);
            if (c.prison) {
              this.player.x = c.prison.x + c.prison.w + 26;
              this.player.y = c.prison.y + c.prison.h / 2;
            }
            if (!this.bm || this.bm.c !== c) {
              this.bm = { c, done: 0, cur: mission, tot: 3, ov: null };
            } else {
              this.bm.cur = mission;
            }
            c.gm = { m: 'open', u: this.time + 90 };
            this.mkOv();

            let sentCount = 0;
            if (willSendAllies && c.prisoners && c.prisoners.length > 0) {
              const count = Math.min(2, c.prisoners.length);
              for (let i = 0; i < count; i++) {
                const sv = c.prisoners.shift()!;
                sv.prisonerCamp = null;
                sv.team = 1;
                sv.cmd = 'follow';
                sv.arm = 'melee';
                sv.x = this.player.x + rnd(-20, 20);
                sv.y = this.player.y + rnd(18, 42);
                sentCount++;
              }
            }
            this.toast(
              sentCount > 0
                ? `طلعت للمهمة ومعك ${sentCount} من الناجين المخطوفين! اضغط (J) للهروب`
                : `طلعت تنفذ المهمة: ${this.mTxt(mission)} — اضغط (J) إذا تبي تهرب!`
            );
          },
        },
        {
          label: 'ارفض الأمر',
          action: () => {
            this.deniedFood = true;
            if (this.bm) this.bm.cur = null;
            this.returnToPrisonCell(c);
            this.prisonBossCallAt = this.time + rnd(16, 24);
            this.damagePlayer(8, false, 0);
            this.toast('🔒 رفضت! أرجعوك للحبس — الزعيم بيناديك لاحقاً والحارس يجيب أكلك كل يوم');
          },
        },
      ]
    );
  }

  public escapeMission(): void {
    if (!this.capd || !this.bm?.cur || this.imprisoned) {
      if (this.imprisoned) {
        this.toast('🔒 أنت محبوس داخل الزنزانة — ما تقدر تهرب إلا لما يطلعوك لمهمة');
      }
      return;
    }
    const camp = this.capd.c;
    const p = this.player;
    for (const q of this.npcs) if (q.ov) q.hp = 0;
    this.npcs = this.npcs.filter((q) => !q.ov);
    this.capd = null;
    this.bm = null;
    this.imprisoned = false;
    this.deniedFood = false;
    camp.gm = { m: 'open', u: this.time + 25 };

    this.clearHunters();
    this.huntedByCamp = camp;
    this.huntDialogAt = this.time + 2.5;
    for (let i = 0; i < 4; i++) {
      const a = rnd(0, TAU);
      const d = rnd(380, 560);
      const hx = clamp(p.x + Math.cos(a) * d, 80, WORLD - 80);
      const hy = clamp(p.y + Math.sin(a) * d, 80, SEAY - 80);
      const h = this.mkBandit(hx, hy, true);
      h.hunter = true;
      h.cp = camp;
      h.gc = camp;
      h.col = '#7a1c1c';
      this.hunterGroup.push(h);
      this.npcs.push(h);
    }
    sfx.alarm();
    this.toast(`🏃 هربت من المهمة! عصابة ${camp.name} أرسلت دوريات بحث تدور عليك!`);
  }

  private bossAct(b: NPC): void {
    const c = b.cp;
    if (!c) return;
    if (this.capd && this.capd.c !== c) {
      this.toast('هذا مو رئيسك');
      return;
    }
    if (this.capd && this.imprisoned) {
      this.promptKidnapMission(c);
      return;
    }
    if (!this.bm || this.bm.c !== c) {
      this.bm = { c, done: 0, cur: null, tot: 3, ov: null };
    }
    if (this.capd && this.bm.done >= 1 && !this.bm.cur) {
      this.recruit();
      return;
    }
    if (this.bm.cur && this.mDone(this.bm.cur)) {
      this.openDialog('الرئيس: "تمام، سلّم."', [{ label: 'أنجزتها', action: () => this.finishM() }]);
      return;
    }
    if (this.bm.cur) {
      this.toast(`الرئيس: "كمّل: ${this.mTxt(this.bm.cur)}"`);
      return;
    }
    if (this.capd) {
      this.promptKidnapMission(c);
      return;
    }
    this.openDialog('رئيس العصابة: "عندي شغلة لك"', [
      {
        label: 'اقبل المهمة',
        action: () => {
          this.bm!.cur = this.newMission(c);
          this.toast(`مهمة: ${this.mTxt(this.bm!.cur)}`);
        },
      },
      {
        label: 'ارفض',
        action: () => {
          this.toast('الرئيس: "ابعد عني إذن"');
        },
      },
    ]);
  }

  private kidnap(targetCamp?: GangCamp): void {
    const p = this.player;
    const c = p.car;
    if (!this.ws.camps.length) {
      this.toast('أخذوا أغراضك وتركوك');
      return;
    }
    if (c) {
      c.sp = 0;
      stopEng();
      p.car = null;
      this.parkCar(c);
    }
    const L = this.ws.camps.filter((k) => !k.owner && k.g.some((m) => m.hp > 0) && dist(k.x, k.y, p.x, p.y) > 700);
    const k = targetCamp || pick2(L.length ? L : this.ws.camps);
    this.clearHunters();
    if (k.prison) {
      p.x = k.prison.x + k.prison.w * 0.45;
      p.y = k.prison.y + k.prison.h * 0.5;
      this.setPrisonClosed(k, true);
    } else {
      p.x = k.x + 120;
      p.y = k.y + 120;
    }
    k.gm = { m: 'closed', u: this.time + 99999 };
    this.imprisoned = true;
    this.deniedFood = false;
    this.prisonGuardDeliveredDay = 0;
    this.prisonGuardVisitAt = this.time + 3.5;
    this.prisonBossCallAt = this.time + 11.5;

    // Assign a guard to walk up to the prison cell door to deliver daily rations
    for (const m of k.g) m.prisonGuard = false;
    const guard = k.g.find((m) => m.hp > 0 && !m.boss && !m.ov && !m.run);
    if (guard) guard.prisonGuard = true;

    this.capd = { g: k.g, cx: k.x, cy: k.y, c: k, t: 0 };
    this.bm = { c: k, done: 0, cur: null, tot: 3, ov: null };
    this.toast(`🚨 خطفوك وحطوك في حبس مقر ${k.name}! الحارس جاي لك بأكل وماء`);
  }

  // ===== Player Base (Identical to Gang HQ Compounds!) =====
  public baseMenu(): void {
    const p = this.player;
    if (!this.base) {
      const ok = p.inv.food >= 3 && p.inv.water >= 3;
      const noBaseOpts: DialogOption[] = [
        {
          label: `ابنِ مقرك الحصين هنا (3 أكل + 3 ماء)${ok ? '' : ' — ما يكفي'}`,
          action: () => {
            if (p.inv.food < 3 || p.inv.water < 3) {
              this.toast('تحتاج 3 أكل و3 ماء');
              return;
            }
            if (p.car) {
              this.toast('انزل من السيارة الأول');
              return;
            }
            if (p.y > SEAY - 390) {
              this.toast('ابعد عن البحر لبناء المقر');
              return;
            }
            // Check overlap with existing major buildings
            const overlap = this.ws.buildings.some(
              (b) => Math.abs(b.x + b.w / 2 - p.x) < 460 && Math.abs(b.y + b.h / 2 - p.y) < 390
            );
            if (overlap) {
              this.toast('المكان مزدحم بمباني أخرى — اذهب لمنطقة مفتوحة أو حديقة لبناء مقرك');
              return;
            }
            p.inv.food -= 3;
            p.inv.water -= 3;
            const myName = this.myGang ? this.myGang.name : `مقر ${this.charCfg.name}`;
            this.base = {
              id: 999,
              x: p.x,
              y: p.y,
              hw: 410,
              hh: 340,
              name: myName,
              col: '#2ecc71',
              boss: this.charCfg.name,
              g: [],
              owner: 'me',
              isPlayerBase: true,
              st: 0,
            };
            buildCompoundHQ(this.ws, this.base);
            // Position player safely inside the HQ courtyard
            p.x = this.base.x;
            p.y = this.base.y + 175;
            this.emitBaseEvent(this.base, false);
            this.toast('بنيت مقرك الحصين! (جدران، أبراج، بوابة، مبنى وأسرّة) — يمكنك الآن تأسيس عصابة أو تيم وخطف اللاعبين');
          },
        },
        {
          label: 'ℹ️ تأسيس العصابة والتيم والخطف يتطلب بناء مقر حصين أولاً',
          action: () => this.toast('اجمع 3 أكل و3 ماء وابنِ مقرك الحصين لتتمكن من تأسيس عصابة وخطف اللاعبين'),
        },
      ];
      if (this.remoteTeam) {
        noBaseOpts.push({
          label: `🚪 مغادرة التيم الحالي (${this.remoteTeam.gangName})`,
          action: () => {
            this.setRemoteTeam(null);
            this.cb.onGangLeave?.();
            this.toast('غادرت التيم');
          },
        });
      }
      this.openDialog('🏠 المقر الحصين والقيادة', noBaseOpts);
      return;
    }

    const d = dist(this.base.x, this.base.y, p.x, p.y);
    if (d > 420) {
      this.openDialog(`🏠 مقرك بعيد ${Math.round(d / 100) * 100} م`, [
        { label: 'وين المقر؟', action: () => this.toast(`المقر ناحية ${this.dirW(this.base!.x, this.base!.y)}`) },
      ]);
      return;
    }

    const b = this.base;
    const o: DialogOption[] = [];
    if (this.myGang || this.npcs.some((q) => q.mine)) {
      const members = this.npcs.filter((q) => q.hp > 0 && (q.mine || q.team));
      const totalMembers = members.length;
      const snipers = members.filter((m) => m.tacticalRole === 'sniper').length;
      const medics = members.filter((m) => m.tacticalRole === 'medic').length;
      const guards = members.filter((m) => m.tacticalRole === 'guard').length;
      const normals = totalMembers - snipers - medics - guards;
      const foodConsumption = (totalMembers * 0.4).toFixed(1);

      o.push({
        label: `📊 إحصائيات العصابة الحية (${totalMembers} أعضاء · استهلاك ~${foodConsumption} أكل/يوم)`,
        action: () => {
          this.openDialog(
            `📊 إحصائيات عصابتك الحية:\n\n• إجمالي الأعضاء: ${totalMembers}\n• معدل استهلاك الطعام: ~${foodConsumption} أكل يومياً\n• مخزن أكل المقر: ${b.st || 0}\n\n• توزيع الأدوار التكتيكية:\n  - 🎯 قناصة: ${snipers}\n  - 🩺 مسعفون: ${medics}\n  - 🛡 حراس: ${guards}\n  - 👤 عاديون: ${normals}`,
            [
              { label: '🎖 تعيين / تعديل الأدوار التكتيكية', action: () => this.openTacticalRolesMenu() },
              { label: '↩ رجوع لقائمة المقر', action: () => this.baseMenu() },
            ]
          );
        },
      });
      o.push({
        label: '📢 أوامر جماعية لكل أتباع العصابة (اتبعوني / احرسوا / جمعوا)',
        action: () => {
          this.openDialog('📢 الأوامر الجماعية للأتباع:', [
            { label: 'تعالوا ورائي جميعاً', action: () => this.gangGlobalCmd('follow') },
            { label: 'احرسوا هنا جميعاً', action: () => this.gangGlobalCmd('guard') },
            { label: 'ابحثوا عن موارد جميعاً', action: () => this.gangGlobalCmd('gather') },
          ]);
        },
      });
      o.push({
        label: '🎖 إدارة الأدوار التكتيكية لأعضاء العصابة (قناص، مسعف، حارس)',
        action: () => this.openTacticalRolesMenu(),
      });
      o.push({
        label: '🏋️ تدريب وترقية أعضاء العصابة (دقة التصويب / سرعة الجري / قوة التحمل)',
        action: () => this.openTrainingModal(),
      });
    }
    if (!this.myGang) {
      o.push({
        label: 'أسّس عصابتك الخاصة',
        action: () => {
          this.myGang = { name: `عصابة ${this.charCfg.name}`, col: '#2ecc71' };
          this.gangRank = 'boss';
          this.localTeamLeader = true;
          b.name = this.myGang.name;
          this.emitCampEvent(b);
          this.toast(`أسست ${this.myGang.name} — أنت الآن الزعيم! اخطف أو جنّد ناجين واسيطر على مقرات العصابات`);
        },
      });
    }
    o.push({
      label: `خزّن أغراضي (المخزن: ${b.st || 0})`,
      action: () => {
        let added = 0;
        for (const k of ['food', 'water', 'bandage', 'medkit'] as const) {
          added += p.inv[k] || 0;
          p.inv[k] = 0;
        }
        b.st = (b.st || 0) + added;
        this.toast(`تم التخزين (+${added})`);
      },
    });
    o.push({
      label: `اسحب موارد من المخزن (${b.st || 0})`,
      action: () => {
        if (!b.st) {
          this.toast('المخزن فاضي');
          return;
        }
        let n = Math.min(5, b.st);
        b.st -= n;
        while (n-- > 0) this.giveLoot(pick2(['food', 'water', 'bandage']));
        this.toast('سحبت موارد من المقر');
      },
    });
    o.push({
      label: b.gClosed ? 'افتح بوابة المقر' : 'اقفل بوابة المقر',
      action: () => {
        b.gm = { m: b.gClosed ? 'open' : 'closed', u: this.time + (b.gClosed ? 40 : 150) };
        this.toast(b.gClosed ? 'فتحت البوابة' : 'قفلت البوابة');
      },
    });
    if (b.prison) {
      const cellPrisoners = (b.prisoners || []).filter((m) => m.hp > 0 && m.prisonerCamp === b);
      const escapees = this.npcs.filter((m) => m.hp > 0 && m.escapedFrom === b);
      const caretakers = this.npcs.filter((m) => m.hp > 0 && m.mine && m.caretaker);
      o.push({
        label: `⛓ إدارة الحبس والأسرى (${cellPrisoners.length} أسير${escapees.length ? ` · ${escapees.length} هارب!` : ''})`,
        action: () => {
          const prOpts: DialogOption[] = [
            {
              label: b.prison!.closed ? '🔓 افتح باب الحبس' : '🔒 اقفل باب الحبس',
              action: () => {
                this.setPrisonClosed(b, !b.prison!.closed);
                sfx.lock();
                this.toast(b.prison!.closed ? 'قفلت باب الحبس' : 'فتحت باب الحبس');
              },
            },
            {
              label: caretakers.length
                ? `🥣 الحارس الموظف يطعم الأسرى يومياً (2 أكل + 2 ماء)`
                : '🥣 وظّف عضو يطعم الأسرى (2 ماء + 2 أكل يومياً)',
              action: () => {
                if (caretakers.length) {
                  this.toast('حارس الأسرى يعتني بالأسرى كل يوم تلقائياً');
                  return;
                }
                const cand = this.npcs.find((m) => m.hp > 0 && (m.mine || m.team) && !m.gatherTask && !m.chaseEscapee && !m.trainingTask);
                if (!cand) {
                  this.toast('جنّد عضو عصابة أولاً ثم وظّفه لإطعام الأسرى');
                  return;
                }
                cand.caretaker = true;
                cand.path = undefined;
                this.toast('🥣 تم توظيف عضو! سيطعم الأسرى 2 أكل و2 ماء كل يوم حتى لا يموتوا');
              },
            },
          ];
          if (cellPrisoners.length > 0) {
            prOpts.push({
              label: '🎯 أرسل أسير لمهمة جمع غرض',
              action: () =>
                this.openGatherItemPicker(
                  'اختر الغرض الذي يجمعه الأسير:',
                  [
                    ['food', '🥫 أكل معلب'],
                    ['water', '💧 قارورة ماء'],
                    ['scrap', '🔩 قطع غيار'],
                    ['ammo_p', '🔫 ذخيرة مسدس'],
                    ['bandage', '🩹 ضماد'],
                  ] as const,
                  (item, label) => this.dispatchPrisonerTask(cellPrisoners[0], b, item, label)
                ),
            });
          }
          if (escapees.length > 0) {
            prOpts.push({
              label: `🚓 أرسل عضو لإحضار الأسير الهارب (${escapees.length})`,
              action: () => {
                const hunter = this.npcs.find((m) => m.hp > 0 && (m.mine || m.team) && !m.chaseEscapee);
                if (!hunter) {
                  this.toast('لا يوجد عضو متاح حالياً — اذهب بنفسك أو جنّد عضواً');
                  return;
                }
                hunter.chaseEscapee = escapees[0];
                hunter.gatherTask = null;
                hunter.trainingTask = null;
                hunter.caretaker = false;
                hunter.path = undefined;
                this.toast('🚓 انطلق العضو لملاحقة الأسير الهارب وإرجاعه للحبس!');
              },
            });
          }
          this.openDialog(`⛓ حبس المقر — ${cellPrisoners.length} أسرى`, prOpts);
        },
      });
    }
    o.push({
      label: `🔧 اصنع فاتح أقفال (1 🔩 قطع غيار) [معك ${p.inv.lockpick}]`,
      action: () => {
        if (p.inv.scrap < 1) {
          this.toast('تحتاج 1 قطعة غيار سيارة');
          return;
        }
        p.inv.scrap--;
        p.inv.lockpick++;
        sfx.lock();
        this.toast('صنعت فاتح أقفال 🔓 يفتح السيارات والأبواب فوراً!');
      },
    });
    o.push({
      label: `استرح (+${Math.round(p.maxHp * 0.35)} صحة)`,
      action: () => {
        const healAmt = Math.round(p.maxHp * 0.35);
        p.hp = Math.min(p.maxHp, p.hp + healAmt);
        this.toast(`ارتحت في مقرك (+${healAmt} صحة)`);
      },
    });
    o.push({
      label: 'اهدم المقر',
      action: () => {
        if (b.fs) for (const s of b.fs) sDel(this.ws, s);
        if (b.gs) sDel(this.ws, b.gs);
        if (b.prison?.door) sDel(this.ws, b.prison.door);
        this.emitBaseEvent(b, true);
        this.base = null;
        this.localTeamLeader = false;
        this.myGang = null;
        if (this.gangRank === 'boss') this.gangRank = 'none';
        this.toast('هدمت المقر وتوقفت قيادة التيم/العصابة حتى تبني مقراً جديداً');
      },
    });

    this.openDialog(
      `🏠 ${this.myGang ? this.myGang.name : b.name} — ${this.npcs.filter((q) => q.mine).length} عضو`,
      o
    );
  }

  public getTrainingModalState(): TrainingModalState {
    const members = this.npcs.filter((q) => q.hp > 0 && (q.mine || q.team));
    return {
      gangName: this.myGang ? this.myGang.name : this.base ? this.base.name : 'العصابة',
      members: members.map((m, idx) => {
        this.ensureGangMemberMeta(m);
        return {
          id: m.id,
          name: m.name || `عضو #${idx + 1}`,
          tacticalRole: m.tacticalRole || 'none',
          hp: Math.ceil(m.hp),
          maxHp: m.maxHp,
          gun: !!(m.gun || m.arm === 'gun'),
          weaponName: m.wk && WEAPONS[m.wk] ? WEAPONS[m.wk].name : m.gun ? 'مسدس' : 'سلاح أبيض',
          training: { ...(m.training || { aim: 0, speed: 0, endurance: 0, missionsDone: 0 }) },
          activeTask: m.trainingTask
            ? { skill: m.trainingTask.skill, label: m.trainingTask.label, stage: m.trainingTask.stage }
            : null,
        };
      }),
    };
  }

  public openTrainingModal(): void {
    this.trainingModalOpen = true;
    this.cb.onTraining?.(this.getTrainingModalState());
  }

  public closeTrainingModal(): void {
    this.trainingModalOpen = false;
    this.cb.onTraining?.(null);
  }

  public startTrainingMission(memberId: number, skill: GangTrainingSkill): void {
    const m = this.npcs.find((q) => q.id === memberId && q.hp > 0 && (q.mine || q.team));
    if (!m) {
      this.toast('العضو غير متاح');
      return;
    }
    this.ensureGangMemberMeta(m);
    const tr = m.training!;
    if (m.trainingTask) {
      this.toast(`${m.name} يتدرب حالياً على مهمة أخرى`);
      return;
    }
    if (tr[skill] >= 5) {
      this.toast(`${m.name} وصل الحد الأقصى (5/5) في هذه المهارة!`);
      return;
    }
    const anchorX = this.base ? this.base.x : this.player.x;
    const anchorY = this.base ? this.base.y : this.player.y;
    let tx = clamp(anchorX + rnd(-190, 190), 120, WORLD - 120);
    let ty = clamp(anchorY + rnd(-150, 220), 120, SEAY - 120);
    for (let attempt = 0; attempt < 24; attempt++) {
      const ang = rnd(0, TAU);
      const rad = skill === 'speed' ? rnd(190, 290) : rnd(120, 220);
      const cx = clamp(anchorX + Math.cos(ang) * rad, 120, WORLD - 120);
      const cy = clamp(anchorY + Math.sin(ang) * rad, 120, SEAY - 120);
      if (solidFree(this.ws, cx, cy, 16)) {
        tx = cx;
        ty = cy;
        break;
      }
    }
    const labels: Record<GangTrainingSkill, string> = {
      aim: 'دقة التصويب 🎯',
      speed: 'سرعة الجري ⚡',
      endurance: 'قوة التحمل 🛡',
    };
    m.gatherTask = null;
    m.chaseEscapee = null;
    m.path = undefined;
    m.trainingTask = {
      skill,
      label: labels[skill],
      stage: 'go',
      tx,
      ty,
      timer: 4.5,
    };
    this.toast(`🏋️ انطلق ${m.name} في مهمة تدريبية: ${labels[skill]}`);
    if (this.trainingModalOpen) {
      this.cb.onTraining?.(this.getTrainingModalState());
    }
  }

  public gangGlobalCmd(cmd: 'follow' | 'guard' | 'gather'): void {
    const p = this.player;
    let count = 0;
    for (const q of this.npcs) {
      if (q.mine || q.team) {
        q.cmd = cmd;
        q.gx = p.x;
        q.gy = p.y;
        q.guardAnchor = cmd === 'guard' ? { x: p.x + rnd(-55, 55), y: p.y + rnd(-55, 55) } : null;
        q.path = undefined;
        count++;
      }
    }
    const names = { follow: 'الجميع يتبعك الآن', guard: 'الجميع يحرسون مكانهم', gather: 'الجميع يبحثون عن موارد' };
    this.toast(`📢 تم تطبيق الأمر على ${count} من الأعضاء: ${names[cmd]}`);
  }

  public openTacticalRolesMenu(): void {
    const members = this.npcs.filter((q) => q.hp > 0 && (q.mine || q.team));
    if (members.length === 0) {
      this.toast('ليس لديك أعضاء في عصابتك حالياً');
      return;
    }

    const applyRole = (m: NPC, role: 'sniper' | 'medic' | 'guard' | 'none') => {
      m.tacticalRole = role;
      m.path = undefined;
      if (role === 'guard') {
        const ax = this.base ? this.base.x + rnd(-110, 110) : this.player.x + rnd(-70, 70);
        const ay = this.base ? this.base.y + rnd(-80, 130) : this.player.y + rnd(-70, 70);
        m.guardAnchor = { x: ax, y: ay };
        m.gx = ax;
        m.gy = ay;
      }
    };

    const opts: DialogOption[] = [
      {
        label: '🎯 تعيين جميع الأعضاء كـ "قناصة" دفعة واحدة',
        action: () => {
          for (const m of members) applyRole(m, 'sniper');
          this.toast('تم تعيين جميع الأعضاء كقناصة 🎯');
          this.openTacticalRolesMenu();
        },
      },
      {
        label: '🩺 تعيين جميع الأعضاء كـ "مسعفين" دفعة واحدة',
        action: () => {
          for (const m of members) applyRole(m, 'medic');
          this.toast('تم تعيين جميع الأعضاء كمسعفين 🩺');
          this.openTacticalRolesMenu();
        },
      },
      {
        label: '🛡 تعيين جميع الأعضاء كـ "حراس" دفعة واحدة',
        action: () => {
          for (const m of members) applyRole(m, 'guard');
          this.toast('تم تعيين جميع الأعضاء كحراس 🛡');
          this.openTacticalRolesMenu();
        },
      },
      {
        label: '👤 إزالة الأدوار للجميع (أعضاء عاديون)',
        action: () => {
          for (const m of members) applyRole(m, 'none');
          this.toast('تمت إزالة الأدوار للجميع');
          this.openTacticalRolesMenu();
        },
      },
    ];

    for (let idx = 0; idx < members.length; idx++) {
      const m = members[idx];
      this.ensureGangMemberMeta(m);
      const roleLabel =
        m.tacticalRole === 'sniper'
          ? '🎯 قناص (+50% ضرر ومدى)'
          : m.tacticalRole === 'medic'
          ? '🩺 مسعف (معالجة تلقائية)'
          : m.tacticalRole === 'guard'
          ? '🛡 حارس (حماية وضرر أقل)'
          : '👤 عادي';
      opts.push({
        label: `${m.name || `عضو #${idx + 1}`} — ${roleLabel} (اضغط للتغيير)`,
        action: () => {
          this.openDialog(`اختر الدور التكتيكي للعضو ${m.name || `#${idx + 1}`}:\n• قناص: يلتزم بالمسافة البعيدة ويضاعف المدى والضرر.\n• مسعف: يتجه تلقائياً لعلاج المصابين ويساند الفريق.\n• حارس: يثبت في نقطة الحراسة ويتلقى نصف الضرر.`, [
            {
              label: '🎯 تعيين كـ "قناص" (مسافة بعيدة + ضرر مضاعف)',
              action: () => {
                applyRole(m, 'sniper');
                this.toast('تم تعيين العضو كـ "قناص" 🎯');
                this.openTacticalRolesMenu();
              },
            },
            {
              label: '🩺 تعيين كـ "مسعف" (يسعى لعلاج المصابين)',
              action: () => {
                applyRole(m, 'medic');
                this.toast('تم تعيين العضو كـ "مسعف" 🩺');
                this.openTacticalRolesMenu();
              },
            },
            {
              label: '🛡 تعيين كـ "حارس" (تثبيت وحماية المقر)',
              action: () => {
                applyRole(m, 'guard');
                this.toast('تم تعيين العضو كـ "حارس" 🛡');
                this.openTacticalRolesMenu();
              },
            },
            {
              label: '👤 إزالة الدور (عادي)',
              action: () => {
                applyRole(m, 'none');
                this.toast('تمت إزالة الدور التكتيكي');
                this.openTacticalRolesMenu();
              },
            },
            {
              label: '↩ رجوع لقائمة الأعضاء',
              action: () => this.openTacticalRolesMenu(),
            },
          ]);
        },
      });
    }

    opts.push({
      label: '🏠 العودة لقائمة المقر الرئيسية',
      action: () => this.baseMenu(),
    });

    this.openDialog('🎖 إدارة الأدوار التكتيكية (تعيين فردي أو جماعي)', opts);
  }

  // ===== Army Squad Commands =====
  public armyCmd(): void {
    const sqN = () => this.army.filter((q) => q.squad === 'me' && q.hp > 0).length;
    const setCmd = (c: 'follow' | 'guard' | 'attack') => {
      const p = this.player;
      for (const q of this.army) {
        if (q.squad === 'me') {
          q.cmd = c;
          q.gx = p.x;
          q.gy = p.y;
          q.said = 0;
        }
      }
      this.toast({ follow: 'الفرقة تتبعك', guard: 'الفرقة تحرس هنا', attack: 'الفرقة تهاجم أقرب عصابة!' }[c]);
    };

    this.openDialog(`🎖 فرقتك — ${sqN()} جندي`, [
      { label: 'اتبعوني', action: () => setCmd('follow') },
      { label: 'احرسوا هنا', action: () => setCmd('guard') },
      { label: 'هاجموا أقرب عصابة', action: () => setCmd('attack') },
      {
        label: 'جنّد 6 جنود إضافيين',
        action: () => {
          if (sqN() >= 24) {
            this.toast('الفرقة ممتلئة');
            return;
          }
          this.toast(`وصل ${this.spawnSquad(6)} جنود`);
        },
      },
      {
        label: 'اترك القيادة',
        action: () => {
          this.aRole = false;
          for (const q of this.army) {
            if (q.squad === 'me') {
              q.squad = undefined;
              q.sq = Math.floor(Math.random() * this.NSQ);
            }
          }
          this.toast('تركت القيادة');
        },
      },
    ]);
  }

  private spawnSquad(n: number): number {
    const p = this.player;
    let k = 0;
    for (let t = 0; t < 40 && k < n; t++) {
      const a = rnd(0, TAU);
      const r = rnd(110, 220);
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (y > SEAY - 60 || pointBlocked(this.ws, x, y, 14)) continue;
      const q = this.mkSoldier(x, y, 0, 1);
      q.squad = 'me';
      q.cmd = 'follow';
      q.gx = p.x;
      q.gy = p.y;
      q.face = a;
      this.army.push(q);
      k++;
    }
    return k;
  }

  private armyTalk(_q: NPC): void {
    if (this.charCfg.job !== 'soldier' && !this.aRole) {
      this.openDialog('جندي: "الجيش للجنود فقط — لازم تكون برتبة جندي"', []);
      return;
    }
    if (!this.aRole) {
      this.openDialog('جندي: "تبي تنضم للجيش وتقود فرقة؟"', [
        {
          label: 'انضم للجيش',
          action: () => {
            this.aRole = true;
            this.toast(`صرت قائد فرقة! وصل ${this.spawnSquad(10)} جنود — اضغط 🎖 للأوامر`);
          },
        },
      ]);
      return;
    }
    this.armyCmd();
  }

  private tvAct(t: TVObj): void {
    t.ch = (t.ch + 1) % (TVCH.length + 1);
    sfx.knock();
    this.toast(t.ch ? `قناة ${t.ch}: ${TVCH[t.ch - 1][0]}` : 'طفيت التلفزيون');
    if (t.ch && TVCH[t.ch - 1][0] === 'قناة الجيش') {
      this.aKnown = true;
      const lv = this.army.filter((q) => q.hp > 0).length;
      const dn = this.ws.camps.filter((c) => !c.owner && !c.g.some((z) => z.hp > 0)).length;
      this.openDialog(
        `📺 قناة الجيش — ${this.armyGo ? 'الجيش منتشر الآن' : 'الجيش يستعد للانتشار'} · الجنود: ${lv} · عصابات سقطت: ${dn}/${this.ws.camps.length} · مواقع القواعد والجنود ظهرت على الخريطة`,
        []
      );
    }
  }

  private radioAct(): void {
    const p = this.player;
    const L = this.npcs
      .filter((q) => q.sv && q.role === 'leader' && !q.team)
      .sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
    this.openDialog('📻 الراديو', [
      {
        label: 'استمع للبث',
        action: () =>
          this.toast(
            '📻 ' +
              pick2([
                'قائد ناجين يطلب مؤن، من يسمع؟',
                'احذروا العصابات على الطرق، تنصب كمائن للسيارات',
                'قواعد الجيش في الزوايا الأربع للماب تتجهز للهجوم',
              ])
          ),
      },
      {
        label: 'اطلب قائد ناجين',
        action: () => this.toast(L ? `📻 قائد ناجين ناحية ${this.dirW(L.x, L.y)}` : '📻 ما في رد'),
      },
    ]);
  }

  // ===== Main Update Loop =====
  public update(dt: number): void {
    const p = this.player;
    const sl = p.sleep;

    if (sl) {
      sl.t += dt;
      const k = Math.min(1, sl.t / sl.dur);
      this.time = sl.t0 + (sl.tgt - sl.t0) * k;
      p.hunger = Math.min(p.hunger, Math.max(12, sl.h0 - 30 * k));
      p.thirst = Math.min(p.thirst, Math.max(10, sl.th0 - 34 * k));
      if (p.inf == null) p.hp = Math.min(p.maxHp, p.hp + dt * 5);
      p.st = p.maxSt;
    } else {
      this.time += dt;
    }

    const diff = DIFFICULTIES[this.charCfg.difficulty || 'normal'];
    const phase = (this.time % DAY) / DAY;
    const day = this.curDay();
    this.night = phase > 0.66;
    this.dark = phase < 0.6 ? 0 : phase < 0.7 ? (phase - 0.6) / 0.1 : phase < 0.94 ? 1 : Math.max(0, 1 - (phase - 0.94) / 0.06);

    const canSpawnLocally = !this.isMpConnected || this.isMpHost;
    if (this.night && !this.wasNight) {
      this.toast('حلّ الليل... ظهر الزومبي بأعداد متوسطة');
      if (canSpawnLocally) {
        const initNight = Math.min(34, Math.round((14 + day) * diff.zCount));
        for (let k = 0; k < initNight; k++) this.spawnZombie(false);
      }
    }
    if (!this.night && this.wasNight) {
      this.zombies = [];
      this.toast(`طلع الصبح — اختفى الزومبي (اليوم ${day})`);
    }
    if (day > this.lastDay) {
      if (!(!this.night && this.wasNight)) {
        this.toast(`طلع الصبح — اليوم ${day}`);
      }
      this.lastDay = day;
      if (!this.night) this.zombies = [];
      if (day === 2) this.toast('انتبه: الجيش انتشر لمهاجمة عصابة كل يوم');
      if (day === 11) this.toast('⚠ اليوم 11: ظهر الزومبي السريع!');
      if (day === 21) this.toast('⚠ اليوم 21: ظهر الزومبي المتفجر!');
      if (day === 50) this.toast('☠ اليوم 50: ظهر الزومبي الضخم!');
    }
    this.wasNight = this.night;

    const rn = Math.sin(this.time / 97 + 1) > 0.6 ? 1 : 0;
    if (rn !== this.rain) {
      this.rain = rn;
      this.toast(this.rain ? 'بدأ المطر — الزومبي يسمعونك أقل' : 'توقف المطر');
    }

    // Poll connected PlayStation / HTML5 gamepads
    const pads = pollConnectedGamepads();
    this.connectedPads = pads.length;
    let p1Pad: PadState | null = null;
    let p2Pad: PadState | null = null;
    if (this.splitScreen) {
      if (this.p1ControlMode === 'pad0') {
        p1Pad = pads[0] || null;
        p2Pad = pads[1] || null;
      } else if (this.p1ControlMode === 'kb') {
        p1Pad = null;
        p2Pad = pads[0] || null;
      } else {
        if (pads.length >= 2) {
          p1Pad = pads[0];
          p2Pad = pads[1];
        } else {
          p1Pad = null;
          p2Pad = pads[0] || null;
        }
      }
    } else {
      p1Pad = pads[0] || null;
    }

    if (p1Pad) {
      if (p1Pad.interact) this.interact();
      if (p1Pad.door) this.doorAct();
      if (p1Pad.reload) this.reload();
      if (p1Pad.nextWeapon) this.cycleWeapon(1);
      if (p1Pad.push) this.push();
      if (p1Pad.sneak) this.sneakOn = !this.sneakOn;
      if (p1Pad.heal) this.heal();
      if (p1Pad.drink) this.drink();
      if (p1Pad.eat) this.eat();
      if (p1Pad.fuelOrSleep) {
        if (p.car) this.fuelAct();
        else this.sleepAct();
      }
      if (p1Pad.map) {
        this.bigMap = !this.bigMap;
        this.emitHud();
      }
      if (p1Pad.pause) {
        this.pause();
      }
    }

    // Player movement
    let mx = 0;
    let my = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) my -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) my += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) mx -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) mx += 1;
    if (this.sticks.move.id !== null) {
      mx = this.sticks.move.dx;
      my = this.sticks.move.dy;
    } else if (p1Pad && (Math.abs(p1Pad.moveX) > 0.1 || Math.abs(p1Pad.moveY) > 0.1)) {
      mx = p1Pad.moveX;
      my = p1Pad.moveY;
    }
    let ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
      ml = 1;
    }

    if (p.sleep) {
      if (ml > 0.25 || this.atkHeld || this.keys.Space || this.sticks.aim.id !== null || !!p1Pad?.atk) {
        p.sleep = null;
        this.toast('صحيت');
      } else {
        ml = 0;
        mx = my = 0;
      }
    }

    const wantSprint =
      (this.keys.ShiftLeft || this.keys.ShiftRight || this.sprintHeld || !!p1Pad?.sprint) &&
      ml > 0.2 &&
      p.st > 1 &&
      !(p.held && !p.car);
    p.sprinting = wantSprint;
    p.mv = ml > 0.05;
    p.sn =
      !wantSprint &&
      p.mv &&
      !!(this.sneakOn || this.keys.ControlLeft || this.keys.KeyC || (this.sticks.move.id !== null && ml < 0.55));

    if (wantSprint) {
      p.st -= (dt * 26) / (1 + 0.08 * p.sk.fit[0]);
      p.stDelay = 0.9;
      this.xp('fit', dt * 3);
    } else {
      p.stDelay -= dt;
      if (p.stDelay <= 0) p.st = Math.min(p.maxSt, p.st + dt * (p.maxSt > 200 ? 60 : 16));
    }
    p.st = Math.max(0, p.st);

    if (!sl) {
      p.hunger -= ((dt * 100) / 230) * (p.sprinting ? 1.4 : 1) * diff.drain;
      p.thirst -= ((dt * 100) / 170) * (p.sprinting ? 1.6 : 1) * diff.drain;
    }
    if (p.hunger <= 0) {
      p.hunger = 0;
      p.hp -= dt * 1.6;
    }
    if (p.thirst <= 0) {
      p.thirst = 0;
      p.hp -= dt * 2.2;
    }
    if (p.hunger > 60 && p.thirst > 60 && p.hp < p.maxHp && !p.bleed && p.inf == null) {
      p.hp = Math.min(p.maxHp, p.hp + dt * (p.maxHp > 150 ? 1.4 : 0.6));
    }
    if (p.bleed) {
      p.hp -= dt * 0.9;
      if (Math.random() < dt * 3) this.addBlood(p.x, p.y, 0.4);
    }
    if (p.fillH > 0) {
      const g = Math.min(p.fillH, dt * 3.5);
      p.fillH -= g;
      p.hunger = Math.min(100, p.hunger + g);
    }
    if (p.fillT > 0) {
      const g = Math.min(p.fillT, dt * 4);
      p.fillT -= g;
      p.thirst = Math.min(100, p.thirst + g);
    }
    if (p.inf != null && this.time - p.inf >= 3 * DAY) p.hp = 0;
    if (p.hunger < 25 && !this.warned.h) {
      this.warned.h = 1;
      this.toast('أنت جوعان! دوّر على أكل');
    }
    if (p.hunger > 40) this.warned.h = 0;
    if (p.thirst < 25 && !this.warned.t) {
      this.warned.t = 1;
      this.toast('أنت عطشان! دوّر على ماء');
    }
    if (p.thirst > 40) this.warned.t = 0;

    const wt =
      p.inv.food * 0.4 +
      p.inv.water * 0.6 +
      p.inv.bandage * 0.1 +
      p.inv.medkit * 0.5 +
      p.inv.fuel * 1.5 +
      p.inv.scrap * 0.8 +
      p.ammo.p * 0.02 +
      p.ammo.s * 0.04 +
      p.ammo.r * 0.03 +
      ORDER.reduce((a, k) => a + (k !== 'fists' && p.owned[k] ? (WEAPONS[k].type === 'gun' ? 2.5 : 1.2) : 0), 0);
    p.wt = wt;
    p.cap = 30 + p.sk.str[0] * 1.5 + (p.bag ? 12 : 0);

    const spd =
      PLAYER_BASE_SPEED *
      (p.sprinting ? 1.45 : 1) *
      (p.sn ? 0.55 : 1) *
      (wt > p.cap ? 0.8 : 1) *
      (p.bleed ? 0.9 : 1) *
      (p.hunger <= 0 || p.thirst <= 0 ? 0.75 : 1) *
      (p.held ? 0.4 : 1);

    const mlIn = ml;
    if (p.car) {
      this.driveCar(p.car, mx, my, ml, dt);
      ml = 0;
    } else {
      p.x += mx * spd * dt;
      p.y += my * spd * dt;
      collide(this.ws, p, p.r);
    }
    if (this.imprisoned && this.capd) {
      const kc = this.capd.c;
      if (kc.prison) {
        p.x = clamp(p.x, kc.prison.x + 26, kc.prison.x + kc.prison.w - 26);
        p.y = clamp(p.y, kc.prison.y + 26, kc.prison.y + kc.prison.h - 26);
      } else {
        p.x = clamp(p.x, kc.x - kc.hw + 44, kc.x + kc.hw - 44);
        p.y = clamp(p.y, kc.y - kc.hh + 44, kc.y + kc.hh - 44);
      }
    }
    if (p.kidnappedBy) {
      const kb = p.kidnappedBy;
      p.x = clamp(p.x, kb.cellX + 24, kb.cellX + kb.cellW - 24);
      p.y = clamp(p.y, kb.cellY + 24, kb.cellY + kb.cellH - 24);
    }

    const pw = p.walk;
    p.walk += dt * ml * (p.sprinting ? 16 : 10);
    if (ml > 0.2 && !p.sn && Math.floor(p.walk / 3.14) !== Math.floor(pw / 3.14)) sfx.step();

    if (p.rf) {
      const c = p.car;
      const pm = c ? this.nearPump(c.cx, c.cy, 95) : null;
      if (!c || !pm || c.sp > 25 || mlIn > 0.3 || c.fuel >= c.maxFuel || pm.f <= 0) {
        if (c && c.fuel >= c.maxFuel) this.toast('التانك اتملى ✓');
        else if (pm && pm.f <= 0) this.toast('الطلمبة فاضت');
        else if (c) this.toast('وقفت التعبئة');
        p.rf = false;
      } else {
        const g = Math.min(16 * dt, c.maxFuel - c.fuel, pm.f);
        c.fuel += g;
        pm.f -= g;
        p.rt = (p.rt || 0) - dt;
        if (p.rt <= 0) {
          p.rt = 0.35;
          sfx.pump();
          this.makeNoise(p.x, p.y, 170);
        }
      }
    }
    if (p.sprinting) this.makeNoise(p.x, p.y, 160);

    let attacking = false;
    const as = this.sticks.aim;
    if (as.id !== null && Math.hypot(as.dx, as.dy) > 0.25) {
      p.ang = Math.atan2(as.dy, as.dx);
      attacking = true;
    } else if (p1Pad && (p1Pad.aimActive || p1Pad.atk)) {
      if (p1Pad.aimActive) {
        p.ang = Math.atan2(p1Pad.aimY, p1Pad.aimX);
      } else if (ml > 0.15) {
        p.ang = Math.atan2(my, mx);
      }
      attacking = p1Pad.atk;
    } else if (this.atkHeld || this.keys.Space) {
      let n: Zombie | NPC | null = null;
      let nd = 300;
      for (const z of this.zombies) {
        const d = dist(p.x, p.y, z.x, z.y);
        if (d < nd) {
          nd = d;
          n = z;
        }
      }
      for (const b of this.npcs) {
        if (b.bandit && b.mode === 'fight') {
          const d = dist(p.x, p.y, b.x, b.y);
          if (d < nd) {
            nd = d;
            n = b;
          }
        }
      }
      if (n) p.ang = Math.atan2(n.y - p.y, n.x - p.x);
      attacking = true;
    } else if (this.mouse.active && !this.isTouch) {
      p.ang = Math.atan2(this.renderer.camY + this.mouse.y / this.zoom - p.y, this.renderer.camX + this.mouse.x / this.zoom - p.x);
      attacking = this.mouse.down;
    } else if (ml > 0.15) {
      p.ang = Math.atan2(my, mx);
    }

    if (p.car || this.dialogOpen || this.garageOpen || this.lootC) attacking = false;

    p.cd -= dt;
    p.swing -= dt;
    p.flash -= dt;
    p.hurt -= dt;
    p.pc = (p.pc || 0) - dt;
    p.wcd = (p.wcd || 0) - dt;

    for (const o of this.ws.winsA) {
      if (o.st === 'broken' && (p.wcd || 0) <= 0 && p.x + p.r > o.x && p.x - p.r < o.x + o.w && p.y + p.r > o.y && p.y - p.r < o.y + o.h) {
        p.wcd = 1.2;
        this.damagePlayer(9, false, 0);
        p.bleed = 1;
        sfx.glass();
        this.toast('القزاز جرحك! شيل القزاز قبل ما تدخل');
      }
    }
    this.shake = Math.max(0, this.shake - dt * 30);

    if (p.reload > 0) {
      p.reload -= dt;
      if (p.reload <= 0) {
        const w = WEAPONS[p.weapon];
        if (w.type === 'gun' && w.mag && w.ammo) {
          const magKey = p.weapon as keyof Player['mag'];
          const n = Math.min(w.mag - p.mag[magKey], p.ammo[w.ammo]);
          p.mag[magKey] += n;
          p.ammo[w.ammo] -= n;
        }
        p.reload = 0;
      }
    }

    if (p.search) {
      if (ml > 0.15 || attacking) {
        p.search = null;
        this.toast('توقف التفتيش');
      } else {
        p.search.t += dt;
        if (p.search.t >= p.search.dur) {
          const c = p.search.c;
          c.searched = true;
          p.search = null;
          const rolls = c.kind === 'crate' || c.kind === 'locker' || c.kind === 'shelf' ? Math.floor(rnd(2, 4)) : Math.floor(rnd(1, 3));
          c.loot = [];
          for (let i = 0; i < rolls; i++) {
            const k = pick(LOOT[c.kind]);
            if (k !== 'nothing' && !(k === 'water' && c.nowater)) c.loot.push(k);
          }
          if (c.loot.length) {
            sfx.pick();
            this.openLoot(c);
          } else {
            this.toast(`${CNAME[c.kind]} فاضية للأسف`);
          }
          if (this.isMpConnected && c.cid !== undefined) {
            this.cb.onWorldEvent?.({
              kind: 'container',
              cid: c.cid,
              searched: true,
              loot: c.loot ? [...c.loot] : [],
            });
          }
        }
      }
    }

    if (p.cs) {
      const q = p.cs;
      if (ml > 0.15 || attacking || p.hurt > 0.3) {
        p.cs = null;
        this.toast('توقفت');
      } else {
        q.t += dt;
        if (q.part === 'hot' && (q.nt = (q.nt || 0) - dt) <= 0) {
          q.nt = 0.7;
          this.makeNoise(p.x, p.y, 420);
          sfx.knock();
        }
        if (q.t >= q.dur) {
          p.cs = null;
          const c = q.c;
          if (q.part === 'hot') {
            c.hot = 1;
            this.enterCar(c);
          } else if (q.part === 'u') {
            c.su = 1;
            if (c.kl === 'u') {
              p.keys[c.id] = 1;
              sfx.pick();
              this.toast('لقيت مفتاح العربية تحتها!');
            } else {
              this.toast('ما في شي تحت العربية');
            }
          } else {
            c.st = 1;
            sfx.pick();
            if (c.kl === 't') {
              p.keys[c.id] = 1;
              this.toast('لقيت المفتاح في الشنطة!');
            } else {
              const g = this.giveLoot(pick(LOOT.crate));
              this.toast(g ? `في الشنطة: ${g} (مفيش مفتاح)` : 'الشنطة فاضية — مفيش مفتاح');
            }
          }
        }
      }
    }

    if (attacking && p.cd <= 0 && !p.search && !p.car) this.attack();

    // Update Zombies
    this.updateZombies(dt);

    // Update Bullets (ALL factions with strict wall blocking!)
    this.updateBullets(dt);

    // Update Remote Multiplayer Bullets (visual + solid blocking)
    for (const rb of this.remoteBullets) {
      rb.x += rb.vx * dt;
      rb.y += rb.vy * dt;
      rb.life -= dt;
      if (bulletBlocked(this.ws, rb.x, rb.y)) rb.life = 0;
    }
    this.remoteBullets = this.remoteBullets.filter((rb) => rb.life > 0);

    // Update Particles, Corpses & Damage numbers
    for (const q of this.parts) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const f = Math.max(0, 1 - dt * 5);
      q.vx *= f;
      q.vy *= f;
      q.life -= dt;
      if (q.rot !== undefined) q.rot += dt * 12;
    }
    this.parts = this.parts.filter((q) => q.life > 0);

    for (const c of this.corpses) c.t += dt;
    this.corpses = this.corpses.filter((c) => c.t < 12);

    for (let i = this.dmgN.length - 1; i >= 0; i--) {
      this.dmgN[i].t -= dt;
      this.dmgN[i].y -= 18 * dt;
      if (this.dmgN[i].t <= 0) this.dmgN.splice(i, 1);
    }

    // Spawn & Groan: No zombies in the morning/daytime, moderate zombies at night
    this.spawnT -= dt;
    if (!this.night) {
      if (this.zombies.length > 0) this.zombies = [];
    } else if (!this.isMpConnected || this.isMpHost) {
      const nightTarget = Math.round((day <= 10 ? Math.min(54, 34 + day * 2) : Math.min(82, 46 + Math.floor(day * 1.4))) * diff.zCount);
      if (this.spawnT <= 0) {
        this.spawnT = 0.65;
        if (this.zombies.length < nightTarget) {
          const n = this.zombies.length < nightTarget * 0.45 ? 2 : 1;
          for (let i = 0; i < n; i++) this.spawnZombie(false);
        }
      }
    }
    if (this.isMpConnected && this.isMpHost) {
      this.zSyncAcc += dt;
      if (this.zSyncAcc >= 0.14) {
        this.zSyncAcc = 0;
        this.cb.onZombiesSync?.(
          this.zombies.slice(0, 80).map((z) => ({
            id: z.id,
            x: Math.round(z.x),
            y: Math.round(z.y),
            type: z.type,
            hp: Math.round(z.hp),
            max: z.max,
            ang: Number(z.ang.toFixed(2)),
            alert: Number(z.alert.toFixed(2)),
          }))
        );
      }

      this.npcSyncAcc += dt;
      if (this.npcSyncAcc >= 0.18) {
        this.npcSyncAcc = 0;
        const focusPoints: Array<{ x: number; y: number }> = [{ x: p.x, y: p.y }];
        for (const rp of this.remotePlayers.values()) {
          focusPoints.push({ x: rp.x, y: rp.y });
        }
        const minDistToAnyPlayer = (x: number, y: number) => {
          let best = 1e9;
          for (const pt of focusPoints) {
            const d = Math.hypot(x - pt.x, y - pt.y);
            if (d < best) best = d;
          }
          return best;
        };
        const combined = [...this.npcs, ...this.army]
          .filter((q) => q.hp > 0)
          .sort((a, b) => minDistToAnyPlayer(a.x, a.y) - minDistToAnyPlayer(b.x, b.y))
          .slice(0, 180)
          .map(
            (q): NpcNetItem => ({
              id: q.id,
              x: Math.round(q.x),
              y: Math.round(q.y),
              hp: Math.round(q.hp),
              maxHp: q.maxHp,
              face: Number((q.face || 0).toFixed(2)),
              col: q.col,
              army: !!q.army,
              bandit: !!q.bandit,
              boss: q.boss ? 1 : 0,
              sv: q.sv ? 1 : 0,
              gun: !!q.gun,
              arm: q.arm ?? null,
              wk: q.wk ?? null,
              inside: !!q.inside,
              campId: q.cp ? q.cp.id : null,
              prisonCampId: q.prisonerCamp ? q.prisonerCamp.id : null,
              name: q.name,
              tacticalRole: q.tacticalRole,
              mode: q.mode ?? null,
              squad: q.squad,
            })
          );
        this.cb.onNpcsSync?.(combined, Array.from(this.deadNpcIds).slice(-600));
      }
    }

    this.groanT -= dt;
    if (this.groanT <= 0) {
      this.groanT = rnd(1.4, 3.4);
      let n: Zombie | null = null;
      let nd = 520;
      for (const z of this.zombies) {
        const d = dist(z.x, z.y, p.x, p.y);
        if (d < nd && (z.alert > 0 || Math.random() < 0.3)) {
          nd = d;
          n = z;
        }
      }
      if (n) sfx.groan(1 - nd / 520);
    }

    // Car alarms & upstairs check
    for (const c of this.ws.carsA) {
      if (c.alarm > 0) {
        c.alarm -= dt;
        c.an = (c.an || 0) - dt;
        if (c.an <= 0) {
          c.an = 0.6;
          this.makeNoise(c.cx, c.cy, 850);
          if (dist(c.cx, c.cy, p.x, p.y) < 700) sfx.alarm();
        }
      }
    }
    if (p.floor && !this.ws.buildings.some((b) => b.two && p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h)) {
      p.floor = 0;
    }

    // Pickup ground items
    this.items = this.items.filter((it) => {
      if (dist(it.x, it.y, p.x, p.y) < 24) {
        const g = this.giveLoot(it.k);
        if (g) {
          this.toast(`+ ${g}`);
          sfx.pick();
        }
        return false;
      }
      return true;
    });

    // Sleep finish
    if (p.sleep && !p.floor && this.zombies.some((z) => z.hp > 0 && z.alert > 0 && dist(z.x, z.y, p.x, p.y) < 220)) {
      p.sleep = null;
      this.toast('زومبي قريب! صحيت');
    }
    if (p.sleep && p.sleep.t >= p.sleep.dur) {
      p.sleep = null;
      this.toast(`صحيت الصبح — اليوم ${this.curDay()}`);
    }

    // Periodic NPC / Army / Gang / Car Passengers updates
    this.npcTickAcc += dt;
    if (this.npcTickAcc >= 0.05) {
      const ndt = this.npcTickAcc;
      this.npcTickAcc = 0;
      this.updateNPCsAndArmy(ndt);
    }

    this.slowTickAcc += dt;
    if (this.slowTickAcc >= 0.5) {
      const sdt = this.slowTickAcc;
      this.slowTickAcc = 0;
      this.updateSlowSystems(sdt);
    }

    if (this.splitScreen && this.player2) {
      this.updateSplitPlayer2(dt, p2Pad);
    }

    if (p.hp <= 0) {
      p.hp = 0;
      this.gameOver();
    }
  }

  private updateZombies(dt: number): void {
    const p = this.player;
    p.held = 0;

    for (const z of this.zombies) {
      if ((z.stun || 0) > 0) {
        z.bite = 0;
        z.stun = (z.stun || 0) - dt;
        z.x += z.kx * dt;
        z.y += z.ky * dt;
        const f0 = Math.max(0, 1 - dt * 5);
        z.kx *= f0;
        z.ky *= f0;
        collide(this.ws, z, z.r);
        continue;
      }

      z.atk -= dt;
      z.hit -= dt;
      z.alert -= dt;
      z.detour -= dt;

      if (z.bite > 0) {
        const okT = !p.floor && !p.car && p.hp > 0;
        if (!okT) {
          z.bite = 0;
          z.atk = 1;
        } else {
          z.bite -= dt;
          z.alert = Math.max(z.alert, 2);
          const bx = p.x - z.x;
          const by = p.y - z.y;
          const bd = Math.hypot(bx, by) || 1;
          const want = z.r + p.r - 4;
          z.ang = Math.atan2(by, bx);
          if (bd > want) {
            const k = Math.min(1, dt * 12);
            z.x += (bx / bd) * (bd - want) * k;
            z.y += (by / bd) * (bd - want) * k;
          }
          z.kx *= 0.5;
          z.ky *= 0.5;
          collide(this.ws, z, z.r);
          p.held = 1;
          z.bq -= dt;
          if (z.bq <= 0) {
            z.bq = 0.9;
            this.damagePlayer(z.T.dmg * 0.35, false, 0);
            sfx.bite();
            this.spurt(p.x, p.y, Math.atan2(p.y - z.y, p.x - z.x), 4, '#a01510', 110);
            this.addBlood(p.x, p.y, 0.4);
          }
          if (z.bite <= 0) z.atk = 1.4;
          continue;
        }
      }

      const d = p.floor ? 1e9 : Math.hypot(p.x - z.x, p.y - z.y);
      const dx = p.x - z.x;
      const dy = p.y - z.y;
      const front = Math.abs(angDiff(Math.atan2(dy, dx), z.ang)) < 1.25;
      const sense =
        (this.night ? 390 : 270) *
        (this.rain ? 0.8 : 1) *
        (p.sn ? (front ? 0.17 : 0) : p.mv ? 1 : 0.45) *
        (z.alert > 0 || front ? 1 : 0.35);

      if (d < sense || (p.sn && d < 30)) z.alert = Math.max(z.alert, 2.5);

      let a = z.wang;
      let s = z.idle ? 0 : z.speed * 0.35;
      if (z.alert > 0 && !p.floor) {
        a = Math.atan2(dy, dx);
        s = z.speed * (this.night ? 1.2 : 1);
      } else {
        z.wt -= dt;
        if (z.wt <= 0) {
          z.wt = rnd(1.5, 4);
          z.wang = rnd(0, TAU);
          z.idle = Math.random() < 0.4;
        }
        a = z.wang;
        s = z.idle ? 0 : z.speed * 0.35;
      }

      // If far from player, target nearby NPCs/Army/Bandits
      if (z.alert <= 0 && d > 420 && Math.abs(z.x - p.x) < 2200 && Math.abs(z.y - p.y) < 2200) {
        let bestN: NPC | null = null;
        let bd = 480;
        for (const q of this.npcs) {
          if (q.inside || q.hp <= 0) continue;
          const dq = dist(q.x, q.y, z.x, z.y);
          if (dq < bd) {
            bd = dq;
            bestN = q;
          }
        }
        for (const q of this.army) {
          if (q.inside || q.hp <= 0) continue;
          const dq = dist(q.x, q.y, z.x, z.y);
          if (dq < bd) {
            bd = dq;
            bestN = q;
          }
        }
        if (bestN && bd > 26) {
          a = Math.atan2(bestN.y - z.y, bestN.x - z.x);
          s = z.speed;
        }
      }

      if (z.detour > 0) a = z.dang;
      const ox = z.x;
      const oy = z.y;
      const inCar = !!p.car;
      const pr = inCar ? 30 : p.r;
      if (d > z.r + pr) {
        z.x += Math.cos(a) * s * dt;
        z.y += Math.sin(a) * s * dt;
      }
      z.x += z.kx * dt;
      z.y += z.ky * dt;
      const f = Math.max(0, 1 - dt * 9);
      z.kx *= f;
      z.ky *= f;
      collide(this.ws, z, z.r);

      // Zombies bash locked doors
      if (z.alert > 0) {
        for (const dr of this.ws.doorsA) {
          if (dr.st !== 'locked' || Math.abs(dr.x + dr.w / 2 - z.x) > 90 || Math.abs(dr.y + dr.h / 2 - z.y) > 90) continue;
          if (rectDist(z.x, z.y, dr) < z.r + 7) {
            dr.hp -= (z.T.dd || 10) * dt;
            z.dh = (z.dh || 0) - dt;
            if (z.dh < 0) {
              z.dh = 0.7;
              if (dist(z.x, z.y, p.x, p.y) < 450) sfx.knock();
            }
            if (dr.hp <= 0) this.breakDoor(dr);
          }
        }
      }

      z.ang += angDiff(z.alert > 0 && z.detour <= 0 ? Math.atan2(dy, dx) : a, z.ang) * Math.min(1, dt * 7);
      const moved = Math.hypot(z.x - ox, z.y - oy);
      if (s > 0 && z.detour <= 0 && d > z.r + pr + 4 && moved < s * dt * 0.35) {
        z.stuck += dt;
        if (z.stuck > 0.3) {
          z.detour = rnd(0.5, 1.1);
          z.dang = a + (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2);
          z.stuck = 0;
          z.wt = 0;
        }
      } else {
        z.stuck = 0;
      }

      if (d < z.r + pr + 6 && z.atk <= 0 && !p.floor) {
        if (inCar && p.car) {
          const c = p.car;
          if (c.gl > 0) {
            c.gl -= (z.T.dmg + 3) * (z.type === 'tank' ? 1.6 : 1);
            z.atk = 0.85;
            sfx.knock();
            this.shake = Math.max(this.shake, 3);
            if (c.gl <= 0) {
              c.gl = 0;
              this.toast('الزومبي كسروا زجاج العربية! اهرب بسرعة');
              sfx.glass();
              this.shards(c.cx - 20, c.cy - 12, 40, 24, '#bfe6f0', 14);
            } else if (!c.gw) {
              c.gw = 1;
              this.toast('الزومبي بيحاولوا يكسروا الزجاج... اهرب!');
            }
          } else {
            z.atk = 0.85;
            this.damagePlayer(z.T.dmg, z.type === 'tank', 1);
          }
        } else {
          z.bite = 3;
          z.bt = p;
          z.bq = 0.9;
          z.atk = 0;
          this.damagePlayer(z.T.dmg, z.type === 'tank', 1);
          sfx.bite();
          this.spurt(p.x, p.y, Math.atan2(p.y - z.y, p.x - z.x), 4, '#a01510', 110);
          this.addBlood(p.x, p.y, 0.4);
        }
      }
    }

    // Zombie-zombie separation
    for (let i = 0; i < this.zombies.length; i++) {
      for (let j = i + 1; j < this.zombies.length; j++) {
        const a = this.zombies[i];
        const b = this.zombies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const m = a.r + b.r;
        if (Math.abs(dx) > m || Math.abs(dy) > m) continue;
        const d = Math.hypot(dx, dy);
        if (d < m && d > 0) {
          const o = (m - d) / 2;
          a.x -= (dx / d) * o;
          a.y -= (dy / d) * o;
          b.x += (dx / d) * o;
          b.y += (dy / d) * o;
        }
      }
    }

    this.zombies = this.zombies.filter((z) => {
      if (z.hp <= 0) {
        this.kills++;
        if (z.type === 'bloat') this.explode(z.x, z.y);
        this.corpses.push({ x: z.x, y: z.y, a: z.ang, T: z.T, r: z.r, t: 0 });
        if (this.corpses.length > 40) this.corpses.shift();
        this.addBlood(z.x, z.y, z.type === 'tank' ? 2 : 1.3);
        const r = Math.random();
        let k: string | null = null;
        if (z.type === 'cop') k = r < 0.35 ? 'ammo_p' : r < 0.45 ? 'ammo_s' : r < 0.5 ? 'bandage' : null;
        else if (z.type === 'tank') k = r < 0.5 ? 'medkit' : 'food';
        else k = r < 0.08 ? 'food' : r < 0.2 ? 'water' : r < 0.25 ? 'ammo_p' : r < 0.28 ? 'bandage' : r < 0.3 ? 'ammo_s' : null;
        if (k) this.items.push({ x: z.x, y: z.y, k });
        return false;
      }
      return !(z.alert <= 0 && z.type !== 'cop' && dist(z.x, z.y, p.x, p.y) > 1800);
    });
  }

  private updateBullets(dt: number): void {
    const p = this.player;
    const SUB_STEPS = 4;
    for (const b of this.bullets) {
      for (let s = 0; s < SUB_STEPS && b.life > 0; s++) {
        b.x += (b.vx * dt) / SUB_STEPS;
        b.y += (b.vy * dt) / SUB_STEPS;

        // Shatter glass windows on bullet impact
        for (const o of this.ws.winsA) {
          if (o.st === 'glass' && b.x > o.x && b.x < o.x + o.w && b.y > o.y && b.y < o.y + o.h) {
            this.breakWin(o);
          }
        }

        // Strict wall / closed door / HQ wall / car blocking!
        const hitSolid = bulletBlocked(this.ws, b.x, b.y);
        if (hitSolid) {
          b.life = 0;
          this.spurt(b.x, b.y, Math.atan2(-b.vy, -b.vx), 3, '#ffb84d', 120);
          if (hitSolid.kind === 'car') {
            const car = hitSolid as Car;
            if (!car.dead) {
              car.hp = Math.max(1, car.hp - 3);
            }
          }
          break;
        }

        const bAng = Math.atan2(b.vy, b.vx);

        // Zombie hits
        for (const z of this.zombies) {
          if (z.hp > 0 && dist(b.x, b.y, z.x, z.y) < z.r + 3) {
            this.hurtZombie(z, b.dmg, bAng, 75);
            if (b.owner === 'player') this.xp('aim', 1);
            b.life = 0;
            break;
          }
        }
        if (b.life <= 0) break;

        // Hit Player (from hostile bandits / army / defending survivors)
        if (b.owner !== 'player' && !p.floor && p.hp > 0) {
          const canHitPlayer =
            b.owner === 'bandit'
              ? !(b.campId && ((p.gang && p.gang.id === b.campId) || this.ws.camps.some((c) => c.id === b.campId && c.truce)))
              : b.owner === 'army'
              ? !!(p.gang || this.myGang) && !this.aRole
              : !!(b.shooter && (b.shooter.def || 0) > 0);
          if (canHitPlayer && dist(b.x, b.y, p.x, p.y) < (p.car ? 24 : p.r + 2)) {
            const bScale = DIFFICULTIES[this.charCfg.difficulty || 'normal'].bDmg;
            this.damagePlayer(b.dmg * bScale * (p.car ? 0.45 : 0.65), false, 0, b.shooter || null);
            b.life = 0;
            break;
          }
        }

        // Hit NPCs (Bandits, Survivors)
        for (const q of this.npcs) {
          if (q.inside || q.hp <= 0 || q === b.shooter) continue;
          if (b.owner === 'bandit' && q.bandit && (!b.campId || !q.cp || b.campId === q.cp.id)) continue;
          if (b.owner === 'survivor' && !q.bandit && !q.def) continue;
          if (dist(b.x, b.y, q.x, q.y) < 14) {
            this.hurtNPC(q, b.dmg, bAng, b.owner === 'player');
            b.life = 0;
            break;
          }
        }
        if (b.life <= 0) break;

        // Hit Army Soldiers (from Bandits / Gang defenders / Player / Player Team)
        if (
          b.owner === 'bandit' ||
          b.owner === 'player' ||
          (b.owner === 'survivor' && !!(b.shooter?.mine || b.shooter?.team))
        ) {
          for (const q of this.army) {
            if (q.inside || q.hp <= 0) continue;
            if ((b.owner === 'player' || b.owner === 'survivor') && q.squad === 'me') continue;
            if (dist(b.x, b.y, q.x, q.y) < 14) {
              this.hurtNPC(q, b.dmg, bAng, b.owner === 'player');
              b.life = 0;
              break;
            }
          }
        }
        if (b.life <= 0) break;

        // Hit Remote Multiplayer Players (from local player bullets, skip teammates)
        if (b.owner === 'player' && this.remotePlayers.size > 0) {
          for (const rp of this.remotePlayers.values()) {
            if (rp.hp <= 0 || rp.floor !== p.floor || this.isTeammate(rp)) continue;
            if (dist(b.x, b.y, rp.x, rp.y) < (rp.inCar ? 24 : 16)) {
              this.spurt(rp.x, rp.y, bAng, 5, '#b01814', 150);
              this.cb.onRemotePlayerHit?.(rp.id, Math.round(b.dmg));
              b.life = 0;
              break;
            }
          }
        }
      }
      b.life -= dt;
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  private updateNPCsAndArmy(dt: number): void {
    const p = this.player;
    const PD = WEAPONS.pistol.dmg;

    if (this.isMpConnected && !this.isMpHost) {
      for (const q of this.npcs) {
        q.ph += dt * 4;
      }
      for (const q of this.army) {
        q.ph += dt * 4;
      }
      return;
    }

    // 1. Update Civilian Survivors & Bandits (only within active range of player or active raids)
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const q = this.npcs[i];
      if (q.hp <= 0) {
        this.killNPC(q);
        continue;
      }
      const nearPlayer = Math.abs(q.x - p.x) < 1700 && Math.abs(q.y - p.y) < 1700;
      const inActiveRaid = !!(this.armyTgt && q.cp === this.armyTgt);
      const hasActiveTask = !!(
        q.hunter ||
        q.run ||
        q.gatherTask ||
        q.prisonTask ||
        q.trainingTask ||
        q.chaseEscapee ||
        q.escapedFrom ||
        q.wantsToJoin ||
        q.caretaker
      );
      if (!nearPlayer && !inActiveRaid && !hasActiveTask) continue;

      if (q.inside) {
        if (!this.night) q.inside = false;
        continue;
      }
      if (q.tr) {
        q.tr.t -= dt;
        if (q.tr.t <= 0) q.tr = null;
      }
      q.cd -= dt;
      q.ph += dt * 5;
      if (q.pause > 0) {
        q.pause -= dt;
        continue;
      }

      // Zombie melee against NPC
      let zNear: Zombie | null = null;
      let zd = 30;
      for (const z of this.zombies) {
        if (Math.abs(z.x - q.x) > 36 || Math.abs(z.y - q.y) > 36) continue;
        const d = dist(z.x, z.y, q.x, q.y);
        if (d < zd) {
          zd = d;
          zNear = z;
        }
      }
      if (zNear) {
        q.zc = (q.zc || 0) - dt;
        if (q.zc <= 0) {
          q.zc = 0.7;
          q.hp -= (zNear.T.dmg || 8) * 0.85;
          this.spurt(q.x, q.y, Math.atan2(q.y - zNear.y, q.x - zNear.x), 3, '#8d1410', 140);
          if (q.hp <= 0) {
            this.killNPC(q);
            continue;
          }
        }
      }

      // Search-party hunter AI (looking for escaped prisoner!)
      if (q.hunter && this.huntedByCamp) {
        const d = dist(q.x, q.y, p.x, p.y);
        if (d > 110) {
          this.navigateNPC(q, p.x, p.y, PLAYER_BASE_SPEED * 0.92, dt);
        } else {
          q.face = Math.atan2(p.y - q.y, p.x - q.x);
        }
        if (
          d < 175 &&
          !this.dialogOpen &&
          this.time >= this.huntDialogAt &&
          hasLineOfSight(this.ws, q.x, q.y, p.x, p.y)
        ) {
          if (p.car) p.car.sp = 0;
          this.huntDialogAt = this.time + 16;
          const camp = this.huntedByCamp;
          this.openDialog(`🚨 دورية البحث من ${camp.name} لاقتك: "هربت من المهمة؟!"`, [
            {
              label: '⚔ قاومهم!',
              action: () => {
                for (const h of this.hunterGroup) {
                  if (h.hp > 0) {
                    h.hunter = false;
                    h.mode = 'fight';
                  }
                }
                this.hunterGroup = [];
                this.huntedByCamp = null;
                sfx.alarm();
                this.toast('⚔ قاومت دورية البحث — قاتلهم!');
              },
            },
            {
              label: '🏳 سلّم نفسك للعصابة',
              action: () => {
                this.clearHunters();
                this.kidnap(camp);
              },
            },
          ]);
        }
        continue;
      }

      // 4-member camp resource patrol movement
      if (q.run && q.cp?.patrolRun) {
        const pr = q.cp.patrolRun;
        const tx = pr.stage === 'back' ? q.cp.x : pr.tg.x + pr.tg.w / 2;
        const ty = pr.stage === 'back' ? q.cp.y + 80 : pr.tg.y + pr.tg.h / 2;
        if (pr.stage !== 'loot' && dist(q.x, q.y, tx, ty) > 48) {
          this.navigateNPC(q, tx, ty, PLAYER_BASE_SPEED * 0.85, dt);
        }
        continue;
      }

      // Overseer logic when kidnapped
      if (q.ov && this.capd) {
        const d = dist(q.x, q.y, p.x, p.y);
        const a = Math.atan2(p.y - q.y, p.x - q.x);
        q.face = a;
        if (d > 230) this.navigateNPC(q, p.x, p.y, PLAYER_BASE_SPEED * 0.85, dt);
        if (d < 430 && q.cd <= 0 && !p.car && hasLineOfSight(this.ws, q.x, q.y, p.x, p.y)) {
          q.cd = 1.9;
          this.fireBullet(q.x, q.y, a + rnd(-0.08, 0.08), 850, 10, 'bandit', q.cp?.id, q);
          this.makeNoise(q.x, q.y, 450);
          if (dist(q.x, q.y, p.x, p.y) < 700) sfx.pistol();
        }
        continue;
      }

      // Bandit / Gang AI (Including Active Defense Against Army!)
      if (q.bandit) {
        if (q.mode === 'flee') {
          q.fl = (q.fl || 0) - dt;
          if (q.fl <= 0) {
            q.mode = null;
            continue;
          }
          const a = Math.atan2(p.y - q.y, p.x - q.x);
          q.face = a + Math.PI;
          this.moveNPC(q, -Math.cos(a), -Math.sin(a), PLAYER_BASE_SPEED, dt);
          continue;
        }

        // Gangs hate the Army and shoot-on-sight to kill them!
        let enemyArmy: NPC | null = null;
        let armyDist = 780;
        for (const sol of this.army) {
          if (sol.hp <= 0 || Math.abs(sol.x - q.x) > armyDist || Math.abs(sol.y - q.y) > armyDist) continue;
          const d = dist(sol.x, sol.y, q.x, q.y);
          if (d < armyDist) {
            armyDist = d;
            enemyArmy = sol;
          }
        }

        if (enemyArmy) {
          if (q.cp) q.cp.underAttack = this.time + 12;
          const a = Math.atan2(enemyArmy.y - q.y, enemyArmy.x - q.x);
          q.face = a;
          const los = hasLineOfSight(this.ws, q.x, q.y, enemyArmy.x, enemyArmy.y);
          if (q.gun && armyDist < 450 && los) {
            if (q.cd <= 0) {
              q.cd = 0.68;
              this.fireBullet(q.x, q.y, a + rnd(-0.04, 0.04), 900, 26, 'bandit', q.cp?.id, q);
              this.makeNoise(q.x, q.y, 480);
              if (dist(q.x, q.y, p.x, p.y) < 700) sfx.pistol();
            }
          } else if (armyDist > (q.gun ? 200 : 26)) {
            this.navigateNPC(q, enemyArmy.x, enemyArmy.y, PLAYER_BASE_SPEED * 1.04, dt);
          } else if (!q.gun && q.cd <= 0 && armyDist <= 34 && los) {
            q.cd = 0.75;
            this.hurtNPC(enemyArmy, 18, a, false);
            if (dist(q.x, q.y, p.x, p.y) < 400) sfx.hit();
          }
          continue;
        }

        // Player threat/fight logic (or if gang member is ordered to defend player boss!)
        if (this.isGangBoss() && p.gang === q.cp && this.lastPlayerAttacker && this.lastPlayerAttacker.until > this.time && this.lastPlayerAttacker.npc.hp > 0 && this.lastPlayerAttacker.npc !== q) {
          const att = this.lastPlayerAttacker.npc;
          const da = dist(q.x, q.y, att.x, att.y);
          if (da < 950) {
            const aa = Math.atan2(att.y - q.y, att.x - q.x);
            q.face = aa;
            const losA = hasLineOfSight(this.ws, q.x, q.y, att.x, att.y);
            if (q.gun && da < 450 && losA) {
              if (q.cd <= 0) {
                q.cd = 0.7;
                this.fireBullet(q.x, q.y, aa + rnd(-0.04, 0.04), 900, 22, 'bandit', q.cp?.id, q);
                this.makeNoise(q.x, q.y, 420);
              }
            } else if (da > (q.gun ? 200 : 28)) {
              this.navigateNPC(q, att.x, att.y, PLAYER_BASE_SPEED * 1.05, dt);
            } else if (!q.gun && q.cd <= 0 && losA) {
              q.cd = 0.75;
              this.hurtNPC(att, 18, aa, false);
            }
            continue;
          }
        }

        const dp = dist(q.x, q.y, p.x, p.y);
        const ap = Math.atan2(p.y - q.y, p.x - q.x);
        if (q.mode === 'fight' && p.gang !== q.cp) {
          q.face = ap;
          const los = hasLineOfSight(this.ws, q.x, q.y, p.x, p.y);
          if (q.gun && dp > 70 && dp < 460 && los) {
            if (q.cd <= 0 && !p.floor) {
              q.cd = q.boss ? 0.65 : 1.0;
              this.fireBullet(q.x, q.y, ap + rnd(-0.07, 0.07), 860, q.boss ? 16 : 12, 'bandit', q.cp?.id, q);
              this.makeNoise(q.x, q.y, 480);
              if (dist(q.x, q.y, p.x, p.y) < 700) sfx.pistol();
            }
          } else if (dp > 28) {
            this.navigateNPC(q, p.x, p.y, PLAYER_BASE_SPEED * 0.95, dt);
          } else if (q.cd <= 0 && !p.car && !p.floor && los) {
            q.cd = 0.85;
            this.damagePlayer(9, false, 0, q);
          }
          if (dp > 950) q.mode = null;
          continue;
        }

        if (q.mode === 'threat') {
          q.face = ap;
          q.t = (q.t || 0) - dt;
          if (p.car || dp > 440 || p.gang === q.cp) {
            q.mode = null;
            continue;
          }
          if (dp > 110) this.navigateNPC(q, p.x, p.y, PLAYER_BASE_SPEED * 0.78, dt);
          if ((q.t || 0) <= 0) {
            this.robPlayerByBandit();
            q.mode = 'flee';
            q.fl = 10;
          }
          continue;
        }

        if (!q.camp && !q.amb && !q.cp?.truce && !p.car && p.gang !== q.cp && dp < (this.night ? 250 : 320) && Math.abs(angDiff(ap, q.face)) < 1.2 && hasLineOfSight(this.ws, q.x, q.y, p.x, p.y)) {
          q.mode = 'threat';
          q.t = 4;
          this.toast('عصابة! سلّم أغراضك أو قاومهم');
          continue;
        }

        // Also shoot zombies that get close to gang HQs
        let zTarget: Zombie | null = null;
        let zDist = 280;
        for (const z of this.zombies) {
          if (z.hp <= 0 || Math.abs(z.x - q.x) > zDist || Math.abs(z.y - q.y) > zDist) continue;
          const d = dist(z.x, z.y, q.x, q.y);
          if (d < zDist) {
            zDist = d;
            zTarget = z;
          }
        }
        if (zTarget && q.gun && hasLineOfSight(this.ws, q.x, q.y, zTarget.x, zTarget.y)) {
          const za = Math.atan2(zTarget.y - q.y, zTarget.x - q.x);
          q.face = za;
          if (q.cd <= 0) {
            q.cd = 0.9;
            this.fireBullet(q.x, q.y, za, 860, 26, 'bandit', q.cp?.id, q);
            this.makeNoise(q.x, q.y, 400);
          }
          continue;
        }

        // Guard delivering daily food/water to the player in the prison cell
        if (q.prisonGuard && q.cp?.prison && this.imprisoned && this.capd?.c === q.cp) {
          const pr = q.cp.prison;
          const tx = pr.x + pr.w + 20;
          const ty = pr.y + pr.h / 2;
          const d = dist(q.x, q.y, tx, ty);
          if (d > 22) {
            this.navigateNPC(q, tx, ty, PLAYER_BASE_SPEED * 0.85, dt);
          } else {
            q.face = Math.PI;
            if (this.curDay() > this.prisonGuardDeliveredDay) {
              this.deliverPrisonRations(q.cp);
            }
          }
          continue;
        }

        // Patrol inside their camp courtyard (avoiding prison cell)
        if (q.camp && q.cp && !q.run) {
          const c = q.cp;
          if (!q.pw || dist(q.x, q.y, q.pw.x, q.pw.y) < 16 || (q.pt = (q.pt || 0) + dt) > 7) {
            q.pt = 0;
            let px = c.x + rnd(-c.hw + 55, c.hw - 55);
            let py = c.y + rnd(-c.hh + 55, c.hh - 55);
            if (c.prison && px > c.prison.x - 16 && px < c.prison.x + c.prison.w + 16 && py > c.prison.y - 16 && py < c.prison.y + c.prison.h + 16) {
              px = c.x + rnd(40, c.hw - 55);
            }
            q.pw = { x: px, y: py };
            q.wait = Math.random() < 0.45 ? rnd(1, 3) : 0;
          }
          if ((q.wait || 0) > 0) {
            q.wait = (q.wait || 0) - dt;
          } else {
            const a = Math.atan2(q.pw.y - q.y, q.pw.x - q.x);
            q.face = a;
            this.moveNPC(q, Math.cos(a), Math.sin(a), 65, dt);
          }
          continue;
        }
        if (q.dx || q.dy) {
          q.face = Math.atan2(q.dy || 0, q.dx || 0);
          this.moveNPC(q, q.dx || 0, q.dy || 0, 72, dt);
          if (q.x < 100 || q.x > WORLD - 100) q.dx = -(q.dx || 1);
          if (q.y < 100 || q.y > SEAY - 100) q.dy = -(q.dy || 1);
        }
        continue;
      }

      // Kidnapped Survivor Prisoner inside HQ prison cell
      if (q.prisonerCamp) {
        const pr = q.prisonerCamp.prison;
        if (pr) {
          q.x = clamp(q.x, pr.x + 24, pr.x + pr.w - 24);
          q.y = clamp(q.y, pr.y + 24, pr.y + pr.h - 24);
          if ((q.wait || 0) > 0) {
            q.wait = (q.wait || 0) - dt;
          } else if (!q.pw || dist(q.x, q.y, q.pw.x, q.pw.y) < 12) {
            q.pw = { x: pr.x + rnd(32, pr.w - 32), y: pr.y + rnd(32, pr.h - 32) };
            q.wait = rnd(1.5, 4);
          } else {
            const a = Math.atan2(q.pw.y - q.y, q.pw.x - q.x);
            q.face = a;
            this.moveNPC(q, Math.cos(a), Math.sin(a), 32, dt);
          }
        }
        continue;
      }

      // Civilian Survivor / Player Team / Player Gang Member AI
      if (q.def && q.def > 0) {
        q.def -= dt;
        if (q.def <= 0) {
          q.mode = 'flee';
          q.fl = 8;
          continue;
        }
        const d = dist(q.x, q.y, p.x, p.y);
        const a = Math.atan2(p.y - q.y, p.x - q.x);
        q.face = a;
        if (q.arm === 'gun' && (q.am || 0) > 0 && d < 320 && hasLineOfSight(this.ws, q.x, q.y, p.x, p.y)) {
          if (q.cd <= 0) {
            q.cd = 0.9;
            q.am = (q.am || 1) - 1;
            this.fireBullet(q.x, q.y, a + rnd(-0.06, 0.06), 860, PD * 0.65, 'survivor', undefined, q);
            this.makeNoise(q.x, q.y, 400);
            if (dist(q.x, q.y, p.x, p.y) < 700) sfx.pistol();
          }
        } else {
          if (d > 38) this.moveNPC(q, Math.cos(a), Math.sin(a), PLAYER_BASE_SPEED, dt);
          else if (q.cd <= 0) {
            q.cd = 0.8;
            this.damagePlayer(10, false, 0, q);
          }
        }
        continue;
      }

      // Active Training Mission execution for gang members!
      if ((q.mine || q.team) && q.trainingTask) {
        this.ensureGangMemberMeta(q);
        const tt = q.trainingTask;
        const memberSpeed = PLAYER_BASE_SPEED * (1 + (q.training?.speed || 0) * 0.1) * (tt.skill === 'speed' ? 1.15 : 1.0);
        if (tt.stage === 'go') {
          if (dist(q.x, q.y, tt.tx, tt.ty) < 34) {
            tt.stage = 'drill';
            tt.timer = 4.2;
            if (this.trainingModalOpen) this.cb.onTraining?.(this.getTrainingModalState());
          } else {
            this.navigateNPC(q, tt.tx, tt.ty, memberSpeed, dt);
          }
        } else if (tt.stage === 'drill') {
          tt.timer -= dt;
          q.face += dt * (tt.skill === 'speed' ? 6 : 2.5);
          if (tt.skill === 'aim' && q.cd <= 0) {
            q.cd = 0.7;
            this.spurt(q.x + Math.cos(q.face) * 14, q.y + Math.sin(q.face) * 14, q.face, 3, '#ffd43b', 180);
          }
          if (tt.timer <= 0) {
            tt.stage = 'return';
            q.path = undefined;
            if (this.trainingModalOpen) this.cb.onTraining?.(this.getTrainingModalState());
          }
        } else if (tt.stage === 'return') {
          const rx = this.base ? this.base.x : p.x;
          const ry = this.base ? this.base.y + 90 : p.y;
          if (dist(q.x, q.y, rx, ry) < 95 || dist(q.x, q.y, p.x, p.y) < 85) {
            const tr = q.training!;
            tr.missionsDone++;
            tr[tt.skill] = Math.min(5, tr[tt.skill] + 1);
            if (tt.skill === 'endurance') {
              q.maxHp += 25;
              q.hp = q.maxHp;
            } else {
              q.hp = Math.min(q.maxHp, q.hp + 20);
            }
            const doneLabel = tt.label;
            q.trainingTask = null;
            q.path = undefined;
            sfx.pick();
            this.toast(`🏆 أتم ${q.name} مهمة التدريب! تطورت مهارة ${doneLabel} (${tr[tt.skill]}/5 · مهام منجزة: ${tr.missionsDone})`);
            if (this.trainingModalOpen) this.cb.onTraining?.(this.getTrainingModalState());
          } else {
            this.navigateNPC(q, rx, ry, memberSpeed, dt);
          }
        }
        continue;
      }

      // Player's Gang / Team: Boss Defense, Strict Tactical Roles, & Hating/Killing Army!
      if (q.mine || q.team) {
        this.ensureGangMemberMeta(q);
        const tr = q.training || { aim: 0, speed: 0, endurance: 0, missionsDone: 0 };
        const memberSpeed = PLAYER_BASE_SPEED * (1 + tr.speed * 0.1);
        const aimSpread = Math.max(0.01, 0.055 - tr.aim * 0.009);
        const aimDmgMult = 1 + tr.aim * 0.12;
        const aimRangeBonus = tr.aim * 35;

        // Tactical Medic Priority: actively seek and heal wounded player or gang members without getting distracted
        if (q.tacticalRole === 'medic') {
          q.cd2 = (q.cd2 || 0) - dt;
          let woundedTarget: { x: number; y: number; isPlayer: boolean; npc?: NPC; ratio: number } | null = null;
          if (p.hp < p.maxHp * 0.9 && !p.car && !p.floor) {
            woundedTarget = { x: p.x, y: p.y, isPlayer: true, ratio: p.hp / p.maxHp };
          }
          for (const m of this.npcs) {
            if ((m.mine || m.team) && m.hp > 0 && m.hp < m.maxHp * 0.88 && dist(q.x, q.y, m.x, m.y) < 700) {
              const r = m.hp / m.maxHp;
              if (!woundedTarget || r < woundedTarget.ratio) {
                woundedTarget = { x: m.x, y: m.y, isPlayer: false, npc: m, ratio: r };
              }
            }
          }
          if (woundedTarget) {
            const dw = dist(q.x, q.y, woundedTarget.x, woundedTarget.y);
            if (dw <= 125 && q.cd2 <= 0) {
              q.cd2 = 2.8;
              const healAmt = 10 + tr.endurance * 2;
              if (woundedTarget.isPlayer) {
                p.hp = Math.min(p.maxHp, p.hp + healAmt);
                this.dmgN.push({ x: p.x, y: p.y - 16, v: healAmt, t: 0.7, col: '#69db7c' });
                this.toast(`🩺 المسعف ${q.name} عالجك (+${healAmt} صحة)`);
              } else if (woundedTarget.npc) {
                woundedTarget.npc.hp = Math.min(woundedTarget.npc.maxHp, woundedTarget.npc.hp + healAmt);
                this.dmgN.push({ x: woundedTarget.npc.x, y: woundedTarget.npc.y - 16, v: healAmt, t: 0.7, col: '#69db7c' });
              }
            } else if (dw > 95) {
              this.navigateNPC(q, woundedTarget.x, woundedTarget.y, memberSpeed * 1.08, dt);
              continue;
            }
          }
        }

        // Priority 1: Boss Defense ("لو كنت رئيس واحد هاجمني العصابه تهاجمه")
        let threat: NPC | null = null;
        let td = (q.tacticalRole === 'sniper' ? 620 : q.tacticalRole === 'guard' ? 400 : q.tacticalRole === 'medic' ? 280 : 460) + aimRangeBonus;

        const bossAttacker =
          q.targetAttacker && (q.targetAttackerUntil || 0) > this.time && q.targetAttacker.hp > 0
            ? q.targetAttacker
            : this.isGangBoss() && this.lastPlayerAttacker && this.lastPlayerAttacker.until > this.time && this.lastPlayerAttacker.npc.hp > 0
            ? this.lastPlayerAttacker.npc
            : null;

        if (bossAttacker && dist(q.x, q.y, bossAttacker.x, bossAttacker.y) < 1050) {
          threat = bossAttacker;
          td = dist(q.x, q.y, bossAttacker.x, bossAttacker.y);
        }

        // Priority 2: Hostile rival gang members & Army soldiers (gangs hate army & kill them!)
        if (!threat) {
          for (const b of this.npcs) {
            if (b.bandit && b.hp > 0 && b.cp !== p.gang) {
              const d = dist(b.x, b.y, q.x, q.y);
              if (d < td) {
                td = d;
                threat = b;
              }
            }
          }
          if (this.myGang || p.gang) {
            const armySearchLimit = q.tacticalRole === 'sniper' ? 680 + aimRangeBonus : 580 + aimRangeBonus;
            for (const sol of this.army) {
              if (sol.hp > 0 && sol.squad !== 'me') {
                const d = dist(sol.x, sol.y, q.x, q.y);
                if (d < Math.min(td, armySearchLimit)) {
                  td = d;
                  threat = sol;
                }
              }
            }
          }
        }

        if (threat) {
          const a = Math.atan2(threat.y - q.y, threat.x - q.x);
          q.face = a;
          const los = hasLineOfSight(this.ws, q.x, q.y, threat.x, threat.y);
          const hasGun = (q.arm === 'gun' || q.gun) && (q.am || 0) > 0;
          const roleDistMax = q.tacticalRole === 'sniper' ? 540 + aimRangeBonus : q.tacticalRole === 'guard' ? 350 : 410 + aimRangeBonus;

          if (hasGun && los && td <= roleDistMax) {
            // Strict Sniper discipline: maintain long-range standoff if enemy gets too close!
            if (q.tacticalRole === 'sniper' && td < 190) {
              this.moveNPC(q, -Math.cos(a), -Math.sin(a), memberSpeed * 0.9, dt);
            }
            if (q.cd <= 0) {
              q.cd = q.tacticalRole === 'sniper' ? 0.9 : 0.68;
              q.am = Math.max(0, (q.am || 1) - 1);
              const dmg = (q.wk ? WEAPONS[q.wk].dmg : PD) * (q.tacticalRole === 'sniper' ? 1.55 : 1.0) * aimDmgMult;
              this.fireBullet(q.x, q.y, a + rnd(-aimSpread, aimSpread), q.tacticalRole === 'sniper' ? 1050 : 920, dmg, 'survivor', undefined, q);
              this.makeNoise(q.x, q.y, 400);
              if (dist(q.x, q.y, p.x, p.y) < 700) sfx.pistol();
            }
            continue;
          }

          // Guards stay strictly near their post unless chasing boss's attacker
          const guardTooFar =
            q.tacticalRole === 'guard' &&
            !bossAttacker &&
            q.guardAnchor &&
            dist(q.x, q.y, q.guardAnchor.x, q.guardAnchor.y) > 240;

          if (!guardTooFar && (td > (hasGun ? (q.tacticalRole === 'sniper' ? 360 : 210) : 30) || !los)) {
            this.navigateNPC(q, threat.x, threat.y, memberSpeed, dt);
            continue;
          } else if (!hasGun && td <= 36 && los && q.cd <= 0) {
            q.cd = 0.75;
            const dmg = (q.wk ? WEAPONS[q.wk].dmg : 16) * (q.tacticalRole === 'sniper' ? 1.5 : 1.0) * aimDmgMult;
            this.hurtNPC(threat, dmg, a, false);
            continue;
          }
        }
      }

      // Zombie defense for survivors (real bullets + LOS check + training bonuses!)
      let zn: Zombie | null = null;
      const zRangeBonus = q.training?.aim ? q.training.aim * 35 : 0;
      const zAimMult = q.training?.aim ? 1 + q.training.aim * 0.12 : 1;
      const zSpread = q.training?.aim ? Math.max(0.01, 0.045 - q.training.aim * 0.007) : 0.04;
      let zd2 = ((q.arm === 'gun' && (q.am || 0) > 0 ? 310 : 48) + zRangeBonus) * (q.tacticalRole === 'sniper' ? 1.45 : 1.0);
      for (const z of this.zombies) {
        if (z.hp <= 0 || Math.abs(z.x - q.x) > zd2 || Math.abs(z.y - q.y) > zd2) continue;
        const d = dist(z.x, z.y, q.x, q.y);
        if (d < zd2) {
          zd2 = d;
          zn = z;
        }
      }
      if (zn && hasLineOfSight(this.ws, q.x, q.y, zn.x, zn.y)) {
        const a = Math.atan2(zn.y - q.y, zn.x - q.x);
        q.face = a;
        const zSpeed = PLAYER_BASE_SPEED * (1 + (q.training?.speed || 0) * 0.1);
        if (q.arm === 'gun' && (q.am || 0) > 0 && zd2 > 55) {
          if (q.tacticalRole === 'sniper' && zd2 < 170) {
            this.moveNPC(q, -Math.cos(a), -Math.sin(a), zSpeed * 0.9, dt);
          }
          if (q.cd <= 0) {
            q.cd = 0.8;
            q.am = (q.am || 1) - 1;
            const dmg = (q.wk && WEAPONS[q.wk] ? WEAPONS[q.wk].dmg : PD) * (q.tacticalRole === 'sniper' ? 1.5 : 1.0) * zAimMult;
            this.fireBullet(q.x, q.y, a + rnd(-zSpread, zSpread), 920, dmg, 'survivor', undefined, q);
            this.makeNoise(q.x, q.y, 380);
            if (dist(q.x, q.y, p.x, p.y) < 700) sfx.pistol();
          }
          continue;
        } else if (q.arm && zd2 < 45) {
          if (q.cd <= 0) {
            q.cd = 0.75;
            const dmg = (q.wk && WEAPONS[q.wk] ? WEAPONS[q.wk].dmg : 16) * (q.tacticalRole === 'sniper' ? 1.5 : 1.0) * zAimMult;
            this.hurtZombie(zn, dmg, a, 90);
          }
          continue;
        }
      }

      // Movement for Team / Tasks / Escapees / Caretaker / Daily Joiners / Gather / Wander
      if (q.wantsToJoin) {
        const tx = this.base ? this.base.x : p.x;
        const ty = this.base ? this.base.y + 85 : p.y;
        const dP = dist(q.x, q.y, p.x, p.y);
        if (dP > 75 && dist(q.x, q.y, tx, ty) > 65) {
          this.navigateNPC(q, tx, ty, PLAYER_BASE_SPEED * 0.88, dt);
        } else {
          q.face = Math.atan2(p.y - q.y, p.x - q.x);
        }
        continue;
      }

      if (q.escapedFrom) {
        const escFrom = q.escapedFrom;
        if (!q.pw || dist(q.x, q.y, q.pw.x, q.pw.y) < 40) {
          const ang = Math.atan2(q.y - escFrom.y, q.x - escFrom.x) + rnd(-0.6, 0.6);
          q.pw = {
            x: clamp(q.x + Math.cos(ang) * 420, 120, WORLD - 120),
            y: clamp(q.y + Math.sin(ang) * 420, 120, SEAY - 120),
          };
        }
        this.navigateNPC(q, q.pw.x, q.pw.y, PLAYER_BASE_SPEED * 0.92, dt);
        continue;
      }

      if (q.chaseEscapee) {
        const target = q.chaseEscapee;
        if (target.hp <= 0 || !target.escapedFrom || !this.base) {
          q.chaseEscapee = null;
        } else if (dist(q.x, q.y, target.x, target.y) < 38) {
          target.escapedFrom = null;
          target.mode = null;
          target.path = undefined;
          this.kidnapSurvivorToCamp(target, this.base);
          q.chaseEscapee = null;
          q.path = undefined;
          sfx.lock();
          this.toast('🚓 عضو عصابتك أمسك بالأسير الهارب وأرجعه للحبس!');
          continue;
        } else {
          this.navigateNPC(q, target.x, target.y, PLAYER_BASE_SPEED * 1.12, dt);
          continue;
        }
      }

      if (q.caretaker && this.base?.prison) {
        const pr = this.base.prison;
        const tx = pr.x + pr.w + 22;
        const ty = pr.y + pr.h * 0.5;
        if (dist(q.x, q.y, tx, ty) > 28) {
          this.navigateNPC(q, tx, ty, PLAYER_BASE_SPEED * 0.9, dt);
        } else {
          q.face = Math.PI;
          const prisoners = (this.base.prisoners || []).filter((m) => m.hp > 0 && m.prisonerCamp === this.base);
          if (prisoners.length > 0 && this.curDay() > (this.base.caretakerDay || 0)) {
            this.base.caretakerDay = this.curDay();
            for (const m of prisoners) {
              m.hu = 100;
              m.th = 100;
            }
            sfx.pick();
            this.toast('🥣 حارس الأسرى أوصل 2 ماء و2 أكل يومياً للأسرى في مقرك');
          }
        }
        continue;
      }

      if (q.gatherTask) {
        const gt = q.gatherTask;
        const cx = gt.tg.x + gt.tg.w / 2;
        const cy = gt.tg.y + gt.tg.h / 2;
        const gSpeed = PLAYER_BASE_SPEED * (1 + (q.training?.speed || 0) * 0.1) * 1.05;
        if (gt.stage === 'go') {
          if (dist(q.x, q.y, cx, cy) < 46) {
            gt.stage = 'loot';
            gt.timer = 2.4;
          } else {
            this.navigateNPC(q, cx, cy, gSpeed, dt);
          }
        } else if (gt.stage === 'loot') {
          gt.timer -= dt;
          if (gt.timer <= 0) {
            gt.tg.searched = true;
            gt.tg.loot = [];
            gt.stage = 'return';
            q.path = undefined;
          }
        } else if (gt.stage === 'return') {
          if (dist(q.x, q.y, p.x, p.y) < 55) {
            let label = '';
            for (let k = 0; k < gt.amount; k++) {
              label = this.giveLoot(gt.item) || label;
            }
            q.gatherTask = null;
            q.path = undefined;
            sfx.pick();
            this.toast(`✅ أنهى العضو مهمته وأعطاك: ${gt.amount}× ${label || gt.item}`);
          } else {
            this.navigateNPC(q, p.x, p.y, gSpeed, dt);
          }
        }
        continue;
      }

      if (q.prisonTask) {
        const pt2 = q.prisonTask;
        const cx = pt2.tg.x + pt2.tg.w / 2;
        const cy = pt2.tg.y + pt2.tg.h / 2;
        if (pt2.stage === 'go') {
          if (dist(q.x, q.y, cx, cy) < 46) {
            pt2.stage = 'loot';
            pt2.timer = 2.4;
          } else {
            this.navigateNPC(q, cx, cy, PLAYER_BASE_SPEED, dt);
          }
        } else if (pt2.stage === 'loot') {
          pt2.timer -= dt;
          if (pt2.timer <= 0) {
            pt2.tg.searched = true;
            pt2.tg.loot = [];
            const noCare = !(pt2.camp.caretakerDay && this.curDay() === pt2.camp.caretakerDay);
            if (Math.random() < (noCare ? 0.28 : 0.12)) {
              q.prisonTask = null;
              q.escapedFrom = pt2.camp;
              q.mode = 'flee';
              q.path = undefined;
              sfx.alarm();
              this.toast('🚨 هرب الأسير أثناء مهمته! موقعه ظاهر على الخريطة!');
              continue;
            }
            pt2.stage = 'return';
            q.path = undefined;
          }
        } else if (pt2.stage === 'return') {
          const rx = pt2.camp.x;
          const ry = pt2.camp.y + 60;
          if (dist(q.x, q.y, rx, ry) < 120) {
            let label = '';
            for (let k = 0; k < pt2.amount; k++) {
              label = this.giveLoot(pt2.item) || label;
            }
            q.prisonTask = null;
            q.path = undefined;
            this.kidnapSurvivorToCamp(q, pt2.camp);
            sfx.pick();
            this.toast(`⛓ عاد الأسير من مهمته ومعه ${pt2.amount}× ${label || pt2.item} ودخل الحبس!`);
          } else {
            this.navigateNPC(q, rx, ry, PLAYER_BASE_SPEED, dt);
          }
        }
        continue;
      }

      if (q.team || q.mine) {
        const dp = dist(q.x, q.y, p.x, p.y);
        const memberSpeed = PLAYER_BASE_SPEED * (1 + (q.training?.speed || 0) * 0.1);
        if (dp > 900 && q.cmd === 'follow' && q.tacticalRole !== 'guard') {
          for (let tr = 0; tr < 10; tr++) {
            const tx = p.x + rnd(-100, 100);
            const ty = p.y + rnd(-100, 100);
            if (solidFree(this.ws, tx, ty, 14)) {
              q.x = tx;
              q.y = ty;
              break;
            }
          }
        }

        // Strict Guard adherence: return to guardAnchor / (gx, gy) and hold perimeter without wandering
        if (q.tacticalRole === 'guard' || q.cmd === 'guard') {
          const ax = q.guardAnchor?.x ?? q.gx ?? (this.base ? this.base.x : p.x);
          const ay = q.guardAnchor?.y ?? q.gy ?? (this.base ? this.base.y + 80 : p.y);
          if (dist(q.x, q.y, ax, ay) > 42) {
            this.navigateNPC(q, ax, ay, memberSpeed, dt);
          }
          continue;
        }

        // Strict Medic discipline: stay close behind player rather than wandering off to gather
        if (q.tacticalRole === 'medic') {
          if (dp > 115) {
            this.navigateNPC(q, p.x + (q.ox || -50), p.y + (q.oy || 50), memberSpeed, dt);
          }
          continue;
        }

        // Strict Sniper discipline: maintain overwatch offset around player (~160px) and avoid unfocused looting
        if (q.tacticalRole === 'sniper' && q.cmd !== 'gather') {
          const sx = p.x + (q.ox || 90);
          const sy = p.y + (q.oy || -90);
          if (dist(q.x, q.y, sx, sy) > 155) {
            this.navigateNPC(q, sx, sy, memberSpeed, dt);
          }
          continue;
        }

        if (q.cmd === 'gather') {
          if (this.base && q.bag >= 3) {
            const db = dist(q.x, q.y, this.base.x, this.base.y);
            if (db < 95) {
              this.base.st = (this.base.st || 0) + q.bag;
              q.bag = 0;
              q.tg = null;
              this.toast('الفريق خزّن غنيمة في المقر');
            } else {
              this.navigateNPC(q, this.base.x, this.base.y, memberSpeed, dt);
            }
            continue;
          }
          if (!q.tg || q.tg.searched) {
            let best: Container | null = null;
            let bd = 900;
            for (const c of this.ws.containers) {
              if (!c.searched && c.kind !== 'locker' && !c.fl) {
                const e = dist(c.x, c.y, q.x, q.y);
                if (e < bd) {
                  bd = e;
                  best = c;
                }
              }
            }
            q.tg = best;
          }
          if (q.tg) {
            const tx = q.tg.x + q.tg.w / 2;
            const ty = q.tg.y + q.tg.h / 2;
            if (dist(tx, ty, q.x, q.y) < 40) {
              q.tg.searched = true;
              q.tg.loot = [];
              q.pause = 3;
              q.bag = Math.min(6, q.bag + 1);
              q.tg = null;
            } else {
              this.navigateNPC(q, tx, ty, memberSpeed, dt);
            }
            continue;
          }
        }
        if (dp > 105) {
          this.navigateNPC(q, p.x, p.y, memberSpeed, dt);
        }
        continue;
      }

      if (q.dx || q.dy) {
        q.face = Math.atan2(q.dy, q.dx);
        this.moveNPC(q, q.dx, q.dy, 75, dt);
        if (q.x < 80 || q.x > WORLD - 80) q.dx *= -1;
        if (q.y < 80 || q.y > SEAY - 80) q.dy *= -1;
      }
    }

    // Soft separation between nearby active NPCs so gang members don't stack on top of each other
    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i];
      if (a.inside || a.hp <= 0 || Math.abs(a.x - p.x) > 1200 || Math.abs(a.y - p.y) > 1200) continue;
      for (let j = i + 1; j < this.npcs.length; j++) {
        const b = this.npcs[j];
        if (b.inside || b.hp <= 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) > 26 || Math.abs(dy) > 26) continue;
        const d = Math.hypot(dx, dy);
        if (d > 0.1 && d < 24) {
          const push = (24 - d) * 0.35;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          b.x += (dx / d) * push;
          b.y += (dy / d) * push;
        }
      }
    }

    // 2. Update Army Soldiers (EXACT player speed <= 105 px/s, A* smart wall navigation, NO wall shooting!)
    if (this.armyGo || this.aRole || this.army.some((s) => !!s.armyPatrol)) {
      const leads: Record<number, NPC> = {};
      for (const q of this.army) {
        if (q.hp > 0 && q.squad !== 'me' && q.sq !== undefined && !leads[q.sq]) {
          leads[q.sq] = q;
        }
      }

      for (let i = this.army.length - 1; i >= 0; i--) {
        const q = this.army[i];
        if (q.hp <= 0) {
          this.army.splice(i, 1);
          continue;
        }
        if (q.squad !== 'me' && !this.armyGo && !q.armyPatrol) continue;

        const nearP = Math.abs(q.x - p.x) < 1800 && Math.abs(q.y - p.y) < 1800;
        const nearRaid = !!(this.armyTgt && dist(q.x, q.y, this.armyTgt.x, this.armyTgt.y) < 1200);
        if (!nearP && !nearRaid && q.squad !== 'me' && !q.armyPatrol) continue;

        if (q.tr) {
          q.tr.t -= dt;
          if (q.tr.t <= 0) q.tr = null;
        }
        q.cd -= dt;
        q.ph += dt * 5;

        // Combat targeting with strict Line-of-Sight!
        let shot = false;
        if (q.cd <= 0) {
          // Priority 1: Hostile bandits/gang members within sight
          let b0: NPC | null = null;
          let bd = 340;
          for (const b of this.npcs) {
            if (!b.bandit || b.hp <= 0 || Math.abs(b.x - q.x) > bd || Math.abs(b.y - q.y) > bd) continue;
            const d = dist(b.x, b.y, q.x, q.y);
            if (d < bd && hasLineOfSight(this.ws, q.x, q.y, b.x, b.y)) {
              bd = d;
              b0 = b;
            }
          }
          if (b0) {
            const a = Math.atan2(b0.y - q.y, b0.x - q.x);
            q.cd = 0.85;
            q.face = a;
            this.fireBullet(q.x, q.y, a + rnd(-0.04, 0.04), 920, 24, 'army', undefined, q);
            this.makeNoise(q.x, q.y, 450);
            if (dist(q.x, q.y, p.x, p.y) < 700) sfx.rifle();
            shot = true;
          } else if ((p.gang || this.myGang) && !this.aRole && q.squad !== 'me') {
            // Hostile to player if player is in a gang (and has clear LOS!)
            const dp = dist(q.x, q.y, p.x, p.y);
            if (dp < 360 && !p.floor && hasLineOfSight(this.ws, q.x, q.y, p.x, p.y)) {
              const a = Math.atan2(p.y - q.y, p.x - q.x);
              q.cd = 1.1;
              q.face = a;
              q.hunt = this.time + 5;
              this.fireBullet(q.x, q.y, a + rnd(-0.05, 0.05), 900, 16, 'army', undefined, q);
              this.makeNoise(q.x, q.y, 450);
              if (dp < 700) sfx.rifle();
              shot = true;
            }
          }

          // Priority 2: Zombies
          if (!shot) {
            let z0: Zombie | null = null;
            let zd = 300;
            for (const z of this.zombies) {
              if (z.hp <= 0 || Math.abs(z.x - q.x) > zd || Math.abs(z.y - q.y) > zd) continue;
              const d = dist(z.x, z.y, q.x, q.y);
              if (d < zd && hasLineOfSight(this.ws, q.x, q.y, z.x, z.y)) {
                zd = d;
                z0 = z;
              }
            }
            if (z0) {
              const a = Math.atan2(z0.y - q.y, z0.x - q.x);
              q.cd = 0.85;
              q.face = a;
              this.fireBullet(q.x, q.y, a + rnd(-0.04, 0.04), 920, 26, 'army', undefined, q);
              this.makeNoise(q.x, q.y, 400);
              if (dist(q.x, q.y, p.x, p.y) < 700) sfx.rifle();
              shot = true;
            }
          }
        }

        if (shot) continue;

        // Movement: SAME speed as player (PLAYER_BASE_SPEED = 105 px/s)!
        if (q.squad === 'me') {
          const d = dist(q.x, q.y, p.x, p.y);
          if (d > 1350 && q.cmd === 'follow') {
            for (let tr = 0; tr < 12; tr++) {
              const tx = p.x + rnd(-120, 120);
              const ty = p.y + rnd(-120, 120);
              if (solidFree(this.ws, tx, ty, 15)) {
                q.x = tx;
                q.y = ty;
                break;
              }
            }
            continue;
          }
          let gx: number | null = null;
          let gy: number | null = null;
          if (q.cmd === 'attack') {
            const c = this.nearCamp(q.x, q.y, 1e9);
            if (c) {
              gx = c.x;
              gy = c.y;
            } else {
              q.cmd = 'follow';
              if (!q.said) {
                q.said = 1;
                this.toast('العصابات سقطت — الفرقة ترجع لك');
              }
            }
          } else if (q.cmd === 'guard') {
            gx = (q.gx || p.x) + q.ox * 0.5;
            gy = (q.gy || p.y) + q.oy * 0.5;
          } else {
            gx = p.x + q.ox;
            gy = p.y + q.oy;
          }
          if (gx !== null && gy !== null && dist(q.x, q.y, gx, gy) > (q.cmd === 'attack' ? 120 : 48)) {
            this.navigateNPC(q, gx, gy, PLAYER_BASE_SPEED, dt);
          }
          continue;
        }

        // Hunting hostile gang player at exact same speed as player
        if ((p.gang || this.myGang) && !this.aRole && !p.floor && dist(q.x, q.y, p.x, p.y) < 750) {
          if (!this.armyWarn) {
            this.armyWarn = true;
            this.toast('⚠ الجيش يعتبرك من العصابات ويهاجمك!');
          }
          const dp = dist(q.x, q.y, p.x, p.y);
          if (dp > 180 || !hasLineOfSight(this.ws, q.x, q.y, p.x, p.y)) {
            this.navigateNPC(q, p.x, p.y, PLAYER_BASE_SPEED, dt);
          }
          continue;
        }

        // Dedicated army patrol soldiers roam actively around their sector even before day 2!
        if (q.armyPatrol && !this.armyGo) {
          const ap = q.armyPatrol;
          ap.timer -= dt;
          if (ap.timer <= 0 || dist(q.x, q.y, ap.tx, ap.ty) < 75) {
            ap.timer = rnd(10, 18);
            ap.tx = clamp(ap.originX + rnd(-1900, 1900), 180, WORLD - 180);
            ap.ty = clamp(ap.originY + rnd(-1900, 1900), 180, SEAY - 180);
          }
          this.navigateNPC(q, ap.tx, ap.ty, 86, dt);
          continue;
        }

        // Only 2 squads (sq % 5 === 0) actively raid target gang HQ; others patrol their corner sectors!
        const isRaidSquad = (q.sq || 0) % 5 === 0;
        const c =
          isRaidSquad && this.armyTgt && !this.armyTgt.owner && this.armyTgt.g.some((z) => z.hp > 0)
            ? this.armyTgt
            : this.nearCamp(q.x, q.y, 650);

        let gx = q.x;
        let gy = q.y;
        let sp = 85;
        if (c) {
          // Approach via gate if outside closed compound
          const ins = Math.abs(q.x - c.x) < c.hw - 20 && Math.abs(q.y - c.y) < c.hh - 20;
          if (!ins && !c.down && c.gClosed) {
            gx = c.x;
            gy = c.y + c.hh + 30;
          } else {
            gx = c.x + q.ox * 0.8;
            gy = c.y + q.oy * 0.8;
          }
          sp = PLAYER_BASE_SPEED;
          if (dist(q.x, q.y, gx, gy) < 110) continue;
        } else {
          const sq = q.sq || 0;
          const L = leads[sq];
          if (L === q || !L) {
            let w = this.sqW[sq];
            if (!w || dist(q.x, q.y, w.x, w.y) < 160) {
              w = this.sqW[sq] = { x: rnd(1000, WORLD - 1000), y: rnd(1000, SEAY - 600) };
            }
            gx = w.x;
            gy = w.y;
          } else {
            gx = L.x + q.ox;
            gy = L.y + q.oy;
          }
          sp = 88;
        }

        if (dist(q.x, q.y, gx, gy) > 42) {
          this.navigateNPC(q, gx, gy, sp, dt);
        }
      }
    }
  }

  private nearCamp(x: number, y: number, lim: number): GangCamp | null {
    let b: GangCamp | null = null;
    let bd = lim;
    for (const c of this.ws.camps) {
      if (c.owner || !c.g.some((z) => z.hp > 0)) continue;
      const d = dist(c.x, c.y, x, y);
      if (d < bd) {
        bd = d;
        b = c;
      }
    }
    return b;
  }

  private robPlayerByBandit(): void {
    const p = this.player;
    const s: string[] = [];
    for (const k of ['food', 'water', 'bandage', 'medkit', 'fuel', 'scrap'] as const) {
      if (p.inv[k] > 0 && Math.random() < 0.7) {
        const n = Math.ceil(p.inv[k] / 2);
        p.inv[k] -= n;
        s.push(`${n} ${LN[k]}`);
      }
    }
    for (const k of ['p', 's', 'r'] as const) {
      if (p.ammo[k] > 0) p.ammo[k] -= Math.ceil(p.ammo[k] / 2);
    }
    const ws = (Object.keys(p.owned) as WeaponId[]).filter((k) => k !== 'fists' && p.owned[k]);
    if (ws.length && Math.random() < 0.3) {
      const k = pick2(ws);
      p.owned[k] = 0;
      if (p.weapon === k) p.weapon = this.bestWeapon();
      s.push(WEAPONS[k].name);
    }
    this.toast(`سرقوك! أخذوا: ${s.join('، ') || 'شوية ذخيرة'}`);
    sfx.hit();
    this.shake = Math.max(this.shake, 6);
  }

  private updateSlowSystems(dt: number): void {
    const p = this.player;

    // 1. Ambush, 100% Kidnap, Imprisonment & Gang Resource Patrols
    this.ambCd -= dt;
    if (this.huntedByCamp && (!this.hunterGroup.length || this.hunterGroup.every((h) => h.hp <= 0))) {
      this.huntedByCamp = null;
      this.hunterGroup = [];
      this.toast('✅ تخلصت من مطاردي العصابة!');
    }

    if (this.capd && !this.bm?.cur && !this.imprisoned && !this.dialogOpen) {
      this.returnToPrisonCell(this.capd.c);
    }

    if (this.capd && this.imprisoned) {
      const kc = this.capd.c;
      kc.gm = { m: 'closed', u: this.time + 30 };
      this.setPrisonClosed(kc, true);

      // Daily guard ration delivery (+2 food, +2 water every day!)
      if (this.curDay() > this.prisonGuardDeliveredDay) {
        if (!kc.g.some((m) => m.hp > 0 && m.prisonGuard)) {
          const g = kc.g.find((m) => m.hp > 0 && !m.boss && !m.ov && !m.run);
          if (g) g.prisonGuard = true;
        }
        if (this.time >= this.prisonGuardVisitAt) {
          this.deliverPrisonRations(kc);
        }
      }

      // Afterwards, gang boss calls you for a mission (possibly releasing other captured survivors with you)
      if (this.curDay() <= this.prisonGuardDeliveredDay && this.time >= this.prisonBossCallAt && !this.dialogOpen && !p.sleep) {
        this.prisonBossCallAt = this.time + 26;
        this.promptKidnapMission(kc);
      }
    } else if (
      this.capd &&
      dist(p.x, p.y, this.capd.cx, this.capd.cy) > 680 &&
      !(this.bm && this.bm.cur && this.bm.ov && this.npcs.includes(this.bm.ov))
    ) {
      if (this.bm?.cur) {
        this.escapeMission();
      } else {
        for (const q of this.capd.g) {
          q.camp = 0;
          q.pause = 0;
          q.mode = 'fight';
        }
        this.capd = null;
        this.toast('هربت! العصابة تطاردك');
      }
    }

    // Gangs can also kidnap nearby free survivors and put them in their HQ prison cells
    if (Math.random() < 0.25) {
      for (const q of this.npcs) {
        if (!q.sv || q.bandit || q.team || q.mine || q.prisonerCamp || q.hid || q.inside || q.role === 'leader' || q.hp <= 0) continue;
        const captor = this.npcs.find(
          (b) => b.bandit && b.hp > 0 && !b.hunter && !b.ov && dist(b.x, b.y, q.x, q.y) < 65
        );
        if (captor) {
          const camp =
            captor.cp ||
            captor.gc ||
            this.ws.camps.find((c) => !c.owner && !c.down && c.prison && c.g.some((m) => m.hp > 0));
          if (camp && camp.prison && !camp.owner && !camp.down && (camp.prisoners?.length || 0) < 4) {
            this.kidnapSurvivorToCamp(q, camp);
            if (dist(p.x, p.y, captor.x, captor.y) < 900) {
              this.toast(`⚠ عصابة ${camp.name} خطفت ناجي وحبسته في مقرها!`);
            }
            break;
          }
        }
      }
    }

    // Gang 4-member resource search patrols
    for (const c of this.ws.camps) {
      if (c.down || c.owner || !c.g.some((m) => m.hp > 0)) continue;
      if (!c.patrolRun) {
        c.patrolCd = (c.patrolCd ?? 35) - dt;
        if (c.patrolCd <= 0) {
          c.patrolCd = rnd(55, 95);
          if (p.gang === c && !this.capd && !this.imprisoned && !this.dialogOpen && dist(p.x, p.y, c.x, c.y) < 950) {
            this.openDialog(`🚓 رئيس ${c.name} يختارك لدورية البحث عن الموارد (4 أفراد)!`, [
              {
                label: 'انضم للدورية (تكون 4 أفراد)',
                action: () => this.startGangPatrol(c, true),
              },
              {
                label: 'خلّي 4 من العصابة يروحون',
                action: () => this.startGangPatrol(c, false),
              },
            ]);
          } else if (dist(p.x, p.y, c.x, c.y) < 2200) {
            this.startGangPatrol(c, false);
          }
        }
      } else {
        const pr = c.patrolRun;
        pr.members = pr.members.filter((m) => m.hp > 0 && this.npcs.includes(m));
        if (!pr.members.length) {
          c.patrolRun = null;
          continue;
        }
        const tx = pr.tg.x + pr.tg.w / 2;
        const ty = pr.tg.y + pr.tg.h / 2;
        if (pr.stage === 'go') {
          const arrived =
            pr.members.some((m) => dist(m.x, m.y, tx, ty) < 68) || (pr.hasPlayer && dist(p.x, p.y, tx, ty) < 75);
          if (arrived) {
            pr.stage = 'loot';
            pr.timer = 3;
            if (pr.hasPlayer) this.toast('📦 وصلت الدورية! جاري جمع الموارد والأكل...');
          }
        } else if (pr.stage === 'loot') {
          pr.timer -= dt;
          if (pr.timer <= 0) {
            pr.tg.searched = true;
            pr.tg.loot = [];
            pr.stage = 'back';
            c.gm = { m: 'open', u: this.time + 40 };
            if (pr.hasPlayer) this.toast('📦 جمعتم الموارد! ارجع مع الدورية لمقر العصابة');
          }
        } else if (pr.stage === 'back') {
          const backNpc = pr.members.some((m) => dist(m.x, m.y, c.x, c.y) < 200);
          const backPlayer = !pr.hasPlayer || dist(p.x, p.y, c.x, c.y) < 260;
          if (backNpc && backPlayer) {
            for (const m of pr.members) m.run = null;
            c.patrolRun = null;
            c.foodStock = (c.foodStock ?? 10) + 4;
            c.st = (c.st || 0) + 2;
            if (pr.hasPlayer) {
              this.giveLoot('food');
              this.giveLoot('ammo_p');
              this.gangRep += 2;
              this.gangMissionsDone++;
              if (this.gangMissionsDone >= 3 && this.gangRank === 'member') {
                this.gangRank = 'deputy';
                this.toast('🎖 نجحت الدورية! عيّنك الرئيس نائبه بصلاحيات الرئيس +4 أكل للمخزن!');
              } else {
                this.toast(`✅ عادت دورية الـ4! +4 أكل للمخزن و+2 شعبية (${this.gangRep}/6)`);
              }
            } else if (p.gang === c) {
              this.toast(`✅ عادت دورية الموارد الـ4 لمقر ${c.name} (+4 أكل للمخزن)`);
            }
          }
        }
      }
      // Rival gang road security patrols
      c.secPatrolCd = (c.secPatrolCd ?? 35) - dt;
      if (c.secPatrolCd <= 0) {
        c.secPatrolCd = rnd(35, 60);
        const activeRoad = this.npcs.filter((m) => m.bandit && m.hp > 0 && !m.camp && m.gc === c).length;
        if (activeRoad < 2) {
          const spares = c.g.filter((m) => m.hp > 0 && !m.boss && !m.ov && !m.run && !m.prisonGuard && m.mode !== 'fight');
          const send = spares.slice(0, Math.min(2, spares.length - 8));
          if (send.length) {
            c.gm = { m: 'open', u: this.time + 20 };
            for (const m of send) {
              m.camp = 0;
              const a = rnd(0, TAU);
              m.dx = Math.cos(a);
              m.dy = Math.sin(a);
              m.x = c.x + rnd(-40, 40);
              m.y = c.y + c.hh + 35;
            }
          }
        }
      }
    }

    // Daily up to 2 survivors come asking to join player's founded gang
    if (this.myGang && this.curDay() > this.lastDailyJoinDay) {
      this.lastDailyJoinDay = this.curDay();
      const targetX = this.base ? this.base.x : p.x;
      const targetY = this.base ? this.base.y + this.base.hh + 90 : p.y + 180;
      for (let i = 0; i < 2; i++) {
        let sx = clamp(targetX + rnd(-240, 240), 120, WORLD - 120);
        let sy = clamp(targetY + rnd(-120, 180), 120, SEAY - 120);
        for (let tr = 0; tr < 12; tr++) {
          const tx = clamp(targetX + rnd(-280, 280), 120, WORLD - 120);
          const ty = clamp(targetY + rnd(-120, 220), 120, SEAY - 120);
          if (solidFree(this.ws, tx, ty, 14)) {
            sx = tx;
            sy = ty;
            break;
          }
        }
        const jn = this.makeNPCBase(sx, sy, pick2(['#2e8b57', '#4a7a6a', '#6b8e23']));
        jn.sv = 1;
        jn.wantsToJoin = true;
        jn.arm = 'melee';
        this.npcs.push(jn);
      }
      this.toast('🙋 وصل ناجيان اليوم يطلبان الانضمام لعصابتك!');
    }

    // Player HQ Prisoners hunger/thirst/caretaker/escape checks
    if (this.base && this.base.prisoners && this.base.prisoners.length > 0) {
      const b = this.base;
      const hasCareToday = b.caretakerDay === this.curDay();
      const activePrisoners = (b.prisoners || []).filter((m) => m.hp > 0 && m.prisonerCamp === b);
      b.prisoners = activePrisoners;
      for (const m of activePrisoners) {
        if (m.hu == null) m.hu = 100;
        if (m.th == null) m.th = 100;
        if (hasCareToday) {
          m.hu = 100;
          m.th = 100;
        } else {
          m.hu -= 0.45;
          m.th -= 0.65;
          if (m.hu <= 0 || m.th <= 0) {
            m.hp = 0;
            this.toast('☠ مات أسير في مقرك من الجوع/العطش! وظّف عضو عصابة لإطعامهم');
            continue;
          }
          if (b.prison && !b.prison.closed && Math.random() < 0.08) {
            m.prisonerCamp = null;
            m.escapedFrom = b;
            m.mode = 'flee';
            m.path = undefined;
            sfx.alarm();
            this.toast('🚨 هرب أسير من حبس مقرك المفتوح! موقعه ظاهر على الخريطة');
          }
        }
      }
    }

    // 40% Car Ambush chance while driving + immediate attack on resist
    if (p.car && !this.capd) {
      const c = p.car;
      if (!this.amb && this.ambCd <= 0 && c.sp > 85) {
        this.ambCd = 16;
        if (Math.random() < 0.4) {
          const a = c.ang;
          const bx = p.x + Math.cos(a) * 440;
          const by = p.y + Math.sin(a) * 440;
          this.amb = [];
          for (let i = 0; i < 3; i++) {
            const q = this.mkBandit(bx - Math.sin(a) * (i - 1) * 55, by + Math.cos(a) * (i - 1) * 55, true);
            q.amb = 1;
            q.face = a + Math.PI;
            this.amb.push(q);
            this.npcs.push(q);
          }
          this.ambCd = 75;
          this.toast('⚠ كمين قدامك! قطاع طرق');
        }
      }
      if (this.amb && !this.dialogOpen && this.amb.some((q) => dist(q.x, q.y, p.x, p.y) < 220)) {
        c.sp = 0;
        this.openDialog('قطاع طرق يوقفونك: "انزل وسلّم أغراضك!"', [
          {
            label: 'استسلم وسلّمهم أغراضي (يخطفونك للمقر 100%)',
            action: () => {
              for (const k of ['food', 'water', 'bandage', 'medkit', 'fuel'] as const) p.inv[k] = 0;
              p.ammo.p = p.ammo.s = p.ammo.r = 0;
              for (const k of Object.keys(p.owned) as WeaponId[]) if (k !== 'fists') p.owned[k] = 0;
              p.weapon = 'fists';
              if (p.car) p.car.fuel *= 0.2;
              sfx.hit();
              for (const q of this.amb || []) {
                q.amb = 0;
                q.mode = 'flee';
                q.fl = 12;
              }
              this.amb = null;
              this.kidnap();
            },
          },
          {
            label: '⚔ قاوم / اندفع (سيهجمون عليك!)',
            action: () => {
              for (const q of this.amb || []) {
                q.amb = 0;
                q.pause = 0;
                q.mode = 'fight';
                q.gun = true;
                q.ammo = 60;
              }
              for (const b of this.npcs) {
                if (b.bandit && b.hp > 0 && b.cp !== p.gang && dist(b.x, b.y, p.x, p.y) < 480) {
                  b.mode = 'fight';
                  b.pause = 0;
                }
              }
              this.amb = null;
              sfx.alarm();
              this.toast('⚔ قاومت الكمين — قطاع الطرق يهاجمونك!');
            },
          },
        ]);
      }
    } else if (this.amb && !this.dialogOpen && dist(p.x, p.y, this.amb[0].x, this.amb[0].y) > 650) {
      for (const q of this.amb) q.amb = 0;
      this.amb = null;
    }

    // 2. Car passengers (multi-seat vehicles!)
    const inCar = !!p.car;
    if (inCar && !this.wasCar && p.car) {
      const free = p.car.seats - 1 - this.pKid.length - this.riders.length;
      const el = this.npcs.filter((q) => (q.team || q.mine) && !q.inside && dist(q.x, q.y, p.x, p.y) < 450);
      if (el.length && free > 0 && !this.dialogOpen) {
        this.openDialog(`فريقك: "عادي نركب معك؟" (${p.car.typeName} — مقاعد متاحة: ${free})`, [
          {
            label: 'اركبوا',
            action: () => {
              el.sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
              const n = Math.min(free, el.length);
              for (let i = 0; i < n; i++) {
                const q = el[i];
                const idx = this.npcs.indexOf(q);
                if (idx >= 0) this.npcs.splice(idx, 1);
                this.riders.push(q);
              }
              this.toast(`ركب معك ${n} من فريقك`);
            },
          },
          { label: 'لا، الحقوني مشي', action: () => {} },
        ]);
      } else if (el.length && free <= 0) {
        this.toast(`السيارة ممتلئة (${p.car.seats} مقاعد)`);
      }
    }
    if (!inCar && this.wasCar && this.riders.length) {
      for (const q of this.riders) {
        q.x = p.x + rnd(-50, 50);
        q.y = p.y + rnd(40, 90);
        q.pause = 0;
        q.mode = null;
        this.npcs.push(q);
      }
      this.toast('نزل فريقك من السيارة');
      this.riders = [];
    }
    this.wasCar = inCar;

    // 3. Survivor needs (hunger/thirst/infection)
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const q = this.npcs[i];
      if (!q.sv || q.bandit || q.inside || Math.abs(q.x - p.x) > 1500 || Math.abs(q.y - p.y) > 1500) continue;
      if (q.hu == null) {
        q.hu = rnd(60, 100);
        q.th = rnd(60, 100);
      }
      q.hu -= 0.05;
      q.th = (q.th ?? 80) - 0.07;
      if ((q.hu < 35 || q.th < 35) && q.bag > 0) {
        q.bag--;
        q.hu = Math.min(100, q.hu + 55);
        q.th = Math.min(100, q.th + 55);
      }
      if (q.hu <= 0 || q.th <= 0) q.hp -= 0.2;
      if (q.inf == null) {
        for (const z of this.zombies) {
          if (Math.abs(z.x - q.x) < 26 && Math.abs(z.y - q.y) < 26) {
            if (Math.random() < 0.03) q.inf = 40;
            break;
          }
        }
      } else {
        q.inf -= dt;
        if (q.inf <= 0) {
          this.npcs.splice(i, 1);
          if (this.night) this.zombies.push(this.makeZombie('n', q.x, q.y));
          if (q.team) this.toast('☠ واحد من فريقك مات بالعدوى!');
        }
      }
    }

    // 4. HQ gates auto close at night (for both Gang HQs and Player HQ!)
    let gridCh = false;
    const changedGateCamps: GangCamp[] = [];
    const allHQs = this.base ? [...this.ws.camps, this.base] : this.ws.camps;
    for (const c of allHQs) {
      if (!c.gs) continue;
      const man = c.gm && c.gm.u > this.time;
      let want = man ? c.gm!.m === 'closed' : this.night && !c.owner && c.g.some((z) => z.hp > 0) && !c.run;
      if (c.down) want = false;
      if (want && !c.gClosed) {
        c.gClosed = true;
        this.ws.solids.push(c.gs);
        gridCh = true;
        changedGateCamps.push(c);
      } else if (!want && c.gClosed) {
        c.gClosed = false;
        const i = this.ws.solids.indexOf(c.gs);
        if (i >= 0) this.ws.solids.splice(i, 1);
        gridCh = true;
        changedGateCamps.push(c);
      }
    }
    if (gridCh) {
      this.ws.gridDirty = true;
      for (const cc of changedGateCamps) {
        if (this.isMpHost || cc === this.base || cc.owner === 'me') {
          this.emitCampEvent(cc);
        }
      }
    }

    // 5. Gang ownership takeover, kidnapped recruits, water cut, army deployment & raids
    if (this.myGang) {
      for (const c of this.ws.camps) {
        if (c.owner) continue;
        const al = c.g.filter((z) => z.hp > 0);
        if (!al.some((z) => z.boss) && dist(p.x, p.y, c.x, c.y) < 460) {
          for (const q of al) this.joinGang(q);
          c.owner = 'me';
          this.base = c;
          c.isPlayerBase = true;
          this.emitCampEvent(c);
          this.toast(`سيطرت على مقر ${c.name}! وأصبح مقرك الرئيسي الجديد! ${al.length ? `${al.length} من أعضائها انضموا لعصابتك` : ''}`);
        }
      }
    }

    if (this.pKid.length && p.car && this.base && dist(p.x, p.y, this.base.x, this.base.y) < 260) {
      for (const q of this.pKid) {
        if (this.base.prison) {
          q.col = '#8a4b2f';
          q.sv = 1;
          this.kidnapSurvivorToCamp(q, this.base);
          this.npcs.push(q);
        } else {
          q.x = this.base.x + rnd(-80, 80);
          q.y = this.base.y + rnd(60, 120);
          this.npcs.push(this.joinGang(q));
        }
      }
      this.toast(
        this.base.prison
          ? `⛓ وضعت المخطوفين (${this.pKid.length}) في حبس مقرك! افتح الباب وكلّمهم لتجنيدهم`
          : `دخل المخطوفون مقرك وانضموا لعصابتك (${this.pKid.length})`
      );
      this.pKid = [];
    }

    if (this.curDay() >= 4 && !this.waterCut) {
      this.waterCut = true;
      for (const c of this.ws.containers) if (Math.random() < 0.5) c.nowater = true;
      this.toast('انقطعت المياه عن بعض البيوت — دوّر على البحر وقارورة فاضية');
    }

    if (this.curDay() >= 2 && !this.armyGo && this.army.length) {
      this.armyGo = true;
      this.toast('الجيش انتشر من القواعد الأربع يدوّر على العصابات!');
    }

    if (this.charCfg.job === 'soldier') {
      p.ammo.p = Math.max(p.ammo.p, 999);
      p.ammo.s = Math.max(p.ammo.s, 999);
      p.ammo.r = Math.max(p.ammo.r, 999);
    }
    if (this.aRole && !this.armyGear) {
      this.armyGear = true;
      for (const k of ['rifle', 'pistol', 'cleaver'] as WeaponId[]) {
        p.owned[k] = 1;
        p.dur[k] = WEAPONS[k].dur || 100;
      }
      p.weapon = 'rifle';
      p.mag.rifle = 30;
      this.toast('الجيش أعطاك: رشاش ومسدس وساطور — وطلقاتك لا نهائية');
    }

    // Army raid targeting (ONLY 1 gang camp per day!)
    if (this.armyGo) {
      if (p.gang && !p.gang.g.some((z) => z.hp > 0 && z.camp)) {
        p.gang = null;
        this.toast('سقطت عصابتك على يد الجيش!');
      }
      if (this.armyTgt && (this.armyTgt.owner || !this.armyTgt.g.some((z) => z.hp > 0))) {
        // Target defeated today — do not pick another gang until tomorrow
        this.armyTgt = null;
      }
      const curD = this.curDay();
      if (curD > this.armyRaidDay) {
        const al = this.ws.camps.filter((c) => !c.owner && c.g.some((z) => z.hp > 0));
        if (al.length) {
          this.armyTgt = p.gang && al.includes(p.gang) && Math.random() < 0.4 ? p.gang : pick2(al);
          this.armyRaidDay = curD;
          this.toast(
            `📺 اليوم ${curD}: الجيش يهاجم عصابة ${this.armyTgt.name} فقط اليوم${this.armyTgt === p.gang ? ' — عصابتك! دافع عن المقر' : ''}`
          );
        } else {
          this.armyTgt = null;
          this.armyRaidDay = curD;
        }
      }
      const t = this.armyTgt;
      if (t && !t.down && t.fs) {
        let n = 0;
        for (const q of this.army) {
          if (q.hp > 0 && q.squad !== 'me' && Math.abs(q.x - t.x) < t.hw + 80 && Math.abs(q.y - t.y) < t.hh + 80) n++;
        }
        if (n >= 4) {
          t.down = true;
          if (t.gs) sDel(this.ws, t.gs);
          t.gClosed = false;
          this.ws.gridDirty = true;
          this.emitCampEvent(t);
          this.toast(`الجيش اقتحم بوابة مقر ${t.name}! العصابة تقاوم!`);
        }
      }
    }

    // Mission waypoint check
    if (this.bm && this.bm.cur && this.bm.cur.t === 'go' && !this.bm.cur.got && this.bm.cur.x !== undefined && this.bm.cur.y !== undefined) {
      if (dist(p.x, p.y, this.bm.cur.x, this.bm.cur.y) < 70) {
        this.bm.cur.got = 1;
        this.toast('وصلت — ارجع للرئيس');
      }
    }

    // Close loot modal if player walked away
    if (this.lootC && dist(p.x, p.y, this.lootC.x + this.lootC.w / 2, this.lootC.y + this.lootC.h / 2) > 170) {
      this.closeLoot();
    }
  }

  private fmtTime(total: number): string {
    const d = Math.floor(total / DAY);
    const h = Math.floor(((total % DAY) / DAY) * 24);
    return `${d} يوم و ${h} ساعة`;
  }

  private loadBest(): { t: number; k: number } | null {
    try {
      return JSON.parse(localStorage.getItem('zs_best') || 'null');
    } catch {
      return null;
    }
  }

  private gameOver(): void {
    this.state = 'over';
    stopEng();
    this.bigMap = false;
    const p = this.player;
    p.sleep = null;
    vib([80, 60, 160]);
    const cause =
      p.inf != null && this.time - p.inf >= 3 * DAY
        ? 'تحوّلت إلى زومبي بسبب العضة'
        : p.thirst <= 0
        ? 'متّ من العطش'
        : p.hunger <= 0
        ? 'متّ من الجوع'
        : 'الزومبي أو خصومك أردوك';
    const total = Math.max(0, this.time - 25);
    const best = this.loadBest();
    let bestText = '';
    if (!best || total > best.t) {
      try {
        localStorage.setItem('zs_best', JSON.stringify({ t: total, k: this.kills }));
      } catch {
        // ignore
      }
      bestText = 'رقم قياسي جديد!';
    } else {
      bestText = `أفضل رقم: ${this.fmtTime(best.t)}`;
    }
    const rec: SurvivorRecord = {
      id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: this.charCfg.name || 'ناجي',
      job: this.charCfg.job,
      jobName: JOBS[this.charCfg.job]?.[0] || 'ناجي عادي',
      difficulty: this.charCfg.difficulty || 'normal',
      difficultyName: DIFFICULTIES[this.charCfg.difficulty || 'normal'].name,
      timeSec: Math.round(total),
      timeSurvived: this.fmtTime(total),
      day: this.curDay(),
      kills: this.kills,
      cause,
      gangName: this.myGang?.name || p.gang?.name,
      baseBuilt: !!this.base,
      dateIso: new Date().toISOString(),
    };
    this.cb.onGameOverRecord?.(rec);

    this.emitHud({
      cause,
      timeSurvived: this.fmtTime(total),
      kills: this.kills,
      bestText,
    });
  }

  // ===== Multiplayer, Shared World, Kidnapping & Split-Screen Helpers =====
  public isLocalLeader(): boolean {
    return !this.remoteTeam && Boolean(this.base && (this.myGang || this.gangRank === 'boss' || this.localTeamLeader));
  }

  public getLocalTeamId(): string | null {
    if (this.remoteTeam) return this.remoteTeam.teamId;
    if (this.isLocalLeader() && this.localPlayerId) return `team-${this.localPlayerId}`;
    return null;
  }

  public isTeammate(rp: RemotePlayer): boolean {
    const myTid = this.getLocalTeamId();
    return Boolean(myTid && rp.teamId && rp.teamId === myTid);
  }

  public declareTeamLeader(): void {
    if (!this.base) {
      this.toast('⚠️ لازم تبني مقرك الحصين أو تسيطر على مقر عصابة أولاً لتأسيس عصابة أو تيم!');
      return;
    }
    if (this.remoteTeam) {
      this.remoteTeam = null;
      this.cb.onGangLeave?.();
    }
    this.localTeamLeader = true;
    this.gangRank = 'boss';
    if (!this.myGang) {
      this.myGang = { name: `عصابة ${this.charCfg.name}`, col: '#2ecc71' };
    }
    this.emitBaseEvent(this.base, false);
    this.toast('👑 أصبحت الآن قائداً! يمكن لأي لاعب التحدث معك أو طلب الانضمام لتيمك/عصابتك');
    this.emitHud();
  }

  public setRemoteTeam(
    team: {
      teamId: string;
      bossId: string;
      bossName: string;
      gangName: string;
      col?: string;
      basePos?: { x: number; y: number } | null;
    } | null
  ): void {
    if (!team) {
      this.remoteTeam = null;
      this.emitHud();
      return;
    }
    this.localTeamLeader = false;
    this.remoteTeam = {
      teamId: team.teamId,
      bossId: team.bossId,
      bossName: team.bossName,
      gangName: team.gangName,
      col: team.col || '#2ecc71',
      basePos: team.basePos || null,
    };
    this.toast(`🏴 انضممت إلى تيم / عصابة ${team.gangName} بقيادة ${team.bossName}!`);
    this.emitHud();
  }

  public setKidnappedState(info: KidnapInfo | null): void {
    const was = this.player.kidnappedBy;
    this.player.kidnappedBy = info;
    if (info) {
      if (this.player.car) {
        const car = this.player.car;
        this.player.car = null;
        car.sp = 0;
        car.siren = false;
        stopEng();
        this.parkCar(car);
        this.emitCarEvent(car);
      }
      this.player.search = null;
      this.player.cs = null;
      this.player.sleep = null;
      this.player.x = info.cellX + info.cellW / 2;
      this.player.y = info.cellY + info.cellH / 2;
      if (!was || was.bossId !== info.bossId) {
        this.toast(`⛓ تم خطفك وحبسك في مقر ${info.bossName}!`);
      }
    } else if (was) {
      this.toast('🔓 تحررت من الأسر! يمكنك المغادرة الآن');
    }
    this.emitHud();
  }

  public openRemotePlayerDialog(rp: RemotePlayer): void {
    const opts: DialogOption[] = [];
    const mate = this.isTeammate(rp);
    if (rp.isBoss && !mate) {
      opts.push({
        label: `🏴 طلب الانضمام إلى تيم / عصابة ${rp.gangName || rp.name}`,
        action: () => {
          this.cb.onGangRequest?.(rp.id);
          this.toast(`📨 أرسلت طلب انضمام إلى القائد ${rp.name}`);
        },
      });
    }
    if (this.isLocalLeader() && !mate) {
      opts.push({
        label: `📨 دعوة ${rp.name} للانضمام إلى تيمك/عصابتك`,
        action: () => {
          this.cb.onGangInvite?.(rp.id);
          this.toast(`📨 أرسلت دعوة انضمام إلى ${rp.name}`);
        },
      });
    }
    if (!mate && !rp.kidnappedBy && this.base) {
      opts.push({
        label: `⛓ خطف ${rp.name} وحبسه في مقرك`,
        action: () => {
          this.cb.onKidnapAttempt?.(rp.id);
        },
      });
    }
    if (rp.kidnappedBy) {
      opts.push({
        label: `🔓 تحرير ${rp.name} من الحبس`,
        action: () => {
          this.cb.onKidnapRelease?.(rp.id, false);
        },
      });
    }
    if (mate && this.remoteTeam) {
      opts.push({
        label: `🚪 مغادرة التيم (${this.remoteTeam.gangName})`,
        action: () => {
          this.setRemoteTeam(null);
          this.cb.onGangLeave?.();
          this.toast('غادرت التيم');
        },
      });
    }
    if (mate && rp.basePos) {
      opts.push({
        label: '📍 أين مقر الفريق؟',
        action: () => this.toast(`مقر الفريق ناحية ${this.dirW(rp.basePos!.x, rp.basePos!.y)}`),
      });
    }
    if (!rp.isBoss && !this.isLocalLeader() && !mate) {
      opts.push({
        label: this.base
          ? '👑 أسّس قيادتك الخاصة لكي تدعوه لتيمك'
          : '🏠 ابنِ مقراً أولاً لتأسيس عصابة ودعوة اللاعبين',
        action: () => this.declareTeamLeader(),
      });
    }

    const roleTag = rp.kidnappedBy ? '⛓ أسير' : rp.isBoss ? '👑 قائد / رئيس عصابة' : '👤 ناجي';
    const gangTag = rp.gangName ? ` · [${rp.gangName}]` : '';
    const mateTag = mate ? ' (في نفس تيمك ✓)' : '';
    this.openDialog(
      `${roleTag}: ${rp.name}${gangTag}${mateTag}\nالصحة: ${Math.ceil(rp.hp)}/${rp.maxHp} · القتلى: ${rp.kills}`,
      opts
    );
  }

  private emitCampEvent(c: GangCamp): void {
    if (!this.isMpConnected) return;
    if (c === this.base && c.isPlayerBase) {
      this.emitBaseEvent(c, false);
      return;
    }
    this.cb.onWorldEvent?.({
      kind: 'camp',
      camp: {
        id: c.id,
        ownerId: c.owner === 'me' ? this.localPlayerId : null,
        name: c.name,
        col: c.col,
        gClosed: !!c.gClosed,
        prisonClosed: !!(c.prison && c.prison.closed),
        down: !!c.down,
        st: c.st || 0,
      },
    });
  }

  private emitBaseEvent(b: GangCamp | null = this.base, demolished = false): void {
    if (!this.isMpConnected || !b || !this.localPlayerId) return;
    this.cb.onWorldEvent?.({
      kind: 'base',
      base: {
        ownerId: this.localPlayerId,
        ownerName: this.charCfg.name || 'ناجي',
        x: Math.round(b.x),
        y: Math.round(b.y),
        name: this.myGang?.name || b.name,
        col: this.myGang?.col || b.col || '#2ecc71',
        gClosed: !!b.gClosed,
        prisonClosed: !!(b.prison && b.prison.closed),
        st: b.st || 0,
        demolished,
      },
    });
  }

  private removeRemoteBase(ownerId: string): void {
    const rb = this.remoteBases.get(ownerId);
    if (!rb) return;
    if (rb.fs) for (const s of rb.fs) sDel(this.ws, s);
    if (rb.gs) sDel(this.ws, rb.gs);
    if (rb.prison?.door) sDel(this.ws, rb.prison.door);
    if (rb.b) {
      const bu = rb.b;
      for (const d of bu.doors) sDel(this.ws, d.s);
      for (const w of bu.wins) sDel(this.ws, w.s);
      this.ws.doorsA = this.ws.doorsA.filter((d) => !bu.doors.includes(d));
      this.ws.winsA = this.ws.winsA.filter((w) => !bu.wins.includes(w));
      this.ws.containers = this.ws.containers.filter((c) => !bu.cs.includes(c));
      this.ws.solids = this.ws.solids.filter(
        (s) =>
          !(
            (s.kind === 'wall' || s.kind === 'furn') &&
            s.x >= bu.x - 10 &&
            s.x <= bu.x + bu.w + 10 &&
            s.y >= bu.y - 10 &&
            s.y <= bu.y + bu.h + 10
          )
      );
      this.ws.buildings = this.ws.buildings.filter((x) => x !== bu);
    }
    this.ws.gridDirty = true;
    this.remoteBases.delete(ownerId);
  }

  public applyRemoteBase(b: PlayerBaseNetState): void {
    if (b.ownerId === this.localPlayerId) return;
    if (b.demolished) {
      this.removeRemoteBase(b.ownerId);
      return;
    }
    let camp = this.remoteBases.get(b.ownerId);
    if (camp && (Math.abs(camp.x - b.x) > 10 || Math.abs(camp.y - b.y) > 10)) {
      this.removeRemoteBase(b.ownerId);
      camp = undefined;
    }
    if (!camp) {
      camp = {
        id: 2000 + this.remoteBases.size,
        x: b.x,
        y: b.y,
        hw: 410,
        hh: 340,
        name: b.name,
        col: b.col || '#38bdf8',
        boss: b.ownerName,
        g: [],
        remoteOwnerId: b.ownerId,
        isPlayerBase: true,
        st: b.st || 0,
      };
      buildCompoundHQ(this.ws, camp);
      this.remoteBases.set(b.ownerId, camp);
    }
    camp.name = b.name;
    camp.col = b.col || camp.col;
    camp.st = b.st;
    if (camp.gs) {
      if (b.gClosed && !camp.gClosed) {
        camp.gClosed = true;
        sAdd(this.ws, camp.gs);
        this.ws.gridDirty = true;
      } else if (!b.gClosed && camp.gClosed) {
        camp.gClosed = false;
        sDel(this.ws, camp.gs);
        this.ws.gridDirty = true;
      }
    }
    this.setPrisonClosed(camp, b.prisonClosed, true);
  }

  public applyRemoteCamp(cs: CampNetState): void {
    const c = this.ws.camps.find((x) => x.id === cs.id);
    if (!c) return;
    c.name = cs.name || c.name;
    c.col = cs.col || c.col;
    c.st = cs.st;
    c.down = cs.down;
    if (cs.ownerId && cs.ownerId === this.localPlayerId) {
      c.owner = 'me';
      c.remoteOwnerId = null;
    } else {
      c.owner = undefined;
      c.remoteOwnerId = cs.ownerId || null;
    }
    if (c.gs) {
      if (cs.gClosed && !c.gClosed && !c.down) {
        c.gClosed = true;
        sAdd(this.ws, c.gs);
        this.ws.gridDirty = true;
      } else if ((!cs.gClosed || c.down) && c.gClosed) {
        c.gClosed = false;
        sDel(this.ws, c.gs);
        this.ws.gridDirty = true;
      }
    }
    this.setPrisonClosed(c, cs.prisonClosed, true);
  }

  public setHostStatus(isHost: boolean): void {
    this.isMpHost = isHost;
  }

  public syncWorldClock(worldTimeSec?: number): void {
    if (this.isMpHost || typeof worldTimeSec !== 'number' || !Number.isFinite(worldTimeSec)) return;
    if (Math.abs(worldTimeSec - this.time) > 2.5) {
      this.time = worldTimeSec;
      const phase = (this.time % DAY) / DAY;
      this.night = phase > 0.66;
      this.wasNight = this.night;
      this.lastDay = this.curDay();
    }
  }

  public setMultiplayerContext(ctx: {
    connected: boolean;
    isHost: boolean;
    playerId: string | null;
    worldSeed?: number;
    snapshot?: WorldSyncSnapshot | null;
  }): void {
    this.isMpConnected = ctx.connected;
    this.isMpHost = ctx.isHost;
    this.localPlayerId = ctx.playerId;
    if (!ctx.connected) {
      this.remoteTeam = null;
      this.initialWorldSnapshot = null;
      this.worldSeed = undefined;
      this.player.kidnappedBy = null;
      for (const ownerId of Array.from(this.remoteBases.keys())) {
        this.removeRemoteBase(ownerId);
      }
      for (const c of this.ws.carsA) c.remoteDrvId = null;
      this.emitHud();
      return;
    }
    if (ctx.worldSeed !== undefined && ctx.worldSeed !== this.worldSeed) {
      this.initialWorldSnapshot = ctx.snapshot || null;
      this.reset(ctx.worldSeed);
    } else if (ctx.snapshot) {
      this.initialWorldSnapshot = ctx.snapshot;
      this.applyWorldSnapshot(ctx.snapshot);
    }
    if (this.base) {
      this.emitBaseEvent(this.base, false);
    }
  }

  public applyWorldSnapshot(snap: WorldSyncSnapshot): void {
    if (typeof snap.worldTimeSec === 'number' && Number.isFinite(snap.worldTimeSec)) {
      this.time = snap.worldTimeSec;
      const phase = (this.time % DAY) / DAY;
      this.night = phase > 0.66;
      this.wasNight = this.night;
      this.lastDay = this.curDay();
    }
    for (const cs of snap.containers || []) {
      const c = this.ws.containers.find((x) => x.cid === cs.cid);
      if (c) {
        c.searched = cs.searched;
        c.loot = [...cs.loot];
      }
    }
    for (const ds of snap.doors || []) {
      const d = this.ws.doorsA.find((x) => x.did === ds.did);
      if (d) this.setDoor(d, ds.st, ds.hp, true);
    }
    for (const wns of snap.wins || []) {
      const o = this.ws.winsA.find((x) => x.wid === wns.wid);
      if (o) {
        o.st = wns.st;
        if (wns.st !== 'glass') sDel(this.ws, o.s);
      }
    }
    for (const cr of snap.cars || []) {
      this.applyRemoteCarState(cr);
    }
    for (const cm of snap.camps || []) {
      this.applyRemoteCamp(cm);
    }
    for (const bs of snap.bases || []) {
      this.applyRemoteBase(bs);
    }
    if (!this.isMpHost && Array.isArray(snap.zombies)) {
      this.applyRemoteZombies(snap.zombies);
    }
    if (!this.isMpHost && Array.isArray(snap.npcs)) {
      this.applyRemoteNpcs(snap.npcs, snap.deadNpcs || []);
    }
  }

  private applyRemoteCarState(cr: {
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
  }): void {
    const c = this.ws.carsA.find((x) => x.id === cr.id);
    if (!c || this.player.car === c) return;
    c.x = cr.x;
    c.y = cr.y;
    c.cx = cr.cx;
    c.cy = cr.cy;
    c.ang = cr.ang;
    c.hp = cr.hp;
    c.fuel = cr.fuel;
    c.gl = cr.gl;
    c.siren = cr.siren;
    if (cr.hp <= 0) c.dead = 1;
    if (cr.driverId && cr.driverId !== this.localPlayerId) {
      c.remoteDrvId = cr.driverId;
      sDel(this.ws, c);
    } else {
      c.remoteDrvId = null;
      if (!c.drv) sAdd(this.ws, c);
    }
  }

  public applyWorldEvent(ev: WorldEventPayload): void {
    if (ev.kind === 'container') {
      const c = this.ws.containers.find((x) => x.cid === ev.cid);
      if (c) {
        c.searched = ev.searched;
        c.loot = [...ev.loot];
        if (this.lootC === c) {
          if (c.loot.length === 0) this.closeLoot();
          else this.cb.onLoot({ ...c, loot: [...c.loot] });
        }
      }
      return;
    }
    if (ev.kind === 'door') {
      const d = this.ws.doorsA.find((x) => x.did === ev.did);
      if (d) this.setDoor(d, ev.st, ev.hp, true);
      return;
    }
    if (ev.kind === 'win') {
      const o = this.ws.winsA.find((x) => x.wid === ev.wid);
      if (o) {
        o.st = ev.st;
        if (ev.st !== 'glass') sDel(this.ws, o.s);
      }
      return;
    }
    if (ev.kind === 'car') {
      this.applyRemoteCarState(ev);
      return;
    }
    if (ev.kind === 'camp') {
      this.applyRemoteCamp(ev.camp);
      return;
    }
    if (ev.kind === 'base') {
      this.applyRemoteBase(ev.base);
      return;
    }
    if (ev.kind === 'zombie_hit' && this.isMpHost) {
      const z = this.zombies.find((x) => x.id === ev.zid);
      if (z && z.hp > 0) {
        this.hurtZombie(z, ev.dmg, ev.ang, ev.kb, true);
      }
      return;
    }
    if (ev.kind === 'npc_hit' && this.isMpHost) {
      const pool = ev.isArmy ? this.army : this.npcs;
      const q = pool.find((x) => x.id === ev.nid);
      if (q && q.hp > 0) {
        this.hurtNPC(q, ev.dmg, ev.ang, true, true);
      }
    }
  }

  public applyRemoteZombies(list: ZombieNetItem[]): void {
    if (this.isMpHost) return;
    const byId = new Map<number, Zombie>();
    for (const z of this.zombies) byId.set(z.id, z);
    const next: Zombie[] = [];
    const seen = new Set<number>();
    for (const item of list) {
      seen.add(item.id);
      let z = byId.get(item.id);
      if (!z) {
        z = this.makeZombie(item.type, item.x, item.y);
        z.id = item.id;
      } else {
        const d = dist(z.x, z.y, item.x, item.y);
        if (d > 110) {
          z.x = item.x;
          z.y = item.y;
        } else {
          z.x += (item.x - z.x) * 0.55;
          z.y += (item.y - z.y) * 0.55;
        }
      }
      z.hp = item.hp;
      z.max = item.max;
      z.ang = item.ang;
      z.alert = item.alert;
      next.push(z);
    }
    if (this.night) {
      for (const old of this.zombies) {
        if (!seen.has(old.id)) {
          this.corpses.push({ x: old.x, y: old.y, a: old.ang, T: old.T, r: old.r, t: 0 });
          if (this.corpses.length > 40) this.corpses.shift();
          this.addBlood(old.x, old.y, 1.1);
        }
      }
    }
    this.zombies = next;
  }

  public applyRemoteNpcs(list: NpcNetItem[], deadNpcs: number[] = []): void {
    if (this.isMpHost) return;
    for (const id of deadNpcs) this.deadNpcIds.add(id);
    this.npcs = this.npcs.filter((q) => !this.deadNpcIds.has(q.id));
    this.army = this.army.filter((q) => !this.deadNpcIds.has(q.id));

    const npcMap = new Map<number, NPC>();
    for (const q of this.npcs) npcMap.set(q.id, q);
    const armyMap = new Map<number, NPC>();
    for (const q of this.army) armyMap.set(q.id, q);

    for (const item of list) {
      if (this.deadNpcIds.has(item.id) || item.hp <= 0) continue;
      const targetMap = item.army ? armyMap : npcMap;
      let q = targetMap.get(item.id);
      const cp = item.campId != null ? this.ws.camps.find((c) => c.id === item.campId) || null : null;
      const pCamp = item.prisonCampId != null ? this.ws.camps.find((c) => c.id === item.prisonCampId) || null : null;

      if (!q) {
        q = this.makeNPCBase(item.x, item.y, item.col);
        q.id = item.id;
        q.army = item.army;
        q.bandit = item.bandit;
        q.boss = item.boss ? 1 : 0;
        q.sv = item.sv ? 1 : 0;
        q.gun = !!item.gun;
        q.arm = item.arm ?? null;
        q.wk = item.wk ?? null;
        q.cp = cp;
        q.gc = cp || undefined;
        if (item.army) {
          this.army.push(q);
          armyMap.set(q.id, q);
        } else {
          this.npcs.push(q);
          npcMap.set(q.id, q);
          if (cp && !cp.g.includes(q)) cp.g.push(q);
        }
      } else {
        const d = dist(q.x, q.y, item.x, item.y);
        if (d > 140) {
          q.x = item.x;
          q.y = item.y;
        } else {
          q.x += (item.x - q.x) * 0.55;
          q.y += (item.y - q.y) * 0.55;
        }
      }
      q.hp = item.hp;
      q.maxHp = item.maxHp;
      q.face = item.face;
      q.inside = !!item.inside;
      q.mode = item.mode ?? null;
      q.name = item.name;
      q.tacticalRole = item.tacticalRole;
      q.squad = item.squad;
      q.prisonerCamp = pCamp;
    }
  }

  private updateSplitPlayer2(dt: number, p2Pad: PadState | null): void {
    const p2 = this.player2;
    if (!p2) return;

    let mx = 0;
    let my = 0;
    if (p2Pad) {
      mx = p2Pad.moveX;
      my = p2Pad.moveY;
      if (p2Pad.sneak) this.p2Sneaking = !this.p2Sneaking;
      if (p2Pad.nextWeapon) {
        const own = ORDER.filter((k) => p2.owned[k]);
        if (own.length) {
          const i = own.indexOf(p2.weapon);
          p2.weapon = own[(i + 1) % own.length];
          p2.reload = 0;
        }
      }
      if (p2Pad.reload) {
        const w = WEAPONS[p2.weapon];
        if (w.type === 'gun' && w.ammo && w.mag && w.reload && p2.reload <= 0) {
          const mk = p2.weapon as keyof Player['mag'];
          if (p2.mag[mk] < w.mag && p2.ammo[w.ammo] > 0) {
            p2.reload = w.reload;
            p2.reloadMax = w.reload;
            sfx.reload();
          }
        }
      }
      if (p2Pad.heal) {
        if (p2.inv.medkit > 0) {
          p2.inv.medkit--;
          p2.bleed = 0;
          p2.hp = Math.min(p2.maxHp, p2.hp + 70);
          sfx.pick();
        } else if (p2.inv.bandage > 0) {
          p2.inv.bandage--;
          p2.bleed = 0;
          p2.hp = Math.min(p2.maxHp, p2.hp + 30);
          sfx.pick();
        }
      }
      if (p2Pad.eat && p2.inv.food > 0 && p2.hunger < 97) {
        p2.inv.food--;
        p2.fillH = (p2.fillH || 0) + 38;
        sfx.eat();
      }
      if (p2Pad.drink && p2.inv.water > 0 && p2.thirst < 97) {
        p2.inv.water--;
        p2.fillT = (p2.fillT || 0) + 42;
        sfx.eat();
      }
      if (p2Pad.push) {
        p2.swing = 0.2;
        sfx.push();
        for (const z of this.zombies) {
          if (dist(p2.x, p2.y, z.x, z.y) < z.r + 48) {
            const a = Math.atan2(z.y - p2.y, z.x - p2.x);
            z.kx += Math.cos(a) * 440;
            z.ky += Math.sin(a) * 440;
            z.stun = 0.8;
          }
        }
      }
      if (p2Pad.door) {
        let bestDoor: Door | null = null;
        let bd = 60;
        for (const d of this.ws.doorsA) {
          const e = rectDist(p2.x, p2.y, d);
          if (e < bd) {
            bd = e;
            bestDoor = d;
          }
        }
        if (bestDoor && bestDoor.st !== 'broken') {
          this.setDoor(bestDoor, bestDoor.st === 'open' ? 'locked' : 'open', 100);
          sfx.lock();
        }
      }
      if (p2Pad.interact) {
        if (p2.car) {
          if (p2.car.sp < 65) {
            const car = p2.car;
            p2.car = null;
            car.sp = 0;
            this.parkCar(car);
            this.emitCarEvent(car);
            p2.x = car.cx + 46;
            p2.y = car.cy;
          }
        } else {
          // Search nearest container
          let bestC: Container | null = null;
          let cd = 40;
          for (const c of this.ws.containers) {
            if ((c.fl || 0) !== (p2.floor || 0)) continue;
            const d = rectDist(p2.x, p2.y, c);
            if (d < cd) {
              cd = d;
              bestC = c;
            }
          }
          if (bestC && !bestC.searched) {
            bestC.searched = true;
            const rolls = Math.floor(rnd(1, 3));
            bestC.loot = [];
            for (let i = 0; i < rolls; i++) {
              const k = pick(LOOT[bestC.kind]);
              if (k !== 'nothing') {
                this.giveLoot(k, p2);
              }
            }
            sfx.pick();
            this.toast('🎮 لاعب 2 فتّش الصندوق وأخذ الغنائم');
            if (this.isMpConnected && bestC.cid !== undefined) {
              this.cb.onWorldEvent?.({ kind: 'container', cid: bestC.cid, searched: true, loot: [] });
            }
          } else {
            // Enter nearby car
            const car = this.ws.carsA.find(
              (c) => !c.drv && !c.remoteDrvId && !c.dead && c !== this.player.car && rectDist(p2.x, p2.y, c) < 42
            );
            if (car) {
              car.drv = 1;
              car.hot = 1;
              p2.car = car;
              sDel(this.ws, car);
              p2.x = car.cx;
              p2.y = car.cy;
              sfx.lock();
              this.emitCarEvent(car);
            }
          }
        }
      }
    } else {
      // Fallback keyboard controls when no second pad is connected (I/J/K/L + U/O)
      if (this.keys.KeyI) my -= 1;
      if (this.keys.KeyK) my += 1;
      if (this.keys.KeyJ) mx -= 1;
      if (this.keys.KeyL) mx += 1;
    }

    let ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
      ml = 1;
    }

    this.p2Sprinting = Boolean(p2Pad?.sprint) && ml > 0.2 && p2.st > 1;
    p2.sprinting = this.p2Sprinting;
    p2.mv = ml > 0.05;
    p2.sn = !p2.sprinting && p2.mv && this.p2Sneaking;
    if (p2.sprinting) {
      p2.st = Math.max(0, p2.st - dt * 22);
      p2.stDelay = 0.8;
    } else {
      p2.stDelay -= dt;
      if (p2.stDelay <= 0) p2.st = Math.min(p2.maxSt, p2.st + dt * 18);
    }

    p2.hunger = Math.max(0, p2.hunger - (dt * 100) / 250);
    p2.thirst = Math.max(0, p2.thirst - (dt * 100) / 190);
    if (p2.fillH > 0) {
      const g = Math.min(p2.fillH, dt * 3.5);
      p2.fillH -= g;
      p2.hunger = Math.min(100, p2.hunger + g);
    }
    if (p2.fillT > 0) {
      const g = Math.min(p2.fillT, dt * 4);
      p2.fillT -= g;
      p2.thirst = Math.min(100, p2.thirst + g);
    }

    const spd2 = PLAYER_BASE_SPEED * (p2.sprinting ? 1.45 : 1) * (p2.sn ? 0.55 : 1);
    if (p2.car) {
      const c = p2.car;
      const def = CAR_TYPES[c.type] || CAR_TYPES.sedan;
      const maxSp = (p2.sprinting && c.fuel > 0 ? def.nitro : def.speed) + c.upg.turbo * 30;
      if (ml > 0.15 && c.fuel > 0) {
        const d = angDiff(Math.atan2(my, mx), c.ang);
        c.ang += clamp(d, -3.2 * dt, 3.2 * dt);
        c.sp = Math.min(c.sp + maxSp * 0.95 * dt, maxSp);
      } else {
        c.sp = Math.max(0, c.sp - 160 * dt);
      }
      if (c.fuel > 0) c.fuel = Math.max(0, c.fuel - dt * 0.25);
      c.cx += Math.cos(c.ang) * c.sp * dt;
      c.cy += Math.sin(c.ang) * c.sp * dt;
      const e = { x: c.cx, y: c.cy };
      collide(this.ws, e, 24);
      c.cx = e.x;
      c.cy = e.y;
      c.x = c.cx - c.w / 2;
      c.y = c.cy - c.h / 2;
      p2.x = c.cx;
      p2.y = c.cy;
      p2.ang = c.ang;
      if (c.sp > 75) {
        for (const z of this.zombies) {
          if (z.hp > 0 && dist(z.x, z.y, c.cx, c.cy) < z.r + 26) {
            this.hurtZombie(z, c.sp * 0.45 * c.ramMult, c.ang, 240);
          }
        }
      }
    } else {
      p2.x += mx * spd2 * dt;
      p2.y += my * spd2 * dt;
      collide(this.ws, p2, p2.r);
    }

    p2.walk += dt * ml * (p2.sprinting ? 16 : 10);
    p2.cd -= dt;
    p2.swing -= dt;
    p2.flash -= dt;
    p2.hurt -= dt;

    if (p2.reload > 0) {
      p2.reload -= dt;
      if (p2.reload <= 0) {
        const w = WEAPONS[p2.weapon];
        if (w.type === 'gun' && w.mag && w.ammo) {
          const mk = p2.weapon as keyof Player['mag'];
          const n = Math.min(w.mag - p2.mag[mk], p2.ammo[w.ammo]);
          p2.mag[mk] += n;
          p2.ammo[w.ammo] -= n;
        }
        p2.reload = 0;
      }
    }

    if (p2Pad && p2Pad.aimActive) {
      p2.ang = Math.atan2(p2Pad.aimY, p2Pad.aimX);
    } else if (ml > 0.15 && !p2.car) {
      p2.ang = Math.atan2(my, mx);
    }

    const p2Attack = !p2.car && (Boolean(p2Pad?.atk) || (!p2Pad && !!this.keys.KeyU));
    if (p2Attack && p2.cd <= 0) {
      const w = WEAPONS[p2.weapon];
      if (w.type === 'melee') {
        p2.cd = w.cd;
        p2.swing = 0.2;
        sfx.swing();
        const range = w.range || 45;
        for (const z of this.zombies) {
          if (z.hp > 0 && dist(p2.x, p2.y, z.x, z.y) < range + z.r) {
            this.hurtZombie(z, w.dmg, Math.atan2(z.y - p2.y, z.x - p2.x), w.kb || 80);
            if (z.hp <= 0) this.p2Kills++;
          }
        }
        for (const q of this.npcs) {
          if (!q.inside && q.hp > 0 && dist(p2.x, p2.y, q.x, q.y) < range + 14) {
            this.hurtNPC(q, w.dmg, Math.atan2(q.y - p2.y, q.x - p2.x), true);
            if (q.hp <= 0) this.p2Kills++;
          }
        }
      } else if (w.ammo && w.mag && w.speed && p2.reload <= 0) {
        const mk = p2.weapon as keyof Player['mag'];
        if (p2.mag[mk] > 0) {
          p2.mag[mk]--;
          p2.cd = w.cd;
          p2.flash = 0.07;
          (sfx[p2.weapon as keyof typeof sfx] as () => void)();
          const pellets = w.pellets || 1;
          for (let i = 0; i < pellets; i++) {
            const a = p2.ang + rnd(-(w.spread || 0.04), w.spread || 0.04);
            const s = w.speed * rnd(0.92, 1.08);
            const bx = p2.x + Math.cos(p2.ang) * 24;
            const by = p2.y + Math.sin(p2.ang) * 24;
            this.bullets.push({
              x: bx,
              y: by,
              vx: Math.cos(a) * s,
              vy: Math.sin(a) * s,
              life: 0.65,
              dmg: w.dmg,
              owner: 'player',
            });
          }
        } else if (p2.ammo[w.ammo] > 0) {
          p2.reload = w.reload || 1.2;
          p2.reloadMax = p2.reload;
          sfx.reload();
        }
      }
    }

    // Zombies can also attack player 2
    if (!p2.car && !p2.floor) {
      for (const z of this.zombies) {
        if (z.hp > 0 && dist(z.x, z.y, p2.x, p2.y) < z.r + p2.r + 5 && z.atk <= 0) {
          z.atk = 0.9;
          p2.hp -= z.T.dmg * 0.7;
          p2.hurt = 0.35;
          sfx.hurt();
        }
      }
    }

    // Pickup ground items for P2
    this.items = this.items.filter((it) => {
      if (dist(it.x, it.y, p2.x, p2.y) < 24) {
        this.giveLoot(it.k, p2);
        sfx.pick();
        return false;
      }
      return true;
    });

    // Nearest hint for P2
    const cNear = this.ws.containers.find((c) => !c.searched && rectDist(p2.x, p2.y, c) < 40);
    const carNear = this.ws.carsA.find((c) => !c.drv && !c.dead && c !== this.player.car && rectDist(p2.x, p2.y, c) < 42);
    if (p2.car) {
      this.p2LastPrompt = `${p2.car.typeName} — ✕ للنزول`;
    } else if (cNear) {
      this.p2LastPrompt = `✕ لتفتيش ${CNAME[cNear.kind]}`;
    } else if (carNear) {
      this.p2LastPrompt = `✕ لركوب ${carNear.typeName}`;
    } else {
      this.p2LastPrompt = '';
    }

    if (p2.hp <= 0) {
      p2.hp = Math.round(p2.maxHp * 0.55);
      p2.hunger = Math.max(45, p2.hunger);
      p2.thirst = Math.max(45, p2.thirst);
      p2.x = this.player.x + 40;
      p2.y = this.player.y + 18;
      this.toast('🔄 سقط لاعب 2 وعاد بجانب لاعب 1!');
    }
  }

  public getLocalNetState(id = '') {
    const p = this.player;
    const boss = this.isLocalLeader();
    const tid = this.getLocalTeamId() || undefined;
    const gName = this.remoteTeam?.gangName || this.myGang?.name || p.gang?.name || (boss ? `فريق ${this.charCfg.name}` : undefined);
    const gCol = this.remoteTeam?.col || this.myGang?.col || (boss ? '#2ecc71' : undefined);
    return {
      id,
      name: this.charCfg.name || 'ناجي',
      x: p.x,
      y: p.y,
      ang: p.ang,
      hp: Math.max(0, Math.round(p.hp)),
      maxHp: p.maxHp,
      weapon: p.weapon,
      inCar: !!p.car,
      carId: p.car ? p.car.id : null,
      carType: p.car ? p.car.type : null,
      carColor: p.car ? p.car.color : null,
      carAng: p.car ? p.car.ang : 0,
      carSiren: !!(p.car && p.car.siren),
      floor: p.floor,
      sprinting: p.sprinting,
      sneaking: this.sneakOn,
      swing: p.swing,
      flash: p.flash,
      walk: p.walk,
      isBoss: boss,
      teamId: tid,
      gangName: gName,
      gangCol: gCol,
      bossId: this.remoteTeam?.bossId || (boss ? this.localPlayerId || undefined : undefined),
      bossName: this.remoteTeam?.bossName || (boss ? this.charCfg.name : undefined),
      basePos: this.base ? { x: Math.round(this.base.x), y: Math.round(this.base.y) } : null,
      kidnappedBy: p.kidnappedBy || null,
      kills: this.kills,
      day: this.curDay(),
      charCfg: {
        name: this.charCfg.name,
        skin: this.charCfg.skin,
        hair: this.charCfg.hair,
        shirt: this.charCfg.shirt,
        hairStyle: this.charCfg.hairStyle,
        outfitStyle: this.charCfg.outfitStyle,
        job: this.charCfg.job,
        difficulty: this.charCfg.difficulty,
      },
    };
  }

  public setRemotePlayers(list: RemotePlayer[]): void {
    this.remotePlayers.clear();
    for (const rp of list) {
      this.remotePlayers.set(rp.id, rp);
    }
  }

  public upsertRemotePlayer(rp: RemotePlayer): void {
    this.remotePlayers.set(rp.id, rp);
  }

  public removeRemotePlayer(id: string): void {
    this.remotePlayers.delete(id);
    this.removeRemoteBase(id);
    for (const c of this.ws.carsA) {
      if (c.remoteDrvId === id) {
        c.remoteDrvId = null;
        if (!c.drv) sAdd(this.ws, c);
      }
    }
  }

  public spawnRemoteShot(shot: { x: number; y: number; ang: number; speed: number }): void {
    this.remoteBullets.push({
      x: shot.x,
      y: shot.y,
      vx: Math.cos(shot.ang) * shot.speed,
      vy: Math.sin(shot.ang) * shot.speed,
      life: 0.65,
      col: '#38bdf8',
    });
  }

  public applyRemoteDamage(dmg: number, attackerName: string): void {
    if (this.state !== 'play' || this.player.hp <= 0) return;
    this.damagePlayer(dmg, true, 0);
    this.toast(`⚔ أصابك اللاعب ${attackerName}!`);
  }

  public emitHud(overSummary: HudSnapshot['overSummary'] = null): void {
    const p = this.player;
    const phase = (this.time % DAY) / DAY;
    const hr = (6 + phase * 24) % 24;
    const hh = String(Math.floor(hr)).padStart(2, '0');
    const mm = String(Math.floor((hr % 1) * 6) * 10).padStart(2, '0');

    const moodles: Array<{ text: string; color: string }> = [];
    if (p.inf != null) moodles.push({ text: `عدوى ${Math.max(0, (3 * DAY - (this.time - p.inf)) / DAY).toFixed(1)} يوم`, color: '#b07cd6' });
    if (p.bleed) moodles.push({ text: 'نزيف', color: '#d64541' });
    if (p.held && !p.car) moodles.push({ text: 'ممسوك! ادفع', color: '#ff7a5a' });
    if (p.hunger < 30) moodles.push({ text: 'جوع', color: '#e8a33d' });
    if (p.thirst < 30) moodles.push({ text: 'عطش', color: '#4aa3df' });
    if (p.wt > p.cap) moodles.push({ text: 'حمل ثقيل', color: '#aaa' });
    if (p.sn) moodles.push({ text: 'تسلل', color: '#9fc46a' });
    if (this.rain) moodles.push({ text: 'مطر', color: '#6a8fb5' });

    const own = ORDER.filter((k) => p.owned[k]);
    const slots = own.map((k) => {
      const w = WEAPONS[k];
      let sub = '—';
      let low = false;
      if (k !== 'fists') {
        if (w.type === 'melee') {
          const pct = Math.ceil(((p.dur[k] || 0) / (w.dur || 1)) * 100);
          sub = `${pct}%`;
          low = pct < 25;
        } else if (w.ammo) {
          const mag = p.mag[k as keyof Player['mag']] || 0;
          const res = p.ammo[w.ammo] || 0;
          sub = k === p.weapon && p.reload > 0 ? 'تلقيم...' : `${mag}/${res}`;
          low = mag + res === 0;
        }
      }
      return { id: k, name: w.name, sub, selected: k === p.weapon, low };
    });

    const c = this.nearestContainer();
    let prompt = '';
    if (p.search) prompt = 'جاري التفتيش... لا تتحرك';
    else if (c && !c.searched && !p.car) prompt = `${CNAME[c.kind]} — ${this.isTouch ? 'اضغط تفتيش' : 'اضغط E للتفتيش'}`;
    else if (!p.car && this.nearTV()) prompt = `تلفزيون — ${this.isTouch ? 'اضغط تفتيش' : 'اضغط E'} لتغيير القناة`;
    else prompt = this.nearHint();

    let tvSubtitle = '';
    for (const v of this.ws.tvsA) {
      if (v.ch && Math.abs(v.x - p.x) < 260 && Math.abs(v.y - p.y) < 260) {
        const ch = TVCH[v.ch - 1];
        tvSubtitle = `📺 ${ch[0]} — ${ch[1][Math.floor(performance.now() / 6000) % ch[1].length]}`;
        break;
      }
    }

    const best = this.loadBest();
    const gr = this.nearGarage();
    const padSummary = getConnectedGamepadSummary();

    let p2Hud: HudSnapshot['p2Hud'] = null;
    if (this.splitScreen && this.player2) {
      const p2 = this.player2;
      const w2 = WEAPONS[p2.weapon];
      const ammoText =
        w2.type === 'gun' && w2.ammo
          ? `${p2.mag[p2.weapon as keyof Player['mag']] || 0}/${p2.ammo[w2.ammo] || 0}`
          : 'أبيض';
      p2Hud = {
        name: this.charCfg2?.name || 'لاعب 2',
        hp: p2.hp,
        maxHp: p2.maxHp,
        hunger: p2.hunger,
        thirst: p2.thirst,
        stamina: p2.st,
        maxStamina: p2.maxSt,
        weaponName: w2.name,
        ammoText,
        inCar: !!p2.car,
        carTypeName: p2.car ? p2.car.typeName : '',
        kills: this.p2Kills,
        prompt: this.p2LastPrompt,
        kidnappedByName: p2.kidnappedBy?.bossName || null,
        hasBase: !!this.base,
        padLabel: padSummary.length >= 2 ? 'يد PS 2' : padSummary.length === 1 ? 'يد PS 1' : 'كيبورد IJKL',
      };
    }

    this.cb.onHud({
      screen: this.state,
      hp: p.hp,
      maxHp: p.maxHp,
      hunger: p.hunger,
      thirst: p.thirst,
      stamina: p.st,
      maxStamina: p.maxSt,
      difficultyName: DIFFICULTIES[this.charCfg.difficulty || 'normal'].name,
      escapedPrisonersCount: this.npcs.filter((q) => q.hp > 0 && !!q.escapedFrom).length,
      inCar: !!p.car,
      carType: p.car ? p.car.type : null,
      carTypeName: p.car ? p.car.typeName : '',
      carFuelPct: p.car ? (p.car.fuel / p.car.maxFuel) * 100 : 0,
      carHpPct: p.car ? (p.car.hp / p.car.maxHp) * 100 : 0,
      carGlassPct: p.car ? (p.car.gl / GLASS) * 100 : 0,
      carSiren: !!(p.car && p.car.siren),
      day: this.curDay(),
      night: this.night,
      clockText: `اليوم ${this.curDay()} · ${this.night ? 'ليل' : 'نهار'} ${hh}:${mm}`,
      kills: this.kills,
      armorPct: ((p.vest || 0) > 0 ? 40 : 0) + ((p.helmet || 0) > 0 ? 15 : 0) + ((p.jacket || 0) > 0 ? 10 : 0),
      inv: { ...p.inv },
      moodles,
      slots,
      prompt,
      searchHot: !!(c && !c.searched && !p.car),
      sprinting: p.sprinting,
      sneaking: this.sneakOn,
      fuelHot: !!(p.car && this.nearPump(p.car.cx, p.car.cy, 95)) || p.rf,
      sleepHot: !p.car && !p.sleep && this.nearBed(),
      garageHot: !!(gr && gr.car),
      sleepOverlay: {
        visible: !!p.sleep,
        opacity: p.sleep ? Math.max(0, Math.min(1, p.sleep.t * 2.2, (p.sleep.dur - p.sleep.t) * 2.2)) : 0,
      },
      tvSubtitle,
      missionText: this.bm && this.bm.cur ? `🎯 ${this.mTxt(this.bm.cur)}${this.capd ? ' — اضغط (J) للهروب' : ''}` : '',
      gangText: this.remoteTeam
        ? `🏴 تيم ${this.remoteTeam.gangName} · القائد: ${this.remoteTeam.bossName}`
        : this.myGang
        ? `🏴 ${this.myGang.name} — ${this.npcs.filter((q) => q.mine).length} عضو · مقرات محتلة: ${this.ws.camps.filter((c) => c.owner).length}${this.pKid.length ? ` · مخطوفين: ${this.pKid.length}` : ''}`
        : '',
      canEscapeMission: !!(this.capd && this.bm?.cur && !this.imprisoned),
      imprisoned: this.imprisoned,
      deniedFood: this.deniedFood,
      gangMemberText: this.imprisoned
        ? `⛓ محبوس في حبس ${this.capd?.c.name || 'المقر'} — يأتيك حارس بـ 2 أكل و 2 ماء يومياً (اضغط N للنوم ليوم جديد)`
        : this.huntedByCamp
        ? `🚨 مطارد من عصابة ${this.huntedByCamp.name} — دورية البحث تدور عليك!`
        : p.gang
        ? `🏴 ${p.gang.name} (${this.gangRank === 'boss' ? 'رئيس' : this.gangRank === 'deputy' ? 'نائب الرئيس (صلاحيات)' : 'عضو'}) · شعبية: ${this.gangRep}/6 · مهام: ${this.gangMissionsDone}/3 · مخزن الأكل: ${p.gang.foodStock ?? 10}`
        : '',
      hasArmyRole: this.aRole,
      armySoldiersCount: this.army.filter((q) => q.squad === 'me' && q.hp > 0).length,
      hasBase: !!this.base,
      kidnappedByName: p.kidnappedBy?.bossName || null,
      splitScreen: this.splitScreen,
      connectedPads: Math.max(this.connectedPads, padSummary.length),
      p2Hud,
      overSummary,
      pauseSummary: `اليوم ${this.curDay()} · قتلى ${this.kills} · قطع غيار ${p.inv.scrap} · وزن ${p.wt.toFixed(1)}/${p.cap.toFixed(0)}`,
      bestRecordText: best ? `أفضل رقم: ${this.fmtTime(best.t)} · ${best.k} قتيل` : '',
    });
  }
}
