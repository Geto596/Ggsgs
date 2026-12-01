export type GameScreenState = 'menu' | 'play' | 'pause' | 'over';

export type WeaponId =
  | 'fists'
  | 'knife'
  | 'pan'
  | 'machete'
  | 'bat'
  | 'cleaver'
  | 'katana'
  | 'axe'
  | 'pistol'
  | 'smg'
  | 'shotgun'
  | 'rifle'
  | 'sniper';

export type AmmoType = 'p' | 's' | 'r';

export interface WeaponDef {
  name: string;
  type: 'melee' | 'gun';
  dmg: number;
  cd: number;
  range?: number;
  arc?: number;
  kb?: number;
  dur?: number;
  ammo?: AmmoType;
  mag?: number;
  reload?: number;
  pellets?: number;
  spread?: number;
  noise?: number;
  speed?: number;
  len?: number;
}

export type ContainerKind =
  | 'fridge'
  | 'cabinet'
  | 'crate'
  | 'shelf'
  | 'medcab'
  | 'locker'
  | 'wardrobe'
  | 'crop';

export type BuildingKind =
  | 'house'
  | 'warehouse'
  | 'market'
  | 'pharmacy'
  | 'farm'
  | 'police'
  | 'gas'
  | 'garage'
  | 'hideout';

export type CarTypeId =
  | 'sedan'
  | 'sports'
  | 'pickup'
  | 'suv'
  | 'police'
  | 'van'
  | 'ambulance'
  | 'military';

export interface CarTypeDef {
  id: CarTypeId;
  name: string;
  speed: number;
  nitro: number;
  hp: number;
  fuelMax: number;
  seats: number;
  ramMult: number;
  w: number;
  h: number;
  colors: string[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Solid extends Rect {
  kind: 'wall' | 'door' | 'win' | 'furn' | 'car' | 'pump' | 'hqwall' | 'hqgate' | 'armywall';
  t?: string;
  f?: number;
  b?: Building;
}

export interface Door {
  did?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  ex: boolean;
  st: 'open' | 'locked' | 'broken';
  hp: number;
  a: number;
  wl: boolean;
  bKind?: BuildingKind;
  s: Solid;
}

export interface WindowObj {
  wid?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  st: 'glass' | 'broken' | 'cleared';
  hp: number;
  s: Solid;
}

export interface Furniture extends Rect {
  t: 'bed' | 'sofa' | 'table' | 'ktable' | 'stove' | 'counter' | 'lift' | 'tires' | 'workbench';
  kind?: 'furn';
}

export interface Container extends Rect {
  cid?: number;
  kind: ContainerKind;
  searched: boolean;
  b: Building;
  fl?: number;
  loot?: string[];
  nowater?: boolean;
}

export interface TVObj extends Rect {
  ch: number;
}

export interface Pump extends Solid {
  kind: 'pump';
  f: number;
  b: Building;
}

export interface GaragePad extends Rect {
  b: Building;
}

export interface Building extends Rect {
  kind: BuildingKind;
  roofA: number;
  cs: Container[];
  cs2: Container[];
  fn: Furniture[];
  fn2: Furniture[];
  doors: Door[];
  wins: WindowObj[];
  two?: boolean;
  st?: Rect;
  rA?: Rect;
  tv?: TVObj;
  tint?: string;
  bush?: Array<{ x: number; y: number; r: number; f: string | null }>;
  field?: Rect;
  pumps?: Pump[];
  canopy?: Rect;
  pad?: GaragePad;
}

export interface CarUpgrades {
  armor: number; // 0..3
  turbo: number; // 0..3
  tank: number;  // 0..3
}

export interface Car extends Rect {
  kind: 'car';
  type: CarTypeId;
  typeName: string;
  color: string;
  id: number;
  kl: 'u' | 't' | 'n';
  su: number;
  st: number;
  brk: number;
  hot: number;
  alarm: number;
  sp: number;
  wh: number;
  hp: number;
  maxHp: number;
  gl: number;
  fuel: number;
  maxFuel: number;
  seats: number;
  ramMult: number;
  upg: CarUpgrades;
  dn: Array<{ x: number; y: number; r: number; a: number }>;
  ang: number;
  cx: number;
  cy: number;
  drv?: number;
  remoteDrvId?: string | null;
  dead?: number;
  lw?: number;
  gw?: number;
  fw?: number;
  sm?: number;
  nt?: number;
  an?: number;
  siren?: boolean;
}

export interface Tree {
  x: number;
  y: number;
  r: number;
}

export type ZombieType = 'n' | 'run' | 'tank' | 'cop' | 'crawl' | 'bloat';

export interface ZombieTypeDef {
  hp: number;
  hpd: number;
  sp: [number, number];
  r: number;
  dmg: number;
  kb: number;
  dd?: number;
  arm: string;
  shirt: string;
  head: string;
}

export interface Zombie {
  id: number;
  x: number;
  y: number;
  type: ZombieType;
  T: ZombieTypeDef;
  r: number;
  hp: number;
  max: number;
  speed: number;
  ang: number;
  wang: number;
  wt: number;
  idle: boolean;
  alert: number;
  atk: number;
  stuck: number;
  detour: number;
  dang: number;
  hit: number;
  kx: number;
  ky: number;
  ph: number;
  bite: number;
  bq: number;
  bt: Player | null;
  stun?: number;
  dh?: number;
}

export interface Corpse {
  x: number;
  y: number;
  a: number;
  T: ZombieTypeDef;
  r: number;
  t: number;
}

export type BulletOwner = 'player' | 'survivor' | 'bandit' | 'army';

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  dmg: number;
  owner: BulletOwner;
  campId?: number;
  shooter?: NPC;
}

export interface GroundItem {
  x: number;
  y: number;
  k: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: string;
  sz: number;
  k: 'dot' | 'shell';
  rot?: number;
}

export interface BloodStain {
  x: number;
  y: number;
  r: number;
  rot: number;
}

export interface DamageNumber {
  x: number;
  y: number;
  v: number;
  t: number;
  col?: string;
}

export interface GrenadeObj {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  fuse: number;
  owner: 'player' | 'player2';
}

export interface ShockwaveRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  col: string;
}

export interface AirdropCrate {
  id: number;
  x: number;
  y: number;
  opened: boolean;
  smokeT: number;
  spawnedAt: number;
}

export interface HqTurret {
  x: number;
  y: number;
  ang: number;
  cd: number;
  level: number;
  flash: number;
}

export interface GangCamp {
  id: number;
  x: number;
  y: number;
  hw: number;
  hh: number;
  name: string;
  col: string;
  boss: string;
  g: NPC[];
  b?: Building;
  fs?: Solid[];
  gs?: Solid;
  gClosed?: boolean;
  down?: boolean;
  owner?: 'me';
  remoteOwnerId?: string | null;
  st?: number;
  underAttack?: number;
  run?: {
    m: NPC[];
    tg: Container;
    s: 'go' | 'loot' | 'back';
    t: number;
    t2?: number;
    pl: boolean;
  } | null;
  nr?: number;
  gm?: { m: 'open' | 'closed'; u: number };
  rq?: number;
  isPlayerBase?: boolean;
  negDone?: boolean;
  truce?: boolean;
  foodStock?: number;
  patrolCd?: number;
  patrolRun?: {
    members: NPC[];
    tg: Container;
    stage: 'go' | 'loot' | 'back';
    timer: number;
    hasPlayer: boolean;
  } | null;
  prison?: {
    x: number;
    y: number;
    w: number;
    h: number;
    door: Solid;
    closed: boolean;
  };
  prisoners?: NPC[];
  caretakerDay?: number;
  secPatrolCd?: number;
}

export interface ArmyBase {
  id: number;
  x: number;
  y: number;
  hw: number;
  hh: number;
  isMain: boolean;
  name: string;
  targetSoldiers: number;
  fs: Solid[];
  tents: Rect[];
  helipad?: boolean;
}

export interface NPC {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  col: string;
  gift: boolean;
  ph: number;
  pause: number;
  hp: number;
  maxHp: number;
  gun: boolean;
  ammo: number;
  cd: number;
  face: number;
  inside: boolean;
  home: Building | null;
  tr: { x: number; y: number; t: number } | null;
  // Survivor fields
  sv?: number;
  role?: 'leader' | 'gather';
  bag: number;
  team: number;
  cmd: 'follow' | 'gather' | 'guard' | 'attack';
  tg: Container | null;
  look: number;
  hid?: number;
  ms?: { k: [string, string]; n: number } | null;
  hu?: number;
  th?: number;
  inf?: number | null;
  arm?: 'gun' | 'melee' | null;
  am?: number;
  wk?: WeaponId | null;
  asked?: number;
  cd2?: number;
  def?: number;
  dsc?: number;
  fz?: number;
  lx?: number;
  ly?: number;
  sk?: number;
  sk2?: number;
  zc?: number;
  sc?: number;
  mine?: number;
  tacticalRole?: 'sniper' | 'medic' | 'guard' | 'none';
  // Bandit / Gang fields
  bandit?: boolean;
  mode?: 'threat' | 'fight' | 'flee' | null;
  t?: number;
  fl?: number;
  boss?: number;
  camp?: number;
  cp?: GangCamp | null;
  gc?: GangCamp;
  ov?: number;
  amb?: number;
  run?: GangCamp | null;
  pw?: { x: number; y: number };
  pt?: number;
  wait?: number;
  hx?: number | null;
  hy?: number | null;
  hunter?: boolean;
  prisonerCamp?: GangCamp | null;
  prisonGuard?: boolean;
  caretaker?: boolean;
  wantsToJoin?: boolean;
  escapedFrom?: GangCamp | null;
  chaseEscapee?: NPC | null;
  gatherTask?: {
    item: 'food' | 'water' | 'scrap' | 'ammo_p' | 'ammo_r' | 'medkit' | 'bandage' | 'fuel';
    label: string;
    amount: number;
    tg: Container;
    stage: 'go' | 'loot' | 'return';
    timer: number;
  } | null;
  prisonTask?: {
    item: 'food' | 'water' | 'scrap' | 'ammo_p' | 'bandage';
    label: string;
    amount: number;
    tg: Container;
    stage: 'go' | 'loot' | 'return';
    timer: number;
    camp: GangCamp;
  } | null;
  // Army fields
  army?: boolean;
  sq?: number;
  baseId?: number;
  squad?: 'me';
  gx?: number;
  gy?: number;
  ox: number;
  oy: number;
  hunt?: number;
  said?: number;
  armyPatrol?: { originX: number; originY: number; tx: number; ty: number; timer: number } | null;
  // Anti-stuck detour & A* pathfinding
  sdt?: number;
  sds?: number;
  stk?: number;
  px?: number;
  py?: number;
  st?: number;
  detourT?: number;
  detourA?: number;
  path?: Array<{ x: number; y: number }>;
  pathAt?: number;
  pathTx?: number;
  pathTy?: number;
  // Gang member identity, training, tactical anchor & boss-defense targeting
  name?: string;
  training?: GangTrainingStats;
  trainingTask?: GangTrainingTask | null;
  targetAttacker?: NPC | null;
  targetAttackerUntil?: number;
  guardAnchor?: { x: number; y: number } | null;
}

export type GangTrainingSkill = 'aim' | 'speed' | 'endurance';

export interface GangTrainingStats {
  aim: number;
  speed: number;
  endurance: number;
  missionsDone: number;
}

export interface GangTrainingTask {
  skill: GangTrainingSkill;
  label: string;
  stage: 'go' | 'drill' | 'return';
  tx: number;
  ty: number;
  timer: number;
}

export interface TrainingMemberView {
  id: number;
  name: string;
  tacticalRole: 'sniper' | 'medic' | 'guard' | 'none';
  hp: number;
  maxHp: number;
  gun: boolean;
  weaponName: string;
  training: GangTrainingStats;
  activeTask: { skill: GangTrainingSkill; label: string; stage: 'go' | 'drill' | 'return' } | null;
}

export interface TrainingModalState {
  gangName: string;
  members: TrainingMemberView[];
}

export interface SurvivorRecord {
  id: string;
  name: string;
  job: JobId;
  jobName: string;
  difficulty: DifficultyId;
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

export interface KidnapInfo {
  bossId: string;
  bossName: string;
  gangName: string;
  cellX: number;
  cellY: number;
  cellW: number;
  cellH: number;
}

export interface RemotePlayer {
  id: string;
  name: string;
  x: number;
  y: number;
  ang: number;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  inCar: boolean;
  carId?: number | null;
  carType?: CarTypeId | null;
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
  kidnappedBy?: KidnapInfo | null;
  kills: number;
  day: number;
  charCfg: Omit<CharacterConfig, 'done'>;
  updatedAt: number;
}

export interface ZombieNetItem {
  id: number;
  x: number;
  y: number;
  type: ZombieType;
  hp: number;
  max: number;
  ang: number;
  alert: number;
}

export interface NpcNetItem {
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
  wk?: WeaponId | null;
  name?: string;
  tacticalRole?: 'sniper' | 'medic' | 'guard' | 'none';
  mode?: 'threat' | 'fight' | 'flee' | null;
  campId?: number | null;
  prisonCampId?: number | null;
  mine?: number;
  squad?: 'me';
  inside?: boolean;
}

export interface CampNetState {
  id: number;
  name: string;
  col: string;
  ownerId?: string | null;
  gClosed: boolean;
  prisonClosed: boolean;
  down: boolean;
  st: number;
}

export interface PlayerBaseNetState {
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

export interface WorldSyncSnapshot {
  worldSeed: number;
  worldTimeSec: number;
  containers: Array<{ cid: number; searched: boolean; loot: string[] }>;
  doors: Array<{ did: number; st: 'open' | 'locked' | 'broken'; hp: number }>;
  wins: Array<{ wid: number; st: 'glass' | 'broken' | 'cleared' }>;
  cars: Array<{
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
  }>;
  zombies: ZombieNetItem[];
  camps: CampNetState[];
  bases: PlayerBaseNetState[];
  npcs: NpcNetItem[];
  deadNpcs: number[];
}

export type WorldEventPayload =
  | { kind: 'container'; cid: number; searched: boolean; loot: string[] }
  | { kind: 'door'; did: number; st: 'open' | 'locked' | 'broken'; hp: number }
  | { kind: 'win'; wid: number; st: 'glass' | 'broken' | 'cleared' }
  | {
      kind: 'car';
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
  | { kind: 'zombie_hit'; zid: number; dmg: number; ang: number; kb: number }
  | { kind: 'npc_hit'; nid: number; isArmy: boolean; dmg: number; ang: number }
  | { kind: 'camp'; camp: CampNetState }
  | { kind: 'base'; base: PlayerBaseNetState };

export interface GangJoinPrompt {
  id: string;
  kind: 'request' | 'invite';
  fromId: string;
  fromName: string;
  gangName: string;
  teamId: string;
}

export interface RemoteBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  col: string;
}

export interface AuthUser {
  id: string;
  username: string;
}

export interface MultiplayerRoomInfo {
  id: string;
  code: string;
  name: string;
  difficulty: string;
  isPublic: boolean;
  hostName?: string;
  playerCount: number;
  maxPlayers: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  at: string;
}

export type MpStatus = 'offline' | 'connecting' | 'connected' | 'error';

export type JobId = 'none' | 'cop' | 'doc' | 'build' | 'chef' | 'driver' | 'soldier' | 'specops';
export type DifficultyId = 'easy' | 'normal' | 'hard' | 'nightmare';
export type HairStyleId = 'short' | 'long' | 'spiky' | 'afro' | 'cap';
export type OutfitStyleId = 'tee' | 'tactical' | 'hoodie' | 'suit' | 'vest';

export interface CharacterConfig {
  name: string;
  skin: string;
  hair: string;
  shirt: string;
  hairStyle: HairStyleId;
  outfitStyle: OutfitStyleId;
  job: JobId;
  difficulty: DifficultyId;
  done: boolean;
}

export interface Player {
  x: number;
  y: number;
  r: number;
  ang: number;
  hp: number;
  maxHp: number;
  hunger: number;
  thirst: number;
  st: number;
  maxSt: number;
  stDelay: number;
  weapon: WeaponId;
  owned: Partial<Record<WeaponId, number>>;
  dur: Partial<Record<WeaponId, number>>;
  mag: Record<'pistol' | 'shotgun' | 'rifle' | 'smg' | 'sniper', number>;
  ammo: Record<AmmoType, number>;
  inv: {
    food: number;
    water: number;
    bandage: number;
    medkit: number;
    fuel: number;
    bottle: number;
    scrap: number;
    lockpick: number;
    grenade: number;
  };
  car: Car | null;
  keys: Record<number, number>;
  bag: boolean;
  floor: number;
  cs: { c: Car; part: 'hot' | 'u' | 't'; t: number; dur: number; nt?: number } | null;
  cd: number;
  swing: number;
  flash: number;
  search: { c: Container; t: number; dur: number } | null;
  hurt: number;
  walk: number;
  reload: number;
  reloadMax?: number;
  sprinting: boolean;
  inf: number | null;
  bleed: number;
  sn: boolean;
  mv: boolean;
  wt: number;
  cap: number;
  fillH: number;
  fillT: number;
  held: number;
  rf: boolean;
  rt?: number;
  pc?: number;
  wcd?: number;
  vest?: number;
  helmet?: number;
  jacket?: number;
  bad?: number;
  gang?: GangCamp | null;
  kidnappedBy?: KidnapInfo | null;
  sleep: {
    t: number;
    dur: number;
    t0: number;
    tgt: number;
    h0: number;
    th0: number;
  } | null;
  sk: {
    str: [number, number];
    fit: [number, number];
    aim: [number, number];
  };
}

export interface DialogOption {
  label: string;
  action: () => void;
}

export interface DialogState {
  title: string;
  options: DialogOption[];
}

export interface ToastItem {
  id: number;
  text: string;
}

export interface HudSnapshot {
  screen: GameScreenState;
  hp: number;
  maxHp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  maxStamina: number;
  difficultyName: string;
  escapedPrisonersCount: number;
  inCar: boolean;
  carType: CarTypeId | null;
  carTypeName: string;
  carFuelPct: number;
  carHpPct: number;
  carGlassPct: number;
  carSiren: boolean;
  day: number;
  night: boolean;
  clockText: string;
  kills: number;
  armorPct: number;
  inv: Player['inv'];
  moodles: Array<{ text: string; color: string }>;
  slots: Array<{
    id: WeaponId;
    name: string;
    sub: string;
    selected: boolean;
    low: boolean;
  }>;
  prompt: string;
  searchHot: boolean;
  sprinting: boolean;
  sneaking: boolean;
  fuelHot: boolean;
  sleepHot: boolean;
  garageHot: boolean;
  sleepOverlay: { visible: boolean; opacity: number };
  tvSubtitle: string;
  missionText: string;
  gangText: string;
  hasArmyRole: boolean;
  armySoldiersCount: number;
  hasBase: boolean;
  canEscapeMission: boolean;
  imprisoned: boolean;
  deniedFood: boolean;
  gangMemberText: string;
  kidnappedByName?: string | null;
  splitScreen?: boolean;
  connectedPads?: number;
  p2Hud?: SplitPlayerHud | null;
  bloodMoon: boolean;
  killStreak: number;
  adrenalineLeft: number;
  turretLevel: number;
  airdropText: string;
  overSummary: {
    cause: string;
    timeSurvived: string;
    kills: number;
    bestText: string;
  } | null;
  pauseSummary: string;
  bestRecordText: string;
}

export interface SplitPlayerHud {
  name: string;
  hp: number;
  maxHp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  maxStamina: number;
  weaponName: string;
  ammoText: string;
  inCar: boolean;
  carTypeName: string;
  kills: number;
  prompt: string;
  kidnappedByName?: string | null;
  hasBase: boolean;
  padLabel: string;
}
