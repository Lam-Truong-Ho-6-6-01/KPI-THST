import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Pencil,
  RotateCcw,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  APPS_SCRIPT_BUGS,
  KHUNG_LABELS,
  ORG_INFO,
  POSITION_IDS,
  SPECIFIC_POSITIONS,
  getPositionLabel,
  resolvePositionId,
} from '../data/kpiData';
import {
  createCredentialPair,
  generateTempPassword,
  getDefaultPermissionsForRole,
  resolvePermissions,
} from '../lib/auth';
import { isGasConnected } from '../lib/gasClient';
import { isValidSchoolEmail } from '../lib/kpiEngine';
import type { KhungCode, KpiUser, LogEntry, UserPermissions } from '../types/kpi';

interface AdminAndAppsScriptViewProps {
  currentUser: KpiUser;
  canManageUsers: boolean;
  canViewAccounts?: boolean;
  users: KpiUser[];
  logs: LogEntry[];
  onAddUser: (user: KpiUser, plainPassword?: string) => void;
  onAddUsersBatch: (users: KpiUser[], plainPasswords?: Record<string, string>) => void;
  onUpdateUser: (email: string, patch: Partial<KpiUser>) => void;
  onResetPassword?: (email: string, plainPassword: string) => void;
  onDeleteUser: (email: string) => void;
  onToggleUserStatus: (email: string) => void;
  onRefreshUsers?: () => void;
  isSyncing?: boolean;
  onResetDemoData: () => void;
}

const SCRIPT_BASE = `${import.meta.env.BASE_URL}appscript/`;
const SCRIPT_FILES = [
  { name: 'Code.gs', path: `${SCRIPT_BASE}Code.gs`, label: 'Code.gs (Backend)' },
  { name: 'Index.html', path: `${SCRIPT_BASE}Index.html`, label: 'Index.html (Giao diện)' },
  { name: 'appsscript.json', path: `${SCRIPT_BASE}appsscript.json`, label: 'appsscript.json' },
] as const;

const ROLE_OPTIONS = [
  ...SPECIFIC_POSITIONS.map((p) => p.position_name),
  'ADMIN',
];

const TEAM_OPTIONS = [
  'Ban giám hiệu',
  'Ban quản trị',
  'Tổ chuyên môn khối 1',
  'Tổ chuyên môn khối 2',
  'Tổ chuyên môn khối 3',
  'Tổ chuyên môn khối 4',
  'Tổ chuyên môn khối 5',
  'Tổ Tin học',
  'Tổ Âm nhạc',
  'Tổ Giáo dục thể chất',
  'Tổ Ngoại ngữ',
  'Tổ Mỹ thuật',
  'Tổ Văn phòng - Đoàn thể',
];

function summarizePermissions(u: KpiUser): string {
  const p = resolvePermissions(u);
  const parts: string[] = ['Tự đánh giá'];
  if (p.canReview) parts.push('Xác nhận');
  if (p.canApprove) parts.push('Phê duyệt');
  if (p.canManageUsers) parts.push('Quản trị');
  return parts.join(' · ');
}

export function AdminAndAppsScriptView({
  currentUser,
  canManageUsers,
  canViewAccounts,
  users,
  logs,
  onAddUser,
  onAddUsersBatch,
  onUpdateUser,
  onResetPassword,
  onDeleteUser,
  onToggleUserStatus,
  onRefreshUsers,
  isSyncing,
  onResetDemoData,
}: AdminAndAppsScriptViewProps) {
  const showAccountsTab = canViewAccounts ?? canManageUsers;
  const connected = isGasConnected();
  const [subTab, setSubTab] = useState<'users' | 'script' | 'logs'>(
    showAccountsTab ? 'users' : 'script'
  );
  const [selectedFile, setSelectedFile] = useState<(typeof SCRIPT_FILES)[number]>(SCRIPT_FILES[0]);
  const [fileContents, setFileContents] = useState<Record<string, string>>({});
  const [loadingFile, setLoadingFile] = useState(false);
  const [copiedFile, setCopiedFile] = useState<string>('');

  // Add user state
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Giáo viên Tiểu học');
  const [newTeam, setNewTeam] = useState('Tổ chuyên môn khối 4');
  const [newKhung, setNewKhung] = useState<KhungCode>('giao_vien_tieu_hoc');
  const [newPassword, setNewPassword] = useState('');
  const [newPerms, setNewPerms] = useState<UserPermissions>(() => {
    const d = getDefaultPermissionsForRole('Giáo viên Tiểu học');
    return {
      canReview: d.canReview,
      canApprove: d.canApprove,
      canManageUsers: d.canManageUsers,
    };
  });
  const [userError, setUserError] = useState('');
  const [issuedInfo, setIssuedInfo] = useState<{ email: string; name: string; pass: string } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  // Batch import & CSV/email upload (always visible)
  const [batchText, setBatchText] = useState('');
  const [batchDefaultRole, setBatchDefaultRole] = useState('Giáo viên Tiểu học');
  const [batchDefaultTeam, setBatchDefaultTeam] = useState('Tổ chuyên môn khối 1');
  const [batchDefaultKhung, setBatchDefaultKhung] = useState<KhungCode>('giao_vien_tieu_hoc');
  const [batchMsg, setBatchMsg] = useState('');
  const [batchFileName, setBatchFileName] = useState('');
  const [batchIssuedCsv, setBatchIssuedCsv] = useState<
    { Email: string; HoTen: string; VaiTro: string; ToNhom: string; Khung: string; MatKhauTam: string }[]
  >([]);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<KpiUser | null>(null);
  const [editRole, setEditRole] = useState('');
  const [editTeam, setEditTeam] = useState('');
  const [editKhung, setEditKhung] = useState<KhungCode>('giao_vien_tieu_hoc');
  const [editName, setEditName] = useState('');
  const [editPerms, setEditPerms] = useState<UserPermissions>({
    canReview: false,
    canApprove: false,
    canManageUsers: false,
  });

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<KpiUser | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');

  // Confirm delete
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!showAccountsTab && subTab === 'users') {
      setSubTab('script');
    }
    if (!canManageUsers && subTab === 'logs') {
      setSubTab(showAccountsTab ? 'users' : 'script');
    }
  }, [showAccountsTab, canManageUsers, subTab]);

  useEffect(() => {
    if (fileContents[selectedFile.name]) return;
    let active = true;
    setLoadingFile(true);
    fetch(selectedFile.path)
      .then((r) => r.text())
      .then((text) => {
        if (active) {
          setFileContents((prev) => ({ ...prev, [selectedFile.name]: text }));
          setLoadingFile(false);
        }
      })
      .catch(() => {
        if (active) setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [selectedFile, fileContents]);

  const currentCode = fileContents[selectedFile.name] || '';

  const handleCopyCode = async () => {
    if (!currentCode) return;
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopiedFile(selectedFile.name);
      window.setTimeout(() => setCopiedFile(''), 2000);
    } catch {
      setCopiedFile('');
    }
  };

  const handleDownloadCode = () => {
    if (!currentCode) return;
    const blob = new Blob([currentCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedFile.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const getDefaultKhungForRole = (role: string): KhungCode => {
    const exact = SPECIFIC_POSITIONS.find(
      (p) =>
        p.position_name.toUpperCase() === role.trim().toUpperCase() ||
        p.position_id === role.trim()
    );
    if (exact) return exact.position_id;
    const r = role.toUpperCase();
    if (r.includes('PHÓ HIỆU TRƯỞNG') || r.includes('PHO_HIEU_TRUONG') || r.includes('PHT')) {
      return 'pho_hieu_truong';
    }
    if (r.includes('HIỆU TRƯỞNG') || r.includes('HIEU_TRUONG')) return 'hieu_truong';
    if (r.includes('KẾ TOÁN') || r.includes('TÀI VỤ')) return 'ke_toan_tai_vu';
    if (r.includes('Y TẾ')) return 'y_te_hoc_duong';
    if (r.includes('THƯ VIỆN') || r.includes('THIẾT BỊ')) return 'thu_vien_thiet_bi';
    if (r.includes('CÔNG NGHỆ') || r === 'IT') return 'cong_nghe_thong_tin';
    if (r.includes('BẢO VỆ')) return 'bao_ve';
    if (r.includes('PHỤC VỤ') || r.includes('BÁN TRÚ')) return 'phuc_vu_ban_tru';
    if (r.includes('VĂN THƯ') || r.includes('NHÂN VIÊN')) return 'van_thu_hanh_chinh';
    return 'giao_vien_tieu_hoc';
  };

  const handleRoleSelectChange = (role: string) => {
    setNewRole(role);
    const posId = getDefaultKhungForRole(role);
    setNewKhung(posId);
    if (posId === 'hieu_truong' || posId === 'pho_hieu_truong') {
      setNewTeam('Ban giám hiệu');
    } else if (role === 'ADMIN') {
      setNewTeam('Ban quản trị');
    }
    const d = getDefaultPermissionsForRole(role);
    setNewPerms({
      canReview: d.canReview,
      canApprove: d.canApprove,
      canManageUsers: d.canManageUsers,
    });
  };

  const handleNewKhungChange = (khung: KhungCode) => {
    setNewKhung(khung);
    const pos = SPECIFIC_POSITIONS.find((p) => p.position_id === khung);
    if (pos && newRole !== 'ADMIN') {
      setNewRole(pos.position_name);
      if (khung === 'hieu_truong' || khung === 'pho_hieu_truong') {
        setNewTeam('Ban giám hiệu');
      }
      const d = getDefaultPermissionsForRole(pos.position_name);
      setNewPerms({
        canReview: d.canReview,
        canApprove: d.canApprove,
        canManageUsers: d.canManageUsers,
      });
    }
  };

  const deriveNameFromEmail = (email: string) => {
    const local = email
      .split('@')[0]
      .replace(/\.thsoctrang$/i, '')
      .replace(/[._-]+/g, ' ')
      .trim();
    if (!local) return 'Giáo viên';
    return local
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError('');
    setIssuedInfo(null);

    const em = newEmail.trim().toLowerCase();
    if (!em) {
      setUserError('Vui lòng nhập Email tài khoản.');
      return;
    }
    if (!isValidSchoolEmail(em)) {
      setUserError('Email phải có định dạng ...thsoctrang@cantho.edu.vn (hoặc Admin ngoại lệ).');
      return;
    }
    if (users.some((u) => u.Email.toLowerCase() === em)) {
      setUserError('Email này đã tồn tại trong danh sách.');
      return;
    }

    const rawPw = newPassword.trim();
    if (rawPw && rawPw.length < 6) {
      setUserError('Mật khẩu tạm phải có ít nhất 6 ký tự (hoặc để trống để tự tạo).');
      return;
    }

    const displayName = newName.trim() || deriveNameFromEmail(em);
    const plainPass = rawPw || generateTempPassword();
    const { Salt, MatKhauHash } = connected
      ? { Salt: '', MatKhauHash: '' }
      : await createCredentialPair(plainPass);
    onAddUser(
      {
        Email: em,
        HoTen: displayName,
        VaiTro: newRole,
        ToNhom: newTeam.trim() || 'Tổ chuyên môn khối 4',
        Khung: newKhung,
        TrangThai: 'ACTIVE',
        Salt,
        MatKhauHash,
        MustChangePassword: true,
        Permissions: { ...newPerms },
      },
      plainPass
    );

    setIssuedInfo({ email: em, name: displayName, pass: plainPass });
    setNewEmail('');
    setNewName('');
    setNewPassword('');
  };

  const isPrimaryAdminEmail = (email: string) =>
    ORG_INFO.adminExceptions.some((a) => a.toLowerCase() === email.toLowerCase());
  const validKhung: KhungCode[] = [...POSITION_IDS, 'A', 'B', 'C', 'D', 'Đ', 'E', 'G'];

  const parseBatchLines = (raw: string) => {
    const existingSet = new Set(users.map((u) => u.Email.toLowerCase()));
    const seen = new Set<string>();
    const rawLines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l, i) => !(i === 0 && /^email\s*[,;\t]/i.test(l)));

    // Expand lines that contain multiple emails separated by commas, semicolons, or whitespace
    // (while keeping CSV rows like "email, Họ tên, Vai trò, ..." intact).
    const rows: string[] = [];
    for (const line of rawLines) {
      const emailMatches = line.match(/[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
      if (emailMatches.length > 1) {
        for (const em of emailMatches) rows.push(em);
      } else {
        rows.push(line);
      }
    }

    return rows.map((line, idx) => {
      const parts = line.split(/[,\t;]/).map((s) => s.replace(/^"|"$/g, '').trim());
      const [emRaw, nameRaw, roleRaw, teamRaw, khungRaw, passRaw] = parts;
      const email = (emRaw || '').toLowerCase();
      const autoName = !nameRaw && email.includes('@') ? deriveNameFromEmail(email) : '';
      const name = nameRaw || autoName;
      const role = roleRaw || batchDefaultRole;
      const team = teamRaw || batchDefaultTeam;
      const khung = (
        validKhung.includes(khungRaw as KhungCode)
          ? khungRaw
          : roleRaw
            ? getDefaultKhungForRole(role)
            : batchDefaultKhung
      ) as KhungCode;

      let status: 'valid' | 'invalid' | 'duplicate' = 'valid';
      let reason = 'Hợp lệ';
      if (!email) {
        status = 'invalid';
        reason = 'Thiếu email';
      } else if (!isValidSchoolEmail(email)) {
        status = 'invalid';
        reason = 'Phải dùng .thsoctrang@cantho.edu.vn';
      } else if (existingSet.has(email) || seen.has(email)) {
        status = 'duplicate';
        reason = 'Trùng email đã có';
      } else if (!nameRaw) {
        reason = 'Hợp lệ (tự lấy tên từ email)';
      }
      if (status === 'valid') seen.add(email);
      return {
        index: idx + 1,
        email,
        name,
        role,
        team,
        khung,
        pass: passRaw && passRaw.length >= 6 ? passRaw : '',
        status,
        reason,
      };
    });
  };

  const batchPreview = parseBatchLines(batchText);
  const validPreviewCount = batchPreview.filter((r) => r.status === 'valid').length;

  const handleBatchFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBatchFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setBatchText(String(reader.result || '').replace(/^\ufeff/, ''));
      setBatchMsg(`Đã đọc file "${file.name}". Kiểm tra danh sách bên dưới rồi bấm "Khởi tạo tài khoản hợp lệ".`);
      setBatchIssuedCsv([]);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const downloadSampleCsv = () => {
    const sample = [
      'Email,HoTen,VaiTro,ToNhom,Khung,MatKhau',
      'hieutruong.thsoctrang@cantho.edu.vn,Nguyễn Văn Minh,Hiệu trưởng (Nhóm A),Ban giám hiệu,hieu_truong,Kpi@2026',
      'phohieutruong.thsoctrang@cantho.edu.vn,Nguyễn Thị Kim Anh,Phó Hiệu trưởng (Nhóm B),Ban giám hiệu,pho_hieu_truong,',
      'nguyenvana.thsoctrang@cantho.edu.vn,Nguyễn Văn A,Giáo viên Tiểu học,Tổ chuyên môn khối 1,giao_vien_tieu_hoc,',
      'lethic.thsoctrang@cantho.edu.vn,Lê Thị C,Văn thư – Hành chính,Tổ Văn phòng - Đoàn thể,van_thu_hanh_chinh,',
    ].join('\n');
    const blob = new Blob(['\ufeff', sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mau_danh_sach_gv_soctrang.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadIssuedCsv = () => {
    if (!batchIssuedCsv.length) return;
    const header = 'Email,HoTen,VaiTro,ToNhom,Khung,MatKhauTam';
    const lines = batchIssuedCsv.map((r) =>
      [r.Email, r.HoTen, r.VaiTro, r.ToNhom, r.Khung, r.MatKhauTam]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob(['\ufeff', [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tai_khoan_da_cap_kpi_soctrang.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleBatchImport = async () => {
    setBatchMsg('');
    const validRows = batchPreview.filter((r) => r.status === 'valid');
    if (!validRows.length) {
      setBatchMsg('Không có dòng hợp lệ nào để khởi tạo. Kiểm tra lại định dạng email .thsoctrang@cantho.edu.vn.');
      return;
    }

    const created: KpiUser[] = [];
    const plainPasswords: Record<string, string> = {};
    const issued: typeof batchIssuedCsv = [];

    for (const row of validRows) {
      const plainPass = row.pass || generateTempPassword();
      const { Salt, MatKhauHash } = connected
        ? { Salt: '', MatKhauHash: '' }
        : await createCredentialPair(plainPass);
      const d = getDefaultPermissionsForRole(row.role);
      created.push({
        Email: row.email,
        HoTen: row.name,
        VaiTro: row.role,
        ToNhom: row.team,
        Khung: row.khung,
        TrangThai: 'ACTIVE',
        Salt,
        MatKhauHash,
        MustChangePassword: true,
        Permissions: {
          canReview: d.canReview,
          canApprove: d.canApprove,
          canManageUsers: d.canManageUsers,
        },
      });
      plainPasswords[row.email] = plainPass;
      issued.push({
        Email: row.email,
        HoTen: row.name,
        VaiTro: row.role,
        ToNhom: row.team,
        Khung: row.khung,
        MatKhauTam: plainPass,
      });
    }

    onAddUsersBatch(created, plainPasswords);
    setBatchIssuedCsv(issued);
    setBatchText('');
    setBatchMsg(
      `Đã khởi tạo thành công ${created.length} tài khoản giáo viên. Bấm "Tải danh sách mật khẩu tạm (.csv)" để gửi từng GV.`
    );
  };

  const openEditModal = (u: KpiUser) => {
    const p = resolvePermissions(u);
    setEditingUser(u);
    setEditName(u.HoTen);
    setEditRole(u.VaiTro);
    setEditTeam(u.ToNhom);
    setEditKhung(resolvePositionId(u.Khung, u.VaiTro));
    setEditPerms({
      canReview: p.canReview,
      canApprove: p.canApprove,
      canManageUsers: p.canManageUsers,
    });
  };

  const applyEditRolePreset = (role: string) => {
    if (!editingUser) return;
    const isPrimary = isPrimaryAdminEmail(editingUser.Email);
    const isSelf = editingUser.Email.toLowerCase() === currentUser.Email.toLowerCase();
    const d = getDefaultPermissionsForRole(role);
    setEditRole(role);
    setEditKhung(getDefaultKhungForRole(role));
    setEditPerms({
      canReview: isPrimary ? true : d.canReview,
      canApprove: isPrimary ? true : d.canApprove,
      canManageUsers: isPrimary || isSelf ? editPerms.canManageUsers || isPrimary : d.canManageUsers,
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    onUpdateUser(editingUser.Email, {
      HoTen: editName.trim() || editingUser.HoTen,
      VaiTro: editRole,
      ToNhom: editTeam.trim() || editingUser.ToNhom,
      Khung: editKhung,
      Permissions: { ...editPerms },
    });
    setEditingUser(null);
  };

  const openResetPasswordModal = (u: KpiUser) => {
    setResetTarget(u);
    setResetPassValue(generateTempPassword());
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetPassValue.trim().length < 6) return;
    const plainPass = resetPassValue.trim();
    if (connected && onResetPassword) {
      onResetPassword(resetTarget.Email, plainPass);
    } else {
      const { Salt, MatKhauHash } = await createCredentialPair(plainPass);
      onUpdateUser(resetTarget.Email, {
        Salt,
        MatKhauHash,
        MustChangePassword: true,
      });
    }
    setIssuedInfo({ email: resetTarget.Email, name: resetTarget.HoTen, pass: plainPass });
    setResetTarget(null);
  };

  const copyIssuedInfo = async () => {
    if (!issuedInfo) return;
    const text = `Thông tin đăng nhập KPI – TH Sóc Trăng\nHọ tên: ${issuedInfo.name}\nEmail: ${issuedInfo.email}\nMật khẩu tạm: ${issuedInfo.pass}\n(Vui lòng đổi mật khẩu sau khi đăng nhập lần đầu.)`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCred(true);
      window.setTimeout(() => setCopiedCred(false), 2000);
    } catch {
      setCopiedCred(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {showAccountsTab && (
            <button
              type="button"
              onClick={() => setSubTab('users')}
              className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'users'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tài khoản & Phân quyền ({users.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('script')}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'script'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mã Apps Script đã sửa
          </button>
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setSubTab('logs')}
              className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                subTab === 'logs'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nhật ký ({logs.length})
            </button>
          )}
        </div>

        {canManageUsers && !connected && (
          <button
            type="button"
            onClick={onResetDemoData}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Khôi phục dữ liệu mẫu
          </button>
        )}
      </div>

      {/* USERS & PERMISSIONS */}
      {subTab === 'users' && showAccountsTab && (
        <div className="space-y-5">
          {!canManageUsers && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-xs font-medium text-blue-900">
              Bạn đang xem danh sách tài khoản và phân quyền ở chế độ chỉ đọc. Chỉ Quản trị viên (Admin) mới có quyền cấp mới, sửa quyền, khóa hoặc xóa tài khoản.
            </div>
          )}

          {canManageUsers && issuedInfo && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5">
              <div className="text-sm text-emerald-950">
                Đã cấp thông tin đăng nhập cho <strong>{issuedInfo.name}</strong> ·{' '}
                <span className="font-mono text-xs">{issuedInfo.email}</span> · Mật khẩu tạm:{' '}
                <strong className="font-mono">{issuedInfo.pass}</strong>
              </div>
              <button
                type="button"
                onClick={copyIssuedInfo}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300 bg-white px-3 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                {copiedCred ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCred ? 'Đã sao chép gửi GV' : 'Sao chép gửi GV'}
              </button>
            </div>
          )}

          {/* CARD 1: Cấp tài khoản & phân quyền giáo viên */}
          {canManageUsers && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-base font-semibold text-slate-900">
              Cấp tài khoản & phân quyền giáo viên
            </h3>

            <form onSubmit={handleAddUser} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-3">
                  Email
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => {
                      setNewEmail(e.target.value);
                      setUserError('');
                    }}
                    placeholder="ten.thsoctrang@cantho.edu.vn"
                    className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
                  Họ tên
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nguyễn Thị A"
                    className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
                  Vai trò
                  <select
                    value={newRole}
                    onChange={(e) => handleRoleSelectChange(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
                  Vị trí việc làm
                  <select
                    value={newKhung}
                    onChange={(e) => handleNewKhungChange(e.target.value as KhungCode)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900"
                  >
                    {Object.entries(KHUNG_LABELS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
                  Tổ / Nhóm
                  <select
                    value={newTeam}
                    onChange={(e) => setNewTeam(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal text-slate-900"
                  >
                    {TEAM_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
                  Mật khẩu tạm
                  <input
                    type="text"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-800">
                <label className="inline-flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={newPerms.canReview}
                    onChange={(e) =>
                      setNewPerms((p) => ({ ...p, canReview: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Quyền Xác nhận
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={newPerms.canApprove}
                    onChange={(e) =>
                      setNewPerms((p) => ({ ...p, canApprove: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Quyền Phê duyệt
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={newPerms.canManageUsers}
                    onChange={(e) =>
                      setNewPerms((p) => ({ ...p, canManageUsers: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  Quyền Admin
                </label>

                <button
                  type="submit"
                  className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  <UserPlus className="h-4 w-4" />
                  Lưu tài khoản
                </button>
                <span className="text-slate-500">
                  (Bỏ trống mật khẩu tạm hệ thống sẽ tự sinh ngẫu nhiên.)
                </span>
              </div>

              {userError && <p className="text-xs font-medium text-rose-700">{userError}</p>}
            </form>
          </section>
          )}

          {/* CARD 2: Tải lên / khởi tạo hàng loạt bằng email hoặc CSV / TXT */}
          {canManageUsers && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900">
                Tải lên / khởi tạo hàng loạt tài khoản giáo viên (Email / CSV / TXT)
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadSampleCsv}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải file mẫu CSV
                </button>
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{batchFileName ? batchFileName : 'Chọn tệp'}</span>
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={handleBatchFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <p className="mt-1.5 text-xs text-slate-500">
              Chỉ cần dán hoặc tải file danh sách <strong>email</strong> (mỗi dòng 1 email hoặc cách nhau bằng dấu phẩy), hệ thống tự lấy tên & sinh mật khẩu tạm; hoặc nhập đủ{' '}
              <code className="font-mono text-slate-700">Email, HoTen, VaiTro, ToNhom, Khung, MatKhau</code>{' '}
              (bắt buộc đuôi <code className="font-mono text-slate-700">.thsoctrang@cantho.edu.vn</code>).
            </p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
                Vai trò mặc định (khi chỉ up email)
                <select
                  value={batchDefaultRole}
                  onChange={(e) => {
                    const r = e.target.value;
                    setBatchDefaultRole(r);
                    setBatchDefaultKhung(getDefaultKhungForRole(r));
                  }}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal text-slate-900"
                >
                  {ROLE_OPTIONS.filter((r) => r !== 'ADMIN').map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
                Tổ / Nhóm mặc định
                <select
                  value={batchDefaultTeam}
                  onChange={(e) => setBatchDefaultTeam(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal text-slate-900"
                >
                  {TEAM_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
                Vị trí việc làm mặc định
                <select
                  value={batchDefaultKhung}
                  onChange={(e) => {
                    const k = e.target.value as KhungCode;
                    setBatchDefaultKhung(k);
                    const pos = SPECIFIC_POSITIONS.find((p) => p.position_id === k);
                    if (pos) setBatchDefaultRole(pos.position_name);
                  }}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-normal text-slate-900"
                >
                  {Object.entries(KHUNG_LABELS).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <textarea
              rows={4}
              value={batchText}
              onChange={(e) => {
                setBatchText(e.target.value);
                setBatchIssuedCsv([]);
                if (!e.target.value.trim()) setBatchFileName('');
              }}
              placeholder={
                'nguyenvana.thsoctrang@cantho.edu.vn\ntranthib.thsoctrang@cantho.edu.vn\nhoặc: nguyenvana.thsoctrang@cantho.edu.vn, Nguyễn Văn A, Giáo viên Tiểu học, Tổ chuyên môn khối 1, giao_vien_tieu_hoc, Kpi@2026'
              }
              className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />

            {batchPreview.length > 0 && (
              <div className="mt-3 max-h-52 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-1.5 font-medium">Dòng</th>
                      <th className="px-3 py-1.5 font-medium">Email</th>
                      <th className="px-3 py-1.5 font-medium">Họ tên</th>
                      <th className="px-3 py-1.5 font-medium">Vai trò · Tổ · Khung</th>
                      <th className="px-3 py-1.5 font-medium">Kiểm tra</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchPreview.map((r) => (
                      <tr key={`${r.index}-${r.email}`}>
                        <td className="px-3 py-1.5 tabular-nums text-slate-500">{r.index}</td>
                        <td className="px-3 py-1.5 font-mono text-slate-800">{r.email || '—'}</td>
                        <td className="px-3 py-1.5 text-slate-900">{r.name || '—'}</td>
                        <td className="px-3 py-1.5 text-slate-600">
                          {r.role} · {r.team} · {r.khung}
                        </td>
                        <td
                          className={`px-3 py-1.5 font-medium ${
                            r.status === 'valid'
                              ? 'text-emerald-700'
                              : r.status === 'duplicate'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {r.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleBatchImport}
                disabled={validPreviewCount === 0}
                className="h-9 whitespace-nowrap rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Khởi tạo {validPreviewCount > 0 ? `${validPreviewCount} ` : ''}tài khoản hợp lệ
              </button>
              {batchIssuedCsv.length > 0 && (
                <button
                  type="button"
                  onClick={downloadIssuedCsv}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải danh sách mật khẩu tạm (.csv)
                </button>
              )}
              {batchMsg && <span className="text-xs font-medium text-slate-700">{batchMsg}</span>}
            </div>
          </section>
          )}

          {/* CARD 3: Danh sách tài khoản */}
          <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-base font-semibold text-slate-900">
                Danh sách tài khoản ({users.length})
              </h3>
              <button
                type="button"
                onClick={() => onRefreshUsers?.()}
                disabled={Boolean(isSyncing)}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <RotateCcw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? 'Đang tải...' : 'Tải lại'}
              </button>
            </div>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-4 py-2.5 font-medium">Tài khoản</th>
                  <th className="px-4 py-2.5 font-medium">Vai trò / Tổ / Khung</th>
                  <th className="px-4 py-2.5 font-medium">Quyền được cấp</th>
                  <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                  {canManageUsers && (
                    <th className="px-4 py-2.5 text-right font-medium">Thao tác</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.Email.toLowerCase() === currentUser.Email.toLowerCase();
                  const isPrimaryAdmin = isPrimaryAdminEmail(u.Email);
                  return (
                    <tr key={u.Email} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {u.HoTen}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-blue-700">
                              (bạn)
                            </span>
                          )}
                          {isPrimaryAdmin && (
                            <span className="ml-1.5 text-xs font-normal text-slate-500">
                              · Admin gốc
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{u.Email}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div className="font-medium">{u.VaiTro}</div>
                        <div className="text-slate-500">
                          {u.ToNhom} · {getPositionLabel(u.Khung, u.VaiTro)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {summarizePermissions(u)}
                        {u.MustChangePassword && (
                          <div className="mt-0.5 text-[11px] text-amber-700">
                            Chờ đổi mật khẩu lần đầu
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            u.TrangThai === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-400'
                          }
                        >
                          {u.TrangThai === 'ACTIVE' ? 'Hoạt động' : 'Tạm khóa'}
                        </span>
                      </td>
                      {canManageUsers && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Sửa quyền"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Phân quyền
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetPasswordModal(u)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Đặt lại mật khẩu"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Đặt lại MK
                          </button>
                          {!isSelf && !isPrimaryAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => onToggleUserStatus(u.Email)}
                                className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {u.TrangThai === 'ACTIVE' ? 'Khóa' : 'Mở'}
                              </button>
                              {confirmDeleteEmail === u.Email ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteUser(u.Email);
                                    setConfirmDeleteEmail(null);
                                  }}
                                  className="h-7 rounded-md bg-rose-600 px-2 text-xs font-medium text-white hover:bg-rose-700"
                                >
                                  Xóa thật
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEmail(u.Email)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-700"
                                  aria-label="Xóa tài khoản"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* APPS SCRIPT TAB */}
      {subTab === 'script' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-semibold text-slate-900">
              Tổng hợp lỗi đã sửa & tính năng phân quyền đã bổ sung
            </h2>
            <div className="mt-4 divide-y divide-slate-100">
              {APPS_SCRIPT_BUGS.map((bug, idx) => (
                <div key={bug.title} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-slate-900">
                    <span className="font-mono text-xs text-blue-700">0{idx + 1}.</span>
                    <span>{bug.title}</span>
                    <span className="text-xs font-normal text-slate-500">
                      ({bug.file} · dòng {bug.lines})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{bug.impact}</p>
                  <p className="mt-0.5 text-xs font-medium text-emerald-700">Cách sửa: {bug.fix}</p>
                </div>
              ))}
              <div className="py-3 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-slate-900">
                  <span className="font-mono text-xs text-blue-700">06.</span>
                  <span>Đăng nhập riêng từng giáo viên & phân quyền chi tiết từ Admin</span>
                  <span className="text-xs font-normal text-slate-500">
                    (Code.gs & Index.html)
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Khắc phục triệt để tình trạng Google Apps Script không nhận diện được email tài khoản Gmail cá nhân và cho phép Admin cấp/sửa/khóa tài khoản trực tiếp trên giao diện web.
                </p>
                <p className="mt-0.5 text-xs font-medium text-emerald-700">
                  Bổ sung: loginUser / logoutUser / changeOwnPassword / adminSaveUser / adminResetPassword / adminListUsers dùng SHA-256 + salt và token phiên CacheService 6 giờ.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                {SCRIPT_FILES.map((f) => (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => setSelectedFile(f)}
                    className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      selectedFile.name === f.name
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  disabled={!currentCode}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {copiedFile === selectedFile.name ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Sao chép mã
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCode}
                  disabled={!currentCode}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải {selectedFile.name}
                </button>
              </div>
            </div>

            <div className="p-4">
              {loadingFile && !currentCode ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  Đang tải nội dung {selectedFile.name}...
                </div>
              ) : (
                <pre className="max-h-[460px] overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                  <code>{currentCode}</code>
                </pre>
              )}
              <p className="mt-3 text-xs text-slate-600">
                <strong>Triển khai tách giao diện (GitHub Pages + Apps Script API):</strong> Dán{' '}
                <code className="font-mono text-slate-900">Code.gs</code> và{' '}
                <code className="font-mono text-slate-900">appsscript.json</code> vào Apps Script,
                chạy <code className="font-mono text-slate-900">setupKpiSchool()</code> 1 lần, rồi{' '}
                <strong>Deploy → Web app</strong> (Execute as: <em>Me</em>, Who has access:{' '}
                <em>Anyone</em>). Sao chép đường dẫn <code className="font-mono text-slate-900">/exec</code>{' '}
                đặt vào GitHub repo tại{' '}
                <strong>Settings → Secrets and variables → Actions → Variables → GAS_API_URL</strong>,
                sau đó bật <strong>Settings → Pages → Source: GitHub Actions</strong>. Từ lúc đó mỗi lần{' '}
                <code className="font-mono text-slate-900">git push</code> giao diện React sẽ tự cập nhật sau 30–60 giây.
              </p>
            </div>
          </section>
        </div>
      )}

      {/* LOGS TAB */}
      {subTab === 'logs' && canManageUsers && (
        <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-medium">Thời gian</th>
                <th className="px-4 py-2.5 font-medium">Người thực hiện</th>
                <th className="px-4 py-2.5 font-medium">Hành động</th>
                <th className="px-4 py-2.5 font-medium">Kỳ</th>
                <th className="px-4 py-2.5 font-medium">Nội dung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Chưa có nhật ký hoạt động nào.
                  </td>
                </tr>
              ) : (
                [...logs].reverse().map((l, idx) => (
                  <tr key={`${l.Timestamp}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {l.Timestamp}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{l.Email}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                      {l.HanhDong}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-slate-600 whitespace-nowrap">
                      {l.MaKy || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{l.NoiDung}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* EDIT PERMISSIONS MODAL */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Phân quyền tài khoản</h3>
                <p className="font-mono text-xs text-slate-500">{editingUser.Email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-600">Chọn nhanh vai trò phân quyền</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { role: 'Giáo viên Tiểu học', label: 'Giáo viên Tiểu học' },
                    { role: 'Phó Hiệu trưởng (Nhóm B)', label: 'Phó Hiệu trưởng' },
                    { role: 'Hiệu trưởng (Nhóm A)', label: 'Hiệu trưởng' },
                  ].map((preset) => {
                    const active = editRole.toUpperCase() === preset.role.toUpperCase();
                    return (
                      <button
                        key={preset.role}
                        type="button"
                        onClick={() => applyEditRolePreset(preset.role)}
                        className={`h-8 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-slate-600">
                  Họ và tên
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-600">
                  Tổ / Nhóm
                  <select
                    value={editTeam}
                    onChange={(e) => setEditTeam(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                  >
                    {editTeam && !TEAM_OPTIONS.includes(editTeam) && (
                      <option value={editTeam}>{editTeam}</option>
                    )}
                    {TEAM_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-600">
                  Vai trò (theo vị trí việc làm)
                  <select
                    value={editRole}
                    onChange={(e) => applyEditRolePreset(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                  >
                    {editRole && !ROLE_OPTIONS.includes(editRole) && (
                      <option value={editRole}>{editRole} (cũ)</option>
                    )}
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-600">
                  Vị trí việc làm
                  <select
                    value={editKhung}
                    onChange={(e) => {
                      const k = e.target.value as KhungCode;
                      setEditKhung(k);
                      const pos = SPECIFIC_POSITIONS.find((p) => p.position_id === k);
                      if (pos && editRole !== 'ADMIN') {
                        setEditRole(pos.position_name);
                      }
                    }}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900"
                  >
                    {Object.entries(KHUNG_LABELS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                <div className="font-semibold text-slate-700">Quyền truy cập chức năng</div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editPerms.canReview}
                    disabled={isPrimaryAdminEmail(editingUser.Email)}
                    onChange={(e) => setEditPerms((p) => ({ ...p, canReview: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                  />
                  Xác nhận phiếu thành viên (Tổ trưởng / PHT)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editPerms.canApprove}
                    disabled={isPrimaryAdminEmail(editingUser.Email)}
                    onChange={(e) => setEditPerms((p) => ({ ...p, canApprove: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                  />
                  Phê duyệt toàn trường (Hiệu trưởng)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editPerms.canManageUsers}
                    disabled={
                      editingUser.Email.toLowerCase() === currentUser.Email.toLowerCase() ||
                      isPrimaryAdminEmail(editingUser.Email)
                    }
                    onChange={(e) =>
                      setEditPerms((p) => ({ ...p, canManageUsers: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                  />
                  Quản trị tài khoản & phân quyền (Admin)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800"
                >
                  Lưu phân quyền
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Đặt lại mật khẩu</h3>
                <p className="text-xs text-slate-500">
                  {resetTarget.HoTen} · {resetTarget.Email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmResetPassword} className="mt-4 space-y-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                Mật khẩu tạm mới (tối thiểu 6 ký tự)
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={resetPassValue}
                    onChange={(e) => setResetPassValue(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setResetPassValue(generateTempPassword())}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Tạo mới
                  </button>
                </div>
              </label>
              <p className="text-xs text-slate-500">
                Người dùng sẽ được yêu cầu đổi sang mật khẩu riêng ở lần đăng nhập kế tiếp.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800"
                >
                  Cấp mật khẩu mới
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
