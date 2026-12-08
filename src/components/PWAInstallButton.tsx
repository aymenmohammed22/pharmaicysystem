import React, { useState } from 'react';
import { usePWAInstall, useOnlineStatus } from '../utils/usePWAInstall';
import { Download, WifiOff, Smartphone } from 'lucide-react';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const isOnline = useOnlineStatus();

  return (
    <>
      {!isOnline && (
        <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400">
          <WifiOff className="w-3.5 h-3.5 animate-pulse" />
          <span>غير متصل</span>
        </div>
      )}

      {isInstalled ? (
        <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <Smartphone className="w-3.5 h-3.5" />
          <span>التطبيق مثبت</span>
        </div>
      ) : isInstallable ? (
        <button
          onClick={install}
          className="flex items-center gap-1.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white px-3 py-1.5 text-xs font-medium shadow-sm transition"
          title="تثبيت التطبيق على الهاتف أو الكمبيوتر للعمل بدون إنترنت ولقراءة الباركود"
        >
          <Download className="w-3.5 h-3.5" />
          <span>تثبيت التطبيق (PWA)</span>
        </button>
      ) : isIOS ? (
        <>
          <button
            onClick={() => setShowIOSGuide(true)}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200 px-3 py-1.5 text-xs font-medium shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تثبيت على آيفون</span>
          </button>

          {showIOSGuide && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
              <div className="grid w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 text-right sm:grid-cols-12" dir="rtl">
                <div className="flex flex-col justify-between bg-[#0B4F9C] p-5 text-white sm:col-span-5">
                  <div>
                    <Smartphone className="h-8 w-8 text-sky-200" />
                    <h3 className="mt-3 text-base font-black">تثبيت التطبيق على آيفون / آيباد</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-sky-100">
                      حوّل النظام إلى تطبيق مستقل على شاشتك الرئيسية بـ 3 خطوات سريعة.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowIOSGuide(false)}
                    className="mt-4 w-full rounded-xl bg-white/15 py-2 text-xs font-bold text-white transition hover:bg-white/25"
                  >
                    فهمت، إغلاق
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 p-5 sm:col-span-7">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200">
                    1. اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح سفاري.
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200">
                    2. انزل لأسفل واضغط على <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200">
                    3. اضغط <strong>إضافة</strong> لتثبيت النظام والعمل بكفاءة عالية.
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}
    </>
  );
};
