/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  X,
  Pill,
  Truck,
  Stethoscope,
  Landmark,
  Compass,
  ArrowRight,
  Barcode,
  Coins,
  Package,
} from 'lucide-react';
import { api } from '../api';
import type { GlobalSearchResults, PageKey, SiteSettings } from '../types';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: PageKey) => void;
  site: SiteSettings;
}

const PAGE_SEARCH_MAP: Array<{ key: PageKey; label: string; group: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'dashboard', label: 'لوحة التحكم والتنبيهات', group: 'الرئيسية', icon: Compass },
  { key: 'billing', label: 'نقطة البيع والكاشير (POS)', group: 'الرئيسية', icon: Compass },
  { key: 'inventories', label: 'الأدوية والمخزون (FEFO)', group: 'الأدوية والمخازن', icon: Pill },
  { key: 'addnew', label: 'إضافة دواء جديد', group: 'الأدوية والمخازن', icon: Pill },
  { key: 'manageCat', label: 'التصنيفات الدوائية', group: 'الأدوية والمخازن', icon: Package },
  { key: 'warehouses', label: 'المستودعات والجرد', group: 'المخازن', icon: Package },
  { key: 'purchases', label: 'المشتريات والفواتير', group: 'المشتريات', icon: Truck },
  { key: 'suppliers', label: 'دليل الموردين', group: 'المشتريات', icon: Truck },
  { key: 'customers', label: 'العملاء والوصفات الطبية', group: 'العملاء', icon: Stethoscope },
  { key: 'accounting', label: 'الحسابات والصندوق', group: 'المالية', icon: Landmark },
  { key: 'hr', label: 'شؤون الموظفين والموارد البشرية', group: 'الإدارة', icon: Compass },
  { key: 'reports', label: 'التقارير التحليلية', group: 'التقارير', icon: Compass },
  { key: 'systemLicenses', label: 'تراخيص النظام والتفعيل', group: 'الإعدادات', icon: Coins },
  { key: 'accountSetting', label: 'إعدادات الحساب والعملة', group: 'الإعدادات', icon: Coins },
];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  onNavigate,
  site,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setResults(null);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.globalSearch(q);
        setResults(res.results);
      } catch {
        setResults(null);
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  if (!open) return null;

  const matchedPages = PAGE_SEARCH_MAP.filter(
    (p) => query.trim() && p.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const hasResults =
    results &&
    (results.medicines.length > 0 ||
      results.suppliers.length > 0 ||
      results.customers.length > 0 ||
      results.accounts.length > 0 ||
      matchedPages.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 p-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <Search className="h-5 w-5 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث شامل في النظام (اسم دواء، باركود، مورد، عميل، حساب، أو صفحة)..."
            className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder-slate-400 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-300"
          >
            إغلاق (Esc)
          </button>
        </div>

        {/* Results Body */}
        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-4">
          {!query.trim() ? (
            <div className="py-12 text-center text-slate-400">
              <Search className="mx-auto mb-3 h-10 w-10 opacity-30" />
              <div className="text-sm font-bold text-slate-700">ابدأ الكتابة للبحث الفوري في النظام</div>
              <div className="mt-1 text-xs text-slate-500">
                يمكنك البحث عن الأدوية بالاسم العلمي أو التجاري أو الباركود، أو الموردين، أو العملاء، أو الحسابات، أو الانتقال لأي صفحة.
              </div>
            </div>
          ) : loading && !results ? (
            <div className="py-10 text-center text-sm font-medium text-slate-500">جاري البحث...</div>
          ) : !hasResults ? (
            <div className="py-12 text-center text-slate-500">
              <div className="text-sm font-bold">لا توجد نتائج مطابقة لـ &quot;{query}&quot;</div>
              <div className="mt-1 text-xs text-slate-400">تاكد من صحة الكلمة المفتاحية أو جرب البحث بكلمة أخرى.</div>
            </div>
          ) : (
            <>
              {/* Matched Pages */}
              {matchedPages.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-bold text-slate-500">الصفحات والوظائف السريعة</div>
                  <div className="space-y-1">
                    {matchedPages.map((page) => {
                      const Icon = page.icon;
                      return (
                        <button
                          key={page.key}
                          type="button"
                          onClick={() => {
                            onNavigate(page.key);
                            onClose();
                          }}
                          className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-right text-xs transition hover:bg-sky-50 hover:border-sky-200"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B4F9C]/10 text-[#0B4F9C]">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">{page.label}</div>
                              <div className="text-[10px] text-slate-500">{page.group}</div>
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 text-slate-400" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Medicines Results */}
              {results && results.medicines.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Pill className="h-3.5 w-3.5 text-[#0B4F9C]" />
                      <span>الأدوية والمخزون ({results.medicines.length})</span>
                    </span>
                  </div>
                  <div className="space-y-1">
                    {results.medicines.map((med) => (
                      <button
                        key={med.id}
                        type="button"
                        onClick={() => {
                          onNavigate('inventories');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-white px-3.5 py-2 text-right text-xs transition hover:bg-slate-50 hover:border-slate-300"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                            <Pill className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{med.name}</div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              {med.scientificName && <span>{med.scientificName}</span>}
                              <span className="font-mono" dir="ltr">
                                باركود: {med.barcode || '—'}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="text-left">
                          <div className="font-black text-[#0B4F9C]">
                            {med.price.toFixed(2)} {site.currencySymbol}
                          </div>
                          <div className="text-[11px] font-bold text-slate-600">
                            الكمية: {med.quantity} {med.unit}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Suppliers Results */}
              {results && results.suppliers.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Truck className="h-3.5 w-3.5 text-[#0B4F9C]" />
                    <span>الموردون ({results.suppliers.length})</span>
                  </div>
                  <div className="space-y-1">
                    {results.suppliers.map((sup) => (
                      <button
                        key={sup.id}
                        type="button"
                        onClick={() => {
                          onNavigate('suppliers');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-white px-3.5 py-2 text-right text-xs transition hover:bg-slate-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                            <Truck className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{sup.name}</div>
                            <div className="text-[11px] text-slate-500">الشركة: {sup.company || '—'}</div>
                          </div>
                        </div>
                        <div className="font-mono text-slate-600" dir="ltr">
                          {sup.phone || '—'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Customers Results */}
              {results && results.customers.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Stethoscope className="h-3.5 w-3.5 text-[#0B4F9C]" />
                    <span>العملاء ({results.customers.length})</span>
                  </div>
                  <div className="space-y-1">
                    {results.customers.map((cust) => (
                      <button
                        key={cust.id}
                        type="button"
                        onClick={() => {
                          onNavigate('customers');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-white px-3.5 py-2 text-right text-xs transition hover:bg-slate-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-50 text-purple-700">
                            <Stethoscope className="h-4 w-4" />
                          </div>
                          <div className="font-bold text-slate-900">{cust.name}</div>
                        </div>
                        <div className="font-mono text-slate-600" dir="ltr">
                          {cust.phone || '—'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Accounts Results */}
              {results && results.accounts.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Landmark className="h-3.5 w-3.5 text-[#0B4F9C]" />
                    <span>الحسابات المالية ({results.accounts.length})</span>
                  </div>
                  <div className="space-y-1">
                    {results.accounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          onNavigate('accounting');
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-white px-3.5 py-2 text-right text-xs transition hover:bg-slate-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#0B4F9C]">
                            <Landmark className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{acc.name}</div>
                            <div className="text-[11px] text-slate-500">نوع الحساب: {acc.type}</div>
                          </div>
                        </div>
                        <div className="font-mono font-bold text-[#0B4F9C]" dir="ltr">
                          {acc.code}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500">
          <div>اضغط على أي نتيجة للانتقال إليها فوراً</div>
          <div className="flex items-center gap-2">
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono">Esc</kbd>
            <span>للإغلاق</span>
          </div>
        </div>
      </div>
    </div>
  );
};
