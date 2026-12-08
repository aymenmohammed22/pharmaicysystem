import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmLabel = 'تأكيد الحذف',
  variant = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  const isWarning = variant === 'warning';

  return (
    <div dir="rtl" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div
          className={`flex items-center justify-between border-b px-5 py-3.5 ${
            isWarning ? 'border-amber-200 bg-amber-50' : 'border-red-200 bg-red-50'
          }`}
        >
          <div className={`flex items-center gap-2.5 ${isWarning ? 'text-amber-900' : 'text-red-800'}`}>
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                isWarning ? 'bg-amber-200/70 text-amber-700' : 'bg-red-200/70 text-red-700'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <h3 className="text-sm font-black">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg p-1 text-slate-500 transition hover:bg-white/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <p className="text-sm leading-relaxed text-slate-700">{message}</p>
          <div className="flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 whitespace-nowrap"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className={`rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition disabled:opacity-60 whitespace-nowrap ${
                isWarning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {busy ? 'جاري التنفيذ...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
