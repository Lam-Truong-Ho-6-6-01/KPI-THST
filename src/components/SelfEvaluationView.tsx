import { useEffect, useMemo, useState } from 'react';
import { BONUS_OPTIONS, COMMON_CRITERIA, KHUNG_LABELS, TASK_DEFINITIONS } from '../data/kpiData';
import {
  buildScoreRecords,
  computeEvaluation,
  fmtNum,
  formatPeriodLabel,
  statusTextColor,
} from '../lib/kpiEngine';
import type {
  BonusType,
  EvaluationDraftItem,
  KpiPeriod,
  KpiUser,
  ScoreRecord,
  SubmissionRecord,
  SubmissionStatus,
} from '../types/kpi';
import { FileText, Plus, RotateCcw, Save, Send } from 'lucide-react';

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
    }
  ) => void;
  onWithdraw: (period: string) => void;
  onOpenPL3: (email: string, periodCode: string) => void;
  onManagePeriods?: () => void;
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
}: SelfEvaluationViewProps) {
  const tasksForKhung = useMemo(
    () =>
      TASK_DEFINITIONS.filter(
        (t) => t.Khung.toUpperCase() === user.Khung.toUpperCase() && t.TrangThai !== 'INACTIVE'
      ),
    [user.Khung]
  );

  const buildInitialItems = (): EvaluationDraftItem[] => {
    const map: Record<string, ScoreRecord> = {};
    for (const r of savedScores) map[r.MaTieuChi] = r;

    const commonItems: EvaluationDraftItem[] = COMMON_CRITERIA.map((c) => {
      const sv = map[c.MaTieuChi];
      return {
        section: 'I',
        code: c.MaTieuChi,
        maxPoints: c.DiemToiDa,
        active: true,
        assigned: 0,
        completed: 0,
        coefficient: sv ? String(sv.HeSoCoBan).replace('.', ',') : '0,85',
        evidence: '',
        bonusType: '',
        earlyDays: 0,
        bonusEvidence: '',
        bonusDesc: '',
        note: '',
      };
    });

    const taskItems: EvaluationDraftItem[] = tasksForKhung.map((t) => {
      const sv = map[t.MaTieuChi];
      return {
        section: 'II',
        code: t.MaTieuChi,
        maxPoints: t.DiemToiDa,
        active: sv ? sv.CoPhatSinh : true,
        assigned: sv ? sv.SoDuocGiao : 0,
        completed: sv ? sv.SoHoanThanh : 0,
        coefficient: sv ? String(sv.HeSoCoBan).replace('.', ',') : '0,90',
        evidence: sv ? sv.MinhChung : '',
        bonusType: (sv ? sv.LoaiVuot : '') as BonusType,
        earlyDays: sv ? sv.NgaySom : 0,
        bonusEvidence: sv ? sv.MinhChungVuot : '',
        bonusDesc: sv ? sv.DienGiaiVuot : '',
        note: sv ? sv.GhiChu : '',
      };
    });

    return [...commonItems, ...taskItems];
  };

  const [items, setItems] = useState<EvaluationDraftItem[]>(buildInitialItems);
  const [workDays, setWorkDays] = useState<number>(submission?.NgayCong ?? 63);
  const [totalWorkDays, setTotalWorkDays] = useState<number>(submission?.NgayLamViec ?? 63);
  const [selfComment, setSelfComment] = useState<string>(submission?.TuNhanXet ?? '');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  useEffect(() => {
    setItems(buildInitialItems());
    setWorkDays(submission?.NgayCong ?? 63);
    setTotalWorkDays(submission?.NgayLamViec ?? 63);
    setSelfComment(submission?.TuNhanXet ?? '');
    setFeedback(null);
    setConfirmSubmit(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.Email, user.Khung, selectedPeriod, submission?.TrangThai, submission?.UpdatedAt]);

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

  const handleSave = (isSubmit: boolean) => {
    if (isSubmit) {
      if (computed.missingCodes.length > 0) {
        setFeedback({
          type: 'err',
          text: `Thiếu minh chứng sản phẩm ở mục: ${computed.missingCodes.join(', ')}.`,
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
      if (computed.missingBonusCodes.length > 0) {
        setFeedback({
          type: 'err',
          text: `Thiếu hoặc sai định dạng link minh chứng vượt ở mục: ${computed.missingBonusCodes.join(', ')}.`,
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
    });
    setConfirmSubmit(false);
    setFeedback({
      type: 'ok',
      text: `${isSubmit ? 'Đã gửi phiếu' : 'Đã lưu nháp'} (${fmtNum(computed.total, 1)} điểm · Xếp loại ${computed.grade}).`,
    });
  };

  const fillSampleEvidence = () => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.section === 'II' && it.active && it.code !== 'E.1' && !it.evidence.trim()) {
          return {
            ...it,
            evidence: 'https://drive.google.com/drive/folders/minh-chung-thang',
          };
        }
        return it;
      })
    );
    setFeedback({
      type: 'ok',
      text: 'Đã điền nhanh link Google Drive mẫu cho các mục đang trống để bạn chạy thử.',
    });
  };

  return (
    <div className="space-y-6 pb-24">
      {/* Header / Context bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{user.HoTen}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span>{user.VaiTro}</span>
              <span aria-hidden="true">·</span>
              <span>{user.ToNhom}</span>
              <span aria-hidden="true">·</span>
              <span>
                Khung {user.Khung} ({KHUNG_LABELS[user.Khung] || ''})
              </span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${statusTextColor(status)}`}>{status}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              <span>Kỳ đánh giá</span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Kỳ đánh giá"
                  value={selectedPeriod}
                  onChange={(e) => onPeriodChange(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
              Ngày công thực tế
              <input
                type="number"
                min={0}
                disabled={locked}
                value={workDays}
                onChange={(e) => setWorkDays(Math.max(0, Number(e.target.value) || 0))}
                className="h-9 w-24 rounded-lg border border-slate-300 px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Ngày làm việc quý
              <input
                type="number"
                min={1}
                disabled={locked}
                value={totalWorkDays}
                onChange={(e) => setTotalWorkDays(Math.max(1, Number(e.target.value) || 1))}
                className="h-9 w-24 rounded-lg border border-slate-300 px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
              />
            </label>
            <button
              type="button"
              onClick={() => onOpenPL3(user.Email, selectedPeriod)}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <FileText className="h-4 w-4" />
              Phiếu PL III
            </button>
          </div>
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
      </section>

      {/* Part I: Common Criteria */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              I. Tiêu chí chung
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tối đa 30 điểm · Không bắt buộc minh chứng · Mặc định 0,85 (hỗ trợ nhập dấu phẩy)
            </p>
          </div>
          <div className="text-sm font-semibold tabular-nums text-slate-900">
            Cộng Phần I: {fmtNum(computed.sumI, 1)} / 30,0 đ
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {COMMON_CRITERIA.map((c) => {
            const it = items.find((x) => x.code === c.MaTieuChi);
            const res = computed.byCode[c.MaTieuChi];
            if (!it || !res) return null;
            return (
              <div
                key={c.MaTieuChi}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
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
                <div className="flex shrink-0 items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    Hệ số
                    <input
                      type="text"
                      disabled={locked}
                      value={it.coefficient}
                      onChange={(e) => updateItem(c.MaTieuChi, { coefficient: e.target.value })}
                      className="h-8 w-20 rounded-md border border-slate-300 px-2 text-center text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>
                  <div className="w-16 text-right text-sm font-semibold tabular-nums text-slate-900">
                    {fmtNum(res.score, 1)} đ
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Part II: Tasks by Khung */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              II. Kết quả thực hiện nhiệm vụ · Khung {user.Khung}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tối đa 70 điểm (tự quy đổi khi bỏ chọn mục không phát sinh) · Bắt buộc link Google Drive/Docs cho mục phát sinh trừ E.1
            </p>
          </div>
          <div className="flex items-center gap-3">
            {!locked && (
              <button
                type="button"
                onClick={fillSampleEvidence}
                className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Điền nhanh link mẫu
              </button>
            )}
            <span className="text-sm font-semibold tabular-nums text-slate-900">
              Cộng Phần II: {fmtNum(computed.sumII, 1)} / 70,0 đ
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {tasksForKhung.map((task) => {
            const it = items.find((x) => x.code === task.MaTieuChi);
            const res = computed.byCode[task.MaTieuChi];
            if (!it || !res) return null;

            return (
              <div
                key={task.MaTieuChi}
                className={`px-5 py-4 transition-opacity ${it.active ? 'bg-white' : 'bg-slate-50 opacity-70'}`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-slate-900">
                      <span className="font-mono text-xs text-slate-500">{task.MaTieuChi}</span>
                      <span className="text-slate-300">·</span>
                      <span>{task.TenCongViec}</span>
                      <span className="text-xs font-normal text-slate-500">
                        (gốc {task.DiemToiDa}đ · quy đổi {fmtNum(res.effMax, 1)}đ · {task.NguonHeSo})
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{task.SanPham}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="text-sm font-semibold tabular-nums text-slate-900">
                      {fmtNum(res.score, 1)} đ
                    </span>
                    <span className="ml-2 text-xs tabular-nums text-slate-500">
                      hệ số {fmtNum(res.finalCoef, 2)}
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 lg:col-span-2 lg:pt-5">
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={it.active}
                      onChange={(e) => updateItem(task.MaTieuChi, { active: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    Có phát sinh
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-2">
                    Số được giao
                    <input
                      type="number"
                      min={0}
                      disabled={locked || !it.active}
                      value={it.assigned}
                      onChange={(e) =>
                        updateItem(task.MaTieuChi, {
                          assigned: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="h-9 rounded-md border border-slate-300 px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-2">
                    Số hoàn thành
                    <input
                      type="number"
                      min={0}
                      disabled={locked || !it.active}
                      value={it.completed}
                      onChange={(e) =>
                        updateItem(task.MaTieuChi, {
                          completed: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="h-9 rounded-md border border-slate-300 px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-2">
                    Hệ số (mục MC)
                    <input
                      type="text"
                      disabled={locked || !it.active}
                      value={it.coefficient}
                      onChange={(e) => updateItem(task.MaTieuChi, { coefficient: e.target.value })}
                      className="h-9 rounded-md border border-slate-300 px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-4">
                    Link minh chứng {task.MaTieuChi === 'E.1' ? '(không bắt buộc)' : '(bắt buộc)'}
                    <input
                      type="text"
                      disabled={locked || !it.active}
                      placeholder="https://drive.google.com/..."
                      value={it.evidence}
                      onChange={(e) => updateItem(task.MaTieuChi, { evidence: e.target.value })}
                      className={`h-9 rounded-md border px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 ${
                        res.missingEvidence || res.invalidUrl
                          ? 'border-rose-300 bg-rose-50/40'
                          : 'border-slate-300'
                      }`}
                    />
                  </label>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-4">
                    Đề nghị vượt định mức
                    <select
                      disabled={locked || !it.active}
                      value={it.bonusType}
                      onChange={(e) =>
                        updateItem(task.MaTieuChi, { bonusType: e.target.value as BonusType })
                      }
                      className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    >
                      {BONUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-2">
                    Số ngày sớm (V2)
                    <input
                      type="number"
                      min={0}
                      disabled={locked || !it.active || it.bonusType !== 'V2'}
                      value={it.earlyDays}
                      onChange={(e) =>
                        updateItem(task.MaTieuChi, {
                          earlyDays: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="h-9 rounded-md border border-slate-300 px-2.5 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-3">
                    Link minh chứng vượt
                    <input
                      type="text"
                      disabled={locked || !it.active || !it.bonusType}
                      placeholder="https://docs.google.com/..."
                      value={it.bonusEvidence}
                      onChange={(e) =>
                        updateItem(task.MaTieuChi, { bonusEvidence: e.target.value })
                      }
                      className={`h-9 rounded-md border px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100 ${
                        res.missingBonusUrl ? 'border-rose-300 bg-rose-50/40' : 'border-slate-300'
                      }`}
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-slate-600 lg:col-span-3">
                    Diễn giải / Ghi chú
                    <input
                      type="text"
                      disabled={locked || !it.active}
                      value={it.note}
                      onChange={(e) => updateItem(task.MaTieuChi, { note: e.target.value })}
                      className="h-9 rounded-md border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                    />
                  </label>
                </div>

                {res.warning && (
                  <p className="mt-2 text-xs font-medium text-rose-700">{res.warning}</p>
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
          <p className="mt-2 text-xs font-medium text-rose-700">
            Cần kiểm tra: thiếu minh chứng sản phẩm ở mục {computed.missingCodes.join(', ')}.
          </p>
        )}
      </section>

      {/* Sticky summary & action bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-baseline gap-3">
            <span className="text-xl font-bold tabular-nums text-blue-700">
              {fmtNum(computed.total, 1)}
              <span className="text-sm font-normal text-slate-500"> / 100đ</span>
            </span>
            <span className="text-sm font-semibold text-slate-900">
              Xếp loại {computed.grade}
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
                onClick={() => onWithdraw(selectedPeriod)}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-100"
              >
                <RotateCcw className="h-4 w-4" />
                Rút lại phiếu
              </button>
            )}

            {!locked && (
              <>
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Save className="h-4 w-4" />
                  Lưu nháp
                </button>
                {!confirmSubmit ? (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmit(true)}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
                  >
                    <Send className="h-4 w-4" />
                    Gửi đánh giá
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(false)}
                      className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSave(true)}
                      className="h-9 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Xác nhận gửi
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
