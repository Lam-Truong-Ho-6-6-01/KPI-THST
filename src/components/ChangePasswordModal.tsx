import { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { createCredentialPair, verifyPassword } from '../lib/auth';
import { gasCall, isGasConnected } from '../lib/gasClient';
import type { KpiUser } from '../types/kpi';

interface ChangePasswordModalProps {
  user: KpiUser;
  forced?: boolean;
  onClose: () => void;
  onPasswordChanged: (email: string, Salt: string, MatKhauHash: string) => void;
}

export function ChangePasswordModal({
  user,
  forced,
  onClose,
  onPasswordChanged,
}: ChangePasswordModalProps) {
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!oldPass || !newPass || !confirmPass) {
      setError('Vui lòng điền đầy đủ thông tin.');
      return;
    }
    if (newPass.length < 6) {
      setError('Mật khẩu mới cần có ít nhất 6 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSaving(true);
    try {
      if (isGasConnected()) {
        const res = await gasCall<{ ok: boolean; message?: string }>('changeOwnPassword', {
          oldPass,
          newPass,
        });
        if (!res || !res.ok) {
          setError(res?.message || 'Không thể đổi mật khẩu. Vui lòng thử lại.');
          return;
        }
        onPasswordChanged(user.Email, '', '');
        onClose();
        return;
      }

      const ok = await verifyPassword(oldPass, user.Salt, user.MatKhauHash);
      if (!ok) {
        setError('Mật khẩu hiện tại chưa đúng.');
        return;
      }
      const { Salt, MatKhauHash } = await createCredentialPair(newPass);
      onPasswordChanged(user.Email, Salt, MatKhauHash);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi mật khẩu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Đổi mật khẩu</h3>
            <p className="text-xs text-slate-500">{user.Email}</p>
          </div>
          {!forced && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {forced && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Tài khoản của bạn đang dùng mật khẩu tạm do quản trị viên cấp. Vui lòng đổi sang mật khẩu riêng trước khi sử dụng.
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            Mật khẩu hiện tại
            <div className="relative">
              <input
                type={showOld ? 'text' : 'password'}
                value={oldPass}
                onChange={(e) => {
                  setOldPass(e.target.value);
                  setError('');
                }}
                className="h-9 w-full rounded-lg border border-slate-300 pl-3 pr-9 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowOld((v) => !v)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showOld ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showOld ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            Mật khẩu mới (tối thiểu 6 ký tự)
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                value={newPass}
                onChange={(e) => {
                  setNewPass(e.target.value);
                  setError('');
                }}
                className="h-9 w-full rounded-lg border border-slate-300 pl-3 pr-9 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showNew ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            Nhập lại mật khẩu mới
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                value={confirmPass}
                onChange={(e) => {
                  setConfirmPass(e.target.value);
                  setError('');
                }}
                className="h-9 w-full rounded-lg border border-slate-300 pl-3 pr-9 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showConfirm ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            {!forced && (
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="h-9 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
