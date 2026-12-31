import { useState } from 'react';
import { ExternalLink, FileText, X } from 'lucide-react';
import { getPositionGroup, getPositionLabel } from '../data/kpiData';
import { compareCriterionCode, fmtNum, gradeTextColor, statusTextColor } from '../lib/kpiEngine';
import { getCriterionMeta } from '../lib/pl3Export';
import type { KpiPeriod, KpiUser, ScoreRecord, SubmissionRecord } from '../types/kpi';

interface SubmissionDetailModalProps {
  mode: 'review' | 'approve';
  user: KpiUser;
  period: KpiPeriod;
  submission: SubmissionRecord;
  scores: ScoreRecord[];
  onClose: () => void;
  onAction: (action: 'confirm' | 'return' | 'approve' | 'unapprove', comment: string) => void;
  onOpenPL3: () => void;
}

export function SubmissionDetailModal({
  mode,
  user,
  period,
  submission,
  scores,
  onClose,
  onAction,
  onOpenPL3,
}: SubmissionDetailModalProps) {
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  const handleAction = (action: 'confirm' | 'return' | 'approve' | 'unapprove') => {
    if (action === 'return' && !comment.trim()) {
      setError('Vui lòng nhập lý do trả lại phiếu.');
      return;
    }
    setError('');
    onAction(action, comment.trim());
  };

  const posGroup = getPositionGroup(user.Khung, user.VaiTro);
  const teamLeadDef = posGroup.items.find((t) => t.is_team_lead_bonus);
  const hasTeamLead = teamLeadDef
    ? scores.some(
        (r) =>
          r.Phan === 'II' &&
          getCriterionMeta('II', r.MaTieuChi, user.Khung, user.VaiTro).code === teamLeadDef.code &&
          r.CoPhatSinh
      )
    : false;
  const maxII = teamLeadDef && !hasTeamLead ? Math.max(0, 70 - teamLeadDef.max_score) : 70;
  const maxTotal = 30 + maxII;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-6">
      <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Phiếu {period.Thang} · {user.HoTen}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              {user.ToNhom} · {getPositionLabel(user.Khung, user.VaiTro)} · Ngày làm việc thực tế{' '}
              {fmtNum(submission.NgayCong, submission.NgayCong % 1 !== 0 ? 1 : 0)}/
              {fmtNum(submission.NgayLamViec, submission.NgayLamViec % 1 !== 0 ? 1 : 0)} (nghỉ{' '}
              {fmtNum(
                Math.max(0, submission.NgayLamViec - submission.NgayCong),
                Math.max(0, submission.NgayLamViec - submission.NgayCong) % 1 !== 0 ? 1 : 0
              )}{' '}
              ngày) ·{' '}
              <span className={`font-semibold ${statusTextColor(submission.TrangThai)}`}>
                {submission.TrangThai}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-800">
          <span>
            Tổng điểm: <strong className="tabular-nums">{fmtNum(submission.TongDiem, 1)}</strong> /{' '}
            {maxTotal}
          </span>
          <span className="tabular-nums text-slate-500">
            (I: {fmtNum(submission.DiemPhanI, 1)} · II: {fmtNum(submission.DiemPhanII, 1)})
          </span>
          <span>
            Xếp loại:{' '}
            <strong className={gradeTextColor(submission.XepLoai)}>{submission.XepLoai}</strong>
          </span>
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3 py-2 font-medium">Mã</th>
                <th className="px-3 py-2 font-medium">Nội dung</th>
                <th className="px-3 py-2 text-center font-medium">Tối đa</th>
                <th className="px-3 py-2 text-right font-medium">Hệ số</th>
                <th className="px-3 py-2 text-right font-medium">Điểm</th>
                <th className="px-3 py-2 font-medium">Minh chứng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...scores]
                .sort((a, b) => {
                  if (a.Phan !== b.Phan) return a.Phan === 'I' ? -1 : 1;
                  return compareCriterionCode(a.MaTieuChi, b.MaTieuChi);
                })
                .map((r, idx) => {
                const meta = getCriterionMeta('II' === r.Phan ? 'II' : 'I', r.MaTieuChi, user.Khung, user.VaiTro);
                const displayMax = meta.maxPoints;
                return (
                  <tr key={`${r.Phan}-${meta.code}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono font-medium text-slate-700">
                      {meta.code}
                    </td>
                    <td className="px-3 py-2 text-slate-900">
                      <div>{meta.title}</div>
                      {r.Phan === 'II' && r.SoDuocGiao > 0 && (
                        <div className="mt-0.5 text-[11px] tabular-nums text-blue-700">
                          {meta.isAttendanceCriterion
                            ? `Ngày làm việc thực tế: ${fmtNum(r.SoHoanThanh, r.SoHoanThanh % 1 !== 0 ? 1 : 0)}/${fmtNum(r.SoDuocGiao, r.SoDuocGiao % 1 !== 0 ? 1 : 0)} ngày (nghỉ ${fmtNum(Math.max(0, r.SoDuocGiao - r.SoHoanThanh), Math.max(0, r.SoDuocGiao - r.SoHoanThanh) % 1 !== 0 ? 1 : 0)} ngày)`
                            : `Số tiết: ${fmtNum(r.SoHoanThanh, r.SoHoanThanh % 1 !== 0 ? 1 : 0)}/${fmtNum(r.SoDuocGiao, 0)} tiết/tuần`}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums text-slate-600">
                      {r.Phan === 'II' && !r.CoPhatSinh ? 'KPS' : fmtNum(displayMax, 0)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                      {fmtNum(r.HeSoChot, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums text-slate-900">
                      {fmtNum(r.Diem, 1)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.MinhChung ? (
                        <a
                          href={r.MinhChung}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                        >
                          Mở MC <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : r.Phan === 'II' &&
                        r.CoPhatSinh &&
                        meta.code !== 'E.1' &&
                        meta.requireEvidence !== false ? (
                        <span className="font-medium text-rose-700">Thiếu</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                      {r.MinhChungVuot && (
                        <a
                          href={r.MinhChungVuot}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 inline-flex items-center gap-1 text-emerald-700 hover:underline"
                        >
                          MC vượt ({r.LoaiVuot})
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(submission.TuNhanXet || submission.NhanXetXN) && (
          <div className="mt-3 space-y-1 text-xs text-slate-700">
            {submission.TuNhanXet && (
              <p>
                <strong>Tự nhận xét:</strong> {submission.TuNhanXet}
              </p>
            )}
            {submission.NhanXetXN && (
              <p>
                <strong>Nhận xét xác nhận ({submission.NguoiXacNhan}):</strong>{' '}
                {submission.NhanXetXN}
              </p>
            )}
          </div>
        )}

        <div className="mt-4 border-t border-slate-200 pt-4">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            Nhận xét / Lý do trả lại (bắt buộc khi trả lại)
            <textarea
              rows={2}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                if (error) setError('');
              }}
              placeholder="Nhập nhận xét xác nhận hoặc lý do cần bổ sung minh chứng..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </label>
          {error && <p className="mt-1.5 text-xs font-medium text-rose-700">{error}</p>}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {mode === 'review' && (
              <>
                {submission.TrangThai === 'Chờ xác nhận' && (
                  <button
                    type="button"
                    onClick={() => handleAction('confirm')}
                    className="h-9 whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    Xác nhận đạt
                  </button>
                )}
                {(submission.TrangThai === 'Chờ xác nhận' ||
                  submission.TrangThai === 'Chờ phê duyệt') && (
                  <button
                    type="button"
                    onClick={() => handleAction('return')}
                    className="h-9 whitespace-nowrap rounded-lg bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700"
                  >
                    Trả lại bổ sung
                  </button>
                )}
              </>
            )}

            {mode === 'approve' && (
              <>
                {submission.TrangThai === 'Chờ phê duyệt' && (
                  <button
                    type="button"
                    onClick={() => handleAction('approve')}
                    className="h-9 whitespace-nowrap rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    Phê duyệt
                  </button>
                )}
                {submission.TrangThai === 'Đã phê duyệt' && (
                  <button
                    type="button"
                    onClick={() => handleAction('unapprove')}
                    className="h-9 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-4 text-sm font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Hủy phê duyệt
                  </button>
                )}
                {(submission.TrangThai === 'Chờ phê duyệt' ||
                  submission.TrangThai === 'Chờ xác nhận') && (
                  <button
                    type="button"
                    onClick={() => handleAction('return')}
                    className="h-9 whitespace-nowrap rounded-lg bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700"
                  >
                    Trả lại bổ sung
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onOpenPL3}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-4 w-4" />
              Xuất Phiếu PL III
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
