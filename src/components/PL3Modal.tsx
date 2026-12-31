import { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { compareCriterionCode, fmtNum, formatPeriodLabel } from '../lib/kpiEngine';
import {
  downloadPL3Word,
  formatRolePosition,
  getCriterionMeta,
  isVicePrincipalApprover,
} from '../lib/pl3Export';
import { ORG_INFO, getPositionGroup } from '../data/kpiData';
import type { KpiPeriod, KpiUser, ScoreRecord, SubmissionRecord } from '../types/kpi';

interface PL3ModalProps {
  user: KpiUser;
  users?: KpiUser[];
  period: KpiPeriod;
  submission: SubmissionRecord | null;
  scores: ScoreRecord[];
  onClose: () => void;
  onSavePartIV: (email: string, periodCode: string, giaiTrinh: string, kienNghi: string) => void;
}

export function PL3Modal({
  user,
  users,
  period,
  submission,
  scores,
  onClose,
  onSavePartIV,
}: PL3ModalProps) {
  const autoSignedByVice = isVicePrincipalApprover(submission?.NguoiPheDuyet, users);
  const [giaiTrinh, setGiaiTrinh] = useState(submission?.PhanIV_GiaiTrinh ?? '');
  const [kienNghi, setKienNghi] = useState(submission?.PhanIV_KienNghi ?? '');
  const [signedByVicePrincipal, setSignedByVicePrincipal] = useState<boolean>(autoSignedByVice);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setGiaiTrinh(submission?.PhanIV_GiaiTrinh ?? '');
    setKienNghi(submission?.PhanIV_KienNghi ?? '');
    setSignedByVicePrincipal(isVicePrincipalApprover(submission?.NguoiPheDuyet, users));
    setMsg('');
  }, [
    submission?.Email,
    submission?.MaKy,
    submission?.PhanIV_GiaiTrinh,
    submission?.PhanIV_KienNghi,
    submission?.NguoiPheDuyet,
    users,
  ]);

  const p1 = [...scores.filter((x) => x.Phan === 'I')].sort((a, b) =>
    compareCriterionCode(a.MaTieuChi, b.MaTieuChi)
  );
  const p2 = [...scores.filter((x) => x.Phan === 'II')].sort((a, b) =>
    compareCriterionCode(a.MaTieuChi, b.MaTieuChi)
  );
  const posGroup = getPositionGroup(user.Khung, user.VaiTro);
  const posLabel = posGroup.position_name;
  const roleDisplay = formatRolePosition(user.VaiTro, posLabel);
  const teamLeadDef = posGroup.items.find((t) => t.is_team_lead_bonus);
  const hasActiveTeamLead = Boolean(
    teamLeadDef &&
      p2.some(
        (r) =>
          getCriterionMeta('II', r.MaTieuChi, user.Khung, user.VaiTro).code === teamLeadDef.code &&
          r.CoPhatSinh
      )
  );
  const maxII = teamLeadDef && !hasActiveTeamLead ? 70 - teamLeadDef.max_score : 70;
  const maxTotal = 30 + maxII;
  const roleUpper = String(user.VaiTro || '').toUpperCase();
  const roleTitle = roleUpper.includes('TỔ TRƯỞNG')
    ? 'PHÓ HIỆU TRƯỞNG'
    : roleUpper.includes('PHÓ HIỆU TRƯỞNG') || roleUpper.includes('PHT')
      ? 'HIỆU TRƯỞNG'
      : 'TỔ TRƯỞNG';

  const handleSavePartIV = () => {
    if (!submission) {
      setMsg('Vui lòng Lưu nháp phiếu trước khi lưu Phần IV.');
      return;
    }
    onSavePartIV(user.Email, period.MaKy, giaiTrinh.trim(), kienNghi.trim());
    setMsg('Đã lưu Phần IV và cập nhật bản xem trước.');
  };

  const handleDownloadWord = () => {
    const mergedSub: SubmissionRecord | null = submission
      ? {
          ...submission,
          PhanIV_GiaiTrinh: giaiTrinh.trim(),
          PhanIV_KienNghi: kienNghi.trim(),
        }
      : null;
    downloadPL3Word(user, period, mergedSub, scores, {
      users,
      signedByVicePrincipal,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/55 p-4 sm:p-6">
      <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Phiếu Phụ lục III (Khổ A4 · Times New Roman)
            </h3>
            <p className="text-xs text-slate-500">
              {user.HoTen} · {formatPeriodLabel(period)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadWord}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Tải Word (.doc)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-blue-800"
            >
              <Printer className="h-4 w-4" />
              In / Lưu PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Part IV editor */}
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="text-xs font-semibold text-slate-800">
            Phần IV – Tự ghi trước khi xuất phiếu
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-slate-600">
              1. Giải trình nhiệm vụ chậm, chưa hoàn thành; nguyên nhân khách quan
              <textarea
                rows={2}
                value={giaiTrinh}
                onChange={(e) => {
                  setGiaiTrinh(e.target.value);
                  if (msg) setMsg('');
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-600">
              2. Ý kiến bảo lưu, kiến nghị (nếu có)
              <textarea
                rows={2}
                value={kienNghi}
                onChange={(e) => {
                  setKienNghi(e.target.value);
                  if (msg) setMsg('');
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSavePartIV}
                className="h-8 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Lưu Phần IV & cập nhật xem trước
              </button>
              {msg && (
                <span
                  className={`text-xs font-medium ${
                    submission ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {msg}
                </span>
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={signedByVicePrincipal}
                onChange={(e) => setSignedByVicePrincipal(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Phó Hiệu trưởng ký thay (KT. HIỆU TRƯỞNG)
            </label>
          </div>
        </div>

        {/* Printable A4 sheet */}
        <div
          id="pl3-print-area"
          className="pl3-sheet mt-4 overflow-x-auto rounded-lg border border-slate-300 bg-white p-6 text-[13pt]"
        >
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className="w-[45%] text-center align-top">
                  {ORG_INFO.parentOrg}
                  <br />
                  <strong>{ORG_INFO.schoolName}</strong>
                </td>
                <td className="w-[55%] text-center align-top">
                  <strong>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong>
                  <br />
                  <strong>Độc lập - Tự do - Hạnh phúc</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="my-2 text-right italic">
            {ORG_INFO.location}, ngày ..... tháng ..... năm .....
          </p>

          <p className="my-3 text-center">
            <strong>Phụ lục III</strong>
            <br />
            <strong>
              PHIẾU THEO DÕI, ĐÁNH GIÁ VIÊN CHỨC, NGƯỜI LAO ĐỘNG {formatPeriodLabel(period).toUpperCase()}
            </strong>
          </p>

          <p className="my-1">
            Họ và tên: <strong>{user.HoTen}</strong> &nbsp;&nbsp;&nbsp; Chức danh/VTVL:{' '}
            <strong>{roleDisplay}</strong>
          </p>
          <p className="mb-3 mt-1">
            Đơn vị/Tổ: <strong>{user.ToNhom}</strong> &nbsp;&nbsp;&nbsp; Số ngày làm việc thực tế:{' '}
            <strong>
              {fmtNum(submission?.NgayCong ?? 0, (submission?.NgayCong ?? 0) % 1 !== 0 ? 1 : 0)}/
              {fmtNum(submission?.NgayLamViec ?? 0, (submission?.NgayLamViec ?? 0) % 1 !== 0 ? 1 : 0)}
            </strong>{' '}
            <span>
              (Nghỉ:{' '}
              {fmtNum(
                Math.max(0, (submission?.NgayLamViec ?? 0) - (submission?.NgayCong ?? 0)),
                Math.max(0, (submission?.NgayLamViec ?? 0) - (submission?.NgayCong ?? 0)) % 1 !== 0
                  ? 1
                  : 0
              )}{' '}
              ngày)
            </span>
          </p>

          <p className="mb-1 mt-2">
            <strong>I. Tiêu chí chung (tối đa 30 điểm)</strong>
          </p>
          <table className="w-full border-collapse border border-black text-[11pt]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-1">Mã</th>
                <th className="border border-black px-2 py-1 text-left">Nội dung tiêu chí</th>
                <th className="border border-black px-2 py-1">Tối đa</th>
                <th className="border border-black px-2 py-1">Hệ số</th>
                <th className="border border-black px-2 py-1 text-right">Điểm</th>
              </tr>
            </thead>
            <tbody>
              {p1.length === 0 ? (
                <tr>
                  <td colSpan={5} className="border border-black px-2 py-2 text-center italic">
                    Chưa lưu điểm Phần I
                  </td>
                </tr>
              ) : (
                p1.map((r, idx) => {
                  const meta = getCriterionMeta('I', r.MaTieuChi, user.Khung, user.VaiTro);
                  return (
                    <tr key={`${meta.code}-${idx}`}>
                      <td className="border border-black px-2 py-1 text-center">{meta.code}</td>
                      <td className="border border-black px-2 py-1">{meta.title}</td>
                      <td className="border border-black px-2 py-1 text-center">
                        {fmtNum(meta.maxPoints, 0)}
                      </td>
                      <td className="border border-black px-2 py-1 text-center">
                        {fmtNum(r.HeSoChot, 2)}
                      </td>
                      <td className="border border-black px-2 py-1 text-right">
                        {fmtNum(r.Diem, 1)}
                      </td>
                    </tr>
                  );
                })
              )}
              <tr>
                <td colSpan={4} className="border border-black px-2 py-1 text-right">
                  <strong>Cộng phần I</strong>
                </td>
                <td className="border border-black px-2 py-1 text-right">
                  <strong>{fmtNum(submission?.DiemPhanI ?? 0, 1)}</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mb-1 mt-3">
            <strong>II. Tiêu chí đặc thù – {posLabel} (tối đa {maxII} điểm)</strong>
          </p>
          <table className="w-full border-collapse border border-black text-[11pt]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-1">Mã</th>
                <th className="border border-black px-2 py-1 text-left">Nội dung tiêu chí</th>
                <th className="border border-black px-2 py-1">Tối đa</th>
                <th className="border border-black px-2 py-1">Hệ số</th>
                <th className="border border-black px-2 py-1 text-right">Điểm</th>
              </tr>
            </thead>
            <tbody>
              {p2.length === 0 ? (
                <tr>
                  <td colSpan={5} className="border border-black px-2 py-2 text-center italic">
                    Chưa lưu điểm Phần II
                  </td>
                </tr>
              ) : (
                p2.map((r, idx) => {
                  const meta = getCriterionMeta('II', r.MaTieuChi, user.Khung, user.VaiTro);
                  const displayMax = meta.maxPoints;
                  return (
                    <tr key={`${meta.code}-${idx}`}>
                      <td className="border border-black px-2 py-1 text-center">{meta.code}</td>
                      <td className="border border-black px-2 py-1">
                        {meta.title}
                        {r.SoDuocGiao > 0 && (
                          <div className="text-[11px] italic">
                            {meta.isAttendanceCriterion
                              ? `(${fmtNum(r.SoHoanThanh, r.SoHoanThanh % 1 !== 0 ? 1 : 0)}/${fmtNum(r.SoDuocGiao, r.SoDuocGiao % 1 !== 0 ? 1 : 0)} ngày · nghỉ ${fmtNum(Math.max(0, r.SoDuocGiao - r.SoHoanThanh), Math.max(0, r.SoDuocGiao - r.SoHoanThanh) % 1 !== 0 ? 1 : 0)} ngày)`
                              : `(${fmtNum(r.SoHoanThanh, r.SoHoanThanh % 1 !== 0 ? 1 : 0)}/${fmtNum(r.SoDuocGiao, 0)} tiết/tuần)`}
                          </div>
                        )}
                      </td>
                      <td className="border border-black px-2 py-1 text-center">
                        {r.CoPhatSinh ? fmtNum(displayMax, 0) : 'KPS'}
                      </td>
                      <td className="border border-black px-2 py-1 text-center">
                        {fmtNum(r.HeSoChot, 2)}
                      </td>
                      <td className="border border-black px-2 py-1 text-right">
                        {fmtNum(r.Diem, 1)}
                      </td>
                    </tr>
                  );
                })
              )}
              <tr>
                <td colSpan={4} className="border border-black px-2 py-1 text-right">
                  <strong>Cộng phần II</strong>
                </td>
                <td className="border border-black px-2 py-1 text-right">
                  <strong>{fmtNum(submission?.DiemPhanII ?? 0, 1)}</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="mb-1 mt-3">
            <strong>III. Tổng hợp kết quả đánh giá, xếp loại</strong>
          </p>
          <p className="my-1">
            Tổng điểm (Phần I + Phần II):{' '}
            <strong>{fmtNum(submission?.TongDiem ?? 0, 1)} / {maxTotal} điểm</strong> &nbsp;&nbsp;&nbsp;
            Xếp loại: <strong>{submission?.XepLoai || 'Chưa xếp loại'}</strong>
          </p>
          <p className="my-1">
            Trạng thái phiếu: <strong>{submission?.TrangThai || 'Nháp'}</strong>
          </p>
          <p className="my-1">Tự nhận xét: {submission?.TuNhanXet || 'Không có'}</p>
          <p className="my-1">
            Nhận xét xác nhận: {submission?.NhanXetXN || '........................................'}
          </p>

          <p className="mb-1 mt-3">
            <strong>IV. Giải trình và kiến nghị</strong>
          </p>
          <p className="my-1">
            1. Giải trình nhiệm vụ chậm, chưa hoàn thành; nguyên nhân khách quan:
            <br />
            {giaiTrinh || 'Không có'}
          </p>
          <p className="my-1">
            2. Ý kiến bảo lưu, kiến nghị (nếu có):
            <br />
            {kienNghi || 'Không có'}
          </p>

          <table className="mt-6 w-full border-collapse text-center">
            <tbody>
              <tr>
                <td className="w-[33%] align-top">
                  <strong>NGƯỜI TỰ ĐÁNH GIÁ</strong>
                  <br />
                  <i className="text-[11pt]">(Ký, ghi rõ họ tên)</i>
                  <div className="h-16" />
                  <strong>{user.HoTen}</strong>
                </td>
                <td className="w-[33%] align-top">
                  <strong>{roleTitle} XÁC NHẬN</strong>
                  <br />
                  <i className="text-[11pt]">(Ký, ghi rõ họ tên)</i>
                  <div className="h-16" />
                  <strong>{submission?.NguoiXacNhan || ''}</strong>
                </td>
                <td className="w-[34%] align-top">
                  {signedByVicePrincipal ? (
                    <>
                      <strong>KT. HIỆU TRƯỞNG</strong>
                      <br />
                      <strong>PHÓ HIỆU TRƯỞNG</strong>
                    </>
                  ) : (
                    <strong>HIỆU TRƯỞNG PHÊ DUYỆT</strong>
                  )}
                  <br />
                  <i className="text-[11pt]">(Ký, đóng dấu)</i>
                  <div className="h-16" />
                  <strong>{submission?.NguoiPheDuyet || ''}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
