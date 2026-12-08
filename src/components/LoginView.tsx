import React, { useEffect, useState } from 'react';
import {
  Lock,
  UserCheck,
  LogIn,
  ShieldAlert,
  AlertTriangle,
  X,
  Copy,
  Check,
  KeyRound,
  ShieldCheck,
  Sparkles,
  CalendarClock,
  Cpu,
  ArrowLeft,
} from 'lucide-react';
import { api, ApiError } from '../api';
import {
  LICENSING_CONTACT_PHONE,
  SYSTEM_LOGO_SRC,
  getLicensingWhatsappUrl,
  type BillItem,
  type LicenseType,
  type LicenseWelcomeInfo,
  type SiteSettings,
  type SystemLicenseStatus,
  type User,
} from '../types';
import { showErrorPopup, validationError } from '../lib/errorPopup';
import { LicensingContactBadge } from './LicensingContactBadge';

interface LoginViewProps {
  site: SiteSettings;
  systemLicense?: SystemLicenseStatus | null;
  blockedMessage?: string;
  blockedLicenseExpired?: boolean;
  blockedLicenseExpiresAt?: string;
  onSuccess: (payload: {
    user: User;
    site: SiteSettings;
    bill: BillItem[];
    systemLicense?: SystemLicenseStatus;
  }) => void;
}

const LICENSE_TYPE_LABELS: Record<LicenseType, string> = {
  demo: 'تجريبي (Demo)',
  monthly: 'شهري (Monthly)',
  annual: 'سنوي (Annual)',
  lifetime: 'دائم (Lifetime)',
};

function formatDateTimeDisplay(iso: string | null | undefined): string {
  if (!iso) return 'مدى الحياة (Lifetime)';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const LoginView: React.FC<LoginViewProps> = ({
  site,
  systemLicense,
  blockedMessage,
  blockedLicenseExpired,
  blockedLicenseExpiresAt,
  onSuccess,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(blockedMessage || '');
  const [loading, setLoading] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [licenseModal, setLicenseModal] = useState<{
    open: boolean;
    message: string;
    expiresAt?: string;
    machineId?: string;
    phone?: string;
    whatsappUrl?: string;
  }>({
    open: Boolean(blockedLicenseExpired),
    message:
      blockedMessage ||
      'أدخل كود التفعيل المشفر المستلم من مطور النظام ليقوم الخادم بالتعرف على الترخيص وتفعيل الجهاز وفتح النظام تلقائياً.',
    expiresAt: blockedLicenseExpiresAt || systemLicense?.expiresAt || undefined,
    machineId: systemLicense?.machineId,
    phone: systemLicense?.licensingContactPhone || LICENSING_CONTACT_PHONE,
    whatsappUrl: systemLicense?.licensingWhatsappUrl,
  });

  const [inlineActivationCode, setInlineActivationCode] = useState('');
  const [inlineActivating, setInlineActivating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [welcomeSession, setWelcomeSession] = useState<{
    welcomeInfo: LicenseWelcomeInfo;
    authPayload: {
      user: User;
      site: SiteSettings;
      bill: BillItem[];
      systemLicense?: SystemLicenseStatus;
    } | null;
  } | null>(null);

  useEffect(() => {
    if (blockedMessage) {
      setError(blockedMessage);
    }
    if (blockedLicenseExpired) {
      setLicenseModal((prev) => ({
        ...prev,
        open: true,
        message:
          blockedMessage ||
          'انتهى ترخيص استخدام النظام لهذه الصيدلية. يرجى لصق كود التفعيل الجديد أو التواصل مع مسؤول التراخيص.',
        expiresAt: blockedLicenseExpiresAt || prev.expiresAt,
      }));
    }
  }, [blockedMessage, blockedLicenseExpired, blockedLicenseExpiresAt]);

  useEffect(() => {
    if (licenseModal.open && !licenseModal.machineId) {
      void api
        .getMachineLicenseInfo()
        .then((info) => {
          setLicenseModal((prev) => ({
            ...prev,
            machineId: info.machineId,
            expiresAt: prev.expiresAt || info.expiresAt || undefined,
            phone: info.licensingContactPhone || LICENSING_CONTACT_PHONE,
            whatsappUrl: info.licensingWhatsappUrl,
          }));
        })
        .catch(() => {});
    }
  }, [licenseModal.open, licenseModal.machineId]);

  const copyField = async (val: string, key: string) => {
    if (!val) return;
    await navigator.clipboard.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim()) {
      validationError(
        'يرجى إدخال البريد الإلكتروني أو اسم المستخدم أو رقم المستخدم للدخول.',
        'تسجيل الدخول للنظام',
        ['حقل اسم المستخدم / البريد الإلكتروني فارغ.'],
      );
      return;
    }
    if (!password) {
      validationError(
        'يرجى إدخال كلمة المرور الخاصة بحسابك.',
        'تسجيل الدخول للنظام',
        ['حقل كلمة المرور فارغ.'],
      );
      return;
    }
    setLoading(true);
    try {
      const res = await api.login(identifier.trim(), password);
      await onSuccess(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول! يرجى المحاولة مرة أخرى.';
      if (err instanceof ApiError && (err.licenseExpired || err.licenseInvalid)) {
        setWelcomeSession(null);
        setLicenseModal({
          open: true,
          message: msg,
          expiresAt: err.licenseExpiresAt,
          machineId: err.machineId,
          phone: LICENSING_CONTACT_PHONE,
          whatsappUrl: getLicensingWhatsappUrl(err.machineId),
        });
      } else {
        showErrorPopup(err, 'تسجيل الدخول للنظام');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleInlineActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inlineActivationCode.trim();
    if (!code) {
      validationError('يرجى لصق كود التفعيل المشفر المستلم من المطور', 'تفعيل النظام');
      return;
    }
    try {
      setInlineActivating(true);
      // Zero-credential activation: server decrypts code, validates hardware binding, provisions session & returns welcome info
      const res = await api.activateSystemLicense({
        activationCode: code,
      });
      setInlineActivationCode('');
      setError('');

      if (res.welcomeInfo) {
        setWelcomeSession({
          welcomeInfo: res.welcomeInfo,
          authPayload:
            res.user && res.site
              ? {
                  user: res.user,
                  site: res.site,
                  bill: res.bill || [],
                  systemLicense: res.status,
                }
              : null,
        });
      } else if (res.user && res.site) {
        await onSuccess({
          user: res.user,
          site: res.site,
          bill: res.bill || [],
          systemLicense: res.status,
        });
      }
    } catch (err) {
      showErrorPopup(err, 'قراءة وتفعيل كود الترخيص');
    } finally {
      setInlineActivating(false);
    }
  };

  const handleEnterAfterWelcome = async () => {
    if (!welcomeSession?.authPayload) {
      setLicenseModal((m) => ({ ...m, open: false }));
      return;
    }
    const payload = welcomeSession.authPayload;
    setWelcomeSession(null);
    setLicenseModal((m) => ({ ...m, open: false }));
    await onSuccess(payload);
  };

  const showPreExpiryLoginBanner = Boolean(systemLicense?.expiringSoon && !systemLicense?.expired);
  const showInvalidLoginBanner = Boolean(systemLicense && !systemLicense.valid);

  return (
    <div
      dir="rtl"
      className="relative flex min-h-screen flex-col items-center justify-center gap-4 bg-cover bg-center p-4"
      style={{ backgroundImage: `url('/photo/login.jpg')` }}
    >
      <div className="absolute inset-0 bg-gradient-to-br from-[#071D3B]/92 via-[#0B4F9C]/82 to-[#0F1F38]/94 backdrop-blur-[2px]" />

      {/* Top Pre-Expiry or Invalid License Horizontal Warning Strip */}
      {(showPreExpiryLoginBanner || showInvalidLoginBanner) && (
        <div className="relative z-10 w-full max-w-4xl rounded-2xl border border-amber-300/90 bg-white/95 px-5 py-3.5 shadow-xl backdrop-blur-md">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  showInvalidLoginBanner ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="text-xs">
                <div className={`font-black ${showInvalidLoginBanner ? 'text-red-900' : 'text-amber-950'}`}>
                  {showInvalidLoginBanner
                    ? 'ترخيص النظام على هذا الجهاز غير مفعل أو منتهي الصلاحية'
                    : 'تحذير هام: اقترب موعد انتهاء ترخيص النظام'}
                </div>
                <p className="mt-0.5 leading-relaxed text-slate-700">
                  {showInvalidLoginBanner
                    ? systemLicense?.blockReason
                    : systemLicense?.warningMessage}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <LicensingContactBadge
                compact
                phone={systemLicense?.licensingContactPhone || LICENSING_CONTACT_PHONE}
                machineId={systemLicense?.machineId}
                whatsappUrl={systemLicense?.licensingWhatsappUrl}
                variant="warning"
              />
              <button
                type="button"
                onClick={() => {
                  setWelcomeSession(null);
                  setLicenseModal({
                    open: true,
                    message:
                      systemLicense?.blockReason ||
                      systemLicense?.warningMessage ||
                      'أدخل كود التفعيل المشفر لتفعيل الجهاز.',
                    expiresAt: systemLicense?.expiresAt || undefined,
                    machineId: systemLicense?.machineId,
                    phone: systemLicense?.licensingContactPhone || LICENSING_CONTACT_PHONE,
                    whatsappUrl: systemLicense?.licensingWhatsappUrl,
                  });
                }}
                className="rounded-xl bg-[#0B4F9C] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#083D7A] whitespace-nowrap"
              >
                تفعيل الكود الآن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Horizontal Login Card */}
      <div className="relative z-10 grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-white/25 bg-white shadow-2xl md:grid-cols-12">
        {/* Brand & Device Licensing Summary Column (Horizontal Left/Start) */}
        <div className="flex flex-col justify-between bg-gradient-to-b from-[#071D3B] via-[#0B3B75] to-[#08244B] p-6 text-white md:col-span-5">
          <div>
            <div className="mb-4 flex items-center justify-center rounded-xl bg-white/95 p-3 shadow-sm">
              {!logoFailed ? (
                <img
                  src={SYSTEM_LOGO_SRC}
                  alt="شعار النظام - منصة إتقان سوفت (itQAN Soft)"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="h-16 w-auto max-w-[220px] object-contain"
                />
              ) : (
                <div className="text-2xl font-extrabold tracking-tight text-[#0B4F9C]">
                  <span className="text-[#F97316]">it</span>QAN <span className="text-[#F97316]">S</span>oft
                </div>
              )}
            </div>

            <h1 className="text-lg font-black leading-snug text-white">
              {site.title || 'نظام ادارة الصيدلية المتكامل'}
            </h1>
            <p className="mt-1 text-xs font-semibold text-sky-200">
              منصة إتقان سوفت لإدارة الصيدليات · <span className="text-amber-300">itQAN Soft</span>
            </p>

            <div className="mt-5 rounded-xl border border-white/15 bg-white/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <KeyRound className="h-4 w-4 shrink-0" />
                <span>هل لديك كود تفعيل من المطور؟</span>
              </div>
              <p className="mt-1.5 leading-relaxed text-slate-200">
                أدخله مباشرة لتفعيل الجهاز دون الحاجة لإدخال اسم مستخدم أو كلمة مرور؛ سيتعرف الخادم على الكود المشفر ويفتح النظام لك تلقائياً.
              </p>
              <button
                type="button"
                onClick={() => {
                  setWelcomeSession(null);
                  setLicenseModal({
                    open: true,
                    message:
                      'أدخل كود التفعيل المشفر المستلم من المطور ليتم فك تشفيره والتحقق من تاريخ انتهاء الترخيص وفتح النظام تلقائياً.',
                    expiresAt: systemLicense?.expiresAt || undefined,
                    machineId: systemLicense?.machineId,
                    phone: systemLicense?.licensingContactPhone || LICENSING_CONTACT_PHONE,
                    whatsappUrl: systemLicense?.licensingWhatsappUrl,
                  });
                }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] px-3 py-2 text-xs font-bold text-white shadow transition hover:bg-[#ea580c]"
              >
                <KeyRound className="h-4 w-4" />
                <span>إدخال كود التفعيل وبصمة الجهاز</span>
              </button>
            </div>
          </div>

          <div className="mt-5">
            <LicensingContactBadge
              compact
              phone={systemLicense?.licensingContactPhone || LICENSING_CONTACT_PHONE}
              machineId={systemLicense?.machineId}
              whatsappUrl={systemLicense?.licensingWhatsappUrl}
              variant="dark"
            />
          </div>
        </div>

        {/* Login Form Column (Horizontal Right/End) */}
        <form onSubmit={handleSubmit} noValidate className="flex flex-col justify-center space-y-4 p-6 sm:p-8 md:col-span-7">
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-lg font-black text-slate-900">تسجيل الدخول إلى النظام</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              أدخل بيانات حسابك للوصول إلى لوحة التحكم والمبيعات والمخزون.
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              البريد الإلكتروني أو اسم المستخدم أو رقم المستخدم
            </label>
            <div className="relative">
              <UserCheck className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                required
                autoComplete="username"
                dir="ltr"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="username  أو  user@pharmacy.com"
                className="w-full rounded-xl border border-slate-300 py-2.5 pr-9 pl-3 text-left text-sm transition focus:border-[#0B4F9C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              كلمة المرور
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="password"
                required
                autoComplete="current-password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 py-2.5 pr-9 pl-3 text-left text-sm transition focus:border-[#0B4F9C] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B4F9C] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#083D7A] disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            <span>{loading ? 'جاري التحقق...' : 'دخول للنظام'}</span>
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
            <span>إتقان سوفت · جميع العمليات محمية ببصمة الجهاز</span>
            <span className="font-mono text-slate-500" dir="ltr">
              {systemLicense?.machineId || ''}
            </span>
          </div>
        </form>
      </div>

      {/* Modern Horizontal Activation & Welcome Modal (Zero-Credential Recognition) */}
      {licenseModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="license-activation-modal-title"
        >
          <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            {/* Modal Header Bar */}
            <div
              className={`flex items-center justify-between px-5 py-3.5 text-white ${
                welcomeSession
                  ? 'bg-gradient-to-l from-emerald-700 to-teal-600'
                  : blockedLicenseExpired
                    ? 'bg-gradient-to-l from-red-700 to-red-600'
                    : 'bg-gradient-to-l from-[#0B4F9C] to-[#083D7A]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {welcomeSession ? (
                  <Sparkles className="h-5 w-5 shrink-0 text-amber-200" />
                ) : (
                  <KeyRound className="h-5 w-5 shrink-0 text-amber-200" />
                )}
                <h3 id="license-activation-modal-title" className="text-base font-black">
                  {welcomeSession
                    ? 'تم تفعيل الترخيص بنجاح — مرحباً بك في نظام إدارة الصيدلية'
                    : 'تفعيل ترخيص الجهاز بالكود المشفر'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (welcomeSession?.authPayload) {
                    void handleEnterAfterWelcome();
                  } else {
                    setLicenseModal((m) => ({ ...m, open: false }));
                  }
                }}
                className="rounded-lg p-1.5 text-white/85 transition hover:bg-white/15 hover:text-white"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Horizontal 2-Column Content */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Left / Device Fingerprint + Licensing Manager Support */}
              <div className="flex flex-col justify-between gap-4 border-b border-slate-200 bg-slate-900 p-5 text-white lg:col-span-5 lg:border-b-0 lg:border-l">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                    <Cpu className="h-4 w-4 text-amber-300" />
                    <span>بيانات الجهاز والربط الأمني</span>
                  </div>

                  {licenseModal.machineId && (
                    <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-3.5">
                      <div className="text-[11px] font-semibold text-slate-300">
                        بصمة الجهاز الفعلي (Machine ID):
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-black tracking-wider text-amber-300 tabular-nums" dir="ltr">
                          {licenseModal.machineId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyField(licenseModal.machineId || '', 'modal-machine')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0B4F9C] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#094385] whitespace-nowrap"
                        >
                          {copiedKey === 'modal-machine' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedKey === 'modal-machine' ? 'تم النسخ' : 'نسخ البصمة'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {licenseModal.expiresAt && !welcomeSession && (
                    <div className="flex items-center justify-between rounded-xl border border-red-400/30 bg-red-950/50 px-3.5 py-2.5 text-xs">
                      <span className="text-red-200">تاريخ الانتهاء المسجل:</span>
                      <span className="font-mono font-black text-red-300 tabular-nums" dir="ltr">
                        {formatDateTimeDisplay(licenseModal.expiresAt)}
                      </span>
                    </div>
                  )}

                  {!welcomeSession && (
                    <p className="rounded-xl border border-slate-700/80 bg-slate-800/50 p-3 text-xs leading-relaxed text-slate-200">
                      {licenseModal.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-amber-300">
                    للتواصل السريع مع إدارة النظام ومسؤول التراخيص:
                  </div>
                  <LicensingContactBadge
                    phone={licenseModal.phone || LICENSING_CONTACT_PHONE}
                    machineId={licenseModal.machineId}
                    whatsappUrl={licenseModal.whatsappUrl}
                    variant="dark"
                  />
                </div>
              </div>

              {/* Right / Activation Form OR Welcome & Extracted Credentials */}
              <div className="p-6 lg:col-span-7">
                {!welcomeSession ? (
                  <form onSubmit={handleInlineActivate} className="flex h-full flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div>
                        <h4 className="text-sm font-black text-slate-900">
                          هل لديك كود تفعيل من المطور؟ أدخله هنا لتفعيل الجهاز:
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          لا يلزم إدخال اسم مستخدم أو كلمة مرور؛ بمجرد لصق الكود المشفر سيقوم الخادم بقراءة بيانات الترخيص وتاريخ الانتهاء وفتح النظام لك مع عرض بيانات الدخول.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">
                          كود التفعيل المشفر (OMNI-LIC1...)
                        </label>
                        <textarea
                          rows={4}
                          dir="ltr"
                          value={inlineActivationCode}
                          onChange={(e) => setInlineActivationCode(e.target.value)}
                          placeholder="OMNI-LIC1.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx..."
                          className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-[#0B4F9C] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
                      <button
                        type="button"
                        onClick={() => setLicenseModal((m) => ({ ...m, open: false }))}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        إغلاق
                      </button>
                      <button
                        type="submit"
                        disabled={inlineActivating}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>
                          {inlineActivating
                            ? 'جاري قراءة الكود وتفعيل الجهاز...'
                            : 'قراءة الكود وتفعيل الجهاز والدخول'}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex h-full flex-col justify-between space-y-4">
                    <div className="space-y-4">
                      {/* Welcome Banner */}
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
                        <div className="flex items-center gap-2 text-sm font-black text-emerald-900">
                          <ShieldCheck className="h-5 w-5 text-emerald-600" />
                          <span>
                            أهلاً وسهلاً بك، {welcomeSession.welcomeInfo.customerName || 'عميلنا العزيز'}!
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                          تم فك تشفير كود التفعيل بنجاح وربطه ببصمة هذا الجهاز، وتجهيز حسابك للدخول المباشر.
                        </p>
                      </div>

                      {/* Extracted License Details Grid */}
                      <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div className="text-[11px] text-slate-500">نوع الترخيص</div>
                          <div className="mt-0.5 font-bold text-[#0B4F9C]">
                            {LICENSE_TYPE_LABELS[welcomeSession.welcomeInfo.licenseType]}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div className="flex items-center gap-1 text-[11px] text-slate-500">
                            <CalendarClock className="h-3.5 w-3.5 text-[#0B4F9C]" />
                            <span>تاريخ انتهاء الترخيص</span>
                          </div>
                          <div className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums" dir="ltr">
                            {formatDateTimeDisplay(welcomeSession.welcomeInfo.expiresAt)}
                          </div>
                        </div>
                        <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-1">
                          <div className="text-[11px] text-slate-500">معرف الرخصة</div>
                          <div className="mt-0.5 font-mono font-bold text-slate-800" dir="ltr">
                            {welcomeSession.welcomeInfo.licenseId}
                          </div>
                        </div>
                      </div>

                      {/* Extracted Login Credentials Card */}
                      <div className="rounded-xl border-2 border-[#0B4F9C]/25 bg-sky-50/50 p-4">
                        <div className="mb-2.5 text-xs font-black text-[#0B4F9C]">
                          بيانات الدخول المعتمدة لحسابك (احتفظ بها للمرات القادمة):
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-[10px] text-slate-500">اسم المستخدم</div>
                              <div className="truncate font-mono font-bold text-slate-900" dir="ltr">
                                {welcomeSession.welcomeInfo.username || welcomeSession.welcomeInfo.email}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void copyField(
                                  welcomeSession.welcomeInfo.username || welcomeSession.welcomeInfo.email,
                                  'welcome-user',
                                )
                              }
                              className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                              title="نسخ اسم المستخدم"
                            >
                              {copiedKey === 'welcome-user' ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-[10px] text-slate-500">كلمة المرور</div>
                              <div className="truncate font-mono font-bold text-slate-900" dir="ltr">
                                {welcomeSession.welcomeInfo.passwordDisplay}
                              </div>
                            </div>
                            {welcomeSession.welcomeInfo.passwordKnown && (
                              <button
                                type="button"
                                onClick={() =>
                                  void copyField(welcomeSession.welcomeInfo.passwordDisplay, 'welcome-pass')
                                }
                                className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                                title="نسخ كلمة المرور"
                              >
                                {copiedKey === 'welcome-pass' ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end border-t border-slate-200 pt-4">
                      <button
                        type="button"
                        onClick={() => void handleEnterAfterWelcome()}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0B4F9C] px-6 py-2.5 text-xs font-bold text-white shadow transition hover:bg-[#083D7A]"
                      >
                        <span>الدخول إلى النظام الآن</span>
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
