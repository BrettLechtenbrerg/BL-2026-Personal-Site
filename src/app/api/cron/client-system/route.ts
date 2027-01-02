//==============================================================================
// CRON — BL client system daily job (Vercel Cron, 14:30 UTC = 7:30 AM Utah in winter; vercel.json)
//==============================================================================
// Runs half an hour after the budget cron's Stripe catch-up (14:00 UTC), so the
// daily report sees yesterday's late card payments.
// 1. Sweep: every BL lead card made in Twenty in the last 35 days (never before
//    1 Jan 2027) gets its follow-up schedule, so a lead whose schedule could
//    not be saved at intake is never forgotten. Twenty is only read.
// 2. Automatic follow-up emails (F1 to F12) that are due: at most 40 a run.
//    OFF until BL_FOLLOWUP_EMAILS=on and BL_MAILING_ADDRESS is set in Vercel;
//    fails closed (src/lib/followup-send.ts). Before the reports, so they count
//    what went out this morning.
// 3. Reports: the daily report (Tue–Sat, about the day before) and, on Mondays,
//    the weekly report to Brett. OFF until BL_REPORTS=on in Vercel;
//    bl_report_sends stops a second send of the same report.
// Each step has its own try/catch: one failing never stops the others.
// Auth: `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends it); fails
// closed (503) when CRON_SECRET is missing.
// Logic: src/lib/followups-sweep.ts, src/lib/followup-send.ts (+ followup-send-live.ts),
// src/lib/bl-reports.ts (+ bl-reports-live.ts)
//==============================================================================

import { NextResponse } from 'next/server';
import { timingSafeStringEqual } from '@/lib/hub-session';
import { getServiceSupabase } from '@/lib/supabase-admin';
import { denverDate } from '@/lib/budget';
import { runReports } from '@/lib/bl-reports';
import { liveReportDeps } from '@/lib/bl-reports-live';
import { CT, MissingTablesError, TABLES_MISSING, must } from '@/lib/client-db';
import { runFollowupEmails } from '@/lib/followup-send';
import { liveFollowupEmailDeps } from '@/lib/followup-send-live';
import { FollowupsNotSetUp } from '@/lib/followups-store';
import { sweepTwenty } from '@/lib/followups-sweep';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
// The emails stop this long after the job started, so the reports always get their turn inside the 60 seconds.
const EMAILS_DONE_BY_MS = 40_000;

const why = (e: unknown) =>
  e instanceof MissingTablesError || e instanceof FollowupsNotSetUp || (e instanceof Error && /does not exist|schema cache/i.test(e.message))
    ? `not set up: ${TABLES_MISSING}`
    : `error: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET not configured.' }, { status: 503 });
  if (!timingSafeStringEqual(request.headers.get('authorization') || '', `Bearer ${secret}`)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  const started = Date.now();
  const today = denverDate();
  const out: Record<string, unknown> = {};
  try {
    const db = getServiceSupabase();
    // Ask the table first, so a missing table says so before Twenty is read at all.
    must(await db.from(CT.followups).select('id').limit(1));
    out.sweep = await sweepTwenty(today);
  } catch (e) {
    out.sweep = why(e);
  }
  try {
    const r = await runFollowupEmails(liveFollowupEmailDeps(getServiceSupabase(), new Date(), Math.max(0, EMAILS_DONE_BY_MS - (Date.now() - started))));
    // Off, or a setting missing: the one reason. Otherwise the numbers.
    out.followupEmails = r.on ? { due: r.due, sent: r.sent, skipped: r.skipped, held: r.held, failed: r.failed, ...(r.notes.length ? { notes: r.notes } : {}) } : r.notes[0];
  } catch (e) {
    out.followupEmails = why(e);
  }
  try {
    const results = await runReports(today, liveReportDeps(getServiceSupabase()));
    out.reports = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, /does not exist|schema cache/i.test(v) ? `not set up: ${TABLES_MISSING}` : v]));
  } catch (e) {
    out.reports = why(e);
  }
  console.log('[cron/client-system]', JSON.stringify(out));
  return NextResponse.json(out);
}
