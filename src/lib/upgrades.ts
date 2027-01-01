//==============================================================================
// BL Upgrade Invitations: the rules behind /hub/upgrades (Edge cutover Part B, Stage 3; 1 Jan 2027)
//==============================================================================
// Ported from TSAI-Site lib/upgrades.ts. Someone with at least one counted
// payment, or Academy access for 60+ days, who Brett has ticked as a "good
// fit", is invited to the next step:
//   invited → call set → call held → proposal sent → result
// Each step is stamped with the date and the name of whoever clicked; Undo
// takes back the last step; rows are cancelled, never deleted. Only one open
// invitation per person (the database enforces it). Pure: no database.
// Tests: scripts/upgrades-unit-test.ts
//==============================================================================

import { HOURLY_KEY } from './budget.ts';
import { isCountedPayment, type AcademyIn, type PaymentIn } from './journey.ts';
import { addDays } from './followups.ts';

export const OFFERS = {
  coaching: 'Individual Coaching',
  masters_edge: "The Master's Edge Program",
  ai_advisory: 'AI Advisory',
  speaking: 'Speaking or training',
} as const;
export type Offer = keyof typeof OFFERS;
export const isOffer = (v: unknown): v is Offer => typeof v === 'string' && v in OFFERS;

export const RESULTS = { signed: 'Signed', not_yet: 'Not yet', declined: 'Said no' } as const;
export type Result = keyof typeof RESULTS;
export const isResult = (v: unknown): v is Result => typeof v === 'string' && v in RESULTS;

/** Academy access this long makes an upgrade invitation possible without a payment. */
export const ACADEMY_READY_DAYS = 60;
/** Budget lines (src/lib/budget.ts) that point to the next offer. */
export const COACHING_LINES = ['individual_coaching', 'group_coaching'];
export const CONSULTING_LINES = ['company_consulting', HOURLY_KEY];

export interface UpgradeRow {
  id: string;
  email: string;
  name: string | null;
  person_id: string | null;
  offer: Offer;
  ready_reason: string | null;
  override_note: string | null;
  missing_at_start: string | null;
  recorded_after: boolean;
  invited_on: string;
  invited_by: string;
  call_on: string | null;
  call_set_by: string | null;
  call_held_on: string | null;
  call_held_by: string | null;
  proposal_on: string | null;
  proposal_by: string | null;
  proposal_cents: number | null;
  result: Result | null;
  result_on: string | null;
  result_by: string | null;
  result_cents: number | null;
  notes: string | null;
  history: { step: string; on: string; by: string; at: string; note?: string }[];
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
}

//------------------------------------------------------------------------------
// Who is ready
//------------------------------------------------------------------------------
export interface Readiness {
  /** The records say they qualify (a counted payment, or Academy access for 60+ days). */
  qualifies: boolean;
  reasons: string[];
  missing: string[];
  goodFit: boolean | null; // null = not ticked either way yet
  ready: boolean;
  /** The offer the records point to; null until they qualify. */
  suggested: Offer | null;
}

/** A coaching buyer → The Master's Edge Program; a consulting buyer → AI Advisory; anyone else → coaching. The latest such payment decides. */
export function suggestedOffer(payments: PaymentIn[]): Offer {
  const latest = payments.filter(isCountedPayment).sort((a, b) => b.paid_on.localeCompare(a.paid_on))
    .find((p) => p.line_key && (COACHING_LINES.includes(p.line_key) || CONSULTING_LINES.includes(p.line_key)));
  if (!latest) return 'coaching';
  return COACHING_LINES.includes(latest.line_key!) ? 'masters_edge' : 'ai_advisory';
}

export function readiness(
  input: { academy: AcademyIn | null; payments: PaymentIn[]; goodFit: boolean | null },
  todayYmd: string,
): Readiness {
  const reasons: string[] = [];
  const missing: string[] = [];
  const since = input.academy?.since?.slice(0, 10) ?? null;
  const academyLong = Boolean(since && since <= addDays(todayYmd, -ACADEMY_READY_DAYS));
  const paid = input.payments.filter(isCountedPayment).sort((a, b) => a.paid_on.localeCompare(b.paid_on));
  const last = paid[paid.length - 1];
  if (last) reasons.push(`${paid.length === 1 ? 'Paid for' : `${paid.length} payments, the latest for`} ${last.item || 'a purchase'} (${last.paid_on})`);
  if (academyLong) reasons.push(`Academy member since ${since}`);
  const qualifies = reasons.length > 0;
  if (!qualifies) {
    missing.push(since ? `Academy member only since ${since} (${ACADEMY_READY_DAYS} days needed)` : `No payment linked to them, and no Academy access of ${ACADEMY_READY_DAYS}+ days`);
  }
  if (input.goodFit !== true) missing.push(input.goodFit === false ? 'Marked "not a good fit"' : 'Not ticked "good fit" yet');
  return {
    qualifies, reasons, missing, goodFit: input.goodFit, ready: qualifies && input.goodFit === true,
    suggested: qualifies ? suggestedOffer(paid) : null,
  };
}

//------------------------------------------------------------------------------
// Steps
//------------------------------------------------------------------------------
export type StepName = 'call_set' | 'call_held' | 'proposal' | 'result';
export const STEP_LABEL: Record<StepName | 'invited', string> = {
  invited: 'Invited', call_set: 'Call set', call_held: 'Call held', proposal: 'Proposal sent', result: 'Result',
};

export const isOpenInvite = (u: Pick<UpgradeRow, 'cancelled_at' | 'result'>) => !u.cancelled_at && !u.result;

/** The next thing to do on an open invitation. */
export function nextStep(u: UpgradeRow): StepName | null {
  if (!isOpenInvite(u)) return null;
  if (!u.call_on) return 'call_set';
  if (!u.call_held_on) return 'call_held';
  if (!u.proposal_on) return 'proposal';
  return 'result';
}

export function stageText(u: UpgradeRow): string {
  if (u.cancelled_at) return `Cancelled${u.cancel_reason ? `: ${u.cancel_reason}` : ''}`;
  if (u.result) return `${RESULTS[u.result]} (${u.result_on})`;
  if (u.proposal_on) return 'Proposal sent: waiting for their answer';
  if (u.call_held_on) return 'Call held: send the proposal';
  if (u.call_on) return `Call set for ${u.call_on}`;
  return 'Invited: set the call';
}

type Patch = { ok: true; patch: Record<string, unknown> } | { ok: false; error: string };
const hist = (u: UpgradeRow, step: string, on: string, by: string, at: string, note?: string) =>
  [...(u.history ?? []), { step, on, by, at, ...(note ? { note } : {}) }].slice(-50);

/** Mark one step. Steps go in order; the call date may be in the future, everything else not. */
export function stepPatch(
  u: UpgradeRow, step: StepName, who: string, on: string, todayYmd: string, nowIso: string,
  extra: { result?: Result; cents?: number | null; note?: string | null } = {},
): Patch {
  if (!isOpenInvite(u)) return { ok: false, error: 'This invitation is already closed.' };
  const want = nextStep(u);
  // A call can be skipped (they said yes or no without one): proposal or result may come early.
  const allowed = step === want || (step === 'result') || (step === 'proposal' && (want === 'call_set' || want === 'call_held'));
  if (!allowed) return { ok: false, error: `Next step is "${STEP_LABEL[want!]}".` };
  if (step !== 'call_set' && on > todayYmd) return { ok: false, error: 'That date is in the future.' };
  if (on < u.invited_on) return { ok: false, error: 'That date is before the invitation.' };
  const base = { history: hist(u, step, on, who, nowIso, extra.note ?? undefined), updated_at: nowIso };
  switch (step) {
    case 'call_set': return { ok: true, patch: { ...base, call_on: on, call_set_by: who } };
    case 'call_held': return { ok: true, patch: { ...base, call_held_on: on, call_held_by: who } };
    case 'proposal': return { ok: true, patch: { ...base, proposal_on: on, proposal_by: who, proposal_cents: extra.cents ?? null } };
    case 'result':
      if (!extra.result) return { ok: false, error: 'Pick the result.' };
      return { ok: true, patch: { ...base, result: extra.result, result_on: on, result_by: who, result_cents: extra.result === 'signed' ? extra.cents ?? null : null } };
  }
}

/** Take back the last step (the invitation itself is cancelled instead). */
export function undoPatch(u: UpgradeRow, who: string, todayYmd: string, nowIso: string): Patch {
  if (u.cancelled_at) return { ok: false, error: 'Cancelled invitations can’t be changed.' };
  const base = { history: hist(u, 'undo', todayYmd, who, nowIso), updated_at: nowIso };
  if (u.result) return { ok: true, patch: { ...base, result: null, result_on: null, result_by: null, result_cents: null } };
  if (u.proposal_on) return { ok: true, patch: { ...base, proposal_on: null, proposal_by: null, proposal_cents: null } };
  if (u.call_held_on) return { ok: true, patch: { ...base, call_held_on: null, call_held_by: null } };
  if (u.call_on) return { ok: true, patch: { ...base, call_on: null, call_set_by: null } };
  return { ok: false, error: 'Nothing to undo. Use Cancel to close the invitation.' };
}

export function cancelPatch(u: UpgradeRow, who: string, reason: string | null, todayYmd: string, nowIso: string): Patch {
  if (u.cancelled_at) return { ok: false, error: 'Already cancelled.' };
  return { ok: true, patch: { cancelled_at: nowIso, cancelled_by: who, cancel_reason: reason, history: hist(u, 'cancelled', todayYmd, who, nowIso, reason ?? undefined), updated_at: nowIso } };
}
