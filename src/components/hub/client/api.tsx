'use client';

//==============================================================================
// POWER HUB — shared pieces for the Follow-Up List, Client Journey and Upgrades pages
//==============================================================================

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { fmtDay as budgetDay } from '@/components/hub/budget/api';

/** What each page shows until the one SQL paste has been run (the API answers with notSetUp). */
export const NOT_SET_UP = 'The database tables for this page are not set up yet.';

export class HubError extends Error {
  notSetUp: boolean;
  constructor(message: string, notSetUp = false) { super(message); this.notSetUp = notSetUp; }
}

async function call<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== 'undefined') window.location.replace('/hub');
  if (!res.ok) throw new HubError(data.error || fallback, data.notSetUp === true);
  return data as T;
}

export const hubGet = async <T,>(url: string) => call<T>(await fetch(url, { cache: 'no-store' }), 'Could not load.');
export const hubPost = async <T = Record<string, unknown>,>(url: string, body: Record<string, unknown>) =>
  call<T>(await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), 'That did not save.');

const reason = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Loads a page's data once, and again whenever `reload` is called. */
export function useHubData<T>(url: string) {
  const [state, setState] = useState<{ data: T | null; error: string; notSetUp: boolean }>({ data: null, error: '', notSetUp: false });
  const reload = useCallback(() => hubGet<T>(url)
    .then((data) => setState({ data, error: '', notSetUp: false }))
    .catch((e) => setState((s) => ({ ...s, error: reason(e, 'Could not load.'), notSetUp: e instanceof HubError && e.notSetUp }))), [url]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

/** Runs one click: the notice on success, the reason on failure, and a fresh list either way. */
export function useHubAction(url: string, reload: () => Promise<void>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const act = useCallback(async <R extends Record<string, unknown>>(key: string, body: Record<string, unknown>, ok: string | ((r: R) => string)) => {
    setBusy(key); setNotice(''); setError('');
    try {
      const r = await hubPost<R>(url, body);
      setNotice(typeof ok === 'string' ? ok : ok(r));
    } catch (e) {
      setError(reason(e, 'That did not save.'));
    } finally {
      await reload();
      setBusy(null);
    }
  }, [url, reload]);
  return { busy, notice, error, act };
}

export function fmtDay(ymd: string | null | undefined, long = false): string {
  return ymd ? budgetDay(ymd, long) : '';
}
export const money = (c: number) => `$${(c / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

// Same boxes, headings and buttons as the Budget and My tools pages.
export const card = 'bg-white border border-gray-200 rounded-2xl p-5 shadow-sm';
export const h2 = 'text-sm font-semibold uppercase tracking-wide text-gray-500 mb-3';
export const btn = 'inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg text-sm font-semibold disabled:opacity-40';
export const btnMain = `${btn} bg-[#9B1B30] text-white hover:bg-[#7A1526]`;
export const btnPlain = `${btn} bg-white border border-gray-300 text-gray-800 hover:bg-gray-50`;
export const btnQuiet = `${btn} text-gray-700 hover:bg-gray-100`;
export const field = 'border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white min-h-[40px]';
export const link = 'text-[#9B1B30] underline';

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-6">
      <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-gray-900">{title}</h1>
      <p className="text-gray-600 mt-0.5">{subtitle}</p>
    </div>
  );
}

/** The page before its data is there: loading, the plain "not set up" sentence, or what went wrong. */
export function PageWaiting({ title, subtitle, error, notSetUp }: { title: string; subtitle: string; error: string; notSetUp: boolean }) {
  return (
    <div>
      <PageHeader title={title} subtitle={subtitle} />
      <div className="p-4 sm:p-6 lg:p-8">
        {notSetUp ? <p role="status" className="bg-white border border-gray-200 rounded-lg p-4 text-gray-800">{NOT_SET_UP}</p>
          : error ? <div role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-4 flex gap-2"><AlertCircle size={18} className="shrink-0" /> {error}</div>
          : <p className="flex items-center gap-2 text-gray-500"><Loader2 className="animate-spin" size={18} /> Loading…</p>}
      </div>
    </div>
  );
}

export function Notices({ notice, error }: { notice: string; error: string }) {
  return (
    <div aria-live="polite" className="space-y-2">
      {notice && <p role="status" className="bg-white border border-gray-200 rounded-lg p-3 text-sm text-gray-800">{notice}</p>}
      {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-sm flex gap-2"><AlertCircle size={18} className="shrink-0" /> {error}</p>}
    </div>
  );
}
