// Puts a lead's follow-up schedule into bl_followups (src/lib/followups.ts builds it).
// Called at intake (src/lib/lead-route.ts hands scheduleLead to captureLead) and by the daily sweep.
// Plain fetch to Supabase's REST API (no '@/' imports, no supabase-js) so node --test can load it.
// scheduleLead never throws: a lead is never lost because the Follow-Up List had a problem; the
// daily sweep (src/lib/followups-sweep.ts) fills in anyone missed.
import { buildSchedule, type LeadIn, type ScheduleRow } from './followups.ts';
import { denverDate } from './budget.ts';

export const FOLLOWUPS_TABLE = 'bl_followups';

export interface StoreDeps {
  fetch?: typeof fetch;
  supabaseUrl?: string;
  supabaseKey?: string;
}

/** The table is not there yet (the SQL has not been pasted into Supabase). */
export class FollowupsNotSetUp extends Error {}

/** Adds rows; a person who already has a touch keeps it ((email, step_key) is unique). Returns how many were new. */
export async function insertSchedule(rows: ScheduleRow[], d: StoreDeps = {}): Promise<number> {
  if (!rows.length) return 0;
  const url = d.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = d.supabaseKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase env not set');
  const res = await (d.fetch ?? fetch)(`${url}/rest/v1/${FOLLOWUPS_TABLE}?on_conflict=email,step_key`, {
    method: 'POST',
    // A slow database must not hold up the form the visitor just sent.
    signal: AbortSignal.timeout(8000),
    headers: {
      apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
      Prefer: 'resolution=ignore-duplicates,return=representation',
    },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (res.status === 404 || /PGRST20[45]|does not exist|schema cache/i.test(body)) throw new FollowupsNotSetUp(`${FOLLOWUPS_TABLE} is not set up`);
    throw new Error(`Supabase POST ${FOLLOWUPS_TABLE} ${res.status}`);
  }
  const made = await res.json().catch(() => []);
  return Array.isArray(made) ? made.length : 0;
}

export interface ScheduleResult { ok: boolean; added: number; error?: string; notSetUp?: boolean }

export async function scheduleLead(lead: Omit<LeadIn, 'leadOn'> & { leadOn?: string }, d: StoreDeps = {}): Promise<ScheduleResult> {
  try {
    const today = denverDate();
    const added = await insertSchedule(buildSchedule({ ...lead, leadOn: lead.leadOn ?? today }, today), d);
    return { ok: true, added };
  } catch (e) {
    if (e instanceof FollowupsNotSetUp) return { ok: false, added: 0, error: 'not set up yet', notSetUp: true };
    const error = e instanceof Error ? e.message : String(e);
    console.error('[followups] could not add the schedule (the daily sweep will retry):', error);
    return { ok: false, added: 0, error };
  }
}
