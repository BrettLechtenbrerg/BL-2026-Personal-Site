//==============================================================================
// BL Client Journey: the maths behind /hub/journey (Edge cutover Part B, Stage 3; 1 Jan 2027)
//==============================================================================
// Ported from TSAI-Site lib/journey.ts. Follows each person from first contact
// to ongoing client in 7 steps worth 100 points. Pure functions: the API route
// loads the rows (follow-ups, payments linked by email, Academy access, upgrade
// invitations) and computes with these.
// Tests: scripts/journey-unit-test.ts. Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { NOT_COUNTED_KEY } from './budget.ts';
import { FOLLOWUPS_START, STEPS, isStartSkip, personName, sourceWords, type FollowupRow } from './followups.ts';

export const JOURNEY_SINCE_DEFAULT = FOLLOWUPS_START;

/** The 7 steps and their points (total 100). Change a number here and the score follows. */
export const JOURNEY_STEPS = [
  { num: 1, key: 'first_contact', title: 'First contact', worth: 10, description: 'Came in through a form, a payment or the Academy.' },
  { num: 2, key: 'followups', title: 'Follow-ups', worth: 15, description: 'The personal Follow-Up List touches due so far that are done.' },
  { num: 3, key: 'call', title: 'Call', worth: 20, description: 'A call booked with Brett (marked on a follow-up or an upgrade invitation).' },
  { num: 4, key: 'first_purchase', title: 'First purchase', worth: 20, description: 'A first payment linked to them (Stripe email, or linked by hand on the Budget page).' },
  { num: 5, key: 'engaged', title: 'Engaged', worth: 10, description: 'Has a paid Academy course, or two or more payments.' },
  { num: 6, key: 'upgrade', title: 'Upgrade invitation', worth: 10, description: "Invited to the next step (coaching, The Master's Edge Program, AI Advisory, speaking)." },
  { num: 7, key: 'ongoing', title: 'Ongoing client', worth: 15, description: 'Paying in two or more different months, or signed an upgrade.' },
] as const;
export type JourneyStepKey = (typeof JOURNEY_STEPS)[number]['key'];

//------------------------------------------------------------------------------
// Inputs
//------------------------------------------------------------------------------
export interface PaymentIn {
  id: string;
  paid_on: string;
  amount_cents: number;
  line_key: string | null;
  item: string | null;
  payer: string | null;
  payer_email: string | null;
  voided_at: string | null;
}
/** Someone with access to at least one paid Academy course. `since` = their first such access. */
export interface AcademyIn { email: string; name: string; since: string; courses: number }
export interface AccessIn { user_id: string; course_id: string; source: string; created_at: string }
export interface MemberIn { id: string; name: string | null; email: string | null; role?: string | null }

/**
 * Academy access rows → one line per member who holds a paid course. Site admins (Brett's own
 * logins) are left out, and so is access to a course that is free to every member.
 */
export function academyMembers(access: AccessIn[], users: MemberIn[], paidCourseIds: string[]): AcademyIn[] {
  const paid = new Set(paidCourseIds);
  const byId = new Map(users.map((u) => [u.id, u]));
  const out = new Map<string, AcademyIn>();
  for (const a of access) {
    const u = byId.get(a.user_id);
    const email = u?.email?.trim().toLowerCase();
    if (!u || !email || u.role === 'admin' || a.source === 'free' || !paid.has(a.course_id)) continue;
    const cur = out.get(email);
    if (!cur) out.set(email, { email, name: u.name?.trim() || email.split('@')[0], since: a.created_at, courses: 1 });
    else { cur.courses += 1; if (a.created_at < cur.since) cur.since = a.created_at; }
  }
  return [...out.values()];
}
export interface UpgradeIn {
  id: string;
  email: string;
  name: string | null;
  offer: string;
  invited_on: string;
  invited_by: string;
  call_on: string | null;
  call_held_on: string | null;
  proposal_on: string | null;
  result: string | null;
  result_on: string | null;
  cancelled_at: string | null;
  recorded_after: boolean;
}

/** A payment that counts: not voided, money in (not a refund), and not filed as "not BL business". */
export const isCountedPayment = (p: Pick<PaymentIn, 'voided_at' | 'amount_cents' | 'line_key'>) =>
  !p.voided_at && p.amount_cents > 0 && p.line_key !== NOT_COUNTED_KEY;

//------------------------------------------------------------------------------
// Outputs
//------------------------------------------------------------------------------
export interface JourneyStep {
  num: number;
  key: JourneyStepKey;
  title: string;
  description: string;
  worth: number;
  earned: number;
  state: 'done' | 'doing' | 'todo';
  detail: string;
}

export type Stage = 'lead' | 'talked' | 'client' | 'academy' | 'ongoing';
export const STAGE_LABEL: Record<Stage, string> = {
  lead: 'Lead', talked: 'Talked with Brett', client: 'Client', academy: 'Academy member', ongoing: 'Ongoing client',
};

export interface PersonJourney {
  email: string;
  name: string;
  business: string | null;
  source: string;
  firstContact: string | null;
  stage: Stage;
  score: number;
  steps: JourneyStep[];
  nextStep: string;
  needsAction: string[];
  overdue: number;
  paidCents: number;
  payments: { on: string; cents: number; item: string }[];
  academySince: string | null;
  callOn: string | null;
  upgrade: { offer: string; state: string } | null;
  followups: { step: string; title: string; channel: string; due: string; status: string; on: string | null; by: string | null; outcome: string | null; note: string | null }[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** One person's journey. `todayYmd` = Denver date. */
export function personJourney(
  input: { email: string; followups: FollowupRow[]; payments: PaymentIn[]; academy: AcademyIn | null; upgrades: UpgradeIn[] },
  todayYmd: string,
): PersonJourney {
  const email = input.email.toLowerCase();
  const fus = [...input.followups].sort((a, b) => a.due_on.localeCompare(b.due_on));
  const pays = input.payments.filter(isCountedPayment).sort((a, b) => a.paid_on.localeCompare(b.paid_on));
  const ups = input.upgrades.filter((u) => !u.cancelled_at).sort((a, b) => a.invited_on.localeCompare(b.invited_on));
  const academy = input.academy;
  const academySince = academy ? academy.since.slice(0, 10) : null;

  const first = [...fus].sort((a, b) => a.lead_on.localeCompare(b.lead_on))[0];
  const contactDates = [first?.lead_on, pays[0]?.paid_on, academySince, ups[0]?.invited_on].filter(Boolean) as string[];
  const firstContact = contactDates.sort()[0] ?? null;
  const name = first ? personName(first) : academy?.name || ups[0]?.name || pays.find((p) => p.payer)?.payer || email.split('@')[0];
  const business = fus.find((f) => f.business)?.business ?? null;
  const source = first ? sourceWords(first.form_id).label : pays.length ? 'Payment' : academy ? 'Academy' : ups.length ? 'Upgrade invitation' : 'Unknown';

  // Step 2: personal touches due so far (the automatic emails are the site's job, so they never count for or against anyone).
  // Touches the system skipped when the schedule was made don't count either way.
  const due = fus.filter((f) => f.channel === 'personal' && f.due_on <= todayYmd && !isStartSkip(f));
  const finished = due.filter((f) => ['sent', 'done', 'skipped', 'stopped'].includes(f.status));
  const overdue = fus.filter((f) => f.channel === 'personal' && (f.status === 'pending' || f.status === 'failed') && f.due_on < todayYmd);
  const fuFrac = due.length ? finished.length / due.length : 0;

  const booked = fus.find((f) => f.outcome === 'booked_call');
  const upCall = ups.find((u) => u.call_held_on || u.call_on);
  const callOn = booked?.done_on ?? upCall?.call_held_on ?? upCall?.call_on ?? null;

  const months = new Set(pays.map((p) => p.paid_on.slice(0, 7)));
  const signed = ups.find((u) => u.result === 'signed');
  const engaged = Boolean(academy) || pays.length >= 2;
  const ongoing = months.size >= 2 || Boolean(signed);
  const paidCents = pays.reduce((s, p) => s + p.amount_cents, 0);

  const parts: Record<JourneyStepKey, { frac: number; detail: string }> = {
    first_contact: { frac: firstContact ? 1 : 0, detail: firstContact ? `${source}, ${firstContact}` : 'Not yet' },
    followups: {
      frac: fuFrac,
      detail: !fus.length ? 'Not on the Follow-Up List' : !due.length ? 'None due yet' : `${finished.length} of ${due.length} due done${overdue.length ? `, ${overdue.length} overdue` : ''}`,
    },
    call: { frac: callOn ? 1 : 0, detail: callOn ? `Call ${callOn}` : 'No call yet' },
    first_purchase: { frac: pays.length ? 1 : 0, detail: pays.length ? `${pays[0].item || 'Payment'}, ${pays[0].paid_on}` : 'No payment linked yet' },
    engaged: {
      frac: engaged ? 1 : 0,
      detail: academy ? `Academy member since ${academySince}` : pays.length >= 2 ? `${pays.length} payments` : 'Not yet',
    },
    upgrade: { frac: ups.length ? 1 : 0, detail: ups.length ? `Invited ${ups[ups.length - 1].invited_on} (${ups[ups.length - 1].offer.replace(/_/g, ' ')})` : 'Not invited yet' },
    ongoing: {
      frac: ongoing ? 1 : 0,
      detail: signed ? `Signed ${signed.result_on}` : months.size >= 2 ? `Paid in ${months.size} months` : 'Not yet',
    },
  };

  const steps: JourneyStep[] = JOURNEY_STEPS.map((s) => {
    const p = parts[s.key];
    return {
      num: s.num, key: s.key, title: s.title, description: s.description, worth: s.worth,
      earned: round1(s.worth * p.frac), state: p.frac >= 1 ? 'done' : p.frac > 0 ? 'doing' : 'todo', detail: p.detail,
    };
  });
  const score = Math.round(steps.reduce((s, x) => s + x.earned, 0));

  const stage: Stage = ongoing ? 'ongoing' : academy ? 'academy' : pays.length ? 'client' : callOn ? 'talked' : 'lead';
  const needsAction: string[] = overdue.map((f) => `${STEPS[f.step_key]?.title ?? f.step_key} (was due ${f.due_on})`);
  const openUp = ups.find((u) => !u.result);
  if (openUp) {
    if (!openUp.call_on && !openUp.call_held_on) needsAction.push('Upgrade invitation: set the call');
    else if (openUp.call_held_on && !openUp.proposal_on) needsAction.push('Upgrade invitation: send the proposal');
  }
  const nextTouch = fus.find((f) => f.channel === 'personal' && (f.status === 'pending' || f.status === 'failed') && f.due_on >= todayYmd);
  const todo = steps.find((s) => s.state !== 'done');
  const nextStep = needsAction[0]
    ?? (nextTouch ? `${STEPS[nextTouch.step_key]?.title ?? nextTouch.step_key} on ${nextTouch.due_on}`
      : todo ? `${todo.title}: ${todo.detail}` : 'All 7 steps done');

  return {
    email, name, business, source, firstContact, stage, score, steps, nextStep, needsAction, overdue: overdue.length,
    paidCents, payments: pays.map((p) => ({ on: p.paid_on, cents: p.amount_cents, item: p.item || 'Payment' })),
    academySince, callOn,
    upgrade: openUp ? { offer: openUp.offer, state: openUp.proposal_on ? 'proposal sent' : openUp.call_held_on ? 'call held' : openUp.call_on ? 'call set' : 'invited' }
      : signed ? { offer: signed.offer, state: 'signed' } : null,
    followups: fus.map((f) => ({
      step: f.step_key, title: STEPS[f.step_key]?.title ?? f.step_key, channel: f.channel, due: f.due_on, status: f.status,
      on: f.done_on, by: f.done_by, outcome: f.outcome, note: f.note,
    })),
  };
}

export interface JourneyInput { followups: FollowupRow[]; payments: PaymentIn[]; academy: AcademyIn[]; upgrades: UpgradeIn[] }

/** Everyone: one journey per email found in any of the inputs. */
export function allJourneys(input: JourneyInput, todayYmd: string): PersonJourney[] {
  const by = new Map<string, { followups: FollowupRow[]; payments: PaymentIn[]; academy: AcademyIn | null; upgrades: UpgradeIn[] }>();
  const get = (e: string) => {
    const k = e.toLowerCase();
    if (!by.has(k)) by.set(k, { followups: [], payments: [], academy: null, upgrades: [] });
    return by.get(k)!;
  };
  for (const f of input.followups) get(f.email).followups.push(f);
  for (const p of input.payments) if (p.payer_email) get(p.payer_email).payments.push(p);
  for (const a of input.academy) get(a.email).academy = a;
  for (const u of input.upgrades) get(u.email).upgrades.push(u);
  return [...by.entries()].map(([email, v]) => personJourney({ email, ...v }, todayYmd))
    .sort((a, b) => (b.firstContact ?? '').localeCompare(a.firstContact ?? '') || a.name.localeCompare(b.name));
}

export interface JourneyOverview {
  since: string;
  leads: number;
  calls: number;
  clients: number;
  academyMembers: number;
  ongoing: number;
  callRate: number;
  clientRate: number;
  needsAction: number;
  avgScore: number;
  byStage: Record<Stage, number>;
  bySource: { source: string; leads: number; clients: number }[];
}

/** Totals for people whose first contact is on or after `since`. Academy members and ongoing are everyone. */
export function overview(people: PersonJourney[], since: string): JourneyOverview {
  const cohort = people.filter((p) => p.firstContact && p.firstContact >= since);
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
  const byStage = { lead: 0, talked: 0, client: 0, academy: 0, ongoing: 0 } as Record<Stage, number>;
  for (const p of cohort) byStage[p.stage]++;
  const src = new Map<string, { leads: number; clients: number }>();
  for (const p of cohort) {
    const s = src.get(p.source) ?? { leads: 0, clients: 0 };
    s.leads++;
    if (p.payments.length) s.clients++;
    src.set(p.source, s);
  }
  const calls = cohort.filter((p) => p.callOn).length;
  const clients = cohort.filter((p) => p.payments.length).length;
  return {
    since, leads: cohort.length, calls, clients,
    academyMembers: people.filter((p) => p.academySince).length,
    ongoing: people.filter((p) => p.stage === 'ongoing').length,
    callRate: pct(calls, cohort.length), clientRate: pct(clients, cohort.length),
    needsAction: people.filter((p) => p.needsAction.length).length,
    avgScore: cohort.length ? Math.round(cohort.reduce((s, p) => s + p.score, 0) / cohort.length) : 0,
    byStage,
    bySource: [...src.entries()].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.leads - a.leads),
  };
}
