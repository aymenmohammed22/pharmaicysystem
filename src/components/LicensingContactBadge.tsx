import React, { useState } from 'react';
import { Check, Copy, MessageCircle, PhoneCall } from 'lucide-react';
import { LICENSING_CONTACT_PHONE, getLicensingWhatsappUrl } from '../types';

interface LicensingContactBadgeProps {
  phone?: string;
  machineId?: string;
  customerName?: string;
  label?: string;
  whatsappUrl?: string;
  variant?: 'light' | 'dark' | 'warning';
  compact?: boolean;
}

export const LicensingContactBadge: React.FC<LicensingContactBadgeProps> = ({
  phone = LICENSING_CONTACT_PHONE,
  machineId,
  customerName,
  label = 'مسؤول التراخيص والدعم الفني',
  whatsappUrl,
  variant = 'light',
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);
  const resolvedWaUrl = whatsappUrl || getLicensingWhatsappUrl(machineId, customerName);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const containerStyle =
    variant === 'dark'
      ? 'border-slate-700 bg-slate-800/80 text-white'
      : variant === 'warning'
        ? 'border-amber-300 bg-white/95 text-amber-950'
        : 'border-slate-200 bg-slate-50 text-slate-900';

  const labelColor =
    variant === 'dark'
      ? 'text-slate-300'
      : variant === 'warning'
        ? 'text-amber-800'
        : 'text-slate-500';

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} ${containerStyle}`}
    >
      <div className="flex items-center gap-2">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            variant === 'dark'
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-emerald-100 text-emerald-700'
          }`}
        >
          <PhoneCall className="h-4 w-4" />
        </div>
        <div>
          <div className={`text-[11px] font-semibold ${labelColor}`}>
            {label}
          </div>
          <a
            href={resolvedWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className={`font-mono text-sm font-black tracking-wide underline-offset-2 hover:underline ${
              variant === 'dark' ? 'text-amber-300' : 'text-[#0B4F9C]'
            }`}
            title="فتح محادثة واتساب مباشرة مع مسؤول التراخيص"
          >
            {phone}
          </a>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <a
          href={resolvedWaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 whitespace-nowrap"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span>واتساب</span>
        </a>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition whitespace-nowrap ${
            variant === 'dark'
              ? 'border-slate-600 bg-slate-700 text-slate-100 hover:bg-slate-600'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500" />
              <span>تم النسخ</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>نسخ الرقم</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
