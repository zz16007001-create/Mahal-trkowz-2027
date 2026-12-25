import React, { useState, useEffect } from 'react';
import { Outlet, NavLink, Navigate, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  PackagePlus,
  Receipt,
  Users,
  ArrowLeftRight,
  BarChart3,
  Settings as SettingsIcon,
  LogOut,
  Menu,
  X,
  Camera,
  Download,
  Laptop,
  Smartphone,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { SyncIndicator } from './SyncIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import {
  signOut,
  subscribeToAuth,
  reauthenticateCurrentUser,
  resetPassword,
} from '../../lib/auth';
import { migrateWalletKeys } from '../../lib/data';
import { UiModeProvider, useUiMode, isPathAllowedInSales } from '../../lib/uiMode';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

const NAV_ITEMS = [
  { to: '/', label: 'الرئيسية', icon: LayoutDashboard },
  { to: '/cashier', label: 'الكاشير', icon: ShoppingCart },
  { to: '/items', label: 'المخزون', icon: Boxes },
  { to: '/purchase', label: 'إضافة بضاعة', icon: PackagePlus },
  { to: '/invoices', label: 'الفواتير', icon: Receipt },
  { to: '/customers', label: 'العملاء', icon: Users },
  { to: '/transactions', label: 'العمليات', icon: ArrowLeftRight },
  { to: '/reports', label: 'التقارير', icon: BarChart3 },
  { to: '/snapshot', label: 'الجرد والإغلاق', icon: Camera },
  { to: '/settings', label: 'الإعدادات', icon: SettingsIcon },
  { to: '/backup', label: 'النسخ الاحتياطي', icon: Download },
];

const SALES_ALLOWED_NAV_PATHS = new Set(['/cashier', '/items', '/invoices']);

const AppShellContent: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { mode, switchToSales, tryUnlockAdmin, resetAdminPin } = useUiMode();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // نافذة فتح وضع الإدارة واستعادة رمزها
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockModalStep, setUnlockModalStep] = useState<'pin' | 'reset'>('pin');
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminPasswordError, setAdminPasswordError] = useState<string | null>(null);
  const [adminUnlockLoading, setAdminUnlockLoading] = useState(false);
  const [accountPasswordInput, setAccountPasswordInput] = useState('');
  const [newAdminPinInput, setNewAdminPinInput] = useState('');
  const [confirmAdminPinInput, setConfirmAdminPinInput] = useState('');
  const [resetEmailMessage, setResetEmailMessage] = useState<string | null>(null);
  const [sendingResetEmail, setSendingResetEmail] = useState(false);

  // حارس الدخول: undefined = جارٍ الفحص، null = غير مسجل
  const [authUser, setAuthUser] = useState<any | undefined>(undefined);

  useEffect(() => {
    let isMounted = true;
    const unsub = subscribeToAuth((user) => {
      if (!isMounted) return;
      setAuthUser(user);
      if (!user) {
        navigate('/login', { replace: true });
      } else {
        // ترحيل لمرة واحدة لأرصدة الخزائن القديمة (آمن للتكرار)
        migrateWalletKeys().catch((e) => console.warn('migrateWalletKeys:', e));
      }
    });

    // حماية ضد التعليق إذا تأخر أو انقطع فحص الجلسة الأولي
    const fallbackTimer = setTimeout(() => {
      if (isMounted) {
        setAuthUser((prev: any) => {
          if (prev === undefined) {
            navigate('/login', { replace: true });
            return null;
          }
          return prev;
        });
      }
    }, 2500);

    return () => {
      isMounted = false;
      clearTimeout(fallbackTimer);
      unsub();
    };
  }, [navigate]);

  const handleSignOut = async () => {
    switchToSales();
    try {
      await signOut();
    } catch {
      // Ignore signOut errors
    } finally {
      navigate('/login');
    }
  };

  const handleSwitchToSales = () => {
    switchToSales();
    setMobileMenuOpen(false);
    navigate('/cashier');
  };

  const resetUnlockModalState = () => {
    setUnlockModalStep('pin');
    setAdminPasswordInput('');
    setAdminPasswordError(null);
    setAdminUnlockLoading(false);
    setAccountPasswordInput('');
    setNewAdminPinInput('');
    setConfirmAdminPinInput('');
    setResetEmailMessage(null);
    setSendingResetEmail(false);
  };

  const handleCloseAdminModal = () => {
    setUnlockModalOpen(false);
    resetUnlockModalState();
  };

  const handleOpenAdminModal = () => {
    if (mode === 'admin') return;
    resetUnlockModalState();
    setUnlockModalOpen(true);
  };

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const handleConfirmAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminPasswordError(null);
    setAdminUnlockLoading(true);
    try {
      const ok = await tryUnlockAdmin(adminPasswordInput);
      if (ok) {
        setUnlockModalOpen(false);
        resetUnlockModalState();
        setMobileMenuOpen(false);
        navigate('/', { replace: true });
      } else {
        setAdminPasswordError('كلمة السر غير صحيحة');
        setAdminPasswordInput('');
      }
    } catch (err: any) {
      setAdminPasswordError(err?.message || 'حدث خطأ أثناء التحقق من الرمز');
    } finally {
      setAdminUnlockLoading(false);
    }
  };

  const handleResetAdminPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminPasswordError(null);
    setResetEmailMessage(null);

    const nextPin = newAdminPinInput.trim();
    if (!accountPasswordInput) {
      setAdminPasswordError('يرجى إدخال كلمة مرور الحساب الحالي');
      return;
    }
    if (nextPin.length < 4) {
      setAdminPasswordError('يجب أن يكون الرمز الجديد 4 أحرف أو أرقام على الأقل');
      return;
    }
    if (nextPin !== confirmAdminPinInput.trim()) {
      setAdminPasswordError('الرمز الجديد وتأكيده غير متطابقين');
      return;
    }

    setAdminUnlockLoading(true);
    try {
      await reauthenticateCurrentUser(accountPasswordInput);
      await resetAdminPin(nextPin);
      setUnlockModalOpen(false);
      resetUnlockModalState();
      setMobileMenuOpen(false);
      navigate('/', { replace: true });
    } catch (err: any) {
      setAdminPasswordError(err?.message || 'تعذر إعادة تعيين رمز وضع الإدارة');
    } finally {
      setAdminUnlockLoading(false);
    }
  };

  const handleSendAccountResetLink = async () => {
    const currentEmail = authUser?.email;
    if (!currentEmail) {
      setAdminPasswordError('لا يوجد بريد إلكتروني مرتبط بالحساب الحالي');
      return;
    }
    setAdminPasswordError(null);
    setResetEmailMessage(null);
    setSendingResetEmail(true);
    try {
      await resetPassword(currentEmail);
      setResetEmailMessage(
        `تم إرسال رابط إعادة تعيين كلمة مرور الحساب إلى ${currentEmail}. راجع صندوق الوارد أو الرسائل غير المرغوب فيها (Spam).`
      );
    } catch (err: any) {
      setAdminPasswordError(err?.message || 'تعذر إرسال رابط إعادة التعيين');
    } finally {
      setSendingResetEmail(false);
    }
  };

  if (authUser === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page text-slate-500">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-brand-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-medium">جاري التحقق من تسجيل الدخول...</span>
        </div>
      </div>
    );
  }
  if (authUser === null) {
    return null;
  }

  const visibleNavItems =
    mode === 'sales'
      ? NAV_ITEMS.filter((item) => SALES_ALLOWED_NAV_PATHS.has(item.to))
      : NAV_ITEMS;

  const isRouteBlocked = mode === 'sales' && !isPathAllowedInSales(location.pathname);

  return (
    <div className="min-h-screen bg-page flex flex-col antialiased text-slate-800 print:bg-white">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-brand-600 border-b border-brand-700 text-white px-4 lg:px-6 h-16 flex items-center justify-between shadow-2xs print:hidden">
        <div className="flex items-center gap-3">
          <img
            src={`${import.meta.env.BASE_URL}icons/icon-192x192.png`}
            alt="شوزي"
            className="w-10 h-10 rounded-xl object-cover shadow-sm"
          />
          <div>
            <h1 className="font-bold text-base lg:text-lg text-white leading-tight">
              شوزي
            </h1>
            <p className="text-[11px] text-brand-100 hidden sm:block">
              نظام إدارة المبيعات والمخزون
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <PWAInstallButton />
          <SyncIndicator />

          {/* Mode Switch Pill */}
          <div
            dir="ltr"
            className="relative inline-flex items-center p-0.5 rounded-full bg-brand-800/80 border border-brand-500/40 shrink-0"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0.5 left-0.5 w-7 h-6 rounded-full bg-accent-500 shadow-xs transition-transform duration-200 ease-out ${
                mode === 'sales' ? 'translate-x-0' : 'translate-x-7'
              }`}
            />
            <button
              type="button"
              onClick={handleSwitchToSales}
              aria-label="وضع البيع (لاب توب)"
              title="وضع البيع (لاب توب)"
              className={`relative z-10 w-7 h-6 flex items-center justify-center rounded-full transition-colors ${
                mode === 'sales' ? 'text-brand-900' : 'text-brand-100 hover:text-white'
              }`}
            >
              <Laptop className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleOpenAdminModal}
              aria-label="وضع الإدارة (موبايل)"
              title="وضع الإدارة (موبايل)"
              className={`relative z-10 w-7 h-6 flex items-center justify-center rounded-full transition-colors ${
                mode === 'admin' ? 'text-brand-900' : 'text-brand-100 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={() => { if (window.confirm('متأكد إنك عايز تخرج؟\nلو النت فاصل مش هتقدر تدخل تاني لحد ما يرجع.')) { handleSignOut(); } }}
            title="تسجيل الخروج"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-white hover:bg-brand-700 transition-colors border border-brand-500/50"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex flex-col w-60 bg-white border-l border-brand-100 p-3 shrink-0 print:hidden">
          <nav className="space-y-1 overflow-y-auto flex-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      isActive
                        ? 'bg-brand-600 text-white shadow-xs font-semibold'
                        : 'text-slate-600 hover:bg-brand-50 hover:text-brand-800'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        {/* Content Outlet */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 pb-24 md:pb-6">
          {isRouteBlocked ? <Navigate to="/cashier" replace /> : <Outlet />}
        </main>
      </div>

      {/* Mobile Floating Menu Backdrop & Panel */}
      {mobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 z-[38] bg-slate-900/35 backdrop-blur-xs md:hidden print:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />

          <div
            role="dialog"
            aria-label="كافة أقسام النظام"
            className="fixed left-4 right-4 bottom-[calc(84px+env(safe-area-inset-bottom))] max-w-md z-40 bg-white rounded-3xl p-4 shadow-2xl border border-brand-100 max-h-[70vh] overflow-y-auto md:hidden print:hidden"
          >
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-brand-100">
              <span className="font-bold text-brand-800 text-xs">كافة أقسام النظام</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-1 rounded-lg text-slate-400 hover:text-brand-800 hover:bg-brand-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2 p-2.5 rounded-xl text-xs border transition-colors ${
                        isActive
                          ? 'border-brand-600 bg-brand-600 text-white font-bold shadow-xs'
                          : 'border-brand-100 bg-brand-50/40 text-slate-700 font-medium hover:bg-brand-50 hover:text-brand-800'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-brand-600'}`} />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Mobile Floating Action Button (FAB) */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setMobileMenuOpen((prev) => !prev)}
        aria-label={mobileMenuOpen ? 'إغلاق قائمة الأقسام' : 'فتح قائمة الأقسام'}
        aria-expanded={mobileMenuOpen}
        className="fixed left-4 bottom-[calc(16px+env(safe-area-inset-bottom))] z-40 w-14 h-14 rounded-full bg-brand-700 hover:bg-brand-800 active:scale-95 text-white shadow-lg ring-2 ring-white/80 flex items-center justify-center transition-all md:hidden print:hidden"
      >
        {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
      </button>

      {/* Admin Unlock Modal */}
      <Modal
        isOpen={unlockModalOpen}
        onClose={handleCloseAdminModal}
        title={
          unlockModalStep === 'pin'
            ? 'فتح وضع الإدارة (موبايل)'
            : 'إعادة تعيين رمز وضع الإدارة'
        }
      >
        {unlockModalStep === 'pin' ? (
          <form onSubmit={handleConfirmAdminUnlock} className="space-y-4">
            {adminPasswordError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{adminPasswordError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                كلمة سر وضع الإدارة
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                value={adminPasswordInput}
                onChange={(e) => setAdminPasswordInput(e.target.value)}
                placeholder="••••"
                className="w-full rounded-xl border border-brand-200 bg-brand-50/70 focus:bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setAdminPasswordError(null);
                    setResetEmailMessage(null);
                    setUnlockModalStep('reset');
                  }}
                  className="text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline transition-colors"
                >
                  نسيت كلمة مرور وضع الإدارة؟
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCloseAdminModal}
              >
                إلغاء
              </Button>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                isLoading={adminUnlockLoading}
              >
                تأكيد
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetAdminPinSubmit} className="space-y-3.5">
            <p className="text-xs text-slate-600 leading-relaxed">
              لإعادة تعيين رمز وضع الإدارة، أدخل كلمة مرور الحساب المسجل حالياً
              {authUser?.email ? (
                <span dir="ltr" className="font-semibold text-brand-800 inline-block mt-0.5 mx-1">
                  ({authUser.email})
                </span>
              ) : null}
              ثم اختر رمزاً جديداً.
            </p>

            {adminPasswordError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{adminPasswordError}</span>
              </div>
            )}

            {resetEmailMessage && (
              <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 text-xs font-medium flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-brand-600 mt-0.5" />
                <span className="leading-relaxed">{resetEmailMessage}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                كلمة مرور الحساب الحالي
              </label>
              <input
                type="password"
                autoFocus
                autoComplete="current-password"
                value={accountPasswordInput}
                onChange={(e) => setAccountPasswordInput(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-brand-200 bg-brand-50/70 focus:bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
              <div className="flex justify-end mt-1">
                <button
                  type="button"
                  disabled={sendingResetEmail}
                  onClick={handleSendAccountResetLink}
                  className="text-[11px] font-semibold text-brand-700 hover:text-brand-800 hover:underline disabled:opacity-50 transition-colors"
                >
                  {sendingResetEmail
                    ? 'جاري الإرسال...'
                    : 'نسيت كلمة مرور الحساب أيضاً؟ أرسل رابط استعادة'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                رمز وضع الإدارة الجديد (4 أحرف/أرقام على الأقل)
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={newAdminPinInput}
                onChange={(e) => setNewAdminPinInput(e.target.value)}
                placeholder="••••"
                className="w-full rounded-xl border border-brand-200 bg-brand-50/70 focus:bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                تأكيد الرمز الجديد
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={confirmAdminPinInput}
                onChange={(e) => setConfirmAdminPinInput(e.target.value)}
                placeholder="••••"
                className="w-full rounded-xl border border-brand-200 bg-brand-50/70 focus:bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdminPasswordError(null);
                  setResetEmailMessage(null);
                  setUnlockModalStep('pin');
                }}
              >
                رجوع
              </Button>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                isLoading={adminUnlockLoading}
              >
                تغيير الرمز والدخول
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export const AppShell: React.FC = () => {
  return (
    <UiModeProvider>
      <AppShellContent />
    </UiModeProvider>
  );
};
