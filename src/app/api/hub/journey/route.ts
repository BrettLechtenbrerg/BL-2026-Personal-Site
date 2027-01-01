//==============================================================================
// POWER HUB — Client Journey API (read-only; hub session only)
//==============================================================================
// GET ?since=YYYY-MM-DD      → overview + one row per person
// GET ?email=<address>       → one person's full journey (7 steps, touches, payments)
// Rules: src/lib/journey.ts. Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { NextResponse } from 'next/server';
import { requireHubSession } from '@/lib/hub-session';
import { getServiceSupabase } from '@/lib/supabase-admin';
import { denverDate, isDate } from '@/lib/budget';
import { clientFailure, loadClientData } from '@/lib/client-db';
import { FOLLOWUPS_START } from '@/lib/followups';
import { JOURNEY_STEPS, STAGE_LABEL, allJourneys, overview } from '@/lib/journey';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireHubSession();
  if (denied) return denied;
  try {
    const q = new URL(request.url).searchParams;
    const today = denverDate();
    const since = isDate(q.get('since')) ? q.get('since')! : FOLLOWUPS_START;
    const people = allJourneys(await loadClientData(getServiceSupabase()), today);
    const email = q.get('email')?.trim().toLowerCase();
    if (email) {
      const person = people.find((p) => p.email === email);
      if (!person) return NextResponse.json({ error: 'That person is not in the Client Journey.' }, { status: 404 });
      return NextResponse.json({ today, stageLabels: STAGE_LABEL, person });
    }
    return NextResponse.json({
      today, since, steps: JOURNEY_STEPS, stageLabels: STAGE_LABEL,
      overview: overview(people, since),
      people: people.map((p) => ({
        email: p.email, name: p.name, business: p.business, source: p.source, firstContact: p.firstContact,
        stage: p.stage, score: p.score, nextStep: p.nextStep, needsAction: p.needsAction.length, overdue: p.overdue,
        paidCents: p.paidCents, steps: p.steps.map((s) => s.state),
      })),
    });
  } catch (e) {
    return clientFailure('hub/journey', e, 'Could not load the Client Journey.');
  }
}
