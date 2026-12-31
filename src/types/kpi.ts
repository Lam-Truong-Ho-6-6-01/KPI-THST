export type PositionId =
  | 'hieu_truong'
  | 'pho_hieu_truong'
  | 'giao_vien_tieu_hoc'
  | 'tong_phu_trach_doi'
  | 'ke_toan_tai_vu'
  | 'van_thu_hanh_chinh'
  | 'y_te_hoc_duong'
  | 'thu_vien_thiet_bi'
  | 'cong_nghe_thong_tin'
  | 'bao_ve'
  | 'phuc_vu_ban_tru';

export type LegacyKhungCode = 'A' | 'B' | 'C' | 'D' | 'Đ' | 'E' | 'G';

export type KhungCode = PositionId | LegacyKhungCode;

export type BonusType = '' | 'V1' | 'V2' | 'V3' | 'V4' | 'V5';

export type SubmissionStatus =
  | 'Nháp'
  | 'Chờ xác nhận'
  | 'Chờ phê duyệt'
  | 'Đã phê duyệt'
  | 'Trả lại';

export interface RoleFlags {
  isAdmin: boolean;
  canReview: boolean;
  canApprove: boolean;
  canManageUsers: boolean;
}

export interface UserPermissions {
  canReview: boolean;
  canApprove: boolean;
  canManageUsers: boolean;
}

export interface KpiUser {
  Email: string;
  HoTen: string;
  VaiTro: string;
  ToNhom: string;
  Khung: KhungCode;
  TrangThai: 'ACTIVE' | 'INACTIVE';
  MatKhauHash?: string;
  Salt?: string;
  MustChangePassword?: boolean;
  Permissions?: UserPermissions;
}

export interface KpiPeriod {
  MaKy: string;
  Thang: string;
  NamHoc: string;
  HanGui: string;
  TrangThai: 'OPEN' | 'CLOSED';
}

export interface CommonCriterion {
  MaTieuChi: string;
  TenTieuChi: string;
  DiemToiDa: number;
  GhiChu: string;
  HeSoMacDinh: number;
}

export interface SpecificCriterion {
  code: string;
  title: string;
  description: string;
  max_score: number;
  default_coefficient: number;
  default_score: number;
  evidence: string;
  require_evidence?: boolean;
  is_team_lead_bonus?: boolean;
  is_attendance_criterion?: boolean;
}

export interface PositionGroup {
  position_id: PositionId;
  position_name: string;
  max_score: number;
  default_coefficient: number;
  default_score: number;
  require_evidence: boolean;
  items: SpecificCriterion[];
}

export interface TaskDefinition {
  MaCV: string;
  Khung: KhungCode;
  MaTieuChi: string;
  TenCongViec: string;
  MoTa: string;
  SanPham: string;
  DiemToiDa: number;
  HeSoMacDinh: number;
  NguonHeSo: 'KPI' | 'MC' | 'KH' | 'AUTO';
  TrangThai: 'ACTIVE' | 'INACTIVE';
}

export interface CoefficientRule {
  range: string;
  label: string;
}

export interface RankingThreshold {
  label: string;
  shortLabel: string;
  min_score: number;
  max_score: number;
  note: string;
}

export interface ScoreRecord {
  Timestamp: string;
  Email: string;
  MaKy: string;
  Phan: 'I' | 'II';
  MaTieuChi: string;
  CoPhatSinh: boolean;
  SoDuocGiao: number;
  SoHoanThanh: number;
  TyLeDat: number | '';
  HeSoCoBan: number;
  LoaiVuot: BonusType;
  NgaySom: number;
  HeSoVuot: number;
  HeSoChot: number;
  MinhChung: string;
  MinhChungVuot: string;
  DienGiaiVuot: string;
  GhiChu: string;
  Diem: number;
}

export interface SubmissionRecord {
  Email: string;
  MaKy: string;
  TrangThai: SubmissionStatus;
  NgayCong: number;
  NgayLamViec: number;
  TuNhanXet: string;
  DiemPhanI: number;
  DiemPhanII: number;
  TongDiem: number;
  XepLoai: string;
  LyDoTraLai: string;
  UpdatedAt: string;
  NguoiXacNhan: string;
  NhanXetXN: string;
  NgayXacNhan: string;
  NguoiPheDuyet: string;
  NgayPheDuyet: string;
  PhanIV_GiaiTrinh: string;
  PhanIV_KienNghi: string;
}

export interface LogEntry {
  Timestamp: string;
  Email: string;
  HanhDong: string;
  MaKy: string;
  NoiDung: string;
}

export interface EvaluationDraftItem {
  section: 'I' | 'II';
  code: string;
  maxPoints: number;
  active: boolean;
  assigned: number;
  completed: number;
  coefficient: string;
  evidence: string;
  bonusType: BonusType;
  earlyDays: number;
  bonusEvidence: string;
  bonusDesc: string;
  note: string;
  requireEvidence?: boolean;
  isTeamLeadBonus?: boolean;
  isAttendanceCriterion?: boolean;
}

export interface KpiStore {
  users: KpiUser[];
  periods: KpiPeriod[];
  submissions: SubmissionRecord[];
  scores: ScoreRecord[];
  logs: LogEntry[];
}

export interface OrgInfo {
  appName: string;
  parentOrg: string;
  schoolName: string;
  documentCode: string;
  documentDate: string;
  documentTitle: string;
  location: string;
  adminExceptions: string[];
}
