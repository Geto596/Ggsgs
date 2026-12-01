import React, { useState } from 'react';
import { Download, ExternalLink, Smartphone, WifiOff, X, CheckCircle2 } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canInstallNative, isInstalled, isIOS, isEmbedded, promptInstall } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);

  if (isInstalled) {
    return compact ? null : (
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-500/35 text-emerald-300 text-xs font-bold">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>مثبّت كتطبيق أندرويد</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (canInstallNative) {
      const ok = await promptInstall();
      if (ok) return;
    }
    setModalOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'px-2.5 py-1.5 rounded-lg bg-emerald-700/90 hover:bg-emerald-600 text-white border border-emerald-400/40 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer'
            : 'w-full py-2.5 px-4 rounded-xl bg-gradient-to-l from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-extrabold text-sm border border-emerald-400/40 shadow-lg flex items-center justify-center gap-2 transition cursor-pointer'
        }
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>{compact ? 'تثبيت APK' : '📲 تثبيت اللعبة على أندرويد (WebAPK / APK)'}</span>
      </button>

      {modalOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-emerald-500/35 bg-stone-950 p-5 text-stone-100 shadow-2xl space-y-3.5"
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-300 font-black text-base">
                <Smartphone className="w-5 h-5" />
                <span>تثبيت تطبيق «آخر الناجين» للأندرويد</span>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {canInstallNative ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await promptInstall();
                  if (ok) setModalOpen(false);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تثبيت الآن كـ WebAPK على الجهاز</span>
              </button>
            ) : isIOS ? (
              <div className="rounded-xl bg-stone-900/90 border border-white/10 p-3 text-xs leading-relaxed text-stone-200 space-y-1.5">
                <div className="font-bold text-amber-300">على أجهزة iOS / Safari:</div>
                <p>1. اضغط على زر المشاركة في المتصفح ثم اختر «إضافة إلى الشاشة الرئيسية».</p>
                <p>2. ستفتح اللعبة بشاشة كاملة وتعمل أوفلاين بدون شريط المتصفح.</p>
              </div>
            ) : (
              <div className="rounded-xl bg-stone-900/90 border border-white/10 p-3 text-xs leading-relaxed text-stone-200 space-y-2">
                <div className="font-bold text-emerald-300">طريقة التثبيت الفوري (Android WebAPK):</div>
                <p>1. افتح اللعبة في تبويب مستقل بمتصفح Chrome على هاتفك الأندرويد.</p>
                <p>2. من قائمة المتصفح (⋮) اختر «تثبيت التطبيق / Install App» — يُنشئ Chrome حزمة WebAPK حقيقية على جهازك تعمل بالوضع الكامل وأوفلاين.</p>
                {isEmbedded && (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح في تبويب مستقل لتفعيل التثبيت المباشر</span>
                  </a>
                )}
              </div>
            )}

            <div className="rounded-xl bg-black/50 border border-white/10 p-3 text-[11px] text-stone-300 space-y-1">
              <div className="font-bold text-amber-300">لبناء ملف .apk مستقل عبر Android Studio / Capacitor:</div>
              <p>تم تضمين إعدادات Capacitor وسكربت البناء الجاهز في المشروع لتوليد ملف app-debug.apk عند البناء محلياً مع Android SDK.</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] px-3.5 py-2 rounded-xl bg-amber-950/95 border border-amber-500/50 text-amber-200 text-xs font-extrabold flex items-center gap-2 shadow-xl"
      dir="rtl"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>أنت تلعب الآن أوفلاين (اللعب الفردي يعمل بالكامل)</span>
    </div>
  );
}
