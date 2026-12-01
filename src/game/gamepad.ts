export interface PadState {
  index: number;
  id: string;
  label: string;
  isPlayStation: boolean;
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aimActive: boolean;
  atk: boolean;
  sprint: boolean;
  interact: boolean;
  door: boolean;
  reload: boolean;
  nextWeapon: boolean;
  push: boolean;
  sneak: boolean;
  heal: boolean;
  drink: boolean;
  eat: boolean;
  fuelOrSleep: boolean;
  map: boolean;
  pause: boolean;
}

const prevButtons = new Map<number, boolean[]>();

function isPlayStationId(id: string): boolean {
  const s = id.toLowerCase();
  return (
    s.includes('dualsense') ||
    s.includes('dualshock') ||
    s.includes('wireless controller') ||
    s.includes('playstation') ||
    s.includes('054c') ||
    s.includes('ps4') ||
    s.includes('ps5')
  );
}

function axisDeadzone(v: number, dz = 0.2): number {
  if (!Number.isFinite(v) || Math.abs(v) < dz) return 0;
  const s = Math.sign(v);
  return (s * (Math.abs(v) - dz)) / (1 - dz);
}

function btnPressed(gp: Gamepad, idx: number): boolean {
  const b = gp.buttons[idx];
  return Boolean(b && (b.pressed || b.value > 0.45));
}

export function pollConnectedGamepads(): PadState[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  const raw = navigator.getGamepads();
  const out: PadState[] = [];
  for (let i = 0; i < raw.length; i++) {
    const gp = raw[i];
    if (!gp || !gp.connected) continue;
    const prev = prevButtons.get(gp.index) || [];
    const cur = gp.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.45)));
    const just = (idx: number) => Boolean(cur[idx] && !prev[idx]);
    prevButtons.set(gp.index, cur);

    const mx = axisDeadzone(gp.axes[0] ?? 0, 0.2);
    const my = axisDeadzone(gp.axes[1] ?? 0, 0.2);
    const ax = axisDeadzone(gp.axes[2] ?? 0, 0.22);
    const ay = axisDeadzone(gp.axes[3] ?? 0, 0.22);
    const isPS = isPlayStationId(gp.id || '');

    out.push({
      index: gp.index,
      id: gp.id || `pad-${gp.index}`,
      label: isPS ? `🎮 يد PS (${out.length + 1})` : `🎮 يد تحكم (${out.length + 1})`,
      isPlayStation: isPS,
      moveX: mx,
      moveY: my,
      aimX: ax,
      aimY: ay,
      aimActive: Math.hypot(ax, ay) > 0.15,
      atk: btnPressed(gp, 7), // R2
      sprint: btnPressed(gp, 6) || btnPressed(gp, 10), // L2 or L3
      interact: just(0), // Cross (X)
      door: just(1), // Circle (O)
      reload: just(2), // Square
      nextWeapon: just(3), // Triangle
      push: just(4), // L1
      sneak: just(5), // R1
      map: just(8), // Share / Create
      pause: just(9), // Options
      heal: just(12), // D-pad Up
      drink: just(13), // D-pad Down
      eat: just(14), // D-pad Left
      fuelOrSleep: just(15), // D-pad Right
    });
  }
  return out;
}

export function getConnectedGamepadSummary(): Array<{ index: number; label: string; isPlayStation: boolean }> {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  const raw = navigator.getGamepads();
  const list: Array<{ index: number; label: string; isPlayStation: boolean }> = [];
  for (let i = 0; i < raw.length; i++) {
    const gp = raw[i];
    if (!gp || !gp.connected) continue;
    const isPS = isPlayStationId(gp.id || '');
    list.push({
      index: gp.index,
      label: isPS ? `🎮 يد بلايستيشن ${list.length + 1}` : `🎮 يد تحكم ${list.length + 1}`,
      isPlayStation: isPS,
    });
  }
  return list;
}
