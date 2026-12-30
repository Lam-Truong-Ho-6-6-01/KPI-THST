/**
 * KPI - TH PHU LOI (Google Apps Script - Ban tong hop hoan chinh)
 * - Du 9 tieu chi chung (Phu luc I) & 7 khung A-G (Phu luc II)
 * - Xac nhan (To truong/PHT), Phe duyet (Hieu truong), Xuat Phu luc III
 * - Khoa dinh dang email .thsoctrang@cantho.edu.vn + ngoai le 2 tai khoan Admin
 * - Kiem tra link minh chung Google Drive / Docs (khong dung DriveApp cua chu script)
 */
const CFG = {
  APP_NAME: 'KPI - TH Phú Lợi',
  // Chỉ chấp nhận dạng: <tên>.thsoctrang@cantho.edu.vn
  ALLOWED_EMAIL_REGEX: /^[a-z0-9._-]+\.thsoctrang@cantho\.edu\.vn$/i,
  // Danh sách 2 email Admin ngoại lệ (khác đuôi) - THAY BẰNG EMAIL THẬT CỦA BẠN
  ADMIN_EXCEPTIONS: [
    'admin1@gmail.com',
    'admin2@yahoo.com'
  ],
  SHEETS: {
    USERS: 'Users',
    PERIODS: 'Periods',
    COMMON: 'CommonCriteria',
    TASKS: 'Tasks',
    SUBMISSIONS: 'Submissions',
    SCORES: 'Scores',
    LOGS: 'Logs'
  }
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CFG.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Chay 1 lan tu Apps Script Editor de tao/cap nhat cau truc sheet & du lieu chuan */
function setupKpiSchool() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Hãy mở Apps Script từ Google Sheets (Tiện ích mở rộng > Apps Script).');

  const definitions = [
    [CFG.SHEETS.USERS, ['Email','HoTen','VaiTro','ToNhom','Khung','TrangThai']],
    [CFG.SHEETS.PERIODS, ['MaKy','Thang','NamHoc','HanGui','TrangThai']],
    [CFG.SHEETS.COMMON, ['MaTieuChi','TenTieuChi','DiemToiDa','GhiChu']],
    [CFG.SHEETS.TASKS, ['MaCV','Khung','MaTieuChi','TenCongViec','SanPham','DiemToiDa','NguonHeSo','TrangThai']],
    [CFG.SHEETS.SUBMISSIONS, [
      'Email','MaKy','TrangThai','NgayCong','NgayLamViec','TuNhanXet',
      'DiemPhanI','DiemPhanII','TongDiem','XepLoai','LyDoTraLai','UpdatedAt',
      'NguoiXacNhan','NhanXetXN','NgayXacNhan','NguoiPheDuyet','NgayPheDuyet',
      'PhanIV_GiaiTrinh','PhanIV_KienNghi'
    ]],
    [CFG.SHEETS.SCORES, [
      'Timestamp','Email','MaKy','Phan','MaTieuChi','CoPhatSinh',
      'SoDuocGiao','SoHoanThanh','TyLeDat','HeSoCoBan','LoaiVuot',
      'NgaySom','HeSoVuot','HeSoChot','MinhChung','MinhChungVuot',
      'DienGiaiVuot','GhiChu','Diem'
    ]],
    [CFG.SHEETS.LOGS, ['Timestamp','Email','HanhDong','MaKy','NoiDung']]
  ];

  definitions.forEach(([name, headers]) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(headers);
    else sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#dbeafe');
    sh.autoResizeColumns(1, headers.length);
  });

  const seedIfEmpty = (name, rows) => {
    const sh = ss.getSheetByName(name);
    if (sh.getLastRow() <= 1 && rows.length) {
      sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    }
  };

  seedIfEmpty(CFG.SHEETS.USERS, [
    [Session.getActiveUser().getEmail() || 'admin1@gmail.com', 'Người dùng quản trị', 'ADMIN', 'Tổ chuyên môn khối 4', 'C', 'ACTIVE']
  ]);

  seedIfEmpty(CFG.SHEETS.PERIODS, [
    ['2026-12', '12/2026', '2026-2027', '25/12/2026', 'OPEN'],
    ['2027-01', '01/2027', '2026-2027', '25/01/2027', 'OPEN']
  ]);

  const commonSh = ss.getSheetByName(CFG.SHEETS.COMMON);
  if (commonSh.getLastRow() > 1) commonSh.getRange(2, 1, commonSh.getLastRow() - 1, commonSh.getLastColumn()).clearContent();
  const commonRows = [
    ['1.1', 'Phẩm chất chính trị, đạo đức nghề nghiệp', 10, 'Chấp hành chủ trương, quy định; đạo đức, tác phong trong tháng'],
    ['1.2', 'Kỷ luật, kỷ cương; báo cáo trung thực', 6, 'Chấp hành giờ giấc, nội quy; báo cáo đúng sự thật'],
    ['2.1', 'Năng lực chuyên môn theo VTVL', 3, 'Mức độ đáp ứng yêu cầu chuyên môn của vị trí việc làm'],
    ['2.2', 'Đáp ứng việc thường xuyên, đột xuất', 2, 'Kết quả nhận và xử lý việc thường xuyên, đột xuất'],
    ['2.3', 'Trách nhiệm, tham mưu, đề xuất', 1, 'Ý kiến tham mưu, đề xuất được ghi nhận'],
    ['2.4', 'Thái độ phục vụ; phối hợp', 2, 'Phản hồi của đồng nghiệp, học sinh, cha mẹ học sinh'],
    ['3.1', 'Sản phẩm, giải pháp mới', 3, 'Sản phẩm, sáng kiến, giải pháp mới (nếu có)'],
    ['3.2', 'Chịu trách nhiệm, khắc phục sai sót', 2, 'Chủ động nhận trách nhiệm, khắc phục hạn chế'],
    ['3.3', 'Chủ động nhận việc mới, khó', 1, 'Chủ động nhận nhiệm vụ mới, khó']
  ];
  commonSh.getRange(2, 1, commonRows.length, commonRows[0].length).setValues(commonRows);

  const tasksSh = ss.getSheetByName(CFG.SHEETS.TASKS);
  if (tasksSh.getLastRow() > 1) tasksSh.getRange(2, 1, tasksSh.getLastRow() - 1, tasksSh.getLastColumn()).clearContent();
  const taskRows = [
    ['A.1','A','A.1','Số lượng công việc theo chức trách','Danh mục nhiệm vụ; kết quả xử lý; sản phẩm quản lý',6,'KPI','ACTIVE'],
    ['A.2','A','A.2','Chất lượng văn bản, quyết định quản lý','Quyết định, kế hoạch, công văn chỉ đạo, thông báo, báo cáo',10,'KPI','ACTIVE'],
    ['A.3','A','A.3','Tiến độ nhiệm vụ, báo cáo','Báo cáo định kỳ, chuyên đề, hồ sơ hoàn thành đúng hạn',4,'KPI','ACTIVE'],
    ['A.4','A','A.4','Hoàn thành kế hoạch năm học, tháng','Kế hoạch năm học, tháng; báo cáo số liệu chỉ tiêu',10,'MC','ACTIVE'],
    ['A.5','A','A.5','Chất lượng giáo dục; hài lòng','Báo cáo chất lượng; khảo sát; kiểm tra nội bộ',8,'MC','ACTIVE'],
    ['A.6','A','A.6','An ninh, an toàn; tài chính, tài sản','Biên bản kiểm tra; hồ sơ an toàn; báo cáo tài chính, tài sản',6,'MC','ACTIVE'],
    ['A.7','A','A.7','CCHC, chuyển đổi số; khắc phục','Sản phẩm số hóa; dữ liệu phần mềm; báo cáo khắc phục',6,'MC','ACTIVE'],
    ['A.8','A','A.8','Kế hoạch, quy chế; phân công','Kế hoạch, quy chế đã ban hành; quyết định phân công',6,'MC','ACTIVE'],
    ['A.9','A','A.9','Kiểm tra, giám sát; nguồn lực','Kế hoạch, biên bản, kết luận kiểm tra; bố trí nguồn lực',6,'MC','ACTIVE'],
    ['A.10','A','A.10','Đoàn kết nội bộ; dân chủ','Biên bản họp; giải quyết kiến nghị; quy chế dân chủ',4,'MC','ACTIVE'],
    ['A.11','A','A.11','Bồi dưỡng, chăm lo đội ngũ','Kế hoạch, danh sách, chứng nhận, báo cáo bồi dưỡng',4,'MC','ACTIVE'],

    ['B.1','B','B.1','Số lượng công việc; tiết dạy, dự giờ','Thời khóa biểu; phân công; sổ dự giờ; hồ sơ nhiệm vụ',8,'KPI','ACTIVE'],
    ['B.2','B','B.2','Chất lượng kế hoạch, văn bản tham mưu','Kế hoạch chuyên môn, kiểm tra; báo cáo tham mưu',12,'KPI','ACTIVE'],
    ['B.3','B','B.3','Tiến độ nhiệm vụ, báo cáo','Báo cáo tháng, chuyên đề, hồ sơ hoàn thành đúng hạn',5,'KPI','ACTIVE'],
    ['B.4','B','B.4','Hoàn thành mục tiêu lĩnh vực, điểm trường','Báo cáo lĩnh vực phụ trách; số liệu điểm trường',12,'MC','ACTIVE'],
    ['B.5','B','B.5','Nền nếp, an toàn; hài lòng','Biên bản kiểm tra; hồ sơ an toàn; sổ nền nếp; khảo sát',8,'MC','ACTIVE'],
    ['B.6','B','B.6','Đổi mới, chuyển đổi số','Sản phẩm CNTT; học liệu số; dữ liệu quản lý',5,'MC','ACTIVE'],
    ['B.7','B','B.7','Kế hoạch, giao việc, kiểm tra','Kế hoạch công tác; phân công; biên bản kiểm tra',6,'MC','ACTIVE'],
    ['B.8','B','B.8','Phối hợp; xác nhận phiếu đúng hạn','Hồ sơ phối hợp; dữ liệu xác nhận phiếu trên app',6,'MC','ACTIVE'],
    ['B.9','B','B.9','Đoàn kết, dân chủ','Biên bản họp; hồ sơ phối hợp; giải quyết kiến nghị',4,'MC','ACTIVE'],
    ['B.10','B','B.10','Hỗ trợ, bồi dưỡng đội ngũ','Kế hoạch tập huấn; tài liệu; danh sách tham dự',4,'MC','ACTIVE'],

    ['C.1','C','C.1','Đủ số tiết dạy theo thời khóa biểu','Thời khóa biểu; sổ báo giảng; hồ sơ dạy thay nếu có',12,'KPI','ACTIVE'],
    ['C.2','C','C.2','Khối lượng công tác chủ nhiệm','Kế hoạch chủ nhiệm; sổ theo dõi học sinh; phối hợp',8,'KPI','ACTIVE'],
    ['C.3','C','C.3','Nhiệm vụ kiêm nhiệm, đột xuất','Quyết định/phân công; sản phẩm hoàn thành; báo cáo',5,'KPI','ACTIVE'],
    ['C.4','C','C.4','Chất lượng dạy học; tiến bộ học sinh','Kết quả đánh giá HS; dự giờ; dữ liệu tiến bộ HS',15,'KH','ACTIVE'],
    ['C.5','C','C.5','Đánh giá HS đúng quy định; Học bạ số','Hồ sơ đánh giá; học bạ điện tử; dữ liệu nhận xét',6,'KPI','ACTIVE'],
    ['C.6','C','C.6','Sĩ số, nền nếp, an toàn lớp','Danh sách HS; sổ chuyên cần; biên bản xử lý sự việc',6,'MC','ACTIVE'],
    ['C.7','C','C.7','Phối hợp CMHS, đồng nghiệp; hài lòng','Nội dung trao đổi; biên bản họp CMHS; khảo sát',4,'MC','ACTIVE'],
    ['C.8','C','C.8','Đổi mới phương pháp, học liệu số','Giáo án đổi mới; học liệu số; sản phẩm CNTT',4,'KPI','ACTIVE'],
    ['C.9','C','C.9','Đúng hạn dữ liệu, hồ sơ, báo cáo','Dữ liệu cập nhật; hồ sơ lớp; báo cáo nộp đúng hạn',10,'KPI','ACTIVE'],

    ['D.1','D','D.1','Đủ số tiết dạy theo thời khóa biểu','Thời khóa biểu; sổ báo giảng; dữ liệu tiết dạy',12,'KPI','ACTIVE'],
    ['D.2','D','D.2','Khối lượng theo phân công; CLB, phòng bộ môn','Kế hoạch hoạt động; hồ sơ CLB; sổ phòng bộ môn',8,'KPI','ACTIVE'],
    ['D.3','D','D.3','Nhiệm vụ kiêm nhiệm, đột xuất','Văn bản phân công; sản phẩm hoàn thành; báo cáo',5,'KPI','ACTIVE'],
    ['D.4','D','D.4','Chất lượng dạy học môn; tiến bộ HS','Kết quả đánh giá môn; sản phẩm HS; kết quả tiến bộ',15,'KH','ACTIVE'],
    ['D.5','D','D.5','Đánh giá HS đúng quy định','Bài kiểm tra; bảng tổng hợp; dữ liệu nhận xét',6,'KPI','ACTIVE'],
    ['D.6','D','D.6','An toàn giờ học, thiết bị','Sổ theo dõi thiết bị; biên bản bàn giao; kiểm tra phòng',6,'MC','ACTIVE'],
    ['D.7','D','D.7','Phối hợp GVCN, CMHS','Nội dung phối hợp; biên bản trao đổi; kết quả xử lý',4,'MC','ACTIVE'],
    ['D.8','D','D.8','Đổi mới, học liệu số','Giáo án đổi mới; học liệu số; sản phẩm CNTT',4,'KPI','ACTIVE'],
    ['D.9','D','D.9','Đúng hạn dữ liệu, hồ sơ','Hồ sơ chuyên môn; dữ liệu cập nhật; báo cáo đúng hạn',10,'KPI','ACTIVE'],

    ['Đ.1','Đ','Đ.1','Kế hoạch công tác Đội, Sao','Chương trình công tác Đội; kế hoạch tháng, Sao',12,'KPI','ACTIVE'],
    ['Đ.2','Đ','Đ.2','Sinh hoạt dưới cờ, Đội, phong trào','Kịch bản; nội dung sinh hoạt; hình ảnh; sản phẩm',8,'KPI','ACTIVE'],
    ['Đ.3','Đ','Đ.3','Kiêm nhiệm, đột xuất','Văn bản phân công; kết quả công việc; sản phẩm',5,'KPI','ACTIVE'],
    ['Đ.4','Đ','Đ.4','Hiệu quả giáo dục qua hoạt động Đội','Kết quả hoạt động; sản phẩm HS; báo cáo tổng kết',15,'MC','ACTIVE'],
    ['Đ.5','Đ','Đ.5','Theo dõi thi đua, nền nếp','Bảng theo dõi thi đua; xếp loại; dữ liệu nền nếp',6,'MC','ACTIVE'],
    ['Đ.6','Đ','Đ.6','Phối hợp GVCN, CMHS, Đoàn','Kế hoạch phối hợp; biên bản; hoạt động chung',6,'MC','ACTIVE'],
    ['Đ.7','Đ','Đ.7','Bồi dưỡng Ban chỉ huy Liên đội','Kế hoạch, tài liệu, danh sách, kết quả thực hiện',4,'KPI','ACTIVE'],
    ['Đ.8','Đ','Đ.8','Đổi mới hình thức hoạt động','Mô hình mới; sản phẩm truyền thông; hình ảnh',4,'MC','ACTIVE'],
    ['Đ.9','Đ','Đ.9','Hồ sơ, báo cáo đúng hạn','Hồ sơ công tác Đội; báo cáo định kỳ đúng hạn',10,'KPI','ACTIVE'],

    ['E.1','E','E.1','Chuyên môn cá nhân (điểm khung chính × 45/70)','Tự quy đổi từ khung chính C/D; không cần minh chứng riêng',45,'AUTO','ACTIVE'],
    ['E.2','E','E.2','Kết quả hoạt động của tổ','Kế hoạch tổ; biên bản sinh hoạt; báo cáo kết quả tổ',12,'MC','ACTIVE'],
    ['E.3','E','E.3','Xác nhận phiếu thành viên đúng hạn','Dữ liệu xác nhận phiếu trên app; lịch sử rà soát',8,'KPI','ACTIVE'],
    ['E.4','E','E.4','Tập hợp, đoàn kết thành viên','Biên bản sinh hoạt; hồ sơ phối hợp, hỗ trợ thành viên',5,'MC','ACTIVE'],

    ['G.1','G','G.1','Khối lượng theo bản mô tả VTVL','Sổ theo dõi; chứng từ; dữ liệu phần mềm; sản phẩm',18,'KPI','ACTIVE'],
    ['G.2','G','G.2','Kiêm nhiệm, đột xuất','Văn bản giao việc; sản phẩm hoàn thành; báo cáo',7,'KPI','ACTIVE'],
    ['G.3','G','G.3','Chính xác hồ sơ, số liệu, tài sản','Hồ sơ đã xử lý; bảng đối chiếu; chứng từ; sổ sách',18,'KPI','ACTIVE'],
    ['G.4','G','G.4','Thái độ phục vụ; hài lòng','Khảo sát; phản hồi; hồ sơ giải quyết yêu cầu',8,'MC','ACTIVE'],
    ['G.5','G','G.5','An toàn, bảo mật dữ liệu','Phân quyền; nhật ký xử lý; sao lưu; biên bản bàn giao',5,'MC','ACTIVE'],
    ['G.6','G','G.6','Cải tiến quy trình, CNTT','Sản phẩm số hóa; biểu mẫu cải tiến; công cụ quản lý',4,'MC','ACTIVE'],
    ['G.7','G','G.7','Đúng hạn công việc, báo cáo','Sổ tiến độ; lịch sử xử lý; báo cáo đúng hạn',10,'KPI','ACTIVE']
  ];
  tasksSh.getRange(2, 1, taskRows.length, taskRows[0].length).setValues(taskRows);

  log_('SETUP', '', 'Cập nhật cấu trúc hoàn chỉnh (V2 + Email Regex + 2 Admin Exceptions + Drive URL Validation)');
  return 'Đã cập nhật cấu trúc hoàn chỉnh thành công.';
}

/* ==================== PHÂN QUYỀN ==================== */
function getRoleFlags_(vaiTro) {
  const r = String(vaiTro || '').toUpperCase();
  const isAdmin = r.includes('ADMIN') || r.includes('QUAN_TRI') || r.includes('QUẢN TRỊ');
  const isPrincipal = isAdmin || r.includes('HIEU_TRUONG') || r.includes('HIỆU TRƯỞNG');
  const isVice = r.includes('PHT') || r.includes('PHÓ HIỆU TRƯỞNG') || r.includes('PHO_HIEU_TRUONG');
  const isLead = r.includes('TO_TRUONG') || r.includes('TỔ TRƯỞNG');
  return {
    isAdmin,
    canReview: isAdmin || isLead || isVice || isPrincipal,
    canApprove: isAdmin || (isPrincipal && !isVice)
  };
}

function getBootstrap(periodCode) {
  const email = getUserEmail_();
  if (!isValidSchoolEmail_(email)) {
    return {
      authorized: false,
      email: email,
      message: 'Chỉ chấp nhận email trường đúng định dạng ...thsoctrang@cantho.edu.vn. Vui lòng đăng nhập lại bằng đúng tài khoản.'
    };
  }
  const user = findUser_(email);
  if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') {
    return {
      authorized: false,
      email: email,
      message: 'Email chưa được cấp quyền trong sheet Users. Vui lòng liên hệ quản trị viên.'
    };
  }
  const ss = SpreadsheetApp.getActive();
  const periods = readObjects_(ss.getSheetByName(CFG.SHEETS.PERIODS));
  const selectedPeriod = periodCode || (periods[0] ? periods[0].MaKy : '');
  const common = readObjects_(ss.getSheetByName(CFG.SHEETS.COMMON));
  const tasks = readObjects_(ss.getSheetByName(CFG.SHEETS.TASKS))
    .filter(x => String(x.Khung).toUpperCase() === String(user.Khung).toUpperCase() && String(x.TrangThai).toUpperCase() !== 'INACTIVE');

  return {
    authorized: true,
    user: user,
    roleFlags: getRoleFlags_(user.VaiTro),
    periods: periods,
    selectedPeriod: selectedPeriod,
    common: common,
    tasks: tasks,
    submission: getSubmission_(email, selectedPeriod),
    savedScores: getSavedScores_(email, selectedPeriod),
    appName: CFG.APP_NAME
  };
}

/* ==================== NGƯỜI CHẤM ==================== */
function saveDraft(payload) { return persistEvaluation_(payload, 'Nháp', false); }
function submitEvaluation(payload) { return persistEvaluation_(payload, 'Chờ xác nhận', true); }

function withdrawSubmission(payload) {
  const email = getUserEmail_();
  const user = findUser_(email);
  if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Tài khoản chưa được cấp quyền.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
  const rowIdx = findSubmissionRow_(sh, email, payload.period);
  if (rowIdx === -1) throw new Error('Chưa có phiếu để rút lại.');
  if (String(sh.getRange(rowIdx, 3).getValue()) !== 'Chờ xác nhận') {
    throw new Error('Chỉ rút lại được khi phiếu đang ở trạng thái "Chờ xác nhận".');
  }
  sh.getRange(rowIdx, 3).setValue('Nháp');
  sh.getRange(rowIdx, 12).setValue(new Date());
  log_('WITHDRAW', payload.period, 'Rút lại phiếu để sửa');
  return { ok: true, status: 'Nháp' };
}

function savePartIV(payload) {
  const email = getUserEmail_();
  const targetEmail = String(payload.targetEmail || email).trim().toLowerCase();
  const user = findUser_(email);
  const flags = getRoleFlags_(user && user.VaiTro);
  if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Tài khoản chưa được cấp quyền.');
  if (targetEmail !== email && !flags.canReview && !flags.canApprove) {
    throw new Error('Không có quyền sửa Phần IV của người khác.');
  }
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
  const rowIdx = findSubmissionRow_(sh, targetEmail, payload.period);
  if (rowIdx === -1) throw new Error('Chưa lưu phiếu tháng này, vui lòng Lưu nháp trước.');
  sh.getRange(rowIdx, 18).setValue(String(payload.giaiTrinh || '').trim());
  sh.getRange(rowIdx, 19).setValue(String(payload.kienNghi || '').trim());
  sh.getRange(rowIdx, 12).setValue(new Date());
  log_('SAVE_PART_IV', payload.period, 'Lưu Phần IV cho ' + targetEmail);
  return { ok: true };
}

/* ==================== TỔ TRƯỞNG XÁC NHẬN & HIỆU TRƯỞNG PHÊ DUYỆT ==================== */
function getSubmissionsList(periodCode, mode) {
  const email = getUserEmail_();
  const me = findUser_(email);
  if (!me || String(me.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Chưa được cấp quyền.');
  const flags = getRoleFlags_(me.VaiTro);
  if (mode === 'review' && !flags.canReview) throw new Error('Bạn không có quyền xác nhận phiếu.');
  if (mode === 'approve' && !flags.canApprove) throw new Error('Bạn không có quyền phê duyệt phiếu.');

  const ss = SpreadsheetApp.getActive();
  const users = readObjects_(ss.getSheetByName(CFG.SHEETS.USERS));
  const userMap = {};
  users.forEach(u => userMap[String(u.Email || '').trim().toLowerCase()] = u);

  const subs = readObjects_(ss.getSheetByName(CFG.SHEETS.SUBMISSIONS))
    .filter(s => String(s.MaKy) === String(periodCode));

  const list = subs.map(s => {
    const em = String(s.Email || '').trim().toLowerCase();
    const u = userMap[em] || {};
    return {
      Email: em,
      HoTen: u.HoTen || em,
      VaiTro: u.VaiTro || '',
      ToNhom: u.ToNhom || '',
      Khung: u.Khung || '',
      MaKy: s.MaKy,
      TrangThai: s.TrangThai || 'Nháp',
      NgayCong: s.NgayCong,
      NgayLamViec: s.NgayLamViec,
      DiemPhanI: Number(s.DiemPhanI || 0),
      DiemPhanII: Number(s.DiemPhanII || 0),
      TongDiem: Number(s.TongDiem || 0),
      XepLoai: s.XepLoai || '',
      LyDoTraLai: s.LyDoTraLai || '',
      NguoiXacNhan: s.NguoiXacNhan || '',
      NhanXetXN: s.NhanXetXN || '',
      NguoiPheDuyet: s.NguoiPheDuyet || ''
    };
  });

  const myRole = String(me.VaiTro || '').toUpperCase();
  const onlyOwnTeam = !flags.isAdmin && !myRole.includes('HIEU_TRUONG') && !myRole.includes('HIỆU TRƯỞNG') && !myRole.includes('PHT') && !myRole.includes('PHÓ HIỆU TRƯỞNG');
  const filtered = onlyOwnTeam
    ? list.filter(x => String(x.ToNhom).trim().toLowerCase() === String(me.ToNhom).trim().toLowerCase())
    : list;

  return { ok: true, list: filtered, myTeam: me.ToNhom || '', myEmail: email };
}

function getSubmissionDetail(targetEmail, periodCode) {
  const email = getUserEmail_();
  const me = findUser_(email);
  if (!me || String(me.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Chưa được cấp quyền.');
  const tEmail = String(targetEmail || email).trim().toLowerCase();
  const flags = getRoleFlags_(me.VaiTro);
  if (tEmail !== email && !flags.canReview && !flags.canApprove) {
    throw new Error('Không có quyền xem phiếu của người khác.');
  }
  const ss = SpreadsheetApp.getActive();
  const targetUser = findUser_(tEmail) || { Email: tEmail, HoTen: tEmail, VaiTro: '', ToNhom: '', Khung: '' };
  const periodObj = readObjects_(ss.getSheetByName(CFG.SHEETS.PERIODS)).find(p => String(p.MaKy) === String(periodCode)) || { MaKy: periodCode, Thang: periodCode, NamHoc: '2026-2027' };
  const commonMap = {};
  readObjects_(ss.getSheetByName(CFG.SHEETS.COMMON)).forEach(c => commonMap[c.MaTieuChi] = c);
  const taskMap = {};
  readObjects_(ss.getSheetByName(CFG.SHEETS.TASKS)).forEach(t => taskMap[t.MaTieuChi] = t);

  const sub = getSubmission_(tEmail, periodCode);
  const scores = getSavedScores_(tEmail, periodCode).map(r => {
    const meta = r.Phan === 'I' ? commonMap[r.MaTieuChi] : taskMap[r.MaTieuChi];
    return Object.assign({}, r, {
      TenTieuChi: meta ? (meta.TenTieuChi || meta.TenCongViec || r.MaTieuChi) : r.MaTieuChi,
      DiemToiDaGoc: meta ? Number(meta.DiemToiDa || 0) : 0
    });
  });

  return { ok: true, user: targetUser, period: periodObj, submission: sub, scores: scores };
}

function reviewAction(payload) {
  const email = getUserEmail_();
  const me = findUser_(email);
  const flags = getRoleFlags_(me && me.VaiTro);
  if (!me || !flags.canReview) throw new Error('Bạn không có quyền xác nhận phiếu.');

  const tEmail = String(payload.targetEmail || '').trim().toLowerCase();
  if (tEmail === email && !flags.isAdmin) throw new Error('Không được tự xác nhận phiếu của chính mình.');

  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
  const rowIdx = findSubmissionRow_(sh, tEmail, payload.period);
  if (rowIdx === -1) throw new Error('Không tìm thấy phiếu.');
  const curStatus = String(sh.getRange(rowIdx, 3).getValue());

  const now = new Date();
  const note = String(payload.comment || '').trim();

  if (payload.action === 'confirm') {
    if (curStatus !== 'Chờ xác nhận') throw new Error('Phiếu không ở trạng thái Chờ xác nhận.');
    sh.getRange(rowIdx, 3).setValue('Chờ phê duyệt');
    sh.getRange(rowIdx, 11).setValue('');
    sh.getRange(rowIdx, 12).setValue(now);
    sh.getRange(rowIdx, 13).setValue(me.HoTen || email);
    sh.getRange(rowIdx, 14).setValue(note);
    sh.getRange(rowIdx, 15).setValue(now);
    log_('CONFIRM', payload.period, 'Xác nhận phiếu của ' + tEmail + (note ? ' | ' + note : ''));
    return { ok: true, status: 'Chờ phê duyệt' };
  }

  if (payload.action === 'return') {
    if (!note) throw new Error('Vui lòng nhập lý do trả lại phiếu.');
    if (curStatus !== 'Chờ xác nhận' && curStatus !== 'Chờ phê duyệt') {
      throw new Error('Không thể trả lại phiếu ở trạng thái "' + curStatus + '".');
    }
    sh.getRange(rowIdx, 3).setValue('Trả lại');
    sh.getRange(rowIdx, 11).setValue(note);
    sh.getRange(rowIdx, 12).setValue(now);
    sh.getRange(rowIdx, 13).setValue(me.HoTen || email);
    sh.getRange(rowIdx, 14).setValue(note);
    sh.getRange(rowIdx, 15).setValue(now);
    log_('RETURN', payload.period, 'Trả lại phiếu của ' + tEmail + ' | Lý do: ' + note);
    return { ok: true, status: 'Trả lại' };
  }

  throw new Error('Thao tác không hợp lệ.');
}

function approveAction(payload) {
  const email = getUserEmail_();
  const me = findUser_(email);
  const flags = getRoleFlags_(me && me.VaiTro);
  if (!me || !flags.canApprove) throw new Error('Bạn không có quyền phê duyệt phiếu.');

  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
  const now = new Date();

  if (payload.action === 'approve_all') {
    const vals = sh.getDataRange().getValues();
    let count = 0;
    for (let i = 1; i < vals.length; i++) {
      if (String(vals[i][1]) === String(payload.period) && String(vals[i][2]) === 'Chờ phê duyệt') {
        const em = String(vals[i][0]).trim().toLowerCase();
        if (em === email && !flags.isAdmin) continue;
        sh.getRange(i + 1, 3).setValue('Đã phê duyệt');
        sh.getRange(i + 1, 12).setValue(now);
        sh.getRange(i + 1, 16).setValue(me.HoTen || email);
        sh.getRange(i + 1, 17).setValue(now);
        count++;
      }
    }
    log_('APPROVE_ALL', payload.period, 'Phê duyệt hàng loạt ' + count + ' phiếu');
    return { ok: true, count };
  }

  const tEmail = String(payload.targetEmail || '').trim().toLowerCase();
  if (tEmail === email && !flags.isAdmin) throw new Error('Không được tự phê duyệt phiếu của chính mình.');
  const rowIdx = findSubmissionRow_(sh, tEmail, payload.period);
  if (rowIdx === -1) throw new Error('Không tìm thấy phiếu.');
  const curStatus = String(sh.getRange(rowIdx, 3).getValue());
  const note = String(payload.comment || '').trim();

  if (payload.action === 'approve') {
    if (curStatus !== 'Chờ phê duyệt') throw new Error('Chỉ phê duyệt phiếu đang ở trạng thái "Chờ phê duyệt".');
    sh.getRange(rowIdx, 3).setValue('Đã phê duyệt');
    sh.getRange(rowIdx, 12).setValue(now);
    sh.getRange(rowIdx, 16).setValue(me.HoTen || email);
    sh.getRange(rowIdx, 17).setValue(now);
    log_('APPROVE', payload.period, 'Phê duyệt phiếu của ' + tEmail);
    return { ok: true, status: 'Đã phê duyệt' };
  }

  if (payload.action === 'unapprove') {
    if (curStatus !== 'Đã phê duyệt') throw new Error('Phiếu chưa được phê duyệt.');
    sh.getRange(rowIdx, 3).setValue('Chờ phê duyệt');
    sh.getRange(rowIdx, 12).setValue(now);
    sh.getRange(rowIdx, 16).setValue('');
    sh.getRange(rowIdx, 17).setValue('');
    log_('UNAPPROVE', payload.period, 'Hủy phê duyệt phiếu của ' + tEmail);
    return { ok: true, status: 'Chờ phê duyệt' };
  }

  if (payload.action === 'return') {
    if (!note) throw new Error('Vui lòng nhập lý do trả lại phiếu.');
    sh.getRange(rowIdx, 3).setValue('Trả lại');
    sh.getRange(rowIdx, 11).setValue(note);
    sh.getRange(rowIdx, 12).setValue(now);
    log_('HT_RETURN', payload.period, 'Hiệu trưởng trả lại phiếu của ' + tEmail + ' | ' + note);
    return { ok: true, status: 'Trả lại' };
  }

  throw new Error('Thao tác không hợp lệ.');
}

/* ==================== LƯU PHIẾU ==================== */
function persistEvaluation_(payload, targetStatus, isSubmit) {
  const email = getUserEmail_();
  const user = findUser_(email);
  if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Tài khoản chưa được cấp quyền.');
  if (!payload || !payload.period) throw new Error('Thiếu kỳ đánh giá.');

  const ss = SpreadsheetApp.getActive();
  const subSh = ss.getSheetByName(CFG.SHEETS.SUBMISSIONS);
  const existingRow = findSubmissionRow_(subSh, email, payload.period);
  let oldPhanIV_GT = '', oldPhanIV_KN = '';
  if (existingRow !== -1) {
    const curStatus = String(subSh.getRange(existingRow, 3).getValue());
    if (curStatus === 'Chờ xác nhận' || curStatus === 'Chờ phê duyệt' || curStatus === 'Đã phê duyệt') {
      throw new Error('Phiếu đang ở trạng thái "' + curStatus + '", không thể sửa trực tiếp.');
    }
    oldPhanIV_GT = subSh.getRange(existingRow, 18).getValue() || '';
    oldPhanIV_KN = subSh.getRange(existingRow, 19).getValue() || '';
  }

  const items = payload.items || [];
  if (!items.length) throw new Error('Chưa có nội dung để lưu.');

  if (isSubmit) {
    const missing = [], invalid = [], missingBonus = [];
    items.forEach(it => {
      if (it.section === 'II' && it.active && it.code !== 'E.1') {
        const ev = String(it.evidence || '').trim();
        const bEv = String(it.bonusEvidence || '').trim();
        if (!ev) missing.push(it.code);
        else if (!isValidDriveUrl_(ev)) invalid.push(it.code);
        if (it.bonusType && (!bEv || !isValidDriveUrl_(bEv))) missingBonus.push(it.code);
      }
    });
    if (missing.length) throw new Error('Thiếu minh chứng sản phẩm ở mục: ' + missing.join(', '));
    if (invalid.length) throw new Error('Link minh chứng phải là link Google Drive/Docs hợp lệ (bắt đầu bằng https://drive.google.com hoặc https://docs.google.com) ở mục: ' + invalid.join(', '));
    if (missingBonus.length) throw new Error('Thiếu hoặc sai định dạng link minh chứng vượt ở mục: ' + missingBonus.join(', '));
  }

  const activeTasks = items.filter(it => it.section === 'II' && it.active);
  const baseSumII = activeTasks.reduce((s, it) => s + Number(it.maxPoints || 0), 0);
  const scaleII = (baseSumII > 0) ? (70 / baseSumII) : 1;

  let sumI = 0, sumII = 0;
  const now = new Date();
  const rowsToSave = [];

  items.forEach(it => {
    const baseMax = Number(it.maxPoints || 0);
    const active = it.section === 'I' ? true : !!it.active;
    const effMax = (it.section === 'II') ? (active ? baseMax * scaleII : 0) : baseMax;

    const assigned = Math.max(0, Number(it.assigned || 0));
    const completed = Math.max(0, Number(it.completed || 0));
    let rate = assigned > 0 ? Math.min(1, completed / assigned) : 0;

    let baseCoef = 0;
    if (it.section === 'I') {
      baseCoef = clamp_(toNum_(it.coefficient), 0, 1);
    } else if (active) {
      if (it.code !== 'E.1' && !String(it.evidence || '').trim()) baseCoef = 0;
      else if (assigned > 0) baseCoef = rateToCoef_(rate);
      else baseCoef = clamp_(toNum_(it.coefficient), 0, 0.90);
    }

    const bonusType = String(it.bonusType || '').trim();
    const earlyDays = Math.max(0, Math.floor(Number(it.earlyDays || 0)));
    let bonusCoef = 0;
    if (active && baseCoef >= 0.90 && String(it.evidence || '').trim() && String(it.bonusEvidence || '').trim() && bonusType) {
      bonusCoef = calcBonus_(bonusType, earlyDays, assigned, completed);
    }
    const finalCoef = Math.min(1, baseCoef + bonusCoef);
    const score = active ? (effMax * finalCoef) : 0;
    if (it.section === 'I') sumI += score; else sumII += score;

    rowsToSave.push([
      now, email, payload.period, it.section, it.code, active,
      assigned, completed, assigned > 0 ? Math.round(rate * 1000) / 10 : '',
      round2_(baseCoef), bonusType, earlyDays, round2_(bonusCoef), round2_(finalCoef),
      String(it.evidence || '').trim(), String(it.bonusEvidence || '').trim(),
      String(it.bonusDesc || '').trim(), String(it.note || '').trim(), round2_(score)
    ]);
  });

  sumI = round1_(sumI);
  sumII = round1_(sumII);
  const total = round1_(Math.min(100, sumI + sumII));
  const workDays = Number(payload.workDays || 0);
  const totalWorkDays = Number(payload.totalWorkDays || 0);
  const grade = calcGrade_(total, workDays, totalWorkDays);

  const scoresSh = ss.getSheetByName(CFG.SHEETS.SCORES);
  deleteRowsByEmailPeriod_(scoresSh, email, payload.period, 2, 3);
  scoresSh.getRange(scoresSh.getLastRow() + 1, 1, rowsToSave.length, rowsToSave[0].length).setValues(rowsToSave);

  const subRowValues = [
    email, payload.period, targetStatus, workDays, totalWorkDays,
    String(payload.selfComment || '').trim(), sumI, sumII, total, grade, '', now,
    '', '', '', '', '', oldPhanIV_GT, oldPhanIV_KN
  ];
  if (existingRow !== -1) subSh.getRange(existingRow, 1, 1, subRowValues.length).setValues([subRowValues]);
  else subSh.appendRow(subRowValues);

  log_(isSubmit ? 'SUBMIT' : 'SAVE_DRAFT', payload.period, 'Trạng thái: ' + targetStatus + ' | Tổng: ' + total + ' | Xếp loại: ' + grade);
  return { ok: true, saved: rowsToSave.length, status: targetStatus, sumI, sumII, total, grade };
}

/* ==================== HELPER ==================== */
function isValidSchoolEmail_(email) {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return false;
  const isAdminException = CFG.ADMIN_EXCEPTIONS.some(a => String(a).trim().toLowerCase() === em);
  return isAdminException || CFG.ALLOWED_EMAIL_REGEX.test(em);
}
function isValidDriveUrl_(url) {
  const s = String(url || '').trim();
  return /^https:\/\/(drive|docs)\.google\.com\/.+/i.test(s);
}
function rateToCoef_(r) {
  if (r >= 0.95) return Math.min(0.90, 0.85 + (r - 0.95));
  if (r >= 0.50) return 0.50 + (r - 0.50) * (0.34 / 0.45);
  return r * 0.98;
}
function calcBonus_(type, earlyDays, assigned, completed) {
  if (type === 'V1') {
    if (assigned <= 0) return 0;
    const overPct = Math.floor(((completed - assigned) / assigned) * 100 / 10);
    return overPct >= 1 ? Math.min(0.06, overPct * 0.02) : 0;
  }
  if (type === 'V2') return earlyDays >= 10 ? 0.04 : earlyDays >= 5 ? 0.03 : earlyDays >= 2 ? 0.02 : 0;
  if (type === 'V3' || type === 'V5') return 0.03;
  if (type === 'V4') return 0.05;
  return 0;
}
function calcGrade_(total, workDays, totalWorkDays) {
  if (totalWorkDays > 0 && workDays / totalWorkDays < 0.5) return 'Không xếp loại';
  if (total >= 90) return 'A';
  if (total >= 70) return 'B';
  if (total >= 50) return 'C';
  return 'D';
}
function getSubmission_(email, period) {
  return readObjects_(SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS))
    .find(x => String(x.Email || '').trim().toLowerCase() === email && String(x.MaKy) === String(period)) || null;
}
function getSavedScores_(email, period) {
  return readObjects_(SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SCORES))
    .filter(x => String(x.Email || '').trim().toLowerCase() === email && String(x.MaKy) === String(period));
}
function findSubmissionRow_(sh, email, period) {
  if (!sh || sh.getLastRow() < 2) return -1;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toLowerCase() === email && String(vals[i][1]) === String(period)) return i + 2;
  }
  return -1;
}
function deleteRowsByEmailPeriod_(sh, email, period, colEmail, colPeriod) {
  if (!sh || sh.getLastRow() < 2) return;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(colEmail, colPeriod)).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][colEmail - 1]).trim().toLowerCase() === email && String(vals[i][colPeriod - 1]) === String(period)) {
      sh.deleteRow(i + 2);
    }
  }
}
function getUserEmail_() { return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase(); }
function findUser_(email) {
  if (!isValidSchoolEmail_(email)) return null;
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  if (!sh || sh.getLastRow() < 2) return null;
  return readObjects_(sh).find(x => String(x.Email || '').trim().toLowerCase() === email) || null;
}
function readObjects_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const headers = values.shift().map(String);
  return values.filter(r => r.some(v => v !== '')).map(r => {
    const o = {}; headers.forEach((h, i) => o[h] = r[i]); return o;
  });
}
function log_(action, period, note) {
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.LOGS);
  if (sh) sh.appendRow([new Date(), getUserEmail_(), action, period || '', note]);
}
function toNum_(v) { return Number(String(v ?? '').replace(',', '.')) || 0; }
function clamp_(n, min, max) { return Math.max(min, Math.min(max, n)); }
function round1_(n) { return Math.round(n * 10) / 10; }
function round2_(n) { return Math.round(n * 100) / 100; }