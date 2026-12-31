import { COMMON_CRITERIA, ORG_INFO, getPositionGroup } from '../data/kpiData';
import type { KhungCode, KpiPeriod, KpiUser, ScoreRecord, SubmissionRecord } from '../types/kpi';
import { fmtNum, formatPeriodLabel } from './kpiEngine';

function escHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export function getCriterionMeta(
  section: 'I' | 'II',
  code: string,
  positionOrKhung?: KhungCode | string | null,
  vaiTro?: string | null
) {
  if (section === 'I') {
    const found = COMMON_CRITERIA.find((c) => c.MaTieuChi === code);
    return {
      title: found ? found.TenTieuChi : code,
      maxPoints: found ? found.DiemToiDa : 0,
      requireEvidence: false,
      isTeamLeadBonus: false,
    };
  }
  const posGroup = getPositionGroup(positionOrKhung, vaiTro);
  let found = posGroup.items.find((t) => t.code === code);
  if (!found) {
    const legacyMatch = /^(?:A|B|Đ|KT)\.(\d+)$/.exec(code);
    if (legacyMatch) {
      found = posGroup.items.find((t) => t.code === `4.${legacyMatch[1]}`);
    }
  }
  return {
    title: found ? found.title : code,
    maxPoints: found ? found.max_score : 0,
    requireEvidence: found ? found.require_evidence !== false : true,
    isTeamLeadBonus: Boolean(found?.is_team_lead_bonus),
  };
}

export function buildPL3DocumentHtml(
  user: KpiUser,
  period: KpiPeriod,
  submission: SubmissionRecord | null,
  scores: ScoreRecord[]
): string {
  const sub = submission;
  const p1 = scores.filter((x) => x.Phan === 'I');
  const p2 = scores.filter((x) => x.Phan === 'II');
  const posGroup = getPositionGroup(user.Khung, user.VaiTro);
  const posLabel = posGroup.position_name;
  const teamLeadDef = posGroup.items.find((t) => t.is_team_lead_bonus);
  const hasActiveTeamLead = Boolean(
    teamLeadDef && p2.some((r) => r.MaTieuChi === teamLeadDef.code && r.CoPhatSinh)
  );
  const maxII = teamLeadDef && !hasActiveTeamLead ? 70 - teamLeadDef.max_score : 70;
  const maxTotal = 30 + maxII;
  const roleUpper = String(user.VaiTro || '').toUpperCase();
  const roleTitle = roleUpper.includes('TỔ TRƯỞNG')
    ? 'PHÓ HIỆU TRƯỞNG'
    : roleUpper.includes('PHÓ HIỆU TRƯỞNG') || roleUpper.includes('PHT')
      ? 'HIỆU TRƯỞNG'
      : 'TỔ TRƯỞNG';

  const rowsI = p1.length
    ? p1
        .map((r) => {
          const meta = getCriterionMeta('I', r.MaTieuChi, user.Khung, user.VaiTro);
          return `<tr>
            <td style="text-align:center">${escHtml(r.MaTieuChi)}</td>
            <td>${escHtml(meta.title)}</td>
            <td style="text-align:center">${fmtNum(meta.maxPoints, 0)}</td>
            <td style="text-align:center">${fmtNum(r.HeSoChot, 2)}</td>
            <td style="text-align:right">${fmtNum(r.Diem, 1)}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="5" style="text-align:center"><i>Chưa lưu điểm Phần I</i></td></tr>`;

  const rowsII = p2.length
    ? p2
        .map((r) => {
          const meta = getCriterionMeta('II', r.MaTieuChi, user.Khung, user.VaiTro);
          const displayMax = meta.maxPoints;
          const periodsInfo =
            r.SoDuocGiao > 0
              ? `<br><i style="font-size:10pt">(${fmtNum(r.SoHoanThanh, r.SoHoanThanh % 1 !== 0 ? 1 : 0)}/${fmtNum(r.SoDuocGiao, 0)} tiết/tuần)</i>`
              : '';
          return `<tr>
            <td style="text-align:center">${escHtml(r.MaTieuChi)}</td>
            <td>${escHtml(meta.title)}${periodsInfo}</td>
            <td style="text-align:center">${r.CoPhatSinh ? fmtNum(displayMax, 0) : 'KPS'}</td>
            <td style="text-align:center">${fmtNum(r.HeSoChot, 2)}</td>
            <td style="text-align:right">${fmtNum(r.Diem, 1)}</td>
          </tr>`;
        })
        .join('')
    : `<tr><td colspan="5" style="text-align:center"><i>Chưa lưu điểm Phần II</i></td></tr>`;

  return `<div style="font-family:'Times New Roman',serif;font-size:13pt;line-height:1.35;color:#000">
    <table style="width:100%;border:0;border-collapse:collapse">
      <tr>
        <td style="width:45%;text-align:center;vertical-align:top;border:0">${escHtml(ORG_INFO.parentOrg)}<br><b>${escHtml(ORG_INFO.schoolName)}</b></td>
        <td style="width:55%;text-align:center;vertical-align:top;border:0"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br><b>Độc lập - Tự do - Hạnh phúc</b></td>
      </tr>
    </table>
    <p style="text-align:right;font-style:italic;margin:8px 0">${escHtml(ORG_INFO.location)}, ngày ..... tháng ..... năm .....</p>
    <p style="text-align:center;margin:10px 0"><b>Phụ lục III</b><br><b>PHIẾU THEO DÕI, ĐÁNH GIÁ VIÊN CHỨC, NGƯỜI LAO ĐỘNG ${escHtml(formatPeriodLabel(period).toUpperCase())}</b></p>
    <p style="margin:4px 0">Họ và tên: <b>${escHtml(user.HoTen)}</b> &nbsp;&nbsp;&nbsp; Chức danh/VTVL: <b>${escHtml(user.VaiTro)} (${escHtml(posLabel)})</b></p>
    <p style="margin:4px 0 8px">Đơn vị/Tổ: <b>${escHtml(user.ToNhom)}</b> &nbsp;&nbsp;&nbsp; Ngày công: <b>${sub?.NgayCong ?? 0}/${sub?.NgayLamViec ?? 0}</b></p>

    <p style="margin:8px 0 4px"><b>I. Tiêu chí chung (tối đa 30 điểm)</b></p>
    <table style="width:100%;border-collapse:collapse;font-size:11.5pt" border="1" cellpadding="4">
      <tr style="background:#f1f5f9"><th>Mã</th><th>Nội dung tiêu chí</th><th>Tối đa</th><th>Hệ số</th><th>Điểm</th></tr>
      ${rowsI}
      <tr><td colspan="4" style="text-align:right"><b>Cộng phần I</b></td><td style="text-align:right"><b>${fmtNum(sub?.DiemPhanI ?? 0, 1)}</b></td></tr>
    </table>

    <p style="margin:10px 0 4px"><b>II. Tiêu chí đặc thù – ${escHtml(posLabel)} (tối đa ${maxII} điểm)</b></p>
    <table style="width:100%;border-collapse:collapse;font-size:11.5pt" border="1" cellpadding="4">
      <tr style="background:#f1f5f9"><th>Mã</th><th>Nội dung tiêu chí</th><th>Tối đa</th><th>Hệ số</th><th>Điểm</th></tr>
      ${rowsII}
      <tr><td colspan="4" style="text-align:right"><b>Cộng phần II</b></td><td style="text-align:right"><b>${fmtNum(sub?.DiemPhanII ?? 0, 1)}</b></td></tr>
    </table>

    <p style="margin:10px 0 4px"><b>III. Tổng hợp kết quả đánh giá, xếp loại</b></p>
    <p style="margin:4px 0">Tổng điểm (Phần I + Phần II): <b>${fmtNum(sub?.TongDiem ?? 0, 1)} / ${maxTotal} điểm</b> &nbsp;&nbsp;&nbsp; Xếp loại: <b>${escHtml(sub?.XepLoai || 'Chưa xếp loại')}</b></p>
    <p style="margin:4px 0">Trạng thái phiếu: <b>${escHtml(sub?.TrangThai || 'Nháp')}</b></p>
    <p style="margin:4px 0">Tự nhận xét: ${escHtml(sub?.TuNhanXet || 'Không có')}</p>
    <p style="margin:4px 0">Nhận xét xác nhận: ${escHtml(sub?.NhanXetXN || '........................................')}</p>

    <p style="margin:10px 0 4px"><b>IV. Giải trình và kiến nghị</b></p>
    <p style="margin:4px 0">1. Giải trình nhiệm vụ chậm, chưa hoàn thành; nguyên nhân khách quan:<br>${escHtml(sub?.PhanIV_GiaiTrinh || 'Không có')}</p>
    <p style="margin:4px 0">2. Ý kiến bảo lưu, kiến nghị (nếu có):<br>${escHtml(sub?.PhanIV_KienNghi || 'Không có')}</p>

    <table style="width:100%;border:0;border-collapse:collapse;margin-top:20px;text-align:center">
      <tr>
        <td style="width:33%;border:0;vertical-align:top"><b>NGƯỜI TỰ ĐÁNH GIÁ</b><br><i style="font-size:11pt">(Ký, ghi rõ họ tên)</i><br><br><br><br><b>${escHtml(user.HoTen)}</b></td>
        <td style="width:33%;border:0;vertical-align:top"><b>${escHtml(roleTitle)} XÁC NHẬN</b><br><i style="font-size:11pt">(Ký, ghi rõ họ tên)</i><br><br><br><br><b>${escHtml(sub?.NguoiXacNhan || '')}</b></td>
        <td style="width:34%;border:0;vertical-align:top"><b>HIỆU TRƯỞNG PHÊ DUYỆT</b><br><i style="font-size:11pt">(Ký, đóng dấu)</i><br><br><br><br><b>${escHtml(sub?.NguoiPheDuyet || '')}</b></td>
      </tr>
    </table>
  </div>`;
}

export function downloadPL3Word(
  user: KpiUser,
  period: KpiPeriod,
  submission: SubmissionRecord | null,
  scores: ScoreRecord[]
): void {
  const body = buildPL3DocumentHtml(user, period, submission, scores);
  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<title>Phụ lục III</title>
<style>@page{size:A4;margin:1.5cm 1.5cm 1.5cm 2cm} body{font-family:'Times New Roman',serif;}</style>
</head>
<body>${body}</body>
</html>`;
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = user.HoTen.replace(/\s+/g, '_');
  a.href = url;
  a.download = `PLIII_${period.MaKy}_${safeName}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
