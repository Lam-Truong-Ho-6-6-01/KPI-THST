import { INITIAL_STORE, ORG_INFO } from '../data/kpiData';
import type {
  BonusType,
  EvaluationDraftItem,
  KpiPeriod,
  KpiStore,
  RoleFlags,
  ScoreRecord,
  SubmissionStatus,
} from '../types/kpi';

export const ALLOWED_EMAIL_REGEX = /^[a-z0-9._-]+\.thsoctrang@cantho\.edu\.vn$/i;
const STORAGE_KEY = 'kpi_th_soctrang_store_v1';

export function getRoleFlags(vaiTro?: string): RoleFlags {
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

export function isValidSchoolEmail(email: string): boolean {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return false;
  const isAdminException = ORG_INFO.adminExceptions.some(
    (a) => String(a).trim().toLowerCase() === em
  );
  return isAdminException || ALLOWED_EMAIL_REGEX.test(em);
}

export function isValidDriveUrl(url: string): boolean {
  const s = String(url || '').trim();
  return /^https:\/\/(drive|docs)\.google\.com\/.+/i.test(s);
}

export function toNum(v: unknown): number {
  return Number(String(v ?? '').replace(',', '.')) || 0;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function fmtNum(n: number | undefined, decimals = 1): string {
  return Number(n || 0).toFixed(decimals).replace('.', ',');
}

export function formatNow(): string {
  const d = new Date();
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function rateToCoef(r: number): number {
  if (r >= 0.95) return Math.min(0.9, 0.85 + (r - 0.95));
  if (r >= 0.5) return 0.5 + (r - 0.5) * (0.34 / 0.45);
  return r * 0.98;
}

export function calcBonus(
  type: BonusType,
  earlyDays: number,
  assigned: number,
  completed: number
): number {
  if (type === 'V1') {
    if (assigned <= 0) return 0;
    const overPct = Math.floor((((completed - assigned) / assigned) * 100) / 10);
    return overPct >= 1 ? Math.min(0.06, overPct * 0.02) : 0;
  }
  if (type === 'V2') {
    return earlyDays >= 10 ? 0.04 : earlyDays >= 5 ? 0.03 : earlyDays >= 2 ? 0.02 : 0;
  }
  if (type === 'V3' || type === 'V5') return 0.03;
  if (type === 'V4') return 0.05;
  return 0;
}

export function calcGrade(total: number, workDays: number, totalWorkDays: number): string {
  if (totalWorkDays > 0 && workDays / totalWorkDays < 0.5) return 'Không xếp loại';
  if (total >= 90) return 'A';
  if (total >= 70) return 'B';
  if (total >= 50) return 'C';
  return 'D';
}

export interface ComputedItemResult {
  code: string;
  section: 'I' | 'II';
  active: boolean;
  effMax: number;
  baseCoef: number;
  bonusCoef: number;
  finalCoef: number;
  score: number;
  warning: string;
  invalidUrl: boolean;
  missingBonusUrl: boolean;
  missingEvidence: boolean;
  rate: number;
}

export function computeEvaluation(
  items: EvaluationDraftItem[],
  workDays: number,
  totalWorkDays: number
) {
  const activeSumII = items
    .filter((i) => i.section === 'II' && i.active)
    .reduce((sum, i) => sum + Number(i.maxPoints || 0), 0);
  const scaleII = activeSumII > 0 ? 70 / activeSumII : 1;

  let sumI = 0;
  let sumII = 0;
  const byCode: Record<string, ComputedItemResult> = {};
  const missingCodes: string[] = [];
  const invalidUrlCodes: string[] = [];
  const missingBonusCodes: string[] = [];

  for (const it of items) {
    const active = it.section === 'I' ? true : it.active;
    const effMax = it.section === 'II' ? (active ? it.maxPoints * scaleII : 0) : it.maxPoints;
    const assigned = Math.max(0, Number(it.assigned || 0));
    const completed = Math.max(0, Number(it.completed || 0));
    const rate = assigned > 0 ? Math.min(1, completed / assigned) : 0;
    const ev = it.evidence.trim();
    const bEv = it.bonusEvidence.trim();

    let baseCoef = 0;
    let warning = '';
    let missingEvidence = false;
    let invalidUrl = false;
    let missingBonusUrl = false;

    if (it.section === 'I') {
      baseCoef = clamp(toNum(it.coefficient), 0, 1);
    } else if (active) {
      if (it.code !== 'E.1' && !ev) {
        baseCoef = 0;
        missingEvidence = true;
        missingCodes.push(it.code);
        warning = 'Chưa có minh chứng sản phẩm → hệ số 0,00.';
      } else {
        if (it.code !== 'E.1' && ev && !isValidDriveUrl(ev)) {
          invalidUrl = true;
          invalidUrlCodes.push(it.code);
          warning = 'Link cần bắt đầu bằng https://drive.google.com hoặc https://docs.google.com.';
        }
        if (assigned > 0) baseCoef = rateToCoef(rate);
        else baseCoef = clamp(toNum(it.coefficient), 0, 0.9);
      }

      if (it.bonusType && (!bEv || !isValidDriveUrl(bEv))) {
        missingBonusUrl = true;
        missingBonusCodes.push(it.code);
        warning = (warning ? `${warning} ` : '') + 'Thiếu hoặc sai định dạng link minh chứng vượt.';
      }
    }

    const earlyDays = Math.max(0, Math.floor(Number(it.earlyDays || 0)));
    const bonusCoef =
      active && baseCoef >= 0.9 && ev && bEv && isValidDriveUrl(bEv) && it.bonusType
        ? calcBonus(it.bonusType, earlyDays, assigned, completed)
        : 0;
    const finalCoef = Math.min(1, baseCoef + bonusCoef);
    const score = active ? effMax * finalCoef : 0;

    if (it.section === 'I') sumI += score;
    else sumII += score;

    byCode[it.code] = {
      code: it.code,
      section: it.section,
      active,
      effMax,
      baseCoef,
      bonusCoef,
      finalCoef,
      score,
      warning,
      invalidUrl,
      missingBonusUrl,
      missingEvidence,
      rate,
    };
  }

  const rI = round1(sumI);
  const rII = round1(sumII);
  const total = round1(Math.min(100, rI + rII));
  const grade = calcGrade(total, workDays, totalWorkDays);

  return {
    byCode,
    sumI: rI,
    sumII: rII,
    total,
    grade,
    scaleII,
    missingCodes,
    invalidUrlCodes,
    missingBonusCodes,
  };
}

export function buildScoreRecords(
  email: string,
  period: string,
  items: EvaluationDraftItem[],
  computed: ReturnType<typeof computeEvaluation>
): ScoreRecord[] {
  const now = formatNow();
  return items.map((it) => {
    const res = computed.byCode[it.code];
    return {
      Timestamp: now,
      Email: email,
      MaKy: period,
      Phan: it.section,
      MaTieuChi: it.code,
      CoPhatSinh: it.section === 'I' ? true : it.active,
      SoDuocGiao: Math.max(0, Number(it.assigned || 0)),
      SoHoanThanh: Math.max(0, Number(it.completed || 0)),
      TyLeDat: it.assigned > 0 ? Math.round(res.rate * 1000) / 10 : '',
      HeSoCoBan: round2(res.baseCoef),
      LoaiVuot: it.bonusType,
      NgaySom: Math.max(0, Math.floor(Number(it.earlyDays || 0))),
      HeSoVuot: round2(res.bonusCoef),
      HeSoChot: round2(res.finalCoef),
      MinhChung: it.evidence.trim(),
      MinhChungVuot: it.bonusEvidence.trim(),
      DienGiaiVuot: it.bonusDesc.trim(),
      GhiChu: it.note.trim(),
      Diem: round2(res.score),
    };
  });
}

export function statusTextColor(st: SubmissionStatus | string): string {
  switch (st) {
    case 'Chờ xác nhận':
      return 'text-amber-700';
    case 'Chờ phê duyệt':
      return 'text-blue-700';
    case 'Đã phê duyệt':
      return 'text-emerald-700';
    case 'Trả lại':
      return 'text-rose-700';
    default:
      return 'text-slate-600';
  }
}

export function formatPeriodLabel(period?: Pick<KpiPeriod, 'Thang' | 'MaKy'> | null): string {
  const raw = String(period?.Thang || period?.MaKy || '').trim();
  if (!raw) return '';
  if (/^qu[ýy]/i.test(raw)) return raw;
  return `Quý ${raw}`;
}

export function loadStore(): KpiStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STORE;
    const parsed = JSON.parse(raw) as KpiStore;
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.periods)) {
      return INITIAL_STORE;
    }
    const hasQuarterly = parsed.periods.some((p) => /-Q[1-4]$/i.test(String(p.MaKy || '')));
    if (!hasQuarterly) {
      return {
        ...parsed,
        periods: INITIAL_STORE.periods,
        submissions: [
          ...parsed.submissions,
          ...INITIAL_STORE.submissions.filter(
            (s) =>
              !parsed.submissions.some(
                (ex) => ex.Email.toLowerCase() === s.Email.toLowerCase() && ex.MaKy === s.MaKy
              )
          ),
        ],
        scores: [
          ...parsed.scores,
          ...INITIAL_STORE.scores.filter(
            (sc) =>
              !parsed.scores.some(
                (ex) =>
                  ex.Email.toLowerCase() === sc.Email.toLowerCase() &&
                  ex.MaKy === sc.MaKy &&
                  ex.MaTieuChi === sc.MaTieuChi
              )
          ),
        ],
      };
    }
    return parsed;
  } catch {
    return INITIAL_STORE;
  }
}

export function saveStore(store: KpiStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota failures
  }
}

export function resetStore(): KpiStore {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return INITIAL_STORE;
}
