import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  FileCheck2,
  HardDrive,
  History,
  KeyRound,
  Lock,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Unlock,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { showErrorPopup, validationError } from '../lib/errorPopup';
import { ConfirmModal } from '../components/ConfirmModal';
import { LicensingContactBadge } from '../components/LicensingContactBadge';
import type {
  LicenseLogRecord,
  LicenseModuleKey,
  LicenseModulesMap,
  LicenseType,
  LicenseWelcomeInfo,
  SystemLicenseStatus,
  User,
} from '../types';

interface SystemLicensesPageProps {
  user: User;
  onLicenseUpdated?: (status: SystemLicenseStatus) => Promise<void> | void;
  onOpenDeveloperGenerator?: () => void;
}

type LicenseTab = 'overview' | 'modules' | 'logs' | 'developer';

const LICENSE_TYPE_LABELS: Record<LicenseType, string> = {
  demo: 'تجريبي (Demo)',
  monthly: 'شهري (Monthly)',
  annual: 'سنوي (Annual)',
  lifetime: 'دائم (Lifetime)',
};

const ALL_MODULES_TRUE: LicenseModulesMap = {
  pos: true,
  inventories: true,
  warehouses: true,
  purchasing: true,
  clinical: true,
  accounting: true,
  hr: true,
  reports: true,
  enterprise: true,
};

function formatDateTimeAr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const SystemLicensesPage: React.FC<SystemLicensesPageProps> = ({
  user,
  onLicenseUpdated,
  onOpenDeveloperGenerator,
}) => {
  const isDeveloper = user.role === 'developer';
  const canActivate =
    isDeveloper ||
    user.role === 'admin' ||
    user.role === 'pharmacy_owner' ||
    user.role === 'pharmacy_manager' ||
    Boolean(user.permissions.manageSiteSettings);

  const [activeTab, setActiveTab] = useState<LicenseTab>('overview');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SystemLicenseStatus | null>(null);
  const [moduleDefs, setModuleDefs] = useState<Record<LicenseModuleKey, { label: string; description: string }> | null>(
    null,
  );
  const [logs, setLogs] = useState<LicenseLogRecord[]>([]);
  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | 'success' | 'blocked' | 'error' | 'warning' | 'info'>(
    'all',
  );

  // Copy & toast state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Activation form state
  const [activationInput, setActivationInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [activationWelcome, setActivationWelcome] = useState<LicenseWelcomeInfo | null>(null);

  // Developer generator state
  const [genMachineId, setGenMachineId] = useState('');
  const [genAllowAnyMachine, setGenAllowAnyMachine] = useState(false);
  const [genLicenseType, setGenLicenseType] = useState<LicenseType>('annual');
  const [genDurationDays, setGenDurationDays] = useState<number>(365);
  const [genExpiresAt, setGenExpiresAt] = useState('');
  const [genCustomerName, setGenCustomerName] = useState('');
  const [genNotes, setGenNotes] = useState('');
  const [genLoginUsername, setGenLoginUsername] = useState('');
  const [genLoginPassword, setGenLoginPassword] = useState('');
  const [genModules, setGenModules] = useState<LicenseModulesMap>({ ...ALL_MODULES_TRUE });
  const [generating, setGenerating] = useState(false);
  const [generatedResult, setGeneratedResult] = useState<{
    activationCode: string;
    payload: Record<string, unknown>;
  } | null>(null);

  // Developer inspector state
  const [inspectInput, setInspectInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<{
    validFormat: boolean;
    validSignature: boolean;
    currentMachineId: string;
    machineMatches: boolean;
    payload?: {
      licenseId: string;
      machineId: string;
      licenseType: LicenseType;
      issuedAt: string;
      expiresAt: string | null;
      modules: LicenseModulesMap;
      customerName?: string;
      notes?: string;
      loginUsername?: string;
      loginPassword?: string;
    };
    error?: string;
  } | null>(null);

  // Developer emergency action confirm modal
  const [pendingEmergencyAction, setPendingEmergencyAction] = useState<'reset_clock' | 'seed_demo' | 'revoke' | null>(
    null,
  );
  const [emergencyBusy, setEmergencyBusy] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 4500);
  };

  const copyText = (text: string, key: string) => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2200);
  };

  const loadLicenseData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getSystemLicenseStatus();
      setStatus(res.status);
      setModuleDefs(res.moduleDefinitions);
      setLogs(res.logs || []);
      setGenMachineId((prev) => prev || res.status.machineId);
    } catch (err) {
      showErrorPopup(err, 'تحميل حالة تراخيص النظام');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLicenseData();
  }, [loadLicenseData]);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = activationInput.trim();
    if (!code) {
      validationError(
        'يرجى لصق كود التفعيل المشفر المستلم من مطور النظام',
        'تفعيل ترخيص النظام',
        ['حقل كود التفعيل فارغ.'],
        'انسخ الكود الذي يبدأ بـ OMNI-LIC1. ثم الصقه في الحقل المخصص.',
      );
      return;
    }
    try {
      setActivating(true);
      const res = await api.activateSystemLicense({ activationCode: code });
      setStatus(res.status);
      setLogs(res.logs || []);
      setActivationWelcome(res.welcomeInfo || null);
      setActivationInput('');
      showToast(res.message || 'تم تفعيل الترخيص بنجاح وربطه ببصمة هذا الجهاز.');
      if (onLicenseUpdated) {
        await onLicenseUpdated(res.status);
      }
    } catch (err) {
      showErrorPopup(err, 'التحقق من كود التفعيل وتفعيله');
      await loadLicenseData();
    } finally {
      setActivating(false);
    }
  };

  const handleDeveloperGenerate = async (applyDirectly: boolean) => {
    if (!genAllowAnyMachine && !genMachineId.trim()) {
      validationError(
        'يرجى إدخال بصمة الجهاز المستهدف أو تفعيل خيار الرخصة الشاملة',
        'مولد التراخيص الرئيسي',
        ['حقل بصمة الجهاز فارغ.'],
      );
      return;
    }
    try {
      setGenerating(true);
      if (applyDirectly) {
        const res = await api.developerApplyDirectLicense({
          licenseType: genLicenseType,
          durationDays: genLicenseType === 'lifetime' ? undefined : genDurationDays,
          expiresAt: genLicenseType !== 'lifetime' && genExpiresAt.trim() ? genExpiresAt.trim() : undefined,
          modules: genModules,
          customerName: genCustomerName.trim() || undefined,
          notes: genNotes.trim() || undefined,
          loginUsername: genLoginUsername.trim() || undefined,
          loginPassword: genLoginPassword.trim() || undefined,
        });
        setGeneratedResult({ activationCode: res.activationCode, payload: res.payload });
        setStatus(res.status);
        setLogs(res.logs || []);
        showToast('تم توليد كود التفعيل وتطبيقه مباشرة على هذا الجهاز.');
        if (onLicenseUpdated) {
          await onLicenseUpdated(res.status);
        }
      } else {
        const res = await api.developerGenerateLicense({
          machineId: genAllowAnyMachine ? '*' : genMachineId.trim().toUpperCase(),
          allowAnyMachine: genAllowAnyMachine,
          licenseType: genLicenseType,
          durationDays: genLicenseType === 'lifetime' ? undefined : genDurationDays,
          expiresAt: genLicenseType !== 'lifetime' && genExpiresAt.trim() ? genExpiresAt.trim() : undefined,
          modules: genModules,
          customerName: genCustomerName.trim() || undefined,
          notes: genNotes.trim() || undefined,
          loginUsername: genLoginUsername.trim() || undefined,
          loginPassword: genLoginPassword.trim() || undefined,
        });
        setGeneratedResult({ activationCode: res.activationCode, payload: res.payload });
        setLogs(res.logs || []);
        showToast('تم توليد كود التفعيل المشفر والموقّع رقمياً بنجاح.');
      }
    } catch (err) {
      showErrorPopup(err, applyDirectly ? 'توليد وتفعيل الترخيص مباشرة' : 'توليد كود التفعيل المشفر');
    } finally {
      setGenerating(false);
    }
  };

  const handleInspectCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inspectInput.trim();
    if (!code) {
      validationError('يرجى إدخال كود التفعيل لفحصه', 'فحص كود التفعيل');
      return;
    }
    try {
      setInspecting(true);
      const res = await api.developerVerifyLicensePreview(code);
      setInspectResult(res);
    } catch (err) {
      showErrorPopup(err, 'فك تشفير وفحص كود التفعيل');
    } finally {
      setInspecting(false);
    }
  };

  const handleConfirmEmergencyAction = async () => {
    if (!pendingEmergencyAction) return;
    try {
      setEmergencyBusy(true);
      const res = await api.developerLicenseEmergencyAction(pendingEmergencyAction);
      setStatus(res.status);
      setLogs(res.logs || []);
      if (onLicenseUpdated) {
        await onLicenseUpdated(res.status);
      }
      const labels: Record<'reset_clock' | 'seed_demo' | 'revoke', string> = {
        reset_clock: 'تمت إعادة ضبط ساعة التحقق المرجعية للنظام بنجاح.',
        seed_demo: 'تمت إعادة تهيئة الترخيص التجريبي (30 يوم) لهذا الجهاز.',
        revoke: 'تم سحب وإيقاف الترخيص المحلي من الجهاز.',
      };
      showToast(labels[pendingEmergencyAction]);
      setPendingEmergencyAction(null);
    } catch (err) {
      showErrorPopup(err, 'تنفيذ إجراء الطوارئ للمطور');
      setPendingEmergencyAction(null);
    } finally {
      setEmergencyBusy(false);
    }
  };

  const filteredLogs = logs.filter((log) => {
    if (logStatusFilter !== 'all' && log.status !== logStatusFilter) return false;
    if (!logSearch.trim()) return true;
    const q = logSearch.toLowerCase();
    return (
      log.event_type.toLowerCase().includes(q) ||
      log.machine_id.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      log.actor_name.toLowerCase().includes(q) ||
      log.code_preview.toLowerCase().includes(q)
    );
  });

  const enabledModulesCount = status ? Object.values(status.modules).filter(Boolean).length : 0;
  const totalModulesCount = status ? Object.keys(status.modules).length : 9;

  return (
    <div className="mx-auto max-w-6xl space-y-6" dir="rtl">
      {toastMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>أمان النظام والتراخيص الأوفلاين</span>
            <span aria-hidden="true">·</span>
            <span>ربط الهردوير (SHA-256)</span>
            <span aria-hidden="true">·</span>
            <span>تشفير AES-256-GCM</span>
          </div>
          <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
            إدارة تراخيص النظام وبصمة الجهاز
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            عرض حالة الترخيص المحلي، نسخ بصمة الهردوير، تفعيل الأكواد المشفرة، مراقبة الوحدات، وسجل الأمان.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {status && (
            <button
              type="button"
              onClick={() => copyText(status.machineId, 'header-machine')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 whitespace-nowrap shrink-0"
              title="نسخ بصمة الجهاز"
            >
              {copiedKey === 'header-machine' ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4 text-[#0B4F9C]" />
              )}
              <span className="font-mono tabular-nums" dir="ltr">
                {status.machineId}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadLicenseData()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B4F9C] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#083D7A] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث الحالة</span>
          </button>
        </div>
      </div>

      {/* Status Alert Banner when Invalid or Developer Bypass */}
      {status && !status.valid && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <div className="text-sm font-bold">
                {status.clockTampered
                  ? 'تنبيه أمني: تم رصد تلاعب بساعة النظام'
                  : status.machineMismatch
                    ? 'تنبيه أمني: عدم تطابق بصمة الجهاز'
                    : status.tamperedStorage
                      ? 'تنبيه أمني: تلف أو تعديل غير مصرح في سجل الترخيص'
                      : status.expired
                        ? 'انتهت صلاحية ترخيص النظام على هذا الجهاز'
                        : 'النظام غير مفعّل على هذا الجهاز'}
              </div>
              <p className="mt-0.5 text-xs text-red-800">{status.blockReason}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <LicensingContactBadge
              phone={status.licensingContactPhone}
              machineId={status.machineId}
              customerName={status.customerName}
              whatsappUrl={status.licensingWhatsappUrl}
              variant="light"
              compact
            />
            {isDeveloper && (
              <div className="flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900 whitespace-nowrap">
                <Unlock className="h-4 w-4 text-amber-700" />
                <span>وضع تجاوز المطور نشط (Developer Override)</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pre-Expiry Warning Banner from Server */}
      {status && status.valid && status.expiringSoon && !status.expired && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <div className="text-sm font-black text-amber-950">
                تنبيه هام من الخادم: ترخيص النظام أوشك على الانتهاء!
              </div>
              <p className="mt-0.5 text-xs font-medium text-amber-900">
                {status.warningMessage ||
                  'تنبيه: أوشك ترخيص النظام على الانتهاء، يرجى المسارعة بالتواصل مع إدارة النظام لتجديد الترخيص وتفادي توقف العمل.'}
              </p>
            </div>
          </div>
          <LicensingContactBadge
            phone={status.licensingContactPhone}
            machineId={status.machineId}
            customerName={status.customerName}
            whatsappUrl={status.licensingWhatsappUrl}
            variant="warning"
            compact
            label="تواصل للتجديد الفوري"
          />
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
            activeTab === 'overview'
              ? 'bg-[#0B4F9C] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <KeyRound className="h-4 w-4" />
          <span>حالة الترخيص والتفعيل</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('modules')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
            activeTab === 'modules'
              ? 'bg-[#0B4F9C] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Lock className="h-4 w-4" />
          <span className="tabular-nums">
            الوحدات المفعلة ({enabledModulesCount}/{totalModulesCount})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
            activeTab === 'logs'
              ? 'bg-[#0B4F9C] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <History className="h-4 w-4" />
          <span className="tabular-nums">سجل التراخيص والأمان ({logs.length})</span>
        </button>

        {isDeveloper && (
          <button
            type="button"
            onClick={() => setActiveTab('developer')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap shrink-0 ${
              activeTab === 'developer'
                ? 'bg-[#F97316] text-white'
                : 'border border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100'
            }`}
          >
            <Wrench className="h-4 w-4" />
            <span>مولد التراخيص وأدوات المطور</span>
          </button>
        )}

        {isDeveloper && onOpenDeveloperGenerator && (
          <button
            type="button"
            onClick={onOpenDeveloperGenerator}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Terminal className="h-4 w-4 text-[#0B4F9C]" />
            <span>فتح بوابة المطور الشاملة</span>
          </button>
        )}
      </div>

      {/* Loading skeleton */}
      {loading && !status ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      ) : status ? (
        <>
          {/* TAB 1: OVERVIEW & ACTIVATION */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left / Main: Current License Summary + Hardware Attributes */}
              <div className="space-y-6 lg:col-span-7">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      {status.valid ? (
                        <ShieldCheck className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-5 w-5 text-red-600" />
                      )}
                      <h2 className="text-base font-bold text-slate-900">تفاصيل الترخيص الحالي</h2>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                        status.valid ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {status.valid ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                      <span>{status.valid ? 'ترخيص ساري وموثق' : 'ترخيص مقيد / غير صالح'}</span>
                    </span>
                  </div>

                  <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <dt className="text-slate-500">نوع الترخيص (Plan)</dt>
                      <dd className="mt-1 text-sm font-bold text-slate-900">
                        {LICENSE_TYPE_LABELS[status.licenseType] || status.licenseType}
                      </dd>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <dt className="text-slate-500">معرّف الترخيص (License ID)</dt>
                      <dd className="mt-1 font-mono text-sm font-bold text-[#0B4F9C]" dir="ltr">
                        {status.licenseId || '—'}
                      </dd>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <dt className="text-slate-500">تاريخ الانتهاء باليوم والساعة</dt>
                      <dd className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900" dir="ltr">
                        {status.licenseType === 'lifetime'
                          ? 'مدى الحياة (Lifetime)'
                          : formatDateTimeAr(status.expiresAt)}
                      </dd>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <dt className="text-slate-500">الوقت المتبقي للصلاحية</dt>
                      <dd className="mt-1 flex items-center gap-1.5 text-sm font-bold tabular-nums text-slate-900">
                        <Clock className="h-4 w-4 text-[#0B4F9C]" />
                        {status.licenseType === 'lifetime' ? (
                          <span>غير محدود</span>
                        ) : status.expired ? (
                          <span className="text-red-600">منتهي الصلاحية</span>
                        ) : status.daysRemaining !== null ? (
                          <span>
                            {status.daysRemaining} يوم و {status.hoursRemaining ?? 0} ساعة
                          </span>
                        ) : (
                          <span>—</span>
                        )}
                      </dd>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <dt className="text-slate-500">الجهة المرخص لها / العميل</dt>
                      <dd className="mt-1 font-semibold text-slate-800">{status.customerName || '—'}</dd>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <dt className="text-slate-500">تم التفعيل بواسطة</dt>
                      <dd className="mt-1 font-semibold text-slate-800">
                        {status.activatedBy || '—'}
                        {status.activatedAt && (
                          <span className="mr-1 font-mono text-[11px] text-slate-500 tabular-nums" dir="ltr">
                            ({formatDateTimeAr(status.activatedAt)})
                          </span>
                        )}
                      </dd>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                      <dt className="text-slate-500">آخر تحقق أمني للترخيص وساعة النظام</dt>
                      <dd className="mt-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-700" dir="ltr">
                          {formatDateTimeAr(status.lastVerifiedAt)}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          حماية تأخير الساعة: {status.clockTampered ? 'مُكتشف تلاعب!' : 'سليمة وموثقة'}
                        </span>
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Hardware Fingerprint Details */}
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-5 w-5 text-[#0B4F9C]" />
                      <h2 className="text-base font-bold text-slate-900">بصمة الجهاز الفعلي (Hardware Fingerprint)</h2>
                    </div>
                    <span className="font-mono text-xs text-slate-500" dir="ltr">
                      SHA-256
                    </span>
                  </div>

                  <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-slate-300 bg-slate-900 p-4 text-white sm:flex-row sm:items-center">
                    <div>
                      <div className="text-[11px] text-slate-300">
                        أرسل هذا المعرّف للمطور لإصدار كود التفعيل الخاص بهذا الجهاز فقط:
                      </div>
                      <div className="mt-1 font-mono text-lg font-bold tracking-wider text-amber-300 tabular-nums" dir="ltr">
                        {status.machineId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(status.machineId, 'card-machine')}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#ea580c] whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'card-machine' ? (
                        <>
                          <Check className="h-4 w-4" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          <span>نسخ بصمة الجهاز</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                    <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-2.5">
                      <Server className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">اللوحة الأم (Motherboard / UUID)</div>
                        <div className="truncate font-mono font-semibold text-slate-800" dir="ltr" title={status.hardwareAttributes.motherboard}>
                          {status.hardwareAttributes.motherboard}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-2.5">
                      <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">المعالج (CPU Serial / ID)</div>
                        <div className="truncate font-mono font-semibold text-slate-800" dir="ltr" title={status.hardwareAttributes.cpu}>
                          {status.hardwareAttributes.cpu}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-2.5">
                      <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">القرص الصلب (Disk / Volume Serial)</div>
                        <div className="truncate font-mono font-semibold text-slate-800" dir="ltr" title={status.hardwareAttributes.disk}>
                          {status.hardwareAttributes.disk}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-2.5">
                      <Network className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">عنوان الشبكة (MAC) والمنصة</div>
                        <div className="truncate font-mono font-semibold text-slate-800" dir="ltr">
                          {status.hardwareAttributes.mac} · {status.hardwareAttributes.platform}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Activate License Form */}
              <div className="space-y-4 lg:col-span-5">
                {activationWelcome && (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 p-4 text-emerald-950 shadow-sm">
                    <div className="flex items-center justify-between gap-2 border-b border-emerald-200 pb-2">
                      <div className="flex items-center gap-2 text-sm font-black text-emerald-900">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>أهلاً بك يا {activationWelcome.customerName}</span>
                      </div>
                      <span className="font-mono text-[11px] font-bold text-emerald-700" dir="ltr">
                        {activationWelcome.licenseId}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-white/90 p-2.5 border border-emerald-200">
                        <div className="text-[10px] text-slate-500">تاريخ انتهاء الترخيص</div>
                        <div className="mt-0.5 font-mono font-bold text-slate-900" dir="ltr">
                          {activationWelcome.licenseType === 'lifetime'
                            ? 'LIFETIME'
                            : formatDateTimeAr(activationWelcome.expiresAt)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/90 p-2.5 border border-emerald-200">
                        <div className="text-[10px] text-slate-500">اسم المستخدم للدخول</div>
                        <div className="mt-0.5 font-mono font-bold text-[#0B4F9C]" dir="ltr">
                          {activationWelcome.username}
                        </div>
                      </div>
                      {activationWelcome.passwordKnown && activationWelcome.passwordDisplay && (
                        <div className="col-span-2 flex items-center justify-between rounded-lg bg-white/90 px-3 py-2 border border-emerald-200">
                          <div>
                            <div className="text-[10px] text-slate-500">كلمة المرور المستخرجة / المعتمدة</div>
                            <div className="font-mono text-xs font-bold text-emerald-800" dir="ltr">
                              {activationWelcome.passwordDisplay}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                `Username: ${activationWelcome.username} | Password: ${activationWelcome.passwordDisplay}`,
                                'welcome-creds',
                              )
                            }
                            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                          >
                            {copiedKey === 'welcome-creds' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedKey === 'welcome-creds' ? 'تم النسخ' : 'نسخ البيانات'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                    <FileCheck2 className="h-5 w-5 text-[#0B4F9C]" />
                    <h2 className="text-base font-bold text-slate-900">تفعيل أو ترقية كود الترخيص</h2>
                  </div>

                  {!canActivate ? (
                    <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
                      إدخال أكواد التفعيل مقتصر على المدير العام أو مالك الصيدلية أو مطور النظام. يرجى تزويد الإدارة ببصمة الجهاز الظاهرة أعلاه.
                    </div>
                  ) : (
                    <form onSubmit={handleActivate} noValidate className="mt-4 space-y-4">
                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-slate-700">
                          هل لديك كود تفعيل من المطور؟ أدخله هنا لتفعيل الجهاز
                        </label>
                        <textarea
                          rows={5}
                          dir="ltr"
                          value={activationInput}
                          onChange={(e) => setActivationInput(e.target.value)}
                          placeholder="OMNI-LIC1.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx..."
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-[#0B4F9C] focus:bg-white focus:outline-none"
                        />
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                          يقوم الخادم بقراءة الكود المشفر، التحقق من التوقيع الرقمي وتطابق بصمة الجهاز وتاريخ الصلاحية ثم حفظه مشفراً فوراً.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={activating}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B4F9C] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#083D7A] disabled:opacity-60"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>{activating ? 'جاري فك التشفير والتحقق...' : 'تحقق وتفعيل الترخيص'}</span>
                      </button>
                    </form>
                  )}

                  <div className="mt-4">
                    <LicensingContactBadge
                      phone={status.licensingContactPhone}
                      machineId={status.machineId}
                      customerName={status.customerName}
                      whatsappUrl={status.licensingWhatsappUrl}
                      variant="light"
                    />
                  </div>

                  <div className="mt-4 border-t border-slate-200 pt-3.5 text-xs text-slate-600">
                    <div className="font-bold text-slate-800">ضمانات الحماية الأوفلاين المفعلة:</div>
                    <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed">
                      <li>• ربط مزدوج ببصمة اللوحة الأم والمعالج والقرص وعنوان الشبكة.</li>
                      <li>• حفظ حالة التفعيل مشفرة بـ AES-256-GCM + HMAC-SHA256 مرتبطة بالجهاز.</li>
                      <li>• كشف تلقائي لأي محاولة لتأخير ساعة نظام التشغيل (Clock Tampering).</li>
                      <li>• تنبيه استباقي من الخادم قبل انتهاء الترخيص لتسريع التواصل والتجديد.</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MODULES RESTRICTION */}
          {activeTab === 'modules' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">صلاحيات ووحدات النظام المفعلة</h2>
                  <p className="text-xs text-slate-500">
                    يتم قفل أو فتح أقسام النظام ومسارات الـ API تلقائياً حسب الصلاحيات المشفرة داخل كود الترخيص الحالي.
                  </p>
                </div>
                <span className="text-xs font-bold tabular-nums text-[#0B4F9C]">
                  مفعّل: {enabledModulesCount} من {totalModulesCount} وحدات
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(Object.keys(status.modules) as LicenseModuleKey[]).map((key) => {
                  const enabled = Boolean(status.modules[key]);
                  const def = moduleDefs?.[key];
                  return (
                    <div
                      key={key}
                      className={`flex flex-col justify-between rounded-lg border p-4 ${
                        enabled ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">{def?.label || key}</span>
                          {enabled ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 whitespace-nowrap shrink-0">
                              <Unlock className="h-3.5 w-3.5" />
                              <span>مفعّلة</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 whitespace-nowrap shrink-0">
                              <Lock className="h-3.5 w-3.5" />
                              <span>مقفولة</span>
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">{def?.description || ''}</p>
                      </div>
                      <div className="mt-3 border-t border-slate-200/70 pt-2 font-mono text-[11px] text-slate-500" dir="ltr">
                        module: {key}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: LICENSE AUDIT LOGS */}
          {activeTab === 'logs' && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-bold text-slate-900">سجل التراخيص ومحاولات التفعيل والأمان</h2>
                  <p className="text-xs text-slate-500">
                    توثيق كامل لجميع محاولات التفعيل الناجحة والمرفوضة وتنبيهات التلاعب بالوقت أو بصمة الجهاز.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="بحث في السجل..."
                      className="rounded-lg border border-slate-300 py-1.5 pr-8 pl-3 text-xs focus:border-[#0B4F9C] focus:outline-none"
                    />
                  </div>
                  <select
                    value={logStatusFilter}
                    onChange={(e) =>
                      setLogStatusFilter(e.target.value as 'all' | 'success' | 'blocked' | 'error' | 'warning' | 'info')
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    <option value="all">جميع الحالات</option>
                    <option value="success">ناجح</option>
                    <option value="blocked">محظور</option>
                    <option value="error">خطأ</option>
                    <option value="warning">تحذير</option>
                    <option value="info">معلومات</option>
                  </select>
                </div>
              </div>

              <div className="max-h-[520px] overflow-auto">
                <table className="w-full text-right text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">الحدث</th>
                      <th className="px-4 py-2.5">الحالة</th>
                      <th className="px-4 py-2.5">بصمة الجهاز</th>
                      <th className="px-4 py-2.5">معاينة الكود</th>
                      <th className="px-4 py-2.5">التفاصيل</th>
                      <th className="px-4 py-2.5">بواسطة</th>
                      <th className="px-4 py-2.5">التاريخ والوقت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-400">
                          لا توجد سجلات مطابقة لمعايير البحث الحالية.
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">#{log.id}</td>
                          <td className="px-4 py-2.5 font-mono font-semibold text-slate-800" dir="ltr">
                            {log.event_type}
                          </td>
                          <td className="px-4 py-2.5 font-bold">
                            {log.status === 'success' && <span className="text-emerald-700">ناجح</span>}
                            {log.status === 'blocked' && <span className="text-red-700">محظور</span>}
                            {log.status === 'error' && <span className="text-red-600">خطأ</span>}
                            {log.status === 'warning' && <span className="text-amber-700">تحذير</span>}
                            {log.status === 'info' && <span className="text-sky-700">توليد / معلومة</span>}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700" dir="ltr">
                            {log.machine_id || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500" dir="ltr">
                            {log.code_preview || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{log.details}</td>
                          <td className="px-4 py-2.5 font-semibold text-slate-800">{log.actor_name}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500" dir="ltr">
                            {String(log.created_at || '').slice(0, 19).replace('T', ' ')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: DEVELOPER LICENSE GENERATOR & EMERGENCY OVERRIDE */}
          {activeTab === 'developer' && isDeveloper && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Generator Form */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-[#F97316]" />
                      <h2 className="text-base font-bold text-slate-900">مولد أكواد التفعيل الرئيسي (Developer Utility)</h2>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-slate-500" dir="ltr">
                      AES-256-GCM + HMAC
                    </span>
                  </div>

                  <div className="mt-4 space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-700">بصمة جهاز العميل المستهدف</label>
                          <button
                            type="button"
                            onClick={() => {
                              setGenAllowAnyMachine(false);
                              setGenMachineId(status.machineId);
                            }}
                            className="text-[11px] font-bold text-[#0B4F9C] hover:underline"
                          >
                            استخدام بصمة هذا الجهاز
                          </button>
                        </div>
                        <input
                          type="text"
                          dir="ltr"
                          disabled={genAllowAnyMachine}
                          value={genAllowAnyMachine ? '*' : genMachineId}
                          onChange={(e) => setGenMachineId(e.target.value.toUpperCase())}
                          placeholder="OMNI-XXXX-XXXX-XXXX"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs disabled:bg-slate-100"
                        />
                        <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-600">
                          <input
                            type="checkbox"
                            checked={genAllowAnyMachine}
                            onChange={(e) => setGenAllowAnyMachine(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                          <span>رخصة رئيسية مفتوحة لجميع الأجهزة (*)</span>
                        </label>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">نوع الترخيص (License Plan)</label>
                        <select
                          value={genLicenseType}
                          onChange={(e) => {
                            const val = e.target.value as LicenseType;
                            setGenLicenseType(val);
                            if (val === 'demo') setGenDurationDays(14);
                            else if (val === 'monthly') setGenDurationDays(30);
                            else if (val === 'annual') setGenDurationDays(365);
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                        >
                          <option value="demo">تجريبي (Demo)</option>
                          <option value="monthly">شهري (Monthly)</option>
                          <option value="annual">سنوي (Annual)</option>
                          <option value="lifetime">دائم مدى الحياة (Lifetime)</option>
                        </select>
                      </div>
                    </div>

                    {genLicenseType !== 'lifetime' && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-bold text-slate-700">مدة الصلاحية (بالأيام)</label>
                          <input
                            type="number"
                            min={1}
                            max={3650}
                            dir="ltr"
                            value={genDurationDays}
                            onChange={(e) => setGenDurationDays(Math.max(1, Number(e.target.value) || 30))}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-slate-700">
                            أو تحديد تاريخ انتهاء مخصص (اختياري)
                          </label>
                          <input
                            type="date"
                            dir="ltr"
                            value={genExpiresAt}
                            onChange={(e) => setGenExpiresAt(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">اسم العميل / الصيدلية</label>
                        <input
                          type="text"
                          value={genCustomerName}
                          onChange={(e) => setGenCustomerName(e.target.value)}
                          placeholder="مثال: صيدلية الشفاء الحديثة"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">ملاحظات الترخيص</label>
                        <input
                          type="text"
                          value={genNotes}
                          onChange={(e) => setGenNotes(e.target.value)}
                          placeholder="باقة شاملة / فرع رئيسي..."
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-sky-200 bg-sky-50/50 p-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          اسم مستخدم العميل المضمن بالكود (اختياري)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={genLoginUsername}
                          onChange={(e) => setGenLoginUsername(e.target.value)}
                          placeholder="مثال: admin1 أو pharmacy_owner"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                          كلمة المرور المضمنة بالكود (اختياري)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={genLoginPassword}
                          onChange={(e) => setGenLoginPassword(e.target.value)}
                          placeholder="تُنشأ أو تُحدث تلقائياً عند التفعيل"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                    </div>

                    {/* Modules Selection */}
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">الوحدات والصلاحيات المضمنة في الكود</span>
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setGenModules({ ...ALL_MODULES_TRUE })}
                            className="font-bold text-[#0B4F9C] hover:underline"
                          >
                            تحديد الكل
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() =>
                              setGenModules({
                                pos: true,
                                inventories: true,
                                warehouses: false,
                                purchasing: false,
                                clinical: false,
                                accounting: false,
                                hr: false,
                                reports: false,
                                enterprise: false,
                              })
                            }
                            className="font-bold text-slate-600 hover:underline"
                          >
                            الأساسية فقط
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {(Object.keys(ALL_MODULES_TRUE) as LicenseModuleKey[]).map((key) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 hover:border-[#0B4F9C]"
                          >
                            <input
                              type="checkbox"
                              checked={genModules[key]}
                              onChange={(e) =>
                                setGenModules((prev) => ({
                                  ...prev,
                                  [key]: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B4F9C]"
                            />
                            <span className="truncate">{moduleDefs?.[key]?.label || key}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => void handleDeveloperGenerate(false)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#0B4F9C] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#083D7A] disabled:opacity-60"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>{generating ? 'جاري التوليد...' : 'توليد كود التفعيل المشفر'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => void handleDeveloperGenerate(true)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#ea580c] disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>توليد وتفعيل مباشر على هذا الجهاز</span>
                      </button>
                    </div>

                    {generatedResult && (
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-emerald-900">
                            كود التفعيل المُصدَر ({String(generatedResult.payload.licenseId || '')}):
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(generatedResult.activationCode, 'gen-code')}
                            className="inline-flex items-center gap-1.5 rounded bg-emerald-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                          >
                            {copiedKey === 'gen-code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedKey === 'gen-code' ? 'تم النسخ' : 'نسخ الكود'}</span>
                          </button>
                        </div>
                        <div
                          className="mt-2 select-all break-all rounded border border-emerald-200 bg-white p-2.5 font-mono text-[11px] text-slate-900"
                          dir="ltr"
                        >
                          {generatedResult.activationCode}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Code Inspector + Emergency Overrides */}
                <div className="space-y-6 lg:col-span-5">
                  {/* Code Inspector */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                      <Terminal className="h-5 w-5 text-[#0B4F9C]" />
                      <h2 className="text-base font-bold text-slate-900">فاحص وفك تشفير الأكواد (Code Inspector)</h2>
                    </div>

                    <form onSubmit={handleInspectCode} className="mt-4 space-y-3">
                      <textarea
                        rows={4}
                        dir="ltr"
                        value={inspectInput}
                        onChange={(e) => setInspectInput(e.target.value)}
                        placeholder="الصق كود OMNI-LIC1... لقراءة محتواه المشفر والتحقق من توقيعه دون تفعيله"
                        className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs focus:border-[#0B4F9C] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={inspecting}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        <Search className="h-4 w-4" />
                        <span>{inspecting ? 'جاري فك التشفير...' : 'فحص وفك تشفير الكود'}</span>
                      </button>
                    </form>

                    {inspectResult && (
                      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                        {!inspectResult.validFormat || !inspectResult.validSignature || !inspectResult.payload ? (
                          <div className="flex items-start gap-2 text-red-700">
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{inspectResult.error || 'الكود غير صالح'}</span>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between font-bold text-emerald-700">
                              <span>التوقيع الرقمي والتشفير صحيحان</span>
                              <span>
                                {inspectResult.machineMatches ? 'يطابق هذا الجهاز' : 'مخصص لجهاز آخر'}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 border-t border-slate-200 pt-2 text-[11px]">
                              <div>المعرّف: {inspectResult.payload.licenseId}</div>
                              <div dir="ltr" className="font-mono">
                                {inspectResult.payload.machineId}
                              </div>
                              <div>النوع: {LICENSE_TYPE_LABELS[inspectResult.payload.licenseType]}</div>
                              <div dir="ltr" className="font-mono">
                                {inspectResult.payload.expiresAt
                                  ? formatDateTimeAr(inspectResult.payload.expiresAt)
                                  : 'Lifetime'}
                              </div>
                              {inspectResult.payload.loginUsername && (
                                <div className="col-span-2 font-mono text-[#0B4F9C]" dir="ltr">
                                  Embedded User: {inspectResult.payload.loginUsername}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Emergency Developer Override Actions */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                      <ShieldAlert className="h-5 w-5 text-amber-600" />
                      <h2 className="text-base font-bold text-slate-900">أدوات الطوارئ والصيانة للمطور</h2>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">
                      حساب المطور (<code className="font-mono text-[#0B4F9C]">developer</code>) يمتلك صلاحية تجاوز القيود لإجراء الصيانة أو إعادة ضبط التوقيت المرجعي.
                    </p>

                    <div className="mt-4 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => setPendingEmergencyAction('reset_clock')}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
                      >
                        <span className="flex items-center gap-2">
                          <Clock className="h-4 w-4 text-[#0B4F9C]" />
                          <span>إعادة ضبط ساعة التحقق المرجعية (Reset Clock Watermark)</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingEmergencyAction('seed_demo')}
                        className="flex w-full items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                      >
                        <span className="flex items-center gap-2">
                          <RotateCcw className="h-4 w-4 text-amber-700" />
                          <span>إعادة تهيئة رخصة تجريبية (30 يوم) لهذا الجهاز</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingEmergencyAction('revoke')}
                        className="flex w-full items-center justify-between rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800 transition hover:bg-red-100"
                      >
                        <span className="flex items-center gap-2">
                          <XCircle className="h-4 w-4 text-red-600" />
                          <span>سحب وتعطيل الترخيص المحلي (Revoke License)</span>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}

      <ConfirmModal
        open={Boolean(pendingEmergencyAction)}
        title="تأكيد إجراء صيانة المطور"
        message={
          pendingEmergencyAction === 'revoke'
            ? 'سيتم حذف الترخيص المحلي الحالي ومنع باقي المستخدمين من الدخول لحين إدخال كود تفعيل جديد (حساب المطور يظل متاحاً). هل تريد المتابعة؟'
            : pendingEmergencyAction === 'seed_demo'
              ? 'سيتم استبدال الترخيص الحالي برخصة تجريبية لمدة 30 يوماً مرتبطة ببصمة هذا الجهاز. هل تريد المتابعة؟'
              : 'سيتم تحديث البصمة الزمنية المرجعية إلى التوقيت الحالي للجهاز لإزالة قفل التلاعب بالساعة. هل تريد المتابعة؟'
        }
        confirmLabel="تأكيد التنفيذ"
        variant={pendingEmergencyAction === 'revoke' ? 'danger' : 'warning'}
        busy={emergencyBusy}
        onConfirm={handleConfirmEmergencyAction}
        onCancel={() => setPendingEmergencyAction(null)}
      />
    </div>
  );
};
