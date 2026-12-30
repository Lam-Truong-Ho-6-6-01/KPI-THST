import { useMemo, useState } from 'react';
import { CheckCheck, Eye, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { resolvePermissions } from '../lib/auth';
import { getPositionLabel } from '../data/kpiData';
import {
  fmtNum,
  formatPeriodLabel,
  gradeTextColor,
  shortGradeLabel,
  statusTextColor,
} from '../lib/kpiEngine';
import type { KpiPeriod, KpiUser, ScoreRecord, SubmissionRecord } from '../types/kpi';
import { SubmissionDetailModal } from './SubmissionDetailModal';

interface ReviewApproveViewProps {
  mode: 'review' | 'approve';
  currentUser: KpiUser;
  users: KpiUser[];
  periods: KpiPeriod[];
  selectedPeriod: string;
  onPeriodChange: (p: string) => void;
  submissions: SubmissionRecord[];
  scores: ScoreRecord[];
  onReviewAction: (
    targetEmail: string,
    period: string,
    action: 'confirm' | 'return',
    comment: string
  ) => void;
  onApproveAction: (
    targetEmail: string,
    period: string,
    action: 'approve' | 'unapprove' | 'return',
    comment: string
  ) => void;
  onApproveAll: (period: string) => number;
  onOpenPL3: (email: string, period: string) => void;
  onManagePeriods?: () => void;
  onDeleteSubmission?: (targetEmail: string, period: string) => void;
}

export function ReviewApproveView({
  mode,
  currentUser,
  users,
  periods,
  selectedPeriod,
  onPeriodChange,
  submissions,
  scores,
  onReviewAction,
  onApproveAction,
  onApproveAll,
  onOpenPL3,
  onManagePeriods,
  onDeleteSubmission,
}: ReviewApproveViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>(
    mode === 'review' ? 'Chờ xác nhận' : 'ALL'
  );
  const [search, setSearch] = useState('');
  const [detailTarget, setDetailTarget] = useState<string | null>(null);
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>('');

  const flags = resolvePermissions(currentUser);
  const userMap = useMemo(() => {
    const m: Record<string, KpiUser> = {};
    users.forEach((u) => {
      m[u.Email.toLowerCase()] = u;
    });
    return m;
  }, [users]);

  const scopedRows = useMemo(() => {
    const myRole = currentUser.VaiTro.toUpperCase();
    const onlyOwnTeam =
      mode === 'review' &&
      !flags.isAdmin &&
      !myRole.includes('HIỆU TRƯỞNG') &&
      !myRole.includes('HIEU_TRUONG') &&
      !myRole.includes('PHT') &&
      !myRole.includes('PHÓ HIỆU TRƯỞNG');

    return submissions
      .filter((s) => String(s.MaKy) === String(selectedPeriod))
      .map((s) => ({
        sub: s,
        user: userMap[s.Email.toLowerCase()] || {
          Email: s.Email,
          HoTen: s.Email,
          VaiTro: '',
          ToNhom: '',
          Khung: 'C' as const,
          TrangThai: 'ACTIVE' as const,
        },
      }))
      .filter((row) =>
        onlyOwnTeam
          ? row.user.ToNhom.trim().toLowerCase() === currentUser.ToNhom.trim().toLowerCase()
          : true
      );
  }, [submissions, selectedPeriod, userMap, mode, flags.isAdmin, currentUser]);

  const stats = useMemo(() => {
    const cnt = { pending: 0, ok: 0, wait: 0, xs: 0, tot: 0, ht: 0, kht: 0 };
    scopedRows.forEach(({ sub }) => {
      if (sub.TrangThai === 'Chờ phê duyệt') cnt.pending++;
      if (sub.TrangThai === 'Đã phê duyệt') cnt.ok++;
      if (sub.TrangThai === 'Chờ xác nhận') cnt.wait++;
      const short = shortGradeLabel(sub.XepLoai);
      if (short === 'Xuất sắc') cnt.xs++;
      else if (short === 'Tốt') cnt.tot++;
      else if (short === 'Hoàn thành') cnt.ht++;
      else if (short === 'Không HT') cnt.kht++;
    });
    return cnt;
  }, [scopedRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedRows.filter(({ sub, user }) => {
      const okStatus = statusFilter === 'ALL' || sub.TrangThai === statusFilter;
      const okSearch =
        !q ||
        user.HoTen.toLowerCase().includes(q) ||
        user.Email.toLowerCase().includes(q) ||
        user.ToNhom.toLowerCase().includes(q);
      return okStatus && okSearch;
    });
  }, [scopedRows, statusFilter, search]);

  const activePeriodObj =
    periods.find((p) => p.MaKy === selectedPeriod) ||
    ({ MaKy: selectedPeriod, Thang: selectedPeriod, NamHoc: '2026-2027', HanGui: '', TrangThai: 'OPEN' } as KpiPeriod);

  const detailRow = detailTarget
    ? scopedRows.find((r) => r.sub.Email.toLowerCase() === detailTarget.toLowerCase()) || null
    : null;

  const handleApproveAll = () => {
    const count = onApproveAll(selectedPeriod);
    setNotice(
      count > 0
        ? `Đã phê duyệt ${count} phiếu đang chờ phê duyệt.`
        : 'Hiện không có phiếu nào ở trạng thái "Chờ phê duyệt".'
    );
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {mode === 'review' ? 'Xác nhận phiếu thành viên' : 'Phê duyệt phiếu toàn trường'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {mode === 'review'
                ? `Phạm vi: ${flags.isAdmin ? 'Toàn trường (Admin)' : currentUser.ToNhom} · Tổng ${scopedRows.length} phiếu`
                : 'Rà soát 4 mức xếp loại (Xuất sắc ≥90 · Tốt 75–89,9 · Hoàn thành 60–74,9 · Không HT <60) trước khi phê duyệt.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Kỳ đánh giá"
                value={selectedPeriod}
                onChange={(e) => onPeriodChange(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {periods.map((p) => (
                  <option key={p.MaKy} value={p.MaKy}>
                    {formatPeriodLabel(p)}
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

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm họ tên, email, tổ..."
                className="h-9 w-52 rounded-lg border border-slate-300 pl-8 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {mode === 'approve' && (
              <button
                type="button"
                onClick={handleApproveAll}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
              >
                <CheckCheck className="h-4 w-4" />
                Duyệt tất cả đang chờ
              </button>
            )}
          </div>
        </div>

        {/* Unboxed summary row with hairline dividers */}
        {mode === 'approve' && (
          <div className="mt-5 grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 py-3 sm:grid-cols-6">
            {[
              { label: 'Chờ duyệt', val: stats.pending },
              { label: 'Đã duyệt', val: stats.ok },
              { label: 'Xuất sắc', val: stats.xs },
              { label: 'Tốt', val: stats.tot },
              { label: 'Hoàn thành', val: stats.ht },
              { label: 'Không HT', val: stats.kht },
            ].map((s) => (
              <div key={s.label} className="px-3 text-center first:pl-0">
                <div className="text-xs text-slate-500">{s.label}</div>
                <div className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">
                  {s.val}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Segmented status filter */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(onDeleteSubmission
              ? ['ALL', 'Nháp', 'Chờ xác nhận', 'Chờ phê duyệt', 'Đã phê duyệt', 'Trả lại']
              : ['ALL', 'Chờ xác nhận', 'Chờ phê duyệt', 'Đã phê duyệt', 'Trả lại']
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'ALL' ? 'Tất cả' : st}
              </button>
            ))}
          </div>
          {notice && <span className="text-xs font-medium text-emerald-700">{notice}</span>}
        </div>

        {/* Table */}
        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          {filteredRows.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              Không có phiếu nào phù hợp bộ lọc hiện tại.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-4 py-2.5 font-medium">Họ tên</th>
                  <th className="px-4 py-2.5 font-medium">Tổ / Khung</th>
                  <th className="px-4 py-2.5 text-right font-medium">Điểm I / II</th>
                  <th className="px-4 py-2.5 text-right font-medium">Tổng</th>
                  <th className="px-4 py-2.5 text-center font-medium">Xếp loại</th>
                  <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                  <th className="px-4 py-2.5 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map(({ sub, user }) => (
                  <tr key={sub.Email} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{user.HoTen}</div>
                      <div className="text-xs text-slate-500">{user.Email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">{user.ToNhom}</div>
                      <div className="text-xs text-slate-500">
                        {getPositionLabel(user.Khung, user.VaiTro)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {fmtNum(sub.DiemPhanI, 1)} / {fmtNum(sub.DiemPhanII, 1)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {fmtNum(sub.TongDiem, 1)}
                    </td>
                    <td
                      className={`px-4 py-3 text-center text-xs font-semibold ${gradeTextColor(sub.XepLoai)}`}
                      title={sub.XepLoai}
                    >
                      {shortGradeLabel(sub.XepLoai)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold">
                      <span className={statusTextColor(sub.TrangThai)}>{sub.TrangThai}</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(sub.Email)}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Mở xem
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPL3(sub.Email, sub.MaKy)}
                        className="ml-1.5 inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        PL III
                      </button>
                      {onDeleteSubmission && (flags.isAdmin || flags.canManageUsers) && (
                        confirmDeleteEmail === sub.Email ? (
                          <span className="ml-1.5 inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSubmission(sub.Email, sub.MaKy);
                                setConfirmDeleteEmail(null);
                                if (detailTarget?.toLowerCase() === sub.Email.toLowerCase()) {
                                  setDetailTarget(null);
                                }
                                setNotice(`Đã xóa phiếu đánh giá của ${user.HoTen}.`);
                              }}
                              className="inline-flex h-8 items-center rounded-md bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-700"
                            >
                              Xóa thật
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEmail(null)}
                              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Hủy
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEmail(sub.Email)}
                            title="Xóa phiếu đánh giá"
                            aria-label={`Xóa phiếu của ${user.HoTen}`}
                            className="ml-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {detailRow && (
        <SubmissionDetailModal
          mode={mode}
          user={detailRow.user}
          period={activePeriodObj}
          submission={detailRow.sub}
          scores={scores.filter(
            (r) =>
              r.Email.toLowerCase() === detailRow.sub.Email.toLowerCase() &&
              String(r.MaKy) === String(selectedPeriod)
          )}
          onClose={() => setDetailTarget(null)}
          onOpenPL3={() => onOpenPL3(detailRow.sub.Email, selectedPeriod)}
          onAction={(action, comment) => {
            if (mode === 'review' && (action === 'confirm' || action === 'return')) {
              onReviewAction(detailRow.sub.Email, selectedPeriod, action, comment);
              setNotice(
                action === 'confirm'
                  ? `Đã xác nhận phiếu của ${detailRow.user.HoTen}.`
                  : `Đã trả lại phiếu của ${detailRow.user.HoTen}.`
              );
            } else if (
              mode === 'approve' &&
              (action === 'approve' || action === 'unapprove' || action === 'return')
            ) {
              onApproveAction(detailRow.sub.Email, selectedPeriod, action, comment);
              setNotice(`Đã cập nhật trạng thái phiếu của ${detailRow.user.HoTen}.`);
            }
            setDetailTarget(null);
          }}
        />
      )}
    </div>
  );
}
