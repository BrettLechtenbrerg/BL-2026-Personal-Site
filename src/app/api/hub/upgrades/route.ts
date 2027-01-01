//==============================================================================
// POWER HUB — Upgrade Invitations API (hub session only)
//==============================================================================
// GET → ready to invite (with the suggested offer), needs Brett's "good fit"
//       tick, open invitations (next step), closed results. Rules: src/lib/upgrades.ts
// POST { action, ... }:
//   set_fit      { email, good_fit: true|false, note? }   history kept
//   start        { email, offer, override_note? }   not ready → override_note required
//   record_after { email, offer, on, cents? }       an upgrade that already happened (signed)
//   step         { id, step: call_set|call_held|proposal|result, on, result?, cents?, note? }
//   undo         { id }                             takes back the last step
//   cancel       { id, reason? }                    closes it; never deleted
// Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { NextResponse } from 'next/server';
import { requireHubSession } from '@/lib/hub-session';
import { getServiceSupabase } from '@/lib/supabase-admin';
import { OWNER, denverDate, isDate } from '@/lib/budget';
import { CT, UPGRADE_COLS, clientFailure, loadClientData, must } from '@/lib/client-db';
import { allJourneys } from '@/lib/journey';
import {
  OFFERS, RESULTS, STEP_LABEL, cancelPatch, isOffer, isOpenInvite, isResult, nextStep, readiness, stageText, stepPatch, undoPatch,
  type StepName, type UpgradeRow,
} from '@/lib/upgrades';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
const cents = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100000000 ? v : null);
const STEPS: StepName[] = ['call_set', 'call_held', 'proposal', 'result'];

function failure(e: unknown) {
  // The database allows one open invitation per person (index bl_upgrades_one_open).
  if (e instanceof Error && /bl_upgrades_one_open|duplicate key/i.test(e.message)) return bad('This person already has an open invitation.', 409);
  return clientFailure('hub/upgrades', e, 'Something went wrong loading or saving the upgrades.');
}

async function people(today: string) {
  const data = await loadClientData(getServiceSupabase());
  const fit = new Map(data.fit.map((f) => [f.email, f]));
  const academy = new Map(data.academy.map((a) => [a.email, a]));
  const ready = (email: string) => readiness({
    academy: academy.get(email) ?? null, payments: data.payments.filter((p) => p.payer_email === email), goodFit: fit.get(email)?.good_fit ?? null,
  }, today);
  return { data, fit, journeys: allJourneys(data, today), ready };
}

export async function GET() {
  const denied = await requireHubSession();
  if (denied) return denied;
  try {
    const today = denverDate();
    const { data, fit, journeys, ready } = await people(today);
    const ups = data.upgrades;
    const openBy = new Set(ups.filter(isOpenInvite).map((u) => u.email));
    const candidates = journeys
      .map((j) => {
        const f = fit.get(j.email);
        const r = ready(j.email);
        return {
          email: j.email, name: j.name, business: j.business, stage: j.stage, ...r,
          suggestedLabel: r.suggested ? OFFERS[r.suggested] : null, fitNote: f?.note ?? null, fitBy: f?.set_by ?? null,
        };
      })
      .filter((c) => !openBy.has(c.email) && (c.qualifies || c.goodFit !== null));
    const view = (u: UpgradeRow) => ({
      id: u.id, email: u.email, name: u.name ?? u.email, offer: u.offer, offerLabel: OFFERS[u.offer] ?? u.offer,
      invitedOn: u.invited_on, invitedBy: u.invited_by, callOn: u.call_on, callSetBy: u.call_set_by, callHeldOn: u.call_held_on, callHeldBy: u.call_held_by,
      proposalOn: u.proposal_on, proposalBy: u.proposal_by, proposalCents: u.proposal_cents,
      result: u.result, resultLabel: u.result ? RESULTS[u.result] : null, resultOn: u.result_on, resultBy: u.result_by, resultCents: u.result_cents,
      recordedAfter: u.recorded_after, overrideNote: u.override_note, readyReason: u.ready_reason, notes: u.notes,
      cancelled: Boolean(u.cancelled_at), cancelledBy: u.cancelled_by, cancelReason: u.cancel_reason,
      next: nextStep(u), nextLabel: nextStep(u) ? STEP_LABEL[nextStep(u)!] : null, stage: stageText(u),
    });
    return NextResponse.json({
      today, you: OWNER, offers: OFFERS, results: RESULTS,
      ready: candidates.filter((c) => c.ready),
      needsFit: candidates.filter((c) => c.qualifies && c.goodFit === null),
      notFit: candidates.filter((c) => c.goodFit === false),
      fitNotQualified: candidates.filter((c) => !c.qualifies && c.goodFit === true),
      open: ups.filter(isOpenInvite).map(view),
      closed: ups.filter((u) => !isOpenInvite(u)).sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? '')).slice(0, 50).map(view),
      everyone: journeys.filter((j) => !openBy.has(j.email)).map((j) => ({ email: j.email, name: j.name })),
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
  const email = text(body.email, 200)?.toLowerCase() ?? null;
  try {
    switch (body.action) {
      case 'set_fit': {
        if (!email) return bad('Unknown person.');
        if (typeof body.good_fit !== 'boolean') return bad('good_fit must be yes or no.');
        const cur = must(await db.from(CT.fit).select('history').eq('email', email).maybeSingle()) as { history: unknown[] } | null;
        const note = text(body.note, 300);
        const history = [...((cur?.history as unknown[]) ?? []), { good_fit: body.good_fit, by: who, at: now, ...(note ? { note } : {}) }].slice(-50);
        must(await db.from(CT.fit).upsert({ email, good_fit: body.good_fit, note, set_by: who, set_at: now, history }, { onConflict: 'email' }));
        return NextResponse.json({ ok: true });
      }

      case 'start':
      case 'record_after': {
        if (!email) return bad('Unknown person.');
        if (!isOffer(body.offer)) return bad('Pick what they are invited to.');
        const { journeys, ready } = await people(today);
        const person = journeys.find((j) => j.email === email);
        if (!person) return bad('That person is not in the Client Journey yet.', 404);
        const r = ready(email);
        const after = body.action === 'record_after';
        const on = after ? body.on : today;
        if (!isDate(on) || on > today || on < '2020-01-01') return bad('Pick the date it happened (not in the future).');
        const override = text(body.override_note, 300);
        if (!after && !r.ready && !override) return bad(`Not ready yet: ${r.missing.join('; ')}. Add a note to invite anyway.`, 409);
        const row: Record<string, unknown> = {
          email, name: person.name.slice(0, 120), offer: body.offer, ready_reason: r.reasons.join('; ').slice(0, 300) || null,
          override_note: r.ready ? null : override, missing_at_start: r.ready ? null : r.missing.join('; ').slice(0, 300),
          recorded_after: after, invited_on: on, invited_by: who, notes: text(body.notes, 300),
          history: [{ step: after ? 'recorded_after' : 'invited', on, by: who, at: now }],
        };
        if (after) Object.assign(row, { result: 'signed', result_on: on, result_by: who, result_cents: cents(body.cents) });
        const made = must(await db.from(CT.upgrades).insert(row).select('id')) as { id: string }[];
        return NextResponse.json({ ok: true, id: made[0]?.id });
      }

      case 'step':
      case 'undo':
      case 'cancel': {
        if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return bad('Unknown invitation.');
        const u = must(await db.from(CT.upgrades).select(UPGRADE_COLS).eq('id', body.id).maybeSingle()) as UpgradeRow | null;
        if (!u) return bad('That invitation was not found.', 404);
        let p;
        if (body.action === 'step') {
          if (!STEPS.includes(body.step as StepName)) return bad('Unknown step.');
          const on = isDate(body.on) ? body.on : today;
          const result = body.result === undefined ? undefined : isResult(body.result) ? body.result : null;
          if (result === null) return bad('Pick the result.');
          p = stepPatch(u, body.step as StepName, who, on, today, now, { result, cents: cents(body.cents), note: text(body.note, 300) });
        } else if (body.action === 'undo') {
          p = undoPatch(u, who, today, now);
        } else {
          p = cancelPatch(u, who, text(body.reason, 300), today, now);
        }
        if (!p.ok) return bad(p.error, 409);
        const changed = must(await db.from(CT.upgrades).update(p.patch).eq('id', u.id).eq('updated_at', u.updated_at).select('id')) as { id: string }[];
        if (!changed.length) return bad('This one was just changed somewhere else. The page will refresh.', 409);
        return NextResponse.json({ ok: true });
      }

      default:
        return bad('Unknown action.');
    }
  } catch (e) {
    return failure(e);
  }
}
