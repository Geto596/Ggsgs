import {
  BKIND,
  CAR_TYPES,
  CELL,
  CSIZE,
  GANGB,
  GANGC,
  GANGN,
  GLASS,
  N,
  ROAD,
  SEAY,
  TAU,
  WORLD,
  clamp,
  dist,
  pick2,
  rnd,
  shuffle,
  withSeededRandom,
} from './constants';
import type {
  ArmyBase,
  Building,
  BuildingKind,
  Car,
  CarTypeId,
  Container,
  ContainerKind,
  Door,
  Furniture,
  GangCamp,
  Pump,
  Rect,
  Solid,
  TVObj,
  Tree,
  WindowObj,
} from './types';

export interface WorldState {
  solids: Solid[];
  buildings: Building[];
  containers: Container[];
  trees: Tree[];
  doorsA: Door[];
  winsA: WindowObj[];
  carsA: Car[];
  pumpsA: Pump[];
  tvsA: TVObj[];
  camps: GangCamp[];
  armyBases: ArmyBase[];
  sGrid: Map<number, Solid[]>;
  gridDirty: boolean;
  navGrid: Uint8Array;
  navDirty: boolean;
  tgM: Map<number, Tree[]> | null;
  tgN: number;
}

const GC = 160;
const NAV_CELL = 36;
const NAV_N = Math.ceil(WORLD / NAV_CELL); // 556

export function createWorldState(): WorldState {
  return {
    solids: [],
    buildings: [],
    containers: [],
    trees: [],
    doorsA: [],
    winsA: [],
    carsA: [],
    pumpsA: [],
    tvsA: [],
    camps: [],
    armyBases: [],
    sGrid: new Map(),
    gridDirty: true,
    navGrid: new Uint8Array(NAV_N * NAV_N),
    navDirty: true,
    tgM: null,
    tgN: -1,
  };
}

export function sAdd(ws: WorldState, s: Solid): void {
  ws.solids.push(s);
  ws.gridDirty = true;
  ws.navDirty = true;
}

export function sDel(ws: WorldState, s: Solid): void {
  const i = ws.solids.indexOf(s);
  if (i >= 0) {
    ws.solids.splice(i, 1);
    ws.gridDirty = true;
    ws.navDirty = true;
  }
}

export function buildGrid(ws: WorldState): void {
  ws.sGrid = new Map();
  ws.gridDirty = false;
  ws.navDirty = true;
  for (const s of ws.solids) {
    const x0 = Math.floor(s.x / GC);
    const x1 = Math.floor((s.x + s.w) / GC);
    const y0 = Math.floor(s.y / GC);
    const y1 = Math.floor((s.y + s.h) / GC);
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        const k = i * 1000 + j;
        let a = ws.sGrid.get(k);
        if (!a) ws.sGrid.set(k, (a = []));
        a.push(s);
      }
    }
  }
}

export function buildNavGrid(ws: WorldState): void {
  if (ws.gridDirty) buildGrid(ws);
  ws.navDirty = false;
  const g = ws.navGrid;
  g.fill(0);

  const seaRow = Math.floor((SEAY - 18) / NAV_CELL);
  for (let y = Math.max(0, seaRow); y < NAV_N; y++) {
    const rowOff = y * NAV_N;
    for (let x = 0; x < NAV_N; x++) g[rowOff + x] = 1;
  }

  for (const s of ws.solids) {
    const pad = s.kind === 'furn' ? 4 : 11;
    const x0 = Math.max(0, Math.floor((s.x - pad) / NAV_CELL));
    const x1 = Math.min(NAV_N - 1, Math.floor((s.x + s.w + pad) / NAV_CELL));
    const y0 = Math.max(0, Math.floor((s.y - pad) / NAV_CELL));
    const y1 = Math.min(NAV_N - 1, Math.floor((s.y + s.h + pad) / NAV_CELL));
    for (let y = y0; y <= y1; y++) {
      const rowOff = y * NAV_N;
      for (let x = x0; x <= x1; x++) {
        g[rowOff + x] = 1;
      }
    }
  }

  for (const t of ws.trees) {
    const tr = t.r * 0.6 + 9;
    const x0 = Math.max(0, Math.floor((t.x - tr) / NAV_CELL));
    const x1 = Math.min(NAV_N - 1, Math.floor((t.x + tr) / NAV_CELL));
    const y0 = Math.max(0, Math.floor((t.y - tr) / NAV_CELL));
    const y1 = Math.min(NAV_N - 1, Math.floor((t.y + tr) / NAV_CELL));
    for (let y = y0; y <= y1; y++) {
      const rowOff = y * NAV_N;
      for (let x = x0; x <= x1; x++) {
        g[rowOff + x] = 1;
      }
    }
  }
}

// Reusable typed arrays for zero-GC A* pathfinding
const _navVisited = new Uint32Array(NAV_N * NAV_N);
const _navClosed = new Uint32Array(NAV_N * NAV_N);
const _navG = new Float32Array(NAV_N * NAV_N);
const _navParent = new Int32Array(NAV_N * NAV_N);
const _heapIdx = new Int32Array(4096);
const _heapF = new Float32Array(4096);
let _navStamp = 1;

function snapFreeNavCell(g: Uint8Array, cx: number, cy: number): number {
  const c0 = clamp(cx, 1, NAV_N - 2);
  const r0 = clamp(cy, 1, NAV_N - 2);
  if (g[r0 * NAV_N + c0] === 0) return r0 * NAV_N + c0;
  for (let rad = 1; rad <= 6; rad++) {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
        const nx = c0 + dx;
        const ny = r0 + dy;
        if (nx > 0 && ny > 0 && nx < NAV_N - 1 && ny < NAV_N - 1) {
          const idx = ny * NAV_N + nx;
          if (g[idx] === 0) return idx;
        }
      }
    }
  }
  return -1;
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [-1, 1, 1.414],
  [1, -1, 1.414],
  [-1, -1, 1.414],
];

/**
 * Finds the shortest obstacle-free path on the navigation grid using A*.
 * Returns smoothed world-space waypoints around walls, buildings, trees, and fences.
 */
export function findPath(
  ws: WorldState,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  maxExpansions = 1600
): Array<{ x: number; y: number }> {
  if (ws.gridDirty || ws.navDirty) buildNavGrid(ws);
  const g = ws.navGrid;

  const sIdx = snapFreeNavCell(g, Math.floor(sx / NAV_CELL), Math.floor(sy / NAV_CELL));
  const tIdx = snapFreeNavCell(g, Math.floor(tx / NAV_CELL), Math.floor(ty / NAV_CELL));
  if (sIdx < 0 || tIdx < 0 || sIdx === tIdx) return [];

  const goalX = tIdx % NAV_N;
  const goalY = (tIdx / NAV_N) | 0;

  _navStamp++;
  if (_navStamp >= 0xffffff00) {
    _navVisited.fill(0);
    _navClosed.fill(0);
    _navStamp = 1;
  }
  const stamp = _navStamp;

  let heapLen = 0;
  const pushHeap = (node: number, f: number) => {
    if (heapLen >= _heapIdx.length - 1) return;
    let i = heapLen++;
    _heapIdx[i] = node;
    _heapF[i] = f;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (_heapF[p] <= _heapF[i]) break;
      const ti = _heapIdx[p];
      const tf = _heapF[p];
      _heapIdx[p] = _heapIdx[i];
      _heapF[p] = _heapF[i];
      _heapIdx[i] = ti;
      _heapF[i] = tf;
      i = p;
    }
  };
  const popHeap = (): number => {
    const top = _heapIdx[0];
    heapLen--;
    if (heapLen > 0) {
      _heapIdx[0] = _heapIdx[heapLen];
      _heapF[0] = _heapF[heapLen];
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heapLen && _heapF[l] < _heapF[m]) m = l;
        if (r < heapLen && _heapF[r] < _heapF[m]) m = r;
        if (m === i) break;
        const ti = _heapIdx[m];
        const tf = _heapF[m];
        _heapIdx[m] = _heapIdx[i];
        _heapF[m] = _heapF[i];
        _heapIdx[i] = ti;
        _heapF[i] = tf;
        i = m;
      }
    }
    return top;
  };

  _navVisited[sIdx] = stamp;
  _navG[sIdx] = 0;
  _navParent[sIdx] = -1;
  const startX = sIdx % NAV_N;
  const startY = (sIdx / NAV_N) | 0;
  pushHeap(sIdx, Math.hypot(goalX - startX, goalY - startY));

  let bestNode = sIdx;
  let bestDist = Math.hypot(goalX - startX, goalY - startY);
  let found = false;
  let steps = 0;

  while (heapLen > 0 && steps < maxExpansions) {
    const cur = popHeap();
    if (_navClosed[cur] === stamp) continue;
    _navClosed[cur] = stamp;
    steps++;

    if (cur === tIdx) {
      bestNode = cur;
      found = true;
      break;
    }

    const cx = cur % NAV_N;
    const cy = (cur / NAV_N) | 0;
    const dh = Math.hypot(goalX - cx, goalY - cy);
    if (dh < bestDist) {
      bestDist = dh;
      bestNode = cur;
    }

    const curG = _navG[cur];
    for (let k = 0; k < 8; k++) {
      const [dx, dy, cost] = DIRS[k];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx <= 0 || ny <= 0 || nx >= NAV_N - 1 || ny >= NAV_N - 1) continue;
      const nIdx = ny * NAV_N + nx;
      if (g[nIdx] !== 0 || _navClosed[nIdx] === stamp) continue;
      if (dx !== 0 && dy !== 0) {
        // Prevent corner clipping diagonally
        if (g[cy * NAV_N + nx] !== 0 || g[ny * NAV_N + cx] !== 0) continue;
      }
      const ng = curG + cost;
      if (_navVisited[nIdx] !== stamp || ng < _navG[nIdx]) {
        _navVisited[nIdx] = stamp;
        _navG[nIdx] = ng;
        _navParent[nIdx] = cur;
        const h = Math.hypot(goalX - nx, goalY - ny);
        pushHeap(nIdx, ng + h * 1.15);
      }
    }
  }

  if (bestNode === sIdx) return [];
  const raw: Array<{ x: number; y: number }> = [];
  let cur = bestNode;
  let guard = 0;
  while (cur !== -1 && cur !== sIdx && guard++ < 200) {
    const cx = cur % NAV_N;
    const cy = (cur / NAV_N) | 0;
    raw.push({ x: (cx + 0.5) * NAV_CELL, y: (cy + 0.5) * NAV_CELL });
    cur = _navParent[cur];
  }
  raw.reverse();

  // If full path found, append exact target coordinate at end
  if (found && raw.length > 0) {
    raw[raw.length - 1] = { x: tx, y: ty };
  }

  // Smooth collinear / redundant waypoints using clearance-aware line-of-sight
  if (raw.length <= 2) return raw;
  const smooth: Array<{ x: number; y: number }> = [];
  let prevX = sx;
  let prevY = sy;
  let idx = 0;
  while (idx < raw.length) {
    let farthest = idx;
    for (let j = Math.min(raw.length - 1, idx + 8); j > idx; j--) {
      if (hasClearanceLOS(ws, prevX, prevY, raw[j].x, raw[j].y, 10)) {
        farthest = j;
        break;
      }
    }
    smooth.push(raw[farthest]);
    prevX = raw[farthest].x;
    prevY = raw[farthest].y;
    idx = farthest + 1;
  }
  return smooth;
}

const _trBuf: Tree[] = [];
export function trN(ws: WorldState, x: number, y: number): Tree[] {
  if (!ws.tgM || ws.tgN !== ws.trees.length) {
    ws.tgM = new Map();
    ws.tgN = ws.trees.length;
    for (const t of ws.trees) {
      const k = ((t.x / 200) | 0) * 1000 + ((t.y / 200) | 0);
      let a = ws.tgM.get(k);
      if (!a) ws.tgM.set(k, (a = []));
      a.push(t);
    }
  }
  _trBuf.length = 0;
  const cx = (x / 200) | 0;
  const cy = (y / 200) | 0;
  for (let i = cx - 1; i <= cx + 1; i++) {
    for (let j = cy - 1; j <= cy + 1; j++) {
      const a = ws.tgM.get(i * 1000 + j);
      if (a) {
        for (const t of a) _trBuf.push(t);
      }
    }
  }
  return _trBuf;
}

export function pointBlocked(ws: WorldState, x: number, y: number, r: number): boolean {
  if (ws.gridDirty) buildGrid(ws);
  const x0 = Math.floor((x - r) / GC);
  const x1 = Math.floor((x + r) / GC);
  const y0 = Math.floor((y - r) / GC);
  const y1 = Math.floor((y + r) / GC);
  for (let i = x0; i <= x1; i++) {
    for (let j = y0; j <= y1; j++) {
      const a = ws.sGrid.get(i * 1000 + j);
      if (!a) continue;
      for (const s of a) {
        if (x + r > s.x && x - r < s.x + s.w && y + r > s.y && y - r < s.y + s.h) return true;
      }
    }
  }
  if (y + r > SEAY) return true;
  for (const t of trN(ws, x, y)) {
    if (dist(x, y, t.x, t.y) < t.r * 0.6 + r) return true;
  }
  return false;
}

export function solidFree(ws: WorldState, x: number, y: number, r: number): boolean {
  return !pointBlocked(ws, x, y, r);
}

/**
 * Checks if a bullet at (x, y) is stopped by a solid structure (walls, closed doors, HQ walls, cars, pumps).
 * Low furniture like beds/tables/sofas do not stop bullets; glass windows are handled separately so they shatter.
 */
export function bulletBlocked(ws: WorldState, x: number, y: number): Solid | null {
  if (ws.gridDirty) buildGrid(ws);
  const i = Math.floor(x / GC);
  const j = Math.floor(y / GC);
  const a = ws.sGrid.get(i * 1000 + j);
  if (!a) return null;
  for (const s of a) {
    if (s.kind === 'furn' || s.kind === 'win') continue;
    if (x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) return s;
  }
  return null;
}

/**
 * Raycasts between (x1, y1) and (x2, y2) to verify clear line of sight (not blocked by walls, closed doors, HQ fences).
 */
export function hasLineOfSight(ws: WorldState, x1: number, y1: number, x2: number, y2: number): boolean {
  if (ws.gridDirty) buildGrid(ws);
  const d = dist(x1, y1, x2, y2);
  if (d < 16) return true;
  const steps = Math.ceil(d / 16);
  const dx = (x2 - x1) / steps;
  const dy = (y2 - y1) / steps;
  for (let k = 1; k < steps; k++) {
    const px = x1 + dx * k;
    const py = y1 + dy * k;
    const gi = Math.floor(px / GC);
    const gj = Math.floor(py / GC);
    const a = ws.sGrid.get(gi * 1000 + gj);
    if (!a) continue;
    for (const s of a) {
      if (s.kind === 'furn' || s.kind === 'win') continue;
      if (px > s.x && px < s.x + s.w && py > s.y && py < s.y + s.h) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Checks walkable corridor clearance (walls, furniture, trees, cars) along a segment so NPCs don't clip corners.
 */
export function hasClearanceLOS(ws: WorldState, x1: number, y1: number, x2: number, y2: number, r = 10): boolean {
  const d = dist(x1, y1, x2, y2);
  if (d < 18) return true;
  const steps = Math.ceil(d / 20);
  const dx = (x2 - x1) / steps;
  const dy = (y2 - y1) / steps;
  for (let k = 1; k < steps; k++) {
    const px = x1 + dx * k;
    const py = y1 + dy * k;
    if (pointBlocked(ws, px, py, r)) return false;
  }
  return true;
}

export function collide(ws: WorldState, e: { x: number; y: number }, r: number): void {
  if (ws.gridDirty) buildGrid(ws);
  const x0 = Math.floor((e.x - r) / GC);
  const x1 = Math.floor((e.x + r) / GC);
  const y0 = Math.floor((e.y - r) / GC);
  const y1 = Math.floor((e.y + r) / GC);
  for (let i = x0; i <= x1; i++) {
    for (let j = y0; j <= y1; j++) {
      const a = ws.sGrid.get(i * 1000 + j);
      if (!a) continue;
      for (const s of a) {
        if (e.x + r < s.x || e.x - r > s.x + s.w || e.y + r < s.y || e.y - r > s.y + s.h) continue;
        const nx = clamp(e.x, s.x, s.x + s.w);
        const ny = clamp(e.y, s.y, s.y + s.h);
        const dx = e.x - nx;
        const dy = e.y - ny;
        const d2 = dx * dx + dy * dy;
        if (d2 === 0) {
          const l = e.x - s.x;
          const rr = s.x + s.w - e.x;
          const t = e.y - s.y;
          const bb = s.y + s.h - e.y;
          const m = Math.min(l, rr, t, bb);
          if (m === l) e.x = s.x - r;
          else if (m === rr) e.x = s.x + s.w + r;
          else if (m === t) e.y = s.y - r;
          else e.y = s.y + s.h + r;
        } else if (d2 < r * r) {
          const d = Math.sqrt(d2);
          e.x += (dx / d) * (r - d);
          e.y += (dy / d) * (r - d);
        }
      }
    }
  }
  for (const t of trN(ws, e.x, e.y)) {
    const dx = e.x - t.x;
    const dy = e.y - t.y;
    const d = Math.hypot(dx, dy);
    const m = t.r * 0.6 + r;
    if (d < m && d > 0) {
      e.x = t.x + (dx / d) * m;
      e.y = t.y + (dy / d) * m;
    }
  }
  e.x = clamp(e.x, r, WORLD - r);
  e.y = clamp(e.y, r, Math.min(WORLD - r, SEAY - r));
}

export const rectDist = (x: number, y: number, c: Rect): number =>
  Math.hypot(Math.max(c.x - x, 0, x - (c.x + c.w)), Math.max(c.y - y, 0, y - (c.y + c.h)));

function wall(ws: WorldState, x: number, y: number, w: number, h: number): void {
  if (w > 0 && h > 0) ws.solids.push({ x, y, w, h, kind: 'wall' });
}

export function makeBuilding(ws: WorldState, x: number, y: number, w: number, h: number, kind: BuildingKind): Building {
  const t = 14;
  const g =
    kind === 'garage'
      ? 110
      : kind === 'warehouse'
      ? 96
      : kind === 'market' || kind === 'pharmacy'
      ? 84
      : 72;
  const b: Building = {
    x,
    y,
    w,
    h,
    kind,
    roofA: 1,
    cs: [],
    cs2: [],
    fn: [],
    fn2: [],
    doors: [],
    wins: [],
  };
  ws.buildings.push(b);

  let ex = true;
  const first = kind === 'garage' || kind === 'hideout' ? 2 : Math.floor(Math.random() * 4);
  const doors = new Set<number>([first]);
  if (kind === 'warehouse' || kind === 'market' || kind === 'gas') doors.add((first + 2) % 4);
  if (kind === 'hideout') doors.add(0);

  const mkDoor = (x0: number, y0: number, w0: number, h0: number) => {
    const d: Door = {
      x: x0,
      y: y0,
      w: w0,
      h: h0,
      ex,
      st: 'open',
      hp: 100,
      a: 0,
      wl: false,
      bKind: ex ? kind : 'house',
      s: { x: x0, y: y0, w: w0, h: h0, kind: 'door' },
    };
    if (ex && kind !== 'hideout' && kind !== 'garage' && Math.random() < 0.45) {
      d.st = 'locked';
      d.wl = true;
      d.hp = 90;
      ws.solids.push(d.s);
    }
    b.doors.push(d);
    ws.doorsA.push(d);
  };

  const mkWin = (x0: number, y0: number, w0: number, h0: number) => {
    const o: WindowObj = {
      x: x0,
      y: y0,
      w: w0,
      h: h0,
      st: 'glass',
      hp: 25,
      s: { x: x0, y: y0, w: w0, h: h0, kind: 'win' },
    };
    ws.solids.push(o.s);
    ws.winsA.push(o);
    b.wins.push(o);
  };

  const hW = (xx: number, yy: number, len: number, door: boolean) => {
    if (door) {
      const m = xx + len / 2;
      mkDoor(m - g / 2, yy, g, t);
      wall(ws, xx, yy, m - g / 2 - xx, t);
      wall(ws, m + g / 2, yy, xx + len - m - g / 2, t);
    } else if (len > 150 && Math.random() < 0.7) {
      const m = xx + len * rnd(0.3, 0.7);
      mkWin(m - 22, yy, 44, t);
      wall(ws, xx, yy, m - 22 - xx, t);
      wall(ws, m + 22, yy, xx + len - m - 22, t);
    } else {
      wall(ws, xx, yy, len, t);
    }
  };

  const vW = (xx: number, yy: number, len: number, door: boolean) => {
    if (door) {
      const m = yy + len / 2;
      mkDoor(xx, m - g / 2, t, g);
      wall(ws, xx, yy, t, m - g / 2 - yy);
      wall(ws, xx, m + g / 2, t, yy + len - m - g / 2);
    } else if (len > 150 && Math.random() < 0.7) {
      const m = yy + len * rnd(0.3, 0.7);
      mkWin(xx, m - 22, t, 44);
      wall(ws, xx, yy, t, m - 22 - yy);
      wall(ws, xx, m + 22, t, yy + len - m - 22);
    } else {
      wall(ws, xx, yy, t, len);
    }
  };

  hW(x, y, w, doors.has(0));
  hW(x, y + h - t, w, doors.has(2));
  vW(x, y, h, doors.has(3));
  vW(x + w - t, y, h, doors.has(1));

  let px: number | null = null;
  let py: number | null = null;
  if (kind === 'house') {
    ex = false;
    if (w > h) {
      px = x + w / 2;
      vW(px - t / 2, y, h, true);
    } else {
      py = y + h / 2;
      hW(x, py - t / 2, w, true);
    }
  }

  if (kind === 'house' && Math.random() < 0.4) {
    b.two = true;
    b.st = { x: x + t + 8, y: y + t + 8, w: 38, h: 70 };
  }

  const hit = (cx: number, cy: number, cw: number, ch: number, o: Rect, gap: number) =>
    cx < o.x + o.w + gap && cx + cw + gap > o.x && cy < o.y + o.h + gap && cy + ch + gap > o.y;

  const ok = (cx: number, cy: number, cw: number, ch: number, L: Rect[]) => {
    const m = t + 12;
    if (cx < x + m || cy < y + m || cx + cw > x + w - m || cy + ch > y + h - m) return false;
    const ccx = cx + cw / 2;
    const ccy = cy + ch / 2;
    if (px !== null && Math.abs(ccx - px) < cw / 2 + 28) return false;
    if (py !== null && Math.abs(ccy - py) < ch / 2 + 28) return false;
    if (Math.abs(ccx - (x + w / 2)) < cw / 2 + 48 && (ccy < y + 70 || ccy > y + h - 70)) return false;
    if (Math.abs(ccy - (y + h / 2)) < ch / 2 + 48 && (ccx < x + 70 || ccx > x + w - 70)) return false;
    if (b.st && hit(cx, cy, cw, ch, b.st, 16)) return false;
    return !L.some((o) => hit(cx, cy, cw, ch, o, 12));
  };

  const put = (cw: number, ch: number, rm: Rect, L: Rect[], fn: (cx: number, cy: number) => void) => {
    for (let tr = 0; tr < 60; tr++) {
      const cx = rnd(rm.x, rm.x + rm.w - cw);
      const cy = rnd(rm.y, rm.y + rm.h - ch);
      if (ok(cx, cy, cw, ch, L)) {
        fn(cx, cy);
        return true;
      }
    }
    return false;
  };

  const addC = (k: ContainerKind, rm: Rect, fl?: number) => {
    const [cw, ch] = CSIZE[k];
    return put(cw, ch, rm, fl ? [...b.cs2, ...b.fn2] : [...b.cs, ...b.fn], (cx, cy) => {
      const c: Container = { x: cx, y: cy, w: cw, h: ch, kind: k, searched: false, b };
      if (fl) {
        c.fl = 1;
        b.cs2.push(c);
      } else {
        b.cs.push(c);
      }
      ws.containers.push(c);
    });
  };

  const addF = (ty: Furniture['t'], cw: number, ch: number, rm: Rect, fl?: number) =>
    put(cw, ch, rm, fl ? [...b.cs2, ...b.fn2] : [...b.cs, ...b.fn], (cx, cy) => {
      const f: Furniture = { x: cx, y: cy, w: cw, h: ch, t: ty };
      if (fl) {
        b.fn2.push(f);
      } else {
        f.kind = 'furn';
        b.fn.push(f);
        ws.solids.push(f as unknown as Solid);
      }
    });

  const full: Rect = { x, y, w, h };
  if (kind === 'house') {
    let rA: Rect;
    let rB: Rect;
    if (px !== null) {
      rA = { x, y, w: px - x, h };
      rB = { x: px, y, w: x + w - px, h };
    } else {
      rA = { x, y, w, h: (py as number) - y };
      rB = { x, y: py as number, w, h: y + h - (py as number) };
    }
    b.rA = rA;
    addC('fridge', rA);
    addC('cabinet', rA);
    addF('stove', 30, 22, rA);
    addF('counter', 56, 20, rA);
    addF('ktable', 40, 36, rA);
    addF('bed', 44, 62, rB);
    addF('sofa', 62, 28, rB);
    addF('table', 40, 30, rB);
    addC('wardrobe', rB);
    if (Math.random() < 0.6) addC('cabinet', rB);
    if (b.two) {
      addF('bed', 44, 62, full, 1);
      addF('bed', 44, 62, full, 1);
      addF('sofa', 62, 28, full, 1);
      for (const k of ['wardrobe', 'cabinet', 'crate'] as ContainerKind[]) addC(k, full, 1);
    }
  } else if (kind === 'garage') {
    // Garage workbench & tires along edges + crates
    addF('workbench', 68, 22, { x, y, w, h: h * 0.4 });
    addF('tires', 32, 32, full);
    addF('tires', 32, 32, full);
    for (const k of BKIND.garage.cs()) addC(k, full);
  } else {
    for (const k of BKIND[kind].cs()) addC(k, full);
  }

  return b;
}

export function makeCar(type: CarTypeId, x: number, y: number, vert: boolean, id: number): Car {
  const def = CAR_TYPES[type];
  const w = vert ? def.h : def.w;
  const h = vert ? def.w : def.h;
  const r0 = Math.random();
  const color = def.colors[id % def.colors.length];
  return {
    x,
    y,
    w,
    h,
    kind: 'car',
    type,
    typeName: def.name,
    color,
    id,
    kl: r0 < 0.14 ? 'u' : r0 < 0.28 ? 't' : 'n',
    su: 0,
    st: 0,
    brk: 0,
    hot: 0,
    alarm: 0,
    sp: 0,
    wh: 90,
    hp: def.hp,
    maxHp: def.hp,
    gl: GLASS,
    fuel: rnd(42, Math.min(95, def.fuelMax * 0.9)),
    maxFuel: def.fuelMax,
    seats: def.seats,
    ramMult: def.ramMult,
    upg: { armor: 0, turbo: 0, tank: 0 },
    dn: [],
    ang: vert ? Math.PI / 2 : 0,
    cx: x + w / 2,
    cy: y + h / 2,
  };
}

export function clearArea(ws: WorldState, x: number, y: number, hw: number, hh: number): void {
  const x0 = x - hw;
  const x1 = x + hw;
  const y0 = y - hh;
  const y1 = y + hh;
  const ov = (o: { x: number; y: number; w?: number; h?: number }) =>
    o.x < x1 && o.x + (o.w || 0) > x0 && o.y < y1 && o.y + (o.h || 0) > y0;
  const cut = <T>(a: T[], f: (item: T) => boolean) => {
    for (let i = a.length - 1; i >= 0; i--) {
      if (f(a[i])) a.splice(i, 1);
    }
  };
  cut(ws.buildings, ov);
  cut(ws.containers, ov);
  cut(ws.solids, ov);
  cut(ws.doorsA, ov);
  cut(ws.winsA, ov);
  cut(ws.tvsA, ov);
  cut(ws.trees, (t) => t.x > x0 && t.x < x1 && t.y > y0 && t.y < y1);
  cut(ws.pumpsA, ov);
  cut(ws.carsA, (c) => c.cx > x0 && c.cx < x1 && c.cy > y0 && c.cy < y1);
  ws.gridDirty = true;
}

export function furnishHideout(ws: WorldState, b: Building): void {
  const d = b.doors[0];
  const cor: Rect =
    d && d.w > d.h
      ? { x: d.x - 10, y: b.y, w: d.w + 20, h: b.h }
      : { x: b.x, y: (d ? d.y : b.y) - 10, w: b.w, h: (d ? d.h : 40) + 20 };
  const placed: Rect[] = [];
  const items: Array<[Furniture['t'], number, number, number, number]> = [
    ['bed', 28, 28, 44, 62],
    ['bed', b.w - 72, 28, 44, 62],
    ['bed', 28, b.h - 90, 44, 62],
    ['bed', b.w - 72, b.h - 90, 44, 62],
    ['sofa', 28, b.h * 0.44, 62, 26],
    ['sofa', b.w - 90, b.h * 0.44, 62, 26],
    ['table', b.w * 0.42, b.h * 0.42, 42, 32],
    ['stove', 88, 28, 30, 22],
    ['counter', b.w - 150, 28, 56, 20],
    ['ktable', 88, b.h - 66, 40, 36],
  ];
  for (const a of items) {
    const f: Furniture = { x: b.x + a[1], y: b.y + a[2], w: a[3], h: a[4], t: a[0], kind: 'furn' };
    const hit = (o: Rect) =>
      f.x < o.x + o.w + 6 && f.x + f.w + 6 > o.x && f.y < o.y + o.h + 6 && f.y + f.h + 6 > o.y;
    if (hit(cor) || placed.some(hit) || b.cs.some(hit)) continue;
    placed.push(f);
    b.fn.push(f);
    ws.solids.push(f as unknown as Solid);
  }
}

/**
 * Builds a large fortified compound HQ (820 x 680) with perimeter walls, 4 guard towers,
 * lockable gate, and an enterable central hideout building (320 x 240) with beds & crates.
 * Identical structure for both rival Gang HQs and the Player's own HQ.
 */
export function buildCompoundHQ(ws: WorldState, camp: GangCamp): void {
  const hw = camp.hw; // 410
  const hh = camp.hh; // 340
  const X = camp.x;
  const Y = camp.y;

  clearArea(ws, X, Y, hw + 45, hh + 45);

  const b = makeBuilding(ws, X - 160, Y - 120, 320, 240, 'hideout');
  camp.b = b;

  // Ensure doors on the HQ building start open & unlocked
  for (const d of b.doors) {
    d.st = 'open';
    d.wl = false;
    sDel(ws, d.s);
  }
  furnishHideout(ws, b);

  // Fortified perimeter walls with 180px south gate
  const wt = 20;
  const gateHalf = 90;
  const leftLen = hw - gateHalf;
  const wallRects: Array<[number, number, number, number]> = [
    [X - hw, Y - hh, hw * 2, wt], // North wall
    [X - hw, Y - hh, wt, hh * 2], // West wall
    [X + hw - wt, Y - hh, wt, hh * 2], // East wall
    [X - hw, Y + hh - wt, leftLen, wt], // South-west wall
    [X + gateHalf, Y + hh - wt, leftLen, wt], // South-east wall
  ];

  // Built-in Prison Cell (الحبس) in the west courtyard of every HQ
  const px = X - 365;
  const py = Y - 75;
  const pw = 160;
  const ph = 150;
  const cwt = 14;
  const cellWallRects: Array<[number, number, number, number]> = [
    [px, py, pw, cwt], // Cell north wall
    [px, py + ph - cwt, pw, cwt], // Cell south wall
    [px, py, cwt, ph], // Cell west wall
    [px + pw - cwt, py, cwt, 48], // Cell east wall top
    [px + pw - cwt, py + ph - 48, cwt, 48], // Cell east wall bottom
  ];

  camp.fs = [...wallRects, ...cellWallRects].map((r) => {
    const s: Solid = { x: r[0], y: r[1], w: r[2], h: r[3], kind: 'hqwall' };
    ws.solids.push(s);
    return s;
  });

  const cellDoor: Solid = {
    x: px + pw - cwt,
    y: py + 48,
    w: cwt,
    h: ph - 96,
    kind: 'hqgate',
  };
  camp.prison = {
    x: px,
    y: py,
    w: pw,
    h: ph,
    door: cellDoor,
    closed: false,
  };
  camp.prisoners = [];

  camp.gs = { x: X - gateHalf, y: Y + hh - wt, w: gateHalf * 2, h: wt, kind: 'hqgate' };
  camp.gClosed = false;
  camp.down = false;
  ws.gridDirty = true;
}

export function buildArmyBases(ws: WorldState): void {
  ws.armyBases = [];
  const specs: Array<{ x: number; y: number; hw: number; hh: number; isMain: boolean; name: string; soldiers: number }> = [
    {
      x: WORLD - 820,
      y: 820,
      hw: 390,
      hh: 330,
      isMain: true,
      name: 'القاعدة العسكرية الكبرى',
      soldiers: 50,
    },
    {
      x: 740,
      y: 740,
      hw: 270,
      hh: 230,
      isMain: false,
      name: 'قاعدة الشمال الغربي',
      soldiers: 25,
    },
    {
      x: 740,
      y: SEAY - 560,
      hw: 270,
      hh: 230,
      isMain: false,
      name: 'قاعدة الجنوب الغربي',
      soldiers: 25,
    },
    {
      x: WORLD - 740,
      y: SEAY - 560,
      hw: 270,
      hh: 230,
      isMain: false,
      name: 'قاعدة الجنوب الشرقي',
      soldiers: 30,
    },
  ];

  specs.forEach((sp, idx) => {
    clearArea(ws, sp.x, sp.y, sp.hw + 90, sp.hh + 90);
    const wt = 18;
    const gHalf = 85;
    const sideLen = sp.hw - gHalf;
    const vSideLen = sp.hh - gHalf;

    // Perimeter walls with South AND inner-facing gates so soldiers walk out cleanly without clipping walls
    const wallRects: Array<[number, number, number, number]> = [
      [sp.x - sp.hw, sp.y - sp.hh, sp.hw * 2, wt], // North
      [sp.x - sp.hw, sp.y + sp.hh - wt, sideLen, wt], // South-L
      [sp.x + gHalf, sp.y + sp.hh - wt, sideLen, wt], // South-R
      [sp.x - sp.hw, sp.y - sp.hh, wt, vSideLen], // West-T
      [sp.x - sp.hw, sp.y + gHalf, wt, vSideLen], // West-B
      [sp.x + sp.hw - wt, sp.y - sp.hh, wt, vSideLen], // East-T
      [sp.x + sp.hw - wt, sp.y + gHalf, wt, vSideLen], // East-B
    ];

    const fs: Solid[] = wallRects.map((r) => {
      const s: Solid = { x: r[0], y: r[1], w: r[2], h: r[3], kind: 'armywall' };
      ws.solids.push(s);
      return s;
    });

    const tents: Rect[] = sp.isMain
      ? [
          { x: sp.x - 270, y: sp.y - 210, w: 96, h: 64 },
          { x: sp.x - 130, y: sp.y - 210, w: 96, h: 64 },
          { x: sp.x + 40, y: sp.y - 210, w: 96, h: 64 },
          { x: sp.x + 175, y: sp.y - 210, w: 96, h: 64 },
          { x: sp.x - 270, y: sp.y + 120, w: 96, h: 64 },
          { x: sp.x + 175, y: sp.y + 120, w: 96, h: 64 },
        ]
      : [
          { x: sp.x - 180, y: sp.y - 150, w: 80, h: 54 },
          { x: sp.x + 100, y: sp.y - 150, w: 80, h: 54 },
          { x: sp.x - 180, y: sp.y + 90, w: 80, h: 54 },
        ];

    for (const t of tents) {
      ws.solids.push({ ...t, kind: 'furn', t: 'tent' });
    }

    // Military vehicles parked just outside each base gate
    const car1 = makeCar('military', sp.x - 46, sp.y + sp.hh + 28, false, ws.carsA.length);
    ws.solids.push(car1);
    ws.carsA.push(car1);

    if (sp.isMain) {
      const car2 = makeCar('military', sp.x + 70, sp.y + sp.hh + 28, false, ws.carsA.length);
      ws.solids.push(car2);
      ws.carsA.push(car2);
    }

    ws.armyBases.push({
      id: idx + 1,
      x: sp.x,
      y: sp.y,
      hw: sp.hw,
      hh: sp.hh,
      isMain: sp.isMain,
      name: sp.name,
      targetSoldiers: sp.soldiers,
      fs,
      tents,
      helipad: sp.isMain,
    });
  });

  ws.gridDirty = true;
}

export function generateWorld(ws: WorldState, seed?: number): void {
  withSeededRandom(seed, () => {
    generateWorldInner(ws);
  });
}

function generateWorldInner(ws: WorldState): void {
  ws.tvsA = [];
  ws.solids = [];
  ws.buildings = [];
  ws.containers = [];
  ws.trees = [];
  ws.doorsA = [];
  ws.winsA = [];
  ws.carsA = [];
  ws.pumpsA = [];
  ws.camps = [];
  ws.armyBases = [];
  ws.gridDirty = true;
  ws.tgM = null;

  const kinds: string[] = [];
  const add = (k: string, n: number) => {
    for (let i = 0; i < n; i++) kinds.push(k);
  };
  const f = (N * N) / 196;
  const cnt: Record<string, number> = {
    police: 8,
    pharmacy: 12,
    market: 14,
    warehouse: 22,
    park: 36,
    farm: 10,
    gas: 12,
    garage: 12,
  };
  let used = 0;
  for (const k in cnt) {
    const n = Math.round(cnt[k] * f);
    used += n;
    add(k, n);
  }
  add('house', N * N - used);
  shuffle(kinds);

  let idx = 0;
  let k0 = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const kind = kinds[idx++];
      if (j === N - 1) continue;
      const ax = i * CELL + ROAD / 2 + 18;
      const ay = j * CELL + ROAD / 2 + 18;
      const aw = CELL - ROAD - 36;

      if (kind === 'park') {
        const fr = Math.random() < 0.7;
        for (let k = 0; k < (fr ? 20 : 8); k++) {
          ws.trees.push({ x: ax + rnd(25, aw - 25), y: ay + rnd(25, aw - 25), r: fr ? rnd(20, 30) : rnd(16, 25) });
        }
        continue;
      }

      if (kind === 'farm') {
        const bw = rnd(190, 250);
        const bh = rnd(170, 220);
        const left = Math.random() < 0.5;
        const bx = left ? ax : ax + aw - bw;
        const by = ay + rnd(0, 60);
        const b = makeBuilding(ws, bx, by, bw, bh, 'farm');
        const fx = left ? ax + bw + 36 : ax;
        const fw = aw - bw - 36;
        const fy = ay + rnd(0, 30);
        b.field = { x: fx, y: fy, w: fw, h: 210 };
        for (let cx = fx + 14; cx + 44 < fx + fw - 6; cx += 58) {
          for (let cy = fy + 16; cy + 30 < fy + 204; cy += 48) {
            const c: Container = { x: cx, y: cy, w: 44, h: 30, kind: 'crop', searched: false, b };
            ws.containers.push(c);
            b.cs.push(c);
          }
        }
        continue;
      }

      if (kind === 'gas') {
        const bw = rnd(270, 320);
        const bh = rnd(190, 215);
        const bx = ax + rnd(0, aw - bw);
        const by = ay;
        const b = makeBuilding(ws, bx, by, bw, bh, 'gas');
        b.pumps = [];
        const py = by + bh + 46;
        const gx = ax + (aw - 240) / 2 + rnd(-12, 12);
        for (let k = 0; k < 3; k++) {
          const pm: Pump = {
            x: gx + k * 80 + 10,
            y: py,
            w: 24,
            h: 46,
            kind: 'pump',
            f: rnd(150, 350),
            b,
          };
          ws.solids.push(pm);
          ws.pumpsA.push(pm);
          b.pumps.push(pm);
        }
        b.canopy = { x: gx - 8, y: py - 24, w: 256, h: 96 };
        continue;
      }

      if (kind === 'garage') {
        const bw = rnd(260, 310);
        const bh = rnd(185, 215);
        const bx = ax + rnd(0, aw - bw);
        const by = ay;
        const b = makeBuilding(ws, bx, by, bw, bh, 'garage');
        // Outdoor service bay pad directly in front of the garage
        b.pad = { x: bx + bw / 2 - 80, y: by + bh + 18, w: 160, h: 92, b };
        continue;
      }

      const bKind = kind as BuildingKind;
      const big = bKind !== 'house';
      const sm = !big && Math.random() < 0.4;
      const w = big ? rnd(320, aw) : sm ? rnd(215, 235) : rnd(300, aw);
      const h = big ? rnd(300, aw) : sm ? rnd(205, 225) : rnd(290, aw);
      const b = makeBuilding(ws, ax + rnd(0, aw - w), ay + rnd(0, aw - h), w, h, bKind);
      if (bKind === 'house') {
        b.tv = { x: b.x + b.w * 0.5 - 17, y: b.y + 17, w: 34, h: 14, ch: 0 };
        ws.tvsA.push(b.tv);
        b.tint = ['rgba(140,50,40,.2)', 'rgba(40,70,120,.2)', 'rgba(60,100,55,.2)', 'rgba(90,80,70,.2)'][k0++ % 4];
        b.bush = [];
        for (let k = 0; k < 9; k++) {
          const s = k % 4;
          const u = rnd(0.1, 0.9);
          b.bush.push({
            x: s < 2 ? b.x + b.w * u : s === 2 ? b.x - 16 : b.x + b.w + 16,
            y: s === 2 || s === 3 ? b.y + b.h * u : s === 0 ? b.y - 16 : b.y + b.h + 16,
            r: rnd(7, 12),
            f: Math.random() < 0.4 ? ['#e05a7a', '#e8c23d', '#b06be0'][k % 3] : null,
          });
        }
      }
    }
  }

  // Spawn varied vehicle types on roads
  const roadTypes: CarTypeId[] = ['sedan', 'sedan', 'pickup', 'suv', 'sports', 'van', 'police', 'ambulance'];
  for (let k = 0; k < 280; k++) {
    const vert = Math.random() < 0.5;
    const line = Math.floor(rnd(1, N)) * CELL;
    const along = rnd(80, SEAY - 120);
    const off = Math.random() < 0.5 ? -34 : 0;
    const type = roadTypes[k % roadTypes.length];
    const def = CAR_TYPES[type];
    const w = vert ? def.h : def.w;
    const h = vert ? def.w : def.h;
    const cx0 = vert ? line - 12 + off + rnd(-4, 4) : along;
    const cy0 = vert ? along : line - 12 + off + rnd(-4, 4);
    if (dist(cx0 + w / 2, cy0 + h / 2, WORLD / 2, WORLD / 2) < 260) continue;
    if (Math.abs(((vert ? cy0 : cx0) % CELL) - CELL / 2) > CELL / 2 - 80) continue;
    if (cy0 + h > SEAY - 40) continue;

    const c = makeCar(type, cx0, cy0, vert, ws.carsA.length);
    ws.solids.push(c);
    ws.carsA.push(c);
  }

  // Also spawn police cruisers near police stations and ambulances near pharmacies
  for (const b of ws.buildings) {
    if (b.kind === 'police' && Math.random() < 0.8) {
      const px = b.x + b.w / 2 - 43;
      const py = b.y + b.h + 16;
      if (!pointBlocked(ws, px + 43, py + 21, 26)) {
        const c = makeCar('police', px, py, false, ws.carsA.length);
        ws.solids.push(c);
        ws.carsA.push(c);
      }
    } else if (b.kind === 'pharmacy' && Math.random() < 0.65) {
      const px = b.x + b.w / 2 - 47;
      const py = b.y + b.h + 16;
      if (!pointBlocked(ws, px + 47, py + 23, 26)) {
        const c = makeCar('ambulance', px, py, false, ws.carsA.length);
        ws.solids.push(c);
        ws.carsA.push(c);
      }
    }
  }

  // Build the 4 Corner Army Bases (3 small 25-30 soldiers, 1 main 50 soldiers)
  buildArmyBases(ws);

  // Build Gang HQs (kept well away from corner army bases and player start)
  const campCount = Math.max(4, Math.round((N * N) / 115));
  const ix = GANGN.map((_, i) => i).sort(() => Math.random() - 0.5);

  for (let i = 0; i < campCount; i++) {
    let cx = 0;
    let cy = 0;
    let tr = 0;
    do {
      cx = rnd(1800, WORLD - 1800);
      cy = rnd(1800, SEAY - 1100);
      tr++;
    } while (
      tr < 160 &&
      (dist(cx, cy, WORLD / 2, WORLD / 2) < 1300 ||
        ws.camps.some((k) => dist(k.x, k.y, cx, cy) < 1450) ||
        ws.armyBases.some((ab) => dist(ab.x, ab.y, cx, cy) < 1500))
    );
    if (tr >= 160) continue;

    const kIdx = ix[i % GANGN.length];
    const camp: GangCamp = {
      id: i + 1,
      x: cx,
      y: cy,
      hw: 410,
      hh: 340,
      name: GANGN[kIdx],
      col: GANGC[kIdx],
      boss: GANGB[kIdx],
      g: [],
      st: 4,
    };
    buildCompoundHQ(ws, camp);
    ws.camps.push(camp);
  }

  ws.containers.forEach((c, cIdx) => {
    c.cid = cIdx;
  });
  ws.doorsA.forEach((d, dIdx) => {
    d.did = dIdx;
  });
  ws.winsA.forEach((w, wIdx) => {
    w.wid = wIdx;
  });

  ws.gridDirty = true;
}

export { pick2 };
