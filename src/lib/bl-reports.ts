//==============================================================================
// BL daily + weekly reports to Brett (Edge cutover Part B, Stage 3; 1 Jan 2027)
//==============================================================================
// Ported from TSAI-Site lib/tsai-reports.ts. Emailed to Brett only by
// /api/cron/client-system (14:30 UTC, about 7:30 AM Utah in winter):
//   daily   Tuesday to Saturday mornings, about the day before: new leads,
//           automatic emails sent and waiting, personal touches done and not
//           done, calls booked, upgrade steps, payments.
//   weekly  Monday mornings: last week (with the automatic emails sent), this
//           week's touches, overdue, upgrade invitations, payments.
// Off until BL_REPORTS=on. Pure: data comes in, numbers and email text come
// out (scripts/bl-reports-unit-test.ts). Privacy: names, where they came from
// and step names only (no email addresses or phone numbers).
//==============================================================================

import { NOT_COUNTED_KEY, weekday } from './budget.ts';
import { OUTCOMES, isEmailStep, isStartSkip, STEPS, addDays, isOpen, personName, sourceWords, type FollowupRow } from './followups.ts';
import { emailNumber, emailSubject } from './followup-emails.ts';
import { OFFERS, isOpenInvite, stageText, type UpgradeRow } from './upgrades.ts';

export const DEFAULT_BL_REPORT_TO = 'brett@brettlechtenberg.com';
export type ReportKind = 'daily' | 'weekly';

//------------------------------------------------------------------------------
// Which report is due this morning
//------------------------------------------------------------------------------
/** Tue–Sat mornings: the day before (Mon–Fri). Sun and Mon mornings: none. */
export function dailyReportDay(today: string): string | null {
  const w = weekday(today);
  return w >= 2 && w <= 6 ? addDays(today, -1) : null;
}
export const isMonday = (ymd: string) => weekday(ymd) === 1;
export function weekRanges(monday: string) {
  return { last: { from: addDays(monday, -7), to: addDays(monday, -1) }, next: { from: monday, to: addDays(monday, 6) } };
}

//------------------------------------------------------------------------------
// Inputs
//------------------------------------------------------------------------------
export interface ReportPayment {
  paid_on: string; amount_cents: number; line_key: string | null; item: string | null; payer: string | null;
  payer_email: string | null; voided_at: string | null; source: string;
}
export interface ReportInput {
  followups: FollowupRow[];
  payments: ReportPayment[];
  upgrades: UpgradeRow[];
  /** For names of people known only from payments or the Academy. */
  names: Map<string, string>;
  /** Whether the automatic follow-up emails are going out, and if not, why in a few plain words. */
  autoEmails: { on: boolean; why: string | null };
}

//------------------------------------------------------------------------------
// Outputs
//------------------------------------------------------------------------------
export interface Line { name: string; what: string; by?: string | null; on?: string | null }
export interface DailyData {
  date: string;
  newLeads: Line[];
  autoEmails: { on: boolean; why: string | null };
  /** Automatic emails that went out that day. */
  emailsSent: Line[];
  /** Automatic emails due by that day and still not sent. */
  emailsWaiting: number;
  touchesDone: Line[];
  dueNotDone: Line[];
  olderOverdue: number;
  callsBooked: Line[];
  upgradeSteps: Line[];
  payments: { count: number; totalCents: number; linked: Line[]; unlinked: number };
}
export interface WeeklyData {
  monday: string;
  newLeads: number;
  bySource: { source: string; count: number }[];
  autoEmails: { on: boolean; why: string | null };
  /** Automatic emails sent last week, counted by email (F1 to F12). */
  emailsSent: { what: string; count: number }[];
  done: Line[];
  callsBooked: Line[];
  dueThisWeek: Line[];
  overdue: { name: string; count: number; oldest: string }[];
  upgrades: { open: Line[]; signed: Line[] };
  sales: { count: number; totalCents: number };
}

const firstLeadOn = (rows: FollowupRow[]) => {
  const by = new Map<string, FollowupRow>();
  for (const r of rows) {
    const cur = by.get(r.email);
    if (!cur || r.lead_on < cur.lead_on) by.set(r.email, r);
  }
  return by;
};
const nameOf = (email: string, input: ReportInput, fu?: FollowupRow, payer?: string | null) =>
  (fu ? personName(fu) : input.names.get(email) ?? (payer?.trim() || email.split('@')[0]));
// Never the address itself: a person saved without a name shows as the part before the @.
const upName = (u: Pick<UpgradeRow, 'name' | 'email'>) => u.name ?? u.email.split('@')[0];
const stepTitle = (r: FollowupRow) => STEPS[r.step_key]?.title ?? r.step_key;
// "F1: One strategy to try with your team this week"
const emailTitle = (r: FollowupRow) => (isEmailStep(r.step_key) ? `${emailNumber(r.step_key)}: ${emailSubject(r.step_key)}` : stepTitle(r));
const emailSent = (r: FollowupRow) => r.channel === 'email' && r.status === 'sent';
const counted = (p: ReportPayment) => !p.voided_at && p.line_key !== NOT_COUNTED_KEY;
const byHuman = (r: FollowupRow) => Boolean(r.done_by) && r.done_by !== 'System' && !isStartSkip(r);

export function computeDaily(input: ReportInput, date: string): DailyData {
  const fus = input.followups;
  const first = firstLeadOn(fus);
  const newLeads = [...first.values()].filter((r) => r.lead_on === date)
    .map((r) => ({ name: personName(r), what: sourceWords(r.form_id).label }));
  const emailsSent = fus.filter((r) => emailSent(r) && r.done_on === date).map((r) => ({ name: personName(r), what: emailTitle(r) }));
  const emailsWaiting = fus.filter((r) => r.channel === 'email' && (r.status === 'pending' || r.status === 'failed') && r.due_on <= date).length;
  const touchesDone = fus.filter((r) => r.channel === 'personal' && (r.status === 'done' || r.status === 'skipped') && r.done_on === date && byHuman(r))
    .map((r) => ({ name: personName(r), what: `${stepTitle(r)}${r.status === 'skipped' ? ' (skipped)' : r.outcome && r.outcome in OUTCOMES ? `: ${OUTCOMES[r.outcome as keyof typeof OUTCOMES]}` : ''}`, by: r.done_by }));
  const openPersonal = fus.filter((r) => r.channel === 'personal' && isOpen(r.status));
  const dueNotDone = openPersonal.filter((r) => r.due_on === date).map((r) => ({ name: personName(r), what: stepTitle(r), on: r.due_on }));
  const olderOverdue = openPersonal.filter((r) => r.due_on < date).length;
  const callsBooked: Line[] = [
    ...fus.filter((r) => r.outcome === 'booked_call' && r.done_on === date).map((r) => ({ name: personName(r), what: 'Booked a call (follow-up)', by: r.done_by })),
    ...input.upgrades.filter((u) => !u.cancelled_at && u.history?.some((h) => h.step === 'call_set' && h.on === date))
      .map((u) => ({ name: upName(u), what: `Upgrade call set for ${u.call_on}`, by: u.call_set_by })),
  ];
  const upgradeSteps: Line[] = input.upgrades.flatMap((u) => (u.history ?? []).filter((h) => h.on === date && h.step !== 'call_set')
    .map((h) => ({ name: upName(u), what: `${OFFERS[u.offer] ?? u.offer}: ${h.step.replace(/_/g, ' ')}`, by: h.by })));
  const pays = input.payments.filter((p) => p.paid_on === date && counted(p));
  return {
    date, newLeads, autoEmails: input.autoEmails, emailsSent, emailsWaiting, touchesDone, dueNotDone, olderOverdue, callsBooked, upgradeSteps,
    payments: {
      count: pays.filter((p) => p.amount_cents > 0).length,
      totalCents: pays.reduce((s, p) => s + p.amount_cents, 0),
      linked: pays.filter((p) => p.payer_email && p.amount_cents > 0).map((p) => ({ name: nameOf(p.payer_email!, input, first.get(p.payer_email!), p.payer), what: p.item || 'Payment' })),
      unlinked: pays.filter((p) => !p.payer_email && p.amount_cents > 0).length,
    },
  };
}

export function computeWeekly(input: ReportInput, monday: string): WeeklyData {
  const { last, next } = weekRanges(monday);
  const inLast = (d: string | null) => Boolean(d && d >= last.from && d <= last.to);
  const fus = input.followups;
  const first = firstLeadOn(fus);
  const leads = [...first.values()].filter((r) => inLast(r.lead_on));
  const src = new Map<string, number>();
  for (const r of leads) src.set(sourceWords(r.form_id).label, (src.get(sourceWords(r.form_id).label) ?? 0) + 1);
  const done: Line[] = [
    ...fus.filter((r) => r.channel === 'personal' && (r.status === 'done' || r.status === 'skipped') && inLast(r.done_on) && byHuman(r))
      .map((r) => ({ name: personName(r), what: `${stepTitle(r)}${r.status === 'skipped' ? ' (skipped)' : ''}`, on: r.done_on })),
    ...input.upgrades.flatMap((u) => (u.history ?? []).filter((h) => inLast(h.on) && h.by !== 'System')
      .map((h) => ({ name: upName(u), what: `Upgrade (${OFFERS[u.offer] ?? u.offer}): ${h.step.replace(/_/g, ' ')}`, on: h.on }))),
  ].sort((a, b) => (a.on ?? '').localeCompare(b.on ?? ''));
  const openPersonal = fus.filter((r) => r.channel === 'personal' && isOpen(r.status));
  const overdueBy = new Map<string, { name: string; count: number; oldest: string }>();
  for (const r of openPersonal.filter((x) => x.due_on < monday)) {
    const o = overdueBy.get(r.email) ?? { name: personName(r), count: 0, oldest: r.due_on };
    o.count++;
    if (r.due_on < o.oldest) o.oldest = r.due_on;
    overdueBy.set(r.email, o);
  }
  const pays = input.payments.filter((p) => inLast(p.paid_on) && counted(p));
  const sentBy = new Map<string, { what: string; count: number; n: number }>();
  for (const r of fus.filter((x) => emailSent(x) && inLast(x.done_on))) {
    const cur = sentBy.get(r.step_key) ?? { what: emailTitle(r), count: 0, n: isEmailStep(r.step_key) ? Number(emailNumber(r.step_key).slice(1)) : 99 };
    cur.count++;
    sentBy.set(r.step_key, cur);
  }
  return {
    monday,
    newLeads: leads.length,
    bySource: [...src.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
    autoEmails: input.autoEmails,
    emailsSent: [...sentBy.values()].sort((a, b) => a.n - b.n).map(({ what, count }) => ({ what, count })),
    done,
    callsBooked: [
      ...fus.filter((r) => r.outcome === 'booked_call' && inLast(r.done_on)).map((r) => ({ name: personName(r), what: 'Booked a call', by: r.done_by })),
      ...input.upgrades.filter((u) => !u.cancelled_at && u.history?.some((h) => h.step === 'call_set' && inLast(h.on))).map((u) => ({ name: upName(u), what: `Upgrade call ${u.call_on}`, by: u.call_set_by })),
    ],
    dueThisWeek: openPersonal.filter((r) => r.due_on >= next.from && r.due_on <= next.to)
      .sort((a, b) => a.due_on.localeCompare(b.due_on)).map((r) => ({ name: personName(r), what: stepTitle(r), on: r.due_on })),
    overdue: [...overdueBy.values()].sort((a, b) => a.oldest.localeCompare(b.oldest)),
    upgrades: {
      open: input.upgrades.filter(isOpenInvite).map((u) => ({ name: upName(u), what: `${OFFERS[u.offer] ?? u.offer}: ${stageText(u)}` })),
      signed: input.upgrades.filter((u) => u.result === 'signed' && inLast(u.result_on)).map((u) => ({ name: upName(u), what: OFFERS[u.offer] ?? u.offer, by: u.result_by })),
    },
    sales: { count: pays.filter((p) => p.amount_cents > 0).length, totalCents: pays.reduce((s, p) => s + p.amount_cents, 0) },
  };
}

//------------------------------------------------------------------------------
// Email text
//------------------------------------------------------------------------------
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const money = (c: number) => `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export function fmtDay(ymd: string, long = false) {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric', timeZone: 'UTC' });
}
/** Safety net for the privacy rule: a name or payment description that holds an address or a number never reaches the email. */
export const scrub = (s: string) => s
  .replace(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi, '[email]')
  .replace(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[phone]');
const lineText = (l: Line) => scrub(`${l.name}: ${l.what}${l.on ? ` (${fmtDay(l.on)})` : ''}${l.by ? `, ${l.by}` : ''}`);

interface Section { title: string; lines: string[]; empty?: string; tone?: 'warn' | 'good' }
function render(subject: string, intro: string, sections: Section[], links: { label: string; href: string }[]) {
  const text = [
    intro, '',
    ...sections.flatMap((s) => [s.title.toUpperCase(), ...(s.lines.length ? s.lines.map((l) => `- ${l}`) : [s.empty ?? '- none']), '']),
    ...links.map((l) => `${l.label}: ${l.href}`),
    '', 'BL Power Hub',
  ].join('\n');
  const color = (t?: string) => (t === 'warn' ? '#9a3412' : t === 'good' ? '#065f46' : '#1A1A1A');
  const html =
    `<!doctype html><html><body style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;line-height:1.5;max-width:640px">` +
    `<p>${esc(intro)}</p>` +
    sections.map((s) => `<h3 style="margin:18px 0 4px;font-size:15px;color:${color(s.tone)}">${esc(s.title)}</h3>` +
      (s.lines.length ? `<ul style="margin:0;padding-left:20px">${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : `<p style="margin:0;color:#6b7280">${esc(s.empty ?? 'None.')}</p>`)).join('') +
    `<p style="margin-top:20px">${links.map((l) => `<a href="${esc(l.href)}" style="display:inline-block;margin:0 8px 8px 0;background:#9B1B30;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:700">${esc(l.label)}</a>`).join('')}</p>` +
    `<p style="color:#888;font-size:13px">BL Power Hub · brettlechtenberg.com</p></body></html>`;
  return { subject, text, html };
}

const notGoing = (a: { on: boolean; why: string | null }) => `Automatic emails are not going out: ${a.why ?? 'switched off'}.`;

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : /(ch|sh|s|x)$/.test(w) ? 'es' : 's'}`;

export function buildDailyEmail(d: DailyData, site: string) {
  const todo = d.dueNotDone.length + d.olderOverdue;
  const subject = `BL daily: ${fmtDay(d.date)} · ${plural(d.newLeads.length, 'new lead')} · ${todo ? `${todo} touch${todo === 1 ? '' : 'es'} to do` : 'all touches done'}`;
  const intro = `Good morning Brett. Here is ${fmtDay(d.date, true)} on brettlechtenberg.com.`;
  const sections: Section[] = [
    { title: `New leads (${d.newLeads.length})`, lines: d.newLeads.map(lineText), empty: 'No new leads.' },
    {
      title: `Automatic emails sent (${d.emailsSent.length})`, tone: d.emailsWaiting ? 'warn' : undefined,
      lines: [
        ...d.emailsSent.map(lineText),
        ...(d.emailsWaiting ? [`${plural(d.emailsWaiting, 'email')} waiting. ${d.autoEmails.on ? 'Held or not sent yet: see the Follow-Up List.' : notGoing(d.autoEmails)}`] : []),
      ],
      empty: d.autoEmails.on ? 'None sent.' : notGoing(d.autoEmails),
    },
    { title: `Personal touches done (${d.touchesDone.length})`, lines: d.touchesDone.map(lineText), empty: 'None marked done.', tone: 'good' },
    {
      title: `Due and not done (${d.dueNotDone.length}${d.olderOverdue ? ` + ${d.olderOverdue} older` : ''})`, tone: todo ? 'warn' : undefined,
      lines: [...d.dueNotDone.map(lineText), ...(d.olderOverdue ? [`${plural(d.olderOverdue, 'older touch')} still overdue: see the Follow-Up List`] : [])],
      empty: 'Nothing left over.',
    },
    { title: `Calls booked (${d.callsBooked.length})`, lines: d.callsBooked.map(lineText), empty: 'None marked.' },
    ...(d.upgradeSteps.length ? [{ title: `Upgrade invitations (${d.upgradeSteps.length})`, lines: d.upgradeSteps.map(lineText) }] : []),
    {
      title: `Payments (${d.payments.count}, ${money(d.payments.totalCents)})`,
      lines: [...d.payments.linked.map(lineText), ...(d.payments.unlinked ? [`${plural(d.payments.unlinked, 'payment')} not linked to a person yet (Budget page, "Link to person")`] : [])],
      empty: 'No payments.',
    },
  ];
  return render(subject, intro, sections, [
    { label: 'Open the Follow-Up List', href: `${site}/hub/follow-ups` },
    { label: 'Client Journey', href: `${site}/hub/journey` },
  ]);
}

export function buildWeeklyEmail(w: WeeklyData, site: string) {
  const { last } = weekRanges(w.monday);
  const overdue = w.overdue.reduce((s, o) => s + o.count, 0);
  const emailsSent = w.emailsSent.reduce((s, e) => s + e.count, 0);
  const subject = `BL weekly: ${plural(w.newLeads, 'new lead')} last week · ${plural(w.dueThisWeek.length, 'touch')} this week${overdue ? ` · ${overdue} overdue` : ''}`;
  const intro = `Good morning Brett. Last week (${fmtDay(last.from)} to ${fmtDay(last.to)}) and this week on brettlechtenberg.com.`;
  const sections: Section[] = [
    { title: `New leads last week (${w.newLeads})`, lines: w.bySource.map((s) => `${s.source}: ${s.count}`), empty: 'No new leads.' },
    {
      title: `Automatic emails sent last week (${emailsSent})`,
      lines: [...w.emailsSent.map((e) => `${e.what}: ${e.count}`), ...(w.autoEmails.on ? [] : [notGoing(w.autoEmails)])],
      empty: 'None sent.',
    },
    { title: `Done last week (${w.done.length})`, lines: w.done.map(lineText), empty: 'Nothing marked done last week.', tone: 'good' },
    { title: `Calls booked last week (${w.callsBooked.length})`, lines: w.callsBooked.map(lineText), empty: 'None marked.' },
    { title: `This week: personal touches (${w.dueThisWeek.length})`, lines: w.dueThisWeek.map(lineText), empty: 'None scheduled.' },
    { title: `Overdue (${overdue})`, lines: w.overdue.map((o) => scrub(`${o.name}: ${plural(o.count, 'touch')}, oldest ${fmtDay(o.oldest)}`)), empty: 'Nothing overdue.', tone: overdue ? 'warn' : undefined },
    { title: `Upgrade invitations (${w.upgrades.open.length} open${w.upgrades.signed.length ? `, ${w.upgrades.signed.length} signed last week` : ''})`, lines: [...w.upgrades.signed.map((l) => `Signed: ${lineText(l)}`), ...w.upgrades.open.map(lineText)], empty: 'None open.' },
    { title: 'Payments last week', lines: [`${plural(w.sales.count, 'payment')}, ${money(w.sales.totalCents)}`] },
  ];
  return render(subject, intro, sections, [
    { label: 'Open the Follow-Up List', href: `${site}/hub/follow-ups` },
    { label: 'Upgrade Invitations', href: `${site}/hub/upgrades` },
    { label: 'Client Journey', href: `${site}/hub/journey` },
  ]);
}

//------------------------------------------------------------------------------
// The run (dependencies passed in: the off switch and "never twice" are tested)
//------------------------------------------------------------------------------
type Email = { subject: string; text: string; html: string };
export interface RunDeps {
  enabled: boolean;
  claim: (kind: ReportKind, date: string) => Promise<boolean>;
  release: (kind: ReportKind, date: string) => Promise<void>;
  buildDaily: (date: string) => Promise<Email>;
  buildWeekly: (monday: string) => Promise<Email>;
  send: (msg: Email) => Promise<{ ok: boolean; error?: string }>;
}

export async function runReports(today: string, deps: RunDeps): Promise<Record<ReportKind, string>> {
  const out: Record<ReportKind, string> = { daily: 'not due', weekly: 'not due' };
  const day = dailyReportDay(today);
  const jobs: { kind: ReportKind; date: string; build: () => Promise<Email> }[] = [];
  if (day) jobs.push({ kind: 'daily', date: day, build: () => deps.buildDaily(day) });
  if (isMonday(today)) jobs.push({ kind: 'weekly', date: today, build: () => deps.buildWeekly(today) });
  for (const job of jobs) {
    if (!deps.enabled) { out[job.kind] = `off (BL_REPORTS is not "on"); would cover ${job.date}`; continue; }
    if (!(await deps.claim(job.kind, job.date))) { out[job.kind] = `already sent for ${job.date}`; continue; }
    try {
      const msg = await job.build();
      const sent = await deps.send(msg);
      if (!sent.ok) {
        await deps.release(job.kind, job.date);
        out[job.kind] = `send failed: ${sent.error}`;
      } else {
        out[job.kind] = `sent for ${job.date}: ${msg.subject}`;
      }
    } catch (e) {
      await deps.release(job.kind, job.date);
      out[job.kind] = `error: ${e instanceof Error ? e.message : 'unknown'}`;
    }
  }
  return out;
}
