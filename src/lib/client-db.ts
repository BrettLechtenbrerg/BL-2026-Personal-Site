//==============================================================================
// BL client system: shared server loaders (service-role Supabase; server only)
//==============================================================================
// Used by the Follow-Up List, Client Journey, Upgrade Invitations and the daily
// and weekly reports. Read-only except where a caller saves its own rows.
// Ported from TSAI-Site lib/client-db.ts. Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { academyCourses } from '@/content/academy/modules';
import { MissingTablesError, T, check, payerEmailReady } from './budget-db';
import { FOLLOWUPS_START, FOLLOWUP_COLS, type FollowupRow } from './followups';
import { FOLLOWUPS_TABLE } from './followups-store';
import { academyMembers, type AcademyIn, type AccessIn, type MemberIn, type PaymentIn } from './journey';
import type { UpgradeRow } from './upgrades';

export const CT = {
  followups: FOLLOWUPS_TABLE,
  upgrades: 'bl_upgrades',
  fit: 'bl_upgrade_fit',
  reports: 'bl_report_sends',
} as const;

// Same rule as the Budget pages: a missing table is its own error, so a page can say so plainly.
export { MissingTablesError };
export const must = check;
export const TABLES_MISSING = 'The database tables for this page are not set up yet.';

/** What an API route answers when something went wrong: the plain "not set up" line (503), or `fallback` (500, reason logged). */
export function clientFailure(tag: string, e: unknown, fallback: string): NextResponse {
  if (e instanceof MissingTablesError) return NextResponse.json({ error: TABLES_MISSING, notSetUp: true }, { status: 503 });
  console.error(`[${tag}]`, e);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/** Follow-up rows: everything for leads since `fromLeadOn`, plus anything still open. */
export async function loadFollowups(db: SupabaseClient, fromLeadOn: string): Promise<FollowupRow[]> {
  const [recent, open] = await Promise.all([
    db.from(CT.followups).select(FOLLOWUP_COLS).gte('lead_on', fromLeadOn).order('due_on').limit(5000),
    db.from(CT.followups).select(FOLLOWUP_COLS).in('status', ['pending', 'failed', 'sending']).order('due_on').limit(5000),
  ]);
  const rows = new Map<string, FollowupRow>();
  for (const r of [...(must(recent) as unknown as FollowupRow[]), ...(must(open) as unknown as FollowupRow[])]) rows.set(r.id, r);
  return [...rows.values()];
}

/** Courses a member pays for (all of them today; a free course would not count as "engaged"). */
export const paidCourseIds = () => academyCourses.filter((c) => c.priceEnv).map((c) => c.id);

/**
 * Members with a paid Academy course. Never throws: the Academy tables belong to another part of
 * the site, so a problem there only means "no Academy data" for these pages.
 */
export async function loadAcademy(db: SupabaseClient): Promise<AcademyIn[]> {
  try {
    const access = must(await db.from('me_course_access').select('user_id, course_id, source, created_at').limit(5000)) as AccessIn[];
    const ids = [...new Set(access.map((a) => a.user_id))];
    const users: MemberIn[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      users.push(...(must(await db.from('me_users').select('id, name, email, role').in('id', ids.slice(i, i + 200))) as MemberIn[]));
    }
    return academyMembers(access, users, paidCourseIds());
  } catch (e) {
    console.error('[client-db] Academy access not loaded:', e instanceof Error ? e.message : e);
    return [];
  }
}

export interface FitRow { email: string; good_fit: boolean; note: string | null; set_by: string; set_at: string; history: unknown[] }

export const UPGRADE_COLS =
  'id, email, name, person_id, offer, ready_reason, override_note, missing_at_start, recorded_after, invited_on, invited_by, call_on, call_set_by, call_held_on, call_held_by, proposal_on, proposal_by, proposal_cents, result, result_on, result_by, result_cents, notes, history, cancelled_at, cancelled_by, cancel_reason, created_at, updated_at';

const PAYMENT_COLS = 'id, paid_on, amount_cents, line_key, item, payer, payer_email, voided_at';

/** Payments linked to a person by email. None until the payer_email column exists. */
export async function loadLinkedPayments(db: SupabaseClient): Promise<PaymentIn[]> {
  if (!(await payerEmailReady(db))) return [];
  return must(await db.from(T.entries).select(PAYMENT_COLS).not('payer_email', 'is', null).limit(5000)) as PaymentIn[];
}

/** Everything the Journey, Upgrades and reports need, in one go. */
export async function loadClientData(db: SupabaseClient) {
  const [followups, payments, academy, upgrades, fit] = await Promise.all([
    loadFollowups(db, FOLLOWUPS_START),
    loadLinkedPayments(db),
    loadAcademy(db),
    db.from(CT.upgrades).select(UPGRADE_COLS).order('invited_on').limit(2000),
    db.from(CT.fit).select('email, good_fit, note, set_by, set_at, history').limit(2000),
  ]);
  return {
    followups,
    payments,
    academy,
    upgrades: must(upgrades) as UpgradeRow[],
    fit: must(fit) as FitRow[],
  };
}
