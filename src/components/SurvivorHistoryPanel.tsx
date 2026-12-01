import React from 'react';
import type { SurvivorRecord } from '../game/types';

interface SurvivorHistoryPanelProps {
  records: SurvivorRecord[];
  loading: boolean;
  onRefresh: () => void;
  onClearLocal: () => void;
  onClose?: () => void;
}

function formatArabicDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ar-EG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const SurvivorHistoryPanel: React.FC<SurvivorHistoryPanelProps> = ({
  records,
  loading,
  onRefresh,
  onClearLocal,
  onClose,
}) => {
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-stone-900/90 border border-white/10 p-3.5 text-right">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-sm font-black text-amber-300">📜 تاريخ الناجين وسجل الإنجازات</h3>
          <p className="text-[11px] text-stone-400">أفضل محاولات البقاء المسجلة محلياً وعلى السيرفر</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-white/10 text-[11px] font-bold text-stone-200 cursor-pointer disabled:opacity-50"
          >
            {loading ? 'جاري التحديث...' : '↻ تحديث'}
          </button>
          {records.length > 0 && (
            <button
              onClick={onClearLocal}
              className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/30 text-[11px] font-bold text-rose-200 cursor-pointer"
              title="مسح السجل المحلي فقط"
            >
              مسح المحلي
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-bold text-stone-300 cursor-pointer"
            >
              رجوع
            </button>
          )}
        </div>
      </div>

      {records.length === 0 ? (
        <div className="py-6 text-center text-xs text-stone-400 bg-stone-950/60 rounded-lg border border-white/5">
          لا توجد سجلات نجاة بعد — ابدأ رحلتك الأولى لتُسجل نتيجتك هنا!
        </div>
      ) : (
        <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-0.5">
          {records.map((rec, idx) => {
            const rank = idx + 1;
            const badgeStyle =
              rank === 1
                ? 'bg-amber-500 text-stone-950 border-amber-300'
                : rank === 2
                ? 'bg-stone-300 text-stone-950 border-white'
                : rank === 3
                ? 'bg-amber-700 text-amber-100 border-amber-500'
                : 'bg-stone-800 text-stone-300 border-white/10';

            return (
              <div
                key={rec.id}
                className="p-2.5 rounded-xl bg-stone-950/85 border border-white/10 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-black shrink-0 ${badgeStyle}`}
                    >
                      #{rank}
                    </span>
                    <span className="text-sm font-extrabold text-stone-100 truncate">{rec.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-800 text-amber-300 font-bold shrink-0">
                      {rec.jobName}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-400/30 text-sky-200 font-bold shrink-0">
                      {rec.difficultyName}
                    </span>
                  </div>
                  <span className="text-[10px] text-stone-500 shrink-0">{formatArabicDate(rec.dateIso)}</span>
                </div>

                <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px]">
                  <span className="text-emerald-300 font-bold">⏱ {rec.timeSurvived}</span>
                  <span className="text-amber-300 font-bold">📅 اليوم {rec.day}</span>
                  <span className="text-rose-300 font-bold">☠ {rec.kills} قتيل</span>
                  {rec.gangName && <span className="text-violet-300 font-bold">🏴 {rec.gangName}</span>}
                  {rec.baseBuilt && <span className="text-lime-300 font-bold">🏠 مقر محصن</span>}
                </div>

                <div className="text-[11px] text-stone-400">
                  السبب: <span className="text-stone-300">{rec.cause}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
