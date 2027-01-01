//==============================================================================
// POWER HUB — Follow-Up List API (hub session only)
//==============================================================================
// Personal touches only: nothing here sends an email or a text.
// GET  → overdue / today / next 7 days, and recently done.
// POST { action, ... }:
//   done   { id, outcome?, note? }   touch done (date + name stamped);
//                                    outcome "not_interested" stops the rest
//   skip   { id, note? }             skip a waiting touch
//   undo   { id }                    back to waiting
//   stop   { email, note? }          stop every waiting touch for this person
//   sweep  {}                        look in Twenty for new leads now (Twenty is only read)
//   phone  { id, phone }             save a phone in Twenty for someone with none (Text and Call buttons)
// Rows are never deleted; every click is kept in the row's history.
// Rules: src/lib/followups.ts. Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { NextResponse } from 'next/server';
import { requireHubSession } from '@/lib/hub-session';
import { getServiceSupabase } from '@/lib/supabase-admin';
import { OWNER, denverDate } from '@/lib/budget';
import { CT, MissingTablesError, clientFailure, loadFollowups, must } from '@/lib/client-db';
import {
  FOLLOWUP_COLS, OUTCOMES, STEPS, addDays, clickPatch, groupList, isOpen, isOutcome, personName, sourceWords, touchText, type FollowupRow,
} from '@/lib/followups';
import { FollowupsNotSetUp } from '@/lib/followups-store';
import { sweepTwenty } from '@/lib/followups-sweep';
import { usPhone } from '@/lib/messaging/text-link';
import { addPhone, phonesFor } from '@/lib/text-phones';
import { links } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);

const failure = (e: unknown) => clientFailure('hub/followups', e, 'Something went wrong loading or saving the Follow-Up List.');

// The person's own address is on their card (Brett writes to them from it); `contact` is only added for touches due now.
function view(r: FollowupRow, contact?: { phone: string | null; body: string }) {
  return {
    ...(contact ? { phone: contact.phone, textBody: contact.body } : {}),
    id: r.id, name: personName(r), email: r.email, business: r.business, source: sourceWords(r.form_id).label,
    leadOn: r.lead_on, step: r.step_key, title: STEPS[r.step_key]?.title ?? r.step_key, hint: STEPS[r.step_key]?.hint ?? '',
    dueOn: r.due_on, status: r.status, outcome: r.outcome, outcomeLabel: r.outcome && isOutcome(r.outcome) ? OUTCOMES[r.outcome] : null,
    doneOn: r.done_on, doneBy: r.done_by, note: r.note, detail: r.detail,
  };
}

export async function GET() {
  const denied = await requireHubSession();
  if (denied) return denied;
  try {
    const today = denverDate();
    const rows = await loadFollowups(getServiceSupabase(), addDays(today, -45));
    const g = groupList(rows, today);
    const due = [...g.overdue, ...g.today];
    const phones = await phonesFor(due.map((r) => ({ email: r.email, personId: r.person_id })))
      .catch((e) => { console.error('[hub/followups] phones', e); return new Map<string, string>(); });
    const withContact = (r: FollowupRow) =>
      view(r, { phone: phones.get(r.email) ?? null, body: touchText(r.step_key, r.first_name, r.form_id, links.booking) });
    return NextResponse.json({
      today, you: OWNER, people: new Set(rows.map((r) => r.email)).size, outcomes: OUTCOMES,
      overdue: g.overdue.map(withContact), dueToday: g.today.map(withContact),
      upcoming: g.upcoming.map((r) => view(r)), recent: g.recent.slice(0, 60).map((r) => view(r)),
    });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const denied = await requireHubSession();
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
    if (!body || typeof body !== 'object') throw new Error();
  } catch {
    return bad('Invalid request.');
  }
  const db = getServiceSupabase();
  const today = denverDate();
  const now = new Date().toISOString();
  const who = OWNER;
  try {
    if (body.action === 'sweep') {
      // Ask the table first, so a missing table says so before Twenty is read at all.
      must(await db.from(CT.followups).select('id').limit(1));
      try {
        return NextResponse.json({ ok: true, ...(await sweepTwenty(today)) });
      } catch (e) {
        if (e instanceof FollowupsNotSetUp) throw new MissingTablesError(e.message);
        return bad(`Could not read Twenty: ${e instanceof Error ? e.message.slice(0, 200) : 'failed'}`, 502);
      }
    }

    if (body.action === 'phone') {
      if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return bad('Unknown follow-up.');
      const phone = usPhone(body.phone);
      if (!phone) return bad('Please type a 10-digit US phone number, like 801-555-1234.');
      const row = must(await db.from(CT.followups).select('email, person_id').eq('id', body.id).maybeSingle()) as Pick<FollowupRow, 'email' | 'person_id'> | null;
      if (!row) return bad('That follow-up was not found.', 404);
      const r = await addPhone({ email: row.email, personId: row.person_id }, phone)
        .catch((e) => ({ ok: false as const, error: `Could not reach Twenty: ${e instanceof Error ? e.message.slice(0, 200) : 'failed'}`, status: 502 }));
      if (!r.ok) return bad(r.error, r.status);
      return NextResponse.json({ ok: true, phone });
    }

    if (body.action === 'stop') {
      const email = text(body.email, 200)?.toLowerCase();
      if (!email) return bad('Unknown person.');
      const open = must(await db.from(CT.followups).select(FOLLOWUP_COLS).eq('email', email).in('status', ['pending', 'failed'])) as unknown as FollowupRow[];
      const note = text(body.note, 300) ?? `Follow-ups stopped by ${who}`;
      for (const r of open) {
        const { error } = await db.from(CT.followups).update({
          status: 'stopped', note, done_on: today, done_by: who, done_at: now, updated_at: now,
          history: [...(r.history ?? []), { action: 'stopped', on: today, by: who, at: now, note }].slice(-50),
        }).eq('id', r.id).eq('updated_at', r.updated_at);
        if (error) throw new Error(error.message);
      }
      return NextResponse.json({ ok: true, stopped: open.length });
    }

    if (!['done', 'skip', 'undo'].includes(String(body.action))) return bad('Unknown action.');
    if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return bad('Unknown follow-up.');
    const row = must(await db.from(CT.followups).select(FOLLOWUP_COLS).eq('id', body.id).maybeSingle()) as unknown as FollowupRow | null;
    if (!row) return bad('That follow-up was not found.', 404);
    const outcome = body.outcome === undefined || body.outcome === null || body.outcome === '' ? null : body.outcome;
    if (outcome !== null && !isOutcome(outcome)) return bad('Pick what happened from the list.');
    const p = clickPatch(row, body.action as 'done' | 'skip' | 'undo', who, today, now, { outcome, note: text(body.note, 300) });
    if (!p.ok) return bad(p.error, 409);
    // Only if nothing changed it in the meantime (a second click in another tab).
    const { data, error } = await db.from(CT.followups).update(p.patch).eq('id', row.id).eq('updated_at', row.updated_at).select(FOLLOWUP_COLS);
    if (error) throw new Error(error.message);
    if (!data?.length) return bad('This one was just changed somewhere else. The list will refresh.', 409);
    let stopped = 0;
    if (body.action === 'done' && outcome === 'not_interested') {
      const rest = must(await db.from(CT.followups).select('id, history, updated_at, status').eq('email', row.email).in('status', ['pending', 'failed']).neq('id', row.id)) as Pick<FollowupRow, 'id' | 'history' | 'updated_at' | 'status'>[];
      for (const r of rest.filter((x) => isOpen(x.status))) {
        const note = 'Not interested (follow-ups stopped)';
        await db.from(CT.followups).update({
          status: 'stopped', note, done_on: today, done_by: who, done_at: now, updated_at: now,
          history: [...(r.history ?? []), { action: 'stopped', on: today, by: who, at: now, note }].slice(-50),
        }).eq('id', r.id).eq('updated_at', r.updated_at);
        stopped++;
      }
    }
    return NextResponse.json({ ok: true, row: view(data[0] as unknown as FollowupRow), stopped });
  } catch (e) {
    return failure(e);
  }
}
