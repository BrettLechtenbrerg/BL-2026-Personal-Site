//==============================================================================
// The automatic follow-up emails: who is skipped, and the daily send (Stage 4)
//==============================================================================
// The words are in followup-emails.ts, the days in followups.ts. This file holds
// the rules Brett OK'd on 1 Jan 2027 (docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md,
// "Overview") and the send itself.
//
// FAIL CLOSED. Nothing is sent unless all of these hold:
//   - the switch BL_FOLLOWUP_EMAILS is exactly "on"
//   - a mailing address is set (BL_MAILING_ADDRESS; US law wants a postal
//     address on promotional email, and it is never made up here)
//   - the unsubscribe link can be made (the secret is set)
//   - that person's OK to be emailed was looked up, and the answer was yes
// Every email carries the unsubscribe link and the mailing address, in the text
// and in the HTML. A row is claimed (pending -> sending) before its email goes,
// so two runs can never both send it. Rows are never deleted.
//
// Pure: the database, Resend and the consent store are handed in
// (followup-send-live.ts), so node --test runs all of it with stand-ins
// (scripts/followup-emails-unit-test.ts).
//==============================================================================

import { createHash } from 'node:crypto';
import { LEAD_FORMS, QUIZ_GAPS, SITE } from '../content/lead-forms.ts';
import { esc, isTestEmail } from './lead.ts';
import { EMAIL_LATE_DAYS, FRESH_START, STEPS, daysBetween, isEmailStep, type EmailStepKey, type FollowupRow, type StepKey } from './followups.ts';
import { emailNumber, followupEmail, gapFromDetail, needsQuizGap } from './followup-emails.ts';

export const MAX_EMAILS_PER_RUN = 40;
/** A send that failed is tried again on later runs, up to this many tries in all. */
export const MAX_ATTEMPTS = 3;
/**
 * The first day F8 to F10 apply: the day GoHighLevel stops getting the application. Earlier applicants are in its own
 * email set, so F8 to F10 skip them. Set it to the real day in the commit that turns the application's ghlCopy off
 * (src/content/lead-forms.ts); while ghlCopy is on, F8 to F10 are held whatever this says.
 */
export const APPLICATION_EMAILS_FROM = '2027-01-02';
const STUCK_AFTER_MS = 60 * 60 * 1000;

//------------------------------------------------------------------------------
// Who is skipped
//------------------------------------------------------------------------------
/** The person's OK to be emailed. "unknown" = the lookup failed or was not made: never a yes. */
export type Consent = 'yes' | 'no' | 'unsubscribed' | 'unknown';

type Also = 'quiz' | 'booked' | 'talked' | 'workbook-done';
/** The "Also skipped" column of the page Brett approved, email by email. */
export const ALSO_SKIPPED: Record<EmailStepKey, Also[]> = {
  'f1-ebook-day3': ['quiz'],
  'f2-ebook-day10': ['quiz'],
  'f3-ebook-day21': ['quiz', 'booked'],
  'f4-quiz-day3': [],
  'f5-quiz-day10': ['booked'],
  'f6-speaking-day4': ['talked', 'booked'],
  'f7-speaking-day12': ['talked', 'booked'],
  'f8-apply-day4': [],
  'f9-apply-day10': [],
  'f10-apply-day21': ['talked', 'booked'],
  'f11-workbook-day3': ['workbook-done'],
  'f12-workbook-done-day7': ['booked'],
};
const ALSO_REASON: Record<Also, string> = {
  quiz: 'Took the quiz, so they get the quiz emails instead',
  booked: 'Already booked a call',
  talked: 'Brett already talked with them',
  'workbook-done': 'Finished the workbook, so they get that email instead',
};

/** One of the person's rows on the Follow-Up List (any form, any step, open or closed). */
export type PersonRow = Pick<FollowupRow, 'form_id' | 'step_key' | 'status' | 'outcome' | 'detail'>;

const knownAbout = (rows: PersonRow[]): Record<Also, boolean> => ({
  quiz: rows.some((r) => r.form_id === 'team-quiz'),
  booked: rows.some((r) => r.outcome === 'booked_call'),
  talked: rows.some((r) => r.outcome === 'talked'),
  'workbook-done': rows.some((r) => r.step_key === 'workbook-day1-congrats' || r.step_key === 'f12-workbook-done-day7' || r.detail === 'Workbook: completed'),
});

export type Decision =
  | { do: 'send' }
  /** Closed for good: the row is marked skipped with this reason in its note. */
  | { do: 'skip'; reason: string }
  /** Not now: the row is left as it is and looked at again on the next run. */
  | { do: 'hold'; reason: string }
  /** Nothing to do (not an email, not due, already closed, or failed MAX_ATTEMPTS times). */
  | { do: 'leave' };

const skip = (reason: string): Decision => ({ do: 'skip', reason });

/** What to do with one email row today, given the person's other rows and their OK to be emailed. */
export function decideEmail(
  row: Pick<FollowupRow, 'email' | 'person_id' | 'form_id' | 'lead_on' | 'step_key' | 'channel' | 'due_on' | 'status' | 'attempts' | 'detail'>,
  person: PersonRow[],
  facts: { todayYmd: string; consent: Consent },
): Decision {
  const step = row.step_key;
  if (row.channel !== 'email' || !isEmailStep(step)) return { do: 'leave' };
  if (row.status !== 'pending' && row.status !== 'failed') return { do: 'leave' };
  if (row.due_on > facts.todayYmd) return { do: 'leave' };
  if (row.status === 'failed' && row.attempts >= MAX_ATTEMPTS) return { do: 'leave' };

  if (isTestEmail(row.email)) return skip('Test address');
  if (row.lead_on < FRESH_START) return skip('Came in before 1 Jan 2027');
  if (row.form_id === 'masters-edge-apply' && row.lead_on < APPLICATION_EMAILS_FROM) return skip('Applied before the site took over these emails');
  if (person.some((r) => r.status === 'stopped')) return skip('Follow-ups were stopped for this person');
  if (person.some((r) => r.outcome === 'not_interested')) return skip('Marked "Not interested"');
  if (daysBetween(row.due_on, facts.todayYmd) > EMAIL_LATE_DAYS) return skip(`More than ${EMAIL_LATE_DAYS} days late, so not sent`);
  const known = knownAbout(person);
  const also = ALSO_SKIPPED[step].find((a) => known[a]);
  if (also) return skip(ALSO_REASON[also]);
  if (needsQuizGap(step) && !gapFromDetail(row.detail)) return skip('No quiz result was saved for this person');
  if (!row.person_id) return skip('No CRM record, so their OK to be emailed could not be checked');
  if (facts.consent === 'unsubscribed') return skip('Unsubscribed');
  if (facts.consent === 'no') return skip('No OK to be emailed on file');
  if (facts.consent !== 'yes') return { do: 'hold', reason: 'held: could not check their OK to be emailed' };
  return { do: 'send' };
}

//------------------------------------------------------------------------------
// The footer, and the ids that stop a repeat
//------------------------------------------------------------------------------
/** Goes under every automatic email: who it is from, the mailing address, the person's own unsubscribe link. */
export function emailFooter(unsubscribeUrl: string, mailingAddress: string) {
  const text = `\n\n--\nBrett Lechtenberg\n${mailingAddress}\nUnsubscribe: ${unsubscribeUrl}`;
  const html =
    `\n<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6b7280;max-width:560px;margin-top:28px;padding-top:14px;border-top:1px solid #e5e7eb">` +
    `Brett Lechtenberg<br>${esc(mailingAddress)}<br><a href="${esc(unsubscribeUrl)}" style="color:#6b7280">Unsubscribe</a></div>`;
  return { text, html };
}

//------------------------------------------------------------------------------
// Preview (the hub's /api/hub/followup-emails): the email as it would go, never sent
//------------------------------------------------------------------------------
/** Not a real token: the unsubscribe page answers "that link isn't valid". */
export const PREVIEW_UNSUBSCRIBE_URL = `${SITE}/api/unsubscribe?token=preview-only`;
export const NO_ADDRESS_WORDS = '[mailing address not set]';

export type Preview =
  | { ok: true; step: string; stepKey: EmailStepKey; day: number; gap: string | null; subject: string; text: string; html: string }
  | { ok: false; error: string };

/** `step` is F1 to F12; `gap` (a quiz gap id) only matters for F4 and F5; `first` is the sample first name. */
export function previewEmail(q: { step: string | null; gap?: string | null; first?: string | null; mailingAddress?: string }): Preview {
  const number = (q.step ?? '').trim().toUpperCase();
  const stepKey = (Object.keys(STEPS) as StepKey[]).filter(isEmailStep).find((k) => emailNumber(k) === number);
  if (!stepKey) return { ok: false, error: 'Pick an email with ?step=F1 up to ?step=F12.' };
  const gap = needsQuizGap(stepKey) ? (q.gap ?? 'gap-vision') : null;
  if (gap !== null && !Object.hasOwn(QUIZ_GAPS, gap)) return { ok: false, error: `Unknown quiz gap. Use one of: ${Object.keys(QUIZ_GAPS).join(', ')}.` };
  const first = q.first == null ? 'Alex' : q.first.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60);
  const mail = followupEmail({ step_key: stepKey, first_name: first, detail: gap ? `Quiz: ${QUIZ_GAPS[gap as keyof typeof QUIZ_GAPS].label}` : null });
  const foot = emailFooter(PREVIEW_UNSUBSCRIBE_URL, oneLine(q.mailingAddress) || NO_ADDRESS_WORDS);
  return { ok: true, step: number, stepKey, day: STEPS[stepKey].day, gap, subject: mail.subject, text: mail.text + foot.text, html: mail.html + foot.html };
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

// One key per row for good, so Resend drops a repeat of the same row's email (it remembers a key for 24 hours).
export const followupIdempotencyKey = (row: Pick<FollowupRow, 'id' | 'email' | 'step_key'>) =>
  `followup-${row.step_key}-${sha([row.id, row.email, row.step_key].join('\n')).slice(0, 40)}`;

// hub_messages is insert-only, so each try gets its own log row: the id comes from the key and the try number.
export function hubMessageIdFor(idempotencyKey: string, attempt: number): string {
  const h = sha(`${idempotencyKey}|${attempt}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

//------------------------------------------------------------------------------
// The daily send
//------------------------------------------------------------------------------
/** What the Resend helper takes (sendEmail in src/lib/messaging/resend.ts). From is set there, as for the instant emails. */
export interface OutgoingFollowup {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo: string;
  idempotencyKey: string;
  hubMessageId: string;
  /** The helper turns this into the List-Unsubscribe and one-click headers. */
  unsubscribeUrl: string;
}

/** One line in the hub's message log (hub_messages), the same shape the instant emails log. */
export interface HubLogRow {
  id: string;
  recipient_name: string | null;
  channel: 'email';
  to_value: string;
  contact_id: string;
  provider: 'resend' | null;
  provider_message_id: string | null;
  direction: 'outbound';
  subject: string;
  body: string;
  status: 'sent' | 'failed';
  error: string | null;
  sent_by: string;
  batch_id: string;
}

export interface SendDeps {
  /** BL_FOLLOWUP_EMAILS as it is set. Only exactly "on" sends. */
  switchValue: string | undefined;
  /** BL_MAILING_ADDRESS as it is set. */
  mailingAddress: string | undefined;
  /** Reply-To, the same address the instant emails use. */
  replyTo: string;
  todayYmd: string;
  nowIso: string;
  /** Groups this run's emails in the hub's log (a UUID). */
  batchId: string;
  /** The person's own unsubscribe link. Throws when the secret is not set. */
  unsubscribeUrl: (personId: string) => string;
  /** Throws when the lookup fails, so a problem is never read as a yes or a no. */
  consent: (personId: string) => Promise<Exclude<Consent, 'unknown'>>;
  /** Email rows due today or earlier that are pending, failed or sending. */
  listDue: () => Promise<FollowupRow[]>;
  /** Every Follow-Up List row of these people. */
  rowsFor: (emails: string[]) => Promise<(PersonRow & { email: string })[]>;
  /** pending or failed -> sending, only if the row is still as it was read. false = someone else has it. */
  claim: (row: FollowupRow) => Promise<boolean>;
  /**
   * Saves a patch. With `onlyIf`, only when the row still has that status and that many tries (so a click on the
   * Follow-Up List made since the run read the row is never written over); false = it had changed, nothing saved.
   */
  save: (id: string, patch: Record<string, unknown>, onlyIf?: Pick<FollowupRow, 'status' | 'attempts'>) => Promise<boolean>;
  sendEmail: (m: OutgoingFollowup) => Promise<{ ok: boolean; providerMessageId?: string; error?: string }>;
  /** Must not throw: the log is a record, not a gate. */
  logMessage: (entry: HubLogRow) => Promise<void>;
  /** True when the job is close to its time limit: the rest waits for the next run. */
  outOfTime?: () => boolean;
  /** The switches per form; tests pass their own. */
  forms?: Record<string, { ghlCopy: boolean }>;
}

export interface RunSummary {
  on: boolean;
  due: number;
  sent: number;
  skipped: number;
  failed: number;
  held: number;
  notes: string[];
}

const oneLine = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

/** Whether anything may be sent at all, and if not, the one reason. The run and the hub page both ask this. */
export type EmailSetup = { ready: true; address: string } | { ready: false; reason: 'off' | 'no-address' | 'no-unsubscribe' };
export function emailSetup(d: Pick<SendDeps, 'switchValue' | 'mailingAddress' | 'unsubscribeUrl'>): EmailSetup {
  if (d.switchValue !== 'on') return { ready: false, reason: 'off' };
  const address = oneLine(d.mailingAddress);
  if (!address) return { ready: false, reason: 'no-address' };
  try {
    linkFor(d, 'check');
  } catch {
    return { ready: false, reason: 'no-unsubscribe' };
  }
  return { ready: true, address };
}
/** The reason in a few plain words, for the Follow-Up List page. */
export const SETUP_WORDS = { off: 'switched off', 'no-address': 'no mailing address set', 'no-unsubscribe': 'the unsubscribe link is not set up' } as const;
const SETUP_NOTES = {
  off: 'off: BL_FOLLOWUP_EMAILS is not "on"',
  'no-address': 'nothing sent: no mailing address is set (BL_MAILING_ADDRESS)',
  'no-unsubscribe': 'nothing sent: the unsubscribe link cannot be made (UNSUBSCRIBE_HMAC_SECRET)',
} as const;

const STUCK_NOTE = 'A send was started and never finished. It is not tried again, so it can never go twice. Check the message log.';
const KEY_USED_NOTE = 'Resend says this email was already asked for in the last 24 hours, so it may have gone. It is not tried again, so it can never go twice. Check the message log.';

function linkFor(deps: Pick<SendDeps, 'unsubscribeUrl'>, personId: string): string {
  const url = deps.unsubscribeUrl(personId);
  if (!/^https:\/\/\S+$/.test(url)) throw new Error('unsubscribe link is not a web address');
  return url;
}

async function lookUp(deps: Pick<SendDeps, 'consent'>, personId: string): Promise<Consent> {
  try {
    const answer = await deps.consent(personId);
    return answer === 'yes' || answer === 'no' || answer === 'unsubscribed' ? answer : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function runFollowupEmails(deps: SendDeps): Promise<RunSummary> {
  const out: RunSummary = { on: false, due: 0, sent: 0, skipped: 0, failed: 0, held: 0, notes: [] };
  const setup = emailSetup(deps);
  if (!setup.ready) return { ...out, notes: [SETUP_NOTES[setup.reason]] };
  const { address } = setup;
  out.on = true;

  const due = await deps.listDue();
  out.due = due.length;
  if (!due.length) return out;
  const people = new Map<string, PersonRow[]>();
  for (const r of await deps.rowsFor([...new Set(due.map((d) => d.email))])) people.set(r.email, [...(people.get(r.email) ?? []), r]);

  const forms: Record<string, { ghlCopy: boolean } | undefined> = deps.forms ?? LEAD_FORMS;
  const consents = new Map<string, Consent>();
  const notes = new Set<string>();
  const hold = (note: string) => { out.held++; notes.add(note); };
  const stamp = (action: string, row: FollowupRow, note?: string) =>
    [...(row.history ?? []), { action, on: deps.todayYmd, by: 'System', at: deps.nowIso, ...(note ? { note } : {}) }].slice(-50);
  let tries = 0;

  for (const row of due) {
    try {
      if (row.status === 'sending') {
        // Fresh: another run is sending it right now.
        if (Date.parse(row.updated_at) > Date.parse(deps.nowIso) - STUCK_AFTER_MS) continue;
        const flagged = await deps.save(row.id, {
          status: 'failed', error: STUCK_NOTE, attempts: Math.max(row.attempts, MAX_ATTEMPTS),
          history: stamp('failed', row, STUCK_NOTE), updated_at: deps.nowIso,
        }, row);
        if (flagged) out.failed++;
        continue;
      }
      const full = tries >= MAX_EMAILS_PER_RUN;
      const noTime = !full && Boolean(deps.outOfTime?.());
      let consent: Consent = 'unknown';
      if (row.person_id && !full && !noTime) {
        if (!consents.has(row.person_id)) consents.set(row.person_id, await lookUp(deps, row.person_id));
        consent = consents.get(row.person_id) ?? 'unknown';
      }
      const decision = decideEmail(row, people.get(row.email) ?? [], { todayYmd: deps.todayYmd, consent });
      if (decision.do === 'leave') continue;
      if (decision.do === 'skip') {
        const marked = await deps.save(row.id, {
          status: 'skipped', note: decision.reason, done_on: deps.todayYmd, done_by: 'System', done_at: deps.nowIso,
          history: stamp('skipped', row, decision.reason), updated_at: deps.nowIso,
        }, row);
        if (marked) out.skipped++;
        continue;
      }
      if (full) { hold(`held for the next run: the limit of ${MAX_EMAILS_PER_RUN} emails a run was reached`); continue; }
      if (noTime) { hold('held for the next run: the job was close to its time limit'); continue; }
      if (decision.do === 'hold') { hold(decision.reason); continue; }
      if (!row.person_id) continue;
      if (forms[row.form_id]?.ghlCopy) {
        hold(`held: GoHighLevel still gets a copy of the "${row.form_id}" form, so its own emails are still going out`);
        continue;
      }

      const mail = followupEmail(row);
      const unsubscribeUrl = linkFor(deps, row.person_id);
      const foot = emailFooter(unsubscribeUrl, address);
      const text = mail.text + foot.text;
      const idempotencyKey = followupIdempotencyKey(row);
      const hubMessageId = hubMessageIdFor(idempotencyKey, row.attempts + 1);
      // The tag Resend gets is the same on every try, so a retry is the same request: Resend then answers what the first try got.
      const tagId = hubMessageIdFor(idempotencyKey, 1);
      // Someone else has it (another run, or a click on the Follow-Up List): leave it alone.
      if (!(await deps.claim(row))) continue;
      tries++;
      const r = await deps
        .sendEmail({ to: row.email, subject: mail.subject, text, html: mail.html + foot.html, replyTo: deps.replyTo, idempotencyKey, hubMessageId: tagId, unsubscribeUrl })
        .catch((e) => ({ ok: false, providerMessageId: undefined, error: why(e) }));
      const went = r.ok;
      // Resend has this row's key from an earlier try but will not say how that try ended: never called sent, never tried again.
      const keyUsed = !went && /idempoten/i.test(r.error ?? '');
      const error = went ? null : keyUsed ? KEY_USED_NOTE : (r.error ?? 'Send failed.').slice(0, 300);
      await deps.save(row.id, went
        ? { status: 'sent', done_on: deps.todayYmd, done_by: 'System', done_at: deps.nowIso, error: null, attempts: row.attempts + 1, history: stamp('sent', row), updated_at: deps.nowIso }
        : { status: 'failed', error, attempts: keyUsed ? Math.max(row.attempts + 1, MAX_ATTEMPTS) : row.attempts + 1, history: stamp('failed', row, keyUsed ? KEY_USED_NOTE : undefined), updated_at: deps.nowIso });
      if (went) out.sent++;
      else out.failed++;
      await deps.logMessage({
        id: hubMessageId,
        recipient_name: [row.first_name, row.last_name].filter(Boolean).join(' ') || null,
        channel: 'email',
        to_value: row.email,
        contact_id: row.person_id,
        provider: went ? 'resend' : null,
        provider_message_id: r.providerMessageId ?? null,
        direction: 'outbound',
        subject: mail.subject,
        body: text,
        status: went ? 'sent' : 'failed',
        error,
        sent_by: `followup:${row.step_key}`,
        batch_id: deps.batchId,
      });
    } catch (e) {
      notes.add(`problem with one email (${row.step_key}): ${why(e)}`);
    }
  }
  out.notes = [...notes];
  return out;
}
