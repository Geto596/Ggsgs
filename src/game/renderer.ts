import {
  BKIND,
  CAR_TYPES,
  CELL,
  GLASS,
  N,
  ROAD,
  SEAY,
  TAU,
  WEAPONS,
  WORLD,
  clamp,
  dist,
  rnd,
} from './constants';
import type {
  ArmyBase,
  BloodStain,
  Building,
  Bullet,
  Car,
  CharacterConfig,
  Container,
  Corpse,
  DamageNumber,
  Door,
  Furniture,
  GangCamp,
  GroundItem,
  NPC,
  Particle,
  Player,
  Pump,
  Rect,
  RemoteBullet,
  RemotePlayer,
  TVObj,
  WindowObj,
  Zombie,
} from './types';
import type { WorldState } from './world';
import { rectDist } from './world';

export interface RenderContext {
  ws: WorldState;
  player: Player;
  charCfg: CharacterConfig;
  npcs: NPC[];
  army: NPC[];
  zombies: Zombie[];
  corpses: Corpse[];
  bullets: Bullet[];
  items: GroundItem[];
  blood: BloodStain[];
  parts: Particle[];
  dmgN: DamageNumber[];
  radios: Array<{ x: number; y: number }>;
  base: GangCamp | null;
  myGang: { name: string; col: string } | null;
  capd: { c: GangCamp } | null;
  bm: { cur: { t: string; x?: number; y?: number; got?: number } | null } | null;
  aKnown: boolean;
  aRole: boolean;
  time: number;
  dark: number;
  rain: number;
  shake: number;
  bigMap: boolean;
  isTouch: boolean;
  state: string;
  portrait: boolean;
  sticks: {
    move: { id: number | null; ox: number; oy: number; dx: number; dy: number };
    aim: { id: number | null; ox: number; oy: number; dx: number; dy: number };
  };
  SR: number;
  kE: string;
  remotePlayers: RemotePlayer[];
  remoteBullets: RemoteBullet[];
  remoteBases: GangCamp[];
  localTeamId?: string | null;
  splitScreen?: boolean;
  player2?: Player | null;
  charCfg2?: CharacterConfig | null;
}

export class GameRenderer {
  private dk: HTMLCanvasElement;
  private dctx: CanvasRenderingContext2D;
  private grassPat: CanvasPattern | null = null;
  public camX = 0;
  public camY = 0;

  constructor() {
    this.dk = document.createElement('canvas');
    const dc = this.dk.getContext('2d');
    if (!dc) throw new Error('2D context unavailable');
    this.dctx = dc;
    this.initGrassPattern();
  }

  private initGrassPattern(): void {
    const gp = document.createElement('canvas');
    gp.width = gp.height = 128;
    const g = gp.getContext('2d');
    if (!g) return;
    g.fillStyle = '#37432d';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '70,96,52' : '30,42,24'},.28)`;
      g.beginPath();
      g.arc(rnd(0, 128), rnd(0, 128), rnd(8, 22), 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(110,140,78,.6)' : 'rgba(24,32,18,.6)';
      g.lineWidth = 1.2;
      const x = rnd(0, 128);
      const y = rnd(0, 128);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rnd(-2, 2), y - rnd(3, 7));
      g.stroke();
    }
    for (let i = 0; i < 7; i++) {
      g.fillStyle = ['#e8d36a', '#e9e9e9', '#d77aa0'][i % 3];
      g.fillRect(rnd(0, 126), rnd(0, 126), 2, 2);
    }
    this.grassPat = g.createPattern(gp, 'repeat');
  }

  public resizeDarkness(w: number, h: number): void {
    this.dk.width = w;
    this.dk.height = h;
  }

  private rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  private shade(c: string, f: number): string {
    if (!c.startsWith('#') || c.length < 7) return c;
    const n = parseInt(c.slice(1, 7), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return `rgb(${r},${g},${b})`;
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    DPR: number,
    zoom: number,
    MM: number,
    dt: number,
    rc: RenderContext
  ): void {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#151713';
    ctx.fillRect(0, 0, W, H);

    if (rc.splitScreen && rc.player2 && rc.charCfg2) {
      const halfW = Math.floor(W / 2);
      const splitMM = Math.min(MM, 118);
      const cam1 = this.drawViewport(
        ctx,
        0,
        0,
        halfW,
        H,
        DPR,
        zoom,
        splitMM,
        dt,
        rc,
        rc.player,
        rc.charCfg,
        rc.player2,
        rc.charCfg2,
        '🎮 لاعب 1'
      );
      this.drawViewport(
        ctx,
        halfW,
        0,
        W - halfW,
        H,
        DPR,
        zoom,
        splitMM,
        dt,
        rc,
        rc.player2,
        rc.charCfg2,
        rc.player,
        rc.charCfg,
        '🎮 لاعب 2'
      );
      this.camX = cam1.x;
      this.camY = cam1.y;

      // Center vertical divider
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.fillStyle = '#0c0d0b';
      ctx.fillRect(halfW - 3, 0, 6, H);
      ctx.fillStyle = '#e8a33d';
      ctx.fillRect(halfW - 1, 0, 2, H);
    } else {
      const cam1 = this.drawViewport(ctx, 0, 0, W, H, DPR, zoom, MM, dt, rc, rc.player, rc.charCfg, null, null);
      this.camX = cam1.x;
      this.camY = cam1.y;
    }

    if (rc.bigMap) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      this.drawBigMap(ctx, W, H, rc);
    }
  }

  private drawViewport(
    ctx: CanvasRenderingContext2D,
    vpX: number,
    vpY: number,
    vpW: number,
    vpH: number,
    DPR: number,
    zoom: number,
    MM: number,
    dt: number,
    rc: RenderContext,
    p: Player,
    charCfg: CharacterConfig,
    secondaryPlayer: Player | null,
    secondaryCfg: CharacterConfig | null,
    viewportLabel?: string
  ): { x: number; y: number } {
    const { ws, time, dark, rain, shake } = rc;
    const camX = clamp(p.x - vpW / 2 / zoom, -40, WORLD - vpW / zoom + 40);
    const camY = clamp(p.y - vpH / 2 / zoom, -40, WORLD - vpH / zoom + 40);
    this.camX = camX;
    this.camY = camY;

    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.beginPath();
    ctx.rect(vpX, vpY, vpW, vpH);
    ctx.clip();

    const sx = shake > 0 ? rnd(-shake, shake) : 0;
    const sy = shake > 0 ? rnd(-shake, shake) : 0;
    ctx.setTransform(
      DPR * zoom,
      0,
      0,
      DPR * zoom,
      (vpX - camX * zoom + sx) * DPR,
      (vpY - camY * zoom + sy) * DPR
    );

    const vx0 = camX - 80;
    const vy0 = camY - 80;
    const vx1 = camX + vpW / zoom + 80;
    const vy1 = camY + vpH / zoom + 80;
    const vis = (x: number, y: number, w: number, h: number) => x + w > vx0 && x < vx1 && y + h > vy0 && y < vy1;

    // Grass
    if (this.grassPat) {
      ctx.fillStyle = this.grassPat;
      ctx.fillRect(
        Math.max(0, vx0),
        Math.max(0, vy0),
        Math.min(WORLD, vx1) - Math.max(0, vx0),
        Math.min(WORLD, vy1) - Math.max(0, vy0)
      );
    }

    // Roads (only visible stripes)
    const rx0 = Math.max(0, Math.floor(vx0 / CELL));
    const rx1 = Math.min(N, Math.ceil(vx1 / CELL));
    const ry0 = Math.max(0, Math.floor(vy0 / CELL));
    const ry1 = Math.min(N, Math.ceil(vy1 / CELL));

    ctx.fillStyle = '#4a4c4e';
    for (let i = rx0; i <= rx1; i++) ctx.fillRect(i * CELL - ROAD / 2 - 6, Math.max(0, vy0), ROAD + 12, Math.min(WORLD, vy1) - Math.max(0, vy0));
    for (let j = ry0; j <= ry1; j++) ctx.fillRect(Math.max(0, vx0), j * CELL - ROAD / 2 - 6, Math.min(WORLD, vx1) - Math.max(0, vx0), ROAD + 12);

    ctx.fillStyle = '#303235';
    for (let i = rx0; i <= rx1; i++) ctx.fillRect(i * CELL - ROAD / 2, Math.max(0, vy0), ROAD, Math.min(WORLD, vy1) - Math.max(0, vy0));
    for (let j = ry0; j <= ry1; j++) ctx.fillRect(Math.max(0, vx0), j * CELL - ROAD / 2, Math.min(WORLD, vx1) - Math.max(0, vx0), ROAD);

    ctx.strokeStyle = 'rgba(222,190,90,.5)';
    ctx.lineWidth = 3;
    ctx.setLineDash([24, 24]);
    ctx.beginPath();
    for (let i = Math.max(1, rx0); i < Math.min(N, rx1 + 1); i++) {
      ctx.moveTo(i * CELL, Math.max(0, vy0));
      ctx.lineTo(i * CELL, Math.min(WORLD, vy1));
    }
    for (let j = Math.max(1, ry0); j < Math.min(N, ry1 + 1); j++) {
      ctx.moveTo(Math.max(0, vx0), j * CELL);
      ctx.lineTo(Math.min(WORLD, vx1), j * CELL);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Ocean / Beach at south edge
    if (vis(-200, SEAY - 60, WORLD + 400, WORLD - SEAY + 700)) {
      const g = ctx.createLinearGradient(0, SEAY - 40, 0, SEAY + 420);
      g.addColorStop(0, '#cdb67c');
      g.addColorStop(0.06, '#3a86ad');
      g.addColorStop(1, '#0e2c46');
      ctx.fillStyle = g;
      ctx.fillRect(-200, SEAY - 40, WORLD + 400, WORLD - SEAY + 700);
      ctx.strokeStyle = 'rgba(255,255,255,.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < 120; k++) {
        const wx = ((k * 977 + time * 14) % (WORLD + 200)) - 100;
        const wy = SEAY + 30 + ((k * 61) % 330);
        if (!vis(wx - 30, wy - 6, 60, 12)) continue;
        ctx.moveTo(wx - 18, wy);
        ctx.quadraticCurveTo(wx, wy - 5, wx + 18, wy);
      }
      ctx.stroke();
    }

    // Compound courtyards (Gang HQs + Player HQ + Remote Player HQs + Army Bases) under buildings
    for (const c of ws.camps) {
      if (!vis(c.x - c.hw - 50, c.y - c.hh - 50, c.hw * 2 + 100, c.hh * 2 + 100)) continue;
      this.drawCompoundGround(ctx, c, time);
    }
    if (rc.base && vis(rc.base.x - rc.base.hw - 50, rc.base.y - rc.base.hh - 50, rc.base.hw * 2 + 100, rc.base.hh * 2 + 100)) {
      this.drawCompoundGround(ctx, rc.base, time);
    }
    for (const rb of rc.remoteBases) {
      if (!vis(rb.x - rb.hw - 50, rb.y - rb.hh - 50, rb.hw * 2 + 100, rb.hh * 2 + 100)) continue;
      this.drawCompoundGround(ctx, rb, time);
    }
    for (const ab of ws.armyBases) {
      if (!vis(ab.x - ab.hw - 60, ab.y - ab.hh - 60, ab.hw * 2 + 120, ab.hh * 2 + 120)) continue;
      this.drawArmyBaseGround(ctx, ab);
    }

    // Building exterior features (bushes, fields, gas slab, garage pad)
    for (const b of ws.buildings) {
      if (b.bush && vis(b.x - 30, b.y - 30, b.w + 60, b.h + 60)) {
        ctx.fillStyle = '#55534f';
        ctx.fillRect(b.x + b.w * 0.1, b.y + b.h, 44, 30);
        ctx.fillStyle = '#d8d4c8';
        for (let x = b.x - 12; x < b.x + b.w + 12; x += 10) {
          if (x > b.x + b.w * 0.1 - 6 && x < b.x + b.w * 0.1 + 50) continue;
          ctx.fillRect(x, b.y + b.h + 30, 4, 10);
        }
        ctx.fillRect(b.x - 12, b.y + b.h + 33, b.w + 24, 2);
        for (const s of b.bush) {
          ctx.fillStyle = 'rgba(0,0,0,.3)';
          ctx.beginPath();
          ctx.ellipse(s.x + 3, s.y + 4, s.r, s.r * 0.6, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#28431f';
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#3f6b2d';
          ctx.beginPath();
          ctx.arc(s.x - s.r * 0.25, s.y - s.r * 0.3, s.r * 0.65, 0, TAU);
          ctx.fill();
          if (s.f) {
            ctx.fillStyle = s.f;
            ctx.beginPath();
            ctx.arc(s.x + s.r * 0.3, s.y, 2, 0, TAU);
            ctx.arc(s.x - s.r * 0.4, s.y + 2, 2, 0, TAU);
            ctx.fill();
          }
        }
      }
      if (b.field && vis(b.field.x, b.field.y, b.field.w, b.field.h)) {
        this.drawField(ctx, b.field);
      }
      if (b.canopy && vis(b.canopy.x, b.canopy.y, b.canopy.w, b.canopy.h)) {
        this.drawSlab(ctx, b.canopy);
      }
      if (b.pad && vis(b.pad.x - 20, b.pad.y - 20, b.pad.w + 40, b.pad.h + 40)) {
        this.drawGaragePad(ctx, b.pad, time);
      }
    }

    // Building floors & interior furniture
    for (const b of ws.buildings) {
      if (!vis(b.x, b.y, b.w, b.h)) continue;
      const K = BKIND[b.kind];
      ctx.fillStyle = K.floor;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(0,0,0,.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (b.kind === 'house') {
        for (let y = b.y + 16; y < b.y + b.h; y += 16) {
          ctx.moveTo(b.x, y);
          ctx.lineTo(b.x + b.w, y);
        }
      } else {
        const st = b.kind === 'warehouse' || b.kind === 'garage' ? 48 : 24;
        for (let x = b.x + st; x < b.x + b.w; x += st) {
          ctx.moveTo(x, b.y);
          ctx.lineTo(x, b.y + b.h);
        }
        for (let y = b.y + st; y < b.y + b.h; y += st) {
          ctx.moveTo(b.x, y);
          ctx.lineTo(b.x + b.w, y);
        }
      }
      ctx.stroke();
      if (b.kind === 'garage') {
        // Interior oil pit / lift bay lines
        ctx.fillStyle = 'rgba(20,22,24,.35)';
        ctx.fillRect(b.x + b.w / 2 - 38, b.y + b.h * 0.45, 76, b.h * 0.44);
        ctx.strokeStyle = 'rgba(242,194,48,.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x + b.w / 2 - 42, b.y + b.h * 0.43, 84, b.h * 0.48);
      }
      if (b.rA) this.kFloor(ctx, b);
      if (b.st) this.drawStairs(ctx, b.st);
      for (const f of b.fn) this.drawFurn(ctx, f);
    }

    // Blood stains
    ctx.fillStyle = 'rgba(110,12,10,.6)';
    for (const s of rc.blood) {
      if (!vis(s.x - 15, s.y - 15, 30, 30)) continue;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.r, s.r * 0.65, s.rot, 0, TAU);
      ctx.fill();
    }

    // Containers
    for (const c of ws.containers) {
      if (c.fl || !vis(c.x, c.y, c.w, c.h)) continue;
      ctx.globalAlpha = c.searched ? 0.4 : 1;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.fillRect(c.x + 5, c.y + 5, c.w, c.h);
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(c.x, c.y + c.h - 2, c.w, 7);
      ctx.save();
      ctx.translate(0, -5);
      this.drawContainer(ctx, c, time);
      ctx.restore();
      ctx.globalAlpha = 1;
      if (!c.searched && rectDist(p.x, p.y, c) < 120) {
        ctx.strokeStyle = `rgba(232,163,61,${0.5 + 0.4 * Math.sin(time * 5)})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(c.x - 3, c.y - 3, c.w + 6, c.h + 6);
      }
    }

    // TVs
    for (const b of ws.buildings) {
      if (b.tv && vis(b.tv.x - 20, b.tv.y - 20, 80, 60)) this.drawTV(ctx, b.tv, time);
    }

    // Radios
    for (const r of rc.radios) {
      if (!vis(r.x - 40, r.y - 30, 80, 60)) continue;
      ctx.fillStyle = '#4b3a28';
      ctx.fillRect(r.x - 30, r.y - 18, 60, 36);
      ctx.fillStyle = '#2e2418';
      ctx.fillRect(r.x - 30, r.y + 14, 60, 4);
      ctx.fillStyle = '#222';
      ctx.fillRect(r.x - 11, r.y - 8, 22, 14);
      ctx.fillStyle = Math.sin(time * 6) > 0 ? '#6cff8a' : '#2a5a35';
      ctx.fillRect(r.x - 8, r.y - 5, 6, 4);
      ctx.strokeStyle = '#999';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(r.x + 8, r.y - 8);
      ctx.lineTo(r.x + 12, r.y - 22);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`📻 راديو — ${rc.kE}`, r.x, r.y - 28);
    }

    // Ground items
    const IC: Record<string, [string, string]> = {
      food: ['#e8a33d', 'ط'],
      water: ['#4aa3df', 'م'],
      bandage: ['#eeeeee', '+'],
      medkit: ['#2e9a5a', '+'],
      ammo_p: ['#c9b458', 'ذ'],
      ammo_s: ['#c0632f', 'خ'],
      ammo_r: ['#9aa0a6', 'ر'],
      fuel: ['#f2c230', 'ب'],
      scrap: ['#74c0fc', 'غ'],
      pistol: ['#adb5bd', 'س'],
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 11px Cairo, sans-serif';
    for (const it of rc.items) {
      if (!vis(it.x - 10, it.y - 10, 20, 20)) continue;
      const [col, l] = IC[it.k] || ['#888', '?'];
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(it.x, it.y, 8 + Math.sin(time * 4), 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.fillText(l, it.x, it.y + 1);
    }

    // Solids (walls, HQ walls, army walls, parked cars, gas pumps)
    for (const s of ws.solids) {
      if (!vis(s.x, s.y, s.w, s.h)) continue;
      if (s.kind === 'door' || s.kind === 'win' || s.kind === 'furn') continue;
      if (s.kind === 'pump') {
        this.drawPump(ctx, s as Pump);
        continue;
      }
      if (s.kind === 'wall') {
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.fillRect(s.x + 7, s.y + 7, s.w, s.h);
        ctx.fillStyle = '#1b1613';
        ctx.fillRect(s.x, s.y + s.h - 9, s.w, 9);
        ctx.fillStyle = '#6a5a4c';
        ctx.fillRect(s.x, s.y - 9, s.w, s.h);
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        ctx.fillRect(s.x, s.y - 9, s.w, 2);
      } else if (s.kind === 'hqwall') {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.fillRect(s.x + 6, s.y + 6, s.w, s.h);
        ctx.fillStyle = '#3b352d';
        ctx.fillRect(s.x, s.y + s.h - 8, s.w, 8);
        ctx.fillStyle = '#7a7265';
        ctx.fillRect(s.x, s.y - 10, s.w, s.h);
        ctx.fillStyle = 'rgba(255,255,255,.14)';
        ctx.fillRect(s.x, s.y - 10, s.w, 3);
      } else if (s.kind === 'armywall') {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.fillRect(s.x + 6, s.y + 6, s.w, s.h);
        ctx.fillStyle = '#2d3321';
        ctx.fillRect(s.x, s.y + s.h - 8, s.w, 8);
        ctx.fillStyle = '#525d3d';
        ctx.fillRect(s.x, s.y - 10, s.w, s.h);
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        ctx.fillRect(s.x, s.y - 10, s.w, 3);
      } else if (s.kind === 'car') {
        const car = s as Car;
        this.drawCar(ctx, car, car.x + car.w / 2, car.y + car.h / 2, car.ang, time);
      }
    }

    // Closed HQ gates
    for (const c of ws.camps) {
      if (c.gClosed && vis(c.x - 110, c.y + c.hh - 40, 220, 70)) {
        this.drawClosedGate(ctx, c);
      }
    }
    if (rc.base && rc.base.gClosed && vis(rc.base.x - 110, rc.base.y + rc.base.hh - 40, 220, 70)) {
      this.drawClosedGate(ctx, rc.base);
    }
    for (const rb of rc.remoteBases) {
      if (rb.gClosed && vis(rb.x - 110, rb.y + rb.hh - 40, 220, 70)) {
        this.drawClosedGate(ctx, rb);
      }
    }

    // Windows
    for (const o of ws.winsA) {
      if (vis(o.x, o.y, o.w, o.h)) this.drawWin(ctx, o);
    }

    // Compound details (towers, tents, flags, campfires)
    for (const c of ws.camps) {
      if (!vis(c.x - c.hw - 60, c.y - c.hh - 80, c.hw * 2 + 120, c.hh * 2 + 140)) continue;
      this.drawCompoundDetails(ctx, c, time);
    }
    if (rc.base && vis(rc.base.x - rc.base.hw - 60, rc.base.y - rc.base.hh - 80, rc.base.hw * 2 + 120, rc.base.hh * 2 + 140)) {
      this.drawCompoundDetails(ctx, rc.base, time);
    }
    for (const rb of rc.remoteBases) {
      if (!vis(rb.x - rb.hw - 60, rb.y - rb.hh - 80, rb.hw * 2 + 120, rb.hh * 2 + 140)) continue;
      this.drawCompoundDetails(ctx, rb, time);
    }
    for (const ab of ws.armyBases) {
      if (!vis(ab.x - ab.hw - 60, ab.y - ab.hh - 80, ab.hw * 2 + 120, ab.hh * 2 + 140)) continue;
      this.drawArmyBaseDetails(ctx, ab);
    }

    // Mission waypoint marker
    if (rc.bm && rc.bm.cur && rc.bm.cur.t === 'go' && !rc.bm.cur.got && rc.bm.cur.x !== undefined && rc.bm.cur.y !== undefined) {
      if (vis(rc.bm.cur.x - 50, rc.bm.cur.y - 50, 100, 100)) {
        ctx.fillStyle = 'rgba(255,204,74,.35)';
        ctx.beginPath();
        ctx.arc(rc.bm.cur.x, rc.bm.cur.y, 45, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffcc4a';
        ctx.font = 'bold 14px Cairo, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🎯 الموقع', rc.bm.cur.x, rc.bm.cur.y - 52);
      }
    }

    // NPCs (survivors, bandits, army)
    this.drawNPCs(ctx, vis, rc);

    // Zombies
    for (const z of rc.zombies) {
      if (!vis(z.x - 30, z.y - 30, 60, 60)) continue;
      const T = z.T;
      const sc = z.r / 15;
      const fl = z.hit > 0;
      const bi = z.bite > 0;
      const bt = bi ? Math.sin(time * 20 + z.ph) : 0;

      ctx.save();
      ctx.translate(z.x + (bi ? Math.cos(time * 30) * 0.8 : 0), z.y + (bi ? Math.sin(time * 27) * 0.8 : 0));
      ctx.rotate(z.ang);
      ctx.scale(sc, sc);
      const sw = Math.sin(time * (z.type === 'run' ? 13 : 6) + z.ph) * 3;
      const lunge = bi ? 9 : z.atk > 0.55 ? 6 : 0;

      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath();
      ctx.arc(2, 2, 14, 0, TAU);
      ctx.fill();

      const hy = Math.sin(time * 4 + z.ph) * 1.3;
      const ty = z.type;
      const ac = fl ? '#fff' : T.arm;
      const sl = fl ? '#fff' : T.shirt;

      ctx.fillStyle = '#14161a';
      ctx.fillRect(-6 + sw * 1.3, -10, 10, 6);
      ctx.fillRect(-6 - sw * 1.3, 4, 10, 6);

      for (const sd of [-1, 1]) {
        const ay = sd < 0 ? -13 + (bi ? -bt * 1.5 : sw * 0.4) : 8 + (bi ? bt * 1.5 : -sw * 0.4);
        ctx.fillStyle = sl;
        ctx.fillRect(2 + lunge, ay, 9, 5);
        ctx.fillStyle = ac;
        ctx.fillRect(10 + lunge, ay, 9, 5);
        ctx.fillStyle = fl ? '#fff' : '#2a3320';
        ctx.beginPath();
        ctx.arc(20 + lunge, ay + 2.5, 3, 0, TAU);
        ctx.fill();
      }

      ctx.fillStyle = sl;
      ctx.beginPath();
      ctx.ellipse(0, 0, ty === 'tank' ? 13 : 10, 14, 0, 0, TAU);
      ctx.fill();

      if (!fl) {
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        ctx.beginPath();
        ctx.ellipse(-3, 0, 5, 12, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(125,10,10,.7)';
        ctx.beginPath();
        ctx.ellipse(1, 4, 4, 5, 0.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20,0,0,.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-2, -8);
        ctx.lineTo(3, -3);
        ctx.lineTo(0, 2);
        ctx.stroke();
        if (ty === 'bloat') {
          ctx.fillStyle = '#c8d878';
          for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.arc(Math.cos(i * 1.7 + z.ph) * 6, Math.sin(i * 2.3) * 8, 1.6 + Math.sin(time * 5 + i) * 0.7, 0, TAU);
            ctx.fill();
          }
        }
      }
      if (ty === 'cop' && !fl) {
        ctx.fillStyle = '#d9b443';
        ctx.fillRect(-2, -9, 3, 3);
      }
      const hx = 2 + (bi ? 4 + (bt + 1) * 2.4 : 0);
      ctx.fillStyle = fl ? '#fff' : T.head;
      ctx.beginPath();
      ctx.arc(hx, hy, 8, 0, TAU);
      ctx.fill();
      if (!fl) {
        ctx.fillStyle = 'rgba(30,20,15,.75)';
        ctx.beginPath();
        ctx.arc(hx - 2, hy, 7.5, Math.PI * 0.6, Math.PI * 1.4);
        ctx.fill();
        ctx.fillStyle = 'rgba(120,0,0,.55)';
        ctx.beginPath();
        ctx.arc(hx + 3, hy + 4, 2.4, 0, TAU);
        ctx.fill();
      }
      if (ty === 'cop' && !fl) {
        ctx.fillStyle = '#1a2440';
        ctx.beginPath();
        ctx.arc(hx - 2, hy, 8, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();
      }
      ctx.fillStyle = ty === 'run' ? '#ffdf3a' : '#e03a2e';
      ctx.fillRect(hx + 5, hy - 4, 2.5, 2.5);
      ctx.fillRect(hx + 5, hy + 1.5, 2.5, 2.5);
      if (bi) {
        const o = (bt + 1) * 1.7;
        ctx.fillStyle = '#3a0504';
        ctx.beginPath();
        ctx.ellipse(hx + 7, hy, 1.5 + o * 0.5, 1.2 + o, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#e8e4d0';
        ctx.fillRect(hx + 6, -1.2 - o, 1.5, 1.5);
        ctx.fillRect(hx + 6, o - 0.3, 1.5, 1.5);
      }
      ctx.restore();

      if (z.hp < z.max) {
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fillRect(z.x - 14, z.y - z.r - 9, 28, 4);
        ctx.fillStyle = '#d64541';
        ctx.fillRect(z.x - 14, z.y - z.r - 9, 28 * Math.max(0, z.hp / z.max), 4);
      }
    }

    // Corpses
    for (const c of rc.corpses) {
      if (!vis(c.x - 30, c.y - 30, 60, 60)) continue;
      const k = Math.min(1, c.t * 4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - c.t / 12);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.a);
      ctx.scale(c.r / 15, (c.r / 15) * (1 - 0.35 * k));
      ctx.fillStyle = c.T.shirt;
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 10, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = c.T.head;
      ctx.beginPath();
      ctx.arc(10, 0, 6, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Particles
    for (const q of rc.parts) {
      if (!vis(q.x - 5, q.y - 5, 10, 10)) continue;
      ctx.globalAlpha = Math.min(1, (q.life / q.max) * 1.5);
      ctx.fillStyle = q.col;
      if (q.k === 'shell') {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot || 0);
        ctx.fillRect(-3, -1.2, 6, 2.4);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.sz, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Bullets (all factions!)
    ctx.lineWidth = 2.5;
    for (const b of rc.bullets) {
      if (!vis(b.x - 20, b.y - 20, 40, 40)) continue;
      ctx.strokeStyle =
        b.owner === 'army'
          ? '#a8e6cf'
          : b.owner === 'bandit'
          ? '#ff8b7b'
          : b.owner === 'survivor'
          ? '#9be7ff'
          : '#ffe08a';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022);
      ctx.stroke();
    }

    for (const rb of rc.remoteBullets) {
      if (!vis(rb.x - 20, rb.y - 20, 40, 40)) continue;
      ctx.strokeStyle = rb.col || '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(rb.x, rb.y);
      ctx.lineTo(rb.x - rb.vx * 0.022, rb.y - rb.vy * 0.022);
      ctx.stroke();
    }

    // Upstairs floor
    if (p.floor) {
      const bu = ws.buildings.find((b) => b.two && p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h);
      if (bu) this.drawUp(ctx, bu, p, time);
    }

    // Focus player + optional split-screen secondary player
    if (!p.car) {
      this.drawPlayerSprite(ctx, p, charCfg, time);
    }
    if (p.kidnappedBy) {
      ctx.fillStyle = '#fb923c';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`⛓ أسير عند ${p.kidnappedBy.bossName}`, p.x, p.y - 38);
    }

    // Player progress bars (search/reload/refuel)
    if (p.search || p.reload > 0 || p.cs) {
      const k = p.search
        ? p.search.t / p.search.dur
        : p.cs
        ? p.cs.t / p.cs.dur
        : 1 - p.reload / (p.reloadMax || 1);
      ctx.fillStyle = 'rgba(0,0,0,.7)';
      ctx.fillRect(p.x - 22, p.y - 30, 44, 6);
      ctx.fillStyle = p.search || p.cs ? '#e8a33d' : '#9fc46a';
      ctx.fillRect(p.x - 22, p.y - 30, 44 * clamp(k, 0, 1), 6);
    }
    if (p.rf && p.car) {
      const c = p.car;
      ctx.fillStyle = 'rgba(0,0,0,.7)';
      ctx.fillRect(c.cx - 26, c.cy - 40, 52, 7);
      ctx.fillStyle = '#f2c230';
      ctx.fillRect(c.cx - 26, c.cy - 40, (52 * c.fuel) / c.maxFuel, 7);
    }

    // Driven car
    if (p.car) {
      this.drawCar(ctx, p.car, p.car.cx, p.car.cy, p.car.ang, time);
    }

    // Split-screen partner avatar/car
    if (secondaryPlayer && secondaryCfg && vis(secondaryPlayer.x - 60, secondaryPlayer.y - 60, 120, 120)) {
      if (secondaryPlayer.car) {
        if (secondaryPlayer.car !== p.car) {
          this.drawCar(
            ctx,
            secondaryPlayer.car,
            secondaryPlayer.car.cx,
            secondaryPlayer.car.cy,
            secondaryPlayer.car.ang,
            time
          );
        }
      } else {
        this.drawPlayerSprite(ctx, secondaryPlayer, secondaryCfg, time);
      }
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(secondaryPlayer.x - 16, secondaryPlayer.y - 25, 32, 4);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(
        secondaryPlayer.x - 16,
        secondaryPlayer.y - 25,
        32 * clamp(secondaryPlayer.hp / Math.max(1, secondaryPlayer.maxHp), 0, 1),
        4
      );
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px Cairo, sans-serif';
      ctx.fillStyle = '#fed7aa';
      ctx.fillText(secondaryCfg.name || 'لاعب 2', secondaryPlayer.x, secondaryPlayer.y - 32);
    }

    // Remote Multiplayer Players
    for (const rp of rc.remotePlayers) {
      if (!vis(rp.x - 60, rp.y - 60, 120, 120)) continue;
      const isMate = Boolean(rc.localTeamId && rp.teamId && rp.teamId === rc.localTeamId);
      const hasRealCar = rp.inCar && rp.carId != null && ws.carsA.some((c) => c.id === rp.carId);
      if (rp.inCar && rp.carType && !hasRealCar) {
        const def = CAR_TYPES[rp.carType] || CAR_TYPES.sedan;
        const fakeCar: Car = {
          x: rp.x - def.w / 2,
          y: rp.y - def.h / 2,
          w: def.w,
          h: def.h,
          kind: 'car',
          type: rp.carType,
          typeName: def.name,
          color: rp.carColor || def.colors[0],
          id: rp.carId ?? 0,
          kl: 'u',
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
          fuel: def.fuelMax,
          maxFuel: def.fuelMax,
          seats: def.seats,
          ramMult: def.ramMult,
          upg: { armor: 0, turbo: 0, tank: 0 },
          dn: [],
          ang: rp.carAng ?? rp.ang,
          cx: rp.x,
          cy: rp.y,
        };
        this.drawCar(ctx, fakeCar, rp.x, rp.y, rp.carAng ?? rp.ang, time);
      } else if (!rp.inCar) {
        this.drawRemoteAvatar(ctx, rp, isMate);
      }
      if (rp.kidnappedBy) {
        ctx.strokeStyle = 'rgba(251,146,60,.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 21, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // Nameplate & HP Bar
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(rp.x - 16, rp.y - 24, 32, 4);
      ctx.fillStyle = rp.kidnappedBy ? '#fb923c' : isMate ? '#2ecc71' : rp.isBoss ? '#fbbf24' : '#38bdf8';
      ctx.fillRect(rp.x - 16, rp.y - 24, 32 * clamp(rp.hp / Math.max(1, rp.maxHp), 0, 1), 4);
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px Cairo, sans-serif';
      ctx.fillStyle = rp.kidnappedBy ? '#fdba74' : isMate ? '#86efac' : rp.isBoss ? '#fde68a' : '#7dd3fc';
      const prisoner = rp.kidnappedBy ? '⛓ أسير · ' : '';
      const crown = rp.isBoss ? '👑 ' : '';
      const tag = rp.gangName ? ` [${rp.gangName}]` : '';
      ctx.fillText(`${prisoner}${crown}${rp.name}${tag}`, rp.x, rp.y - 30);
    }

    // Building roofs (fade out when player is inside)
    const inside = ws.buildings.find((b) => p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h);
    ctx.font = 'bold 20px Cairo, sans-serif';
    ctx.textAlign = 'center';
    for (const b of ws.buildings) {
      const tg = b === inside ? 0 : 1;
      b.roofA += (tg - b.roofA) * Math.min(1, dt * 9);
      if (b.roofA < 0.02 || !vis(b.x, b.y, b.w, b.h)) continue;
      ctx.globalAlpha = b.roofA;
      const K = BKIND[b.kind];
      ctx.fillStyle = 'rgba(0,0,0,.4)';
      ctx.fillRect(b.x - 4, b.y + b.h + 4, b.w + 8, 9);
      if (b.kind === 'house') {
        if (b.w >= b.h) {
          ctx.fillStyle = K.roof[0];
          ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h / 2 + 4);
          ctx.fillStyle = K.roof[1];
          ctx.fillRect(b.x - 4, b.y + b.h / 2, b.w + 8, b.h / 2 + 4);
        } else {
          ctx.fillStyle = K.roof[0];
          ctx.fillRect(b.x - 4, b.y - 4, b.w / 2 + 4, b.h + 8);
          ctx.fillStyle = K.roof[1];
          ctx.fillRect(b.x + b.w / 2, b.y - 4, b.w / 2 + 4, b.h + 8);
        }
        ctx.strokeStyle = 'rgba(0,0,0,.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (b.w >= b.h) {
          for (let y = b.y + 10; y < b.y + b.h; y += 12) {
            ctx.moveTo(b.x - 4, y);
            ctx.lineTo(b.x + b.w + 4, y);
          }
        } else {
          for (let x = b.x + 10; x < b.x + b.w; x += 12) {
            ctx.moveTo(x, b.y - 4);
            ctx.lineTo(x, b.y + b.h + 4);
          }
        }
        ctx.stroke();
        ctx.strokeStyle = '#4d2018';
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (b.w >= b.h) {
          ctx.moveTo(b.x, b.y + b.h / 2);
          ctx.lineTo(b.x + b.w, b.y + b.h / 2);
        } else {
          ctx.moveTo(b.x + b.w / 2, b.y);
          ctx.lineTo(b.x + b.w / 2, b.y + b.h);
        }
        ctx.stroke();
        const hcx = b.x + b.w * 0.78;
        const hcy = b.y + b.h * 0.25;
        ctx.fillStyle = '#5a3a30';
        ctx.fillRect(hcx - 7, hcy - 7, 14, 14);
        ctx.fillStyle = '#2b1a15';
        ctx.fillRect(hcx - 4, hcy - 4, 8, 8);
        for (let i = 0; i < 3; i++) {
          const t = (time * 0.6 + i / 3) % 1;
          ctx.globalAlpha = b.roofA * (1 - t) * 0.5;
          ctx.fillStyle = '#ccc';
          ctx.beginPath();
          ctx.arc(hcx + t * 14, hcy - t * 26, 4 + t * 7, 0, TAU);
          ctx.fill();
        }
        if (b.tint) {
          ctx.fillStyle = b.tint;
          ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
        }
        ctx.globalAlpha = b.roofA;
      } else {
        ctx.fillStyle = K.roof[0];
        ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
        ctx.strokeStyle = 'rgba(0,0,0,.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = b.x + 8; x < b.x + b.w; x += 12) {
          ctx.moveTo(x, b.y - 4);
          ctx.lineTo(x, b.y + b.h + 4);
        }
        ctx.stroke();
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        if (b.kind === 'pharmacy') {
          ctx.fillStyle = '#2e9a5a';
          ctx.fillRect(cx - 8, cy - 46, 16, 44);
          ctx.fillRect(cx - 22, cy - 32, 44, 16);
        }
        if (b.kind === 'police') {
          ctx.fillStyle = '#d64541';
          ctx.fillRect(cx - 30, cy - 34, 28, 10);
          ctx.fillStyle = '#4aa3df';
          ctx.fillRect(cx + 2, cy - 34, 28, 10);
        }
        if (b.kind === 'gas') {
          ctx.fillStyle = '#c0392b';
          ctx.fillRect(b.x - 4, b.y + b.h - 14, b.w + 8, 10);
          ctx.fillStyle = '#fff';
          ctx.fillRect(cx - 16, cy - 34, 32, 22);
          ctx.fillStyle = '#c0392b';
          ctx.fillRect(cx - 12, cy - 30, 24, 14);
        }
        if (b.kind === 'garage') {
          ctx.fillStyle = '#f2c230';
          ctx.fillRect(b.x - 4, b.y + b.h - 14, b.w + 8, 10);
          ctx.fillStyle = '#1b263b';
          ctx.beginPath();
          ctx.arc(cx, cy - 26, 18, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#f2c230';
          ctx.font = 'bold 18px sans-serif';
          ctx.fillText('🔧', cx, cy - 24);
          ctx.font = 'bold 20px Cairo, sans-serif';
        }
        ctx.fillStyle =
          b.kind === 'pharmacy'
            ? '#1f5f3a'
            : b.kind === 'gas'
            ? '#3a2a05'
            : 'rgba(240,220,170,.95)';
        ctx.fillText(
          K.label,
          cx,
          cy + (b.kind === 'pharmacy' || b.kind === 'police' || b.kind === 'gas' || b.kind === 'garage' ? 14 : 0)
        );
      }
      ctx.globalAlpha = 1;
    }

    // Gas canopy
    for (const b of ws.buildings) {
      if (!b.canopy || !vis(b.canopy.x, b.canopy.y, b.canopy.w, b.canopy.h)) continue;
      const c = b.canopy;
      const under = p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h;
      ctx.globalAlpha = under ? 0.25 : 0.88;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.fillRect(c.x + 6, c.y + 8, c.w, c.h);
      ctx.fillStyle = '#d9a62a';
      ctx.fillRect(c.x, c.y - 8, c.w, c.h);
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(c.x, c.y - 8, c.w, 8);
      ctx.fillRect(c.x, c.y + c.h - 14, c.w, 6);
      ctx.fillStyle = '#3a2a05';
      ctx.font = 'bold 16px Cairo, sans-serif';
      ctx.fillText('محطة بنزين', c.x + c.w / 2, c.y + c.h / 2 - 6);
      ctx.globalAlpha = 1;
    }

    // Doors
    for (const b of ws.buildings) {
      if (!vis(b.x, b.y, b.w, b.h)) continue;
      for (const d of b.doors) {
        if (d.st !== 'open') {
          this.drawDoorX(ctx, d);
          continue;
        }
        if (!d.ex) continue;
        const hz = d.w > d.h;
        const L = hz ? d.w : d.h;
        ctx.fillStyle = 'rgba(255,226,150,.25)';
        ctx.fillRect(d.x, d.y, d.w, d.h);
        ctx.fillStyle = '#e8a33d';
        if (hz) {
          ctx.fillRect(d.x - 3, d.y - 1, 4, d.h + 2);
          ctx.fillRect(d.x + d.w - 1, d.y - 1, 4, d.h + 2);
        } else {
          ctx.fillRect(d.x - 1, d.y - 3, d.w + 2, 4);
          ctx.fillRect(d.x - 1, d.y + d.h - 1, d.w + 2, 4);
        }
        ctx.save();
        ctx.translate(hz ? d.x : d.x + d.w / 2, hz ? d.y + d.h / 2 : d.y);
        ctx.rotate(hz ? -0.95 : 0.62);
        ctx.fillStyle = '#7a4d27';
        ctx.fillRect(0, -2.5, L, 5);
        ctx.fillStyle = '#d9b443';
        ctx.fillRect(L - 8, -1, 3, 2);
        ctx.restore();
      }
    }

    // Trees
    for (const t of ws.trees) {
      if (!vis(t.x - 30, t.y - 30, 60, 60)) continue;
      const near = dist(t.x, t.y, p.x, p.y) < t.r + 18;
      ctx.globalAlpha = near ? 0.45 : 0.95;
      const sw = Math.sin(time * 1.5 + t.x) * 1.5;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath();
      ctx.ellipse(t.x + t.r * 0.4, t.y + t.r * 0.5, t.r, t.r * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4a3320';
      ctx.fillRect(t.x - 3, t.y - 8, 6, 14);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = ['#1f2d19', '#2b4022', '#3d5a2e'][i];
        ctx.beginPath();
        ctx.arc(t.x + sw * i * 0.5, t.y - 10 - i * t.r * 0.28, t.r * (1 - i * 0.2), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Damage numbers
    for (const n of rc.dmgN) {
      ctx.fillStyle = n.col || '#ffd54a';
      ctx.font = 'bold 13px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(n.v), n.x, n.y);
    }

    // Screen-space overlays within this viewport
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const psx = (p.x - camX) * zoom + sx;
    const psy = (p.y - camY) * zoom + sy;

    // Night darkness & lights (flashlight + car headlights!)
    if (dark > 0.02) {
      this.dctx.globalCompositeOperation = 'source-over';
      this.dctx.clearRect(0, 0, vpW, vpH);
      this.dctx.fillStyle = `rgba(4,6,16,${dark * 0.9})`;
      this.dctx.fillRect(0, 0, vpW, vpH);
      this.dctx.globalCompositeOperation = 'destination-out';

      let g = this.dctx.createRadialGradient(psx, psy, 0, psx, psy, 95 * zoom);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      this.dctx.fillStyle = g;
      this.dctx.beginPath();
      this.dctx.arc(psx, psy, 95 * zoom, 0, TAU);
      this.dctx.fill();

      const R = (p.car && p.car.fuel > 0 ? 520 : 380) * zoom;
      const spread = p.car ? 0.52 : 0.42;
      g = this.dctx.createRadialGradient(psx, psy, 10, psx, psy, R);
      g.addColorStop(0, 'rgba(0,0,0,.97)');
      g.addColorStop(0.7, 'rgba(0,0,0,.62)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      this.dctx.fillStyle = g;
      this.dctx.beginPath();
      this.dctx.moveTo(psx, psy);
      this.dctx.arc(psx, psy, R, p.ang - spread, p.ang + spread);
      this.dctx.closePath();
      this.dctx.fill();

      if (p.flash > 0) {
        this.dctx.fillStyle = 'rgba(0,0,0,.8)';
        this.dctx.beginPath();
        this.dctx.arc(psx, psy, 260 * zoom, 0, TAU);
        this.dctx.fill();
      }
      ctx.drawImage(this.dk, 0, 0, vpW, vpH, vpX, vpY, vpW, vpH);
    }

    // Rain
    if (rain) {
      ctx.fillStyle = 'rgba(20,30,50,.18)';
      ctx.fillRect(vpX, vpY, vpW, vpH);
      ctx.strokeStyle = 'rgba(170,200,230,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 90; i++) {
        const rx = vpX + ((i * 97 + time * 380) % vpW);
        const ry = vpY + ((i * 53 + time * 900) % vpH);
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4, ry + 14);
      }
      ctx.stroke();
    }

    // Hurt vignette
    const hv = Math.max(p.hurt > 0 ? p.hurt : 0, p.hp < 30 ? 0.25 + 0.12 * Math.sin(time * 5) : 0, p.held && !p.car ? 0.22 : 0);
    if (hv > 0) {
      const cx = vpX + vpW / 2;
      const cy = vpY + vpH / 2;
      const g = ctx.createRadialGradient(cx, cy, Math.min(vpW, vpH) * 0.3, cx, cy, Math.max(vpW, vpH) * 0.7);
      g.addColorStop(0, 'rgba(160,0,0,0)');
      g.addColorStop(1, `rgba(160,0,0,${Math.min(0.6, hv)})`);
      ctx.fillStyle = g;
      ctx.fillRect(vpX, vpY, vpW, vpH);
    }

    // Touch joysticks (single screen only)
    if (rc.isTouch && !rc.splitScreen && rc.state === 'play' && !rc.bigMap) {
      const drawStick = (s: RenderContext['sticks']['move'], hx: number, hy: number, label: string) => {
        const ox = s.id !== null ? s.ox : hx;
        const oy = s.id !== null ? s.oy : hy;
        ctx.globalAlpha = s.id !== null ? 0.9 : 0.35;
        ctx.strokeStyle = 'rgba(255,255,255,.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ox, oy, rc.SR, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.25)';
        ctx.beginPath();
        ctx.arc(ox + s.dx * rc.SR, oy + s.dy * rc.SR, 24, 0, TAU);
        ctx.fill();
        if (s.id === null) {
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px Cairo, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(label, ox, oy + rc.SR + 14);
        }
        ctx.globalAlpha = 1;
      };
      drawStick(rc.sticks.move, 100, vpH - 92, 'تحرك');
      drawStick(rc.sticks.aim, vpW - 170, vpH - 92, 'صوّب واضرب');
    }

    if (rc.state === 'play' && !rc.bigMap && !rc.portrait) {
      this.drawMinimap(ctx, vpX, vpY, vpW, vpH, MM, rc, p);
      this.drawDirectionalArrows(ctx, vpX, vpY, vpW, vpH, rc, p);
    }

    if (viewportLabel && rc.state === 'play') {
      ctx.fillStyle = 'rgba(14,16,12,.82)';
      ctx.fillRect(vpX + vpW - 92, vpY + 8, 84, 22);
      ctx.strokeStyle = 'rgba(232,163,61,.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(vpX + vpW - 92, vpY + 8, 84, 22);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(viewportLabel, vpX + vpW - 50, vpY + 23);
    }

    ctx.restore();
    return { x: camX, y: camY };
  }

  private drawPlayerSprite(
    ctx: CanvasRenderingContext2D,
    p: Player,
    charCfg: CharacterConfig,
    _time: number
  ): void {
    const w = WEAPONS[p.weapon];
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.ang);
    if (w.type === 'melee' && p.swing > 0) {
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, (w.range || 40) + 6, -(w.arc || 1.2) / 2, (w.arc || 1.2) / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath();
    ctx.arc(2, 2, 15, 0, TAU);
    ctx.fill();
    const step = Math.sin(p.walk) * 3;
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(-4 + step, -9, 7, 5);
    ctx.fillRect(-4 - step, 4, 7, 5);
    ctx.fillStyle = '#4a5a32';
    this.rr(ctx, -15, -9, 8, 18, 3);
    ctx.fill();

    ctx.save();
    if (w.type === 'melee') {
      const s = p.swing > 0 ? (p.swing / 0.2 - 0.5) * (w.arc || 1.2) * 1.3 : 0;
      ctx.rotate(s);
      if (p.weapon === 'fists') {
        ctx.fillStyle = charCfg.skin;
        ctx.beginPath();
        ctx.arc(14, -7, 4.5, 0, TAU);
        ctx.arc(14 + (p.swing > 0 ? 6 : 0), 7, 4.5, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = charCfg.skin;
        ctx.beginPath();
        ctx.arc(12, 8, 4.5, 0, TAU);
        ctx.fill();
        switch (p.weapon) {
          case 'knife':
            ctx.fillStyle = '#3a2a1e';
            ctx.fillRect(12, 6, 8, 4);
            ctx.fillStyle = '#d5dbe0';
            ctx.beginPath();
            ctx.moveTo(20, 5.5);
            ctx.lineTo(36, 7.5);
            ctx.lineTo(20, 10.5);
            ctx.fill();
            break;
          case 'pan':
            ctx.fillStyle = '#2b2b2b';
            ctx.fillRect(12, 6.5, 18, 3);
            ctx.beginPath();
            ctx.arc(38, 8, 10, 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#444';
            ctx.beginPath();
            ctx.arc(38, 8, 7, 0, TAU);
            ctx.fill();
            break;
          case 'bat':
            ctx.fillStyle = '#b98a52';
            ctx.beginPath();
            ctx.moveTo(12, 6.5);
            ctx.lineTo(46, 4);
            ctx.lineTo(46, 12);
            ctx.lineTo(12, 9.5);
            ctx.fill();
            break;
          case 'cleaver':
            ctx.fillStyle = '#3a2a1e';
            ctx.fillRect(12, 6, 9, 4);
            ctx.fillStyle = '#b9c0c6';
            ctx.fillRect(21, 2, 15, 11);
            ctx.fillStyle = '#8a9096';
            ctx.fillRect(21, 2, 15, 2);
            break;
          case 'machete':
            ctx.fillStyle = '#3a2a1e';
            ctx.fillRect(12, 6, 9, 4);
            ctx.fillStyle = '#c4cbd1';
            ctx.beginPath();
            ctx.moveTo(21, 5);
            ctx.lineTo(48, 4);
            ctx.lineTo(50, 11);
            ctx.lineTo(21, 10.5);
            ctx.fill();
            break;
          case 'katana':
            ctx.fillStyle = '#1c1c24';
            ctx.fillRect(12, 6, 11, 4);
            ctx.fillStyle = '#d4af37';
            ctx.fillRect(23, 4, 3, 8);
            ctx.fillStyle = '#e8eef2';
            ctx.beginPath();
            ctx.moveTo(26, 6.5);
            ctx.lineTo(56, 6);
            ctx.lineTo(58, 8);
            ctx.lineTo(26, 9.5);
            ctx.fill();
            break;
          case 'axe':
            ctx.fillStyle = '#7a5530';
            ctx.fillRect(12, 6.5, 34, 3.5);
            ctx.fillStyle = '#aab1b8';
            ctx.beginPath();
            ctx.moveTo(38, 6);
            ctx.lineTo(46, -6);
            ctx.lineTo(50, -4);
            ctx.lineTo(45, 8);
            ctx.fill();
            break;
        }
      }
    } else {
      const L = w.len || 28;
      ctx.fillStyle = charCfg.skin;
      ctx.beginPath();
      ctx.arc(12, 3, 4.5, 0, TAU);
      ctx.arc(p.weapon === 'pistol' ? 17 : 22, 1, 4, 0, TAU);
      ctx.fill();
      if (p.weapon === 'pistol') {
        ctx.fillStyle = '#1d1d1f';
        ctx.fillRect(12, -1.5, 16, 5);
      } else if (p.weapon === 'shotgun') {
        ctx.fillStyle = '#5a3a22';
        ctx.fillRect(4, -2, 12, 6);
        ctx.fillStyle = '#1d1d1f';
        ctx.fillRect(16, -1.5, 22, 4.5);
      } else if (p.weapon === 'smg') {
        ctx.fillStyle = '#26282b';
        ctx.fillRect(8, -2, 22, 5.5);
        ctx.fillStyle = '#111';
        ctx.fillRect(16, 3, 4, 9);
        ctx.fillRect(30, -1, 6, 3);
      } else if (p.weapon === 'sniper') {
        ctx.fillStyle = '#4a3a28';
        ctx.fillRect(2, -2, 14, 6);
        ctx.fillStyle = '#1d1d1f';
        ctx.fillRect(16, -1.5, 34, 4);
        ctx.fillStyle = '#33383d';
        ctx.fillRect(22, -6, 12, 4);
      } else {
        ctx.fillStyle = '#2a2d2a';
        ctx.fillRect(4, -2.5, 36, 5);
        ctx.fillStyle = '#1d1d1f';
        ctx.fillRect(18, 2, 5, 7);
      }
      if (p.flash > 0) {
        ctx.fillStyle = 'rgba(255,190,80,.22)';
        ctx.beginPath();
        ctx.arc(L + 4, 1, 24, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff2a8';
        ctx.beginPath();
        ctx.arc(L + 3, 1, 7 + Math.random() * 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffb02e';
        ctx.beginPath();
        ctx.arc(L + 7, 1, 4, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    if (p.bag) {
      ctx.fillStyle = '#6b4a2a';
      this.rr(ctx, -20, -8, 10, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(-19, -5, 2, 10);
    }
    const bodyCol = p.hurt > 0 ? '#c84a3a' : charCfg.shirt;
    const outStyle = charCfg.outfitStyle || 'tee';
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 14, 0, 0, TAU);
    ctx.fill();

    if (outStyle === 'tactical') {
      ctx.fillStyle = 'rgba(22,28,22,.48)';
      ctx.fillRect(-5, -10, 10, 20);
      ctx.fillStyle = 'rgba(255,255,255,.15)';
      ctx.fillRect(-3, -6, 6, 4);
      ctx.fillRect(-3, 2, 6, 4);
    } else if (outStyle === 'hoodie') {
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath();
      ctx.ellipse(-6, 0, 5.5, 9, 0, 0, TAU);
      ctx.fill();
    } else if (outStyle === 'suit') {
      ctx.fillStyle = '#f8f9fa';
      ctx.beginPath();
      ctx.moveTo(4, -5);
      ctx.lineTo(10, 0);
      ctx.lineTo(4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c92a2a';
      ctx.fillRect(4, -1.2, 5.5, 2.4);
    } else if (outStyle === 'vest') {
      ctx.fillStyle = '#212529';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 11, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = charCfg.skin;
      ctx.fillRect(-2, -13.5, 4, 3);
      ctx.fillRect(-2, 10.5, 4, 3);
    }

    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath();
    ctx.ellipse(-3, 0, 5, 12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = charCfg.skin;
    ctx.beginPath();
    ctx.arc(1, Math.sin(p.walk * 2) * 0.5, 8, 0, TAU);
    ctx.fill();

    const hStyle = charCfg.hairStyle || 'short';
    ctx.fillStyle = charCfg.hair;
    if (hStyle === 'long') {
      ctx.beginPath();
      ctx.arc(-2.5, 0, 8.6, Math.PI * 0.4, Math.PI * 1.6);
      ctx.fill();
      ctx.fillRect(-10, -6.5, 6, 13);
    } else if (hStyle === 'spiky') {
      ctx.beginPath();
      ctx.arc(-1, 0, 7.8, Math.PI * 0.45, Math.PI * 1.55);
      ctx.fill();
      for (const a of [-2.4, -1.9, 1.9, 2.4, 3.14]) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
        ctx.lineTo(Math.cos(a) * 11.5, Math.sin(a) * 11.5);
        ctx.lineTo(Math.cos(a + 0.32) * 7, Math.sin(a + 0.32) * 7);
        ctx.fill();
      }
    } else if (hStyle === 'afro') {
      ctx.beginPath();
      ctx.arc(-1.5, 0, 9.8, Math.PI * 0.35, Math.PI * 1.65);
      ctx.fill();
    } else if (hStyle === 'cap') {
      ctx.fillStyle = '#2b3a4a';
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1b2634';
      ctx.fillRect(4, -6, 6, 12);
    } else {
      ctx.beginPath();
      ctx.arc(-1, 0, 7.8, Math.PI * 0.5, Math.PI * 1.5);
      ctx.fill();
    }

    ctx.fillStyle = '#fff';
    ctx.fillRect(6, -4, 2.5, 2.5);
    ctx.fillRect(6, 2, 2.5, 2.5);
    ctx.fillStyle = '#111';
    ctx.fillRect(7.5, -3.5, 1.2, 1.5);
    ctx.fillRect(7.5, 2.5, 1.2, 1.5);
    if ((p.vest || 0) > 0) {
      ctx.fillStyle = 'rgba(58,68,56,.9)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9.6, 12.6, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.strokeRect(-4, -6, 7, 12);
    }
    if ((p.helmet || 0) > 0) {
      ctx.fillStyle = '#4d5a3d';
      ctx.beginPath();
      ctx.arc(0, Math.sin(p.walk * 2) * 0.5, 8.8, Math.PI * 0.55, Math.PI * 1.45);
      ctx.fill();
    }
    ctx.restore();
    if (p.sleep) {
      ctx.fillStyle = '#cfd8ff';
      ctx.font = 'bold 16px Cairo, sans-serif';
      ctx.textAlign = 'center';
      const zz = (performance.now() / 90) % 14;
      ctx.fillText('Z z z', p.x + 14, p.y - 24 - zz);
    }
  }

  private drawCompoundGround(ctx: CanvasRenderingContext2D, c: GangCamp, _time: number): void {
    const ruin = !c.isPlayerBase && !c.owner && !c.g.some((z) => z.hp > 0);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.fillStyle = ruin ? 'rgba(42,38,32,.6)' : 'rgba(72,60,44,.65)';
    ctx.fillRect(-c.hw, -c.hh, c.hw * 2, c.hh * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-c.hw + 24, -c.hh + 24, c.hw * 2 - 48, c.hh * 2 - 48);

    if (c.prison) {
      const pr = c.prison;
      const rx = pr.x - c.x;
      const ry = pr.y - c.y;
      ctx.fillStyle = '#25282c';
      ctx.fillRect(rx, ry, pr.w, pr.h);
      ctx.strokeStyle = 'rgba(255,255,255,.07)';
      ctx.lineWidth = 1;
      for (let gx = rx + 24; gx < rx + pr.w; gx += 24) {
        ctx.beginPath();
        ctx.moveTo(gx, ry);
        ctx.lineTo(gx, ry + pr.h);
        ctx.stroke();
      }
      for (let gy = ry + 24; gy < ry + pr.h; gy += 24) {
        ctx.beginPath();
        ctx.moveTo(rx, gy);
        ctx.lineTo(rx + pr.w, gy);
        ctx.stroke();
      }
      // Prison cot/mat inside the cell
      ctx.fillStyle = '#5a4d3f';
      ctx.fillRect(rx + 20, ry + 22, 34, 54);
      ctx.fillStyle = '#8b7e6d';
      ctx.fillRect(rx + 22, ry + 24, 30, 14);
    }
    ctx.restore();
  }

  private drawCompoundDetails(ctx: CanvasRenderingContext2D, c: GangCamp, time: number): void {
    const ruin = !c.isPlayerBase && !c.owner && !c.g.some((z) => z.hp > 0);
    const col = ruin ? '#777777' : c.isPlayerBase || c.owner ? '#2ecc71' : c.col || '#d9534f';
    ctx.save();
    ctx.translate(c.x, c.y);

    // 4 Corner Watchtowers
    for (const [tx, ty] of [
      [-c.hw + 28, -c.hh + 28],
      [c.hw - 28, -c.hh + 28],
      [-c.hw + 28, c.hh - 28],
      [c.hw - 28, c.hh - 28],
    ]) {
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(tx - 24, ty - 20, 52, 52);
      ctx.fillStyle = '#4a3824';
      ctx.fillRect(tx - 26, ty - 26, 52, 52);
      ctx.strokeStyle = '#2d2013';
      ctx.lineWidth = 3;
      ctx.strokeRect(tx - 26, ty - 26, 52, 52);
    }

    // Courtyard tents
    for (const t of [
      [-c.hw + 95, -c.hh + 95],
      [c.hw - 95, -c.hh + 95],
      [-c.hw + 95, c.hh - 95],
      [c.hw - 95, c.hh - 95],
    ]) {
      ctx.fillStyle = ruin ? '#444' : this.shade(col, 0.7);
      ctx.beginPath();
      ctx.moveTo(t[0] - 42, t[1] + 28);
      ctx.lineTo(t[0], t[1] - 32);
      ctx.lineTo(t[0] + 42, t[1] + 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(t[0] - 3, t[1] - 4, 6, 32);
    }

    // Campfire & benches near south courtyard
    ctx.fillStyle = '#4a4a4a';
    for (const b2 of [
      [-120, c.hh - 70],
      [120, c.hh - 70],
      [-c.hw + 60, 125],
      [c.hw - 60, -40],
    ]) {
      ctx.beginPath();
      ctx.arc(b2[0], b2[1], 10, 0, TAU);
      ctx.fill();
    }

    // Prison cell iron-bar door & label
    if (c.prison) {
      const pr = c.prison;
      const dx = pr.door.x - c.x;
      const dy = pr.door.y - c.y;
      if (pr.closed) {
        ctx.fillStyle = '#495057';
        ctx.fillRect(dx + 2, dy, pr.door.w - 4, pr.door.h);
        ctx.fillStyle = '#adb5bd';
        for (let by = dy + 4; by < dy + pr.door.h; by += 9) {
          ctx.fillRect(dx + 1, by, pr.door.w - 2, 3);
        }
        ctx.fillStyle = '#f59f00';
        ctx.fillRect(dx - 2, dy + pr.door.h / 2 - 5, 16, 10);
      } else {
        ctx.fillStyle = '#868e96';
        ctx.fillRect(dx + 4, dy - 16, 26, 4);
      }
      const pCount = c.prisoners ? c.prisoners.filter((m) => m.hp > 0).length : 0;
      ctx.fillStyle = '#dee2e6';
      ctx.font = 'bold 12px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `⛓ حبس المخطوفين${pCount > 0 ? ` (${pCount})` : ''}${pr.closed ? ' 🔒' : ''}`,
        pr.x - c.x + pr.w / 2,
        pr.y - c.y - 12
      );
    }

    const fireY = c.hh - 110;
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(0, fireY, 14, 0, TAU);
    ctx.fill();
    if (!ruin) {
      ctx.fillStyle = Math.sin(time * 12) > 0 ? '#ff7a1a' : '#ffb84d';
      ctx.beginPath();
      ctx.arc(0, fireY, 8 + Math.sin(time * 15) * 2, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#5a3a30';
    ctx.fillRect(-34, fireY - 22, 20, 9);
    ctx.fillRect(14, fireY - 22, 20, 9);

    // Flag
    if (!ruin) {
      ctx.fillStyle = '#555';
      ctx.fillRect(-c.hw + 52, -c.hh + 12, 4, 58);
      ctx.fillStyle = col;
      ctx.fillRect(-c.hw + 56, -c.hh + 12, 38, 22);
    }

    const tag = c.isPlayerBase ? '🏠 مقرك' : c.owner ? '🏴 مقرك المحتل' : '☠';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 17px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${tag} ${c.name}`, 0, -c.hh - 18);
    if (c.underAttack && c.underAttack > time) {
      ctx.fillStyle = '#ff6b6b';
      ctx.font = 'bold 14px Cairo, sans-serif';
      ctx.fillText('⚔ اشتباك مع الجيش!', 0, -c.hh - 40);
    }
    ctx.restore();
  }

  private drawClosedGate(ctx: CanvasRenderingContext2D, c: GangCamp): void {
    const gy = c.y + c.hh - 20;
    ctx.fillStyle = '#7b4a22';
    ctx.fillRect(c.x - 90, gy, 180, 20);
    ctx.fillStyle = '#4a2c12';
    ctx.fillRect(c.x - 2, gy, 4, 20);
    ctx.fillStyle = '#c8a84a';
    ctx.fillRect(c.x - 9, gy - 3, 18, 26);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🔒', c.x, gy - 14);
  }

  private drawArmyBaseGround(ctx: CanvasRenderingContext2D, ab: ArmyBase): void {
    ctx.save();
    ctx.translate(ab.x, ab.y);
    ctx.fillStyle = 'rgba(54,62,40,.75)';
    ctx.fillRect(-ab.hw, -ab.hh, ab.hw * 2, ab.hh * 2);
    ctx.strokeStyle = 'rgba(200,220,160,.15)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-ab.hw + 22, -ab.hh + 22, ab.hw * 2 - 44, ab.hh * 2 - 44);
    if (ab.helipad) {
      ctx.strokeStyle = 'rgba(240,220,120,.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 10, 68, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(240,220,120,.45)';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', 0, 12);
    }
    ctx.restore();
  }

  private drawArmyBaseDetails(ctx: CanvasRenderingContext2D, ab: ArmyBase): void {
    ctx.save();
    ctx.translate(ab.x, ab.y);
    for (const t of ab.tents) {
      const tx = t.x - ab.x;
      const ty = t.y - ab.y;
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(tx + 4, ty + 4, t.w, t.h);
      ctx.fillStyle = '#55603f';
      ctx.fillRect(tx, ty, t.w, t.h);
      ctx.fillStyle = '#434c30';
      ctx.fillRect(tx, ty, t.w / 2, t.h);
      ctx.strokeStyle = '#2d331f';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, ty, t.w, t.h);
    }
    ctx.fillStyle = '#d8e8b0';
    ctx.font = 'bold 16px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`🎖 ${ab.name}`, 0, -ab.hh - 18);
    ctx.restore();
  }

  private drawGaragePad(ctx: CanvasRenderingContext2D, pad: Rect, time: number): void {
    ctx.fillStyle = '#595d62';
    ctx.fillRect(pad.x, pad.y, pad.w, pad.h);
    ctx.strokeStyle = `rgba(242,194,48,${0.55 + 0.25 * Math.sin(time * 4)})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(pad.x + 4, pad.y + 4, pad.w - 8, pad.h - 8);
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 13px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🔧 موقف التصليح والتعديل', pad.x + pad.w / 2, pad.y + pad.h / 2 + 4);
  }

  private drawNPCs(
    ctx: CanvasRenderingContext2D,
    vis: (x: number, y: number, w: number, h: number) => boolean,
    rc: RenderContext
  ): void {
    const { npcs, army, player, time } = rc;
    const drawUnit = (q: NPC) => {
      if (q.inside || q.hp <= 0 || !vis(q.x - 30, q.y - 30, 60, 60)) return;
      if (q.tr) {
        ctx.strokeStyle = q.army ? 'rgba(160,240,180,.8)' : q.bandit ? 'rgba(255,130,110,.8)' : 'rgba(255,220,120,.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(q.tr.x, q.tr.y);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath();
      ctx.ellipse(2, 3, 11, 8, 0, 0, TAU);
      ctx.fill();
      ctx.rotate(q.face);
      const w = Math.sin(q.ph) * 4;
      ctx.fillStyle = '#222';
      ctx.fillRect(-5 + w, -9, 9, 5);
      ctx.fillRect(-5 - w, 4, 9, 5);
      ctx.fillStyle = q.army ? '#4b5a34' : q.col;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 12, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.2)';
      ctx.beginPath();
      ctx.ellipse(-3, 0, 4, 10, 0, 0, TAU);
      ctx.fill();
      if (q.gun || q.army) {
        ctx.fillStyle = '#1d1d1f';
        ctx.fillRect(6, 3, 19, 4);
      } else if (q.bandit || q.arm === 'melee') {
        ctx.fillStyle = '#6b4a2a';
        ctx.fillRect(8, 4, 22, 4);
      }
      ctx.fillStyle = '#e0b48a';
      ctx.beginPath();
      ctx.arc(1, 0, 7, 0, TAU);
      ctx.fill();
      if (q.army) {
        ctx.fillStyle = '#384627';
        ctx.beginPath();
        ctx.arc(-1, 0, 8.2, Math.PI * 0.45, Math.PI * 1.55);
        ctx.fill();
      } else {
        ctx.fillStyle = '#2b1d14';
        ctx.beginPath();
        ctx.arc(-1, 0, 6.8, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();
      }
      if (q.bandit) {
        const gCol = q.cp ? q.cp.col : q.gc ? q.gc.col : '#888';
        ctx.fillStyle = '#111';
        ctx.fillRect(3, -5, 5, 10);
        ctx.fillStyle = gCol;
        ctx.fillRect(2, -6, 5, 12);
        ctx.fillRect(-4, -9, 3, 18);
        if (q.boss) {
          ctx.fillStyle = '#d4a52a';
          ctx.fillRect(-3, -8, 3, 16);
        }
      } else if (!q.army) {
        ctx.fillStyle = ['#4a3b2a', '#2f4a3a', '#5a2f2f'][q.look || 0];
        ctx.fillRect(-15, -7, 7, 14);
        if (q.role === 'leader') {
          ctx.fillStyle = '#3d6b4a';
          ctx.fillRect(-3, -8, 4, 16);
        }
      }
      ctx.restore();

      if (q.hp < q.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        ctx.fillRect(q.x - 12, q.y - 20, 24, 3);
        ctx.fillStyle = q.bandit ? '#ff5a4a' : q.army ? '#9fc46a' : '#4caf50';
        ctx.fillRect(q.x - 12, q.y - 20, (24 * Math.max(0, q.hp)) / q.maxHp, 3);
      }
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px Cairo, sans-serif';
      if (q.army && q.squad === 'me') {
        ctx.strokeStyle = '#6fd2ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 15, 0, TAU);
        ctx.stroke();
      } else if (q.army && q.armyPatrol && dist(q.x, q.y, player.x, player.y) < 350) {
        ctx.fillStyle = '#a9e34b';
        ctx.fillText('🎖 دورية جيش', q.x, q.y - 24);
      } else if (q.boss) {
        ctx.fillStyle = '#ffcc4a';
        ctx.fillText(`الزعيم ${q.cp ? q.cp.boss : ''} — ${rc.kE}`, q.x, q.y - 30);
      } else if (q.escapedFrom) {
        ctx.strokeStyle = '#ff922b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 17, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#ffa94d';
        ctx.fillText(`🏃 أسير هارب! — ${rc.kE}`, q.x, q.y - 28);
      } else if (q.prisonTask) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 15, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#ffd43b';
        ctx.fillText(
          q.prisonTask.stage === 'return'
            ? `⛓ أسير راجع بـ ${q.prisonTask.label}`
            : `⛓ أسير يجمع: ${q.prisonTask.label}`,
          q.x,
          q.y - 28
        );
      } else if (q.team || q.mine) {
        ctx.strokeStyle = '#9fc46a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 15, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#9fc46a';
        let label = `${q.mine ? 'عضوك' : 'فريقك'}: ${{ follow: 'يتبع', gather: 'يجمع', guard: 'يحرس', attack: 'يهجم' }[q.cmd]}`;
        if (q.tacticalRole === 'sniper') label += ' [قناص 🎯]';
        else if (q.tacticalRole === 'medic') label += ' [مسعف 🩺]';
        else if (q.tacticalRole === 'guard') label += ' [حارس 🛡]';
        if (q.caretaker) label = '🥣 حارس الأسرى (2+2 يومياً)';
        else if (q.chaseEscapee) label = '🚓 يطارد الأسير الهارب';
        else if (q.trainingTask) {
          label =
            q.trainingTask.stage === 'drill'
              ? `🏋️ يتدرب: ${q.trainingTask.label}`
              : q.trainingTask.stage === 'return'
              ? `🏋️ أتم التدريب وراجع`
              : `🏋️ متجه لتدريب ${q.trainingTask.label}`;
        } else if (q.gatherTask) {
          label =
            q.gatherTask.stage === 'return'
              ? `📦 راجع بـ ${q.gatherTask.label}`
              : `📦 يجمع ${q.gatherTask.label}`;
        }
        ctx.fillText(label, q.x, q.y - 30);
      } else if (q.wantsToJoin) {
        ctx.strokeStyle = '#4dabf7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(q.x, q.y, 16, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#74c0fc';
        ctx.fillText(`🙋 يطلب الانضمام للعصابة — ${rc.kE}`, q.x, q.y - 28);
      } else if (q.bandit && q.mode === 'threat') {
        ctx.fillStyle = '#ff5a4a';
        ctx.fillText('سلّم أغراضك!', q.x, q.y - 30);
      } else if (q.bandit && dist(q.x, q.y, player.x, player.y) < 250) {
        const g = q.cp || q.gc;
        if (g) {
          ctx.fillStyle = g.col;
          ctx.fillText(q.run ? `🚓 دورية ${g.name}` : g.name, q.x, q.y - 24);
        }
      } else if (q.prisonerCamp) {
        ctx.fillStyle = '#ffd43b';
        ctx.fillText(`⛓ أسير — ${rc.kE}`, q.x, q.y - 26);
      } else if (!q.bandit && !q.army && dist(q.x, q.y, player.x, player.y) < 160) {
        ctx.fillStyle = q.role === 'leader' ? '#8fd3a0' : '#fff';
        ctx.fillText(q.role === 'leader' ? `قائد — ${rc.kE} للمهمة` : `ناجي — ${rc.kE} للكلام`, q.x, q.y - 26);
      }
    };

    for (const q of npcs) {
      if (!q.army) drawUnit(q);
    }
    for (const q of army) {
      drawUnit(q);
    }
  }

  private drawCar(ctx: CanvasRenderingContext2D, c: Car, cx: number, cy: number, ang: number, time: number): void {
    const def = CAR_TYPES[c.type] || CAR_TYPES.sedan;
    const halfW = def.w / 2;
    const halfH = def.h / 2;
    const cr = clamp(1 - c.hp / c.maxHp, 0, 1);
    const fl = halfW - cr * 9;
    const len = fl + halfW;
    const dead = !!c.dead;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    this.rr(ctx, -halfW + 4, -halfH + 5, len, def.h, 8);
    ctx.fill();

    // Body
    ctx.fillStyle = dead ? '#1d1b1a' : c.color;
    this.rr(ctx, -halfW, -halfH, len, def.h, 8);
    ctx.fill();

    if (!dead) {
      // Racing stripes for sports car
      if (c.type === 'sports') {
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.fillRect(-halfW + 4, -4, len - 8, 3);
        ctx.fillRect(-halfW + 4, 2, len - 8, 3);
      }

      // Highlight
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      this.rr(ctx, -halfW + 3, -halfH + 2, len - 6, 12, 5);
      ctx.fill();

      // Armor plating visual if upgraded
      if (c.upg.armor > 0) {
        ctx.strokeStyle = '#adb5bd';
        ctx.lineWidth = 1.5 + c.upg.armor * 0.6;
        this.rr(ctx, -halfW, -halfH, len, def.h, 8);
        ctx.stroke();
      }

      if (cr > 0) {
        ctx.fillStyle = `rgba(20,10,0,${(cr * 0.45).toFixed(2)})`;
        this.rr(ctx, -halfW, -halfH, len, def.h, 8);
        ctx.fill();
      }

      const wx = 8 - cr * 4;
      if (c.type === 'pickup') {
        // Truck bed
        ctx.fillStyle = '#252629';
        ctx.fillRect(-halfW + 4, -halfH + 4, 34, def.h - 8);
        ctx.fillStyle = 'rgba(20,30,40,.88)';
        ctx.fillRect(wx, -halfH + 4, 11, def.h - 8);
        ctx.fillStyle = c.color;
        ctx.fillRect(-8, -halfH + 4, 18, def.h - 8);
      } else if (c.type === 'van' || c.type === 'ambulance') {
        ctx.fillStyle = 'rgba(20,30,40,.88)';
        ctx.fillRect(halfW - 22, -halfH + 4, 11, def.h - 8);
        ctx.fillStyle = c.color;
        ctx.fillRect(-halfW + 5, -halfH + 4, def.w - 28, def.h - 8);
        if (c.type === 'ambulance') {
          ctx.fillStyle = '#c92a2a';
          ctx.fillRect(-halfW + 4, -3, def.w - 28, 6);
          ctx.fillRect(-16, -9, 6, 18);
          ctx.fillRect(-22, -3, 18, 6);
        }
      } else {
        ctx.fillStyle = 'rgba(20,30,40,.88)';
        ctx.fillRect(wx, -halfH + 4, 12, def.h - 8);
        ctx.fillRect(-halfW + 14, -halfH + 4, 10, def.h - 8);
        ctx.fillStyle = c.color;
        ctx.fillRect(-16, -halfH + 4, 24, def.h - 8);
        ctx.fillStyle = 'rgba(255,255,255,.1)';
        ctx.fillRect(-16, -halfH + 4, 24, 8);
      }

      // Police lightbar
      if (c.type === 'police') {
        const sOn = c.siren || c.alarm > 0;
        const flash = Math.sin(time * 18) > 0;
        ctx.fillStyle = sOn && flash ? '#ff3b30' : '#8b1e1a';
        ctx.fillRect(-4, -12, 6, 11);
        ctx.fillStyle = sOn && !flash ? '#38bdf8' : '#1e4a7a';
        ctx.fillRect(-4, 1, 6, 11);
      }

      // Military hatch
      if (c.type === 'military') {
        ctx.fillStyle = '#38422b';
        ctx.beginPath();
        ctx.arc(-6, 0, 10, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#252c1b';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Windshield cracks
      if (c.gl < GLASS * 0.7) {
        ctx.strokeStyle = 'rgba(225,242,255,.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        const n = c.gl <= 0 ? 7 : c.gl < GLASS * 0.35 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const yy = -14 + i * (28 / Math.max(1, n - 1));
          ctx.moveTo(wx + 6, 0);
          ctx.lineTo(wx + (i % 2 ? 0 : 12), yy);
        }
        ctx.stroke();
      }
      if (c.gl <= 0) {
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fillRect(wx + 2, -6, 8, 12);
      }

      // Dents
      for (const d of c.dn) {
        const dx = Math.min(d.x, fl - 5);
        ctx.fillStyle = 'rgba(0,0,0,.32)';
        ctx.beginPath();
        ctx.ellipse(dx, d.y, d.r, d.r * 0.6, d.a, 0, TAU);
        ctx.fill();
      }

      // Headlights & taillights
      ctx.fillStyle = cr > 0.45 ? '#5a5a5a' : '#fff7c0';
      ctx.fillRect(fl - 3, -halfH + 3, 4, 8);
      ctx.fillRect(fl - 3, halfH - 11, 4, 8);
      ctx.fillStyle = '#c33';
      ctx.fillRect(-halfW - 1, -halfH + 3, 3, 8);
      ctx.fillRect(-halfW - 1, halfH - 11, 3, 8);

      if (c.alarm > 0 && Math.sin(time * 14) > 0) {
        ctx.fillStyle = 'rgba(255,60,40,.5)';
        this.rr(ctx, -halfW, -halfH, len, def.h, 8);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#050505';
      ctx.fillRect(-26, -17, 52, 34);
      ctx.fillStyle = `rgba(255,120,30,${(0.25 + 0.2 * Math.sin(time * 9)).toFixed(2)})`;
      ctx.fillRect(-30, -20, 60, 40);
    }
    ctx.restore();
  }

  private drawContainer(ctx: CanvasRenderingContext2D, c: Container, time: number): void {
    const { x, y, w, h } = c;
    switch (c.kind) {
      case 'fridge':
        ctx.fillStyle = '#d7dbda';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#9aa';
        ctx.fillRect(x + w * 0.62, y, 2, h);
        ctx.fillRect(x + 4, y + h / 2 - 1, 6, 2);
        break;
      case 'cabinet':
        ctx.fillStyle = '#5c3f28';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#8a6a4a';
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
        ctx.fillStyle = '#d9c08a';
        ctx.fillRect(x + w / 2 - 5, y + h / 2 - 1, 3, 3);
        ctx.fillRect(x + w / 2 + 2, y + h / 2 - 1, 3, 3);
        break;
      case 'crate':
        ctx.fillStyle = '#8f6a3c';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#5a4022';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y + h);
        ctx.moveTo(x + w, y);
        ctx.lineTo(x, y + h);
        ctx.stroke();
        break;
      case 'shelf': {
        ctx.fillStyle = '#3d3f44';
        ctx.fillRect(x, y, w, h);
        const cols = ['#c94f3d', '#e8a33d', '#4aa3df', '#6fae5a', '#d9d2c2'];
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = cols[(i + Math.floor(x)) % 5];
          ctx.fillRect(x + 3 + i * 10, y + 3, 8, h - 6);
        }
        break;
      }
      case 'medcab':
        ctx.fillStyle = '#eef1f0';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#2e9a5a';
        ctx.fillRect(x + w / 2 - 2, y + 4, 4, h - 8);
        ctx.fillRect(x + w / 2 - 7, y + h / 2 - 2, 14, 4);
        break;
      case 'wardrobe':
        ctx.fillStyle = '#6a4a30';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#8a6440';
        ctx.fillRect(x + 2, y + 2, w / 2 - 3, h - 4);
        ctx.fillRect(x + w / 2 + 1, y + 2, w / 2 - 3, h - 4);
        ctx.fillStyle = '#d9b443';
        ctx.fillRect(x + w / 2 - 4, y + h / 2 - 1, 2, 3);
        ctx.fillRect(x + w / 2 + 2, y + h / 2 - 1, 2, 3);
        break;
      case 'crop':
        ctx.fillStyle = '#5a4228';
        ctx.fillRect(x, y, w, h);
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = ['#5fae3f', '#7fc24a'][i % 2];
          ctx.beginPath();
          ctx.arc(x + 7 + i * 10, y + h / 2 + Math.sin(time * 2 + i) * 1.5, 6, 0, TAU);
          ctx.fill();
        }
        break;
      case 'locker':
        ctx.fillStyle = '#4f5a6b';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#2d3440';
        ctx.fillRect(x + w / 2 - 1, y, 2, h);
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(x + 3, y + 4 + i * 4, w / 2 - 6, 1.5);
          ctx.fillRect(x + w / 2 + 3, y + 4 + i * 4, w / 2 - 6, 1.5);
        }
        break;
    }
  }

  private drawDoorX(ctx: CanvasRenderingContext2D, d: Door): void {
    if (d.st === 'broken') {
      ctx.fillStyle = 'rgba(50,34,18,.55)';
      ctx.fillRect(d.x, d.y, d.w, d.h);
      return;
    }
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(d.x + 5, d.y + 5, d.w, d.h);
    ctx.fillStyle = '#3d2410';
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.fillStyle = d.wl ? '#7a4d27' : '#4f7a3a';
    ctx.fillRect(d.x, d.y - 7, d.w, d.h);
    ctx.strokeStyle = '#2a1808';
    ctx.lineWidth = 2;
    ctx.strokeRect(d.x + 1, d.y - 6, d.w - 2, d.h - 2);
    const cx = d.x + d.w / 2;
    const cy = d.y - 7 + d.h / 2;
    ctx.fillStyle = '#d9b443';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, TAU);
    ctx.fill();
  }

  private drawWin(ctx: CanvasRenderingContext2D, o: WindowObj): void {
    const x = o.x;
    const y = o.y - 9;
    ctx.fillStyle = '#1b1613';
    ctx.fillRect(o.x, o.y + o.h - 9, o.w, 9);
    if (o.st === 'glass') {
      ctx.fillStyle = 'rgba(150,205,225,.6)';
      ctx.fillRect(x, y, o.w, o.h);
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.beginPath();
      ctx.moveTo(x + 3, y + o.h);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x + 18, y);
      ctx.lineTo(x + 9, y + o.h);
      ctx.fill();
      ctx.strokeStyle = '#d9d2c2';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, o.w, o.h);
    } else {
      ctx.fillStyle = '#2a2420';
      ctx.fillRect(x, y, o.w, o.h);
      if (o.st === 'broken') {
        ctx.strokeStyle = '#bfe6f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const q = o.w > o.h ? x + 4 + (i * (o.w - 8)) / 4 : x + o.w / 2;
          const r = o.w > o.h ? y + o.h : y + 4 + (i * (o.h - 8)) / 4;
          ctx.moveTo(q, r);
          ctx.lineTo(q + 3, r - 6);
          ctx.lineTo(q - 2, r - 9);
        }
        ctx.stroke();
      }
    }
  }

  private drawTV(ctx: CanvasRenderingContext2D, t: TVObj, time: number): void {
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(t.x - 2, t.y - 2, t.w + 4, t.h + 4);
    if (t.ch) {
      ctx.fillStyle = `hsl(${t.ch * 80 + Math.sin(time * 9) * 10},55%,${42 + Math.random() * 10}%)`;
      ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.fillStyle = 'rgba(180,200,255,.12)';
      ctx.beginPath();
      ctx.arc(t.x + t.w / 2, t.y + t.h / 2, 46, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = '#1d2226';
      ctx.fillRect(t.x, t.y, t.w, t.h);
    }
  }

  private kFloor(ctx: CanvasRenderingContext2D, b: Building): void {
    const r = b.rA;
    if (!r) return;
    const x0 = r.x + 14;
    const y0 = r.y + 14;
    const x1 = r.x + r.w - 14;
    const y1 = r.y + r.h - 14;
    ctx.fillStyle = '#c9cdc8';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = '#9aa39c';
    for (let i = 0, xx = x0; xx < x1; xx += 16, i++) {
      for (let j = 0, yy = y0; yy < y1; yy += 16, j++) {
        if ((i + j) & 1) ctx.fillRect(xx, yy, Math.min(16, x1 - xx), Math.min(16, y1 - yy));
      }
    }
  }

  private drawStairs(ctx: CanvasRenderingContext2D, s: Rect): void {
    ctx.fillStyle = '#4a3a2a';
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.strokeStyle = '#2a1f14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = s.y + 8; y < s.y + s.h; y += 8) {
      ctx.moveTo(s.x, y);
      ctx.lineTo(s.x + s.w, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#8a6a40';
    ctx.fillRect(s.x, s.y, 4, s.h);
  }

  private drawField(ctx: CanvasRenderingContext2D, f: Rect): void {
    ctx.fillStyle = '#5c4630';
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = f.y + 8; y < f.y + f.h; y += 14) {
      ctx.moveTo(f.x, y);
      ctx.lineTo(f.x + f.w, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#7a5a38';
    ctx.lineWidth = 3;
    ctx.strokeRect(f.x, f.y, f.w, f.h);
  }

  private drawSlab(ctx: CanvasRenderingContext2D, c: Rect): void {
    ctx.fillStyle = '#74777a';
    ctx.fillRect(c.x, c.y, c.w, c.h);
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = c.x + 32; x < c.x + c.w; x += 32) {
      ctx.moveTo(x, c.y);
      ctx.lineTo(x, c.y + c.h);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(222,190,90,.55)';
    ctx.fillRect(c.x, c.y + c.h - 6, c.w, 3);
  }

  private drawPump(ctx: CanvasRenderingContext2D, s: Pump): void {
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.fillRect(s.x + 4, s.y + 4, s.w, s.h);
    ctx.fillStyle = '#4a4d50';
    ctx.fillRect(s.x - 6, s.y + s.h - 4, s.w + 12, 8);
    ctx.save();
    ctx.translate(0, -5);
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = '#e9e9e4';
    ctx.fillRect(s.x + 3, s.y + 4, s.w - 6, 13);
    ctx.fillStyle = s.f > 0 ? '#3ddc84' : '#d64541';
    ctx.fillRect(s.x + 5, s.y + 6, s.w - 10, 6);
    ctx.fillStyle = '#222';
    ctx.fillRect(s.x + s.w - 5, s.y + 22, 3, 18);
    ctx.fillStyle = '#f2c230';
    ctx.fillRect(s.x + 3, s.y + s.h - 9, s.w - 6, 3);
    ctx.restore();
  }

  private drawFurn(ctx: CanvasRenderingContext2D, f: Furniture): void {
    const { x, y, w, h } = f;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.fillRect(x + 4, y + 4, w, h);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fillRect(x, y + h - 2, w, 6);
    ctx.save();
    ctx.translate(0, -5);
    switch (f.t) {
      case 'bed':
        ctx.fillStyle = '#5b3f2a';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#d8dde6';
        ctx.fillRect(x + 2, y + 14, w - 4, h - 16);
        ctx.fillStyle = '#4a6a9a';
        ctx.fillRect(x + 2, y + 30, w - 4, h - 32);
        ctx.fillStyle = '#f3f3f3';
        ctx.fillRect(x + 5, y + 3, w - 10, 11);
        break;
      case 'sofa':
        ctx.fillStyle = '#6a3a44';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#8a5560';
        ctx.fillRect(x + 3, y + 3, w - 6, h - 9);
        ctx.fillStyle = '#512a33';
        ctx.fillRect(x, y + h - 6, w, 6);
        break;
      case 'table':
        ctx.fillStyle = '#7a5430';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#9a6e40';
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
        break;
      case 'ktable':
        ctx.fillStyle = '#8a6a40';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#e8e0cc';
        ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
        ctx.fillStyle = '#b84a3a';
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 5, 0, TAU);
        ctx.fill();
        break;
      case 'stove':
        ctx.fillStyle = '#2b2b2e';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#555';
        for (const [a, q] of [
          [0.28, 0.3],
          [0.72, 0.3],
          [0.28, 0.72],
          [0.72, 0.72],
        ]) {
          ctx.beginPath();
          ctx.arc(x + w * a, y + h * q, 3.5, 0, TAU);
          ctx.fill();
        }
        break;
      case 'counter':
        ctx.fillStyle = '#d6d2c6';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#8aa0b0';
        ctx.fillRect(x + w * 0.55, y + 3, w * 0.28, h - 6);
        break;
      case 'workbench':
        ctx.fillStyle = '#6a482c';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#9b7b56';
        ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
        ctx.fillStyle = '#adb5bd';
        ctx.fillRect(x + 10, y + 6, 14, 4);
        ctx.fillStyle = '#e03131';
        ctx.fillRect(x + w - 22, y + 4, 14, 10);
        break;
      case 'tires':
        ctx.fillStyle = '#1f2022';
        ctx.beginPath();
        ctx.arc(x + 10, y + 10, 8, 0, TAU);
        ctx.arc(x + 22, y + 14, 8, 0, TAU);
        ctx.arc(x + 12, y + 22, 8, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#495057';
        ctx.beginPath();
        ctx.arc(x + 12, y + 22, 3, 0, TAU);
        ctx.fill();
        break;
    }
    ctx.restore();
  }

  private drawUp(ctx: CanvasRenderingContext2D, b: Building, p: Player, time: number): void {
    const x0 = b.x + 14;
    const y0 = b.y + 14;
    ctx.fillStyle = '#4a3d50';
    ctx.fillRect(x0, y0, b.w - 28, b.h - 28);
    ctx.strokeStyle = 'rgba(0,0,0,.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = y0 + 16; y < b.y + b.h - 14; y += 16) {
      ctx.moveTo(x0, y);
      ctx.lineTo(b.x + b.w - 14, y);
    }
    ctx.stroke();
    if (b.st) this.drawStairs(ctx, b.st);
    for (const f of b.fn2) this.drawFurn(ctx, f);
    for (const c of b.cs2) {
      ctx.globalAlpha = c.searched ? 0.4 : 1;
      ctx.save();
      ctx.translate(0, -5);
      this.drawContainer(ctx, c, time);
      ctx.restore();
      ctx.globalAlpha = 1;
      if (!c.searched && rectDist(p.x, p.y, c) < 120) {
        ctx.strokeStyle = `rgba(232,163,61,${0.5 + 0.4 * Math.sin(time * 5)})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(c.x - 3, c.y - 3, c.w + 6, c.h + 6);
      }
    }
  }

  private drawMinimap(
    ctx: CanvasRenderingContext2D,
    vpX: number,
    vpY: number,
    _vpW: number,
    _vpH: number,
    MM: number,
    rc: RenderContext,
    p: Player
  ): void {
    const { ws, base, army, aKnown, aRole, bm } = rc;
    const s = MM / 2400;
    const ox = vpX + 8;
    const oy = vpY + 8;
    ctx.fillStyle = 'rgba(12,12,10,.82)';
    ctx.fillRect(ox, oy, MM, MM);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, MM, MM);
    ctx.clip();

    for (const b of ws.buildings) {
      if (Math.abs(b.x - p.x) > 1300 || Math.abs(b.y - p.y) > 1300) continue;
      const done = b.cs.every((c) => c.searched);
      ctx.fillStyle = done && b.kind !== 'garage' ? '#4b4b48' : BKIND[b.kind].mm;
      ctx.fillRect(
        ox + MM / 2 + (b.x - p.x) * s,
        oy + MM / 2 + (b.y - p.y) * s,
        Math.max(2.5, b.w * s),
        Math.max(2.5, b.h * s)
      );
    }

    for (const c of ws.carsA) {
      if (p.keys[c.id]) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(ox + MM / 2 + (c.cx - p.x) * s - 1.5, oy + MM / 2 + (c.cy - p.y) * s - 1.5, 3, 3);
      }
    }

    const mmDot = (x: number, y: number, col: string, sq: boolean) => {
      const mx = clamp(ox + MM / 2 + (x - p.x) * s, ox + 5, ox + MM - 5);
      const my = clamp(oy + MM / 2 + (y - p.y) * s, oy + 5, oy + MM - 5);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      if (sq) {
        ctx.fillRect(mx - 4, my - 4, 8, 8);
        ctx.strokeRect(mx - 4, my - 4, 8, 8);
      } else {
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    };

    for (const c of ws.camps) {
      mmDot(c.x, c.y, c.owner ? '#2ecc71' : c.col || '#ff3b30', true);
    }
    if (base) mmDot(base.x, base.y, '#6fd28a', true);
    for (const rb of rc.remoteBases) {
      mmDot(rb.x, rb.y, rb.col || '#38bdf8', true);
    }
    for (const ab of ws.armyBases) {
      mmDot(ab.x, ab.y, '#8fbf5a', true);
    }
    if (bm && bm.cur && bm.cur.t === 'go' && !bm.cur.got && bm.cur.x !== undefined && bm.cur.y !== undefined) {
      mmDot(bm.cur.x, bm.cur.y, '#ffcc4a', true);
    }
    if (aKnown || aRole) {
      for (const q of army) {
        if (q.hp > 0 && Math.abs(q.x - p.x) < 1200 && Math.abs(q.y - p.y) < 1200) {
          mmDot(q.x, q.y, '#b8e07a', false);
        }
      }
    }
    for (const q of rc.npcs) {
      if (q.hp > 0 && q.escapedFrom) {
        mmDot(q.x, q.y, '#ff922b', true);
      }
    }
    for (const rp of rc.remotePlayers) {
      const isMate = Boolean(rc.localTeamId && rp.teamId && rp.teamId === rc.localTeamId);
      if (isMate && rp.basePos) {
        mmDot(rp.basePos.x, rp.basePos.y, '#2ecc71', true);
      }
      mmDot(rp.x, rp.y, rp.kidnappedBy ? '#fb923c' : isMate ? '#2ecc71' : rp.isBoss ? '#fbbf24' : '#38bdf8', false);
    }
    if (rc.splitScreen && rc.player2) {
      const partner = p === rc.player ? rc.player2 : rc.player;
      mmDot(partner.x, partner.y, '#fb923c', false);
    }

    ctx.fillStyle = '#ff5a4a';
    ctx.beginPath();
    ctx.arc(ox + MM / 2, oy + MM / 2, 3.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ox + MM / 2, oy + MM / 2);
    ctx.lineTo(ox + MM / 2 + Math.cos(p.ang) * 9, oy + MM / 2 + Math.sin(p.ang) * 9);
    ctx.stroke();

    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.strokeRect(ox + 0.5, oy + 0.5, MM - 1, MM - 1);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⤢', ox + MM - 9, oy + 12);
  }

  private drawDirectionalArrows(
    ctx: CanvasRenderingContext2D,
    vpX: number,
    vpY: number,
    vpW: number,
    vpH: number,
    rc: RenderContext,
    p: Player
  ): void {
    const { ws, capd, base, aRole, npcs } = rc;
    const targets: Array<[number, number, string, string]> = [];

    const tg = capd
      ? capd.c
      : ws.camps.slice().sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
    if (tg) targets.push([tg.x, tg.y, `مقر ${tg.name}`, tg.col || '#ff3b30']);
    if (p.gang && p.gang !== tg) targets.push([p.gang.x, p.gang.y, '🏴 مقر عصابتك', p.gang.col || '#ff9f43']);
    if (base) targets.push([base.x, base.y, '🏠 مقرك', '#6fd28a']);
    if (aRole && ws.armyBases.length) {
      const mainB = ws.armyBases[0];
      targets.push([mainB.x, mainB.y, '🎖 قاعدة الجيش', '#8fbf5a']);
    }
    for (const esc of npcs) {
      if (esc.hp > 0 && esc.escapedFrom) {
        targets.push([esc.x, esc.y, '🏃 أسير هارب', '#ff922b']);
      }
    }

    targets.forEach((t, idx) => {
      const d = dist(t[0], t[1], p.x, p.y);
      if (d < 400) return;
      const a = Math.atan2(t[1] - p.y, t[0] - p.x);
      const r = Math.min(vpW, vpH) / 2 - 64 - idx * 34;
      const ax = vpX + vpW / 2 + Math.cos(a) * r;
      const ay = vpY + vpH / 2 + Math.sin(a) * r;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a);
      ctx.fillStyle = t[3];
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(-a);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${t[2]} ${Math.round(d / 100) * 100}م`, 0, 24);
      ctx.restore();
    });
  }

  private drawBigMap(ctx: CanvasRenderingContext2D, W: number, H: number, rc: RenderContext): void {
    const { ws, player: p, base, army, aKnown, aRole } = rc;
    ctx.fillStyle = 'rgba(6,8,6,.94)';
    ctx.fillRect(0, 0, W, H);
    const S = Math.min(W, H) - 36;
    const mx = (W - S) / 2;
    const my = (H - S) / 2;
    const k = S / WORLD;

    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, S, S);
    ctx.clip();
    ctx.fillStyle = '#232a1f';
    ctx.fillRect(mx, my, S, S);

    // Ocean band on big map
    ctx.fillStyle = '#1b4965';
    ctx.fillRect(mx, my + SEAY * k, S, (WORLD - SEAY) * k);

    ctx.fillStyle = '#3a3c3f';
    for (let i = 0; i <= N; i++) {
      ctx.fillRect(mx + (i * CELL - ROAD / 2) * k, my, ROAD * k, S);
      ctx.fillRect(mx, my + (i * CELL - ROAD / 2) * k, S, ROAD * k);
    }

    for (const b of ws.buildings) {
      const done = b.cs.every((c) => c.searched);
      ctx.fillStyle = done && b.kind !== 'garage' ? '#555552' : BKIND[b.kind].mm;
      ctx.fillRect(mx + b.x * k, my + b.y * k, Math.max(3, b.w * k), Math.max(3, b.h * k));
      if (b.canopy) {
        ctx.fillStyle = '#c0392b';
        ctx.fillRect(mx + b.canopy.x * k, my + b.canopy.y * k, Math.max(3, b.canopy.w * k), Math.max(2, b.canopy.h * k * 0.6));
      }
    }

    for (const c of ws.carsA) {
      if (p.keys[c.id]) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(mx + c.cx * k - 3, my + c.cy * k - 2, 6, 4);
      }
    }

    for (const c of ws.camps) {
      const al = c.owner || c.g.some((z) => z.hp > 0);
      ctx.fillStyle = c.owner ? '#2ecc71' : al ? c.col || '#d9534f' : '#777';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(mx + c.x * k - 5, my + c.y * k - 5, 10, 10);
      ctx.strokeRect(mx + c.x * k - 5, my + c.y * k - 5, 10, 10);
    }

    if (base) {
      ctx.fillStyle = '#6fd28a';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(mx + base.x * k - 6, my + base.y * k - 6, 12, 12);
      ctx.strokeRect(mx + base.x * k - 6, my + base.y * k - 6, 12, 12);
    }

    for (const rb of rc.remoteBases) {
      ctx.fillStyle = rb.col || '#38bdf8';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(mx + rb.x * k - 5, my + rb.y * k - 5, 10, 10);
      ctx.strokeRect(mx + rb.x * k - 5, my + rb.y * k - 5, 10, 10);
    }

    for (const ab of ws.armyBases) {
      const sz = ab.isMain ? 16 : 11;
      ctx.fillStyle = '#8fbf5a';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.fillRect(mx + ab.x * k - sz / 2, my + ab.y * k - sz / 2, sz, sz);
      ctx.strokeRect(mx + ab.x * k - sz / 2, my + ab.y * k - sz / 2, sz, sz);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ab.isMain ? '🎖 قاعدة كبرى (50)' : '🎖 قاعدة', mx + ab.x * k, my + ab.y * k + (ab.y < WORLD / 2 ? 18 : -12));
    }

    if (aKnown || aRole) {
      ctx.fillStyle = '#b8e07a';
      ctx.strokeStyle = '#223';
      ctx.lineWidth = 1;
      for (const q of army) {
        if (q.hp > 0) {
          ctx.beginPath();
          ctx.arc(mx + q.x * k, my + q.y * k, 3, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    for (const q of rc.npcs) {
      if (q.hp > 0 && q.escapedFrom) {
        const ex = mx + q.x * k;
        const ey = my + q.y * k;
        ctx.fillStyle = '#ff922b';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, 5.5, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffd8a8';
        ctx.font = 'bold 11px Cairo, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🏃 أسير هارب', ex, ey - 10);
      }
    }

    for (const rp of rc.remotePlayers) {
      const isMate = Boolean(rc.localTeamId && rp.teamId && rp.teamId === rc.localTeamId);
      if (isMate && rp.basePos) {
        const bx = mx + rp.basePos.x * k;
        const by = my + rp.basePos.y * k;
        ctx.fillStyle = '#2ecc71';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.fillRect(bx - 5, by - 5, 10, 10);
        ctx.strokeRect(bx - 5, by - 5, 10, 10);
      }
      const rx = mx + rp.x * k;
      const ry = my + rp.y * k;
      ctx.fillStyle = rp.kidnappedBy ? '#fb923c' : isMate ? '#2ecc71' : rp.isBoss ? '#fbbf24' : '#38bdf8';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = rp.kidnappedBy ? '#fdba74' : isMate ? '#86efac' : rp.isBoss ? '#fde68a' : '#bae6fd';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${rp.kidnappedBy ? '⛓ ' : ''}${rp.isBoss ? '👑 ' : ''}${rp.name}`, rx, ry - 8);
    }

    if (rc.splitScreen && rc.player2) {
      const p2x = mx + rc.player2.x * k;
      const p2y = my + rc.player2.y * k;
      ctx.fillStyle = '#fb923c';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p2x, p2y, 5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fed7aa';
      ctx.font = 'bold 11px Cairo, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ل2', p2x, p2y - 9);
    }

    const px = mx + p.x * k;
    const py = my + p.y * k;
    ctx.fillStyle = '#ff5a4a';
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(p.ang) * 14, py + Math.sin(p.ang) * 14);
    ctx.stroke();

    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx, my, S, S);

    ctx.font = 'bold 14px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText('الخريطة — اضغط أي مكان للإغلاق', W / 2, Math.max(16, my - 4));

    if (mx >= 126) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 13px Cairo, sans-serif';
      const L: Array<[string, string]> = [
        ['بيت', 'house'],
        ['سوبرماركت', 'market'],
        ['صيدلية', 'pharmacy'],
        ['مخزن', 'warehouse'],
        ['شرطة', 'police'],
        ['مزرعة', 'farm'],
        ['محطة بنزين', 'gas'],
        ['كراج سيارات', 'garage'],
      ];
      let yy = Math.max(30, my + 18);
      for (const [n, kd] of L) {
        ctx.fillStyle = BKIND[kd as keyof typeof BKIND].mm;
        ctx.fillRect(10, yy - 8, 14, 14);
        ctx.fillStyle = '#ece6d8';
        ctx.fillText(n, 30, yy);
        yy += 22;
      }
      ctx.fillStyle = '#8fbf5a';
      ctx.fillRect(10, yy - 8, 14, 14);
      ctx.fillStyle = '#ece6d8';
      ctx.fillText('قاعدة جيش', 30, yy);
      yy += 22;
      ctx.fillStyle = '#d9534f';
      ctx.fillRect(10, yy - 8, 14, 14);
      ctx.fillStyle = '#ece6d8';
      ctx.fillText('مقر عصابة', 30, yy);
      yy += 22;
      ctx.fillStyle = '#6fd28a';
      ctx.fillRect(10, yy - 8, 14, 14);
      ctx.fillStyle = '#ece6d8';
      ctx.fillText('مقرك', 30, yy);
      yy += 22;
      ctx.fillStyle = '#ff5a4a';
      ctx.beginPath();
      ctx.arc(17, yy - 1, 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ece6d8';
      ctx.fillText('أنت', 30, yy);
    }
    ctx.textAlign = 'center';
  }

  private drawRemoteAvatar(ctx: CanvasRenderingContext2D, rp: RemotePlayer, isMate = false): void {
    const cfg = rp.charCfg;
    const w = WEAPONS[rp.weapon] || WEAPONS.fists;
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(rp.ang);

    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath();
    ctx.arc(2, 2, 15, 0, TAU);
    ctx.fill();

    const step = Math.sin(rp.walk) * 3;
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(-4 + step, -9, 7, 5);
    ctx.fillRect(-4 - step, 4, 7, 5);

    ctx.save();
    if (w.type === 'gun') {
      ctx.fillStyle = cfg.skin;
      ctx.beginPath();
      ctx.arc(12, 3, 4.2, 0, TAU);
      ctx.arc(18, 1, 3.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1d1d1f';
      ctx.fillRect(10, -2, rp.weapon === 'pistol' ? 16 : 30, 4.5);
    } else {
      ctx.fillStyle = cfg.skin;
      ctx.beginPath();
      ctx.arc(13, 7, 4, 0, TAU);
      ctx.fill();
      if (rp.weapon !== 'fists') {
        ctx.fillStyle = '#c4cbd1';
        ctx.fillRect(14, 5, 24, 4);
      }
    }
    ctx.restore();

    ctx.fillStyle = cfg.shirt;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 14, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = cfg.skin;
    ctx.beginPath();
    ctx.arc(1, 0, 8, 0, TAU);
    ctx.fill();

    ctx.fillStyle = cfg.hair;
    ctx.beginPath();
    ctx.arc(-1, 0, 7.8, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.fillRect(6, -4, 2.5, 2.5);
    ctx.fillRect(6, 2, 2.5, 2.5);
    ctx.fillStyle = '#111';
    ctx.fillRect(7.5, -3.5, 1.2, 1.5);
    ctx.fillRect(7.5, 2.5, 1.2, 1.5);

    ctx.restore();
    ctx.strokeStyle = isMate
      ? 'rgba(46,204,113,.85)'
      : rp.isBoss
      ? 'rgba(251,191,36,.8)'
      : 'rgba(56,189,248,.6)';
    ctx.lineWidth = isMate || rp.isBoss ? 2.5 : 2;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, 17, 0, TAU);
    ctx.stroke();
  }
}
