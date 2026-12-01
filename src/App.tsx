/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  CAR_RESPRAY_COLORS,
  CNAME,
  DIFFICULTIES,
  GLASS,
  HAIR_STYLES,
  JOBS,
  LN,
  OUTFIT_STYLES,
  TAU,
} from './game/constants';
import { GameEngine, type GarageModalState } from './game/engine';
import { getConnectedGamepadSummary } from './game/gamepad';
import type {
  AuthUser,
  CharacterConfig,
  Container,
  DialogState,
  DifficultyId,
  HudSnapshot,
  JobId,
  MultiplayerRoomInfo,
  SurvivorRecord,
  ToastItem,
  TrainingModalState,
} from './game/types';
import { AuthScreen } from './components/AuthScreen';
import { MultiplayerLobbyCard, MultiplayerOverlay } from './components/MultiplayerPanel';
import { SurvivorHistoryPanel } from './components/SurvivorHistoryPanel';
import { TrainingModal } from './components/TrainingModal';
import {
  clearAuthToken,
  clearLocalHistory,
  createRoomApi,
  fetchRooms,
  fetchServerHistory,
  loadLocalHistory,
  mergeHistory,
  MultiplayerClient,
  type MultiplayerSnapshot,
  postServerHistory,
  resolveRoomByCode,
  saveLocalHistory,
} from './net/multiplayer';

const SKIN_COLORS = ['#f0c8a0', '#e0b48a', '#c99768', '#9e6b43', '#6b4428'];
const HAIR_COLORS = ['#1b1410', '#2b1d14', '#5c3820', '#b88635', '#7a2020', '#9aa0a6'];
const SHIRT_COLORS = ['#2f5d8a', '#2e7d4b', '#8a3232', '#70458a', '#b57b24', '#374151', '#1e293b'];

function Bar({
  label,
  pct,
  color,
  text,
}: {
  label: string;
  pct: number;
  color: string;
  text?: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-12 text-right text-stone-200/90 font-semibold shrink-0">{label}</span>
      <div className="relative h-3 flex-1 min-w-[110px] rounded-full bg-black/65 border border-white/15 overflow-hidden">
        <div
          className="h-full transition-all duration-150 rounded-full"
          style={{ width: `${clamped}%`, backgroundColor: color }}
        />
        {text && (
          <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white drop-shadow">
            {text}
          </span>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [loot, setLoot] = useState<Container | null>(null);
  const [garage, setGarage] = useState<GarageModalState | null>(null);
  const [trainingModal, setTrainingModal] = useState<TrainingModalState | null>(null);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [bigMapOpen, setBigMapOpen] = useState(false);
  const [splitScreen, setSplitScreen] = useState(false);
  const [p1ControlMode, setP1ControlMode] = useState<'auto' | 'kb' | 'pad0'>('auto');
  const [padInfo, setPadInfo] = useState(() => getConnectedGamepadSummary());
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [menuTab, setMenuTab] = useState<'solo' | 'multi' | 'history'>('solo');
  const [historyRecords, setHistoryRecords] = useState<SurvivorRecord[]>(() => loadLocalHistory());
  const [historyLoading, setHistoryLoading] = useState(false);
  const [rooms, setRooms] = useState<MultiplayerRoomInfo[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [mpSnap, setMpSnap] = useState<MultiplayerSnapshot>({
    status: 'offline',
    roomId: null,
    roomCode: null,
    roomName: null,
    isPublic: true,
    playerId: null,
    hostId: null,
    worldSeed: null,
    pendingPrompt: null,
    players: [],
    chat: [],
    error: null,
  });
  const [winSize, setWinSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  const [charCfg, setCharCfg] = useState<CharacterConfig>({
    name: 'ناجي',
    skin: '#e0b48a',
    hair: '#2b1d14',
    shirt: '#2f5d8a',
    hairStyle: 'short',
    outfitStyle: 'tactical',
    job: 'none',
    difficulty: 'normal',
    done: false,
  });

  const pushToast = (text: string) => {
    const t: ToastItem = { id: Date.now() + Math.random(), text };
    setToasts((prev) => [...prev.slice(-4), t]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== t.id));
    }, 3200);
  };

  const refreshHistory = async () => {
    setHistoryLoading(true);
    const remote = await fetchServerHistory();
    setHistoryRecords((prev) => mergeHistory(prev, remote));
    setHistoryLoading(false);
  };

  const refreshRooms = async () => {
    setRoomsLoading(true);
    const list = await fetchRooms();
    setRooms(list);
    setRoomsLoading(false);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      pushToast(`📋 تم نسخ كود الدعوة: ${code}`);
    } catch {
      pushToast(`🎟 كود الدعوة: ${code}`);
    }
  };

  const handleLeaveRoom = () => {
    mpRef.current?.leave();
    engineRef.current?.setMultiplayerContext({ connected: false, isHost: false, playerId: null });
  };

  const requestLandscapeFullscreen = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orient = window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // Browsers without orientation lock still use CSS auto-landscape rotation cleanly
    }
  };

  // Boot GameEngine & MultiplayerClient once
  useEffect(() => {
    const mpClient = new MultiplayerClient({
      onSnapshot: (snap) => setMpSnap(snap),
      onRemotePlayersSync: (list) => engineRef.current?.setRemotePlayers(list),
      onRemotePlayerUpsert: (rp) => engineRef.current?.upsertRemotePlayer(rp),
      onRemotePlayerRemove: (id) => engineRef.current?.removeRemotePlayer(id),
      onRemoteShot: (shot) => engineRef.current?.spawnRemoteShot(shot),
      onDamaged: (dmg, attackerName) => engineRef.current?.applyRemoteDamage(dmg, attackerName),
      onHistoryUpdated: (remote) => setHistoryRecords((prev) => mergeHistory(prev, remote)),
      onRoomJoinedWorld: ({ isHost, playerId, worldSeed, snapshot }) => {
        engineRef.current?.setMultiplayerContext({
          connected: true,
          isHost,
          playerId,
          worldSeed,
          snapshot,
        });
      },
      onHostChanged: (isHost) => engineRef.current?.setHostStatus(isHost),
      onWorldEvent: (ev) => engineRef.current?.applyWorldEvent(ev),
      onZombiesSync: (zombies, worldTimeSec) => {
        engineRef.current?.syncWorldClock(worldTimeSec);
        engineRef.current?.applyRemoteZombies(zombies);
      },
      onNpcsSync: (npcs, deadNpcs) => engineRef.current?.applyRemoteNpcs(npcs, deadNpcs),
      onGangMembership: (team) => engineRef.current?.setRemoteTeam(team),
      onKidnapState: (kidnappedBy) => engineRef.current?.setKidnappedState(kidnappedBy),
      onToast: (msg) => pushToast(msg),
    });
    mpRef.current = mpClient;

    const engine = new GameEngine({
      onHud: (snap) => {
        setHud(snap);
        const cur = engineRef.current;
        if (cur) {
          setBigMapOpen(cur.bigMap);
        }
      },
      onToast: (t) => {
        setToasts((prev) => [...prev.slice(-4), t]);
        setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== t.id));
        }, 3200);
      },
      onDialog: (d) => setDialog(d),
      onLoot: (c) => setLoot(c ? { ...c, loot: c.loot ? [...c.loot] : [] } : null),
      onGarage: (g) => setGarage(g ? { ...g } : null),
      onTraining: (tm) => setTrainingModal(tm ? { ...tm, members: [...tm.members] } : null),
      onCreator: (open) => setCreatorOpen(open),
      onGameOverRecord: (rec) => {
        const local = saveLocalHistory(rec);
        setHistoryRecords((prev) => mergeHistory(prev, local));
        void postServerHistory(rec).then((remote) => {
          if (remote) setHistoryRecords((prev) => mergeHistory(prev, remote));
        });
      },
      onLocalShot: (shot) => {
        mpRef.current?.sendShoot(shot);
      },
      onRemotePlayerHit: (targetId, dmg) => {
        mpRef.current?.sendHit(targetId, dmg);
      },
      onWorldEvent: (ev) => {
        mpRef.current?.sendWorldEvent(ev);
      },
      onZombiesSync: (zombies) => {
        mpRef.current?.sendZombiesSync(zombies);
      },
      onNpcsSync: (npcs, deadNpcs) => {
        mpRef.current?.sendNpcsSync(npcs, deadNpcs);
      },
      onGangRequest: (targetBossId) => {
        mpRef.current?.sendGangRequest(targetBossId);
      },
      onGangInvite: (targetPlayerId) => {
        mpRef.current?.sendGangInvite(targetPlayerId);
      },
      onGangLeave: () => {
        mpRef.current?.leaveGang();
      },
      onKidnapAttempt: (targetId) => {
        mpRef.current?.sendKidnapAttempt(targetId);
      },
      onKidnapRelease: (targetId, selfEscape) => {
        mpRef.current?.sendKidnapRelease(targetId, selfEscape);
      },
    });

    engineRef.current = engine;
    if (canvasRef.current) {
      engine.attachCanvas(canvasRef.current);
    }
    engine.emitHud();

    void refreshHistory();
    void refreshRooms();

    const onResize = () => {
      setWinSize({ w: window.innerWidth, h: window.innerHeight });
      engine.resize();
    };
    const onGamepadChange = (e: GamepadEvent) => {
      setPadInfo(getConnectedGamepadSummary());
      if (e.type === 'gamepadconnected') {
        pushToast('🎮 تم توصيل يد التحكم بنجاح!');
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('gamepadconnected', onGamepadChange);
    window.addEventListener('gamepaddisconnected', onGamepadChange);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('gamepadconnected', onGamepadChange);
      window.removeEventListener('gamepaddisconnected', onGamepadChange);
      mpClient.destroy();
      engine.destroy();
    };
  }, []);

  // Poll connected PlayStation/Gamepads while on the menu so browser wakes up controller list
  useEffect(() => {
    if (hud?.screen && hud.screen !== 'menu') return;
    const id = window.setInterval(() => {
      setPadInfo(getConnectedGamepadSummary());
    }, 900);
    return () => window.clearInterval(id);
  }, [hud?.screen]);

  // Periodic Multiplayer State Sync (15 Hz when connected)
  useEffect(() => {
    if (mpSnap.status !== 'connected') return;
    const timer = window.setInterval(() => {
      const eng = engineRef.current;
      const mp = mpRef.current;
      if (!eng || !mp) return;
      if (eng.state === 'play' || eng.state === 'pause') {
        mp.sendState(eng.getLocalNetState());
      }
    }, 65);
    return () => window.clearInterval(timer);
  }, [mpSnap.status]);

  // Keyboard & Pointer Listeners
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      engine.keys[e.code] = true;

      if (e.code === 'Escape') {
        if (engine.bigMap) {
          engine.bigMap = false;
          setBigMapOpen(false);
          return;
        }
        if (trainingModal) {
          engine.closeTrainingModal();
          return;
        }
        if (dialog) {
          engine.closeDialog();
          return;
        }
        if (garage) {
          engine.closeGarage();
          return;
        }
        if (loot) {
          engine.closeLoot();
          return;
        }
        if (engine.state === 'play') engine.pause();
        else if (engine.state === 'pause') engine.resume();
        return;
      }

      if (dialog) {
        const idx = parseInt(e.key, 10) - 1;
        if (!isNaN(idx) && idx >= 0 && idx < dialog.options.length) {
          const opt = dialog.options[idx];
          engine.closeDialog();
          opt.action();
        }
        return;
      }

      if (engine.state !== 'play') return;

      if (e.code === 'KeyP') {
        engine.pause();
        return;
      }
      if (e.code === 'KeyM' || e.code === 'Tab') {
        e.preventDefault();
        engine.bigMap = !engine.bigMap;
        setBigMapOpen(engine.bigMap);
        return;
      }
      if (engine.bigMap) {
        engine.bigMap = false;
        setBigMapOpen(false);
        return;
      }

      switch (e.code) {
        case 'KeyE':
          engine.interact();
          break;
        case 'KeyR':
          engine.reload();
          break;
        case 'KeyQ':
          engine.push();
          break;
        case 'KeyG':
          engine.doorAct();
          break;
        case 'KeyB':
          engine.fuelAct();
          break;
        case 'KeyN':
          engine.sleepAct();
          break;
        case 'KeyH':
          engine.heal();
          break;
        case 'KeyF':
          engine.eat();
          break;
        case 'KeyT':
          engine.drink();
          break;
        case 'KeyV':
          engine.toggleSiren();
          break;
        case 'KeyC':
          engine.sneakOn = !engine.sneakOn;
          break;
        case 'KeyJ':
          engine.escapeMission();
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      engine.keys[e.code] = false;
    };

    const onBlur = () => {
      engine.keys = {};
      engine.mouse.down = false;
      engine.atkHeld = false;
      engine.sprintHeld = false;
      engine.sticks.move.id = null;
      engine.sticks.aim.id = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [dialog, garage, loot, trainingModal]);

  // Weapon number hotkeys cleanly synced with hud.slots
  useEffect(() => {
    const onDigit = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const engine = engineRef.current;
      if (!engine || engine.state !== 'play' || dialog || garage || loot || trainingModal || !hud) return;
      if (/^Digit[1-9]$/.test(e.code)) {
        const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
        if (idx >= 0 && idx < hud.slots.length) {
          engine.selectWeapon(hud.slots[idx].id);
        }
      }
    };
    window.addEventListener('keydown', onDigit);
    return () => window.removeEventListener('keydown', onDigit);
  }, [hud, dialog, garage, loot, trainingModal]);

  // Live Character Creator Canvas Preview
  useEffect(() => {
    if (!creatorOpen) return;
    const c = previewCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const drawPreview = (t: number) => {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#1b1e23';
      ctx.fillRect(0, 0, c.width, c.height);

      ctx.save();
      ctx.translate(c.width / 2, c.height / 2 + 4);
      ctx.scale(2.1, 2.1);
      ctx.rotate(-Math.PI / 2 + Math.sin(t / 700) * 0.15);

      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath();
      ctx.ellipse(2, 3, 12, 9, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = charCfg.shirt;
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 14, 0, 0, TAU);
      ctx.fill();

      // Outfit styles
      if (charCfg.outfitStyle === 'tactical') {
        ctx.fillStyle = 'rgba(20,24,28,.6)';
        ctx.fillRect(-5, -9, 10, 18);
        ctx.fillStyle = '#4a5548';
        ctx.fillRect(-3, -7, 6, 4);
        ctx.fillRect(-3, 3, 6, 4);
      } else if (charCfg.outfitStyle === 'hoodie') {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath();
        ctx.arc(-4, 0, 8.5, Math.PI * 0.45, Math.PI * 1.55);
        ctx.fill();
      } else if (charCfg.outfitStyle === 'suit') {
        ctx.fillStyle = '#e5e7eb';
        ctx.beginPath();
        ctx.moveTo(5, -4);
        ctx.lineTo(0, 0);
        ctx.lineTo(5, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(0, -1, 5, 2);
      } else if (charCfg.outfitStyle === 'vest') {
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 11, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,.16)';
        ctx.fillRect(2, -5, 4, 10);
      }

      if (charCfg.job === 'cop' || charCfg.job === 'soldier' || charCfg.job === 'specops') {
        ctx.fillStyle = charCfg.job === 'specops' ? 'rgba(20,24,32,.95)' : 'rgba(58,68,56,.9)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 9.6, 12.6, 0, 0, TAU);
        ctx.fill();
      }

      ctx.fillStyle = charCfg.skin;
      ctx.beginPath();
      ctx.arc(1, 0, 8, 0, TAU);
      ctx.fill();

      // Hairstyles
      ctx.fillStyle = charCfg.hair;
      if (charCfg.hairStyle === 'long') {
        ctx.beginPath();
        ctx.ellipse(-3, 0, 8.5, 9, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = charCfg.skin;
        ctx.beginPath();
        ctx.arc(2.5, 0, 6.2, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.fill();
      } else if (charCfg.hairStyle === 'spiky') {
        ctx.beginPath();
        ctx.arc(-1, 0, 7.5, Math.PI * 0.45, Math.PI * 1.55);
        ctx.fill();
        for (let s = -2; s <= 2; s++) {
          ctx.beginPath();
          ctx.moveTo(-4, s * 3);
          ctx.lineTo(-11, s * 3.8);
          ctx.lineTo(-2, s * 2 + 1.5);
          ctx.fill();
        }
      } else if (charCfg.hairStyle === 'afro') {
        ctx.beginPath();
        ctx.arc(-2, 0, 10.2, Math.PI * 0.35, Math.PI * 1.65);
        ctx.fill();
      } else if (charCfg.hairStyle === 'cap') {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(4, -5.5, 6.5, 11);
      } else {
        ctx.beginPath();
        ctx.arc(-1, 0, 7.8, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();
      }

      if (charCfg.job === 'build' || charCfg.job === 'soldier' || charCfg.job === 'specops') {
        ctx.fillStyle = charCfg.job === 'build' ? '#eab308' : charCfg.job === 'specops' ? '#181c24' : '#4d5a3d';
        ctx.beginPath();
        ctx.arc(0, 0, 8.8, Math.PI * 0.55, Math.PI * 1.45);
        ctx.fill();
      }

      ctx.fillStyle = '#fff';
      ctx.fillRect(6, -4, 2.5, 2.5);
      ctx.fillRect(6, 2, 2.5, 2.5);
      ctx.fillStyle = '#111';
      ctx.fillRect(7.5, -3.5, 1.2, 1.5);
      ctx.fillRect(7.5, 2.5, 1.2, 1.5);

      ctx.restore();
      raf = requestAnimationFrame(drawPreview);
    };
    raf = requestAnimationFrame(drawPreview);
    return () => cancelAnimationFrame(raf);
  }, [creatorOpen, charCfg]);

  const engine = engineRef.current;
  const isRotatedPortrait = Boolean(engine?.isTouch && winSize.h > winSize.w);

  const toGameCoords = (clientX: number, clientY: number) => {
    if (isRotatedPortrait) {
      return { x: clientY, y: winSize.w - clientX };
    }
    return { x: clientX, y: clientY };
  };

  // Canvas pointer / mouse / wheel / touch joystick handlers
  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (!eng) return;
    const pt = toGameCoords(e.clientX, e.clientY);
    eng.mouse.x = pt.x;
    eng.mouse.y = pt.y;
    eng.mouse.active = true;
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (!eng) return;
    if (e.button !== 0) return;

    if (eng.bigMap) {
      eng.bigMap = false;
      setBigMapOpen(false);
      return;
    }

    const pt = toGameCoords(e.clientX, e.clientY);
    // Check minimap tap area (top-left)
    if (
      eng.state === 'play' &&
      pt.x >= 10 &&
      pt.x <= 10 + eng.MM &&
      pt.y >= 10 &&
      pt.y <= 10 + eng.MM
    ) {
      eng.bigMap = true;
      setBigMapOpen(true);
      return;
    }

    eng.mouse.x = pt.x;
    eng.mouse.y = pt.y;
    eng.mouse.active = true;
    eng.mouse.down = true;
  };

  const handleCanvasMouseUp = () => {
    const eng = engineRef.current;
    if (eng) eng.mouse.down = false;
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (!eng || eng.state !== 'play') return;
    eng.cycleWeapon(e.deltaY > 0 ? 1 : -1);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (!eng) return;
    if (!eng.isTouch) {
      eng.isTouch = true;
      eng.resize();
    }

    if (eng.bigMap) {
      eng.bigMap = false;
      setBigMapOpen(false);
      return;
    }

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const pt = toGameCoords(t.clientX, t.clientY);
      if (
        eng.state === 'play' &&
        pt.x >= 10 &&
        pt.x <= 10 + eng.MM &&
        pt.y >= 10 &&
        pt.y <= 10 + eng.MM
      ) {
        eng.bigMap = true;
        setBigMapOpen(true);
        return;
      }

      if (pt.x < eng.W * 0.48 && eng.sticks.move.id === null) {
        eng.sticks.move.id = t.identifier;
        eng.sticks.move.ox = pt.x;
        eng.sticks.move.oy = pt.y;
        eng.sticks.move.dx = 0;
        eng.sticks.move.dy = 0;
      } else if (pt.x >= eng.W * 0.48 && eng.sticks.aim.id === null) {
        eng.sticks.aim.id = t.identifier;
        eng.sticks.aim.ox = pt.x;
        eng.sticks.aim.oy = pt.y;
        eng.sticks.aim.dx = 0;
        eng.sticks.aim.dy = 0;
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (!eng) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const pt = toGameCoords(t.clientX, t.clientY);
      for (const s of [eng.sticks.move, eng.sticks.aim]) {
        if (s.id === t.identifier) {
          let dx = (pt.x - s.ox) / eng.SR;
          let dy = (pt.y - s.oy) / eng.SR;
          const l = Math.hypot(dx, dy);
          if (l > 1) {
            dx /= l;
            dy /= l;
          }
          s.dx = dx;
          s.dy = dy;
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const eng = engineRef.current;
    if (!eng) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      for (const s of [eng.sticks.move, eng.sticks.aim]) {
        if (s.id === t.identifier) {
          s.id = null;
          s.dx = 0;
          s.dy = 0;
        }
      }
    }
  };

  const screen = hud?.screen || 'menu';

  return (
    <div
      className={`${isRotatedPortrait ? '' : 'relative w-screen h-screen'} overflow-hidden bg-[#101214] text-stone-100 select-none`}
      style={
        isRotatedPortrait
          ? {
              position: 'fixed',
              top: 0,
              left: '100vw',
              width: '100vh',
              height: '100vw',
              transform: 'rotate(90deg)',
              transformOrigin: 'top left',
            }
          : undefined
      }
      dir="rtl"
    >
      {/* Main Full-Viewport Game Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full block touch-none cursor-crosshair"
        onMouseMove={handleCanvasMouseMove}
        onMouseDown={handleCanvasMouseDown}
        onMouseUp={handleCanvasMouseUp}
        onWheel={handleCanvasWheel}
        onContextMenu={(e) => e.preventDefault()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      />

      {/* Sleep Curtain */}
      {hud?.sleepOverlay.visible && (
        <div
          className="fixed inset-0 bg-black pointer-events-none z-40 transition-opacity duration-200"
          style={{ opacity: hud.sleepOverlay.opacity }}
        />
      )}

      {/* HUD during active play */}
      {hud && screen === 'play' && !bigMapOpen && (
        <>
          {/* Top-Left Area: Minimap is drawn on canvas at (10,10,MM,MM); place controls beside & below it */}
          <div
            className="fixed top-2.5 z-20 flex flex-col gap-1.5 pointer-events-auto"
            style={{ left: (engine?.MM || 160) + 20 }}
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => engine?.pause()}
                className="px-2.5 py-1.5 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                title="إيقاف مؤقت (P)"
              >
                ⏸ إيقاف
              </button>
              <button
                onClick={() => {
                  if (!engine) return;
                  engine.bigMap = !engine.bigMap;
                  setBigMapOpen(engine.bigMap);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                title="الخريطة (M)"
              >
                🗺️ خريطة
              </button>
              <button
                onClick={() => engine?.baseMenu()}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  hud.hasBase
                    ? 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200 hover:bg-emerald-900'
                    : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
                }`}
              >
                🏠 المقر
              </button>
              {hud.hasArmyRole && (
                <button
                  onClick={() => engine?.armyCmd()}
                  className="px-2.5 py-1.5 rounded-lg bg-lime-950/85 border border-lime-400/50 text-lime-200 hover:bg-lime-900 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  🎖 جيش ({hud.armySoldiersCount})
                </button>
              )}
              {engine?.isTouch && (
                <button
                  onClick={() => void requestLandscapeFullscreen()}
                  className="px-2 py-1.5 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  title="ملء الشاشة بالعرض"
                >
                  🖥️ عرضي
                </button>
              )}
            </div>

            <div className="px-2.5 py-1 rounded-lg bg-stone-950/75 border border-white/10 text-[11px] font-bold flex items-center gap-3 w-fit">
              <span className={hud.night ? 'text-sky-300' : 'text-amber-300'}>{hud.clockText}</span>
              <span className="text-rose-300">☠ {hud.kills}</span>
              <span className="text-sky-300">{hud.difficultyName}</span>
              {hud.armorPct > 0 && <span className="text-emerald-300">🛡 {hud.armorPct}%</span>}
            </div>
          </div>

          {/* Top-Center Mission / TV / Gang / Kidnap Banners */}
          <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none max-w-[44vw]">
            {hud.kidnappedByName && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-950/95 border border-rose-400/70 text-xs font-black text-rose-100 shadow-xl text-center animate-pulse">
                ⛓ أنت أسير لدى {hud.kidnappedByName} — اضغط E لكسر القفل أو طلب الانضمام لعصابته
              </div>
            )}
            {hud.escapedPrisonersCount > 0 && (
              <div className="px-3 py-1 rounded-lg bg-orange-950/90 border border-orange-400/60 text-xs font-extrabold text-orange-200 shadow text-center animate-pulse">
                🚨 أسير هارب ({hud.escapedPrisonersCount}) — موقعه ظاهر على الخريطة! أرسل عضواً لإحضاره
              </div>
            )}
            {hud.gangText && (
              <div className="px-3 py-1 rounded-lg bg-rose-950/85 border border-rose-400/40 text-xs font-bold text-rose-100 shadow text-center">
                {hud.gangText}
              </div>
            )}
            {hud.gangMemberText && (
              <div className="px-3 py-1 rounded-lg bg-amber-950/90 border border-rose-400/50 text-xs font-bold text-amber-100 shadow text-center">
                {hud.gangMemberText}
              </div>
            )}
            {hud.missionText && (
              <div className="px-3 py-1 rounded-lg bg-amber-950/85 border border-amber-400/45 text-xs font-bold text-amber-100 shadow text-center">
                {hud.missionText}
              </div>
            )}
            {hud.tvSubtitle && (
              <div className="px-3 py-1 rounded-lg bg-slate-950/85 border border-sky-400/35 text-xs font-semibold text-sky-100 shadow text-center">
                {hud.tvSubtitle}
              </div>
            )}
          </div>

          {/* Split-Screen Player 2 Status Card (positioned below minimap on left viewport) */}
          {hud.splitScreen && hud.p2Hud && (
            <div
              className="fixed left-2.5 z-20 flex flex-col gap-1.5 w-56 pointer-events-none"
              style={{ top: (engine?.MM || 160) + 18 }}
            >
              <div className="p-2.5 rounded-xl bg-stone-950/88 border border-sky-400/45 backdrop-blur-sm flex flex-col gap-1 shadow-lg">
                <div className="flex items-center justify-between gap-1 text-xs font-black text-sky-300 border-b border-white/10 pb-1">
                  <span className="truncate">🎮 {hud.p2Hud.name}</span>
                  <span className="text-[10px] text-amber-300 shrink-0">{hud.p2Hud.padLabel}</span>
                </div>
                <Bar
                  label="الصحة"
                  pct={(hud.p2Hud.hp / Math.max(1, hud.p2Hud.maxHp)) * 100}
                  color="#38bdf8"
                  text={`${Math.ceil(hud.p2Hud.hp)}/${hud.p2Hud.maxHp}`}
                />
                <Bar label="الجوع" pct={hud.p2Hud.hunger} color="#e8a33d" />
                <Bar label="العطش" pct={hud.p2Hud.thirst} color="#4aa3df" />
                <Bar
                  label="الطاقة"
                  pct={(hud.p2Hud.stamina / Math.max(1, hud.p2Hud.maxStamina)) * 100}
                  color="#82c91e"
                />
                <div className="flex items-center justify-between text-[11px] font-bold pt-0.5 text-stone-200">
                  <span>🔫 {hud.p2Hud.weaponName} ({hud.p2Hud.ammoText})</span>
                  <span className="text-rose-300">☠ {hud.p2Hud.kills}</span>
                </div>
                {hud.p2Hud.inCar && (
                  <div className="text-[11px] font-bold text-amber-300">
                    🚗 {hud.p2Hud.carTypeName}
                  </div>
                )}
              </div>
              {hud.p2Hud.prompt && (
                <div className="px-2.5 py-1 rounded-lg bg-stone-950/90 border border-sky-400/40 text-[11px] font-bold text-sky-100 shadow text-center">
                  {hud.p2Hud.prompt}
                </div>
              )}
            </div>
          )}

          {/* Top-Right Status Bars, Vehicle Panel & Inventory */}
          <div className="fixed top-2.5 right-3 z-20 flex flex-col gap-2 w-60 pointer-events-none">
            <div className="p-2.5 rounded-xl bg-stone-950/80 border border-white/15 backdrop-blur-sm flex flex-col gap-1.5 shadow-lg">
              <Bar
                label="الصحة"
                pct={(hud.hp / Math.max(1, hud.maxHp)) * 100}
                color="#d64541"
                text={`${Math.ceil(hud.hp)}/${hud.maxHp}`}
              />
              <Bar label="الجوع" pct={hud.hunger} color="#e8a33d" />
              <Bar label="العطش" pct={hud.thirst} color="#4aa3df" />
              <Bar
                label="الطاقة"
                pct={(hud.stamina / Math.max(1, hud.maxStamina)) * 100}
                color="#82c91e"
                text={`${Math.ceil(hud.stamina)}%`}
              />
            </div>

            {hud.inCar && (
              <div className="p-2.5 rounded-xl bg-stone-950/85 border border-amber-400/35 backdrop-blur-sm flex flex-col gap-1.5 shadow-lg">
                <div className="text-xs font-extrabold text-amber-300 flex items-center justify-between">
                  <span>🚗 {hud.carTypeName}</span>
                </div>
                <Bar label="البنزين" pct={hud.carFuelPct} color="#f59f00" />
                <Bar label="الهيكل" pct={hud.carHpPct} color="#38bdf8" />
                <Bar label="الزجاج" pct={hud.carGlassPct} color="#a5f3fc" />
              </div>
            )}

            {/* Compact Inventory Readout */}
            <div className="px-2.5 py-1.5 rounded-xl bg-stone-950/75 border border-white/10 text-[11px] font-bold flex flex-wrap gap-x-2.5 gap-y-1 text-stone-200">
              <span>🥫 {hud.inv.food}</span>
              <span>💧 {hud.inv.water}</span>
              <span>🩹 {hud.inv.bandage}</span>
              <span>🧰 {hud.inv.medkit}</span>
              <span>⛽ {hud.inv.fuel}</span>
              <span className="text-amber-300">🔩 {hud.inv.scrap}</span>
              {hud.inv.lockpick > 0 && <span className="text-emerald-300">🔓 {hud.inv.lockpick}</span>}
              {hud.inv.bottle > 0 && <span>🫙 {hud.inv.bottle}</span>}
            </div>

            {/* Moodles */}
            {hud.moodles.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {hud.moodles.map((m, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-md text-[11px] font-extrabold text-stone-950 shadow"
                    style={{ backgroundColor: m.color }}
                  >
                    {m.text}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Right-Side Action Buttons */}
          <div className="fixed right-3 top-1/2 -translate-y-1/2 z-20 grid grid-cols-2 gap-1.5 pointer-events-auto">
            <button
              onClick={() => engine?.interact()}
              className={`px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                hud.searchHot
                  ? 'bg-amber-500 text-stone-950 border-amber-300 animate-pulse'
                  : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
              }`}
            >
              تفتيش (E)
            </button>

            <button
              onMouseDown={() => {
                if (engine) engine.sprintHeld = true;
              }}
              onMouseUp={() => {
                if (engine) engine.sprintHeld = false;
              }}
              onMouseLeave={() => {
                if (engine) engine.sprintHeld = false;
              }}
              onTouchStart={(e) => {
                e.preventDefault();
                if (engine) engine.sprintHeld = true;
              }}
              onTouchEnd={() => {
                if (engine) engine.sprintHeld = false;
              }}
              className={`px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                hud.sprinting
                  ? 'bg-lime-600 text-white border-lime-300'
                  : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
              }`}
            >
              ركض
            </button>

            <button
              onClick={() => engine?.eat()}
              className={`px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                hud.deniedFood
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-300/70'
                  : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
              }`}
            >
              {hud.deniedFood ? '🚫 أكل (F)' : 'أكل (F)'}
            </button>
            <button
              onClick={() => engine?.drink()}
              className="px-2.5 py-2 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              شرب (T)
            </button>

            <button
              onClick={() => engine?.heal()}
              className="px-2.5 py-2 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              علاج (H)
            </button>
            <button
              onClick={() => engine?.reload()}
              className="px-2.5 py-2 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              تلقيم (R)
            </button>

            <button
              onMouseDown={() => {
                if (engine) engine.atkHeld = true;
              }}
              onMouseUp={() => {
                if (engine) engine.atkHeld = false;
              }}
              onMouseLeave={() => {
                if (engine) engine.atkHeld = false;
              }}
              onTouchStart={(e) => {
                e.preventDefault();
                if (engine) engine.atkHeld = true;
              }}
              onTouchEnd={() => {
                if (engine) engine.atkHeld = false;
              }}
              className="px-2.5 py-2 rounded-lg bg-rose-950/85 border border-rose-400/40 hover:bg-rose-900 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              ضرب
            </button>

            <button
              onClick={() => {
                if (engine) engine.sneakOn = !engine.sneakOn;
              }}
              className={`px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                hud.sneaking
                  ? 'bg-emerald-700 text-white border-emerald-300'
                  : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
              }`}
            >
              تسلل (C)
            </button>

            <button
              onClick={() => engine?.push()}
              className="px-2.5 py-2 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              دفع (Q)
            </button>
            <button
              onClick={() => engine?.doorAct()}
              className="px-2.5 py-2 rounded-lg bg-stone-950/80 border border-white/15 hover:bg-stone-800 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              باب (G)
            </button>

            <button
              onClick={() => engine?.fuelAct()}
              className={`px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                hud.fuelHot
                  ? 'bg-amber-600 text-white border-amber-300'
                  : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
              }`}
            >
              بنزين (B)
            </button>
            <button
              onClick={() => engine?.sleepAct()}
              className={`px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                hud.sleepHot
                  ? 'bg-indigo-600 text-white border-indigo-300'
                  : 'bg-stone-950/80 border-white/15 hover:bg-stone-800'
              }`}
            >
              نوم (N)
            </button>

            {hud.garageHot && (
              <button
                onClick={() => engine?.openNearGarage()}
                className="col-span-2 px-2.5 py-2 rounded-lg bg-amber-500 text-stone-950 border border-amber-200 hover:bg-amber-400 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer animate-pulse"
              >
                🔧 ورشة الكراج (E)
              </button>
            )}

            {hud.canEscapeMission && (
              <button
                onClick={() => engine?.escapeMission()}
                className="col-span-2 px-2.5 py-2 rounded-lg bg-rose-600 text-white border border-rose-300 hover:bg-rose-500 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer animate-pulse"
              >
                🏃 هروب من المهمة (J)
              </button>
            )}

            {hud.inCar && hud.carType === 'police' && (
              <button
                onClick={() => engine?.toggleSiren()}
                className={`col-span-2 px-2.5 py-2 rounded-lg border text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer ${
                  hud.carSiren
                    ? 'bg-sky-600 text-white border-rose-400'
                    : 'bg-stone-950/85 border-sky-400/40 text-sky-200 hover:bg-stone-800'
                }`}
              >
                🚨 سرينة الشرطة (V)
              </button>
            )}
          </div>

          {/* Bottom Context Prompt + Weapon Hotbar */}
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 pointer-events-auto max-w-[92vw]">
            {hud.prompt && (
              <div className="px-3.5 py-1.5 rounded-lg bg-stone-950/90 border border-amber-400/40 text-xs font-bold text-amber-200 shadow-lg text-center">
                {hud.prompt}
              </div>
            )}

            <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-stone-950/85 border border-white/15 backdrop-blur-sm overflow-x-auto max-w-full">
              {hud.slots.map((s, idx) => (
                <button
                  key={s.id}
                  onClick={() => engine?.selectWeapon(s.id)}
                  className={`relative px-3 py-1.5 rounded-lg border text-right min-w-[74px] shrink-0 cursor-pointer transition ${
                    s.selected
                      ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                      : 'bg-stone-900/75 border-white/10 text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  <span className="absolute top-0.5 left-1.5 text-[10px] text-stone-400 font-mono">
                    {idx + 1}
                  </span>
                  <div className="text-xs font-extrabold whitespace-nowrap">{s.name}</div>
                  <div className={`text-[10px] font-bold ${s.low ? 'text-rose-400' : 'text-stone-400'}`}>
                    {s.sub}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Multiplayer Live Overlay (online players + chat + gang/team prompts) */}
          <MultiplayerOverlay
            mp={mpSnap}
            isBoss={Boolean(engine?.isLocalLeader())}
            hasBase={Boolean(hud.hasBase)}
            inRemoteTeam={Boolean(engine?.remoteTeam)}
            localTeamId={engine?.getLocalTeamId() || null}
            onDeclareLeader={() => engine?.declareTeamLeader()}
            onRequestJoinBoss={(bossId, bossName) => {
              mpRef.current?.sendGangRequest(bossId);
              pushToast(`📨 أرسلت طلب انضمام إلى القائد ${bossName}`);
            }}
            onInvitePlayer={(playerId, playerName) => {
              mpRef.current?.sendGangInvite(playerId);
              pushToast(`📨 أرسلت دعوة انضمام إلى ${playerName}`);
            }}
            onLeaveGang={() => {
              engine?.setRemoteTeam(null);
              mpRef.current?.leaveGang();
              pushToast('غادرت التيم');
            }}
            onRespondPrompt={(accept) => mpRef.current?.respondGangPrompt(accept)}
            onSendChat={(text) => mpRef.current?.sendChat(text)}
            onLeaveRoom={handleLeaveRoom}
            onCopyCode={(code) => void handleCopyCode(code)}
          />
        </>
      )}

      {/* Toast Notifications */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-anim px-4 py-2 rounded-xl bg-stone-950/92 border border-amber-400/40 text-sm font-bold text-amber-100 shadow-xl text-center max-w-md"
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Login / Register Screen (Username + Password only, no email) */}
      {screen === 'menu' && !authUser && !creatorOpen && (
        <AuthScreen
          onAuthenticated={(user) => {
            setAuthUser(user);
            setCharCfg((prev) => ({ ...prev, name: user.username }));
            if (engineRef.current) {
              engineRef.current.charCfg.name = user.username;
            }
            pushToast(`👋 أهلاً بك يا ${user.username}!`);
            void refreshRooms();
            void refreshHistory();
          }}
        />
      )}

      {/* Start Screen (Solo / Multiplayer / History) & Game Over Overlay */}
      {(screen === 'menu' || screen === 'over') && authUser && !creatorOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-stone-950/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-3.5">
            {screen === 'menu' && (
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-950/80 border border-emerald-400/35">
                    👤 {authUser.username}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleLeaveRoom();
                    clearAuthToken();
                    setAuthUser(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-white/15 text-[11px] font-bold text-stone-300 cursor-pointer"
                >
                  تسجيل الخروج
                </button>
              </div>
            )}

            <div className="text-center">
              <h1 className="text-3xl font-black text-amber-400 tracking-wide">
                {screen === 'over' ? 'انتهت رحلتك' : 'آخر الناجين'}
              </h1>
              <p className="text-sm text-stone-300 mt-1">
                {screen === 'over'
                  ? hud?.overSummary?.cause
                  : 'اختر وضع اللعب: فردي أو متعدد اللاعبين أونلاين'}
              </p>
            </div>

            {screen === 'menu' && (
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-900 border border-white/10">
                <button
                  type="button"
                  onClick={() => setMenuTab('solo')}
                  className={`py-2 px-1 rounded-lg text-xs font-black cursor-pointer transition ${
                    menuTab === 'solo'
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  🧍 لاعب فردي
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuTab('multi');
                    void refreshRooms();
                  }}
                  className={`py-2 px-1 rounded-lg text-xs font-black cursor-pointer transition ${
                    menuTab === 'multi'
                      ? 'bg-sky-500 text-stone-950 shadow'
                      : 'text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  🌐 لاعب متعدد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuTab('history');
                    void refreshHistory();
                  }}
                  className={`py-2 px-1 rounded-lg text-xs font-black cursor-pointer transition ${
                    menuTab === 'history'
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  📜 السجل ({historyRecords.length})
                </button>
              </div>
            )}

            {screen === 'over' && hud?.overSummary ? (
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-stone-900/90 border border-white/10 text-sm">
                <div>
                  <div className="text-stone-400 text-xs">مدة البقاء</div>
                  <div className="font-bold text-amber-300">{hud.overSummary.timeSurvived}</div>
                </div>
                <div>
                  <div className="text-stone-400 text-xs">قتلى الزومبي</div>
                  <div className="font-bold text-rose-300">{hud.overSummary.kills}</div>
                </div>
                <div className="col-span-2 text-xs font-bold text-emerald-300">
                  {hud.overSummary.bestText}
                </div>
              </div>
            ) : menuTab === 'history' ? (
              <SurvivorHistoryPanel
                records={historyRecords}
                loading={historyLoading}
                onRefresh={() => void refreshHistory()}
                onClearLocal={() => {
                  clearLocalHistory();
                  setHistoryRecords([]);
                  void refreshHistory();
                }}
              />
            ) : menuTab === 'multi' ? (
              <MultiplayerLobbyCard
                mp={mpSnap}
                rooms={rooms}
                loadingRooms={roomsLoading}
                difficulty={charCfg.difficulty}
                onRefreshRooms={() => void refreshRooms()}
                onCreateAndJoinRoom={async (roomName, isPublic) => {
                  const eng = engineRef.current;
                  const mp = mpRef.current;
                  if (!eng || !mp) return;
                  eng.charCfg = { ...charCfg, name: authUser.username };
                  const res = await createRoomApi(
                    roomName || `غرفة ${authUser.username}`,
                    charCfg.difficulty,
                    isPublic
                  );
                  if (res.error || !res.room) {
                    pushToast(`❌ ${res.error || 'تعذر إنشاء الروم'}`);
                    return;
                  }
                  mp.connectAndJoin(
                    {
                      roomId: res.room.id,
                      code: res.room.code,
                      roomName: res.room.name,
                      difficulty: charCfg.difficulty,
                      isPublic: res.room.isPublic,
                    },
                    () => eng.getLocalNetState()
                  );
                  void refreshRooms();
                }}
                onJoinByCode={async (code) => {
                  const eng = engineRef.current;
                  const mp = mpRef.current;
                  if (!eng || !mp) return;
                  const res = await resolveRoomByCode(code);
                  if (res.error || !res.room) {
                    pushToast(`❌ ${res.error || 'كود الدعوة غير صحيح'}`);
                    return;
                  }
                  eng.charCfg = { ...charCfg, name: authUser.username };
                  mp.connectAndJoin(
                    {
                      roomId: res.room.id,
                      code: res.room.code,
                      roomName: res.room.name,
                      difficulty: charCfg.difficulty,
                      isPublic: res.room.isPublic,
                    },
                    () => eng.getLocalNetState()
                  );
                }}
                onJoinRoom={(params) => {
                  const eng = engineRef.current;
                  const mp = mpRef.current;
                  if (!eng || !mp) return;
                  eng.charCfg = { ...charCfg, name: authUser.username };
                  mp.connectAndJoin(params, () => eng.getLocalNetState());
                }}
                onLeaveRoom={handleLeaveRoom}
                onCopyCode={(code) => void handleCopyCode(code)}
              />
            ) : (
              <div className="p-3 rounded-xl bg-stone-900/80 border border-white/10 text-xs text-stone-300 space-y-1 leading-relaxed">
                <div>• <strong className="text-amber-300">التحكم:</strong> WASD أو الأسهم للحركة · الماوس للتصويب والضرب · E للتفتيش والسيارات والكراج · M للخريطة</div>
                <div>• <strong className="text-amber-300">المقر والخطف:</strong> ابنِ مقراً أولاً لتؤسس عصابة/تيم وتتمكن من خطف اللاعبين الضعفاء أو المتسللين لزنزانتك!</div>
                <div>• <strong className="text-amber-300">العصابات والجيش:</strong> العالم والـ NPC والزومبي والمقرات مشتركة بين جميع اللاعبين في الروم</div>
              </div>
            )}

            {/* Local Split-Screen + PlayStation DualSense / DualShock Controller Setup */}
            {screen === 'menu' && menuTab !== 'history' && (
              <div className="p-3 rounded-xl bg-stone-900/90 border border-sky-400/25 flex flex-col gap-2 text-right">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-sky-300">🎮 شاشة منقسمة (أيدي بلايستيشن)</span>
                    <span className="px-2 py-0.5 rounded bg-stone-950 border border-white/10 text-[10px] font-bold text-amber-300">
                      {padInfo.length > 0 ? `${padInfo.length} يد متصلة` : 'بانتظار اليد'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !splitScreen;
                      setSplitScreen(next);
                      if (next) {
                        engineRef.current?.enableSplitScreen();
                      } else {
                        engineRef.current?.disableSplitScreen();
                      }
                    }}
                    className={`px-3 py-1 rounded-lg border text-[11px] font-black cursor-pointer transition ${
                      splitScreen
                        ? 'bg-emerald-600 border-emerald-300 text-white'
                        : 'bg-stone-800 border-white/15 text-stone-200 hover:bg-stone-700'
                    }`}
                  >
                    {splitScreen ? '✅ شاشة منقسمة مفعّلة (لاعبَين)' : 'تفعيل الشاشة المنقسمة'}
                  </button>
                </div>

                {padInfo.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {padInfo.map((p) => (
                      <span
                        key={p.index}
                        className="px-2 py-0.5 rounded-md bg-emerald-950/75 border border-emerald-400/40 text-[10px] font-bold text-emerald-200"
                      >
                        {p.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-400">
                    وصّل يد بلايستيشن (PS4/PS5) عبر USB أو بلوتوث واضغط أي زر فيها ليتم التعرف عليها تلقائياً.
                  </div>
                )}

                {splitScreen && (
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-white/10">
                    <div className="text-[11px] font-bold text-stone-300">طريقة التحكم باللاعب 1 واللاعب 2:</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'auto', label: 'تلقائي' },
                          { id: 'kb', label: '1 كيبورد · 2 يد' },
                          { id: 'pad0', label: '1 يد أولى · 2 يد ثانية' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setP1ControlMode(m.id);
                            engineRef.current?.setP1ControlMode(m.id);
                          }}
                          className={`py-1.5 px-1.5 rounded-lg border text-[10px] font-extrabold cursor-pointer transition ${
                            p1ControlMode === m.id
                              ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                              : 'bg-stone-950 border-white/10 text-stone-400 hover:bg-stone-800'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <div className="text-[10px] text-stone-400 leading-relaxed">
                      أزرار يد البلايستيشن: ✕ تفتيش/سيارة · R2 إطلاق/ضرب · ▢ تلقيم · △ تبديل سلاح · R1 تسلل · L2 ركض · ◯ باب · ↑↓←→ علاج/شرب/أكل/بنزين
                    </div>
                  </div>
                )}
              </div>
            )}

            {hud?.bestRecordText && screen === 'menu' && menuTab !== 'history' && (
              <div className="text-center text-xs font-bold text-emerald-400">
                {hud.bestRecordText}
              </div>
            )}

            {/* Difficulty selector on main menu */}
            {screen === 'menu' && menuTab !== 'history' && (
              <div>
                <div className="text-xs font-bold text-stone-300 mb-1.5 text-center">اختر مستوى الصعوبة</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((did) => (
                    <button
                      key={did}
                      onClick={() => setCharCfg((prev) => ({ ...prev, difficulty: did }))}
                      className={`py-2 px-1.5 rounded-xl border text-center cursor-pointer transition ${
                        charCfg.difficulty === did
                          ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                          : 'bg-stone-900/80 border-white/10 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      <div className="text-xs font-black">{DIFFICULTIES[did].name}</div>
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-center text-stone-400 mt-1">
                  {DIFFICULTIES[charCfg.difficulty].desc}
                </div>
              </div>
            )}

            {(screen === 'over' || menuTab !== 'history') && (
              <button
                onClick={() => {
                  void requestLandscapeFullscreen();
                  if (screen === 'over') {
                    engine?.reset(engine.worldSeed);
                    engine?.startGame();
                    return;
                  }
                  if (menuTab === 'solo') {
                    handleLeaveRoom();
                    engine?.startNewWithCreator();
                  } else {
                    if (mpSnap.status !== 'connected' && engine) {
                      engine.charCfg = { ...charCfg, name: authUser.username };
                      mpRef.current?.connectAndJoin(
                        {
                          roomId: 'public-1',
                          code: 'PUB001',
                          roomName: 'العالم العام #1',
                          difficulty: charCfg.difficulty,
                          isPublic: true,
                        },
                        () => engine.getLocalNetState()
                      );
                    }
                    engine?.startNewWithCreator();
                  }
                }}
                className={`w-full py-3 rounded-xl font-black text-base shadow-lg cursor-pointer transition ${
                  menuTab === 'multi' && screen === 'menu'
                    ? 'bg-sky-500 hover:bg-sky-400 text-stone-950'
                    : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                }`}
              >
                {screen === 'over'
                  ? 'إعادة اللعب فوراً'
                  : menuTab === 'multi'
                  ? mpSnap.status === 'connected'
                    ? 'دخول العالم مع الروم الآن'
                    : 'دخول العالم أونلاين (الروم العام)'
                  : 'ابدأ اللعب الفردي'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Character Creator Modal */}
      {creatorOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 overflow-y-auto">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-stone-950 border border-white/15 p-4 shadow-2xl flex flex-col gap-3.5">
            <h2 className="text-xl font-black text-amber-400 text-center">صمّم شخصيتك واختر الصعوبة</h2>

            <div className="flex flex-col sm:flex-row gap-4 items-center">
              <canvas
                ref={previewCanvasRef}
                width={116}
                height={116}
                className="rounded-xl border border-white/15 bg-stone-900 shrink-0"
              />
              <div className="flex-1 w-full space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-stone-300 mb-1">الاسم</label>
                  <input
                    type="text"
                    maxLength={18}
                    value={charCfg.name}
                    onChange={(e) => setCharCfg((prev) => ({ ...prev, name: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-stone-900 border border-white/15 text-sm font-bold text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex flex-wrap gap-3">
                  <div>
                    <div className="text-[11px] font-bold text-stone-400 mb-1">البشرة</div>
                    <div className="flex gap-1.5">
                      {SKIN_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={() => setCharCfg((prev) => ({ ...prev, skin: c }))}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            charCfg.skin === c ? 'border-amber-400 scale-110' : 'border-white/20'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-stone-400 mb-1">لون الشعر</div>
                    <div className="flex gap-1.5">
                      {HAIR_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={() => setCharCfg((prev) => ({ ...prev, hair: c }))}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            charCfg.hair === c ? 'border-amber-400 scale-110' : 'border-white/20'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-stone-400 mb-1">لون اللبس</div>
                    <div className="flex gap-1.5">
                      {SHIRT_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={() => setCharCfg((prev) => ({ ...prev, shirt: c }))}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            charCfg.shirt === c ? 'border-amber-400 scale-110' : 'border-white/20'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Hairstyles & Outfit Styles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-xs font-bold text-stone-300 mb-1">شكل الشعر</div>
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_STYLES.map((hs) => (
                    <button
                      key={hs.id}
                      onClick={() => setCharCfg((prev) => ({ ...prev, hairStyle: hs.id }))}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                        charCfg.hairStyle === hs.id
                          ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                          : 'bg-stone-900/80 border-white/10 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      {hs.name}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-stone-300 mb-1">شكل اللبس</div>
                <div className="flex flex-wrap gap-1.5">
                  {OUTFIT_STYLES.map((os) => (
                    <button
                      key={os.id}
                      onClick={() => setCharCfg((prev) => ({ ...prev, outfitStyle: os.id }))}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                        charCfg.outfitStyle === os.id
                          ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                          : 'bg-stone-900/80 border-white/10 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      {os.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Difficulty Selection */}
            <div>
              <div className="text-xs font-bold text-stone-300 mb-1">مستوى الصعوبة</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((did) => (
                  <button
                    key={did}
                    onClick={() => setCharCfg((prev) => ({ ...prev, difficulty: did }))}
                    className={`p-2 rounded-xl border text-right cursor-pointer transition ${
                      charCfg.difficulty === did
                        ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                        : 'bg-stone-900/80 border-white/10 text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{DIFFICULTIES[did].name}</div>
                    <div className="text-[10px] text-stone-400 mt-0.5">{DIFFICULTIES[did].desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-stone-300 mb-1.5">المهنة السابقة</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(JOBS) as JobId[]).map((jid) => (
                  <button
                    key={jid}
                    onClick={() => setCharCfg((prev) => ({ ...prev, job: jid }))}
                    className={`p-2 rounded-xl border text-right cursor-pointer transition ${
                      charCfg.job === jid
                        ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                        : 'bg-stone-900/80 border-white/10 text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{JOBS[jid][0]}</div>
                    <div className="text-[10px] text-stone-400 mt-0.5">{JOBS[jid][1]}</div>
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => {
                void requestLandscapeFullscreen();
                const finalCfg = {
                  ...charCfg,
                  name: charCfg.name.trim() || 'ناجي',
                  done: true,
                };
                engine?.confirmCreator(finalCfg);
              }}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-base cursor-pointer"
            >
              دخول العالم
            </button>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {screen === 'pause' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-stone-950 border border-white/15 p-5 shadow-2xl flex flex-col gap-3">
            <h2 className="text-xl font-black text-amber-400 text-center">إيقاف مؤقت</h2>
            <div className="text-xs text-center text-stone-300 font-semibold">{hud?.pauseSummary}</div>
            <button
              onClick={() => engine?.resume()}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-sm cursor-pointer"
            >
              استئناف اللعب
            </button>
            <button
              onClick={() => {
                if (!engine) return;
                setMuted(engine.toggleMute());
              }}
              className="w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-sm font-bold cursor-pointer"
            >
              {muted ? '🔇 الصوت مكتوم — اضغط للتشغيل' : '🔊 الصوت شغال — اضغط للكتم'}
            </button>
            <button
              onClick={() => {
                if (!engine) return;
                engine.charCfg.done = false;
                engine.reset();
                setCreatorOpen(true);
              }}
              className="w-full py-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-400/35 text-rose-200 text-sm font-bold cursor-pointer"
            >
              لعبة جديدة
            </button>
          </div>
        </div>
      )}

      {/* Loot Container Modal */}
      {loot && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-stone-950/95 border border-amber-400/35 p-4 shadow-2xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-amber-300">{CNAME[loot.kind]}</h3>
              <button
                onClick={() => engine?.closeLoot()}
                className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>

            <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
              {(loot.loot || []).map((k, idx) => (
                <div
                  key={`${k}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-stone-900 border border-white/10"
                >
                  <span className="text-sm font-bold text-stone-100">{LN[k] || k}</span>
                  <button
                    onClick={() => engine?.takeLoot(idx)}
                    className="px-3 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    خذ
                  </button>
                </div>
              ))}
              {(!loot.loot || loot.loot.length === 0) && (
                <div className="text-center text-xs text-stone-400 py-4">الحاوية فارغة</div>
              )}
            </div>

            {loot.loot && loot.loot.length > 0 && (
              <button
                onClick={() => engine?.takeAllLoot()}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold cursor-pointer"
              >
                خذ الكل
              </button>
            )}
          </div>
        </div>
      )}

      {/* Garage Workshop Modal */}
      {garage && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-stone-950/95 border border-amber-400/40 p-5 shadow-2xl flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-amber-300">🔧 ورشة الكراج</h3>
                <div className="text-xs font-bold text-stone-300">{garage.car.typeName}</div>
              </div>
              <div className="text-xs font-bold text-amber-200 bg-stone-900 px-3 py-1.5 rounded-lg border border-white/10">
                🔩 قطع غيار: {garage.scrap} · ⛽ جراكن: {garage.fuelCans}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-stone-900/90 border border-white/10 space-y-1.5">
              <Bar
                label="الهيكل"
                pct={(garage.car.hp / garage.car.maxHp) * 100}
                color="#38bdf8"
                text={`${Math.ceil(garage.car.hp)}/${garage.car.maxHp}`}
              />
              <Bar
                label="البنزين"
                pct={(garage.car.fuel / garage.car.maxFuel) * 100}
                color="#f59f00"
                text={`${Math.ceil(garage.car.fuel)}/${garage.car.maxFuel}`}
              />
              <Bar
                label="الزجاج"
                pct={(garage.car.gl / GLASS) * 100}
                color="#a5f3fc"
                text={`${Math.ceil((garage.car.gl / GLASS) * 100)}%`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => engine?.garageRepair()}
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
              >
                🔨 تصليح شامل (1 🔩)
              </button>
              <button
                onClick={() => engine?.garageRefuel()}
                className="py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
              >
                ⛽ تعبئة وقود (1 ⛽/🔩)
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-bold text-stone-300">ترقيات المركبة</div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => engine?.garageUpgrade('armor')}
                  className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-center cursor-pointer"
                >
                  <div className="text-xs font-extrabold text-sky-300">🛡 تصفيح</div>
                  <div className="text-[10px] text-stone-400">مستوى {garage.car.upg.armor}/3</div>
                  <div className="text-[10px] text-amber-300 font-bold">2 🔩</div>
                </button>
                <button
                  onClick={() => engine?.garageUpgrade('turbo')}
                  className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-center cursor-pointer"
                >
                  <div className="text-xs font-extrabold text-rose-300">⚡ تيربو</div>
                  <div className="text-[10px] text-stone-400">مستوى {garage.car.upg.turbo}/3</div>
                  <div className="text-[10px] text-amber-300 font-bold">2 🔩</div>
                </button>
                <button
                  onClick={() => engine?.garageUpgrade('tank')}
                  className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-center cursor-pointer"
                >
                  <div className="text-xs font-extrabold text-amber-300">🛢 تانك كبير</div>
                  <div className="text-[10px] text-stone-400">مستوى {garage.car.upg.tank}/3</div>
                  <div className="text-[10px] text-amber-300 font-bold">1 🔩</div>
                </button>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-stone-300 mb-1.5">طلاء السيارة</div>
              <div className="flex flex-wrap gap-2">
                {CAR_RESPRAY_COLORS.map((col) => (
                  <button
                    key={col}
                    onClick={() => engine?.garagePaint(col)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      garage.car.color === col ? 'border-amber-400 scale-110' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            </div>

            <button
              onClick={() => engine?.closeGarage()}
              className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold cursor-pointer"
            >
              إغلاق الورشة
            </button>
          </div>
        </div>
      )}

      {/* Gang Training & Upgrade Modal */}
      {trainingModal && (
        <TrainingModal
          modal={trainingModal}
          onStartTraining={(memberId, skill) => engine?.startTrainingMission(memberId, skill)}
          onClose={() => engine?.closeTrainingModal()}
        />
      )}

      {/* NPC / HQ / Army Dialog Modal */}
      {dialog && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md rounded-2xl bg-stone-950/95 border border-white/20 p-5 shadow-2xl flex flex-col gap-3">
            <div className="text-sm font-extrabold text-amber-300 leading-relaxed">{dialog.title}</div>
            <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto">
              {dialog.options.map((opt, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    engine?.closeDialog();
                    opt.action();
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-right text-xs font-bold text-stone-100 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>{opt.label}</span>
                  <span className="text-[10px] text-stone-400 font-mono shrink-0">{idx + 1}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
