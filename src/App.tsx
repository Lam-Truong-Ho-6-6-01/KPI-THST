import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ClipboardCheck,
  FileCheck2,
  FileText,
  KeyRound,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { COMMON_CRITERIA, ORG_INFO, getPositionGroup } from './data/kpiData';
import {
  DEMO_DEFAULT_PASSWORD,
  canAccessAccountPermissionsPage,
  canManagePeriods,
  createCredentialPair,
  getSessionEmail,
  resolvePermissions,
  setSessionEmail,
} from './lib/auth';
import {
  gasCall,
  gasSyncAll,
  getGasToken,
  isGasConnected,
  setGasToken,
} from './lib/gasClient';
import { formatNow, isValidSchoolEmail, loadStore, resetStore, saveStore } from './lib/kpiEngine';
import type {
  KpiPeriod,
  KpiStore,
  KpiUser,
  PositionId,
  ScoreRecord,
  SubmissionRecord,
  SubmissionStatus,
} from './types/kpi';
import { LoginView } from './components/LoginView';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { SelfEvaluationView } from './components/SelfEvaluationView';
import { ReviewApproveView } from './components/ReviewApproveView';
import { PL3Modal } from './components/PL3Modal';
import { AdminAndAppsScriptView } from './components/AdminAndAppsScriptView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ManagePeriodsModal } from './components/ManagePeriodsModal';

type TabKey = 'self' | 'review' | 'approve' | 'admin';

export default function App() {
  const connected = isGasConnected();
  const [store, setStore] = useState<KpiStore>(() =>
    connected ? { users: [], periods: [], submissions: [], scores: [], logs: [] } : loadStore()
  );
  const [authReady, setAuthReady] = useState(false);
  const [gasUser, setGasUser] = useState<KpiUser | null>(null);
  const [gasToken, setGasTokenState] = useState<string>(() => (connected ? getGasToken() : ''));
  const [apiError, setApiError] = useState<string>('');
  const [apiBusy, setApiBusy] = useState<boolean>(false);
  const mutationInFlightRef = useRef<boolean>(false);
  const [sessionEmail, setSessionEmailState] = useState<string | null>(() =>
    connected ? null : getSessionEmail()
  );
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    if (connected) return '2026-Q4';
    const initial = loadStore();
    return initial.periods[0]?.MaKy || '2026-Q4';
  });
  const [tab, setTab] = useState<TabKey>('self');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pl3Target, setPl3Target] = useState<{ email: string; period: string } | null>(null);
  const [showChangePass, setShowChangePass] = useState(false);
  const [showManagePeriods, setShowManagePeriods] = useState(false);

  const syncFromGas = async (periodCode?: string, tokenOverride?: string) => {
    const activeToken = tokenOverride !== undefined ? tokenOverride : gasToken || getGasToken();
    if (!connected || !activeToken) return false;
    setApiBusy(true);
    try {
      const res = await gasSyncAll(periodCode || selectedPeriod, activeToken);
      if (!res.ok || !res.store || !res.user) {
        if (res.needLogin) {
          setGasToken(null);
          setGasTokenState('');
          setGasUser(null);
          setSessionEmailState(null);
          setStore({ users: [], periods: [], submissions: [], scores: [], logs: [] });
        } else if (res.message) {
          setApiError(res.message);
        }
        return false;
      }
      setApiError('');
      setGasUser(res.user);
      setSessionEmailState(res.user.Email);
      setStore(res.store);
      if (
        res.store.periods.length > 0 &&
        !res.store.periods.some((p) => String(p.MaKy) === String(periodCode || selectedPeriod))
      ) {
        setSelectedPeriod(res.selectedPeriod || res.store.periods[0].MaKy);
      }
      return true;
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Không thể đồng bộ dữ liệu Google Sheets.');
      return false;
    } finally {
      setApiBusy(false);
    }
  };

  // Boot: in connected mode verify stored Apps Script session token; in demo mode initialize local credentials.
  useEffect(() => {
    let cancelled = false;
    if (connected) {
      const initGas = async () => {
        const storedToken = getGasToken();
        if (storedToken) {
          await syncFromGas(undefined, storedToken);
        }
        if (!cancelled) setAuthReady(true);
      };
      initGas();
      return () => {
        cancelled = true;
      };
    }

    const ADMIN_REISSUE_KEY = 'kpi_admin_reissued_v3';
    const PRIMARY_ADMINS = ['zztruongzz55@gmail.com', 'hieutranlam1502@gmail.com'];
    const ensureCredentials = async () => {
      const needAdminReissue = (() => {
        try {
          return localStorage.getItem(ADMIN_REISSUE_KEY) !== '1';
        } catch {
          return false;
        }
      })();
      const missing = store.users.some((u) => !u.MatKhauHash || !u.Salt);
      const missingPrimary = PRIMARY_ADMINS.some(
        (em) => !store.users.some((u) => u.Email.toLowerCase() === em)
      );
      if (!missing && !needAdminReissue && !missingPrimary) {
        if (!cancelled) setAuthReady(true);
        return;
      }

      const presentSet = new Set<string>();
      const nextUsers = await Promise.all(
        store.users.map(async (u) => {
          const em = u.Email.toLowerCase();
          const isPrimary = PRIMARY_ADMINS.includes(em);
          if (isPrimary) presentSet.add(em);
          if (u.MatKhauHash && u.Salt) {
            if (!isPrimary || !needAdminReissue) return u;
            return {
              ...u,
              VaiTro: 'ADMIN',
              TrangThai: 'ACTIVE' as const,
              Permissions: { canReview: true, canApprove: true, canManageUsers: true },
            };
          }
          const { Salt, MatKhauHash } = await createCredentialPair(DEMO_DEFAULT_PASSWORD);
          const d = resolvePermissions(u);
          return {
            ...u,
            VaiTro: isPrimary ? 'ADMIN' : u.VaiTro,
            TrangThai: isPrimary ? ('ACTIVE' as const) : u.TrangThai,
            Salt,
            MatKhauHash,
            MustChangePassword: false,
            Permissions: isPrimary
              ? { canReview: true, canApprove: true, canManageUsers: true }
              : u.Permissions || {
                  canReview: d.canReview,
                  canApprove: d.canApprove,
                  canManageUsers: d.canManageUsers,
                },
          };
        })
      );

      for (const adminEmail of PRIMARY_ADMINS) {
        if (!presentSet.has(adminEmail)) {
          const { Salt, MatKhauHash } = await createCredentialPair(DEMO_DEFAULT_PASSWORD);
          nextUsers.unshift({
            Email: adminEmail,
            HoTen:
              adminEmail === 'zztruongzz55@gmail.com'
                ? 'Quản trị hệ thống'
                : 'Quản trị hệ thống (Đồng quản trị)',
            VaiTro: 'ADMIN',
            ToNhom: adminEmail === 'zztruongzz55@gmail.com' ? 'Tổ chuyên môn khối 4' : 'Ban quản trị',
            Khung: 'C',
            TrangThai: 'ACTIVE',
            Salt,
            MatKhauHash,
            MustChangePassword: false,
            Permissions: { canReview: true, canApprove: true, canManageUsers: true },
          });
        }
      }

      if (!cancelled) {
        if (needAdminReissue) {
          try {
            localStorage.setItem(ADMIN_REISSUE_KEY, '1');
          } catch {
            // ignore storage errors
          }
        }
        setStore((prev) => ({ ...prev, users: nextUsers }));
        setAuthReady(true);
      }
    };
    ensureCredentials();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!connected) saveStore(store);
  }, [connected, store]);

  const currentUser = useMemo(() => {
    if (connected) return gasUser;
    if (!sessionEmail) return null;
    if (!isValidSchoolEmail(sessionEmail)) return null;
    const found = store.users.find(
      (u) => u.Email.toLowerCase() === sessionEmail.toLowerCase() && u.TrangThai === 'ACTIVE'
    );
    return found || null;
  }, [connected, gasUser, store.users, sessionEmail]);

  const roleFlags = useMemo(() => resolvePermissions(currentUser), [currentUser]);
  const canManagePeriodsFlag = useMemo(() => canManagePeriods(currentUser), [currentUser]);
  const canAccessAdminPage = useMemo(
    () => canAccessAccountPermissionsPage(currentUser),
    [currentUser]
  );

  useEffect(() => {
    if (tab === 'review' && !roleFlags.canReview) setTab('self');
    if (tab === 'approve' && !roleFlags.canApprove) setTab('self');
    if (tab === 'admin' && !canAccessAdminPage) setTab('self');
  }, [tab, roleFlags.canReview, roleFlags.canApprove, canAccessAdminPage]);

  const appendLog = (prev: KpiStore, action: string, period: string, content: string) => [
    ...prev.logs,
    {
      Timestamp: formatNow(),
      Email: currentUser?.Email || 'system',
      HanhDong: action,
      MaKy: period,
      NoiDung: content,
    },
  ];

  const handleLoginSuccess = (user: KpiUser, token?: string) => {
    setApiError('');
    if (connected && token) {
      setGasToken(token);
      setGasTokenState(token);
      setGasUser(user);
      setSessionEmailState(user.Email);
      setTab('self');
      void syncFromGas(selectedPeriod, token);
      return;
    }

    setSessionEmail(user.Email);
    setSessionEmailState(user.Email);
    setTab('self');
    setStore((prev) => ({
      ...prev,
      logs: [
        ...prev.logs,
        {
          Timestamp: formatNow(),
          Email: user.Email,
          HanhDong: 'LOGIN',
          MaKy: '',
          NoiDung: `Đăng nhập hệ thống (${user.VaiTro})`,
        },
      ],
    }));
  };

  const handleLogout = () => {
    const em = currentUser?.Email;
    if (connected) {
      const oldToken = gasToken || getGasToken();
      if (oldToken) {
        void gasCall('logoutUser', {}, oldToken).catch(() => {});
      }
      setGasToken(null);
      setGasTokenState('');
      setGasUser(null);
      setSessionEmailState(null);
      setStore({ users: [], periods: [], submissions: [], scores: [], logs: [] });
      setApiError('');
      setMobileMenuOpen(false);
      setShowChangePass(false);
      return;
    }

    setSessionEmail(null);
    setSessionEmailState(null);
    setMobileMenuOpen(false);
    setShowChangePass(false);
    if (em) {
      setStore((prev) => ({
        ...prev,
        logs: [
          ...prev.logs,
          {
            Timestamp: formatNow(),
            Email: em,
            HanhDong: 'LOGOUT',
            MaKy: '',
            NoiDung: 'Đăng xuất hệ thống',
          },
        ],
      }));
    }
  };

  const handlePasswordChanged = (email: string, Salt: string, MatKhauHash: string) => {
    if (connected) {
      setGasUser((prev) => (prev ? { ...prev, MustChangePassword: false } : prev));
      void syncFromGas();
      return;
    }
    const em = email.toLowerCase();
    setStore((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.Email.toLowerCase() === em
          ? { ...u, Salt, MatKhauHash, MustChangePassword: false }
          : u
      ),
      logs: appendLog(prev, 'CHANGE_PASSWORD', '', `Đổi mật khẩu tài khoản ${em}`),
    }));
  };

  const runGasMutation = async (action: string, body: Record<string, unknown>): Promise<boolean> => {
    if (mutationInFlightRef.current) return false;
    mutationInFlightRef.current = true;
    setApiBusy(true);
    setApiError('');
    try {
      const res = await gasCall<{ ok: boolean; message?: string }>(action, body, gasToken);
      if (!res || !res.ok) {
        setApiError(res?.message || 'Thao tác trên Google Sheets chưa thành công.');
        return false;
      }
      await syncFromGas();
      return true;
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Lỗi kết nối Google Sheets.');
      return false;
    } finally {
      mutationInFlightRef.current = false;
      setApiBusy(false);
    }
  };

  const handleSaveEvaluation = (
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
      positionId: PositionId;
    }
  ) => {
    if (!currentUser) return;
    if (connected) {
      const commonMax = new Map(COMMON_CRITERIA.map((c) => [c.MaTieuChi, c.DiemToiDa]));
      const posGroup = getPositionGroup(payload.positionId, currentUser.VaiTro);
      const teamLeadDef = posGroup.items.find((t) => t.is_team_lead_bonus);
      const hasTeamLeadSelected = teamLeadDef
        ? payload.scoreRecords.some(
            (r) => r.Phan === 'II' && r.MaTieuChi === teamLeadDef.code && r.CoPhatSinh
          )
        : false;
      const targetMaxII =
        teamLeadDef && !hasTeamLeadSelected
          ? Math.max(0, 70 - teamLeadDef.max_score)
          : 70;
      const taskMax = new Map(posGroup.items.map((t) => [t.code, t.max_score]));
      const taskReqEv = new Map(
        posGroup.items.map((t) => [t.code, t.require_evidence !== false])
      );
      const items = payload.scoreRecords.map((r) => {
        const baseMax =
          r.Phan === 'I'
            ? commonMax.get(r.MaTieuChi) || 0
            : taskMax.get(r.MaTieuChi) || 0;
        return {
          section: r.Phan,
          code: r.MaTieuChi,
          maxPoints: baseMax,
          active: r.Phan === 'I' ? true : r.CoPhatSinh,
          isTeamLeadBonus: Boolean(
            r.Phan === 'II' && teamLeadDef && r.MaTieuChi === teamLeadDef.code
          ),
          requireEvidence:
            r.Phan === 'I' ? false : taskReqEv.get(r.MaTieuChi) !== false,
          assigned: r.SoDuocGiao || 0,
          completed: r.SoHoanThanh || 0,
          coefficient: r.HeSoChot || r.HeSoCoBan,
          evidence: r.MinhChung,
          bonusType: '',
          earlyDays: 0,
          bonusEvidence: '',
          bonusDesc: '',
          note: r.GhiChu,
        };
      });
      const action = targetStatus === 'Chờ xác nhận' ? 'submitEvaluation' : 'saveDraft';
      void runGasMutation(action, {
        payload: {
          expectedEmail: currentUser.Email.toLowerCase(),
          period: payload.period,
          workDays: payload.workDays,
          totalWorkDays: payload.totalWorkDays,
          selfComment: payload.selfComment,
          positionId: payload.positionId,
          targetMaxII,
          items,
        },
      });
      return;
    }

    const em = currentUser.Email.toLowerCase();
    const now = formatNow();
    setStore((prev) => {
      const nextUsers = prev.users.map((u) =>
        u.Email.toLowerCase() === em ? { ...u, Khung: payload.positionId } : u
      );
      const existing = prev.submissions.find(
        (s) => s.Email.toLowerCase() === em && String(s.MaKy) === String(payload.period)
      );
      const nextSub: SubmissionRecord = {
        Email: em,
        MaKy: payload.period,
        TrangThai: targetStatus,
        NgayCong: payload.workDays,
        NgayLamViec: payload.totalWorkDays,
        TuNhanXet: payload.selfComment.trim(),
        DiemPhanI: payload.sumI,
        DiemPhanII: payload.sumII,
        TongDiem: payload.total,
        XepLoai: payload.grade,
        LyDoTraLai: '',
        UpdatedAt: now,
        NguoiXacNhan: '',
        NhanXetXN: '',
        NgayXacNhan: '',
        NguoiPheDuyet: '',
        NgayPheDuyet: '',
        PhanIV_GiaiTrinh: existing?.PhanIV_GiaiTrinh || '',
        PhanIV_KienNghi: existing?.PhanIV_KienNghi || '',
      };

      const filteredSubs = prev.submissions.filter(
        (s) => !(s.Email.toLowerCase() === em && String(s.MaKy) === String(payload.period))
      );
      const filteredScores = prev.scores.filter(
        (r) => !(r.Email.toLowerCase() === em && String(r.MaKy) === String(payload.period))
      );

      return {
        ...prev,
        users: nextUsers,
        submissions: [...filteredSubs, nextSub],
        scores: [...filteredScores, ...payload.scoreRecords],
        logs: appendLog(
          prev,
          targetStatus === 'Chờ xác nhận' ? 'SUBMIT' : 'SAVE_DRAFT',
          payload.period,
          `Trạng thái: ${targetStatus} | Tổng: ${payload.total} | Xếp loại: ${payload.grade}`
        ),
      };
    });
  };

  const handleWithdraw = (period: string) => {
    if (!currentUser) return;
    if (connected) {
      void runGasMutation('withdrawSubmission', {
        payload: {
          expectedEmail: currentUser.Email.toLowerCase(),
          period,
        },
      });
      return;
    }
    const em = currentUser.Email.toLowerCase();
    const now = formatNow();
    setStore((prev) => ({
      ...prev,
      submissions: prev.submissions.map((s) =>
        s.Email.toLowerCase() === em && String(s.MaKy) === String(period)
          ? { ...s, TrangThai: 'Nháp', UpdatedAt: now }
          : s
      ),
      logs: appendLog(prev, 'WITHDRAW', period, 'Rút lại phiếu để sửa'),
    }));
  };

  const handleReviewAction = (
    targetEmail: string,
    period: string,
    action: 'confirm' | 'return',
    comment: string
  ) => {
    if (!currentUser || !roleFlags.canReview) return;
    if (connected) {
      void runGasMutation('reviewAction', {
        payload: { targetEmail, period, action, comment },
      });
      return;
    }
    const tEm = targetEmail.toLowerCase();
    const now = formatNow();
    setStore((prev) => ({
      ...prev,
      submissions: prev.submissions.map((s) => {
        if (s.Email.toLowerCase() !== tEm || String(s.MaKy) !== String(period)) return s;
        if (action === 'confirm') {
          return {
            ...s,
            TrangThai: 'Chờ phê duyệt',
            LyDoTraLai: '',
            UpdatedAt: now,
            NguoiXacNhan: currentUser.HoTen,
            NhanXetXN: comment,
            NgayXacNhan: now,
          };
        }
        return {
          ...s,
          TrangThai: 'Trả lại',
          LyDoTraLai: comment,
          UpdatedAt: now,
          NguoiXacNhan: currentUser.HoTen,
          NhanXetXN: comment,
          NgayXacNhan: now,
        };
      }),
      logs: appendLog(
        prev,
        action === 'confirm' ? 'CONFIRM' : 'RETURN',
        period,
        `${action === 'confirm' ? 'Xác nhận' : 'Trả lại'} phiếu của ${tEm}${
          comment ? ` | ${comment}` : ''
        }`
      ),
    }));
  };

  const handleApproveAction = (
    targetEmail: string,
    period: string,
    action: 'approve' | 'unapprove' | 'return',
    comment: string
  ) => {
    if (!currentUser || !roleFlags.canApprove) return;
    if (connected) {
      void runGasMutation('approveAction', {
        payload: { targetEmail, period, action, comment },
      });
      return;
    }
    const tEm = targetEmail.toLowerCase();
    const now = formatNow();
    setStore((prev) => ({
      ...prev,
      submissions: prev.submissions.map((s) => {
        if (s.Email.toLowerCase() !== tEm || String(s.MaKy) !== String(period)) return s;
        if (action === 'approve') {
          return {
            ...s,
            TrangThai: 'Đã phê duyệt',
            UpdatedAt: now,
            NguoiPheDuyet: currentUser.HoTen,
            NgayPheDuyet: now,
          };
        }
        if (action === 'unapprove') {
          return {
            ...s,
            TrangThai: 'Chờ phê duyệt',
            UpdatedAt: now,
            NguoiPheDuyet: '',
            NgayPheDuyet: '',
          };
        }
        return {
          ...s,
          TrangThai: 'Trả lại',
          LyDoTraLai: comment,
          UpdatedAt: now,
        };
      }),
      logs: appendLog(
        prev,
        action.toUpperCase(),
        period,
        `Thao tác ${action} phiếu của ${tEm}${comment ? ` | ${comment}` : ''}`
      ),
    }));
  };

  const handleApproveAll = (period: string): number => {
    if (!currentUser || !roleFlags.canApprove) return 0;
    const eligible = store.submissions.filter(
      (s) =>
        String(s.MaKy) === String(period) &&
        s.TrangThai === 'Chờ phê duyệt' &&
        (roleFlags.isAdmin || s.Email.toLowerCase() !== currentUser.Email.toLowerCase())
    ).length;
    if (connected) {
      if (eligible > 0) {
        void runGasMutation('approveAction', {
          payload: { period, action: 'approve_all' },
        });
      }
      return eligible;
    }
    const now = formatNow();
    let count = 0;
    const nextSubs = store.submissions.map((s) => {
      if (String(s.MaKy) === String(period) && s.TrangThai === 'Chờ phê duyệt') {
        if (s.Email.toLowerCase() === currentUser.Email.toLowerCase() && !roleFlags.isAdmin) {
          return s;
        }
        count++;
        return {
          ...s,
          TrangThai: 'Đã phê duyệt' as const,
          UpdatedAt: now,
          NguoiPheDuyet: currentUser.HoTen,
          NgayPheDuyet: now,
        };
      }
      return s;
    });
    if (count > 0) {
      setStore((prev) => ({
        ...prev,
        submissions: nextSubs,
        logs: appendLog(prev, 'APPROVE_ALL', period, `Phê duyệt hàng loạt ${count} phiếu`),
      }));
    }
    return count;
  };

  const handleDeleteSubmission = (targetEmail: string, period: string) => {
    if (!currentUser || !(roleFlags.isAdmin || roleFlags.canManageUsers)) return;
    const tEm = targetEmail.toLowerCase();
    if (connected) {
      void runGasMutation('adminDeleteSubmission', {
        targetEmail: tEm,
        period,
      });
      return;
    }
    setStore((prev) => ({
      ...prev,
      submissions: prev.submissions.filter(
        (s) => !(s.Email.toLowerCase() === tEm && String(s.MaKy) === String(period))
      ),
      scores: prev.scores.filter(
        (r) => !(r.Email.toLowerCase() === tEm && String(r.MaKy) === String(period))
      ),
      logs: appendLog(
        prev,
        'ADMIN_DELETE_SUBMISSION',
        period,
        `Xóa phiếu đánh giá của ${tEm}`
      ),
    }));
  };

  const handleSavePartIV = (
    email: string,
    periodCode: string,
    giaiTrinh: string,
    kienNghi: string
  ) => {
    if (connected) {
      void runGasMutation('savePartIV', {
        payload: {
          expectedEmail: currentUser?.Email.toLowerCase() || '',
          targetEmail: email,
          period: periodCode,
          giaiTrinh,
          kienNghi,
        },
      });
      return;
    }
    const em = email.toLowerCase();
    const now = formatNow();
    setStore((prev) => ({
      ...prev,
      submissions: prev.submissions.map((s) =>
        s.Email.toLowerCase() === em && String(s.MaKy) === String(periodCode)
          ? {
              ...s,
              PhanIV_GiaiTrinh: giaiTrinh,
              PhanIV_KienNghi: kienNghi,
              UpdatedAt: now,
            }
          : s
      ),
      logs: appendLog(prev, 'SAVE_PART_IV', periodCode, `Lưu Phần IV cho ${em}`),
    }));
  };

  const handleAddUser = (user: KpiUser, plainPassword?: string) => {
    if (!roleFlags.canManageUsers) return;
    if (connected) {
      void runGasMutation('adminSaveUser', {
        userData: {
          Email: user.Email,
          HoTen: user.HoTen,
          VaiTro: user.VaiTro,
          ToNhom: user.ToNhom,
          Khung: user.Khung,
          TrangThai: user.TrangThai,
          Password: plainPassword || '',
          QuyenXacNhan: Boolean(user.Permissions?.canReview),
          QuyenPheDuyet: Boolean(user.Permissions?.canApprove),
          QuyenAdmin: Boolean(user.Permissions?.canManageUsers),
        },
      });
      return;
    }
    setStore((prev) => ({
      ...prev,
      users: [...prev.users, user],
      logs: appendLog(prev, 'ADD_USER', '', `Cấp tài khoản ${user.Email} (${user.VaiTro})`),
    }));
  };

  const handleAddUsersBatch = (newUsers: KpiUser[], plainPasswords?: Record<string, string>) => {
    if (!roleFlags.canManageUsers) return;
    if (connected) {
      const rows = newUsers.map((u) => ({
        Email: u.Email,
        HoTen: u.HoTen,
        VaiTro: u.VaiTro,
        ToNhom: u.ToNhom,
        Khung: u.Khung,
        Password: plainPasswords?.[u.Email] || '',
      }));
      void runGasMutation('adminBatchCreateUsers', { rows });
      return;
    }
    setStore((prev) => ({
      ...prev,
      users: [...prev.users, ...newUsers],
      logs: appendLog(
        prev,
        'BATCH_ADD_USERS',
        '',
        `Cấp hàng loạt ${newUsers.length} tài khoản giáo viên`
      ),
    }));
  };

  const isPrimaryAdminEmail = (email: string) =>
    ['zztruongzz55@gmail.com', 'hieutranlam1502@gmail.com'].includes(email.toLowerCase());

  const handleUpdateUser = (email: string, patch: Partial<KpiUser>) => {
    if (!roleFlags.canManageUsers) return;
    const em = email.toLowerCase();
    const isPrimary = isPrimaryAdminEmail(em);
    if (connected) {
      const cur = store.users.find((u) => u.Email.toLowerCase() === em);
      if (!cur) return;
      const merged = { ...cur, ...patch };
      const perms = isPrimary
        ? { canReview: true, canApprove: true, canManageUsers: true }
        : merged.Permissions || resolvePermissions(merged);
      void runGasMutation('adminSaveUser', {
        userData: {
          Email: em,
          HoTen: merged.HoTen,
          VaiTro: merged.VaiTro,
          ToNhom: merged.ToNhom,
          Khung: merged.Khung,
          TrangThai: isPrimary ? 'ACTIVE' : merged.TrangThai,
          QuyenXacNhan: Boolean(perms.canReview),
          QuyenPheDuyet: Boolean(perms.canApprove),
          QuyenAdmin: Boolean(perms.canManageUsers),
        },
      });
      return;
    }
    setStore((prev) => ({
      ...prev,
      users: prev.users.map((u) => {
        if (u.Email.toLowerCase() !== em) return u;
        const merged = { ...u, ...patch };
        if (isPrimary) {
          merged.TrangThai = 'ACTIVE';
          merged.Permissions = {
            canReview: true,
            canApprove: true,
            canManageUsers: true,
          };
        }
        return merged;
      }),
      logs: appendLog(prev, 'UPDATE_USER', '', `Cập nhật tài khoản/phân quyền ${em}`),
    }));
  };

  const handleResetPassword = (email: string, plainPassword: string) => {
    if (!roleFlags.canManageUsers || !connected) return;
    void runGasMutation('adminResetPassword', {
      targetEmail: email.toLowerCase(),
      newPassword: plainPassword,
    });
  };

  const handleDeleteUser = (email: string) => {
    if (!roleFlags.canManageUsers || !currentUser) return;
    const em = email.toLowerCase();
    if (em === currentUser.Email.toLowerCase() || isPrimaryAdminEmail(em)) return;
    if (connected) {
      void runGasMutation('adminDeleteUser', { targetEmail: em });
      return;
    }
    setStore((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.Email.toLowerCase() !== em),
      logs: appendLog(prev, 'DELETE_USER', '', `Xóa tài khoản ${em}`),
    }));
  };

  const handleToggleUserStatus = (email: string) => {
    if (!roleFlags.canManageUsers || !currentUser) return;
    const em = email.toLowerCase();
    if (em === currentUser.Email.toLowerCase() || isPrimaryAdminEmail(em)) return;
    if (connected) {
      void runGasMutation('adminToggleUserStatus', { targetEmail: em });
      return;
    }
    setStore((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.Email.toLowerCase() === em
          ? { ...u, TrangThai: u.TrangThai === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }
          : u
      ),
      logs: appendLog(prev, 'TOGGLE_USER', '', `Đổi trạng thái tài khoản ${em}`),
    }));
  };

  const handleAddPeriod = (period: KpiPeriod) => {
    if (!canManagePeriodsFlag) return;
    if (connected) {
      setApiBusy(true);
      setApiError('');
      void gasCall<{ ok: boolean; message?: string }>(
        'savePeriod',
        { periodData: period },
        gasToken
      )
        .then(async (res) => {
          if (!res || !res.ok) {
            setApiError(res?.message || 'Không thể thêm kỳ đánh giá trên Google Sheets.');
            return;
          }
          setSelectedPeriod(period.MaKy);
          await syncFromGas(period.MaKy);
        })
        .catch((err) => {
          setApiError(err instanceof Error ? err.message : 'Lỗi kết nối Google Sheets.');
        })
        .finally(() => setApiBusy(false));
      return;
    }
    setStore((prev) => {
      if (prev.periods.some((p) => String(p.MaKy) === String(period.MaKy))) return prev;
      return {
        ...prev,
        periods: [period, ...prev.periods],
        logs: appendLog(prev, 'ADD_PERIOD', period.MaKy, `Thêm kỳ đánh giá ${period.Thang} (${period.NamHoc})`),
      };
    });
    setSelectedPeriod(period.MaKy);
  };

  const handleTogglePeriod = (maKy: string) => {
    if (!canManagePeriodsFlag) return;
    if (connected) {
      void runGasMutation('togglePeriodStatus', { maKy });
      return;
    }
    setStore((prev) => ({
      ...prev,
      periods: prev.periods.map((p) =>
        String(p.MaKy) === String(maKy)
          ? { ...p, TrangThai: p.TrangThai === 'OPEN' ? 'CLOSED' : 'OPEN' }
          : p
      ),
      logs: appendLog(prev, 'TOGGLE_PERIOD', maKy, `Đổi trạng thái mở/khóa kỳ ${maKy}`),
    }));
  };

  const handleDeletePeriod = (maKy: string) => {
    if (!canManagePeriodsFlag) return;
    if (store.periods.length <= 1) return;
    const hasSubmissions = store.submissions.some((s) => String(s.MaKy) === String(maKy));
    if (hasSubmissions) return;

    const fallback =
      store.periods.find((p) => String(p.MaKy) !== String(maKy))?.MaKy || selectedPeriod;

    if (connected) {
      setApiBusy(true);
      setApiError('');
      void gasCall<{ ok: boolean; message?: string }>('deletePeriod', { maKy }, gasToken)
        .then(async (res) => {
          if (!res || !res.ok) {
            setApiError(res?.message || 'Không thể xóa kỳ đánh giá trên Google Sheets.');
            return;
          }
          const nextSelected = String(selectedPeriod) === String(maKy) ? fallback : selectedPeriod;
          if (String(selectedPeriod) === String(maKy)) setSelectedPeriod(fallback);
          await syncFromGas(nextSelected);
        })
        .catch((err) => {
          setApiError(err instanceof Error ? err.message : 'Lỗi kết nối Google Sheets.');
        })
        .finally(() => setApiBusy(false));
      return;
    }
    setStore((prev) => ({
      ...prev,
      periods: prev.periods.filter((p) => String(p.MaKy) !== String(maKy)),
      logs: appendLog(prev, 'DELETE_PERIOD', maKy, `Xóa kỳ đánh giá ${maKy}`),
    }));
    if (String(selectedPeriod) === String(maKy)) {
      setSelectedPeriod(fallback);
    }
  };

  const handleResetDemoData = async () => {
    const fresh = resetStore();
    const withCreds = await Promise.all(
      fresh.users.map(async (u) => {
        const { Salt, MatKhauHash } = await createCredentialPair(DEMO_DEFAULT_PASSWORD);
        const d = resolvePermissions(u);
        return {
          ...u,
          Salt,
          MatKhauHash,
          MustChangePassword: false,
          Permissions: {
            canReview: d.canReview,
            canApprove: d.canApprove,
            canManageUsers: d.canManageUsers,
          },
        };
      })
    );
    setStore({ ...fresh, users: withCreds });
    setSelectedPeriod(fresh.periods[0].MaKy);
  };

  if (!authReady) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-600"
      >
        <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-700" />
        <span className="font-medium text-slate-700">Đang khởi tạo hệ thống...</span>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView users={store.users} onLoginSuccess={handleLoginSuccess} />;
  }

  const currentSubmission =
    store.submissions.find(
      (s) =>
        s.Email.toLowerCase() === currentUser.Email.toLowerCase() &&
        String(s.MaKy) === String(selectedPeriod)
    ) || null;

  const currentScores = store.scores.filter(
    (r) =>
      r.Email.toLowerCase() === currentUser.Email.toLowerCase() &&
      String(r.MaKy) === String(selectedPeriod)
  );

  const pl3User = pl3Target
    ? store.users.find((u) => u.Email.toLowerCase() === pl3Target.email.toLowerCase()) ||
      currentUser
    : null;
  const pl3Period = pl3Target
    ? store.periods.find((p) => String(p.MaKy) === String(pl3Target.period)) ||
      store.periods[0]
    : null;
  const pl3Submission = pl3Target
    ? store.submissions.find(
        (s) =>
          s.Email.toLowerCase() === pl3Target.email.toLowerCase() &&
          String(s.MaKy) === String(pl3Target.period)
      ) || null
    : null;
  const pl3Scores = pl3Target
    ? store.scores.filter(
        (r) =>
          r.Email.toLowerCase() === pl3Target.email.toLowerCase() &&
          String(r.MaKy) === String(pl3Target.period)
      )
    : [];

  const navItems: { key: TabKey; label: string; icon: typeof ClipboardCheck; show: boolean }[] = [
    { key: 'self', label: 'Tự đánh giá', icon: ClipboardCheck, show: true },
    { key: 'review', label: 'Xác nhận phiếu', icon: CheckSquare, show: roleFlags.canReview },
    { key: 'approve', label: 'Phê duyệt', icon: FileCheck2, show: roleFlags.canApprove },
    {
      key: 'admin',
      label: 'Tài khoản-Phân vùng Quyền',
      icon: ShieldCheck,
      show: canAccessAdminPage,
    },
  ];

  const pageTitle: Record<TabKey, string> = {
    self: 'Tự đánh giá',
    review: 'Tổ trưởng xác nhận',
    approve: 'Hiệu trưởng phê duyệt',
    admin: 'Tài khoản-Phân vùng Quyền',
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-4">
          <img
            src={`${import.meta.env.BASE_URL}school-logo.png`}
            alt="Logo TH Sóc Trăng"
            className="h-9 w-9 shrink-0 object-contain"
          />
          <span className="truncate text-base font-bold tracking-tight text-blue-700">
            {ORG_INFO.appName}
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems
            .filter((n) => n.show)
            .map((n) => {
              const Icon = n.icon;
              const active = tab === n.key;
              return (
                <button
                  key={n.key}
                  type="button"
                  onClick={() => setTab(n.key)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium leading-snug transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{n.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="truncate text-sm font-semibold text-slate-900">
            {currentUser.HoTen}
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500">{currentUser.VaiTro}</div>
          <div className="mt-3 flex gap-1.5">
            <button
              type="button"
              onClick={() => setShowChangePass(true)}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Đổi MK
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex min-w-0 items-center gap-2">
                <img
                  src={`${import.meta.env.BASE_URL}school-logo.png`}
                  alt="Logo TH Sóc Trăng"
                  className="h-8 w-8 shrink-0 object-contain"
                />
                <span className="truncate text-base font-bold text-blue-700">
                  {ORG_INFO.appName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                aria-label="Đóng menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-3 flex-1 space-y-1">
              {navItems
                .filter((n) => n.show)
                .map((n) => {
                  const Icon = n.icon;
                  return (
                    <button
                      key={n.key}
                      type="button"
                      onClick={() => {
                        setTab(n.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium ${
                        tab === n.key ? 'bg-blue-50 text-blue-800' : 'text-slate-700'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {n.label}
                    </button>
                  );
                })}
            </nav>
            <div className="border-t border-slate-200 pt-3">
              <div className="truncate text-sm font-semibold text-slate-900">
                {currentUser.HoTen}
              </div>
              <div className="truncate text-xs text-slate-500">{currentUser.VaiTro}</div>
              <div className="mt-2.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowChangePass(true);
                  }}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Đổi MK
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Đăng xuất
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 lg:hidden"
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900">
              {pageTitle[tab]}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton variant="header" />
            {canAccessAdminPage && (
              <button
                type="button"
                onClick={() => setTab(tab === 'admin' ? 'self' : 'admin')}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
              >
                {tab === 'admin' ? (
                  <>
                    <FileText className="h-4 w-4" />
                    Mở phiếu KPI
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span className="hidden sm:inline">Tài khoản-Phân vùng Quyền</span>
                    <span className="sm:hidden">Phân quyền</span>
                  </>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          {apiError && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              <span>{apiError}</span>
              <button
                type="button"
                onClick={() => setApiError('')}
                className="shrink-0 text-rose-600 hover:text-rose-900"
              >
                Đóng
              </button>
            </div>
          )}
          {connected && apiBusy && (
            <div
              role="status"
              aria-live="polite"
              className="mb-4 inline-flex items-center gap-2 text-xs text-slate-600"
            >
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-100 border-t-blue-700"
                aria-hidden="true"
              />
              Đang đồng bộ dữ liệu Google Sheets...
            </div>
          )}
          {tab === 'self' && (
            <SelfEvaluationView
              user={currentUser}
              periods={store.periods}
              selectedPeriod={selectedPeriod}
              onPeriodChange={setSelectedPeriod}
              submission={currentSubmission}
              savedScores={currentScores}
              onSaveEvaluation={handleSaveEvaluation}
              onWithdraw={handleWithdraw}
              onOpenPL3={(email, period) => setPl3Target({ email, period })}
              onManagePeriods={canManagePeriodsFlag ? () => setShowManagePeriods(true) : undefined}
              isSaving={connected && apiBusy}
            />
          )}

          {tab === 'review' && (
            <ReviewApproveView
              mode="review"
              currentUser={currentUser}
              users={store.users}
              periods={store.periods}
              selectedPeriod={selectedPeriod}
              onPeriodChange={setSelectedPeriod}
              submissions={store.submissions}
              scores={store.scores}
              onReviewAction={handleReviewAction}
              onApproveAction={handleApproveAction}
              onApproveAll={handleApproveAll}
              onOpenPL3={(email, period) => setPl3Target({ email, period })}
              onManagePeriods={canManagePeriodsFlag ? () => setShowManagePeriods(true) : undefined}
              onDeleteSubmission={
                roleFlags.isAdmin || roleFlags.canManageUsers ? handleDeleteSubmission : undefined
              }
            />
          )}

          {tab === 'approve' && (
            <ReviewApproveView
              mode="approve"
              currentUser={currentUser}
              users={store.users}
              periods={store.periods}
              selectedPeriod={selectedPeriod}
              onPeriodChange={setSelectedPeriod}
              submissions={store.submissions}
              scores={store.scores}
              onReviewAction={handleReviewAction}
              onApproveAction={handleApproveAction}
              onApproveAll={handleApproveAll}
              onOpenPL3={(email, period) => setPl3Target({ email, period })}
              onManagePeriods={canManagePeriodsFlag ? () => setShowManagePeriods(true) : undefined}
              onDeleteSubmission={
                roleFlags.isAdmin || roleFlags.canManageUsers ? handleDeleteSubmission : undefined
              }
            />
          )}

          {tab === 'admin' && canAccessAdminPage && (
            <AdminAndAppsScriptView
              currentUser={currentUser}
              canManageUsers={roleFlags.canManageUsers}
              canViewAccounts={canAccessAdminPage}
              users={store.users}
              logs={store.logs}
              onAddUser={handleAddUser}
              onAddUsersBatch={handleAddUsersBatch}
              onUpdateUser={handleUpdateUser}
              onResetPassword={handleResetPassword}
              onDeleteUser={handleDeleteUser}
              onToggleUserStatus={handleToggleUserStatus}
              onRefreshUsers={() => {
                if (connected) void syncFromGas();
                else setStore(loadStore());
              }}
              isSyncing={apiBusy}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </main>
      </div>

      {pl3Target && pl3User && pl3Period && (
        <PL3Modal
          user={pl3User}
          users={store.users}
          period={pl3Period}
          submission={pl3Submission}
          scores={pl3Scores}
          onClose={() => setPl3Target(null)}
          onSavePartIV={handleSavePartIV}
        />
      )}

      {(showChangePass || currentUser.MustChangePassword) && (
        <ChangePasswordModal
          user={currentUser}
          forced={Boolean(currentUser.MustChangePassword)}
          onClose={() => setShowChangePass(false)}
          onPasswordChanged={handlePasswordChanged}
        />
      )}

      {showManagePeriods && canManagePeriodsFlag && (
        <ManagePeriodsModal
          periods={store.periods}
          submissions={store.submissions}
          onClose={() => setShowManagePeriods(false)}
          onAddPeriod={handleAddPeriod}
          onTogglePeriod={handleTogglePeriod}
          onDeletePeriod={handleDeletePeriod}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
