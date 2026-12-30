import { useState } from 'react';
import { Check, Copy, Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'login';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [tab, setTab] = useState<'android' | 'ios'>(isIOS ? 'ios' : 'android');

  // Hide only when already running as an installed standalone app
  if (isInstalled) return null;

  const isLogin = variant === 'login';

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setTab(isIOS ? 'ios' : 'android');
        setShowGuide(true);
      }
      return;
    }
    setTab(isIOS ? 'ios' : 'android');
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          isLogin
            ? 'inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 text-sm font-semibold text-blue-800 transition-colors hover:bg-blue-100'
            : 'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100'
        }
      >
        {isIOS ? (
          <Smartphone className="h-4 w-4 shrink-0 text-blue-700" />
        ) : (
          <Download className="h-4 w-4 shrink-0 text-blue-700" />
        )}
        <span>{isLogin ? 'Tải app về điện thoại' : 'Tải app'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <img
                  src={`${import.meta.env.BASE_URL}school-logo.png`}
                  alt="Logo TH Sóc Trăng"
                  className="h-9 w-9 shrink-0 object-contain"
                />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Tải KPI – TH Sóc Trăng
                  </h3>
                  <p className="text-xs text-slate-500">Cài ra màn hình chính điện thoại</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('android')}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'android'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Android (Chrome)
              </button>
              <button
                type="button"
                onClick={() => setTab('ios')}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'ios'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                iPhone (Safari)
              </button>
            </div>

            {tab === 'android' ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    1
                  </span>
                  <span>
                    Mở trang web bằng <strong>Chrome</strong> (nếu đang mở trong Zalo, bấm nút sao chép link bên dưới rồi dán vào Chrome).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    2
                  </span>
                  <span>
                    Bấm biểu tượng{' '}
                    <strong className="inline-flex items-center gap-0.5">
                      3 chấm <MoreVertical className="h-3.5 w-3.5" />
                    </strong>{' '}
                    ở góc trên bên phải.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    3
                  </span>
                  <span>
                    Chọn <strong>Cài đặt ứng dụng</strong> (hoặc <strong>Thêm vào màn hình chính</strong>) → <strong>Cài đặt</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    1
                  </span>
                  <span>
                    Mở trang web bằng <strong>Safari</strong> (nếu đang mở trong Zalo, bấm sao chép link bên dưới rồi mở bằng Safari).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    2
                  </span>
                  <span>
                    Bấm biểu tượng{' '}
                    <strong className="inline-flex items-center gap-1">
                      Chia sẻ <Share className="h-3.5 w-3.5" />
                    </strong>{' '}
                    ở thanh công cụ phía dưới.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                    3
                  </span>
                  <span>
                    Cuộn xuống chọn <strong>Thêm vào MH chính</strong> → bấm <strong>Thêm</strong> ở góc phải trên.
                  </span>
                </li>
              </ol>
            )}

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã sao chép đường link
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Sao chép link để mở bằng Chrome / Safari
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="h-9 w-full rounded-lg bg-blue-700 text-sm font-medium text-white hover:bg-blue-800"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
