import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Copy,
  Check,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  Search,
  RefreshCw,
  Clock,
  Lock,
  Unlock,
  RotateCcw,
  Trash2,
  Zap,
  CircuitBoard,
} from 'lucide-react';
import { api } from '../api';
import { showErrorPopup, validationError } from '../lib/errorPopup';
import type {
  LicenseLogRecord,
  LicenseModuleKey,
  LicenseModulesMap,
  LicenseType,
  SystemLicenseStatus,
} from '../types';

interface DeveloperLicenseGeneratorPanelProps {
  onLicenseUpdated?: (status: SystemLicenseStatus) => void;
  onShowToast?: (msg: string) => void;
}

const DEFAULT_MODULES: LicenseModulesMap = {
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

const CORE_ONLY_MODULES: LicenseModulesMap = {
  pos: true,
  inventories: true,
  warehouses: false,
  purchasing: true,
  clinical: false,
  accounting: false,
  hr: false,
  reports: true,
  enterprise: false,
};

export const DeveloperLicenseGeneratorPanel: React.FC<DeveloperLicenseGeneratorPanelProps> = ({
  onLicenseUpdated,
  onShowToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [currentStatus, setCurrentStatus] = useState<SystemLicenseStatus | null>(null);
  const [moduleDefs, setModuleDefs] = useState<
    Record<LicenseModuleKey, { label: string; description: string }> | null
  >(null);
  const [logs, setLogs] = useState<LicenseLogRecord[]>([]);

  // Generator Form
  const [targetMachineId, setTargetMachineId] = useState('');
  const [allowAnyMachine, setAllowAnyMachine] = useState(false);
  const [licenseType, setLicenseType] = useState<LicenseType>('annual');
  const [durationDays, setDurationDays] = useState(365);
  const [customExpiresAt, setCustomExpiresAt] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [modules, setModules] = useState<LicenseModulesMap>({ ...DEFAULT_MODULES });
  const [generating, setGenerating] = useState(false);
  const [generatedCode, setGeneratedCode] = useState('');
  const [generatedPayload, setGeneratedPayload] = useState<Record<string, unknown> | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Inspector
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

  const [emergencyBusy, setEmergencyBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getSystemLicenseStatus();
      setCurrentStatus(res.status);
      setModuleDefs(res.moduleDefinitions);
      setLogs(res.logs || []);
      setTargetMachineId((prev) => prev || res.status.machineId);
      onLicenseUpdated?.(res.status);
    } catch (err) {
      showErrorPopup(err, 'تحميل حالة التراخيص للمطور');
    } finally {
      setLoading(false);
    }
  }, [onLicenseUpdated]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleLicenseTypeChange = (next: LicenseType) => {
    setLicenseType(next);
    if (next === 'demo') setDurationDays(30);
    else if (next === 'monthly') setDurationDays(30);
    else if (next === 'annual') setDurationDays(365);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowAnyMachine && !targetMachineId.trim()) {
      validationError(
        'يرجى إدخال بصمة جهاز العميل (Machine ID) أو تفعيل خيار الترخيص الشامل',
        'مولد التراخيص الرئيسي',
      );
      return;
    }
    try {
      setGenerating(true);
      const res = await api.developerGenerateLicense({
        machineId: targetMachineId.trim(),
        allowAnyMachine,
        licenseType,
        durationDays: licenseType === 'lifetime' ? undefined : durationDays,
        expiresAt: licenseType === 'lifetime' ? null : customExpiresAt.trim() || undefined,
        modules,
        customerName: customerName.trim(),
        notes: notes.trim(),
        loginUsername: loginUsername.trim() || undefined,
        loginPassword: loginPassword.trim() || undefined,
      });
      setGeneratedCode(res.activationCode);
      setGeneratedPayload(res.payload);
      setLogs(res.logs || []);
      onShowToast?.('تم توليد كود التفعيل المشفر والموقع رقمياً بنجاح');
    } catch (err) {
      showErrorPopup(err, 'توليد كود التفعيل');
    } finally {
      setGenerating(false);
    }
  };

  const handleApplyDirect = async () => {
    try {
      setGenerating(true);
      const res = await api.developerApplyDirectLicense({
        licenseType,
        durationDays: licenseType === 'lifetime' ? undefined : durationDays,
        expiresAt: licenseType === 'lifetime' ? null : customExpiresAt.trim() || undefined,
        modules,
        customerName: customerName.trim() || 'تفعيل مباشر من المطور',
        notes: notes.trim(),
        loginUsername: loginUsername.trim() || undefined,
        loginPassword: loginPassword.trim() || undefined,
      });
      setGeneratedCode(res.activationCode);
      setGeneratedPayload(res.payload);
      setCurrentStatus(res.status);
      setLogs(res.logs || []);
      onLicenseUpdated?.(res.status);
      onShowToast?.('تم توليد وتفعيل الرخصة مباشرة على هذا الجهاز بنجاح');
    } catch (err) {
      showErrorPopup(err, 'التفعيل المباشر للترخيص');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyCode = async () => {
    if (!generatedCode) return;
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      showErrorPopup(new Error('تعذر نسخ الكود إلى الحافظة'), 'نسخ كود التفعيل');
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectInput.trim()) {
      validationError('يرجى لصق كود التفعيل لفحصه وفك تشفيره', 'فحص كود التفعيل');
      return;
    }
    try {
      setInspecting(true);
      const res = await api.developerVerifyLicensePreview(inspectInput.trim());
      setInspectResult(res);
    } catch (err) {
      showErrorPopup(err, 'فحص كود التفعيل');
    } finally {
      setInspecting(false);
    }
  };

  const handleEmergencyAction = async (action: 'reset_clock' | 'seed_demo' | 'revoke') => {
    try {
      setEmergencyBusy(true);
      const res = await api.developerLicenseEmergencyAction(action);
      setCurrentStatus(res.status);
      setLogs(res.logs || []);
      onLicenseUpdated?.(res.status);
      onShowToast?.(
        action === 'reset_clock'
          ? 'تمت إعادة ضبط ساعة التحقق المرجعية بنجاح'
          : action === 'seed_demo'
            ? 'تمت تهيئة رخصة تجريبية جديدة (30 يوم) بنجاح'
            : 'تم إيقاف وسحب الترخيص المحلي (حساب المطور مستثنى بوضع Bypass)',
      );
    } catch (err) {
      showErrorPopup(err, 'تنفيذ إجراء طوارئ للمطور');
    } finally {
      setEmergencyBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Current Device & Emergency Override Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <CircuitBoard className="h-5 w-5 text-[#0B4F9C]" />
              <div>
                <h3 className="text-sm font-black text-slate-900">حالة الترخيص المحلي على هذا الجهاز</h3>
                <p className="text-[11px] text-slate-500">
                  بصمة الجهاز الحالية:{' '}
                  <span className="font-mono font-bold text-[#0B4F9C]" dir="ltr">
                    {currentStatus?.machineId || '—'}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-3 py-1 text-xs font-black ${
                  currentStatus?.valid ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                }`}
              >
                {currentStatus?.valid ? 'الترخيص ساري' : 'غير ساري / موقوف'}
              </span>
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                title="تحديث"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-lg bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">معرف الرخصة</div>
              <div className="mt-0.5 font-mono font-bold text-slate-800" dir="ltr">
                {currentStatus?.licenseId || '—'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">النوع</div>
              <div className="mt-0.5 font-bold text-[#0B4F9C]">{currentStatus?.licenseType || '—'}</div>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">الانتهاء</div>
              <div className="mt-0.5 font-mono font-bold text-slate-800" dir="ltr">
                {currentStatus?.licenseType === 'lifetime'
                  ? 'LIFETIME'
                  : currentStatus?.expiresAt
                    ? currentStatus.expiresAt.slice(0, 16).replace('T', ' ')
                    : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5">
              <div className="text-[10px] text-slate-500">الوحدات المفعلة</div>
              <div className="mt-0.5 font-bold text-emerald-700">
                {currentStatus
                  ? `${Object.values(currentStatus.modules).filter(Boolean).length} / ${Object.keys(currentStatus.modules).length}`
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Emergency Override Actions */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-xs font-black text-amber-950">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <span>أدوات الطوارئ وتجاوز القيود للمطور</span>
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-amber-900">
            يمتلك حساب المطور (<code className="font-mono font-bold">developer</code>) صلاحية Root Access لتجاوز قفل الترخيص ومعالجة الساعة أو اختبار الحظر.
          </p>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              disabled={emergencyBusy}
              onClick={() => void handleEmergencyAction('reset_clock')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>إعادة ضبط ساعة التحقق (Reset Clock)</span>
            </button>
            <button
              type="button"
              disabled={emergencyBusy}
              onClick={() => void handleEmergencyAction('seed_demo')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>تفعيل رخصة Demo 30 يوم</span>
            </button>
            <button
              type="button"
              disabled={emergencyBusy}
              onClick={() => void handleEmergencyAction('revoke')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>سحب / تعطيل الترخيص المحلي (للاختبار)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Master License Generator Form */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#F97316]" />
            <div>
              <h3 className="text-sm font-black text-slate-900">مولد التراخيص الرئيسي (Master License Generator Utility)</h3>
              <p className="text-[11px] text-slate-500">
                توليد وتوقيع أكواد تفعيل مشفرة بـ AES-256-GCM + HMAC-SHA256 مرتبطة ببصمة جهاز العميل والوحدات المحددة
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">بصمة جهاز العميل (Machine ID)</label>
                {currentStatus?.machineId && (
                  <button
                    type="button"
                    onClick={() => {
                      setAllowAnyMachine(false);
                      setTargetMachineId(currentStatus.machineId);
                    }}
                    className="text-[10px] font-bold text-[#0B4F9C] hover:underline"
                  >
                    استخدام بصمة هذا الجهاز
                  </button>
                )}
              </div>
              <input
                type="text"
                dir="ltr"
                disabled={allowAnyMachine}
                value={allowAnyMachine ? '*' : targetMachineId}
                onChange={(e) => setTargetMachineId(e.target.value.toUpperCase())}
                placeholder="OMNI-XXXX-XXXX-XXXX"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-xs uppercase focus:border-[#0B4F9C] focus:outline-none disabled:bg-slate-100"
              />
              <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={allowAnyMachine}
                  onChange={(e) => setAllowAnyMachine(e.target.checked)}
                  className="h-3.5 w-3.5 rounded"
                />
                <span>ترخيص عام غير مرتبط بجهاز محدد (*)</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">نوع الباقة / الترخيص</label>
              <select
                value={licenseType}
                onChange={(e) => handleLicenseTypeChange(e.target.value as LicenseType)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs font-semibold"
              >
                <option value="demo">تجريبي (Demo)</option>
                <option value="monthly">شهري (Monthly)</option>
                <option value="annual">سنوي (Annual)</option>
                <option value="lifetime">دائم مدى الحياة (Lifetime)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">
                {licenseType === 'lifetime' ? 'الصلاحية' : 'المدة بالأيام أو تاريخ انتهاء محدد'}
              </label>
              {licenseType === 'lifetime' ? (
                <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs font-bold text-emerald-700">
                  مفتوح مدى الحياة (بدون تاريخ انتهاء)
                </div>
              ) : (
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={durationDays}
                    onChange={(e) => {
                      setDurationDays(Math.max(1, Number(e.target.value) || 30));
                      setCustomExpiresAt('');
                    }}
                    placeholder="أيام"
                    className="w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
                  />
                  <input
                    type="date"
                    dir="ltr"
                    value={customExpiresAt}
                    onChange={(e) => setCustomExpiresAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">اسم الصيدلية / العميل</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="مثال: صيدلية الشفاء الحديثة"
                className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700">ملاحظات الترخيص</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="رقم العقد أو تفاصيل النسخة..."
                className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">اسم مستخدم الدخول المضمن (اختياري)</label>
              <input
                type="text"
                dir="ltr"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="admin1"
                className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700">كلمة المرور المضمنة للعميل (اختياري)</label>
              <input
                type="text"
                dir="ltr"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="تُظهر في شاشة الترحيب وتُحدّث تلقائياً للعميل عند التفعيل"
                className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
              />
            </div>
          </div>

          {/* Module Toggles */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-800">تحديد الوحدات المفعّلة داخل الكود المشفر</span>
              <div className="flex gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setModules({ ...DEFAULT_MODULES })}
                  className="rounded border border-emerald-300 bg-white px-2.5 py-0.5 font-bold text-emerald-700 hover:bg-emerald-50"
                >
                  تفعيل جميع الوحدات
                </button>
                <button
                  type="button"
                  onClick={() => setModules({ ...CORE_ONLY_MODULES })}
                  className="rounded border border-amber-300 bg-white px-2.5 py-0.5 font-bold text-amber-800 hover:bg-amber-50"
                >
                  الباقة الأساسية فقط (POS + المخزون + المشتريات)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(DEFAULT_MODULES) as LicenseModuleKey[]).map((key) => {
                const checked = modules[key];
                const label = moduleDefs?.[key]?.label || key;
                return (
                  <label
                    key={key}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border p-2.5 text-xs transition ${
                      checked
                        ? 'border-emerald-300 bg-white text-slate-900'
                        : 'border-slate-200 bg-slate-100 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setModules((prev) => ({ ...prev, [key]: e.target.checked }))}
                        className="h-4 w-4 rounded text-[#0B4F9C]"
                      />
                      <span className="font-bold">{label}</span>
                    </div>
                    {checked ? (
                      <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleApplyDirect()}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <Zap className="h-4 w-4" />
              <span>توليد وتفعيل مباشرة على هذا الجهاز</span>
            </button>
            <button
              type="submit"
              disabled={generating}
              className="flex items-center gap-1.5 rounded-xl bg-[#0B4F9C] px-5 py-2 text-xs font-bold text-white shadow hover:bg-[#083D7A] disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              <span>{generating ? 'جاري التشفير والتوقيع...' : 'توليد كود التفعيل المشفر'}</span>
            </button>
          </div>
        </form>

        {/* Generated Code Output */}
        {generatedCode && (
          <div className="mt-4 space-y-2 rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-900">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>كود التفعيل المشفر الجاهز للإرسال للعميل</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? 'تم النسخ!' : 'نسخ كود التفعيل'}</span>
              </button>
            </div>
            <div
              dir="ltr"
              className="break-all rounded-lg border border-emerald-200 bg-white p-3 font-mono text-xs text-slate-800 select-all"
            >
              {generatedCode}
            </div>
            {generatedPayload && (
              <div className="flex flex-wrap gap-3 text-[11px] text-emerald-900">
                <span>
                  المعرف: <strong className="font-mono">{String(generatedPayload.licenseId || '')}</strong>
                </span>
                <span>
                  الجهاز: <strong className="font-mono">{String(generatedPayload.machineId || '')}</strong>
                </span>
                <span>
                  النوع: <strong>{String(generatedPayload.licenseType || '')}</strong>
                </span>
                <span>
                  الانتهاء:{' '}
                  <strong className="font-mono">
                    {generatedPayload.expiresAt
                      ? String(generatedPayload.expiresAt).slice(0, 16).replace('T', ' ')
                      : 'LIFETIME'}
                  </strong>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Encrypted Activation Code Inspector */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <Search className="h-4 w-4 text-[#0B4F9C]" />
          <h3 className="text-sm font-black text-slate-900">أداة فحص وفك تشفير كود التفعيل (Code Inspector)</h3>
        </div>
        <form onSubmit={handleInspect} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            dir="ltr"
            value={inspectInput}
            onChange={(e) => setInspectInput(e.target.value)}
            placeholder="الصق أي كود تفعيل OMNI-LIC1... لفحص محتوياته المشفرة وتوقيعه الرقمي"
            className="flex-1 rounded-lg border border-slate-300 p-2 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={inspecting}
            className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-900 disabled:opacity-50"
          >
            {inspecting ? 'جاري الفك...' : 'فك التشفير والفحص'}
          </button>
        </form>

        {inspectResult && (
          <div
            className={`mt-3 rounded-lg border p-3 text-xs ${
              inspectResult.validFormat && inspectResult.validSignature
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {!inspectResult.validFormat || !inspectResult.validSignature || !inspectResult.payload ? (
              <div className="font-bold">{inspectResult.error || 'كود غير صالح'}</div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3 font-bold">
                  <span>التوقيع الرقمي: سليم ✓</span>
                  <span>
                    تطابق الجهاز الحالي:{' '}
                    {inspectResult.machineMatches ? (
                      <span className="text-emerald-700">مطابق ✓</span>
                    ) : (
                      <span className="text-amber-700">لجهاز آخر ({inspectResult.payload.machineId})</span>
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    ID: <span className="font-mono font-bold">{inspectResult.payload.licenseId}</span>
                  </div>
                  <div>
                    Type: <span className="font-bold">{inspectResult.payload.licenseType}</span>
                  </div>
                  <div>
                    Machine: <span className="font-mono font-bold">{inspectResult.payload.machineId}</span>
                  </div>
                  <div>
                    Expires:{' '}
                    <span className="font-mono font-bold">
                      {inspectResult.payload.expiresAt
                        ? inspectResult.payload.expiresAt.slice(0, 16).replace('T', ' ')
                        : 'LIFETIME'}
                    </span>
                  </div>
                  {inspectResult.payload.loginUsername && (
                    <div className="col-span-2 font-mono text-[#0B4F9C]" dir="ltr">
                      Embedded Login: {inspectResult.payload.loginUsername}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent License Logs */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black text-slate-800">
          سجل أحداث التراخيص والأمان ({logs.length})
        </div>
        <div className="max-h-72 overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="px-3 py-2">الحدث</th>
                <th className="px-3 py-2">الحالة</th>
                <th className="px-3 py-2">الجهاز</th>
                <th className="px-3 py-2">التفاصيل</th>
                <th className="px-3 py-2">الوقت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.slice(0, 25).map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-mono font-semibold text-[#0B4F9C]">{l.event_type}</td>
                  <td className="px-3 py-2 font-bold">{l.status}</td>
                  <td className="px-3 py-2 font-mono text-[11px]" dir="ltr">
                    {l.machine_id}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{l.details}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500" dir="ltr">
                    {String(l.created_at || '').slice(0, 19).replace('T', ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
