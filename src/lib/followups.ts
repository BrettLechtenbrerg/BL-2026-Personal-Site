//==============================================================================
// BL Follow-Up List: the schedule and the rules (Edge cutover Part B, Stage 3; 1 Jan 2027)
//==============================================================================
// Ported from TSAI-Site lib/followups.ts. Every lead from 1 Jan 2027 on gets a
// short schedule by the form they sent: PERSONAL touches, which show on
// /hub/follow-ups on the day they are due, and (Stage 4) the automatic emails
// F1 to F12, which the daily send in followup-send.ts handles.
//
//   Speaking inquiry           day 1 personal reply, day 7 check-in          emails day 4, 12
//   Master's Edge application  day 1 personal reply, day 7 and 14 check-ins  emails day 4, 10, 21
//   Free eBook                 day 1 personal welcome, day 14 check-in       emails day 3, 10, 21
//   Rockstar Team quiz         day 1 personal welcome, day 14 check-in       emails day 3, 10
//   Workbook                   finished: day 1 congratulations               email day 7
//                              started: day 14 check-in                      email day 3
//
// Pure: no database, no '@/' imports, so node --test loads it
// (scripts/followups-unit-test.ts). Rows live in bl_followups.
//==============================================================================

import { denverDate } from './budget.ts';
import { BOOK_TITLE, LEAD_FORMS } from '../content/lead-forms.ts';

export const FOLLOWUPS_START = '2027-01-01';
/** Leads from before this day get no follow-ups. */
export const FRESH_START = '2027-01-01';

export type Channel = 'email' | 'personal';
/** The automatic emails. The number (f1 to f12) is the email's number in docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md. */
export type EmailStepKey =
  | 'f1-ebook-day3' | 'f2-ebook-day10' | 'f3-ebook-day21'
  | 'f4-quiz-day3' | 'f5-quiz-day10'
  | 'f6-speaking-day4' | 'f7-speaking-day12'
  | 'f8-apply-day4' | 'f9-apply-day10' | 'f10-apply-day21'
  | 'f11-workbook-day3' | 'f12-workbook-done-day7';
export type StepKey =
  | 'speaking-day1-reply' | 'speaking-day7-checkin'
  | 'apply-day1-reply' | 'apply-day7-checkin' | 'apply-day14-checkin'
  | 'day1-welcome' | 'day14-checkin'
  | 'workbook-day1-congrats'
  | EmailStepKey;
export type Status = 'pending' | 'sending' | 'sent' | 'done' | 'skipped' | 'failed' | 'stopped';

/** An automatic email this many days late is still sent; any later and it is skipped. */
export const EMAIL_LATE_DAYS = 3;

const REPLY_HINT = 'The site promised a reply within 48 hours. Call, text or email them yourself.';
const autoEmail = (n: number, day: number) =>
  ({ day, channel: 'email' as const, title: `Automatic email F${n}`, hint: 'The site sends this one on its day. Nothing for you to do.' });
export const STEPS: Record<StepKey, { day: number; channel: Channel; title: string; hint: string }> = {
  'speaking-day1-reply': { day: 1, channel: 'personal', title: 'Personal reply to the speaking request', hint: REPLY_HINT },
  'speaking-day7-checkin': { day: 7, channel: 'personal', title: 'Check-in', hint: 'Check in on their event: any questions, and is a short call the next step?' },
  'apply-day1-reply': { day: 1, channel: 'personal', title: 'Personal reply to the application', hint: REPLY_HINT },
  'apply-day7-checkin': { day: 7, channel: 'personal', title: 'Check-in', hint: 'Check in on their application: any questions, and is a call the next step?' },
  'apply-day14-checkin': { day: 14, channel: 'personal', title: 'Check-in', hint: 'One more check-in on their application.' },
  'day1-welcome': { day: 1, channel: 'personal', title: 'Personal welcome', hint: 'A short personal email, text or call: thank them, ask what they are working on.' },
  'day14-checkin': { day: 14, channel: 'personal', title: 'Personal check-in', hint: 'Check in personally and offer a free call.' },
  'workbook-day1-congrats': { day: 1, channel: 'personal', title: 'Congratulate them on finishing the workbook', hint: 'Congratulate them and ask for their biggest takeaway.' },
  'f1-ebook-day3': autoEmail(1, 3),
  'f2-ebook-day10': autoEmail(2, 10),
  'f3-ebook-day21': autoEmail(3, 21),
  'f4-quiz-day3': autoEmail(4, 3),
  'f5-quiz-day10': autoEmail(5, 10),
  'f6-speaking-day4': autoEmail(6, 4),
  'f7-speaking-day12': autoEmail(7, 12),
  'f8-apply-day4': autoEmail(8, 4),
  'f9-apply-day10': autoEmail(9, 10),
  'f10-apply-day21': autoEmail(10, 21),
  'f11-workbook-day3': autoEmail(11, 3),
  'f12-workbook-done-day7': autoEmail(12, 7),
};
export const isEmailStep = (k: string): k is EmailStepKey => STEPS[k as StepKey]?.channel === 'email';

/** What happened on a personal touch (the Done button). */
export const OUTCOMES = {
  talked: 'Talked with them',
  emailed: 'Sent a personal email or text',
  left_message: 'Left a message',
  booked_call: 'Booked a call',
  not_interested: 'Not interested',
  other: 'Other',
} as const;
export type Outcome = keyof typeof OUTCOMES;
export const isOutcome = (v: unknown): v is Outcome => typeof v === 'string' && v in OUTCOMES;

//------------------------------------------------------------------------------
// Where they came from (form ids from src/content/lead-forms.ts)
//------------------------------------------------------------------------------
/** Twenty card label (the middle of "BL · <label> · <name>") → form id, for leads found by the daily sweep. */
export const LABEL_TO_FORM: Record<string, string> = Object.fromEntries(
  Object.entries(LEAD_FORMS).map(([id, form]) => [form.label, id]),
);

/** Short words for the list, the reports and the text messages. */
export function sourceWords(formId: string): { label: string; how: string } {
  if (formId === 'ebook') return { label: LEAD_FORMS.ebook.label, how: `downloaded my free book, ${BOOK_TITLE}` };
  if (formId === 'team-quiz') return { label: LEAD_FORMS['team-quiz'].label, how: 'took my Rockstar Team quiz' };
  if (formId === 'masters-edge-apply') return { label: LEAD_FORMS['masters-edge-apply'].label, how: "applied to The Master's Edge Program" };
  if (formId === 'book-brett') return { label: LEAD_FORMS['book-brett'].label, how: 'asked about having me speak at your event' };
  if (formId === 'workbook') return { label: LEAD_FORMS.workbook.label, how: "started The Master's Edge workbook" };
  return { label: 'Website', how: 'connected with me at brettlechtenberg.com' };
}

/**
 * The message the Text button fills in on a personal touch, in Brett's voice. He edits it before Send.
 * `bookingLink` is the free-call page (links.booking in src/lib/utils.ts), handed in so this file stays pure.
 */
export function touchText(step: StepKey, firstName: string | null, formId: string, bookingLink: string): string {
  const hi = `Hi ${firstName?.trim() || 'there'}`;
  const call = `pick a time here: ${bookingLink}`;
  const body = ((): string => {
    switch (step) {
      case 'speaking-day1-reply':
        return `${hi}, it's Brett Lechtenberg. Thank you for asking about having me speak at your event. I'd like to hear more about it. When is a good time for a short call? You can also ${call}`;
      case 'apply-day1-reply':
        return `${hi}, it's Brett Lechtenberg. Thank you for applying to The Master's Edge Program. I'd like to talk it through with you. When is a good time for a call? You can also ${call}`;
      case 'workbook-day1-congrats':
        return `${hi}, it's Brett Lechtenberg. Congratulations on finishing The Master's Edge workbook. That takes real work. What was your biggest takeaway?`;
      case 'speaking-day7-checkin':
        return `${hi}, it's Brett, checking in on your event. Do you have any questions I can answer? If a short call would help, ${call}`;
      case 'apply-day7-checkin':
      case 'apply-day14-checkin':
        return `${hi}, it's Brett, checking in on your Master's Edge application. Do you have any questions I can answer? If a call would help, ${call}`;
      case 'day14-checkin':
        return `${hi}, it's Brett, checking in. ${formId === 'workbook' ? 'How is the workbook going?' : 'How are things going with your team?'} If a free call with me would help, ${call}`;
      default:
        return `${hi}, it's Brett Lechtenberg. I saw you ${sourceWords(formId).how}. Thank you! What are you working on right now?`;
    }
  })();
  return `${body}\n\nBrett`;
}

/** Which personal touches a lead gets, by the form they sent. `event` is the workbook's "started" or "completed". */
export function stepsFor(formId: string, event?: string | null): StepKey[] {
  if (formId === 'book-brett') return ['speaking-day1-reply', 'speaking-day7-checkin'];
  if (formId === 'masters-edge-apply') return ['apply-day1-reply', 'apply-day7-checkin', 'apply-day14-checkin'];
  if (formId === 'workbook') return event === 'completed' ? ['workbook-day1-congrats'] : ['day14-checkin'];
  return ['day1-welcome', 'day14-checkin'];
}

/** Which automatic emails a lead gets, by the form they sent. A form with no set (a card the sweep cannot place) gets none. */
export function emailStepsFor(formId: string, event?: string | null): EmailStepKey[] {
  if (formId === 'ebook') return ['f1-ebook-day3', 'f2-ebook-day10', 'f3-ebook-day21'];
  if (formId === 'team-quiz') return ['f4-quiz-day3', 'f5-quiz-day10'];
  if (formId === 'book-brett') return ['f6-speaking-day4', 'f7-speaking-day12'];
  if (formId === 'masters-edge-apply') return ['f8-apply-day4', 'f9-apply-day10', 'f10-apply-day21'];
  if (formId === 'workbook') return event === 'completed' ? ['f12-workbook-done-day7'] : ['f11-workbook-day3'];
  return [];
}

//------------------------------------------------------------------------------
// Dates
//------------------------------------------------------------------------------
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
export const today = () => denverDate();

//------------------------------------------------------------------------------
// Building a lead's schedule
//------------------------------------------------------------------------------
export interface LeadIn {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  business?: string | null;
  personId?: string | null;
  formId: string;
  /** Workbook only: "started" or "completed". */
  event?: string | null;
  /** A few words about what they sent (the quiz's #1 gap, "Workbook: completed"). */
  detail?: string | null;
  /** The day they first came in (Denver), YYYY-MM-DD. */
  leadOn: string;
}

export interface ScheduleRow {
  email: string;
  first_name: string | null;
  last_name: string | null;
  business: string | null;
  person_id: string | null;
  form_id: string;
  detail: string | null;
  lead_on: string;
  step_key: StepKey;
  channel: Channel;
  due_on: string;
  status: Status;
  note: string | null;
  history: { action: string; on: string; by: string; at: string }[];
}

export const LATE_START_NOTE = 'Already past when they were added to the Follow-Up List';
/** Closed by the system when the schedule was made, not by a person: left out of "recent", reports and due counts. */
export const isStartSkip = (r: { note: string | null }) => r.note === LATE_START_NOTE;
const cut = (s: string | null | undefined, n: number) => (s && s.trim() ? s.trim().slice(0, n) : null);

/**
 * The rows for one lead. Leads from before `startYmd` get none. A lead added late (found by the
 * sweep) doesn't get a pile of stale work: touches more than 2 days past are skipped, except the
 * latest past personal touch, which stays on the list so nobody is forgotten. An automatic email
 * more than EMAIL_LATE_DAYS past is skipped too: it is never sent late.
 */
export function buildSchedule(lead: LeadIn, todayYmd: string, nowIso = new Date().toISOString(), startYmd = FRESH_START): ScheduleRow[] {
  const email = lead.email.trim().toLowerCase();
  if (!email.includes('@') || lead.leadOn < startYmd) return [];
  const personal = stepsFor(lead.formId, lead.event);
  const stale = (key: StepKey) => daysBetween(addDays(lead.leadOn, STEPS[key].day), todayYmd) > (STEPS[key].channel === 'email' ? EMAIL_LATE_DAYS : 2);
  const pastPersonal = personal.filter(stale);
  const keepPersonal = pastPersonal[pastPersonal.length - 1];
  return [...personal, ...emailStepsFor(lead.formId, lead.event)].map((key) => {
    const due = addDays(lead.leadOn, STEPS[key].day);
    const skip = stale(key) && !(key === keepPersonal);
    return {
      email,
      first_name: cut(lead.firstName, 60),
      last_name: cut(lead.lastName, 60),
      business: cut(lead.business, 120),
      person_id: cut(lead.personId, 60),
      form_id: /^[a-z0-9-]{2,40}$/.test(lead.formId) ? lead.formId : 'other',
      detail: cut(lead.detail, 120),
      lead_on: lead.leadOn,
      step_key: key,
      channel: STEPS[key].channel,
      due_on: due,
      status: skip ? 'skipped' : 'pending',
      note: skip ? LATE_START_NOTE : null,
      history: skip ? [{ action: 'skipped', on: todayYmd, by: 'System', at: nowIso }] : [],
    };
  });
}

/** "BL · Speaking inquiry · Dana Reyes" → the form id it came from. null = not a BL lead card. */
export function formFromCardName(name: string): string | null {
  const parts = name.split(' · ');
  if (parts.length < 3 || parts[0] !== 'BL') return null;
  return LABEL_TO_FORM[parts.slice(1, -1).join(' · ')] ?? 'other';
}

//------------------------------------------------------------------------------
// The list (what the page and the reports show)
//------------------------------------------------------------------------------
export interface FollowupRow {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  business: string | null;
  person_id: string | null;
  form_id: string;
  detail: string | null;
  lead_on: string;
  step_key: StepKey;
  channel: Channel;
  due_on: string;
  status: Status;
  outcome: string | null;
  done_on: string | null;
  done_by: string | null;
  done_at: string | null;
  note: string | null;
  error: string | null;
  attempts: number;
  history: { action: string; on: string; by: string; at: string; outcome?: string; note?: string }[];
  created_at: string;
  updated_at: string;
}

export const FOLLOWUP_COLS =
  'id, email, first_name, last_name, business, person_id, form_id, detail, lead_on, step_key, channel, due_on, status, outcome, done_on, done_by, done_at, note, error, attempts, history, created_at, updated_at';

export const personName = (r: { first_name: string | null; last_name: string | null; email: string }) =>
  [r.first_name, r.last_name].filter(Boolean).join(' ') || r.email.split('@')[0];

export const isOpen = (s: Status) => s === 'pending' || s === 'failed' || s === 'sending';

export interface ListGroups {
  overdue: FollowupRow[];
  today: FollowupRow[];
  upcoming: FollowupRow[];
  recent: FollowupRow[];
  /** Automatic emails still to go: due within 7 days, or due already and not sent yet. */
  emailsWaiting: FollowupRow[];
  /** Automatic emails sent, skipped or stopped in the last 7 days. */
  emailsRecent: FollowupRow[];
}

/**
 * Personal touches: overdue / today / next 7 days, and closed in the last 7 days.
 * The automatic emails are kept apart: they are the site's work, not Brett's.
 */
export function groupList(rows: FollowupRow[], todayYmd: string): ListGroups {
  const week = addDays(todayYmd, 7);
  const byDue = (a: FollowupRow, b: FollowupRow) => a.due_on.localeCompare(b.due_on) || personName(a).localeCompare(personName(b));
  const recentFrom = addDays(todayYmd, -7);
  const closedLately = (channel: Channel) => rows
    .filter((r) => r.channel === channel && !isOpen(r.status) && (r.done_on ?? '') >= recentFrom && !isStartSkip(r))
    .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''));
  const personalOpen = rows.filter((r) => r.channel === 'personal' && isOpen(r.status));
  return {
    overdue: personalOpen.filter((r) => r.due_on < todayYmd).sort(byDue),
    today: personalOpen.filter((r) => r.due_on === todayYmd).sort(byDue),
    upcoming: personalOpen.filter((r) => r.due_on > todayYmd && r.due_on <= week).sort(byDue),
    recent: closedLately('personal'),
    emailsWaiting: rows.filter((r) => r.channel === 'email' && isOpen(r.status) && r.due_on <= week).sort(byDue),
    emailsRecent: closedLately('email'),
  };
}

//------------------------------------------------------------------------------
// Stop all follow-ups for a person
//------------------------------------------------------------------------------
/** What "Stop all" closes: every waiting row of the person, personal touches and automatic emails alike. */
export const STOPPABLE: Status[] = ['pending', 'failed'];

export function stopPatch(row: Pick<FollowupRow, 'history'>, who: string, todayYmd: string, nowIso: string, note: string): Record<string, unknown> {
  return {
    status: 'stopped', note, done_on: todayYmd, done_by: who, done_at: nowIso, updated_at: nowIso,
    history: [...(row.history ?? []), { action: 'stopped', on: todayYmd, by: who, at: nowIso, note }].slice(-50),
  };
}

//------------------------------------------------------------------------------
// Clicks on the list (Done / Skip / Undo): the patch to save
//------------------------------------------------------------------------------
export type ClickAction = 'done' | 'skip' | 'undo';

export function clickPatch(
  row: Pick<FollowupRow, 'status' | 'channel' | 'history'>,
  action: ClickAction,
  who: string,
  todayYmd: string,
  nowIso: string,
  extra: { outcome?: string | null; note?: string | null } = {},
): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const entry = { action, on: todayYmd, by: who, at: nowIso, ...(extra.outcome ? { outcome: extra.outcome } : {}), ...(extra.note ? { note: extra.note } : {}) };
  const history = [...(row.history ?? []), entry].slice(-50);
  const note = extra.note ? extra.note.slice(0, 300) : undefined;
  if (action === 'done') {
    if (row.channel !== 'personal') return { ok: false, error: 'Only a personal touch can be marked done.' };
    if (!isOpen(row.status)) return { ok: false, error: 'This one is already marked. Use Undo first.' };
    return { ok: true, patch: { status: 'done', outcome: extra.outcome ?? null, done_on: todayYmd, done_by: who, done_at: nowIso, ...(note !== undefined ? { note } : {}), history, updated_at: nowIso } };
  }
  if (action === 'skip') {
    if (!isOpen(row.status) || row.status === 'sending') return { ok: false, error: 'Only a waiting touch can be skipped.' };
    return { ok: true, patch: { status: 'skipped', done_on: todayYmd, done_by: who, done_at: nowIso, ...(note !== undefined ? { note } : {}), history, updated_at: nowIso } };
  }
  if (row.status === 'sent' || row.status === 'sending') return { ok: false, error: 'A sent email can’t be unsent.' };
  if (isOpen(row.status)) return { ok: false, error: 'Nothing to undo.' };
  return { ok: true, patch: { status: 'pending', outcome: null, done_on: null, done_by: null, done_at: null, error: null, history, updated_at: nowIso } };
}
