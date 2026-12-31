/**
 * KPI - TH SÓC TRĂNG (Google Apps Script - Bản hoàn chỉnh có đăng nhập & phân quyền)
 * - Đủ 9 tiêu chí chung (Phụ lục I) & 7 khung A-G (Phụ lục II)
 * - Xác nhận (Tổ trưởng/PHT), Phê duyệt (Hiệu trưởng), Xuất Phụ lục III (Word/In A4)
 * - Admin cấp tài khoản đăng nhập riêng từng giáo viên (Email + Mật khẩu băm SHA-256 + Salt)
 * - Vẫn hỗ trợ đăng nhập bằng tài khoản Google trường (...thsoctrang@cantho.edu.vn) nếu có
 * - Đã sửa lỗi serialize Date khiến google.script.run trả về null
 */
const CFG = {
  APP_NAME: 'KPI – TH Sóc Trăng',
  PARENT_ORG: 'UBND PHƯỜNG SÓC TRĂNG',
  SCHOOL_NAME: 'TRƯỜNG TIỂU HỌC SÓC TRĂNG',
  LOCATION: 'Sóc Trăng',
  SESSION_TTL_SEC: 21600, // 6 giờ
  ALLOWED_EMAIL_REGEX: /^[a-z0-9._-]+\.thsoctrang@cantho\.edu\.vn$/i,
  PRIMARY_ADMIN_EMAIL: 'zztruongzz55@gmail.com',
  ADMIN_EXCEPTIONS: [
    'zztruongzz55@gmail.com',
    'hieutranlam1502@gmail.com'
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

function doGet(e) {
  if (e && e.parameter && e.parameter.api === 'ping') {
    return jsonOut_({
      ok: true,
      appName: CFG.APP_NAME,
      mode: 'api',
      orgInfo: {
        parentOrg: CFG.PARENT_ORG,
        schoolName: CFG.SCHOOL_NAME,
        location: CFG.LOCATION
      }
    });
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CFG.APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Cổng API JSON cho giao diện React đặt trên GitHub Pages.
 * Client gửi POST với Content-Type: text/plain;charset=utf-8 để tránh CORS preflight.
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '').trim();
    const token = String(body.token || '').trim();

    switch (action) {
      case 'ping':
        return jsonOut_({ ok: true, appName: CFG.APP_NAME, mode: 'api' });
      case 'loginUser':
        return jsonOut_(loginUser(body.email, body.password));
      case 'logoutUser':
        return jsonOut_(logoutUser(token));
      case 'getBootstrap':
        return jsonOut_(getBootstrap(body.periodCode, token));
      case 'syncAll':
        return jsonOut_(syncAll_(body.periodCode, token));
      case 'changeOwnPassword':
        return jsonOut_(withScriptLock_(function() { return changeOwnPassword(token, body.oldPass, body.newPass); }));
      case 'saveDraft':
        return jsonOut_(withScriptLock_(function() { return saveDraft(body.payload, token); }));
      case 'submitEvaluation':
        return jsonOut_(withScriptLock_(function() { return submitEvaluation(body.payload, token); }));
      case 'withdrawSubmission':
        return jsonOut_(withScriptLock_(function() { return withdrawSubmission(body.payload, token); }));
      case 'savePartIV':
        return jsonOut_(withScriptLock_(function() { return savePartIV(body.payload, token); }));
      case 'getSubmissionsList':
        return jsonOut_(getSubmissionsList(body.periodCode, body.mode, token));
      case 'getSubmissionDetail':
        return jsonOut_(getSubmissionDetail(body.targetEmail, body.periodCode, token));
      case 'reviewAction':
        return jsonOut_(withScriptLock_(function() { return reviewAction(body.payload, token); }));
      case 'approveAction':
        return jsonOut_(withScriptLock_(function() { return approveAction(body.payload, token); }));
      case 'adminListUsers':
        return jsonOut_(adminListUsers(token));
      case 'adminSaveUser':
        return jsonOut_(withScriptLock_(function() { return adminSaveUser(token, body.userData || {}); }));
      case 'adminBatchCreateUsers':
        return jsonOut_(withScriptLock_(function() { return adminBatchCreateUsers(token, body.rows || []); }));
      case 'adminResetPassword':
        return jsonOut_(withScriptLock_(function() { return adminResetPassword(token, body.targetEmail, body.newPassword); }));
      case 'adminToggleUserStatus':
        return jsonOut_(withScriptLock_(function() { return adminToggleUserStatus(token, body.targetEmail); }));
      case 'adminDeleteUser':
        return jsonOut_(withScriptLock_(function() { return adminDeleteUser(token, body.targetEmail); }));
      case 'adminListLogs':
        return jsonOut_(adminListLogs(token));
      case 'savePeriod':
        return jsonOut_(withScriptLock_(function() { return savePeriod(token, body.periodData || {}); }));
      case 'togglePeriodStatus':
        return jsonOut_(withScriptLock_(function() { return togglePeriodStatus(token, body.maKy); }));
      case 'deletePeriod':
        return jsonOut_(withScriptLock_(function() { return deletePeriod(token, body.maKy); }));
      case 'adminDeleteSubmission':
        return jsonOut_(withScriptLock_(function() { return adminDeleteSubmission(token, body.targetEmail, body.period); }));
      default:
        return jsonOut_({ ok: false, message: 'Thao tác API không hợp lệ: ' + action });
    }
  } catch (err) {
    const msg = (err && err.message) ? err.message : String(err);
    return jsonOut_({
      ok: false,
      retryable: msg.indexOf('đang bận xử lý nhiều phiếu') !== -1,
      message: msg
    });
  }
}

/** Chạy 1 lần từ Apps Script Editor để tạo/cập nhật cấu trúc sheet & dữ liệu chuẩn */
function setupKpiSchool() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Hãy mở Apps Script từ Google Sheets (Tiện ích mở rộng > Apps Script).');

  const definitions = [
    [CFG.SHEETS.USERS, [
      'Email','HoTen','VaiTro','ToNhom','Khung','TrangThai',
      'Salt','MatKhauHash','DoiMatKhau','QuyenXacNhan','QuyenPheDuyet','QuyenAdmin'
    ]],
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

  ensurePrimaryAdmin_(ss, false);

  const periodsSh = ss.getSheetByName(CFG.SHEETS.PERIODS);
  const existingPeriods = periodsSh.getLastRow() > 1
    ? periodsSh.getRange(2, 1, periodsSh.getLastRow() - 1, 1).getValues().map(r => String(r[0] || ''))
    : [];
  const hasQuarter = existingPeriods.some(code => /-Q[1-4]$/i.test(code));
  if (periodsSh.getLastRow() <= 1 || !hasQuarter) {
    if (periodsSh.getLastRow() > 1) periodsSh.getRange(2, 1, periodsSh.getLastRow() - 1, periodsSh.getLastColumn()).clearContent();
    periodsSh.getRange(2, 1, 4, 5).setValues([
      ['2026-Q4', 'IV/2026', '2026-2027', '25/12/2026', 'OPEN'],
      ['2027-Q1', 'I/2027', '2026-2027', '25/03/2027', 'OPEN'],
      ['2027-Q2', 'II/2027', '2026-2027', '25/06/2027', 'OPEN'],
      ['2026-Q3', 'III/2026', '2026-2027', '25/09/2026', 'OPEN']
    ]);
  }

  const commonSh = ss.getSheetByName(CFG.SHEETS.COMMON);
  if (commonSh.getLastRow() > 1) commonSh.getRange(2, 1, commonSh.getLastRow() - 1, commonSh.getLastColumn()).clearContent();
  const commonRows = [
    ['1.1', 'Phẩm chất chính trị, đạo đức nghề nghiệp', 10, 'Chấp hành chủ trương, quy định; đạo đức, tác phong trong quý'],
    ['1.2', 'Kỷ luật, kỷ cương; báo cáo trung thực', 6, 'Chấp hành giờ giấc, nội quy; báo cáo đúng sự thật'],
    ['2.1', 'Năng lực chuyên môn theo VTVL', 3, 'Mức độ đáp ứng yêu cầu chuyên môn của vị trí việc làm'],
    ['2.2', 'Đáp ứng việc thường xuyên, đột xuất', 2, 'Kết quả nhận và xử lý việc thường xuyên, đột xuất'],
    ['2.3', 'Trách nhiệm, tham mưu, đề xuất', 1, 'Ý kiến tham mưu, đề xuất được ghi nhận'],
    ['2.4', 'Thái độ phục vụ; phối hợp', 2, 'Phản hồi của đồng nghiệp, học sinh, cha mẹ học sinh'],
    ['3.1', 'Sản phẩm, giải pháp mới', 3, 'Sản phẩm, sáng kiến, giải pháp mới (nếu có)'],
    ['3.2', 'Chịu trách nhiệm, khắc phục sai sót', 2, 'Chủ động nhận trách nhiệm, khắc phục hạn chế'],
    ['3.3', 'Chủ động nhận việc mới, khó', 1, 'Chủ động nhận nhiệm vụ mới, khó']
  ];
  commonSh.getRange(2, 1, commonRows.length, 1).setNumberFormat('@');
  commonSh.getRange(2, 1, commonRows.length, commonRows[0].length).setValues(commonRows);

  const tasksSh = ss.getSheetByName(CFG.SHEETS.TASKS);
  if (tasksSh.getLastRow() > 1) tasksSh.getRange(2, 1, tasksSh.getLastRow() - 1, tasksSh.getLastColumn()).clearContent();
  const taskRows = [
    ['A.1','A','A.1','Số lượng công việc theo chức trách','Danh mục nhiệm vụ; kết quả xử lý; sản phẩm quản lý',6,'KPI','ACTIVE'],
    ['A.2','A','A.2','Chất lượng văn bản, quyết định quản lý','Quyết định, kế hoạch, công văn chỉ đạo, thông báo, báo cáo',10,'KPI','ACTIVE'],
    ['A.3','A','A.3','Tiến độ nhiệm vụ, báo cáo','Báo cáo định kỳ, chuyên đề, hồ sơ hoàn thành đúng hạn',4,'KPI','ACTIVE'],
    ['A.4','A','A.4','Hoàn thành kế hoạch năm học, quý','Kế hoạch năm học, quý; báo cáo số liệu chỉ tiêu',10,'MC','ACTIVE'],
    ['A.5','A','A.5','Chất lượng giáo dục; hài lòng','Báo cáo chất lượng; khảo sát; kiểm tra nội bộ',8,'MC','ACTIVE'],
    ['A.6','A','A.6','An ninh, an toàn; tài chính, tài sản','Biên bản kiểm tra; hồ sơ an toàn; báo cáo tài chính, tài sản',6,'MC','ACTIVE'],
    ['A.7','A','A.7','CCHC, chuyển đổi số; khắc phục','Sản phẩm số hóa; dữ liệu phần mềm; báo cáo khắc phục',6,'MC','ACTIVE'],
    ['A.8','A','A.8','Kế hoạch, quy chế; phân công','Kế hoạch, quy chế đã ban hành; quyết định phân công',6,'MC','ACTIVE'],
    ['A.9','A','A.9','Kiểm tra, giám sát; nguồn lực','Kế hoạch, biên bản, kết luận kiểm tra; bố trí nguồn lực',6,'MC','ACTIVE'],
    ['A.10','A','A.10','Đoàn kết nội bộ; dân chủ','Biên bản họp; giải quyết kiến nghị; quy chế dân chủ',4,'MC','ACTIVE'],
    ['A.11','A','A.11','Bồi dưỡng, chăm lo đội ngũ','Kế hoạch, danh sách, chứng nhận, báo cáo bồi dưỡng',4,'MC','ACTIVE'],

    ['B.1','B','B.1','Số lượng công việc; tiết dạy, dự giờ','Thời khóa biểu; phân công; sổ dự giờ; hồ sơ nhiệm vụ',8,'KPI','ACTIVE'],
    ['B.2','B','B.2','Chất lượng kế hoạch, văn bản tham mưu','Kế hoạch chuyên môn, kiểm tra; báo cáo tham mưu',12,'KPI','ACTIVE'],
    ['B.3','B','B.3','Tiến độ nhiệm vụ, báo cáo','Báo cáo quý, chuyên đề, hồ sơ hoàn thành đúng hạn',5,'KPI','ACTIVE'],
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

    ['Đ.1','Đ','Đ.1','Kế hoạch công tác Đội, Sao','Chương trình công tác Đội; kế hoạch quý, Sao',12,'KPI','ACTIVE'],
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
  tasksSh.getRange(2, 1, taskRows.length, 1).setNumberFormat('@');
  tasksSh.getRange(2, 3, taskRows.length, 1).setNumberFormat('@');
  tasksSh.getRange(2, 1, taskRows.length, taskRows[0].length).setValues(taskRows);
  const scoresInitSh = ss.getSheetByName(CFG.SHEETS.SCORES);
  if (scoresInitSh && scoresInitSh.getMaxRows() >= 2) {
    scoresInitSh.getRange(2, 5, scoresInitSh.getMaxRows() - 1, 1).setNumberFormat('@');
  }

  logAction_('SYSTEM', 'SETUP', '', 'Cập nhật cấu trúc Users (có Salt/MatKhauHash/phân quyền chi tiết)');
  return 'Đã cập nhật cấu trúc hoàn chỉnh thành công.';
}

/* ==================== KHỞI TẠO & ĐẶT LẠI ADMIN GỐC ==================== */
const USER_HEADERS_ = [
  'Email','HoTen','VaiTro','ToNhom','Khung','TrangThai',
  'Salt','MatKhauHash','DoiMatKhau','QuyenXacNhan','QuyenPheDuyet','QuyenAdmin'
];

function isPrimaryAdmin_(email) {
  const em = String(email || '').trim().toLowerCase();
  return CFG.ADMIN_EXCEPTIONS.some(a => String(a).trim().toLowerCase() === em);
}

function ensurePrimaryAdmin_(ss, forceResetPassword) {
  const book = ss || SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('Hãy mở Apps Script từ Google Sheets (Tiện ích mở rộng > Apps Script).');
  let sh = book.getSheetByName(CFG.SHEETS.USERS);
  if (!sh) sh = book.insertSheet(CFG.SHEETS.USERS);
  if (sh.getLastRow() === 0) {
    sh.appendRow(USER_HEADERS_);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, USER_HEADERS_.length).setFontWeight('bold').setBackground('#dbeafe');
  } else {
    sh.getRange(1, 1, 1, USER_HEADERS_.length).setValues([USER_HEADERS_]);
  }

  const msgs = [];
  CFG.ADMIN_EXCEPTIONS.forEach(rawEmail => {
    const adminEmail = String(rawEmail || '').trim().toLowerCase();
    if (!adminEmail) return;
    const rowIdx = findUserRow_(sh, adminEmail);
    if (rowIdx === -1) {
      const salt = makeSalt_();
      const hash = hashPassword_('KPI@2026', salt);
      sh.appendRow([
        adminEmail,
        adminEmail === 'zztruongzz55@gmail.com' ? 'Quản trị viên (Admin)' : 'Quản trị viên (Đồng quản trị)',
        'ADMIN',
        adminEmail === 'zztruongzz55@gmail.com' ? 'Tổ chuyên môn khối 4' : 'Ban quản trị',
        'C', 'ACTIVE',
        salt, hash, false, true, true, true
      ]);
      msgs.push('Đã tạo mới tài khoản Admin ' + adminEmail + ' (mật khẩu: KPI@2026).');
      return;
    }

    const curVals = sh.getRange(rowIdx, 1, 1, 12).getValues()[0];
    const curSalt = String(curVals[6] || '').trim();
    const curHash = String(curVals[7] || '').trim();
    if (forceResetPassword || !curSalt || !curHash) {
      const salt = makeSalt_();
      const hash = hashPassword_('KPI@2026', salt);
      sh.getRange(rowIdx, 6, 1, 7).setValues([['ACTIVE', salt, hash, false, true, true, true]]);
      msgs.push('Đã cấp mật khẩu KPI@2026 và full quyền Admin cho ' + adminEmail + '.');
      return;
    }

    sh.getRange(rowIdx, 6).setValue('ACTIVE');
    sh.getRange(rowIdx, 10, 1, 3).setValues([[true, true, true]]);
    msgs.push('Tài khoản Admin ' + adminEmail + ' đã tồn tại và có mật khẩu.');
  });
  return msgs.join('\n');
}

/** Chạy tay trong Apps Script Editor để khởi tạo tài khoản Admin ngay trong sheet Users */
function initAdminAccount() {
  const msg = ensurePrimaryAdmin_(SpreadsheetApp.getActiveSpreadsheet(), false);
  Logger.log(msg);
  return msg;
}

/** Chạy tay trong Apps Script Editor nếu quên mật khẩu Admin (đặt lại về KPI@2026) */
function resetAdminPassword() {
  const msg = ensurePrimaryAdmin_(SpreadsheetApp.getActiveSpreadsheet(), true);
  Logger.log(msg);
  return msg;
}

/* ==================== XÁC THỰC & PHIÊN ĐĂNG NHẬP ==================== */
function makeSalt_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

function hashPassword_(password, salt) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(salt) + ':' + String(password),
    Utilities.Charset.UTF_8
  );
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function boolCell_(v) {
  if (v === true) return true;
  if (v === false) return false;
  const s = String(v || '').trim().toUpperCase();
  if (s === 'TRUE' || s === '1' || s === 'YES') return true;
  if (s === 'FALSE' || s === '0' || s === 'NO') return false;
  return null;
}

function getRoleFlags_(user) {
  const r = String((user && user.VaiTro) || '').toUpperCase();
  const defAdmin = r.includes('ADMIN') || r.includes('QUAN_TRI') || r.includes('QUẢN TRỊ');
  const defPrincipal = defAdmin || r.includes('HIEU_TRUONG') || r.includes('HIỆU TRƯỞNG');
  const defVice = r.includes('PHT') || r.includes('PHÓ HIỆU TRƯỞNG') || r.includes('PHO_HIEU_TRUONG');
  const defLead = r.includes('TO_TRUONG') || r.includes('TỔ TRƯỞNG');

  const qXN = boolCell_(user && user.QuyenXacNhan);
  const qPD = boolCell_(user && user.QuyenPheDuyet);
  const qAD = boolCell_(user && user.QuyenAdmin);

  const isAdmin = qAD !== null ? qAD : defAdmin;
  return {
    isAdmin: isAdmin,
    canManageUsers: isAdmin,
    canReview: qXN !== null ? qXN : (defAdmin || defLead || defVice || defPrincipal),
    canApprove: qPD !== null ? qPD : (defAdmin || (defPrincipal && !defVice))
  };
}

function sanitizeUser_(u) {
  if (!u) return null;
  return {
    Email: String(u.Email || '').trim().toLowerCase(),
    HoTen: u.HoTen || '',
    VaiTro: u.VaiTro || '',
    ToNhom: u.ToNhom || '',
    Khung: u.Khung || '',
    TrangThai: u.TrangThai || 'ACTIVE',
    MustChangePassword: boolCell_(u.DoiMatKhau) === true,
    QuyenXacNhan: boolCell_(u.QuyenXacNhan),
    QuyenPheDuyet: boolCell_(u.QuyenPheDuyet),
    QuyenAdmin: boolCell_(u.QuyenAdmin)
  };
}

function resolveSessionEmail_(token) {
  if (!token) return '';
  const cached = CacheService.getScriptCache().get('KPI_SESS_' + String(token));
  return cached ? String(cached).trim().toLowerCase() : '';
}

function loginUser(email, password) {
  const em = String(email || '').trim().toLowerCase();
  const pw = String(password || '');
  if (!em || !pw) return { ok: false, message: 'Vui lòng nhập đầy đủ Email và Mật khẩu.' };
  if (!isValidSchoolEmail_(em)) {
    return { ok: false, message: 'Vui lòng đăng nhập bằng email giáo dục Sóc Trăng (...thsoctrang@cantho.edu.vn) hoặc tài khoản quản trị được cấp.' };
  }
  if (isPrimaryAdmin_(em)) {
    ensurePrimaryAdmin_(SpreadsheetApp.getActive(), false);
  }
  const user = findUserRaw_(em);
  if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') {
    return { ok: false, message: 'Tài khoản chưa được cấp quyền hoặc đang tạm khóa.' };
  }
  const salt = String(user.Salt || '');
  const expected = String(user.MatKhauHash || '');
  if (!salt || !expected) {
    return { ok: false, message: 'Tài khoản chưa được cấp mật khẩu. Hãy nhờ Admin đặt lại mật khẩu.' };
  }
  if (hashPassword_(pw, salt) !== expected) {
    return { ok: false, message: 'Mật khẩu chưa chính xác.' };
  }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('KPI_SESS_' + token, em, CFG.SESSION_TTL_SEC);
  logAction_(em, 'LOGIN', '', 'Đăng nhập bằng email + mật khẩu');
  return { ok: true, token: token, user: sanitizeUser_(user) };
}

function logoutUser(token) {
  if (token) CacheService.getScriptCache().remove('KPI_SESS_' + String(token));
  return { ok: true };
}

function changeOwnPassword(token, oldPass, newPass) {
  const email = resolveSessionEmail_(token);
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  const rowIdx = findUserRow_(sh, email);
  if (rowIdx === -1) throw new Error('Chưa đăng nhập.');
  const user = findUserRaw_(email);
  if (String(newPass || '').length < 6) throw new Error('Mật khẩu mới cần ít nhất 6 ký tự.');
  if (hashPassword_(oldPass, String(user.Salt || '')) !== String(user.MatKhauHash || '')) {
    throw new Error('Mật khẩu hiện tại chưa đúng.');
  }
  const salt = makeSalt_();
  const hash = hashPassword_(newPass, salt);
  sh.getRange(rowIdx, 7, 1, 3).setValues([[salt, hash, false]]);
  logAction_(email, 'CHANGE_PASSWORD', '', 'Tự đổi mật khẩu');
  return { ok: true };
}

/* ==================== ADMIN QUẢN LÝ TÀI KHOẢN & PHÂN QUYỀN ==================== */
function adminListUsers(token) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền quản trị tài khoản.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  return { ok: true, users: readObjects_(sh).map(sanitizeUser_) };
}

function adminSaveUser(token, userData) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền quản trị tài khoản.');

  const tEmail = String(userData.Email || '').trim().toLowerCase();
  if (!isValidSchoolEmail_(tEmail)) {
    throw new Error('Giáo viên bắt buộc dùng email ...thsoctrang@cantho.edu.vn. Chỉ tài khoản Admin gốc được dùng Gmail.');
  }
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  const rowIdx = findUserRow_(sh, tEmail);
  const isPrimaryAdmin = isPrimaryAdmin_(tEmail);
  const qXN = isPrimaryAdmin ? true : userData.QuyenXacNhan === true;
  const qPD = isPrimaryAdmin ? true : userData.QuyenPheDuyet === true;
  const qAD = isPrimaryAdmin ? true : userData.QuyenAdmin === true;
  const statusVal = isPrimaryAdmin ? 'ACTIVE' : String(userData.TrangThai || 'ACTIVE').toUpperCase();

  const validPos = [
    'hieu_truong',
    'pho_hieu_truong',
    'giao_vien_tieu_hoc',
    'tong_phu_trach_doi',
    'ke_toan_tai_vu',
    'van_thu_hanh_chinh',
    'y_te_hoc_duong',
    'thu_vien_thiet_bi',
    'cong_nghe_thong_tin',
    'bao_ve',
    'phuc_vu_ban_tru',
    'A', 'B', 'C', 'D', 'Đ', 'E', 'G'
  ];
  const rawKhung = String(userData.Khung || 'giao_vien_tieu_hoc').trim();
  const safeKhung = validPos.indexOf(rawKhung) !== -1 ? rawKhung : 'giao_vien_tieu_hoc';

  if (rowIdx === -1) {
    const pw = String(userData.Password || '').trim();
    if (pw.length < 6) throw new Error('Mật khẩu khởi tạo phải có ít nhất 6 ký tự.');
    const salt = makeSalt_();
    const hash = hashPassword_(pw, salt);
    sh.appendRow([
      tEmail,
      String(userData.HoTen || '').trim(),
      String(userData.VaiTro || 'Giáo viên Tiểu học').trim(),
      String(userData.ToNhom || '').trim(),
      safeKhung,
      statusVal,
      salt, hash, true, qXN, qPD, qAD
    ]);
    logAction_(email, 'ADMIN_ADD_USER', '', 'Cấp tài khoản ' + tEmail);
  } else {
    sh.getRange(rowIdx, 2, 1, 5).setValues([[
      String(userData.HoTen || '').trim(),
      String(userData.VaiTro || 'Giáo viên Tiểu học').trim(),
      String(userData.ToNhom || '').trim(),
      safeKhung,
      statusVal
    ]]);
    sh.getRange(rowIdx, 10, 1, 3).setValues([[qXN, qPD, qAD]]);
    logAction_(email, 'ADMIN_UPDATE_USER', '', 'Cập nhật phân quyền ' + tEmail);
  }
  return { ok: true };
}

function generateTempPassword_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = 'St@';
  for (let i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}

function deriveNameFromEmail_(email) {
  const local = String(email || '')
    .split('@')[0]
    .replace(/\.thsoctrang$/i, '')
    .replace(/[._-]+/g, ' ')
    .trim();
  if (!local) return 'Giáo viên';
  return local
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function adminBatchCreateUsers(token, rows) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền quản trị tài khoản.');
  if (!Array.isArray(rows) || !rows.length) throw new Error('Danh sách tải lên trống.');

  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  const validKhung = [
    'hieu_truong',
    'pho_hieu_truong',
    'giao_vien_tieu_hoc',
    'tong_phu_trach_doi',
    'ke_toan_tai_vu',
    'van_thu_hanh_chinh',
    'y_te_hoc_duong',
    'thu_vien_thiet_bi',
    'cong_nghe_thong_tin',
    'bao_ve',
    'phuc_vu_ban_tru',
    'A', 'B', 'C', 'D', 'Đ', 'E', 'G'
  ];
  const existing = {};
  readObjects_(sh).forEach(u => {
    const em = String(u.Email || '').trim().toLowerCase();
    if (em) existing[em] = true;
  });

  const toAppend = [];
  const issued = [];
  const skipped = [];

  rows.forEach(r => {
    const tEmail = String((r && r.Email) || '').trim().toLowerCase();
    const rawName = String((r && r.HoTen) || '').trim();
    if (!tEmail) {
      skipped.push({ email: tEmail, reason: 'Thiếu email' });
      return;
    }
    if (!isValidSchoolEmail_(tEmail)) {
      skipped.push({ email: tEmail, reason: 'Phải dùng .thsoctrang@cantho.edu.vn' });
      return;
    }
    const hoTen = rawName || deriveNameFromEmail_(tEmail);
    if (existing[tEmail]) {
      skipped.push({ email: tEmail, reason: 'Trùng email đã có' });
      return;
    }
    existing[tEmail] = true;
    const role = String((r && r.VaiTro) || 'Giáo viên Tiểu học').trim();
    const team = String((r && r.ToNhom) || 'Tổ chuyên môn').trim();
    const rawKhung = String((r && r.Khung) || 'giao_vien_tieu_hoc').trim();
    const khung = validKhung.indexOf(rawKhung) !== -1 ? rawKhung : 'giao_vien_tieu_hoc';
    const rawPw = String((r && r.Password) || '').trim();
    const plainPw = rawPw.length >= 6 ? rawPw : generateTempPassword_();
    const defFlags = getRoleFlags_({ VaiTro: role });
    const salt = makeSalt_();
    const hash = hashPassword_(plainPw, salt);

    toAppend.push([
      tEmail, hoTen, role, team, khung, 'ACTIVE',
      salt, hash, true, defFlags.canReview, defFlags.canApprove, defFlags.isAdmin
    ]);
    issued.push({
      Email: tEmail,
      HoTen: hoTen,
      VaiTro: role,
      ToNhom: team,
      Khung: khung,
      MatKhauTam: plainPw
    });
  });

  if (toAppend.length) {
    sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, 12).setValues(toAppend);
    logAction_(email, 'ADMIN_BATCH_ADD', '', 'Khởi tạo hàng loạt ' + toAppend.length + ' tài khoản GV');
  }
  return { ok: true, created: toAppend.length, skipped: skipped, issued: issued };
}

function adminResetPassword(token, targetEmail, newPassword) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền đặt lại mật khẩu.');
  const tEmail = String(targetEmail || '').trim().toLowerCase();
  if (String(newPassword || '').length < 6) throw new Error('Mật khẩu tạm phải có ít nhất 6 ký tự.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  const rowIdx = findUserRow_(sh, tEmail);
  if (rowIdx === -1) throw new Error('Không tìm thấy tài khoản.');
  const salt = makeSalt_();
  const hash = hashPassword_(newPassword, salt);
  sh.getRange(rowIdx, 7, 1, 3).setValues([[salt, hash, true]]);
  logAction_(email, 'ADMIN_RESET_PW', '', 'Đặt lại mật khẩu cho ' + tEmail);
  return { ok: true };
}

function adminToggleUserStatus(token, targetEmail) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền quản trị tài khoản.');
  const tEmail = String(targetEmail || '').trim().toLowerCase();
  if (!tEmail) throw new Error('Thiếu email tài khoản.');
  if (tEmail === email) throw new Error('Không thể tự khóa tài khoản đang đăng nhập.');
  if (isPrimaryAdmin_(tEmail)) throw new Error('Không thể khóa tài khoản Admin gốc.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  const rowIdx = findUserRow_(sh, tEmail);
  if (rowIdx === -1) throw new Error('Không tìm thấy tài khoản.');
  const cur = String(sh.getRange(rowIdx, 6).getValue() || 'ACTIVE').toUpperCase();
  const next = cur === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  sh.getRange(rowIdx, 6).setValue(next);
  logAction_(email, 'ADMIN_TOGGLE_USER', '', 'Đổi trạng thái ' + tEmail + ' -> ' + next);
  return { ok: true, status: next };
}

function adminDeleteUser(token, targetEmail) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền quản trị tài khoản.');
  const tEmail = String(targetEmail || '').trim().toLowerCase();
  if (!tEmail) throw new Error('Thiếu email tài khoản.');
  if (tEmail === email) throw new Error('Không thể tự xóa tài khoản đang đăng nhập.');
  if (isPrimaryAdmin_(tEmail)) throw new Error('Không thể xóa tài khoản Admin gốc.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  const rowIdx = findUserRow_(sh, tEmail);
  if (rowIdx === -1) throw new Error('Không tìm thấy tài khoản.');
  sh.deleteRow(rowIdx);
  logAction_(email, 'ADMIN_DELETE_USER', '', 'Xóa tài khoản ' + tEmail);
  return { ok: true };
}

function adminListLogs(token) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  const flags = getRoleFlags_(me);
  if (!me || !flags.canManageUsers) throw new Error('Bạn không có quyền xem nhật ký hệ thống.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.LOGS);
  const logs = readObjects_(sh).slice(-300);
  return { ok: true, logs: logs };
}

function canManagePeriods_(meRaw) {
  if (!meRaw) return false;
  const flags = getRoleFlags_(meRaw);
  if (flags.isAdmin || flags.canManageUsers || flags.canApprove) return true;
  const role = String(meRaw.VaiTro || '').trim().toUpperCase();
  return (
    role.indexOf('HIỆU TRƯỞNG') !== -1 ||
    role.indexOf('HIEU_TRUONG') !== -1 ||
    role.indexOf('PHÓ HIỆU TRƯỞNG') !== -1 ||
    role.indexOf('PHO_HIEU_TRUONG') !== -1 ||
    role.indexOf('PHT') !== -1
  );
}

function findPeriodRow_(sh, maKy) {
  if (!sh || sh.getLastRow() < 2) return -1;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toUpperCase() === String(maKy || '').trim().toUpperCase()) {
      return i + 2;
    }
  }
  return -1;
}

function savePeriod(token, periodData) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  if (!me || !canManagePeriods_(me)) {
    throw new Error('Chỉ Admin, Hiệu trưởng hoặc Phó hiệu trưởng mới có quyền thêm kỳ đánh giá.');
  }
  const maKy = String((periodData && periodData.MaKy) || '').trim();
  const thang = String((periodData && periodData.Thang) || '').trim();
  const namHoc = String((periodData && periodData.NamHoc) || '').trim();
  const hanGui = String((periodData && periodData.HanGui) || '').trim();
  const trangThai = String((periodData && periodData.TrangThai) || 'OPEN').trim().toUpperCase() === 'CLOSED'
    ? 'CLOSED'
    : 'OPEN';

  if (!maKy) throw new Error('Thiếu mã kỳ đánh giá.');
  if (!thang) throw new Error('Thiếu tên kỳ/quý đánh giá.');
  if (!namHoc) throw new Error('Thiếu năm học.');

  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.PERIODS);
  if (!sh) throw new Error('Không tìm thấy sheet Periods.');
  if (findPeriodRow_(sh, maKy) !== -1) {
    throw new Error('Kỳ đánh giá ' + maKy + ' đã tồn tại.');
  }

  sh.appendRow([maKy, thang, namHoc, hanGui, trangThai]);
  logAction_(email, 'ADD_PERIOD', maKy, 'Thêm kỳ đánh giá ' + thang + ' (' + namHoc + ')');
  return { ok: true, period: { MaKy: maKy, Thang: thang, NamHoc: namHoc, HanGui: hanGui, TrangThai: trangThai } };
}

function togglePeriodStatus(token, maKy) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  if (!me || !canManagePeriods_(me)) {
    throw new Error('Chỉ Admin, Hiệu trưởng hoặc Phó hiệu trưởng mới có quyền mở/khóa kỳ đánh giá.');
  }
  const key = String(maKy || '').trim();
  if (!key) throw new Error('Thiếu mã kỳ đánh giá.');
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.PERIODS);
  if (!sh) throw new Error('Không tìm thấy sheet Periods.');
  const rowIdx = findPeriodRow_(sh, key);
  if (rowIdx === -1) throw new Error('Không tìm thấy kỳ đánh giá.');
  const cur = String(sh.getRange(rowIdx, 5).getValue() || 'OPEN').trim().toUpperCase();
  const next = cur === 'OPEN' ? 'CLOSED' : 'OPEN';
  sh.getRange(rowIdx, 5).setValue(next);
  logAction_(email, 'TOGGLE_PERIOD', key, 'Đổi trạng thái kỳ ' + key + ' -> ' + next);
  return { ok: true, status: next };
}

function deletePeriod(token, maKy) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  if (!me || !canManagePeriods_(me)) {
    throw new Error('Chỉ Admin, Hiệu trưởng hoặc Phó hiệu trưởng mới có quyền xóa kỳ đánh giá.');
  }
  const key = String(maKy || '').trim();
  if (!key) throw new Error('Thiếu mã kỳ đánh giá.');
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(CFG.SHEETS.PERIODS);
  if (!sh) throw new Error('Không tìm thấy sheet Periods.');
  const allPeriods = readObjects_(sh);
  if (allPeriods.length <= 1) {
    throw new Error('Không thể xóa kỳ đánh giá cuối cùng.');
  }
  const rowIdx = findPeriodRow_(sh, key);
  if (rowIdx === -1) throw new Error('Không tìm thấy kỳ đánh giá.');
  const subs = readObjects_(ss.getSheetByName(CFG.SHEETS.SUBMISSIONS));
  const used = subs.some(s => String(s.MaKy || '').trim().toUpperCase() === key.toUpperCase());
  if (used) {
    throw new Error('Không thể xóa kỳ ' + key + ' vì đã có phiếu đánh giá.');
  }
  sh.deleteRow(rowIdx);
  logAction_(email, 'DELETE_PERIOD', key, 'Xóa kỳ đánh giá ' + key);
  return { ok: true };
}

function adminDeleteSubmission(token, targetEmail, periodCode) {
  return withScriptLock_(function() {
    const email = resolveSessionEmail_(token);
    const me = findUserRaw_(email);
    const flags = getRoleFlags_(me);
    if (!me || !(flags.isAdmin || flags.canManageUsers)) {
      throw new Error('Chỉ Admin mới có quyền xóa phiếu đánh giá.');
    }
    const tEmail = String(targetEmail || '').trim().toLowerCase();
    const period = String(periodCode || '').trim();
    if (!tEmail || !period) throw new Error('Thiếu email hoặc mã kỳ đánh giá.');

    const ss = SpreadsheetApp.getActive();
    const subSh = ss.getSheetByName(CFG.SHEETS.SUBMISSIONS);
    const scoresSh = ss.getSheetByName(CFG.SHEETS.SCORES);
    if (!subSh) throw new Error('Không tìm thấy sheet Submissions.');
    const existingRow = findSubmissionRow_(subSh, tEmail, period);
    if (existingRow === -1) throw new Error('Không tìm thấy phiếu đánh giá cần xóa.');

    deleteRowsByEmailPeriod_(subSh, tEmail, period, 1, 2);
    if (scoresSh) replaceScoresForUserPeriod_(scoresSh, tEmail, period, []);
    logAction_(email, 'ADMIN_DELETE_SUBMISSION', period, 'Xóa phiếu đánh giá của ' + tEmail);
    return { ok: true };
  });
}

/** Đồng bộ toàn bộ dữ liệu theo quyền tối thiểu của người dùng đang đăng nhập */
function syncAll_(periodCode, token) {
  const email = resolveSessionEmail_(token);
  if (!email) {
    return {
      ok: false,
      needLogin: true,
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    };
  }
  const meRaw = findUserRaw_(email);
  if (!meRaw || String(meRaw.TrangThai).toUpperCase() !== 'ACTIVE') {
    return {
      ok: false,
      needLogin: true,
      message: 'Tài khoản chưa được cấp quyền hoặc đang tạm khóa.'
    };
  }

  const me = sanitizeUser_(meRaw);
  const flags = getRoleFlags_(meRaw);
  const ss = SpreadsheetApp.getActive();
  const periods = readObjects_(ss.getSheetByName(CFG.SHEETS.PERIODS));
  const selectedPeriod = periodCode || (periods[0] ? String(periods[0].MaKy) : '');
  const common = readObjects_(ss.getSheetByName(CFG.SHEETS.COMMON));
  const tasks = readObjects_(ss.getSheetByName(CFG.SHEETS.TASKS));

  const allUsersRaw = readObjects_(ss.getSheetByName(CFG.SHEETS.USERS));
  const allSubs = readObjects_(ss.getSheetByName(CFG.SHEETS.SUBMISSIONS));
  const allScores = readObjects_(ss.getSheetByName(CFG.SHEETS.SCORES));

  const myRole = String(meRaw.VaiTro || '').toUpperCase();
  const isSchoolWide =
    flags.isAdmin ||
    flags.canApprove ||
    myRole.includes('HIEU_TRUONG') ||
    myRole.includes('HIỆU TRƯỞNG') ||
    myRole.includes('PHT') ||
    myRole.includes('PHÓ HIỆU TRƯỞNG');
  const myTeamKey = String(meRaw.ToNhom || '').trim().toLowerCase();

  let usersOut = [];
  let allowedEmails = {};
  if (isSchoolWide) {
    usersOut = allUsersRaw.map(sanitizeUser_);
    usersOut.forEach(u => { allowedEmails[u.Email] = true; });
  } else if (flags.canReview) {
    usersOut = allUsersRaw
      .filter(u => {
        const em = String(u.Email || '').trim().toLowerCase();
        return em === email || String(u.ToNhom || '').trim().toLowerCase() === myTeamKey;
      })
      .map(sanitizeUser_);
    usersOut.forEach(u => { allowedEmails[u.Email] = true; });
  } else {
    usersOut = [me];
    allowedEmails[email] = true;
  }

  const subsOut = allSubs.filter(s => {
    const em = String(s.Email || '').trim().toLowerCase();
    return Boolean(allowedEmails[em]);
  });
  const scoresOut = allScores.filter(r => {
    const em = String(r.Email || '').trim().toLowerCase();
    return Boolean(allowedEmails[em]);
  });
  const logsOut = flags.canManageUsers
    ? readObjects_(ss.getSheetByName(CFG.SHEETS.LOGS)).slice(-300)
    : [];

  return {
    ok: true,
    user: me,
    roleFlags: flags,
    periods: periods,
    selectedPeriod: selectedPeriod,
    common: common,
    tasks: tasks,
    users: usersOut,
    submissions: subsOut,
    scores: scoresOut,
    logs: logsOut
  };
}

/* ==================== BOOTSTRAP ==================== */
function getBootstrap(periodCode, token) {
  const email = resolveSessionEmail_(token);
  if (!email) {
    return {
      authorized: false,
      needLogin: true,
      email: '',
      message: 'Vui lòng đăng nhập bằng Email và Mật khẩu do quản trị viên cấp.'
    };
  }
  if (!isValidSchoolEmail_(email)) {
    return {
      authorized: false,
      needLogin: true,
      email: email,
      message: 'Vui lòng đăng nhập bằng email giáo dục Sóc Trăng (...thsoctrang@cantho.edu.vn) hoặc tài khoản quản trị được cấp.'
    };
  }
  const userRaw = findUserRaw_(email);
  if (!userRaw || String(userRaw.TrangThai).toUpperCase() !== 'ACTIVE') {
    return {
      authorized: false,
      needLogin: true,
      email: email,
      message: 'Email chưa được cấp quyền hoặc đang tạm khóa trong sheet Users.'
    };
  }
  const user = sanitizeUser_(userRaw);
  const ss = SpreadsheetApp.getActive();
  const periods = readObjects_(ss.getSheetByName(CFG.SHEETS.PERIODS));
  const selectedPeriod = periodCode || (periods[0] ? String(periods[0].MaKy) : '');
  const common = readObjects_(ss.getSheetByName(CFG.SHEETS.COMMON));
  const tasks = readObjects_(ss.getSheetByName(CFG.SHEETS.TASKS))
    .filter(x => String(x.Khung).toUpperCase() === String(user.Khung).toUpperCase() && String(x.TrangThai).toUpperCase() !== 'INACTIVE');

  return {
    authorized: true,
    user: user,
    roleFlags: getRoleFlags_(userRaw),
    periods: periods,
    selectedPeriod: selectedPeriod,
    common: common,
    tasks: tasks,
    submission: getSubmission_(email, selectedPeriod),
    savedScores: getSavedScores_(email, selectedPeriod),
    appName: CFG.APP_NAME,
    orgInfo: {
      parentOrg: CFG.PARENT_ORG,
      schoolName: CFG.SCHOOL_NAME,
      location: CFG.LOCATION
    }
  };
}

/* ==================== NGƯỜI CHẤM ==================== */
function saveDraft(payload, token) { return persistEvaluation_(payload, 'Nháp', false, token); }
function submitEvaluation(payload, token) { return persistEvaluation_(payload, 'Chờ xác nhận', true, token); }

function withdrawSubmission(payload, token) {
  return withScriptLock_(function() {
    const email = resolveSessionEmail_(token);
    assertExpectedEmail_(payload, email);
    const user = findUserRaw_(email);
    if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Tài khoản chưa được cấp quyền.');
    const periodStr = String((payload && payload.period) || '').trim();
    const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
    const rowIdx = findSubmissionRow_(sh, email, periodStr);
    if (rowIdx === -1) throw new Error('Chưa có phiếu để rút lại.');
    const checkVals = sh.getRange(rowIdx, 1, 1, 3).getValues()[0];
    if (String(checkVals[0] || '').trim().toLowerCase() !== email || String(checkVals[1] || '').trim() !== periodStr) {
      throw new Error('Dữ liệu dòng phiếu vừa thay đổi đồng thời. Vui lòng thử lại.');
    }
    if (String(checkVals[2]) !== 'Chờ xác nhận') {
      throw new Error('Chỉ rút lại được khi phiếu đang ở trạng thái "Chờ xác nhận".');
    }
    sh.getRange(rowIdx, 3).setValue('Nháp');
    sh.getRange(rowIdx, 12).setValue(new Date());
    logAction_(email, 'WITHDRAW', periodStr, 'Rút lại phiếu để sửa');
    return { ok: true, status: 'Nháp' };
  });
}

function savePartIV(payload, token) {
  return withScriptLock_(function() {
    const email = resolveSessionEmail_(token);
    assertExpectedEmail_(payload, email);
    const targetEmail = String((payload && payload.targetEmail) || email).trim().toLowerCase();
    const periodStr = String((payload && payload.period) || '').trim();
    const user = findUserRaw_(email);
    const flags = getRoleFlags_(user);
    if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Tài khoản chưa được cấp quyền.');
    if (targetEmail !== email && !flags.canReview && !flags.canApprove) {
      throw new Error('Không có quyền sửa Phần IV của người khác.');
    }
    const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
    const rowIdx = findSubmissionRow_(sh, targetEmail, periodStr);
    if (rowIdx === -1) throw new Error('Chưa lưu phiếu quý này, vui lòng Lưu nháp trước.');
    const checkVals = sh.getRange(rowIdx, 1, 1, 2).getValues()[0];
    if (String(checkVals[0] || '').trim().toLowerCase() !== targetEmail || String(checkVals[1] || '').trim() !== periodStr) {
      throw new Error('Dữ liệu dòng phiếu vừa thay đổi đồng thời. Vui lòng thử lại.');
    }
    sh.getRange(rowIdx, 18).setValue(String((payload && payload.giaiTrinh) || '').trim());
    sh.getRange(rowIdx, 19).setValue(String((payload && payload.kienNghi) || '').trim());
    sh.getRange(rowIdx, 12).setValue(new Date());
    logAction_(email, 'SAVE_PART_IV', periodStr, 'Lưu Phần IV cho ' + targetEmail);
    return { ok: true };
  });
}

/* ==================== TỔ TRƯỞNG XÁC NHẬN & HIỆU TRƯỞNG PHÊ DUYỆT ==================== */
function getSubmissionsList(periodCode, mode, token) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  if (!me || String(me.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Chưa được cấp quyền.');
  const flags = getRoleFlags_(me);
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
      Email: em, HoTen: u.HoTen || em, VaiTro: u.VaiTro || '', ToNhom: u.ToNhom || '', Khung: u.Khung || '',
      MaKy: String(s.MaKy), TrangThai: s.TrangThai || 'Nháp',
      NgayCong: Number(s.NgayCong || 0), NgayLamViec: Number(s.NgayLamViec || 0),
      DiemPhanI: Number(s.DiemPhanI || 0), DiemPhanII: Number(s.DiemPhanII || 0),
      TongDiem: Number(s.TongDiem || 0), XepLoai: s.XepLoai || '',
      LyDoTraLai: s.LyDoTraLai || '', NguoiXacNhan: s.NguoiXacNhan || '',
      NhanXetXN: s.NhanXetXN || '', NguoiPheDuyet: s.NguoiPheDuyet || ''
    };
  });

  const myRole = String(me.VaiTro || '').toUpperCase();
  const onlyOwnTeam = !flags.isAdmin && !myRole.includes('HIEU_TRUONG') && !myRole.includes('HIỆU TRƯỞNG') && !myRole.includes('PHT') && !myRole.includes('PHÓ HIỆU TRƯỞNG');
  const filtered = onlyOwnTeam
    ? list.filter(x => String(x.ToNhom).trim().toLowerCase() === String(me.ToNhom).trim().toLowerCase())
    : list;

  return { ok: true, list: filtered, myTeam: me.ToNhom || '', myEmail: email };
}

function getSubmissionDetail(targetEmail, periodCode, token) {
  const email = resolveSessionEmail_(token);
  const me = findUserRaw_(email);
  if (!me || String(me.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Chưa được cấp quyền.');
  const tEmail = String(targetEmail || email).trim().toLowerCase();
  const flags = getRoleFlags_(me);
  if (tEmail !== email && !flags.canReview && !flags.canApprove) {
    throw new Error('Không có quyền xem phiếu của người khác.');
  }
  const ss = SpreadsheetApp.getActive();
  const targetUser = sanitizeUser_(findUserRaw_(tEmail)) || { Email: tEmail, HoTen: tEmail, VaiTro: '', ToNhom: '', Khung: '' };
  const periodObj = readObjects_(ss.getSheetByName(CFG.SHEETS.PERIODS)).find(p => String(p.MaKy) === String(periodCode)) || { MaKy: String(periodCode), Thang: String(periodCode), NamHoc: '2026-2027' };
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

  return {
    ok: true, user: targetUser, period: periodObj, submission: sub, scores: scores,
    orgInfo: { parentOrg: CFG.PARENT_ORG, schoolName: CFG.SCHOOL_NAME, location: CFG.LOCATION }
  };
}

function reviewAction(payload, token) {
  return withScriptLock_(function() {
    const email = resolveSessionEmail_(token);
    const me = findUserRaw_(email);
    const flags = getRoleFlags_(me);
    if (!me || !flags.canReview) throw new Error('Bạn không có quyền xác nhận phiếu.');

    const tEmail = String((payload && payload.targetEmail) || '').trim().toLowerCase();
    const periodStr = String((payload && payload.period) || '').trim();
    if (tEmail === email && !flags.isAdmin) throw new Error('Không được tự xác nhận phiếu của chính mình.');

    const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
    const rowIdx = findSubmissionRow_(sh, tEmail, periodStr);
    if (rowIdx === -1) throw new Error('Không tìm thấy phiếu.');
    const curStatus = String(sh.getRange(rowIdx, 3).getValue());
    const now = new Date();
    const note = String((payload && payload.comment) || '').trim();

    if (payload.action === 'confirm') {
      if (curStatus !== 'Chờ xác nhận') throw new Error('Phiếu không ở trạng thái Chờ xác nhận.');
      sh.getRange(rowIdx, 3).setValue('Chờ phê duyệt');
      sh.getRange(rowIdx, 11).setValue('');
      sh.getRange(rowIdx, 12).setValue(now);
      sh.getRange(rowIdx, 13).setValue(me.HoTen || email);
      sh.getRange(rowIdx, 14).setValue(note);
      sh.getRange(rowIdx, 15).setValue(now);
      logAction_(email, 'CONFIRM', periodStr, 'Xác nhận phiếu của ' + tEmail + (note ? ' | ' + note : ''));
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
      logAction_(email, 'RETURN', periodStr, 'Trả lại phiếu của ' + tEmail + ' | Lý do: ' + note);
      return { ok: true, status: 'Trả lại' };
    }

    throw new Error('Thao tác không hợp lệ.');
  });
}

function approveAction(payload, token) {
  return withScriptLock_(function() {
    const email = resolveSessionEmail_(token);
    const me = findUserRaw_(email);
    const flags = getRoleFlags_(me);
    if (!me || !flags.canApprove) throw new Error('Bạn không có quyền phê duyệt phiếu.');

    const periodStr = String((payload && payload.period) || '').trim();
    const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS);
    const now = new Date();

    if (payload.action === 'approve_all') {
      const vals = sh.getDataRange().getValues();
      let count = 0;
      for (let i = 1; i < vals.length; i++) {
        if (String(vals[i][1]).trim() === periodStr && String(vals[i][2]) === 'Chờ phê duyệt') {
          const em = String(vals[i][0]).trim().toLowerCase();
          if (em === email && !flags.isAdmin) continue;
          sh.getRange(i + 1, 3).setValue('Đã phê duyệt');
          sh.getRange(i + 1, 12).setValue(now);
          sh.getRange(i + 1, 16).setValue(me.HoTen || email);
          sh.getRange(i + 1, 17).setValue(now);
          count++;
        }
      }
      logAction_(email, 'APPROVE_ALL', periodStr, 'Phê duyệt hàng loạt ' + count + ' phiếu');
      return { ok: true, count };
    }

    const tEmail = String((payload && payload.targetEmail) || '').trim().toLowerCase();
    if (tEmail === email && !flags.isAdmin) throw new Error('Không được tự phê duyệt phiếu của chính mình.');
    const rowIdx = findSubmissionRow_(sh, tEmail, periodStr);
    if (rowIdx === -1) throw new Error('Không tìm thấy phiếu.');
    const curStatus = String(sh.getRange(rowIdx, 3).getValue());
    const note = String((payload && payload.comment) || '').trim();

    if (payload.action === 'approve') {
      if (curStatus !== 'Chờ phê duyệt') throw new Error('Chỉ phê duyệt phiếu đang ở trạng thái "Chờ phê duyệt".');
      sh.getRange(rowIdx, 3).setValue('Đã phê duyệt');
      sh.getRange(rowIdx, 12).setValue(now);
      sh.getRange(rowIdx, 16).setValue(me.HoTen || email);
      sh.getRange(rowIdx, 17).setValue(now);
      logAction_(email, 'APPROVE', periodStr, 'Phê duyệt phiếu của ' + tEmail);
      return { ok: true, status: 'Đã phê duyệt' };
    }

    if (payload.action === 'unapprove') {
      if (curStatus !== 'Đã phê duyệt') throw new Error('Phiếu chưa được phê duyệt.');
      sh.getRange(rowIdx, 3).setValue('Chờ phê duyệt');
      sh.getRange(rowIdx, 12).setValue(now);
      sh.getRange(rowIdx, 16).setValue('');
      sh.getRange(rowIdx, 17).setValue('');
      logAction_(email, 'UNAPPROVE', periodStr, 'Hủy phê duyệt phiếu của ' + tEmail);
      return { ok: true, status: 'Chờ phê duyệt' };
    }

    if (payload.action === 'return') {
      if (!note) throw new Error('Vui lòng nhập lý do trả lại phiếu.');
      sh.getRange(rowIdx, 3).setValue('Trả lại');
      sh.getRange(rowIdx, 11).setValue(note);
      sh.getRange(rowIdx, 12).setValue(now);
      logAction_(email, 'HT_RETURN', periodStr, 'Hiệu trưởng trả lại phiếu của ' + tEmail + ' | ' + note);
      return { ok: true, status: 'Trả lại' };
    }

    throw new Error('Thao tác không hợp lệ.');
  });
}

/* ==================== LƯU PHIẾU ==================== */
function persistEvaluation_(payload, targetStatus, isSubmit, token) {
  return withScriptLock_(function() {
    const email = resolveSessionEmail_(token);
    assertExpectedEmail_(payload, email);
    const user = findUserRaw_(email);
    if (!user || String(user.TrangThai).toUpperCase() !== 'ACTIVE') throw new Error('Tài khoản chưa được cấp quyền.');
    const periodStr = String((payload && payload.period) || '').trim();
    if (!periodStr) throw new Error('Thiếu kỳ đánh giá.');

    const ss = SpreadsheetApp.getActive();
    const subSh = ss.getSheetByName(CFG.SHEETS.SUBMISSIONS);
    const existingRow = findSubmissionRow_(subSh, email, periodStr);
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

    const validPositions = [
      'hieu_truong',
      'pho_hieu_truong',
      'giao_vien_tieu_hoc',
      'tong_phu_trach_doi',
      'ke_toan_tai_vu',
      'van_thu_hanh_chinh',
      'y_te_hoc_duong',
      'thu_vien_thiet_bi',
      'cong_nghe_thong_tin',
      'bao_ve',
      'phuc_vu_ban_tru'
    ];
    const reqPos = String(payload.positionId || '').trim();
    if (reqPos && validPositions.indexOf(reqPos) !== -1 && reqPos !== String(user.Khung || '').trim()) {
      const usersSh = ss.getSheetByName(CFG.SHEETS.USERS);
      const uRow = findUserRow_(usersSh, email);
      if (uRow !== -1) usersSh.getRange(uRow, 5).setValue(reqPos);
    }

    if (isSubmit) {
      const missing = [], invalid = [];
      items.forEach(it => {
        if (it.section === 'II' && it.active) {
          const ev = String(it.evidence || '').trim();
          const mustHaveEv = it.requireEvidence !== false;
          if (!ev) {
            if (mustHaveEv) missing.push(it.code);
          } else if (!isValidDriveUrl_(ev)) {
            invalid.push(it.code);
          }
        }
      });
      if (missing.length) throw new Error('Thiếu link minh chứng Google Drive/Docs ở mục: ' + missing.join(', '));
      if (invalid.length) throw new Error('Link minh chứng phải là link Google Drive/Docs hợp lệ ở mục: ' + invalid.join(', '));
    }

    const teamLeadItem = items.find(it => it.section === 'II' && it.isTeamLeadBonus === true);
    const reqTargetMaxII = Number(payload.targetMaxII);
    const targetMaxII = (reqTargetMaxII > 0 && reqTargetMaxII <= 70)
      ? reqTargetMaxII
      : (teamLeadItem && !teamLeadItem.active ? Math.max(0, 70 - Number(teamLeadItem.maxPoints || 0)) : 70);
    const targetMaxTotal = round1_(30 + targetMaxII);

    const activeTasks = items.filter(it => it.section === 'II' && it.active);
    const baseSumII = activeTasks.reduce((s, it) => s + Number(it.maxPoints || 0), 0);
    const scaleII = (baseSumII > 0) ? (targetMaxII / baseSumII) : 1;

    let sumI = 0, sumII = 0;
    let minCoef = 1;
    let hasActiveItem = false;
    const now = new Date();
    const rowsToSave = [];

    items.forEach(it => {
      const baseMax = Number(it.maxPoints || 0);
      const active = it.section === 'I' ? true : !!it.active;
      const effMax = (it.section === 'II') ? (active ? baseMax * scaleII : 0) : baseMax;
      const rawCoef = it.coefficient;
      const defaultCoef = 0.85;
      const baseCoef = active
        ? ((rawCoef === undefined || rawCoef === null || rawCoef === '')
            ? defaultCoef
            : clamp_(toNum_(rawCoef), 0, 1))
        : 0;
      const finalCoef = baseCoef;
      if (active) {
        hasActiveItem = true;
        if (finalCoef < minCoef) minCoef = finalCoef;
      }
      const score = active ? (effMax * finalCoef) : 0;
      if (it.section === 'I') sumI += score; else sumII += score;

      const assigned = Number(it.assigned || 0);
      const completed = Number(it.completed || 0);
      const rateVal = assigned > 0 ? round2_((completed / assigned) * 100) : '';
      rowsToSave.push([
        now, email, periodStr, it.section, normalizeCriterionCode_(it.code), active,
        assigned, completed, rateVal,
        round2_(baseCoef), '', 0, 0, round2_(finalCoef),
        String(it.evidence || '').trim(), '',
        '', String(it.note || '').trim(), round2_(score)
      ]);
    });

    sumI = round1_(sumI);
    sumII = round1_(sumII);
    const total = round1_(Math.min(targetMaxTotal, sumI + sumII));
    const workDays = Number(payload.workDays || 0);
    const totalWorkDays = Number(payload.totalWorkDays || 0);
    const grade = calcGrade_(total, workDays, totalWorkDays, hasActiveItem ? minCoef : 0);

    const scoresSh = ss.getSheetByName(CFG.SHEETS.SCORES);
    replaceScoresForUserPeriod_(scoresSh, email, periodStr, rowsToSave);

    const subRowValues = [
      email, periodStr, targetStatus, workDays, totalWorkDays,
      String(payload.selfComment || '').trim(), sumI, sumII, total, grade, '', now,
      '', '', '', '', '', oldPhanIV_GT, oldPhanIV_KN
    ];
    if (existingRow !== -1) {
      const checkVals = subSh.getRange(existingRow, 1, 1, 2).getValues()[0];
      if (
        String(checkVals[0] || '').trim().toLowerCase() !== email ||
        String(checkVals[1] || '').trim() !== periodStr
      ) {
        throw new Error('Dữ liệu dòng phiếu vừa thay đổi đồng thời. Hệ thống đã chặn ghi để tránh nhầm người, vui lòng thử lại.');
      }
      subSh.getRange(existingRow, 1, 1, subRowValues.length).setValues([subRowValues]);
    } else {
      subSh.appendRow(subRowValues);
    }

    logAction_(email, isSubmit ? 'SUBMIT' : 'SAVE_DRAFT', periodStr, 'Trạng thái: ' + targetStatus + ' | Tổng: ' + total + ' | Xếp loại: ' + grade);
    return { ok: true, saved: rowsToSave.length, status: targetStatus, sumI, sumII, total, grade };
  });
}

/* ==================== HELPER ==================== */
var SCRIPT_LOCK_DEPTH_ = 0;
function withScriptLock_(fn, waitMs) {
  if (SCRIPT_LOCK_DEPTH_ > 0) {
    return fn();
  }
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(waitMs || 25000);
  if (!acquired) {
    throw new Error('Hệ thống đang bận xử lý nhiều phiếu gửi cùng lúc. Vui lòng đợi vài giây rồi thử lại.');
  }
  SCRIPT_LOCK_DEPTH_ = 1;
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    SCRIPT_LOCK_DEPTH_ = 0;
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function assertExpectedEmail_(payload, sessionEmail) {
  if (!payload || !payload.expectedEmail) return;
  const expected = String(payload.expectedEmail || '').trim().toLowerCase();
  const actual = String(sessionEmail || '').trim().toLowerCase();
  if (expected && actual && expected !== actual) {
    throw new Error('Phiên đăng nhập đã thay đổi sang tài khoản khác. Vui lòng tải lại trang trước khi gửi phiếu để tránh ghi nhầm dữ liệu.');
  }
}

function replaceScoresForUserPeriod_(sh, email, period, rowsToSave) {
  if (!sh) return;
  const targetEm = String(email || '').trim().toLowerCase();
  const targetPeriod = String(period || '').trim();
  const incoming = Array.isArray(rowsToSave) ? rowsToSave : [];
  const lastRow = sh.getLastRow();
  if (lastRow < 2) {
    if (incoming.length > 0) {
      sh.getRange(2, 5, incoming.length, 1).setNumberFormat('@');
      sh.getRange(2, 1, incoming.length, incoming[0].length).setValues(incoming);
    }
    return;
  }
  const numCols = Math.max(sh.getLastColumn(), incoming.length ? incoming[0].length : 19);
  const existing = sh.getRange(2, 1, lastRow - 1, numCols).getValues();
  const kept = [];
  for (let i = 0; i < existing.length; i++) {
    const row = existing[i];
    const isTarget =
      String(row[1] || '').trim().toLowerCase() === targetEm &&
      String(row[2] || '').trim() === targetPeriod;
    const hasAnyData = row.some(function(v) { return v !== ''; });
    if (!isTarget && hasAnyData) {
      if (row.length >= 5) row[4] = normalizeCriterionCode_(row[4]);
      kept.push(row);
    }
  }
  const normalizedIncoming = incoming.map(function(r) {
    const copy = r.length === numCols ? r.slice() : r.slice(0, numCols);
    while (copy.length < numCols) copy.push('');
    if (copy.length >= 5) copy[4] = normalizeCriterionCode_(copy[4]);
    return copy;
  });
  const nextData = kept.concat(normalizedIncoming);
  if (nextData.length > 0) {
    sh.getRange(2, 5, nextData.length, 1).setNumberFormat('@');
    sh.getRange(2, 1, nextData.length, numCols).setValues(nextData);
  }
  if (existing.length > nextData.length) {
    sh.getRange(2 + nextData.length, 1, existing.length - nextData.length, numCols).clearContent();
  }
}
function isValidSchoolEmail_(email) {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return false;
  const isAdminException = CFG.ADMIN_EXCEPTIONS.some(a => String(a).trim().toLowerCase() === em);
  return isAdminException || CFG.ALLOWED_EMAIL_REGEX.test(em);
}
function isValidDriveUrl_(url) { return /^https:\/\/(drive|docs)\.google\.com\/.+/i.test(String(url || '').trim()); }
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
function calcGrade_(total, workDays, totalWorkDays, minCoef) {
  if (totalWorkDays > 0 && workDays / totalWorkDays < 0.5) return 'Không xếp loại';
  if (total >= 90) {
    return (minCoef === undefined || minCoef >= 0.70)
      ? 'Hoàn thành xuất sắc nhiệm vụ'
      : 'Hoàn thành tốt nhiệm vụ';
  }
  if (total >= 75) return 'Hoàn thành tốt nhiệm vụ';
  if (total >= 60) return 'Hoàn thành nhiệm vụ';
  return 'Không hoàn thành nhiệm vụ';
}
function getSubmission_(email, period) {
  return readObjects_(SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SUBMISSIONS))
    .find(x => String(x.Email || '').trim().toLowerCase() === email && String(x.MaKy) === String(period)) || null;
}
function getSavedScores_(email, period) {
  return readObjects_(SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.SCORES))
    .filter(x => String(x.Email || '').trim().toLowerCase() === email && String(x.MaKy) === String(period));
}
function findUserRow_(sh, email) {
  if (!sh || sh.getLastRow() < 2) return -1;
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toLowerCase() === email) return i + 2;
  }
  return -1;
}
function findSubmissionRow_(sh, email, period) {
  if (!sh || sh.getLastRow() < 2) return -1;
  const targetEm = String(email || '').trim().toLowerCase();
  const targetPeriod = String(period || '').trim();
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim().toLowerCase() === targetEm && String(vals[i][1] || '').trim() === targetPeriod) return i + 2;
  }
  return -1;
}
function deleteRowsByEmailPeriod_(sh, email, period, colEmail, colPeriod) {
  if (!sh || sh.getLastRow() < 2) return;
  const targetEm = String(email || '').trim().toLowerCase();
  const targetPeriod = String(period || '').trim();
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(colEmail, colPeriod)).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][colEmail - 1] || '').trim().toLowerCase() === targetEm && String(vals[i][colPeriod - 1] || '').trim() === targetPeriod) {
      sh.deleteRow(i + 2);
    }
  }
}
function findUserRaw_(email) {
  if (!isValidSchoolEmail_(email)) return null;
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.USERS);
  if (!sh || sh.getLastRow() < 2) return null;
  return readObjects_(sh).find(x => String(x.Email || '').trim().toLowerCase() === email) || null;
}
function normalizeCriterionCode_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date && !isNaN(v.getTime())) {
    const tz = Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh';
    const d = Number(Utilities.formatDate(v, tz, 'd'));
    const m = Number(Utilities.formatDate(v, tz, 'M'));
    return d + '.' + m;
  }
  const s = String(v).trim().replace(/^'+/, '');
  if (!s) return '';
  const dmyMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) return day + '.' + month;
  }
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (isoMatch) {
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) return day + '.' + month;
  }
  if (/^\d+,\d+$/.test(s)) return s.replace(',', '.');
  return s;
}
function serializeCell_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy HH:mm');
  }
  return v;
}
function readObjects_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const headers = values.shift().map(String);
  return values.filter(r => r.some(v => v !== '')).map(r => {
    const o = {};
    headers.forEach((h, i) => {
      o[h] = h === 'MaTieuChi' ? normalizeCriterionCode_(r[i]) : serializeCell_(r[i]);
    });
    return o;
  });
}
function logAction_(email, action, period, note) {
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.SHEETS.LOGS);
  if (sh) sh.appendRow([new Date(), email || '', action, period || '', note]);
}
function toNum_(v) { return Number(String(v ?? '').replace(',', '.')) || 0; }
function clamp_(n, min, max) { return Math.max(min, Math.min(max, n)); }
function round1_(n) { return Math.round(n * 10) / 10; }
function round2_(n) { return Math.round(n * 100) / 100; }
