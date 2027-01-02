//==============================================================================
// BL reports: loading the data and sending (server only). Rules + text: src/lib/bl-reports.ts
//==============================================================================
// Reads the database only, except the small bl_report_sends log that stops a
// second send of the same report. Off until BL_REPORTS=on.
//==============================================================================
import type { SupabaseClient } from '@supabase/supabase-js';
import { T, payerEmailReady } from './budget-db';
import { sendBudgetEmail } from './budget-email';
import { CT, loadClientData, must } from './client-db';
import { followupEmailStatus } from './followup-send-live';
import {
  DEFAULT_BL_REPORT_TO, buildDailyEmail, buildWeeklyEmail, computeDaily, computeWeekly, weekRanges,
  type ReportInput, type ReportPayment, type RunDeps,
} from './bl-reports';

export const reportsOn = () => process.env.BL_REPORTS === 'on';
export const reportTo = () => (process.env.BL_REPORT_TO || DEFAULT_BL_REPORT_TO).split(',').map((s) => s.trim()).filter(Boolean);
export const reportSite = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.brettlechtenberg.com').replace(/\/$/, '');

const PAY_COLS = 'paid_on, amount_cents, line_key, item, payer, voided_at, source';

async function input(db: SupabaseClient, from: string, to: string): Promise<ReportInput> {
  const linked = await payerEmailReady(db);
  const [all, pays] = await Promise.all([
    loadClientData(db),
    db.from(T.entries).select(linked ? `${PAY_COLS}, payer_email` : PAY_COLS).gte('paid_on', from).lte('paid_on', to).limit(5000),
  ]);
  const payments = (must(pays) as unknown as Partial<ReportPayment>[]).map((p) => ({ payer_email: null, ...p }) as ReportPayment);
  const names = new Map<string, string>();
  for (const a of all.academy) names.set(a.email, a.name);
  for (const u of all.upgrades) if (u.name) names.set(u.email, u.name);
  for (const p of all.payments) if (p.payer_email && p.payer && !names.has(p.payer_email)) names.set(p.payer_email, p.payer);
  const { on, why } = followupEmailStatus();
  return { followups: all.followups, payments, upgrades: all.upgrades, names, autoEmails: { on, why } };
}

export async function dailyEmail(db: SupabaseClient, date: string) {
  return buildDailyEmail(computeDaily(await input(db, date, date), date), reportSite());
}

export async function weeklyEmail(db: SupabaseClient, monday: string) {
  const { last } = weekRanges(monday);
  return buildWeeklyEmail(computeWeekly(await input(db, last.from, last.to), monday), reportSite());
}

export function liveReportDeps(db: SupabaseClient): RunDeps {
  return {
    enabled: reportsOn(),
    // Claim first so a second run the same morning cannot send twice.
    claim: async (kind, date) => {
      const { data, error } = await db.from(CT.reports)
        .upsert({ report: kind, report_date: date }, { onConflict: 'report,report_date', ignoreDuplicates: true }).select('report');
      if (error) throw new Error(`sent log: ${error.message}`);
      return Boolean(data?.length);
    },
    release: async (kind, date) => {
      await db.from(CT.reports).delete().eq('report', kind).eq('report_date', date);
    },
    buildDaily: (date) => dailyEmail(db, date),
    buildWeekly: (monday) => weeklyEmail(db, monday),
    send: (msg) => sendBudgetEmail(msg, reportTo()),
  };
}
