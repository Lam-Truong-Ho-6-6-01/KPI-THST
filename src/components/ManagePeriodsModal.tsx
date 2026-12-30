import { useState } from 'react';
import { CalendarPlus, Lock, Trash2, Unlock, X } from 'lucide-react';
import { formatPeriodLabel } from '../lib/kpiEngine';
import type { KpiPeriod, SubmissionRecord } from '../types/kpi';

interface ManagePeriodsModalProps {
  periods: KpiPeriod[];
  submissions: SubmissionRecord[];
  onClose: () => void;
  onAddPeriod: (period: KpiPeriod) => void;
  onTogglePeriod: (maKy: string) => void;
  onDeletePeriod: (maKy: string) => void;
}

const QUARTER_ROMAN: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const QUARTER_DUE_DAY_MONTH: Record<number, string> = {
  1: '25/03',
  2: '25/06',
  3: '25/09',
  4: '25/12',
};

function suggestSchoolYear(quarter: number, year: number): string {
  // Năm học Việt Nam: Quý III & IV thuộc năm học year-(year+1); Quý I & II thuộc (year-1)-year
  return quarter >= 3 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function ManagePeriodsModal({
  periods,
  submissions,
  onClose,
  onAddPeriod,
  onTogglePeriod,
  onDeletePeriod,
}: ManagePeriodsModalProps) {
  const defaultYear = 2027;
  const [quarter, setQuarter] = useState<number>(3);
  const [year, setYear] = useState<number>(defaultYear);
  const [schoolYear, setSchoolYear] = useState<string>(() => suggestSchoolYear(3, defaultYear));
  const [dueDate, setDueDate] = useState<string>(() => `${QUARTER_DUE_DAY_MONTH[3]}/${defaultYear}`);
  const [status, setStatus] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const [error, setError] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const handleQuarterOrYearChange = (nextQ: number, nextY: number) => {
    setQuarter(nextQ);
    setYear(nextY);
    setSchoolYear(suggestSchoolYear(nextQ, nextY));
    setDueDate(`${QUARTER_DUE_DAY_MONTH[nextQ]}/${nextY}`);
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(year) || year < 2024 || year > 2050) {
      setError('Năm không hợp lệ (nhập từ 2024 đến 2050).');
      return;
    }
    const maKy = `${year}-Q${quarter}`;
    if (periods.some((p) => String(p.MaKy).toUpperCase() === maKy.toUpperCase())) {
      setError(`Kỳ đánh giá Quý ${QUARTER_ROMAN[quarter]}/${year} (${maKy}) đã tồn tại.`);
      return;
    }
    if (!schoolYear.trim()) {
      setError('Vui lòng nhập năm học (ví dụ: 2027-2028).');
      return;
    }

    onAddPeriod({
      MaKy: maKy,
      Thang: `${QUARTER_ROMAN[quarter]}/${year}`,
      NamHoc: schoolYear.trim(),
      HanGui: dueDate.trim(),
      TrangThai: status,
    });
    setError('');
    // Suggest the next quarter automatically for quick multi-period creation
    const nextQ = quarter === 4 ? 1 : quarter + 1;
    const nextY = quarter === 4 ? year + 1 : year;
    handleQuarterOrYearChange(nextQ, nextY);
  };

  const countSubmissions = (maKy: string) =>
    submissions.filter((s) => String(s.MaKy) === String(maKy)).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Quản lý kỳ đánh giá</h3>
            <p className="text-xs text-slate-500">
              Dành cho Admin, Hiệu trưởng và Phó hiệu trưởng.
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="text-xs font-semibold text-slate-800">Thêm kỳ đánh giá mới</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Quý
              <select
                value={quarter}
                onChange={(e) => handleQuarterOrYearChange(Number(e.target.value), year)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal text-slate-900"
              >
                <option value={1}>Quý I</option>
                <option value={2}>Quý II</option>
                <option value={3}>Quý III</option>
                <option value={4}>Quý IV</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Năm
              <input
                type="number"
                min={2024}
                max={2050}
                value={year}
                onChange={(e) =>
                  handleQuarterOrYearChange(quarter, Number(e.target.value) || defaultYear)
                }
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal tabular-nums text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Năm học
              <input
                type="text"
                value={schoolYear}
                onChange={(e) => setSchoolYear(e.target.value)}
                placeholder="2026-2027"
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal tabular-nums text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Hạn gửi
              <input
                type="text"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                placeholder="25/09/2027"
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal tabular-nums text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 col-span-2 sm:col-span-1">
              Trạng thái
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'OPEN' | 'CLOSED')}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900"
              >
                <option value="OPEN">Đang mở</option>
                <option value="CLOSED">Đã khóa</option>
              </select>
            </label>
          </div>

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-slate-500">
              Mã kỳ tự động:{' '}
              <strong className="font-mono text-slate-800">{`${year}-Q${quarter}`}</strong>
            </span>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
            >
              <CalendarPlus className="h-4 w-4" />
              Thêm kỳ đánh giá
            </button>
          </div>
        </form>

        <div className="mt-4 max-h-64 overflow-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3.5 py-2 font-medium">Kỳ đánh giá</th>
                <th className="px-3.5 py-2 font-medium">Năm học</th>
                <th className="px-3.5 py-2 font-medium">Hạn gửi</th>
                <th className="px-3.5 py-2 font-medium">Trạng thái</th>
                <th className="px-3.5 py-2 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {periods.map((p) => {
                const subCount = countSubmissions(p.MaKy);
                const canDelete = periods.length > 1 && subCount === 0;
                return (
                  <tr key={p.MaKy} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-slate-900">{formatPeriodLabel(p)}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {p.MaKy}
                        {subCount > 0 ? ` · ${subCount} phiếu` : ''}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-700">{p.NamHoc}</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-600">{p.HanGui || '—'}</td>
                    <td className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      <span
                        className={
                          p.TrangThai === 'OPEN' ? 'text-emerald-700' : 'text-slate-400'
                        }
                      >
                        {p.TrangThai === 'OPEN' ? 'Đang mở' : 'Đã khóa'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onTogglePeriod(p.MaKy)}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {p.TrangThai === 'OPEN' ? (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              Khóa
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3.5 w-3.5" />
                              Mở
                            </>
                          )}
                        </button>
                        {canDelete &&
                          (confirmDeleteKey === p.MaKy ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePeriod(p.MaKy);
                                setConfirmDeleteKey(null);
                              }}
                              className="h-7 rounded-md bg-rose-600 px-2 text-xs font-medium text-white hover:bg-rose-700"
                            >
                              Xóa thật
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(p.MaKy)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-700"
                              title="Xóa kỳ chưa có phiếu"
                              aria-label="Xóa kỳ"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
