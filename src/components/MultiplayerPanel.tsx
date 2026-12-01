import React, { useState } from 'react';
import type { MultiplayerRoomInfo } from '../game/types';
import type { JoinRoomParams, MultiplayerSnapshot } from '../net/multiplayer';

interface MultiplayerLobbyCardProps {
  mp: MultiplayerSnapshot;
  rooms: MultiplayerRoomInfo[];
  loadingRooms: boolean;
  difficulty: string;
  onRefreshRooms: () => void;
  onCreateAndJoinRoom: (roomName: string, isPublic: boolean) => Promise<void> | void;
  onJoinByCode: (code: string) => Promise<void> | void;
  onJoinRoom: (params: JoinRoomParams) => void;
  onLeaveRoom: () => void;
  onCopyCode: (code: string) => void;
}

const STATUS_BADGE: Record<MultiplayerSnapshot['status'], { text: string; cls: string }> = {
  offline: { text: 'غير متصل', cls: 'bg-stone-800 text-stone-300 border-white/10' },
  connecting: { text: 'جاري الاتصال...', cls: 'bg-amber-950 text-amber-200 border-amber-400/40' },
  connected: { text: 'متصل بالروم', cls: 'bg-emerald-950 text-emerald-200 border-emerald-400/40' },
  error: { text: 'خطأ في الاتصال', cls: 'bg-rose-950 text-rose-200 border-rose-400/40' },
};

export const MultiplayerLobbyCard: React.FC<MultiplayerLobbyCardProps> = ({
  mp,
  rooms,
  loadingRooms,
  difficulty,
  onRefreshRooms,
  onCreateAndJoinRoom,
  onJoinByCode,
  onJoinRoom,
  onLeaveRoom,
  onCopyCode,
}) => {
  const [newRoomName, setNewRoomName] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [joiningCode, setJoiningCode] = useState(false);
  const badge = STATUS_BADGE[mp.status];

  const handleCreate = async () => {
    setCreating(true);
    await onCreateAndJoinRoom(newRoomName.trim(), isPublic);
    setCreating(false);
    setNewRoomName('');
  };

  const handleJoinCode = async () => {
    const clean = inviteCodeInput.trim().toUpperCase();
    if (!clean) return;
    setJoiningCode(true);
    await onJoinByCode(clean);
    setJoiningCode(false);
  };

  return (
    <div className="p-3.5 rounded-xl bg-stone-900/90 border border-sky-400/25 flex flex-col gap-3 text-right">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-black text-sky-300">🌐 اللعب الجماعي (رومات أونلاين)</span>
          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}>
            {badge.text}
          </span>
        </div>
        <button
          type="button"
          onClick={onRefreshRooms}
          disabled={loadingRooms}
          className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-white/10 text-[11px] font-bold text-stone-200 cursor-pointer disabled:opacity-50"
        >
          {loadingRooms ? '...' : '↻ تحديث الرومات'}
        </button>
      </div>

      {mp.status === 'connected' && mp.roomName ? (
        <div className="p-3 rounded-xl bg-emerald-950/65 border border-emerald-400/40 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs font-bold text-emerald-100">
              أنت داخل: <span className="text-amber-300 font-black">{mp.roomName}</span>{' '}
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/40 text-sky-200">
                {mp.isPublic ? '🌍 عامة' : '🔒 خاصة'}
              </span>
            </div>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-2.5 py-1 rounded-lg bg-rose-900 hover:bg-rose-800 text-[11px] font-bold text-rose-100 cursor-pointer shrink-0"
            >
              مغادرة الروم
            </button>
          </div>

          {/* Invite Code Share Box */}
          {mp.roomCode && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-stone-950/85 border border-amber-400/35">
              <div className="text-xs text-stone-300">
                كود الدعوة لصديقك:{' '}
                <span className="font-mono font-black text-amber-300 tracking-widest text-sm">
                  {mp.roomCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onCopyCode(mp.roomCode!)}
                className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-black cursor-pointer shrink-0"
              >
                📋 نسخ الكود
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-1">
            <span className="text-[11px] text-stone-300 font-bold">اللاعبون ({mp.players.length}):</span>
            {mp.players.map((pl) => (
              <span
                key={pl.id}
                className="px-2 py-0.5 rounded bg-stone-900 border border-white/10 text-[11px] font-bold text-sky-200"
              >
                {pl.name}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Create Room Section (Public or Private with Invite Code) */}
          <div className="p-2.5 rounded-xl bg-stone-950/80 border border-white/10 flex flex-col gap-2">
            <div className="text-xs font-extrabold text-amber-300">➕ إنشاء روم جديدة</div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={28}
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="اسم الروم (اختياري)..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-white/15 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreate()}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-black cursor-pointer shrink-0 disabled:opacity-50"
              >
                {creating ? '...' : 'إنشاء ودخول'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                  isPublic
                    ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                    : 'bg-stone-900 border-white/10 text-stone-400 hover:bg-stone-800'
                }`}
              >
                🌍 عام (يظهر في القائمة)
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                  !isPublic
                    ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                    : 'bg-stone-900 border-white/10 text-stone-400 hover:bg-stone-800'
                }`}
              >
                🔒 خاص (بدعوة كود فقط)
              </button>
            </div>
          </div>

          {/* Join by Invite Code */}
          <div className="p-2.5 rounded-xl bg-stone-950/80 border border-white/10 flex flex-col gap-1.5">
            <div className="text-xs font-extrabold text-sky-300">🎟 الانضمام عبر كود دعوة</div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={12}
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                placeholder="أدخل كود الدعوة (مثلاً A7K9M2)..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-white/15 text-xs font-mono tracking-wider text-white placeholder:text-stone-500 focus:outline-none focus:border-sky-400 uppercase"
              />
              <button
                type="button"
                disabled={joiningCode || !inviteCodeInput.trim()}
                onClick={() => void handleJoinCode()}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-black cursor-pointer shrink-0 disabled:opacity-50"
              >
                {joiningCode ? '...' : 'دخول بالكود'}
              </button>
            </div>
          </div>

          {/* Public Rooms List */}
          <div className="flex flex-col gap-1.5">
            <div className="text-xs font-bold text-stone-300">🌍 قائمة الرومات العامة ({rooms.length})</div>
            <div className="flex flex-col gap-1.5 max-h-32 overflow-y-auto">
              {rooms.length === 0 ? (
                <div className="text-center text-[11px] text-stone-500 py-3 bg-stone-950/60 rounded-lg">
                  لا توجد رومات عامة حالياً — أنشئ أول روم!
                </div>
              ) : (
                rooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-stone-950/80 border border-white/10"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-bold text-stone-100 truncate">{r.name}</span>
                      <span className="text-[10px] font-mono text-amber-300/90 bg-stone-900 px-1.5 py-0.5 rounded shrink-0">
                        {r.code}
                      </span>
                      <span className="text-[10px] text-sky-300 font-bold shrink-0">
                        👥 {r.playerCount}/{r.maxPlayers}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onJoinRoom({
                          roomId: r.id,
                          code: r.code,
                          roomName: r.name,
                          difficulty,
                          isPublic: true,
                        })
                      }
                      className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                    >
                      انضمام
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

interface MultiplayerOverlayProps {
  mp: MultiplayerSnapshot;
  isBoss: boolean;
  hasBase: boolean;
  inRemoteTeam: boolean;
  localTeamId: string | null;
  onDeclareLeader: () => void;
  onRequestJoinBoss: (bossId: string, bossName: string) => void;
  onInvitePlayer: (playerId: string, playerName: string) => void;
  onLeaveGang: () => void;
  onRespondPrompt: (accept: boolean) => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
  onCopyCode: (code: string) => void;
}

export const MultiplayerOverlay: React.FC<MultiplayerOverlayProps> = ({
  mp,
  isBoss,
  hasBase,
  inRemoteTeam,
  localTeamId,
  onDeclareLeader,
  onRequestJoinBoss,
  onInvitePlayer,
  onLeaveGang,
  onRespondPrompt,
  onSendChat,
  onLeaveRoom,
  onCopyCode,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [text, setText] = useState('');

  if (mp.status === 'offline' && !mp.roomId) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendChat(text);
    setText('');
  };

  return (
    <div className="fixed bottom-3 left-3 z-25 flex flex-col items-start gap-2 pointer-events-auto max-w-[310px]">
      {mp.pendingPrompt && (
        <div className="w-76 rounded-xl bg-stone-950/95 border border-emerald-400/60 p-3 shadow-2xl flex flex-col gap-2 text-right backdrop-blur-sm">
          <div className="text-xs font-extrabold text-emerald-300 leading-relaxed">
            {mp.pendingPrompt.kind === 'request'
              ? `🏴 اللاعب ${mp.pendingPrompt.fromName} يطلب الانضمام إلى تيمك (${mp.pendingPrompt.gangName})`
              : `📨 القائد ${mp.pendingPrompt.fromName} يدعوك للانضمام لعصابة ${mp.pendingPrompt.gangName}`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRespondPrompt(true)}
              className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
            >
              قبول ✅
            </button>
            <button
              type="button"
              onClick={() => onRespondPrompt(false)}
              className="flex-1 py-1.5 rounded-lg bg-rose-900 hover:bg-rose-800 text-rose-100 text-xs font-black cursor-pointer"
            >
              رفض ❌
            </button>
          </div>
        </div>
      )}

      {drawerOpen && (
        <div className="w-76 rounded-xl bg-stone-950/92 border border-sky-400/35 p-3 shadow-2xl flex flex-col gap-2 text-right backdrop-blur-sm">
          <div className="flex items-center justify-between border-b border-white/10 pb-1.5 gap-2">
            <span className="text-xs font-black text-sky-300 truncate">
              🌐 {mp.roomName || mp.roomId}
            </span>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-2 py-0.5 rounded bg-rose-950 hover:bg-rose-900 border border-rose-500/30 text-[10px] font-bold text-rose-200 cursor-pointer shrink-0"
            >
              مغادرة
            </button>
          </div>

          {mp.roomCode && (
            <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-stone-900 border border-amber-400/30">
              <span className="text-[11px] text-stone-300">
                الكود: <strong className="font-mono text-amber-300">{mp.roomCode}</strong>
              </span>
              <button
                type="button"
                onClick={() => onCopyCode(mp.roomCode!)}
                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 text-[10px] font-black cursor-pointer"
              >
                نسخ
              </button>
            </div>
          )}

          {/* Team / Gang leadership action (requires HQ) */}
          {!isBoss && !inRemoteTeam && (
            <button
              type="button"
              onClick={onDeclareLeader}
              className={`w-full py-1.5 px-2 rounded-lg border text-[11px] font-extrabold cursor-pointer ${
                hasBase
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/45 text-amber-200'
                  : 'bg-amber-950/35 hover:bg-amber-950/55 border-amber-400/25 text-amber-300/75'
              }`}
            >
              {hasBase ? '👑 تأسيس تيم / قيادة خاصة' : '🏠 ابنِ مقراً لتأسيس عصابة / تيم'}
            </button>
          )}
          {inRemoteTeam && (
            <button
              type="button"
              onClick={onLeaveGang}
              className="w-full py-1.5 px-2 rounded-lg bg-rose-950/75 hover:bg-rose-900 border border-rose-400/35 text-[11px] font-extrabold text-rose-200 cursor-pointer"
            >
              🚪 مغادرة التيم الحالي
            </button>
          )}

          <div className="flex flex-col gap-1 max-h-28 overflow-y-auto">
            {mp.players.map((rp) => {
              const isMe = rp.id === mp.playerId;
              const isMate = Boolean(localTeamId && rp.teamId && rp.teamId === localTeamId);
              return (
                <div
                  key={rp.id}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg border text-[11px] ${
                    isMe
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      : isMate
                      ? 'bg-emerald-950/70 border-emerald-400/45 text-emerald-200'
                      : 'bg-sky-950/55 border-sky-400/25 text-sky-100'
                  }`}
                >
                  <span className="font-bold truncate">
                    {rp.isBoss ? '👑 ' : ''}
                    {rp.name} {rp.gangName ? `[${rp.gangName}]` : ''}
                    {isMate && !isMe ? ' ✓' : ''}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isMe && rp.isBoss && !isMate && (
                      <button
                        type="button"
                        onClick={() => onRequestJoinBoss(rp.id, rp.name)}
                        className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black cursor-pointer"
                      >
                        🏴 انضمام
                      </button>
                    )}
                    {!isMe && isBoss && !isMate && (
                      <button
                        type="button"
                        onClick={() => onInvitePlayer(rp.id, rp.name)}
                        className="px-1.5 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-black cursor-pointer"
                      >
                        📨 دعوة
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col gap-1 max-h-24 overflow-y-auto bg-black/40 rounded-lg p-2 border border-white/5 text-[11px]">
            {mp.chat.length === 0 ? (
              <div className="text-stone-500 text-center py-1">لا توجد رسائل بعد</div>
            ) : (
              mp.chat.map((c) => (
                <div key={c.id} className="leading-snug">
                  <span className="font-extrabold text-sky-300">{c.senderName}: </span>
                  <span className="text-stone-200 break-words">{c.text}</span>
                </div>
              ))
            )}
          </div>

          <form onSubmit={submit} className="flex items-center gap-1">
            <input
              type="text"
              maxLength={140}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="اكتب رسالة للفريق..."
              className="flex-1 px-2 py-1 rounded-lg bg-stone-900 border border-white/15 text-[11px] text-white placeholder:text-stone-500 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              إرسال
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setDrawerOpen((v) => !v)}
        className="px-3 py-1.5 rounded-xl bg-stone-950/88 border border-sky-400/40 hover:bg-stone-900 text-xs font-extrabold text-sky-200 shadow-lg flex items-center gap-2 cursor-pointer"
      >
        <span
          className={`w-2 h-2 rounded-full ${
            mp.status === 'connected' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
          }`}
        />
        <span>أونلاين ({mp.players.length})</span>
        {mp.roomCode && <span className="font-mono text-[10px] text-amber-300">#{mp.roomCode}</span>}
        <span className="text-[10px] text-stone-400">{drawerOpen ? '▼' : '💬'}</span>
      </button>
    </div>
  );
};
