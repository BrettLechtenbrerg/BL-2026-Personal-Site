//==============================================================================
// POWER HUB — report preview (hub session only; NEVER sends anything)
//==============================================================================
// GET ?kind=daily&date=YYYY-MM-DD   the daily report about that day
// GET ?kind=weekly&date=YYYY-MM-DD  the weekly report for that Monday
// ?format=html returns the email itself as a page.
// The real send is the cron (src/app/api/cron/client-system), only with BL_REPORTS=on.
//==============================================================================

import { NextResponse } from 'next/server';
import { requireHubSession } from '@/lib/hub-session';
import { getServiceSupabase } from '@/lib/supabase-admin';
import { denverDate, isDate, weekday } from '@/lib/budget';
import { dailyEmail, reportTo, reportsOn, weeklyEmail } from '@/lib/bl-reports-live';
import { clientFailure } from '@/lib/client-db';
import { addDays } from '@/lib/followups';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireHubSession();
  if (denied) return denied;
  const q = new URL(request.url).searchParams;
  const kind = q.get('kind') === 'weekly' ? 'weekly' : 'daily';
  const today = denverDate();
  let date = isDate(q.get('date')) ? q.get('date')! : kind === 'daily' ? addDays(today, -1) : today;
  // Weekly reports are about a Monday: go back to the Monday of that week.
  if (kind === 'weekly') date = addDays(date, -((weekday(date) + 6) % 7));
  try {
    const db = getServiceSupabase();
    const mail = kind === 'daily' ? await dailyEmail(db, date) : await weeklyEmail(db, date);
    if (q.get('format') === 'html') return new NextResponse(mail.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    return NextResponse.json({ kind, date, on: reportsOn(), to: reportTo(), ...mail });
  } catch (e) {
    return clientFailure('hub/reports', e, 'Could not build the report.');
  }
}
