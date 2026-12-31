import { getDefaultPermissionsForRole } from './auth';
import { normalizeCriterionCode } from './kpiEngine';
import type {
  BonusType,
  KhungCode,
  KpiPeriod,
  KpiStore,
  KpiUser,
  LogEntry,
  RoleFlags,
  ScoreRecord,
  SubmissionRecord,
  SubmissionStatus,
} from '../types/kpi';

const GAS_TOKEN_KEY = 'kpi_th_soctrang_gas_token_v1';

/**
 * URL Web App của Google Apps Script (dạng https://script.google.com/macros/s/.../exec).
 * Khi để trống (trong môi trường xem trước), ứng dụng chạy chế độ local demo.
 * Khi triển khai lên GitHub Pages, đặt biến môi trường/GitHub Actions variable GAS_API_URL.
 */
export const GAS_API_URL = String(import.meta.env.VITE_GAS_API_URL || '').trim();

export function isGasConnected(): boolean {
  return Boolean(GAS_API_URL && /^https:\/\/script\.google\.com\//i.test(GAS_API_URL));
}

export function getGasToken(): string {
  try {
    return localStorage.getItem(GAS_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setGasToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(GAS_TOKEN_KEY, token);
    else localStorage.removeItem(GAS_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

function toBoolOrNull(v: unknown): boolean | null {
  if (v === true) return true;
  if (v === false) return false;
  const s = String(v ?? '').trim().toUpperCase();
  if (s === 'TRUE' || s === '1' || s === 'YES') return true;
  if (s === 'FALSE' || s === '0' || s === 'NO') return false;
  return null;
}

const VALID_KHUNG: KhungCode[] = [
  'hieu_truong',
  'pho_hieu_truong',
  'giao_vien_tieu_hoc',
  'tong_phu_trach_doi',
  'ke_toan_tai_vu',
  'van_thu_hanh_chinh',
  'y_te_hoc_duong',
  'thu_vien_thiet_bi',
  'cong_nghe_thong_tin',
  'bao_ve',
  'phuc_vu_ban_tru',
  'A',
  'B',
  'C',
  'D',
  'Đ',
  'E',
  'G',
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapGasUser(raw: any): KpiUser {
  const vaiTro = String(raw?.VaiTro || '').trim();
  const defaults = getDefaultPermissionsForRole(vaiTro);
  const qXN = toBoolOrNull(raw?.QuyenXacNhan);
  const qPD = toBoolOrNull(raw?.QuyenPheDuyet);
  const qAD = toBoolOrNull(raw?.QuyenAdmin);
  const khungRaw = String(raw?.Khung || 'giao_vien_tieu_hoc').trim() as KhungCode;

  return {
    Email: String(raw?.Email || '').trim().toLowerCase(),
    HoTen: String(raw?.HoTen || '').trim(),
    VaiTro: vaiTro || 'Giáo viên Tiểu học',
    ToNhom: String(raw?.ToNhom || '').trim(),
    Khung: VALID_KHUNG.includes(khungRaw) ? khungRaw : 'giao_vien_tieu_hoc',
    TrangThai: String(raw?.TrangThai || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
    MustChangePassword: Boolean(raw?.MustChangePassword) || toBoolOrNull(raw?.DoiMatKhau) === true,
    Permissions: {
      canReview: qXN !== null ? qXN : defaults.canReview,
      canApprove: qPD !== null ? qPD : defaults.canApprove,
      canManageUsers: qAD !== null ? qAD : defaults.canManageUsers,
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapGasPeriod(raw: any): KpiPeriod {
  return {
    MaKy: String(raw?.MaKy || '').trim(),
    Thang: String(raw?.Thang || '').trim(),
    NamHoc: String(raw?.NamHoc || '').trim(),
    HanGui: String(raw?.HanGui || '').trim(),
    TrangThai: String(raw?.TrangThai || 'OPEN').toUpperCase() === 'CLOSED' ? 'CLOSED' : 'OPEN',
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapGasSubmission(raw: any): SubmissionRecord {
  const status = String(raw?.TrangThai || 'Nháp') as SubmissionStatus;
  return {
    Email: String(raw?.Email || '').trim().toLowerCase(),
    MaKy: String(raw?.MaKy || '').trim(),
    TrangThai: status,
    NgayCong: Number(raw?.NgayCong || 0),
    NgayLamViec: Number(raw?.NgayLamViec || 0),
    TuNhanXet: String(raw?.TuNhanXet || ''),
    DiemPhanI: Number(raw?.DiemPhanI || 0),
    DiemPhanII: Number(raw?.DiemPhanII || 0),
    TongDiem: Number(raw?.TongDiem || 0),
    XepLoai: String(raw?.XepLoai || ''),
    LyDoTraLai: String(raw?.LyDoTraLai || ''),
    UpdatedAt: String(raw?.UpdatedAt || ''),
    NguoiXacNhan: String(raw?.NguoiXacNhan || ''),
    NhanXetXN: String(raw?.NhanXetXN || ''),
    NgayXacNhan: String(raw?.NgayXacNhan || ''),
    NguoiPheDuyet: String(raw?.NguoiPheDuyet || ''),
    NgayPheDuyet: String(raw?.NgayPheDuyet || ''),
    PhanIV_GiaiTrinh: String(raw?.PhanIV_GiaiTrinh || ''),
    PhanIV_KienNghi: String(raw?.PhanIV_KienNghi || ''),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapGasScore(raw: any): ScoreRecord {
  const tyLeRaw = raw?.TyLeDat;
  return {
    Timestamp: String(raw?.Timestamp || ''),
    Email: String(raw?.Email || '').trim().toLowerCase(),
    MaKy: String(raw?.MaKy || '').trim(),
    Phan: String(raw?.Phan || 'II').toUpperCase() === 'I' ? 'I' : 'II',
    MaTieuChi: normalizeCriterionCode(raw?.MaTieuChi),
    CoPhatSinh: toBoolOrNull(raw?.CoPhatSinh) === true,
    SoDuocGiao: Number(raw?.SoDuocGiao || 0),
    SoHoanThanh: Number(raw?.SoHoanThanh || 0),
    TyLeDat: tyLeRaw === '' || tyLeRaw === null || tyLeRaw === undefined ? '' : Number(tyLeRaw),
    HeSoCoBan: Number(raw?.HeSoCoBan || 0),
    LoaiVuot: String(raw?.LoaiVuot || '') as BonusType,
    NgaySom: Number(raw?.NgaySom || 0),
    HeSoVuot: Number(raw?.HeSoVuot || 0),
    HeSoChot: Number(raw?.HeSoChot || 0),
    MinhChung: String(raw?.MinhChung || ''),
    MinhChungVuot: String(raw?.MinhChungVuot || ''),
    DienGiaiVuot: String(raw?.DienGiaiVuot || ''),
    GhiChu: String(raw?.GhiChu || ''),
    Diem: Number(raw?.Diem || 0),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapGasLog(raw: any): LogEntry {
  return {
    Timestamp: String(raw?.Timestamp || ''),
    Email: String(raw?.Email || ''),
    HanhDong: String(raw?.HanhDong || ''),
    MaKy: String(raw?.MaKy || ''),
    NoiDung: String(raw?.NoiDung || ''),
  };
}

export interface GasSyncResult {
  ok: boolean;
  needLogin?: boolean;
  message?: string;
  user?: KpiUser;
  roleFlags?: RoleFlags;
  selectedPeriod?: string;
  store?: KpiStore;
}

/**
 * Gọi Google Apps Script Web App bằng POST text/plain để tránh lỗi CORS preflight.
 */
export async function gasCall<T = { ok: boolean; message?: string; retryable?: boolean }>(
  action: string,
  body: Record<string, unknown> = {},
  token?: string
): Promise<T> {
  if (!isGasConnected()) {
    throw new Error('Chưa cấu hình địa chỉ API Google Apps Script (VITE_GAS_API_URL).');
  }
  const activeToken = token !== undefined ? token : getGasToken();
  const maxRetries = 2;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify({
        action,
        token: activeToken,
        ...body,
      }),
    });

    const text = await res.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(
        'Máy chủ Apps Script chưa trả về JSON. Hãy chắc chắn bạn đã dán Code.gs mới và Deploy với quyền "Anyone".'
      );
    }

    const isBusy =
      parsed?.ok === false &&
      (parsed?.retryable === true ||
        String(parsed?.message || '').includes('đang bận xử lý nhiều phiếu'));
    if (isBusy && attempt < maxRetries) {
      const waitMs = 700 + Math.floor(Math.random() * 700);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }

    return parsed as T;
  }

  throw new Error('Hệ thống đang bận xử lý nhiều phiếu gửi cùng lúc. Vui lòng thử lại sau vài giây.');
}

export async function gasSyncAll(periodCode?: string, token?: string): Promise<GasSyncResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await gasCall<any>('syncAll', { periodCode: periodCode || '' }, token);
  if (!res || !res.ok) {
    return {
      ok: false,
      needLogin: Boolean(res?.needLogin),
      message: String(res?.message || 'Không thể đồng bộ dữ liệu từ Google Sheets.'),
    };
  }
  return {
    ok: true,
    user: mapGasUser(res.user),
    roleFlags: res.roleFlags as RoleFlags,
    selectedPeriod: String(res.selectedPeriod || ''),
    store: {
      users: Array.isArray(res.users) ? res.users.map(mapGasUser) : [],
      periods: Array.isArray(res.periods) ? res.periods.map(mapGasPeriod) : [],
      submissions: Array.isArray(res.submissions) ? res.submissions.map(mapGasSubmission) : [],
      scores: Array.isArray(res.scores) ? res.scores.map(mapGasScore) : [],
      logs: Array.isArray(res.logs) ? res.logs.map(mapGasLog) : [],
    },
  };
}
