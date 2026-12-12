import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { MasterProfile } from '../types/schedule';
import { authService } from '../services/authService';

interface MasterAuthModalProps {
  open: boolean;
  master: MasterProfile | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function MasterAuthModal({
  open,
  master,
  onClose,
  onSuccess,
}: MasterAuthModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const isLocal = authService.readonlyMode === 'local';

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('กรุณากรอกอีเมลและรหัสผ่าน');
      return;
    }
    try {
      setBusy(true);
      await authService.signInWithEmail(email, password);
      onSuccess('เข้าสู่ระบบ Master เรียบร้อย');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    try {
      setBusy(true);
      await authService.signInWithGoogle();
      onSuccess('เข้าสู่ระบบ Master ด้วย Google เรียบร้อย');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    try {
      setBusy(true);
      await authService.signOut();
      onSuccess('ออกจากโหมด Master แล้ว');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ออกจากระบบไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleEnableLocalDemo = () => {
    authService.setLocalDemoMaster(true);
    onSuccess('เปิดโหมด Master (Local Demo) แล้ว');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-slate-200 sm:max-w-md sm:rounded-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between border-b border-slate-100 bg-slate-50/90 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                master
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#1B365D] text-white'
              }`}
            >
              {master ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <KeyRound className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 id="master-auth-title" className="text-base font-bold text-slate-900">
                {master ? 'โหมดผู้ดูแล (Master)' : 'เข้าสู่ระบบ Master'}
              </h2>
              <p className="text-xs text-slate-500">
                {master
                  ? 'สามารถอนุมัติคำขอ แก้ไขเวรทันที และจัดการตาราง Fix'
                  : 'สำหรับผู้ดูแลตารางเวรเท่านั้น (แพทย์ทั่วไปไม่ต้องเข้าสู่ระบบ)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-700"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {master ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>ยืนยันสิทธิ์ Master แล้ว</span>
                </div>
                <div className="mt-2 space-y-0.5 text-xs text-emerald-800">
                  {master.name && <p>ชื่อ: {master.name}</p>}
                  {master.email && <p>บัญชี: {master.email}</p>}
                  {master.medicalLicense && <p>เลข ว.: {master.medicalLicense}</p>}
                </div>
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                disabled={busy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-[0.99] disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {busy ? 'กำลังออกจากระบบ...' : 'ออกจากโหมด Master'}
              </button>
            </div>
          ) : isLocal ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-amber-50 p-3.5 text-xs text-amber-900 ring-1 ring-amber-200">
                กำลังทำงานในโหมด <strong>Local Storage</strong> (ยังไม่ได้เชื่อมต่อ Firebase)
                สามารถทดลองเปิดโหมด Master เพื่อทดสอบการอนุมัติคำขอและแก้ไขตาราง Fix ได้ทันที
              </div>
              <button
                type="button"
                onClick={handleEnableLocalDemo}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B365D] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.99]"
              >
                <ShieldCheck className="h-4 w-4" />
                เปิดโหมด Master (Local Demo)
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Primary: Google / Gmail Sign-In */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#1B365D] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-50"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs font-bold text-[#1B365D]">
                  G
                </span>
                <span>
                  {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google (Gmail)'}
                </span>
              </button>

              <p className="text-center text-[11px] text-slate-500">
                หากเปิดลิงก์จากใน LINE แนะนำให้กดมุมขวาบน &ldquo;เปิดในเบราว์เซอร์เริ่มต้น (Safari / Chrome)&rdquo; เพื่อเข้าสู่ระบบ Google
              </p>

              {/* Secondary collapsible Email/Password fallback */}
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEmailForm((prev) => !prev)}
                  className="w-full py-1 text-center text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {showEmailForm
                    ? 'ซ่อนฟอร์มอีเมล/รหัสผ่าน'
                    : 'หรือเข้าสู่ระบบด้วยอีเมล / รหัสผ่าน'}
                </button>

                {showEmailForm && (
                  <form onSubmit={handleEmailSignIn} className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="master-email-input"
                        className="block text-sm font-medium text-slate-700"
                      >
                        อีเมล Master
                      </label>
                      <input
                        id="master-email-input"
                        type="email"
                        autoComplete="username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="master@example.com"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:text-sm"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="master-password-input"
                        className="block text-sm font-medium text-slate-700"
                      >
                        รหัสผ่าน
                      </label>
                      <input
                        id="master-password-input"
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:text-sm"
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {busy ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบด้วยรหัสผ่าน'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Safe-area bottom padding */}
        <div className="h-[env(safe-area-inset-bottom)] shrink-0 bg-white sm:hidden" />
      </div>
    </div>
  );
}
