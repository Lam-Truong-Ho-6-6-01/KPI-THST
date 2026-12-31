import { useState } from 'react';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { ORG_INFO } from '../data/kpiData';
import { verifyPassword } from '../lib/auth';
import { gasCall, isGasConnected, mapGasUser } from '../lib/gasClient';
import { isValidSchoolEmail } from '../lib/kpiEngine';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import type { KpiUser } from '../types/kpi';

interface LoginViewProps {
  users: KpiUser[];
  onLoginSuccess: (user: KpiUser, token?: string) => void;
}

export function LoginView({ users, onLoginSuccess }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const em = email.trim().toLowerCase();
    if (!em || !password) {
      setError('Vui lòng nhập đầy đủ Email và Mật khẩu.');
      return;
    }
    if (!isValidSchoolEmail(em)) {
      setError(
        'Vui lòng đăng nhập bằng email giáo dục Sóc Trăng (...thsoctrang@cantho.edu.vn) hoặc tài khoản quản trị được cấp.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isGasConnected()) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res = await gasCall<any>('loginUser', { email: em, password }, '');
        if (!res || !res.ok || !res.user || !res.token) {
          setError(res?.message || 'Đăng nhập chưa thành công. Vui lòng kiểm tra lại.');
          return;
        }
        onLoginSuccess(mapGasUser(res.user), String(res.token));
        return;
      }

      const target = users.find((u) => u.Email.toLowerCase() === em);
      if (!target) {
        setError('Tài khoản không tồn tại. Vui lòng liên hệ quản trị viên để được cấp quyền.');
        return;
      }
      if (target.TrangThai !== 'ACTIVE') {
        setError('Tài khoản đang bị tạm khóa. Vui lòng liên hệ quản trị viên.');
        return;
      }
      const ok = await verifyPassword(password, target.Salt, target.MatKhauHash);
      if (!ok) {
        setError('Mật khẩu chưa chính xác. Vui lòng thử lại.');
        return;
      }
      onLoginSuccess(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ đăng nhập.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="relative w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white p-7">
        {submitting && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/85 backdrop-blur-[2px]"
          >
            <div className="h-11 w-11 animate-spin rounded-full border-[3.5px] border-blue-100 border-t-blue-700" />
            <div className="text-center">
              <div className="text-sm font-semibold text-slate-900">Đang đăng nhập...</div>
              <div className="mt-0.5 text-xs text-slate-500">Vui lòng chờ giây lát</div>
            </div>
          </div>
        )}
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src={`${import.meta.env.BASE_URL}school-logo.png`}
            alt="Logo Trường Tiểu học Sóc Trăng"
            className="mb-3 h-20 w-20 object-contain"
          />
          <div className="text-sm font-semibold text-blue-700">{ORG_INFO.appName}</div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Đăng nhập hệ thống
          </h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            Email tài khoản
            <input
              type="email"
              autoComplete="username"
              disabled={submitting}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              placeholder="ten.thsoctrang@cantho.edu.vn"
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            Mật khẩu
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                disabled={submitting}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Nhập mật khẩu được cấp"
                className="h-10 w-full rounded-lg border border-slate-300 pl-3 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowPass((s) => !s)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 disabled:opacity-50"
                aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-75"
          >
            {submitting ? (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white"
                aria-hidden="true"
              />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>

        <div className="mt-4 empty:hidden">
          <PWAInstallButton variant="login" />
        </div>
      </div>
      <OfflineIndicator />
    </div>
  );
}
