import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const shortcuts = [
    { key: 'Alt + 1', desc: 'الانتقال إلى لوحة التحكم والتنبيهات' },
    { key: 'Alt + 2', desc: 'الانتقال إلى نقطة البيع والكاشير (POS)' },
    { key: 'Alt + 3', desc: 'الانتقال إلى الأدوية والمخزون' },
    { key: 'Alt + 4', desc: 'الانتقال إلى المشتريات والموردين' },
    { key: 'Alt + 5', desc: 'الانتقال إلى العملاء والوصفات الطبية' },
    { key: 'Alt + 6', desc: 'الانتقال إلى الحسابات والصندوق' },
    { key: 'Alt + 7', desc: 'الانتقال إلى التقارير التحليلية' },
    { key: 'Alt + 8', desc: 'الانتقال إلى إضافة دواء جديد' },
    { key: 'F2', desc: 'الذهاب السريع لنقطة البيع وتركيز مؤشر الباركود' },
    { key: 'F4', desc: 'فتح نافذة إتمام الدفع والفاتورة (في نقطة البيع)' },
    { key: 'Alt + H أو Shift + ?', desc: 'فتح لوحة اختصارات لوحة المفاتيح' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 text-right" dir="rtl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-gray-800 dark:bg-gray-950">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Keyboard className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">اختصارات لوحة المفاتيح السريعة</h3>
              <p className="text-xs text-slate-500 dark:text-gray-400">تنقل سريع بين شاشات النظام ونقطة البيع</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-gray-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid max-h-[65vh] grid-cols-1 gap-2.5 overflow-y-auto p-6 md:grid-cols-2">
          {shortcuts.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-gray-800 dark:bg-gray-800/50"
            >
              <span className="text-xs font-semibold text-slate-700 dark:text-gray-300">{item.desc}</span>
              <kbd className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#0B4F9C] shadow-sm dark:border-gray-700 dark:bg-gray-900 dark:text-sky-400" dir="ltr">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-6 py-3.5 dark:border-gray-800 dark:bg-gray-950/60">
          <span className="text-xs text-slate-500">اضغط Esc أو Alt+H في أي وقت للفتح أو الإغلاق</span>
          <button
            onClick={onClose}
            className="rounded-xl bg-[#0B4F9C] px-5 py-2 text-xs font-bold text-white shadow transition hover:bg-[#083D7A]"
          >
            حسناً، فهمت
          </button>
        </div>
      </div>
    </div>
  );
};
