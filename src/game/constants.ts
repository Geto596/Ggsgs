import type {
  BuildingKind,
  CarTypeDef,
  CarTypeId,
  ContainerKind,
  DifficultyId,
  HairStyleId,
  JobId,
  OutfitStyleId,
  WeaponDef,
  WeaponId,
  ZombieType,
  ZombieTypeDef,
} from './types';

export const TAU = Math.PI * 2;
export const CELL = 500;
export const N = 40;
export const WORLD = CELL * N; // 20000 x 20000
export const ROAD = 90;
export const DAY = 200;
export const SEAY = (N - 1) * CELL + 60;
export const GLASS = 120;
export const PLAYER_BASE_SPEED = 105;

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const dist = (a: number, b: number, c: number, d: number) => Math.hypot(a - c, b - d);
export const angDiff = (a: number, b: number) => {
  let d = a - b;
  if (!Number.isFinite(d)) return 0;
  d = (d + Math.PI) % TAU;
  if (d < 0) d += TAU;
  return d - Math.PI;
};

export function pick<T>(t: Array<[T, number]>): T {
  let s = 0;
  for (const x of t) s += x[1];
  let r = Math.random() * s;
  for (const x of t) {
    r -= x[1];
    if (r <= 0) return x[0];
  }
  return t[0][0];
}

export function pick2<T>(a: T[]): T {
  return a[Math.floor(Math.random() * a.length)];
}

export function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function withSeededRandom<T>(seed: number | undefined, fn: () => T): T {
  if (seed === undefined || !Number.isFinite(seed)) {
    return fn();
  }
  let state = (seed >>> 0) || 1;
  const origRandom = Math.random;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: { name: 'قبضة', type: 'melee', dmg: 11, range: 40, cd: 0.42, arc: 1.2, kb: 90, dur: 0 },
  knife: { name: 'سكين', type: 'melee', dmg: 24, range: 50, cd: 0.3, arc: 1.0, kb: 60, dur: 70 },
  pan: { name: 'مقلاة', type: 'melee', dmg: 32, range: 56, cd: 0.6, arc: 1.5, kb: 260, dur: 45 },
  bat: { name: 'مضرب', type: 'melee', dmg: 30, range: 64, cd: 0.5, arc: 1.4, kb: 200, dur: 60 },
  cleaver: { name: 'ساطور', type: 'melee', dmg: 42, range: 56, cd: 0.5, arc: 1.1, kb: 110, dur: 50 },
  axe: { name: 'فأس', type: 'melee', dmg: 62, range: 62, cd: 0.75, arc: 1.2, kb: 170, dur: 55 },
  machete: { name: 'شبرية', type: 'melee', dmg: 36, range: 60, cd: 0.4, arc: 1.3, kb: 130, dur: 65 },
  katana: { name: 'كاتانا', type: 'melee', dmg: 55, range: 68, cd: 0.32, arc: 1.6, kb: 120, dur: 80 },
  pistol: { name: 'مسدس', type: 'gun', dmg: 40, cd: 0.28, ammo: 'p', mag: 12, reload: 1.1, pellets: 1, spread: 0.04, noise: 650, speed: 950, len: 28 },
  smg: { name: 'ميني رشاش', type: 'gun', dmg: 20, cd: 0.07, ammo: 'p', mag: 30, reload: 1.4, pellets: 1, spread: 0.1, noise: 800, speed: 950, len: 30 },
  shotgun: { name: 'شوزن', type: 'gun', dmg: 22, cd: 0.9, ammo: 's', mag: 6, reload: 2, pellets: 7, spread: 0.3, noise: 1000, speed: 820, len: 38 },
  rifle: { name: 'رشاش', type: 'gun', dmg: 30, cd: 0.1, ammo: 'r', mag: 30, reload: 1.8, pellets: 1, spread: 0.07, noise: 900, speed: 1000, len: 40 },
  sniper: { name: 'قناص', type: 'gun', dmg: 140, cd: 1.1, ammo: 'r', mag: 5, reload: 2.4, pellets: 1, spread: 0.005, noise: 1200, speed: 1600, len: 46 },
};

export const ORDER: WeaponId[] = [
  'fists',
  'knife',
  'pan',
  'machete',
  'bat',
  'cleaver',
  'katana',
  'axe',
  'pistol',
  'smg',
  'shotgun',
  'rifle',
  'sniper',
];

export const CNAME: Record<ContainerKind, string> = {
  fridge: 'ثلاجة',
  cabinet: 'خزانة مطبخ',
  crate: 'صندوق',
  shelf: 'رف بضائع',
  medcab: 'خزانة أدوية',
  locker: 'خزانة شرطة',
  wardrobe: 'دولاب',
  crop: 'محصول',
};

export const CSIZE: Record<ContainerKind, [number, number]> = {
  fridge: [30, 22],
  cabinet: [30, 22],
  crate: [34, 34],
  shelf: [64, 18],
  medcab: [30, 22],
  locker: [26, 32],
  wardrobe: [34, 24],
  crop: [44, 30],
};

export const LOOT: Record<ContainerKind, Array<[string, number]>> = {
  fridge: [['food', 5], ['water', 11], ['bottle', 1.3], ['nothing', 3.2]],
  cabinet: [['food', 3], ['book', 0.7], ['water', 5], ['bottle', 1.3], ['bandage', 2], ['lockpick', 0.45], ['knife', 0.8], ['pan', 0.7], ['cleaver', 0.42], ['ammo_p', 0.3], ['nothing', 3.2]],
  crate: [['food', 2], ['water', 5], ['bottle', 1.3], ['scrap', 2.4], ['lockpick', 0.7], ['grenade', 0.45], ['bandage', 1], ['ammo_p', 1.5], ['ammo_s', 0.9], ['bat', 0.45], ['axe', 0.28], ['machete', 0.32], ['katana', 0.12], ['cleaver', 0.21], ['pistol', 0.16], ['fuel', 1.8], ['nothing', 2.4]],
  shelf: [['food', 6], ['book', 1.2], ['water', 14], ['bottle', 1.3], ['bandage', 0.5], ['nothing', 2.4]],
  medcab: [['bandage', 5], ['medkit', 2], ['water', 3], ['nothing', 2.4]],
  locker: [['ammo_p', 2.4], ['vest', 1.1], ['helmet', 0.9], ['lockpick', 0.8], ['grenade', 0.8], ['ammo_s', 1.5], ['ammo_r', 0.9], ['pistol', 0.5], ['shotgun', 0.35], ['rifle', 0.2], ['smg', 0.32], ['sniper', 0.14], ['bandage', 1], ['nothing', 1.6]],
  wardrobe: [['bag', 1.3], ['jacket', 1.4], ['helmet', 0.5], ['book', 0.8], ['lockpick', 0.4], ['bandage', 2], ['knife', 0.35], ['bat', 0.28], ['food', 1.5], ['nothing', 4.8]],
  crop: [['food', 5], ['water', 4], ['nothing', 4.8]],
};

export const BKIND: Record<BuildingKind, { floor: string; roof: string[]; label: string; mm: string; cs: () => ContainerKind[] }> = {
  house: {
    floor: '#6e5240',
    roof: ['#8c4434', '#6b2f24'],
    label: '',
    mm: '#a3573f',
    cs: () => ['fridge', 'cabinet', ...(Math.random() < 0.6 ? (['cabinet'] as ContainerKind[]) : []), ...(Math.random() < 0.5 ? (['fridge'] as ContainerKind[]) : [])],
  },
  warehouse: {
    floor: '#55595b',
    roof: ['#646b70'],
    label: 'مخزن',
    mm: '#8b969c',
    cs: () => ['crate', 'crate', 'crate', 'cabinet', ...(Math.random() < 0.6 ? (['crate'] as ContainerKind[]) : [])],
  },
  market: {
    floor: '#7f8279',
    roof: ['#3f6b48'],
    label: 'سوبرماركت',
    mm: '#5fa36e',
    cs: () => ['shelf', 'shelf', 'shelf', 'shelf', 'fridge', 'fridge', ...(Math.random() < 0.6 ? (['shelf'] as ContainerKind[]) : [])],
  },
  pharmacy: {
    floor: '#aab3b1',
    roof: ['#d9dedc'],
    label: 'صيدلية',
    mm: '#e8eeea',
    cs: () => ['medcab', 'medcab', 'medcab', 'shelf', ...(Math.random() < 0.6 ? (['medcab'] as ContainerKind[]) : [])],
  },
  farm: {
    floor: '#8a7646',
    roof: ['#8f3a2c'],
    label: 'مزرعة',
    mm: '#c97b3a',
    cs: () => ['crate', 'crate', 'cabinet'],
  },
  police: {
    floor: '#434b58',
    roof: ['#2b3f66'],
    label: 'شرطة',
    mm: '#4a6fb5',
    cs: () => ['locker', 'locker', 'locker', 'crate', ...(Math.random() < 0.6 ? (['locker'] as ContainerKind[]) : [])],
  },
  gas: {
    floor: '#6e7378',
    roof: ['#c9a227'],
    label: 'بنزين',
    mm: '#f2c230',
    cs: () => ['crate', 'crate', 'fridge', 'fridge', 'cabinet'],
  },
  garage: {
    floor: '#4c5157',
    roof: ['#355c7d'],
    label: 'كراج',
    mm: '#4ea8de',
    cs: () => ['crate', 'crate', 'crate', 'cabinet', ...(Math.random() < 0.6 ? (['crate'] as ContainerKind[]) : [])],
  },
  hideout: {
    floor: '#3b3028',
    roof: ['#5a4a3a'],
    label: 'مقر',
    mm: '#b04040',
    cs: () => ['crate', 'cabinet', 'crate'],
  },
};

export const ZT: Record<ZombieType, ZombieTypeDef> = {
  n: { hp: 88, hpd: 14, sp: [42, 62], r: 15, dmg: 14, kb: 1, arm: '#7d9466', shirt: '#3c4637', head: '#8ba270' },
  run: { hp: 64, hpd: 11, sp: [98, 116], r: 14, dmg: 10, kb: 1, arm: '#9b7b66', shirt: '#5b2626', head: '#a8866f' },
  tank: { dd: 40, hp: 410, hpd: 36, sp: [31, 39], r: 23, dmg: 32, kb: 0.25, arm: '#6d6a7c', shirt: '#3a3346', head: '#7c7890' },
  cop: { hp: 140, hpd: 15, sp: [47, 65], r: 15, dmg: 17, kb: 0.8, arm: '#7d9466', shirt: '#1f2c4a', head: '#8ba270' },
  crawl: { dd: 5, hp: 56, hpd: 8, sp: [24, 34], r: 11, dmg: 9, kb: 1.4, arm: '#6b7a55', shirt: '#4a4030', head: '#7f9060' },
  bloat: { dd: 15, hp: 190, hpd: 21, sp: [29, 44], r: 20, dmg: 12, kb: 0.5, arm: '#8a9a5a', shirt: '#6a7b3a', head: '#9ab060' },
};

export const CAR_TYPES: Record<CarTypeId, CarTypeDef> = {
  sedan: {
    id: 'sedan',
    name: 'سيدان',
    speed: 250,
    nitro: 325,
    hp: 105,
    fuelMax: 100,
    seats: 4,
    ramMult: 1.0,
    w: 84,
    h: 42,
    colors: ['#7a2e2a', '#2f4f6b', '#8b8b82', '#3f5a3a', '#a08a3c', '#26282b'],
  },
  sports: {
    id: 'sports',
    name: 'سيارة رياضية',
    speed: 335,
    nitro: 420,
    hp: 80,
    fuelMax: 90,
    seats: 2,
    ramMult: 0.85,
    w: 86,
    h: 40,
    colors: ['#c92a2a', '#e67700', '#1c7ed6', '#f59f00', '#e9ecef'],
  },
  pickup: {
    id: 'pickup',
    name: 'بيك أب',
    speed: 225,
    nitro: 295,
    hp: 165,
    fuelMax: 120,
    seats: 4,
    ramMult: 1.55,
    w: 94,
    h: 46,
    colors: ['#5c4738', '#3c523b', '#2b3e50', '#8d432e', '#63666a'],
  },
  suv: {
    id: 'suv',
    name: 'جيب دفع رباعي',
    speed: 245,
    nitro: 315,
    hp: 145,
    fuelMax: 130,
    seats: 6,
    ramMult: 1.35,
    w: 90,
    h: 46,
    colors: ['#2b2d2f', '#3d4f3d', '#5c584c', '#1e3547', '#722f37'],
  },
  police: {
    id: 'police',
    name: 'سيارة شرطة',
    speed: 295,
    nitro: 375,
    hp: 135,
    fuelMax: 110,
    seats: 4,
    ramMult: 1.25,
    w: 86,
    h: 42,
    colors: ['#1a2538'],
  },
  van: {
    id: 'van',
    name: 'فان عائلي',
    speed: 205,
    nitro: 265,
    hp: 140,
    fuelMax: 130,
    seats: 6,
    ramMult: 1.3,
    w: 96,
    h: 48,
    colors: ['#d0d4d9', '#4a5568', '#5a4a3a', '#2c4a3e'],
  },
  ambulance: {
    id: 'ambulance',
    name: 'سيارة إسعاف',
    speed: 240,
    nitro: 305,
    hp: 150,
    fuelMax: 115,
    seats: 4,
    ramMult: 1.3,
    w: 94,
    h: 46,
    colors: ['#e6e9ec'],
  },
  military: {
    id: 'military',
    name: 'مدرعة عسكرية',
    speed: 255,
    nitro: 330,
    hp: 225,
    fuelMax: 150,
    seats: 6,
    ramMult: 1.85,
    w: 94,
    h: 48,
    colors: ['#4b5839', '#3f4a32'],
  },
};

export const CAR_RESPRAY_COLORS = [
  '#7a2e2a',
  '#2f4f6b',
  '#3f5a3a',
  '#c92a2a',
  '#e67700',
  '#26282b',
  '#d0d4d9',
  '#a08a3c',
  '#4b5839',
];

export const LN: Record<string, string> = {
  food: 'أكل معلب',
  water: 'قارورة ماء',
  bottle: 'قارورة فاضية',
  bandage: 'ضماد',
  medkit: 'حقيبة إسعاف',
  fuel: 'جركن بنزين',
  scrap: 'قطع غيار سيارة',
  ammo_p: 'طلقات مسدس',
  ammo_s: 'خراطيش شوزن',
  ammo_r: 'طلقات رشاش',
  bag: 'شنطة ظهر',
  book: 'كتاب',
  vest: 'درع صدر',
  helmet: 'خوذة',
  jacket: 'جاكيت سميك',
  lockpick: 'فاتح أقفال 🔓',
  grenade: 'قنبلة يدوية 💣',
};

export const SKN: Record<'str' | 'fit' | 'aim', string> = {
  str: 'القوة',
  fit: 'اللياقة',
  aim: 'التصويب',
};

export const JOBS: Record<JobId, [string, string]> = {
  none: ['عاطل', 'بدون ميزات، تبدأ من الصفر'],
  cop: ['شرطي', 'مسدس + درع صدر، تصويب +2'],
  doc: ['طبيب', 'حقيبتا إسعاف و4 ضمادات، لياقة +2'],
  build: ['عامل بناء', 'فأس + خوذة، قوة +3'],
  chef: ['طباخ', 'أكل وماء كثير + سكين'],
  driver: ['سائق', 'جركنا بنزين و3 قطع غيار، لياقة +3'],
  soldier: ['جندي', 'رشاش + درع + خوذة، تصويب +3'],
  specops: ['القوات الخاصة', 'هيلث 300 · طاقة 500% · تصويب 10 · رشاش وميني رشاش ومسدس'],
};

export const DIFFICULTIES: Record<
  DifficultyId,
  { name: string; desc: string; zHp: number; zDmg: number; zCount: number; bDmg: number; drain: number; bite: number }
> = {
  easy: {
    name: 'سهل',
    desc: 'زومبي أضعف · استهلاك أكل وماء أبطأ',
    zHp: 0.75,
    zDmg: 0.7,
    zCount: 0.75,
    bDmg: 0.75,
    drain: 0.75,
    bite: 0.5,
  },
  normal: {
    name: 'متوسط',
    desc: 'التجربة المتوازنة للبقاء',
    zHp: 1.0,
    zDmg: 1.0,
    zCount: 1.0,
    bDmg: 1.0,
    drain: 1.0,
    bite: 1.0,
  },
  hard: {
    name: 'صعب',
    desc: 'زومبي وعصابات أقوى · جوع وعطش أسرع',
    zHp: 1.35,
    zDmg: 1.3,
    zCount: 1.25,
    bDmg: 1.25,
    drain: 1.25,
    bite: 1.5,
  },
  nightmare: {
    name: 'كابوس',
    desc: 'أقصى تحدي · ضرر مضاعف وأعداء شرسين',
    zHp: 1.75,
    zDmg: 1.65,
    zCount: 1.45,
    bDmg: 1.55,
    drain: 1.45,
    bite: 2.0,
  },
};

export const HAIR_STYLES: Array<{ id: HairStyleId; name: string }> = [
  { id: 'short', name: 'قصير' },
  { id: 'long', name: 'طويل' },
  { id: 'spiky', name: 'سبايكي' },
  { id: 'afro', name: 'كثيف' },
  { id: 'cap', name: 'كاب' },
];

export const OUTFIT_STYLES: Array<{ id: OutfitStyleId; name: string }> = [
  { id: 'tee', name: 'تيشيرت' },
  { id: 'tactical', name: 'تكتيكي' },
  { id: 'hoodie', name: 'هودي' },
  { id: 'suit', name: 'بدلة' },
  { id: 'vest', name: 'سترة قتال' },
];

export const TVCH: Array<[string, string[]]> = [
  ['أخبار الساعة', ['عاجل: الإصابات ترتفع في كل المدن', 'الحكومة تطالب الناس بالبقاء داخل البيوت', 'انقطاع الكهرباء عن معظم المناطق']],
  ['نشرة الطوارئ', ['مخازن الشرطة فيها دروع وأسلحة', 'الكراجات تصلّح وتطوّر السيارات بقطع الغيار', 'الزومبي يتجمعون بالليل، لا تخرج بدون سلاح']],
  ['حالة الطقس', ['أمطار متوقعة والزومبي يسمعون أقل', 'ليل بارد وطويل متوقع', 'رياح خفيفة وسماء صافية نهاراً']],
  ['قناة الناجين', ['ناجون يتحركون على الطرق الرئيسية', 'البيوت الصغيرة أقل خطراً من الكبيرة', 'الكتب تعلّمك مهارات جديدة، دوّر عليها']],
  ['قناة الجيش', ['الجيش منتشر في قواعد بالزوايا الأربع ويتحرك ضد العصابات', 'وحدات الجيش تطهّر المنطقة من الزومبي وتهاجم المقرات']],
];

export const NPCL = [
  'لا تروح الشرق، فيه زومبي كثير',
  'البيوت الصغيرة أهدأ، خلك فيها',
  'الليل خطر، دوّر مكان تنام فيه',
  'الكتب تعلّمك أشياء، لا تتجاهلها',
  'تقدر تصلّح عربيتك وترقّيها في الكراجات',
];

export const MS: Array<[string, string]> = [
  ['food', 'أكل معلب'],
  ['water', 'ماء'],
  ['bandage', 'ضمادات'],
];

export const GANGN = [
  'ذئاب الصحراء',
  'الأفاعي السوداء',
  'نسور الليل',
  'أبناء الغبار',
  'الصقور الحمر',
  'حراس الظلام',
  'عقارب الجنوب',
  'فهود الشمال',
  'ثعالب الرمال',
  'رماة الموت',
  'سيوف الحديد',
  'غربان الخراب',
  'أسود الطريق',
  'الجمر الأسود',
  'قناصو الفجر',
  'عصابة الفولاذ',
];

export const GANGC = [
  '#d9534f',
  '#8e44ad',
  '#4f8ad9',
  '#d68910',
  '#e0e0e0',
  '#16a085',
  '#aab7b8',
  '#2980b9',
  '#e67e22',
  '#27ae60',
  '#d63a9a',
  '#a0623a',
  '#1abc9c',
  '#9b59b6',
  '#f1c40f',
  '#ff6f61',
];

export const GANGB = [
  'أبو سيف',
  'الحاج غراب',
  'أبو ناب',
  'صقر',
  'الأعور',
  'أبو ظفر',
  'سلطان',
  'الوحش',
  'أبو الدم',
  'الذيب',
  'جابر الحديد',
  'نمر',
  'عنتر',
  'الخطّاف',
  'أبو عجاج',
  'القناص',
];
