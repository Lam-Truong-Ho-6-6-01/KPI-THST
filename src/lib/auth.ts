import type { KpiUser, RoleFlags } from '../types/kpi';

const SESSION_KEY = 'kpi_th_soctrang_session_email_v1';
export const DEMO_DEFAULT_PASSWORD = 'KPI@2026';

export function generateSalt(length = 16): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Minimal deterministic fallback if Web Crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb-${(h >>> 0).toString(16)}`;
}

export async function verifyPassword(
  password: string,
  salt?: string,
  expectedHash?: string
): Promise<boolean> {
  if (!salt || !expectedHash) return false;
  const computed = await hashPassword(password, salt);
  return computed === expectedHash;
}

export async function createCredentialPair(password: string): Promise<{
  Salt: string;
  MatKhauHash: string;
}> {
  const Salt = generateSalt();
  const MatKhauHash = await hashPassword(password, Salt);
  return { Salt, MatKhauHash };
}

export function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = 'ST@';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function getDefaultPermissionsForRole(vaiTro?: string): RoleFlags {
  const r = String(vaiTro || '').toUpperCase();
  const isAdmin = r.includes('ADMIN') || r.includes('QUAN_TRI') || r.includes('QUẢN TRỊ');
  const isPrincipal = isAdmin || r.includes('HIEU_TRUONG') || r.includes('HIỆU TRƯỞNG');
  const isVice = r.includes('PHT') || r.includes('PHÓ HIỆU TRƯỞNG') || r.includes('PHO_HIEU_TRUONG');
  const isLead = r.includes('TO_TRUONG') || r.includes('TỔ TRƯỞNG');
  return {
    isAdmin,
    canReview: isAdmin || isLead || isVice || isPrincipal,
    canApprove: isAdmin || (isPrincipal && !isVice),
    canManageUsers: isAdmin,
  };
}

export function resolvePermissions(user?: KpiUser | null): RoleFlags {
  if (!user) {
    return { isAdmin: false, canReview: false, canApprove: false, canManageUsers: false };
  }
  const defaults = getDefaultPermissionsForRole(user.VaiTro);
  if (!user.Permissions) return defaults;
  return {
    isAdmin: defaults.isAdmin || user.Permissions.canManageUsers,
    canReview: Boolean(user.Permissions.canReview),
    canApprove: Boolean(user.Permissions.canApprove),
    canManageUsers: Boolean(user.Permissions.canManageUsers),
  };
}

/** Chỉ Admin, Hiệu trưởng và Phó hiệu trưởng được phép xem trang Tài khoản-Phân vùng Quyền. */
export function canAccessAccountPermissionsPage(user?: KpiUser | null): boolean {
  if (!user) return false;
  const flags = resolvePermissions(user);
  if (flags.isAdmin || flags.canManageUsers || flags.canApprove) return true;
  const r = String(user.VaiTro || '').toUpperCase();
  return (
    r.includes('HIEU_TRUONG') ||
    r.includes('HIỆU TRƯỞNG') ||
    r.includes('PHO_HIEU_TRUONG') ||
    r.includes('PHÓ HIỆU TRƯỞNG') ||
    r.includes('PHT')
  );
}

/** Admin, Hiệu trưởng và Phó hiệu trưởng được phép thêm/mở/khóa kỳ đánh giá. */
export function canManagePeriods(user?: KpiUser | null): boolean {
  return canAccessAccountPermissionsPage(user);
}

/** Kiểm tra người dùng có phải là Tổ trưởng (có quyền xác nhận tổ, không phải Admin/HT/PHT). */
export function isTeamLeadUser(user?: KpiUser | null): boolean {
  if (!user) return false;
  const perms = resolvePermissions(user);
  if (!perms.canReview) return false;
  if (perms.isAdmin || perms.canApprove || perms.canManageUsers) return false;
  const r = String(user.VaiTro || '').toUpperCase();
  const isSchoolWide =
    r.includes('ADMIN') ||
    r.includes('QUẢN TRỊ') ||
    r.includes('QUAN_TRI') ||
    r.includes('HIỆU TRƯỞNG') ||
    r.includes('HIEU_TRUONG') ||
    r.includes('PHÓ HIỆU TRƯỞNG') ||
    r.includes('PHO_HIEU_TRUONG') ||
    r.includes('PHT');
  return !isSchoolWide;
}

export function getSessionEmail(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionEmail(email: string | null): void {
  try {
    if (email) localStorage.setItem(SESSION_KEY, email.toLowerCase());
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}
