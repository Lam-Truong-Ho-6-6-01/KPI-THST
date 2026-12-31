import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  Plus,
  RotateCcw,
  Save,
  Send,
} from 'lucide-react';
import {
  COEFFICIENT_PRESETS,
  COEFFICIENT_RULES,
  COMMON_CRITERIA,
  ORG_INFO,
  RANKING_THRESHOLDS,
  SCORING_CONFIG,
  SPECIFIC_POSITIONS,
  getPositionGroup,
  resolvePositionId,
} from '../data/kpiData';
import { isTeamLeadUser } from '../lib/auth';
import {
  DEFAULT_QUARTER_WORK_DAYS,
  MIN_TEACHING_PERIODS_PER_WEEK,
  buildScoreRecords,
  calcAttendanceCoef,
  calcTeachingPeriodsCoef,
  computeEvaluation,
  fmtNum,
  formatPeriodLabel,
  gradeTextColor,
  round1,
  statusTextColor,
  toNum,
} from '../lib/kpiEngine';
import type {
  EvaluationDraftItem,
  KpiPeriod,
  KpiUser,
  PositionId,
  ScoreRecord,
  SubmissionRecord,
  SubmissionStatus,
} from '../types/kpi';

interface SelfEvaluationViewProps {
  user: KpiUser;
  periods: KpiPeriod[];
  selectedPeriod: string;
  onPeriodChange: (periodCode: string) => void;
  submission: SubmissionRecord | null;
  savedScores: ScoreRecord[];
  onSaveEvaluation: (
    targetStatus: SubmissionStatus,
    payload: {
      period: string;
      workDays: number;
      totalWorkDays: number;
      selfComment: string;
      sumI: number;
      sumII: number;
      total: number;
      grade: string;
      scoreRecords: ScoreRecord[];
      positionId: PositionId;
    }
  ) => void;
  onWithdraw: (period: string) => void;
  onOpenPL3: (email: string, periodCode: string) => void;
  onManagePeriods?: () => void;
  isSaving?: boolean;
}

export function SelfEvaluationView({
  user,
  periods,
  selectedPeriod,
  onPeriodChange,
  submission,
  savedScores,
  onSaveEvaluation,
  onWithdraw,
  onOpenPL3,
  onManagePeriods,
  isSaving = false,
}: SelfEvaluationViewProps) {
  const defaultPositionId = useMemo(
    () => resolvePositionId(user.Khung, user.VaiTro),
    [user.Khung, user.VaiTro]
  );
  const [positionId, setPositionId] = useState<PositionId>(defaultPositionId);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    setPositionId(defaultPositionId);
  }, [defaultPositionId, user.Email]);

  const isTeamLead = useMemo(() => isTeamLeadUser(user), [user]);

  const positionGroup = useMemo(
    () => getPositionGroup(positionId, user.VaiTro),
    [positionId, user.VaiTro]
  );

  const buildInitialItems = (pos: PositionId): EvaluationDraftItem[] => {
    const group = getPositionGroup(pos, user.VaiTro);
    const map: Record<string, ScoreRecord> = {};
    for (const r of savedScores) map[r.MaTieuChi] = r;

    const commonItems: EvaluationDraftItem[] = COMMON_CRITERIA.map((c) => {
      const sv = map[c.MaTieuChi];
      const coefNum = sv ? sv.HeSoChot || sv.HeSoCoBan : c.HeSoMacDinh;
      return {
        section: 'I',
        code: c.MaTieuChi,
        maxPoints: c.DiemToiDa,
        active: true,
        assigned: 0,
        completed: 0,
        coefficient: Number(coefNum).toFixed(2).replace('.', ','),
        evidence: '',
        bonusType: '',
        earlyDays: 0,
        bonusEvidence: '',
        bonusDesc: '',
        note: sv ? sv.GhiChu : '',
      };
    });

    const specificItems: EvaluationDraftItem[] = group.items.map((t) => {
      const idx = t.code.startsWith('4.') ? t.code.slice(2) : '';
      const legacyCode =
        pos === 'hieu_truong'
          ? `A.${idx}`
          : pos === 'pho_hieu_truong'
            ? `B.${idx}`
            : pos === 'tong_phu_trach_doi'
              ? `Đ.${idx}`
              : t.code === '4.8'
                ? 'KT.8'
                : t.code === '4.9'
                  ? 'KT.9'
                  : '';
      const sv = map[t.code] || (legacyCode ? map[legacyCode] : undefined);
      const isTeacherPeriods = pos === 'giao_vien_tieu_hoc' && t.code === '4.1';
      const isAttendance = Boolean(t.is_attendance_criterion);
      const hasSavedPeriods = Boolean(sv && (sv.SoDuocGiao > 0 || sv.SoHoanThanh > 0));
      const baseTotalDays = submission?.NgayLamViec ?? DEFAULT_QUARTER_WORK_DAYS;
      const baseWorkDays = submission?.NgayCong ?? baseTotalDays;
      const assigned = isTeacherPeriods
        ? sv && sv.SoDuocGiao > 0
          ? sv.SoDuocGiao
          : MIN_TEACHING_PERIODS_PER_WEEK
        : isAttendance
          ? baseTotalDays
          : 0;
      const completed = isTeacherPeriods
        ? hasSavedPeriods
          ? sv!.SoHoanThanh
          : MIN_TEACHING_PERIODS_PER_WEEK
        : isAttendance
          ? baseWorkDays
          : 0;
      const coefNum = sv
        ? sv.HeSoChot || sv.HeSoCoBan
        : isTeacherPeriods
          ? calcTeachingPeriodsCoef(completed, assigned)
          : isAttendance
            ? calcAttendanceCoef(completed, assigned)
            : t.default_coefficient;
      return {
        section: 'II',
        code: t.code,
        maxPoints: t.max_score,
        active: sv ? sv.CoPhatSinh : t.is_team_lead_bonus ? isTeamLead : true,
        assigned,
        completed,
        coefficient: Number(coefNum).toFixed(2).replace('.', ','),
        evidence: sv ? sv.MinhChung : '',
        bonusType: '',
        earlyDays: 0,
        bonusEvidence: '',
        bonusDesc: '',
        note: sv ? sv.GhiChu : '',
        requireEvidence: t.require_evidence !== false,
        isTeamLeadBonus: Boolean(t.is_team_lead_bonus),
        isAttendanceCriterion: isAttendance,
      };
    });

    return [...commonItems, ...specificItems];
  };

  const [items, setItems] = useState<EvaluationDraftItem[]>(() =>
    buildInitialItems(defaultPositionId)
  );
  const initTotalWorkDays = submission?.NgayLamViec ?? 63;
  const initWorkDays = submission?.NgayCong ?? initTotalWorkDays;
  const [totalWorkDays, setTotalWorkDays] = useState<number>(initTotalWorkDays);
  const [daysOff, setDaysOff] = useState<number>(
    Math.max(0, round1(initTotalWorkDays - initWorkDays))
  );
  const workDays = round1(Math.max(0, totalWorkDays - daysOff));
  const [selfComment, setSelfComment] = useState<string>(submission?.TuNhanXet ?? '');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  useEffect(() => {
    setItems(buildInitialItems(positionId));
    const nextTotal = submission?.NgayLamViec ?? 63;
    const nextWork = submission?.NgayCong ?? nextTotal;
    setTotalWorkDays(nextTotal);
    setDaysOff(Math.max(0, round1(nextTotal - nextWork)));
    setSelfComment(submission?.TuNhanXet ?? '');
    setFeedback(null);
    setConfirmSubmit(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.Email, selectedPeriod, submission?.TrangThai, submission?.UpdatedAt, positionId, isTeamLead]);

  const status: SubmissionStatus = submission?.TrangThai ?? 'Nháp';
  const locked =
    status === 'Chờ xác nhận' || status === 'Chờ phê duyệt' || status === 'Đã phê duyệt';

  const computed = useMemo(
    () => computeEvaluation(items, workDays, totalWorkDays),
    [items, workDays, totalWorkDays]
  );

  const updateItem = (code: string, patch: Partial<EvaluationDraftItem>) => {
    setItems((prev) => prev.map((it) => (it.code === code ? { ...it, ...patch } : it)));
    if (feedback?.type === 'err') setFeedback(null);
  };

  const syncAttendanceToItems = (nextTotal: number, nextDaysOff: number) => {
    const clampedOff = Math.min(nextTotal, Math.max(0, nextDaysOff));
    const nextWork = round1(Math.max(0, nextTotal - clampedOff));
    const nextCoef = calcAttendanceCoef(nextWork, nextTotal)
      .toFixed(2)
      .replace('.', ',');
    setTotalWorkDays(nextTotal);
    setDaysOff(clampedOff);
    setItems((prev) =>
      prev.map((it) =>
        it.isAttendanceCriterion
          ? { ...it, assigned: nextTotal, completed: nextWork, coefficient: nextCoef }
          : it
      )
    );
    if (feedback?.type === 'err') setFeedback(null);
  };

  const resetSectionDefaults = (section: 'I' | 'II') => {
    const defVal =
      section === 'I'
        ? SCORING_CONFIG.commonDefaultCoefficient.toFixed(2).replace('.', ',')
        : SCORING_CONFIG.specificDefaultCoefficient.toFixed(2).replace('.', ',');
    setItems((prev) =>
      prev.map((it) => {
        if (it.section !== section) return it;
        if (section === 'II' && positionId === 'giao_vien_tieu_hoc' && it.code === '4.1') {
          return {
            ...it,
            assigned: MIN_TEACHING_PERIODS_PER_WEEK,
            completed: MIN_TEACHING_PERIODS_PER_WEEK,
            coefficient: defVal,
          };
        }
        if (section === 'II' && it.isAttendanceCriterion) {
          return {
            ...it,
            assigned: totalWorkDays,
            completed: workDays,
            coefficient: calcAttendanceCoef(workDays, totalWorkDays).toFixed(2).replace('.', ','),
          };
        }
        return { ...it, coefficient: defVal };
      })
    );
    setFeedback({
      type: 'ok',
      text: `Đã đặt lại hệ số Phần ${section} về mặc định ${defVal}.`,
    });
  };

  const fillSampleEvidence = () => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.section === 'II' && it.active && !it.evidence.trim()) {
          return {
            ...it,
            evidence: 'https://drive.google.com/drive/folders/minh-chung-thst',
          };
        }
        return it;
      })
    );
    setFeedback({
      type: 'ok',
      text: 'Đã điền nhanh link Google Drive mẫu cho các mục đang trống.',
    });
  };

  const handleSave = (isSubmit: boolean) => {
    if (isSubmit) {
      if (computed.missingCodes.length > 0) {
        setFeedback({
          type: 'err',
          text: `Thiếu link minh chứng ở mục: ${computed.missingCodes.join(', ')}.`,
        });
        setConfirmSubmit(false);
        return;
      }
      if (computed.invalidUrlCodes.length > 0) {
        setFeedback({
          type: 'err',
          text: `Link minh chứng phải bắt đầu bằng https://drive.google.com hoặc https://docs.google.com ở mục: ${computed.invalidUrlCodes.join(', ')}.`,
        });
        setConfirmSubmit(false);
        return;
      }
    }

    const scoreRecords = buildScoreRecords(user.Email, selectedPeriod, items, computed);
    onSaveEvaluation(isSubmit ? 'Chờ xác nhận' : 'Nháp', {
      period: selectedPeriod,
      workDays,
      totalWorkDays,
      selfComment,
      sumI: computed.sumI,
      sumII: computed.sumII,
      total: computed.total,
      grade: computed.grade,
      scoreRecords,
      positionId,
    });
    setConfirmSubmit(false);
    setFeedback({
      type: 'ok',
      text: `${isSubmit ? 'Đã gửi phiếu' : 'Đã lưu nháp'} (${fmtNum(computed.total, 1)} điểm · ${computed.grade}).`,
    });
  };

  return (
    <div className="space-y-5 pb-28">
      {/* Header / Context bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900">{user.HoTen}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span>{user.VaiTro}</span>
              <span aria-hidden="true">·</span>
              <span>{user.ToNhom}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-blue-700">{positionGroup.position_name}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${statusTextColor(status)}`}>{status}</span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Căn cứ: {ORG_INFO.documentCode} ({ORG_INFO.documentDate}) · Điểm mặc định (hệ số 0,85):{' '}
              <strong className="text-slate-700">
                {fmtNum(SCORING_CONFIG.commonDefaultScore, 1)} +{' '}
                {fmtNum(round1(computed.targetMaxII * SCORING_CONFIG.specificDefaultCoefficient), 1)} ={' '}
                {fmtNum(
                  round1(
                    SCORING_CONFIG.commonDefaultScore +
                      computed.targetMaxII * SCORING_CONFIG.specificDefaultCoefficient
                  ),
                  1
                )}{' '}
                / {fmtNum(computed.targetMaxTotal, 0)}đ
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Vị trí việc làm
              <select
                value={positionId}
                disabled={locked}
                onChange={(e) => setPositionId(e.target.value as PositionId)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              >
                {SPECIFIC_POSITIONS.map((p) => (
                  <option key={p.position_id} value={p.position_id}>
                    {p.position_name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>Kỳ đánh giá</span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Kỳ đánh giá"
                  value={selectedPeriod}
                  onChange={(e) => onPeriodChange(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {periods.map((p) => (
                    <option key={p.MaKy} value={p.MaKy}>
                      {formatPeriodLabel(p)} ({p.NamHoc})
                    </option>
                  ))}
                </select>
                {onManagePeriods && (
                  <button
                    type="button"
                    onClick={onManagePeriods}
                    title="Thêm hoặc quản lý kỳ đánh giá"
                    className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm kỳ
                  </button>
                )}
              </div>
            </div>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Chuẩn quý
              <input
                type="number"
                min={1}
                disabled={locked}
                value={totalWorkDays}
                onChange={(e) => {
                  const nextTotal = Math.max(1, Number(e.target.value) || 1);
                  syncAttendanceToItems(nextTotal, Math.min(daysOff, nextTotal));
                }}
                className="h-9 w-20 rounded-lg border border-slate-300 px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Số ngày nghỉ
              <input
                type="number"
                min={0}
                max={totalWorkDays}
                step={0.5}
                disabled={locked}
                value={daysOff}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const clamped = Number.isFinite(raw)
                    ? Math.min(totalWorkDays, Math.max(0, raw))
                    : 0;
                  syncAttendanceToItems(totalWorkDays, clamped);
                }}
                className="h-9 w-20 rounded-lg border border-slate-300 px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              />
            </label>
            <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>Ngày làm việc thực tế</span>
              <div
                title="Tự động tính = Chuẩn quý - Số ngày nghỉ"
                className={`flex h-9 items-center whitespace-nowrap rounded-lg border px-2.5 text-sm font-semibold tabular-nums ${
                  totalWorkDays > 0 && workDays / totalWorkDays < 0.5
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {fmtNum(workDays, workDays % 1 !== 0 ? 1 : 0)} / {fmtNum(totalWorkDays, totalWorkDays % 1 !== 0 ? 1 : 0)} ngày
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenPL3(user.Email, selectedPeriod)}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <FileText className="h-4 w-4" />
              Phiếu PL III
            </button>
          </div>
        </div>

        {/* Collapsible scoring guide */}
        <div className="mt-4 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            {showGuide ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Hướng dẫn hệ số (0,00 – 1,00) & ngưỡng xếp loại mới
          </button>
          {showGuide && (
            <div className="mt-3 grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs md:grid-cols-2">
              <div>
                <div className="font-semibold text-slate-900">Quy tắc chấm hệ số</div>
                <ul className="mt-2 space-y-1.5 text-slate-700">
                  {COEFFICIENT_RULES.map((rule) => (
                    <li key={rule.range} className="flex gap-2">
                      <span className="w-20 shrink-0 font-mono font-semibold text-blue-700">
                        {rule.range}
                      </span>
                      <span>{rule.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="font-semibold text-slate-900">Ngưỡng xếp loại quý</div>
                <ul className="mt-2 space-y-1.5 text-slate-700">
                  {RANKING_THRESHOLDS.map((t) => (
                    <li key={t.label} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="w-24 shrink-0 font-mono font-semibold tabular-nums text-slate-900">
                        {fmtNum(t.min_score, 1)}–{fmtNum(t.max_score, 1)}đ
                      </span>
                      <span className={`font-semibold ${gradeTextColor(t.label)}`}>{t.label}</span>
                      {t.note && <span className="text-[11px] text-slate-500">({t.note})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Status notice */}
        {status === 'Trả lại' && submission?.LyDoTraLai && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <span className="font-semibold">Phiếu được trả lại để bổ sung:</span>{' '}
            {submission.LyDoTraLai}
          </div>
        )}
        {status === 'Chờ xác nhận' && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Phiếu đã gửi và đang chờ xác nhận. Bạn vẫn có thể rút lại để chỉnh sửa khi chưa ai xác nhận.
          </div>
        )}
        {status === 'Chờ phê duyệt' && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            Phiếu đã được xác nhận bởi{' '}
            <span className="font-semibold">{submission?.NguoiXacNhan}</span> và đang chờ Hiệu trưởng phê duyệt.
          </div>
        )}
        {status === 'Đã phê duyệt' && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Phiếu đã được phê duyệt bởi{' '}
            <span className="font-semibold">{submission?.NguoiPheDuyet}</span>.
          </div>
        )}
        {totalWorkDays > 0 && workDays / totalWorkDays < 0.5 && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <span className="font-semibold">Lưu ý ngày làm việc thực tế:</span>{' '}
            {fmtNum(workDays, workDays % 1 !== 0 ? 1 : 0)}/{fmtNum(totalWorkDays, totalWorkDays % 1 !== 0 ? 1 : 0)} ngày
            {' '}(dưới 50% chuẩn quý) nên kết quả tạm tính là <strong>Không xếp loại</strong>.
          </div>
        )}
      </section>

      {/* Part I: Common Criteria */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">I. Tiêu chí chung</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tối đa 30,0 điểm · Không bắt buộc minh chứng · Mặc định hệ số 0,85 (25,5đ)
            </p>
          </div>
          <div className="flex items-center gap-3">
            {!locked && (
              <button
                type="button"
                onClick={() => resetSectionDefaults('I')}
                className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Mặc định 0,85
              </button>
            )}
            <span className="text-sm font-semibold tabular-nums text-slate-900">
              Cộng Phần I: {fmtNum(computed.sumI, 1)} / 30,0 đ
            </span>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {COMMON_CRITERIA.map((c) => {
            const it = items.find((x) => x.code === c.MaTieuChi);
            const res = computed.byCode[c.MaTieuChi];
            if (!it || !res) return null;
            const currentCoef = toNum(it.coefficient);
            return (
              <div
                key={c.MaTieuChi}
                className={`flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between ${
                  res.belowMinForExcellent ? 'bg-amber-50/50' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900">
                    <span className="font-mono text-xs text-slate-500">{c.MaTieuChi}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    {c.TenTieuChi}
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      (tối đa {c.DiemToiDa}đ)
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{c.GhiChu}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                  {!locked && (
                    <div className="flex items-center gap-1">
                      {COEFFICIENT_PRESETS.map((p) => {
                        const active = Math.abs(currentCoef - p.num) < 0.001;
                        return (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => updateItem(c.MaTieuChi, { coefficient: p.value })}
                            className={`h-7 rounded-md border px-2 font-mono text-[11px] font-medium transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <input
                    type="text"
                    aria-label={`Hệ số ${c.MaTieuChi}`}
                    disabled={locked}
                    value={it.coefficient}
                    onChange={(e) => updateItem(c.MaTieuChi, { coefficient: e.target.value })}
                    className={`h-8 w-16 rounded-md border px-2 text-center font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 ${
                      res.belowMinForExcellent ? 'border-amber-400 bg-amber-50' : 'border-slate-300'
                    }`}
                  />
                  <div className="w-16 text-right text-sm font-semibold tabular-nums text-slate-900">
                    {fmtNum(res.score, 1)} đ
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Part II: Specific Criteria by Position */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              II. Tiêu chí đặc thù · {positionGroup.position_name}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tối đa {fmtNum(computed.targetMaxII, 1)} điểm · Mặc định hệ số 0,85 (
              {fmtNum(round1(computed.targetMaxII * SCORING_CONFIG.specificDefaultCoefficient), 1)}đ) · Bắt buộc link Google Drive/Docs với các mục bắt buộc khi gửi đánh giá
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!locked && (
              <>
                <button
                  type="button"
                  onClick={() => resetSectionDefaults('II')}
                  className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Mặc định 0,85
                </button>
                <button
                  type="button"
                  onClick={fillSampleEvidence}
                  className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Điền nhanh link mẫu
                </button>
              </>
            )}
            <span className="ml-1 text-sm font-semibold tabular-nums text-slate-900">
              Cộng Phần II: {fmtNum(computed.sumII, 1)} / {fmtNum(computed.targetMaxII, 1)} đ
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {positionGroup.items.map((task) => {
            const it = items.find((x) => x.code === task.code);
            const res = computed.byCode[task.code];
            if (!it || !res) return null;
            const currentCoef = toNum(it.coefficient);

            return (
              <div
                key={task.code}
                className={`px-5 py-4 transition-opacity ${
                  !it.active
                    ? 'bg-slate-50 opacity-70'
                    : res.belowMinForExcellent
                      ? 'bg-amber-50/40'
                      : 'bg-white'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-slate-900">
                      <span className="font-mono text-xs text-slate-500">{task.code}</span>
                      <span className="text-slate-300">·</span>
                      <span>{task.title}</span>
                      <span className="text-xs font-normal text-slate-500">
                        {task.is_team_lead_bonus ? (
                          `(cộng tối đa +${task.max_score}đ · chỉ dành cho Tổ trưởng)`
                        ) : (
                          <>
                            (tối đa {task.max_score}đ
                            {Math.abs(computed.scaleII - 1) > 0.001 && it.active
                              ? ` · quy đổi ${fmtNum(res.effMax, 1)}đ`
                              : ''}
                            )
                          </>
                        )}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{task.description}</p>
                    <p className="mt-1 text-xs text-blue-700/90">
                      <span className="font-medium">Minh chứng gợi ý:</span> {task.evidence}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="text-base font-semibold tabular-nums text-slate-900">
                      {fmtNum(res.score, 1)} đ
                    </span>
                    <div className="text-xs tabular-nums text-slate-500">
                      hệ số {fmtNum(res.finalCoef, 2)}
                    </div>
                  </div>
                </div>

                {/* Teaching periods input & auto-grading for primary teacher criterion 4.1 */}
                {positionId === 'giao_vien_tieu_hoc' && task.code === '4.1' && it.active && (() => {
                  const minReq = it.assigned > 0 ? it.assigned : MIN_TEACHING_PERIODS_PER_WEEK;
                  const done = Math.max(0, Number(it.completed) || 0);
                  const pct = minReq > 0 ? (done / minReq) * 100 : 0;
                  const diff = Number((done - minReq).toFixed(1));
                  const autoCoef = calcTeachingPeriodsCoef(done, minReq);
                  const autoCoefStr = autoCoef.toFixed(2).replace('.', ',');
                  const manualOverride = Math.abs(currentCoef - autoCoef) > 0.005;
                  const doneDecimals = done % 1 !== 0 ? 1 : 0;

                  const handlePeriodsChange = (rawVal: string) => {
                    const parsed = rawVal === '' ? 0 : Math.max(0, toNum(rawVal));
                    const nextCoef = calcTeachingPeriodsCoef(parsed, minReq);
                    updateItem(task.code, {
                      assigned: minReq,
                      completed: parsed,
                      coefficient: nextCoef.toFixed(2).replace('.', ','),
                    });
                  };

                  return (
                    <div className="mt-3 flex flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50/50 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                          Số tiết thực dạy / tuần
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            disabled={locked}
                            value={it.completed}
                            onChange={(e) => handlePeriodsChange(e.target.value)}
                            className="h-8 w-20 rounded-md border border-blue-300 bg-white px-2 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                          />
                        </label>
                        <span className="text-xs text-slate-600">
                          / tối thiểu <strong className="tabular-nums text-slate-900">{minReq}</strong> tiết/tuần
                          {' · '}
                          <strong className="tabular-nums text-slate-900">{fmtNum(pct, 1)}%</strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {diff > 0 ? (
                          <span className="font-medium text-emerald-700">
                            Vượt +{fmtNum(diff, diff % 1 !== 0 ? 1 : 0)} tiết → tự chấm hệ số {autoCoefStr}
                          </span>
                        ) : diff === 0 ? (
                          <span className="font-medium text-blue-700">
                            Đạt định mức {fmtNum(done, doneDecimals)}/{minReq} tiết → tự chấm hệ số {autoCoefStr}
                          </span>
                        ) : (
                          <span className={`font-medium ${autoCoef < SCORING_CONFIG.minCriterionForExcellent ? 'text-rose-700' : 'text-amber-700'}`}>
                            Thiếu {fmtNum(Math.abs(diff), Math.abs(diff) % 1 !== 0 ? 1 : 0)} tiết → tự chấm hệ số {autoCoefStr}
                          </span>
                        )}
                        {manualOverride && !locked && (
                          <button
                            type="button"
                            onClick={() => updateItem(task.code, { coefficient: autoCoefStr })}
                            className="whitespace-nowrap rounded border border-blue-300 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                          >
                            Chấm lại ({autoCoefStr})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Attendance days input & auto-grading for actual working days criterion */}
                {task.is_attendance_criterion && it.active && (() => {
                  const pct = totalWorkDays > 0 ? (workDays / totalWorkDays) * 100 : 0;
                  const autoCoef = calcAttendanceCoef(workDays, totalWorkDays);
                  const autoCoefStr = autoCoef.toFixed(2).replace('.', ',');
                  const manualOverride = Math.abs(currentCoef - autoCoef) > 0.005;
                  const workDec = workDays % 1 !== 0 ? 1 : 0;
                  const totalDec = totalWorkDays % 1 !== 0 ? 1 : 0;
                  const offDec = daysOff % 1 !== 0 ? 1 : 0;

                  return (
                    <div className="mt-3 flex flex-col gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
                          Số ngày nghỉ
                          <input
                            type="number"
                            min={0}
                            max={totalWorkDays}
                            step={0.5}
                            disabled={locked}
                            value={daysOff}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const clamped = Number.isFinite(raw)
                                ? Math.min(totalWorkDays, Math.max(0, raw))
                                : 0;
                              syncAttendanceToItems(totalWorkDays, clamped);
                            }}
                            className="h-8 w-20 rounded-md border border-emerald-300 bg-white px-2 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none disabled:bg-slate-100"
                          />
                        </label>
                        <span className="text-xs text-slate-700">
                          Thực tế:{' '}
                          <strong className="tabular-nums text-slate-900">
                            {fmtNum(workDays, workDec)}/{fmtNum(totalWorkDays, totalDec)}
                          </strong>{' '}
                          ngày ·{' '}
                          <strong className="tabular-nums text-slate-900">
                            {fmtNum(pct, 1)}%
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {daysOff === 0 ? (
                          <span className="font-medium text-emerald-700">
                            Làm việc đủ chuẩn {fmtNum(workDays, workDec)}/{fmtNum(totalWorkDays, totalDec)} ngày → tự chấm hệ số {autoCoefStr}
                          </span>
                        ) : (
                          <span
                            className={`font-medium ${
                              autoCoef < SCORING_CONFIG.minCriterionForExcellent
                                ? 'text-rose-700'
                                : 'text-amber-700'
                            }`}
                          >
                            Nghỉ {fmtNum(daysOff, offDec)} ngày → tự chấm hệ số {autoCoefStr}
                          </span>
                        )}
                        {manualOverride && !locked && (
                          <button
                            type="button"
                            onClick={() => updateItem(task.code, { coefficient: autoCoefStr })}
                            className="whitespace-nowrap rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                          >
                            Chấm lại ({autoCoefStr})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Controls row */}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={it.active}
                      onChange={(e) => updateItem(task.code, { active: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    {task.is_team_lead_bonus
                      ? 'Là Tổ trưởng chuyên môn (tối đa 3đ · không chọn vẫn quy đổi đủ 100đ)'
                      : 'Có phát sinh'}
                  </label>

                  {!locked && it.active && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-1 text-xs text-slate-500">Chọn nhanh:</span>
                      {COEFFICIENT_PRESETS.map((p) => {
                        const active = Math.abs(currentCoef - p.num) < 0.001;
                        return (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => updateItem(task.code, { coefficient: p.value })}
                            className={`h-7 rounded-md border px-2 font-mono text-[11px] font-medium transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    Hệ số
                    <input
                      type="text"
                      disabled={locked || !it.active}
                      value={it.coefficient}
                      onChange={(e) => updateItem(task.code, { coefficient: e.target.value })}
                      className={`h-8 w-16 rounded-md border px-2 text-center font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 ${
                        res.belowMinForExcellent && it.active
                          ? 'border-amber-400 bg-amber-50'
                          : 'border-slate-300'
                      }`}
                    />
                  </label>
                </div>

                {/* Evidence & note row */}
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <label className="flex flex-col gap-1 text-xs text-slate-600 sm:col-span-7">
                    {task.require_evidence === false
                      ? 'Link minh chứng Google Drive / Docs (không bắt buộc)'
                      : 'Link minh chứng Google Drive / Docs (bắt buộc khi gửi)'}
                    <input
                      type="text"
                      disabled={locked || !it.active}
                      placeholder="https://drive.google.com/..."
                      value={it.evidence}
                      onChange={(e) => updateItem(task.code, { evidence: e.target.value })}
                      className={`h-9 rounded-md border px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 ${
                        res.invalidUrl
                          ? 'border-rose-400 bg-rose-50/40'
                          : res.missingEvidence
                            ? 'border-amber-300 bg-amber-50/30'
                            : 'border-slate-300'
                      }`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-slate-600 sm:col-span-5">
                    Ghi chú / Mô tả minh chứng
                    <input
                      type="text"
                      disabled={locked || !it.active}
                      placeholder="Tên file hoặc ghi chú ngắn..."
                      value={it.note}
                      onChange={(e) => updateItem(task.code, { note: e.target.value })}
                      className="h-9 rounded-md border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>
                </div>

                {res.warning && !locked && it.active && (
                  <p
                    className={`mt-2 flex items-center gap-1 text-xs font-medium ${
                      res.invalidUrl ? 'text-rose-700' : 'text-amber-700'
                    }`}
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {res.warning}
                  </p>
                )}
                {res.belowMinForExcellent && it.active && (
                  <p className="mt-1.5 text-xs font-medium text-amber-800">
                    Lưu ý: Hệ số dưới 0,70 sẽ không đủ điều kiện xếp loại “Hoàn thành xuất sắc nhiệm vụ”.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Self Comment */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-900">
          Tự nhận xét (không bắt buộc)
          <textarea
            rows={2}
            disabled={locked}
            value={selfComment}
            onChange={(e) => setSelfComment(e.target.value)}
            placeholder="Việc nổi bật, khó khăn trong quý..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
          />
        </label>
        {computed.missingCodes.length > 0 && !locked && (
          <p className="mt-2 text-xs font-medium text-amber-700">
            Cần bổ sung link minh chứng trước khi gửi ở mục: {computed.missingCodes.join(', ')}.
          </p>
        )}
        {computed.cappedByMinCoef && (
          <p className="mt-1.5 text-xs font-medium text-amber-800">
            Tổng điểm ≥ 90,0 nhưng có tiêu chí dưới 0,70 ({computed.belowThresholdCodes.join(', ')}) nên xếp loại tạm tính là “Hoàn thành tốt nhiệm vụ”.
          </p>
        )}
      </section>

      {/* Sticky summary & action bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="text-xl font-bold tabular-nums text-blue-700">
              {fmtNum(computed.total, 1)}
              <span className="text-sm font-normal text-slate-500">
                {' '}
                / {fmtNum(computed.targetMaxTotal, 0)}đ
              </span>
            </span>
            <span className={`text-sm font-semibold ${gradeTextColor(computed.grade)}`}>
              {computed.grade}
            </span>
            <span className="hidden text-xs tabular-nums text-slate-500 sm:inline">
              I: {fmtNum(computed.sumI, 1)}đ · II: {fmtNum(computed.sumII, 1)}đ
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {feedback && (
              <span
                className={`mr-1 text-xs font-medium ${
                  feedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {feedback.text}
              </span>
            )}

            {status === 'Chờ xác nhận' && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => onWithdraw(selectedPeriod)}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" />
                Rút lại phiếu
              </button>
            )}

            {!locked && (
              <>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSave(false)}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  Lưu nháp
                </button>
                {!confirmSubmit ? (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setConfirmSubmit(true)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    {isSaving ? 'Đang gửi...' : 'Gửi đánh giá'}
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => setConfirmSubmit(false)}
                      className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSave(true)}
                      className="h-9 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSaving ? 'Đang gửi...' : 'Xác nhận gửi'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
