import React from 'react';
import type { GangTrainingSkill, TrainingModalState } from '../game/types';

interface TrainingModalProps {
  modal: TrainingModalState;
  onStartTraining: (memberId: number, skill: GangTrainingSkill) => void;
  onClose: () => void;
}

const ROLE_LABELS: Record<'sniper' | 'medic' | 'guard' | 'none', { label: string; cls: string }> = {
  sniper: { label: '🎯 قناص', cls: 'bg-sky-950/80 border-sky-400/40 text-sky-200' },
  medic: { label: '🩺 مسعف', cls: 'bg-emerald-950/80 border-emerald-400/40 text-emerald-200' },
  guard: { label: '🛡 حارس', cls: 'bg-amber-950/80 border-amber-400/40 text-amber-200' },
  none: { label: '⚔ مقاتل', cls: 'bg-stone-800 border-white/15 text-stone-300' },
};

const STAGE_LABELS: Record<'go' | 'drill' | 'return', string> = {
  go: 'يتجه إلى ساحة التدريب...',
  drill: 'يؤدي التمرين القتالي الآن...',
  return: 'عائد إلى المقر...',
};

function SkillRow({
  label,
  level,
  bonusText,
  color,
}: {
  label: string;
  level: number;
  bonusText: string;
  color: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-bold text-stone-200">{label}</span>
        <span className="font-bold text-stone-400">
          المستوى {level}/5 <span className="text-emerald-300">({bonusText})</span>
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <div
            key={n}
            className="h-2 rounded-sm border border-white/10 transition-colors"
            style={{ backgroundColor: level >= n ? color : 'rgba(255,255,255,0.06)' }}
          />
        ))}
      </div>
    </div>
  );
}

export const TrainingModal: React.FC<TrainingModalProps> = ({
  modal,
  onStartTraining,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-stone-950/95 border border-amber-400/40 p-4 sm:p-5 shadow-2xl flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-amber-300">🏋️ مركز تدريب وترقية أعضاء العصابة</h3>
            <p className="text-xs text-stone-400">
              {modal.gangName} — أرسل أعضاءك في مهام تدريبية ميدانية لرفع مهاراتهم القتالية والحركية
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 cursor-pointer shrink-0"
          >
            إغلاق
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto pr-0.5">
          {modal.members.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-400 bg-stone-900/70 rounded-xl border border-white/10">
              لا يوجد أعضاء في عصابتك حالياً — جنّد ناجين لبدء تدريبهم وترقيتهم!
            </div>
          ) : (
            modal.members.map((m) => {
              const role = ROLE_LABELS[m.tacticalRole] || ROLE_LABELS.none;
              const hpPct = Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100));

              return (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl bg-stone-900/90 border border-white/10 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-stone-100">{m.name}</span>
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${role.cls}`}>
                        {role.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-950 border border-white/10 text-[11px] font-bold text-stone-300">
                        🔫 {m.weaponName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/35 text-amber-200">
                        🏅 المهام المنجزة: {m.training.missionsDone}
                      </span>
                      <span className="text-rose-300">
                        ❤ {m.hp}/{m.maxHp}
                      </span>
                    </div>
                  </div>

                  {/* HP bar */}
                  <div className="h-1.5 w-full rounded-full bg-black/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-500 transition-all"
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>

                  {/* Skills Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <SkillRow
                      label="🎯 دقة التصويب"
                      level={m.training.aim}
                      bonusText={`+${m.training.aim * 12}% ضرر`}
                      color="#38bdf8"
                    />
                    <SkillRow
                      label="⚡ سرعة الجري"
                      level={m.training.speed}
                      bonusText={`+${m.training.speed * 10}% سرعة`}
                      color="#84cc16"
                    />
                    <SkillRow
                      label="🛡 قوة التحمل"
                      level={m.training.endurance}
                      bonusText={`+${m.training.endurance * 25} صحة`}
                      color="#f59e0b"
                    />
                  </div>

                  {/* Active task or dispatch buttons */}
                  {m.activeTask ? (
                    <div className="mt-1 px-3 py-2 rounded-lg bg-amber-950/70 border border-amber-400/40 text-xs font-bold text-amber-200 flex items-center justify-between">
                      <span>⏳ {m.activeTask.label}</span>
                      <span className="text-[11px] text-amber-300">{STAGE_LABELS[m.activeTask.stage]}</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        disabled={m.training.aim >= 5}
                        onClick={() => onStartTraining(m.id, 'aim')}
                        className="py-2 px-2 rounded-lg bg-sky-950/85 hover:bg-sky-900 border border-sky-400/40 text-sky-100 text-xs font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {m.training.aim >= 5 ? '🎯 التصويب مكتمل' : '🎯 تدريب التصويب'}
                      </button>
                      <button
                        disabled={m.training.speed >= 5}
                        onClick={() => onStartTraining(m.id, 'speed')}
                        className="py-2 px-2 rounded-lg bg-lime-950/85 hover:bg-lime-900 border border-lime-400/40 text-lime-100 text-xs font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {m.training.speed >= 5 ? '⚡ الجري مكتمل' : '⚡ تدريب الجري'}
                      </button>
                      <button
                        disabled={m.training.endurance >= 5}
                        onClick={() => onStartTraining(m.id, 'endurance')}
                        className="py-2 px-2 rounded-lg bg-amber-950/85 hover:bg-amber-900 border border-amber-400/40 text-amber-100 text-xs font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {m.training.endurance >= 5 ? '🛡 التحمل مكتمل' : '🛡 تدريب التحمل'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
