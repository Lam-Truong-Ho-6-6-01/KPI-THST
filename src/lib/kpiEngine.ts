import { INITIAL_STORE, ORG_INFO, SCORING_CONFIG } from '../data/kpiData';
import type {
  EvaluationDraftItem,
  KpiPeriod,
  KpiStore,
  RoleFlags,
  ScoreRecord,
  SubmissionStatus,
} from '../types/kpi';

export const ALLOWED_EMAIL_REGEX = /^[a-z0-9._-]+\.thsoctrang@cantho\.edu\.vn$/i;
const STORAGE_KEY = 'kpi_th_soctrang_store_v2';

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

export const MIN_TEACHING_PERIODS_PER_WEEK = 24;

export function calcTeachingPeriodsCoef(
  completed: number,
  minPeriods: number = MIN_TEACHING_PERIODS_PER_WEEK
): number {
  const done = Math.max(0, Number(completed) || 0);
  const req = Math.max(1, Number(minPeriods) || MIN_TEACHING_PERIODS_PER_WEEK);
  if (done <= 0) return 0;
  if (done > req) return 1.0;
  if (Math.abs(done - req) < 0.001) return SCORING_CONFIG.specificDefaultCoefficient;
  return round2(clamp((done / req) * SCORING_CONFIG.specificDefaultCoefficient, 0, SCORING_CONFIG.specificDefaultCoefficient));
}

export function formatNow(): string {
  const d = new Date();
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function calcGrade(
  total: number,
  workDays: number,
  totalWorkDays: number,
  minCoef = 1
): string {
  if (totalWorkDays > 0 && workDays / totalWorkDays < 0.5) return 'Không xếp loại';
  if (total >= 90) {
    return minCoef >= SCORING_CONFIG.minCriterionForExcellent
      ? 'Hoàn thành xuất sắc nhiệm vụ'
      : 'Hoàn thành tốt nhiệm vụ';
  }
  if (total >= 75) return 'Hoàn thành tốt nhiệm vụ';
  if (total >= 60) return 'Hoàn thành nhiệm vụ';
  return 'Không hoàn thành nhiệm vụ';
}

export function shortGradeLabel(grade?: string): string {
  const g = String(grade || '').trim();
  if (!g) return 'Chưa xếp loại';
  const low = g.toLowerCase();
  if (low.includes('xuất sắc') || g === 'A') return 'Xuất sắc';
  if (low.includes('tốt') || g === 'B') return 'Tốt';
  if (low.includes('không hoàn thành') || g === 'D') return 'Không HT';
  if (low.includes('hoàn thành') || g === 'C') return 'Hoàn thành';
  return g;
}

export function gradeTextColor(grade?: string): string {
  const short = shortGradeLabel(grade);
  switch (short) {
    case 'Xuất sắc':
      return 'text-emerald-700';
    case 'Tốt':
      return 'text-blue-700';
    case 'Hoàn thành':
      return 'text-amber-700';
    case 'Không HT':
      return 'text-rose-700';
    default:
      return 'text-slate-600';
  }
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
  belowMinForExcellent: boolean;
  rate: number;
}

export function computeEvaluation(
  items: EvaluationDraftItem[],
  workDays: number,
  totalWorkDays: number
) {
  const teamLeadItem = items.find((i) => i.section === 'II' && i.isTeamLeadBonus);
  const shiftFrom41 =
    teamLeadItem && teamLeadItem.active ? Number(teamLeadItem.maxPoints || 0) : 0;

  const effBaseMaxMap: Record<string, number> = {};
  for (const i of items) {
    if (i.section === 'I') {
      effBaseMaxMap[i.code] = Number(i.maxPoints || 0);
    } else if (i.isTeamLeadBonus) {
      effBaseMaxMap[i.code] = i.active ? Number(i.maxPoints || 0) : 0;
    } else if (i.code === '4.1') {
      effBaseMaxMap[i.code] = i.active
        ? Math.max(0, Number(i.maxPoints || 0) - shiftFrom41)
        : 0;
    } else {
      effBaseMaxMap[i.code] = i.active ? Number(i.maxPoints || 0) : 0;
    }
  }

  const activeSumII = items
    .filter((i) => i.section === 'II' && i.active)
    .reduce((sum, i) => sum + (effBaseMaxMap[i.code] || 0), 0);
  const scaleII = activeSumII > 0 ? SCORING_CONFIG.specificMaxScore / activeSumII : 1;

  let sumI = 0;
  let sumII = 0;
  let minCoef = 1;
  const byCode: Record<string, ComputedItemResult> = {};
  const missingCodes: string[] = [];
  const invalidUrlCodes: string[] = [];
  const missingBonusCodes: string[] = [];
  const belowThresholdCodes: string[] = [];

  for (const it of items) {
    const active = it.section === 'I' ? true : it.active;
    const effMax =
      it.section === 'II'
        ? active
          ? (effBaseMaxMap[it.code] || 0) * scaleII
          : 0
        : it.maxPoints;
    const ev = it.evidence.trim();

    let baseCoef = 0;
    let warning = '';
    let missingEvidence = false;
    let invalidUrl = false;
    const missingBonusUrl = false;

    if (it.section === 'I') {
      baseCoef = clamp(toNum(it.coefficient), 0, 1);
    } else if (active) {
      baseCoef = clamp(toNum(it.coefficient), 0, 1);
      const mustHaveEvidence = it.requireEvidence !== false;
      if (!ev) {
        if (mustHaveEvidence) {
          missingEvidence = true;
          missingCodes.push(it.code);
          warning = 'Bắt buộc nhập link Google Drive/Docs minh chứng khi gửi đánh giá.';
        }
      } else if (!isValidDriveUrl(ev)) {
        invalidUrl = true;
        invalidUrlCodes.push(it.code);
        warning = 'Link cần bắt đầu bằng https://drive.google.com hoặc https://docs.google.com.';
      }
    }

    const finalCoef = clamp(baseCoef, 0, 1);
    const score = active ? effMax * finalCoef : 0;
    const belowMinForExcellent =
      active && finalCoef < SCORING_CONFIG.minCriterionForExcellent;

    if (active) {
      if (finalCoef < minCoef) minCoef = finalCoef;
      if (belowMinForExcellent) belowThresholdCodes.push(it.code);
    }

    if (it.section === 'I') sumI += score;
    else sumII += score;

    byCode[it.code] = {
      code: it.code,
      section: it.section,
      active,
      effMax,
      baseCoef: finalCoef,
      bonusCoef: 0,
      finalCoef,
      score,
      warning,
      invalidUrl,
      missingBonusUrl,
      missingEvidence,
      belowMinForExcellent,
      rate: finalCoef,
    };
  }

  const rI = round1(sumI);
  const rII = round1(sumII);
  const total = round1(Math.min(SCORING_CONFIG.totalMaxScore, rI + rII));
  const grade = calcGrade(total, workDays, totalWorkDays, minCoef);
  const cappedByMinCoef =
    total >= 90 && minCoef < SCORING_CONFIG.minCriterionForExcellent;

  return {
    byCode,
    sumI: rI,
    sumII: rII,
    total,
    grade,
    minCoef,
    cappedByMinCoef,
    belowThresholdCodes,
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
      SoDuocGiao: it.assigned || 0,
      SoHoanThanh: it.completed || 0,
      TyLeDat: it.assigned > 0 ? round2(((it.completed || 0) / it.assigned) * 100) : '',
      HeSoCoBan: round2(res.baseCoef),
      LoaiVuot: '',
      NgaySom: 0,
      HeSoVuot: 0,
      HeSoChot: round2(res.finalCoef),
      MinhChung: it.evidence.trim(),
      MinhChungVuot: '',
      DienGiaiVuot: '',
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
