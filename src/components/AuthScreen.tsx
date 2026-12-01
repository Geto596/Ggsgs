import React, { useState } from 'react';
import type { AuthUser } from '../game/types';
import { loginAccount, registerAccount } from '../net/multiplayer';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = username.trim();
    if (cleanName.length < 2) {
      setError('يجب أن يكون الاسم حرفين على الأقل');
      return;
    }
    if (password.length < 4) {
      setError('كلمة المرور يجب أن تكون 4 أحرف على الأقل');
      return;
    }

    setBusy(true);
    const res =
      mode === 'register'
        ? await registerAccount(cleanName, password)
        : await loginAccount(cleanName, password);
    setBusy(false);

    if (res.error || !res.user) {
      setError(res.error || 'حدث خطأ غير متوقع');
      return;
    }
    onAuthenticated(res.user);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl bg-stone-950/95 border border-amber-400/25 p-6 shadow-2xl flex flex-col gap-4 text-right">
        <div className="text-center">
          <h1 className="text-3xl font-black text-amber-400 tracking-wide">آخر الناجين</h1>
          <p className="text-xs text-stone-300 mt-1.5">
            سجّل دخولك باسم فريد وكلمة مرور فقط (بدون إيميل) للعب الفردي والأونلاين
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-900 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`py-2 rounded-lg text-xs font-black cursor-pointer transition ${
              mode === 'register'
                ? 'bg-amber-500 text-stone-950 shadow'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            ✨ حساب جديد
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2 rounded-lg text-xs font-black cursor-pointer transition ${
              mode === 'login'
                ? 'bg-amber-500 text-stone-950 shadow'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            🔑 تسجيل الدخول
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          <div>
            <label className="block text-xs font-bold text-stone-300 mb-1">اسم اللاعب (فريد لا يتكرر)</label>
            <input
              type="text"
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="اكتب اسمك المميز..."
              autoComplete="username"
              className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-sm font-bold text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-300 mb-1">كلمة المرور</label>
            <input
              type="password"
              maxLength={64}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="4 أحرف على الأقل..."
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-sm font-bold text-white placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/80 border border-rose-500/40 text-xs font-bold text-rose-200 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-sm shadow-lg cursor-pointer transition disabled:opacity-50"
          >
            {busy
              ? 'جاري التحقق...'
              : mode === 'register'
              ? 'إنشاء الحساب والدخول'
              : 'تسجيل الدخول'}
          </button>
        </form>

        <div className="text-[11px] text-center text-stone-400">
          لا يمكن لأي لاعب استخدام نفس اسم لاعب آخر مسجل في السيرفر.
        </div>
      </div>
    </div>
  );
};
