// Unit tests for the automatic follow-up emails (src/lib/followup-emails.ts, followup-send.ts, and their days in followups.ts):
//   node --test --experimental-strip-types scripts/followup-emails-unit-test.ts
// The wording tests read the page Brett approved (docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md), so the code cannot drift from it.
// Stand-ins only: no database, no Twenty, no email leaves this file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BOOKING_URL, GAP_STEPS, emailNumber, emailSubject, followupEmail, gapFromDetail, gapName } from '../src/lib/followup-emails.ts';
import { EMAIL_LATE_DAYS, STEPS, STOPPABLE, stopPatch, addDays, buildSchedule, emailStepsFor, isEmailStep, type EmailStepKey, type FollowupRow, type StepKey } from '../src/lib/followups.ts';
import { applyEmail, bookBrettEmail, ebookEmail, quizEmail, type Lead } from '../src/lib/lead.ts';
import {
  ALSO_SKIPPED, APPLICATION_EMAILS_FROM, MAX_ATTEMPTS, MAX_EMAILS_PER_RUN, NO_ADDRESS_WORDS, PREVIEW_UNSUBSCRIBE_URL, SETUP_WORDS, decideEmail, emailFooter, emailSetup, followupIdempotencyKey, hubMessageIdFor, runFollowupEmails,
  previewEmail, type Consent, type HubLogRow, type OutgoingFollowup, type PersonRow, type SendDeps,
} from '../src/lib/followup-send.ts';
import { BRETT_EMAIL, LEAD_FORMS, QUIZ_GAPS, type QuizGapId } from '../src/content/lead-forms.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const DOC = read('../docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md');
const EMAIL_STEPS = (Object.keys(STEPS) as StepKey[]).filter(isEmailStep);
const stepOf = (number: string): EmailStepKey => {
  const found = EMAIL_STEPS.filter((k) => emailNumber(k) === number);
  assert.equal(found.length, 1, `one step for ${number}`);
  return found[0];
};
const GAP_IDS = Object.keys(QUIZ_GAPS) as QuizGapId[];
const quizDetail = (gap: QuizGapId) => `Quiz: ${QUIZ_GAPS[gap].label}`;

//------------------------------------------------------------------------------
// The approved page, read as data
//------------------------------------------------------------------------------
interface DocEmail { number: string; form: string; day: number; subject: string; name: string; paragraphs: string[] }

function docEmails(): DocEmail[] {
  return DOC.split(/^### /m).slice(1).map((part) => {
    const head = /^(F\d+) · (.+) · day (\d+)\n/.exec(part);
    const subject = /^- \*\*Subject:\*\* (.+)$/m.exec(part);
    assert.ok(head && subject, part.slice(0, 40));
    const quoted = part.split('\n').filter((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '').trimEnd());
    const paragraphs = quoted.join('\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const name = /^Hi (.+),$/.exec(paragraphs[0]);
    assert.ok(name, `${head[1]} starts with a greeting`);
    return { number: head[1], form: head[2], day: Number(head[3]), subject: subject[1].trim(), name: name[1], paragraphs };
  });
}

/** The cells of the table whose header row starts with `firstHeader`. */
function docTable(firstHeader: string): string[][] {
  const lines = DOC.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`| ${firstHeader} |`));
  assert.ok(start >= 0, `table "${firstHeader}"`);
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length && lines[i].startsWith('|'); i++) rows.push(lines[i].split('|').slice(1, -1).map((c) => c.trim()));
  return rows;
}

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;
const noMarkdown = (s: string) => s.replace(/\*\*/g, '').replace(LINK, '$1');
const isUrlLine = (l: string) => /^https?:\/\/\S+$/.test(l);
const htmlToText = (html: string) =>
  html.replace(/<br>/g, '\n').replace(/<\/(p|li|div)>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// The page's sample emails show the quiz result "The Vision Gap".
const built = (d: DocEmail, firstName: string | null = d.name) =>
  followupEmail({ step_key: stepOf(d.number), first_name: firstName, detail: quizDetail('gap-vision') });

//------------------------------------------------------------------------------
// The wording
//------------------------------------------------------------------------------
test('the page has twelve emails, F1 to F12, and the code has one step for each', () => {
  assert.deepEqual(docEmails().map((d) => d.number), Array.from({ length: 12 }, (_, i) => `F${i + 1}`));
  assert.equal(EMAIL_STEPS.length, 12);
  for (const k of EMAIL_STEPS) assert.match(k, /^[a-z0-9-]{2,40}$/, k);
});

test('every subject is the approved one, word for word', () => {
  for (const d of docEmails()) {
    assert.equal(built(d).subject, d.subject, d.number);
    assert.equal(emailSubject(stepOf(d.number)), d.subject, d.number);
  }
});

test('the plain-text email is the approved body, word for word, in the same order, with nothing added', () => {
  for (const d of docEmails()) {
    const lines = built(d).text.split('\n');
    assert.equal(lines.filter((l) => !isUrlLine(l)).join('\n'), d.paragraphs.map(noMarkdown).join('\n\n'), d.number);
  }
});

test('every sentence of the approved body is in the HTML email too, one sentence per line, steps numbered, bullets kept', () => {
  for (const d of docEmails()) {
    const { html } = built(d);
    const shown = htmlToText(html);
    let at = 0;
    for (const p of d.paragraphs) {
      const lines = p.split('\n');
      for (const line of lines) {
        const sentence = noMarkdown(line).replace(/^(- |\d+\. )/, '');
        const found = shown.indexOf(sentence, at);
        assert.ok(found >= 0, `${d.number} HTML is missing, or has out of order: ${sentence}`);
        at = found + sentence.length;
        for (const bold of line.matchAll(/\*\*(.+?)\*\*/g)) assert.ok(html.includes(`<strong>${escHtml(bold[1])}</strong>`), `${d.number} bold: ${bold[1]}`);
      }
      const items = (tag: string) => `<${tag}>${lines.map((l) => `<li>${escHtml(l.replace(/^(- |\d+\. )/, '')).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`).join('')}</${tag}>`;
      if (lines.every((l) => /^\d+\. /.test(l))) {
        assert.deepEqual(lines.map((l) => Number(/^\d+/.exec(l)![0])), lines.map((_, i) => i + 1), `${d.number} steps are numbered 1, 2, 3`);
        assert.ok(html.includes(items('ol')), `${d.number} numbered steps`);
      } else if (lines.every((l) => l.startsWith('- '))) {
        assert.ok(html.includes(items('ul')), `${d.number} bullets`);
      } else if (!LINK.test(p) && lines.length === 1) {
        assert.ok(html.includes(`<p>${escHtml(p)}</p>`), `${d.number} one sentence per line: ${p}`);
      }
      LINK.lastIndex = 0;
    }
    assert.equal((html.match(/<ol>/g) ?? []).length, d.paragraphs.filter((p) => /^1\. /.test(p)).length, `${d.number} numbered lists`);
    assert.equal((html.match(/<ul>/g) ?? []).length, d.paragraphs.filter((p) => p.startsWith('- ')).length, `${d.number} bullet lists`);
  }
});

test('every link on the page is in the email, in the text and in the HTML, under the approved words, and there are no others', () => {
  let links = 0;
  for (const d of docEmails()) {
    const { text, html } = built(d);
    const want = d.paragraphs.flatMap((p) => [...p.matchAll(LINK)].map((m) => ({ label: m[1], url: m[2], sentence: noMarkdown(p) })));
    for (const l of want) {
      assert.ok(text.includes(`${l.sentence}\n${l.url}`), `${d.number} text link: ${l.url}`);
      assert.ok(html.includes(`<a href="${l.url}" style="color:#9B1B30;font-weight:bold">${escHtml(l.label)}</a>`), `${d.number} HTML link: ${l.label}`);
      assert.match(l.url, /^https:\/\//);
    }
    assert.deepEqual(text.split('\n').filter(isUrlLine), want.map((l) => l.url), `${d.number} links in the text`);
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), want.map((l) => l.url), `${d.number} links in the HTML`);
    links += want.length;
  }
  assert.equal(links, 8);
  // The call link is the site's own "Talk With Brett" booking page.
  assert.equal(/booking: "([^"]+)"/.exec(read('../src/lib/utils.ts'))?.[1], BOOKING_URL);
});

test('the sample first name becomes the person\'s own; no first name gets "Hi there,"; nothing else changes', () => {
  for (const d of docEmails()) {
    const sample = built(d);
    const ana = built(d, ' Ana ');
    assert.ok(ana.text.startsWith('Hi Ana,\n\n'), d.number);
    assert.equal(ana.text, sample.text.replace(`Hi ${d.name},`, 'Hi Ana,'), d.number);
    assert.equal(ana.html, sample.html.replace(`Hi ${d.name},`, 'Hi Ana,'), d.number);
    for (const none of [null, '', '   ']) assert.ok(built(d, none).text.startsWith('Hi there,\n\n'), d.number);
    assert.ok(built(d, '<b>Al</b>').html.includes('Hi &lt;b&gt;Al&lt;/b&gt;,'), d.number);
    assert.doesNotMatch(sample.text + sample.html + sample.subject, /—|–|undefined|\[object|\*\*|Total Success|Manny/, d.number);
    assert.ok(sample.text.endsWith('\n\nStay sharp,\nBrett Lechtenberg'), d.number);
    assert.ok(sample.html.includes('<p>Stay sharp,<br>Brett Lechtenberg</p>'), d.number);
  }
});

test('F4 has six versions, one per #1 gap, each with the approved step and part of the book; F5 changes only the gap name', () => {
  const table = docTable('Their #1 gap');
  assert.equal(table.length, 6);
  const f4 = (gap: QuizGapId) => followupEmail({ step_key: 'f4-quiz-day3', first_name: 'Pat', detail: quizDetail(gap) });
  const f5 = (gap: QuizGapId) => followupEmail({ step_key: 'f5-quiz-day10', first_name: 'Pat', detail: quizDetail(gap) });
  const vision = { name: 'The Vision Gap', step: GAP_STEPS['gap-vision'], part: QUIZ_GAPS['gap-vision'].chapter };
  const seen = new Set<QuizGapId>();
  for (const [name, step, part] of table) {
    const gap = GAP_IDS.find((id) => gapName(id) === name);
    assert.ok(gap, `the quiz has "${name}"`);
    seen.add(gap);
    assert.equal(GAP_STEPS[gap], step, name);
    assert.equal(QUIZ_GAPS[gap].chapter, part, name);
    const m = f4(gap);
    for (const body of [m.text, htmlToText(m.html)]) {
      assert.ok(body.includes(`A few days ago the Rockstar Team quiz showed your #1 gap: ${name}.\n`), name);
      assert.ok(body.includes(`Here is the one I would start with.\n\n${step}\n`) || body.includes(`Here is the one I would start with.\n${step}\n`), name);
      assert.ok(body.includes(`You will find more like it in the part of the book written for this gap, ${part}.\n`), name);
    }
    // Apart from those three things it is the approved Vision Gap email.
    const swap = (s: string, esc: (x: string) => string) => s.replace(esc(name), esc(vision.name)).replace(esc(step), esc(vision.step)).replace(esc(part), esc(vision.part));
    assert.equal(swap(m.text, (x) => x), f4('gap-vision').text, name);
    assert.equal(swap(m.html, escHtml), f4('gap-vision').html, name);
    assert.equal(m.subject, 'One step for your #1 team gap');
    assert.ok(f5(gap).text.includes(`The quiz named your #1 gap: ${name}.`), name);
    assert.equal(f5(gap).text.replace(name, vision.name), f5('gap-vision').text, name);
    assert.equal(f5(gap).html.replace(name, vision.name), f5('gap-vision').html, name);
  }
  assert.equal(seen.size, 6);
});

test('the quiz result comes from the row saved at intake; without one the two quiz emails cannot be built', () => {
  for (const gap of GAP_IDS) assert.equal(gapFromDetail(quizDetail(gap)), gap);
  for (const none of [null, undefined, '', 'Workbook: started', 'Quiz: Gap #9: The Other Gap', 'Quiz:']) assert.equal(gapFromDetail(none), null);
  assert.throws(() => followupEmail({ step_key: 'f4-quiz-day3', first_name: 'Pat', detail: null }), /No quiz result/);
  assert.throws(() => followupEmail({ step_key: 'f5-quiz-day10', first_name: 'Pat', detail: 'Workbook: started' }), /No quiz result/);
  assert.throws(() => followupEmail({ step_key: 'day1-welcome', first_name: 'Pat', detail: null }), /Not an automatic email/);
});

//------------------------------------------------------------------------------
// The days
//------------------------------------------------------------------------------
const FORM_OF: Record<string, [string, string?]> = {
  'Free eBook': ['ebook'],
  'Rockstar Team quiz': ['team-quiz'],
  'Speaking inquiry': ['book-brett'],
  "Master's Edge application": ['masters-edge-apply'],
  'Workbook, started': ['workbook', 'started'],
  'Workbook, completed': ['workbook', 'completed'],
};

test('the schedule: each form gets its emails on the approved days, counted from the form', () => {
  const days = (formId: string, event?: string) => emailStepsFor(formId, event).map((k) => [emailNumber(k), STEPS[k].day, STEPS[k].channel]);
  assert.deepEqual(days('ebook'), [['F1', 3, 'email'], ['F2', 10, 'email'], ['F3', 21, 'email']]);
  assert.deepEqual(days('team-quiz'), [['F4', 3, 'email'], ['F5', 10, 'email']]);
  assert.deepEqual(days('book-brett'), [['F6', 4, 'email'], ['F7', 12, 'email']]);
  assert.deepEqual(days('masters-edge-apply'), [['F8', 4, 'email'], ['F9', 10, 'email'], ['F10', 21, 'email']]);
  assert.deepEqual(days('workbook', 'started'), [['F11', 3, 'email']]);
  assert.deepEqual(days('workbook'), days('workbook', 'started'));
  assert.deepEqual(days('workbook', 'completed'), [['F12', 7, 'email']]);
  assert.deepEqual(days('other'), []);
  assert.equal(new Set(Object.values(FORM_OF).flatMap(([f, e]) => emailStepsFor(f, e))).size, 12);
});

test('the schedule matches both tables on the approved page: form, day, and the days beside the personal touches', () => {
  const overview = docTable('# | Form | Day');
  assert.equal(overview.length, 12);
  for (const [number, form, day, subject] of overview) {
    const step = stepOf(number);
    assert.equal(STEPS[step].day, Number(day), number);
    assert.equal(emailSubject(step), subject, number);
    assert.ok(emailStepsFor(...FORM_OF[form]).includes(step), `${number} belongs to ${form}`);
  }
  // The headings above each email say the same thing.
  for (const d of docEmails()) {
    assert.equal(STEPS[stepOf(d.number)].day, d.day, d.number);
    assert.ok(emailStepsFor(...FORM_OF[d.form]).includes(stepOf(d.number)), d.number);
  }
  const beside = docTable('Form | Your personal touches (already live)');
  assert.equal(beside.length, 6);
  const nums = (cell: string) => (cell.match(/\d+/g) ?? []).map(Number);
  for (const [form, personal, emails] of beside) {
    const rows = buildSchedule({ email: 'a@b.co', formId: FORM_OF[form][0], event: FORM_OF[form][1], leadOn: '2027-03-01' }, '2027-03-01');
    const dayOf = (r: { due_on: string }) => Math.round((Date.parse(r.due_on) - Date.parse('2027-03-01')) / 86400000);
    assert.deepEqual(rows.filter((r) => r.channel === 'personal').map(dayOf), nums(personal), `${form} personal touches`);
    assert.deepEqual(rows.filter((r) => r.channel === 'email').map(dayOf), nums(emails), `${form} emails`);
    // No automatic email lands on the day of a personal touch.
    assert.equal(new Set(rows.map((r) => r.due_on)).size, rows.length, form);
  }
});

test('a new lead gets the email rows at intake: channel email, pending, due on their day, with the quiz result kept', () => {
  const quiz = buildSchedule({ email: ' Pat@Kim.org ', firstName: 'Pat', personId: 'p9', formId: 'team-quiz', detail: quizDetail('gap-vision'), leadOn: '2027-01-04' }, '2027-01-04');
  assert.deepEqual(quiz.filter((r) => r.channel === 'email').map((r) => [r.email, r.step_key, r.due_on, r.status, r.person_id, r.detail, r.form_id]), [
    ['pat@kim.org', 'f4-quiz-day3', '2027-01-07', 'pending', 'p9', 'Quiz: Gap #5: The Vision Gap', 'team-quiz'],
    ['pat@kim.org', 'f5-quiz-day10', '2027-01-14', 'pending', 'p9', 'Quiz: Gap #5: The Vision Gap', 'team-quiz'],
  ]);
  assert.equal(buildSchedule({ email: 'a@b.co', formId: 'ebook', leadOn: '2026-12-31' }, '2027-01-03').length, 0);
  // Found late by the sweep: an email up to 3 days late can still go that day; any later it is never sent.
  const late = buildSchedule({ email: 'a@b.co', formId: 'masters-edge-apply', leadOn: '2027-01-02' }, '2027-01-15');
  assert.equal(EMAIL_LATE_DAYS, 3);
  assert.deepEqual(late.filter((r) => r.channel === 'email').map((r) => [r.step_key, r.due_on, r.status]), [
    ['f8-apply-day4', '2027-01-06', 'skipped'],
    ['f9-apply-day10', '2027-01-12', 'pending'],
    ['f10-apply-day21', '2027-01-23', 'pending'],
  ]);
  assert.equal(buildSchedule({ email: 'a@b.co', formId: 'masters-edge-apply', leadOn: '2027-01-02' }, '2027-01-16').find((r) => r.step_key === 'f9-apply-day10')?.status, 'skipped');
});

//------------------------------------------------------------------------------
// Who is skipped
//------------------------------------------------------------------------------
// Far enough into 2027 that a day 21 email due today belongs to a lead from after the 1 Jan start.
const TODAY = '2027-02-10';
const NOW = `${TODAY}T14:30:00.000Z`;
const STEP_FORM = Object.fromEntries(Object.values(FORM_OF).flatMap(([f, e]) => emailStepsFor(f, e).map((k) => [k, f]))) as Record<EmailStepKey, string>;
let made = 0;
/** One email row, due today unless told otherwise, for a person whose record and quiz result are on file. */
const emailRow = (step: EmailStepKey, o: Partial<FollowupRow> = {}): FollowupRow => {
  const id = o.id ?? `row-${++made}`;
  return {
    id, email: 'ana@example.com', first_name: 'Ana', last_name: 'Lopez', business: null, person_id: 'person-ana',
    form_id: STEP_FORM[step], detail: STEP_FORM[step] === 'team-quiz' ? quizDetail('gap-vision') : null, lead_on: addDays(TODAY, -STEPS[step].day),
    step_key: step, channel: 'email', due_on: TODAY, status: 'pending', outcome: null, done_on: null, done_by: null, done_at: null,
    note: null, error: null, attempts: 0, history: [], created_at: '2027-01-15T15:00:00.000Z', updated_at: '2027-01-15T15:00:00.000Z', ...o,
  };
};
const other = (o: Partial<PersonRow>): PersonRow => ({ form_id: 'ebook', step_key: 'day1-welcome', status: 'pending', outcome: null, detail: null, ...o });
const decide = (r: FollowupRow, person: PersonRow[] = [], consent: Consent = 'yes', todayYmd = TODAY) => decideEmail(r, person, { todayYmd, consent });
const SEND = { do: 'send' };
const LEAVE = { do: 'leave' };
const skipped = (reason: string) => ({ do: 'skip', reason });

test('skip rules: a due email goes only to someone whose OK to be emailed was looked up and is yes', () => {
  for (const step of EMAIL_STEPS) {
    assert.deepEqual(decide(emailRow(step)), SEND, step);
    assert.deepEqual(decide(emailRow(step), [], 'no'), skipped('No OK to be emailed on file'), step);
    assert.deepEqual(decide(emailRow(step), [], 'unsubscribed'), skipped('Unsubscribed'), step);
    // A failed lookup is never a yes and never a no: the row waits.
    assert.equal(decide(emailRow(step), [], 'unknown').do, 'hold', step);
    assert.equal(decideEmail(emailRow(step), [], { todayYmd: TODAY, consent: 'maybe' as Consent }).do, 'hold', step);
  }
});

test('skip rules, the standing list: stopped, not interested, before 1 Jan 2027, a test address, no CRM record', () => {
  for (const step of EMAIL_STEPS) {
    assert.deepEqual(decide(emailRow(step), [other({ status: 'stopped' })]), skipped('Follow-ups were stopped for this person'), step);
    assert.deepEqual(decide(emailRow(step), [other({ status: 'done', outcome: 'not_interested' })]), skipped('Marked "Not interested"'), step);
    assert.deepEqual(decide(emailRow(step, { lead_on: '2026-12-31' })), skipped('Came in before 1 Jan 2027'), step);
    // The first day counts (the application set has its own, later first day: see its test below).
    if (STEP_FORM[step] !== 'masters-edge-apply') assert.deepEqual(decide(emailRow(step, { lead_on: '2027-01-01', due_on: TODAY })), SEND, step);
    assert.deepEqual(decide(emailRow(step, { email: 'brett+edgetest-7@brettlechtenberg.com' })), skipped('Test address'), step);
    assert.deepEqual(decide(emailRow(step, { person_id: null })), skipped('No CRM record, so their OK to be emailed could not be checked'), step);
    // Ordinary history does not stop anything.
    assert.deepEqual(decide(emailRow(step), [other({ status: 'done', outcome: 'emailed' }), other({ status: 'done', outcome: 'left_message' }), other({ status: 'skipped' }), other({ status: 'done', outcome: 'other' })]), SEND, step);
  }
});

const TOOK_QUIZ = other({ form_id: 'team-quiz', detail: quizDetail('gap-hiring') });
const BOOKED = other({ status: 'done', outcome: 'booked_call' });
const TALKED = other({ status: 'done', outcome: 'talked' });
const WORKBOOK_DONE = other({ form_id: 'workbook', step_key: 'workbook-day1-congrats', detail: 'Workbook: completed' });

test('skip rules, email by email: the "Also skipped" column of the approved page', () => {
  const QUIZ = 'Took the quiz, so they get the quiz emails instead';
  const CALL = 'Already booked a call';
  const TALK = 'Brett already talked with them';
  const DONE = 'Finished the workbook, so they get that email instead';
  // [took the quiz, booked a call, talked with Brett, finished the workbook]; null = still sent.
  const want: Record<string, (string | null)[]> = {
    F1: [QUIZ, null, null, null],
    F2: [QUIZ, null, null, null],
    F3: [QUIZ, CALL, null, null],
    F4: [null, null, null, null],
    F5: [null, CALL, null, null],
    F6: [null, CALL, TALK, null],
    F7: [null, CALL, TALK, null],
    F8: [null, null, null, null],
    F9: [null, null, null, null],
    F10: [null, CALL, TALK, null],
    F11: [null, null, null, DONE],
    F12: [null, CALL, null, null],
  };
  const facts = [TOOK_QUIZ, BOOKED, TALKED, WORKBOOK_DONE];
  for (const step of EMAIL_STEPS) {
    facts.forEach((fact, i) => {
      const reason = want[emailNumber(step)][i];
      assert.deepEqual(decide(emailRow(step), [fact]), reason ? skipped(reason) : SEND, `${emailNumber(step)} with fact ${i}`);
    });
  }
  // A finished workbook is also known from its own email row, or from the row's detail.
  assert.deepEqual(decide(emailRow('f11-workbook-day3'), [other({ form_id: 'workbook', step_key: 'f12-workbook-done-day7' })]), skipped(DONE));
  assert.deepEqual(decide(emailRow('f11-workbook-day3'), [other({ form_id: 'workbook', step_key: 'day14-checkin', detail: 'Workbook: started' })]), SEND);
  // A quiz taker's own quiz rows never skip the quiz set.
  assert.deepEqual(decide(emailRow('f4-quiz-day3'), [TOOK_QUIZ, other({ form_id: 'ebook', step_key: 'f1-ebook-day3' })]), SEND);

  // The same column, read from the page.
  const words: [RegExp, string][] = [[/took the quiz/, 'quiz'], [/booked a call/, 'booked'], [/talked with/, 'talked'], [/finished workbook/, 'workbook-done']];
  for (const [number, , , , also] of docTable('# | Form | Day')) {
    const fromPage = words.filter(([re]) => re.test(also)).map(([, key]) => key).sort();
    assert.deepEqual([...ALSO_SKIPPED[stepOf(number)]].sort(), fromPage, `${number}: ${also}`);
    assert.equal(fromPage.length === 0, also === 'Nobody else', number);
  }
});

test('skip rules: more than 3 days late is skipped, never sent late; the two quiz emails need the quiz result', () => {
  for (const step of EMAIL_STEPS) {
    assert.deepEqual(decide(emailRow(step, { due_on: addDays(TODAY, -3) })), SEND, step);
    assert.deepEqual(decide(emailRow(step, { due_on: addDays(TODAY, -4) })), skipped('More than 3 days late, so not sent'), step);
    // Decision (d): a lookup that keeps failing holds the row only until the late rule closes it.
    assert.deepEqual(decide(emailRow(step, { due_on: addDays(TODAY, -4) }), [], 'unknown'), skipped('More than 3 days late, so not sent'), step);
    assert.deepEqual(decide(emailRow(step, { due_on: addDays(TODAY, -4), status: 'failed', attempts: 1 })), skipped('More than 3 days late, so not sent'), step);
  }
  for (const step of ['f4-quiz-day3', 'f5-quiz-day10'] as const) {
    assert.deepEqual(decide(emailRow(step, { detail: null })), skipped('No quiz result was saved for this person'), step);
  }
});

test('skip rules: rows that are not this run\'s business are left exactly as they are', () => {
  assert.deepEqual(decide(emailRow('f1-ebook-day3', { due_on: addDays(TODAY, 1) })), LEAVE);
  for (const status of ['sent', 'skipped', 'stopped', 'done', 'sending'] as const) assert.deepEqual(decide(emailRow('f1-ebook-day3', { status })), LEAVE, status);
  assert.deepEqual(decide(emailRow('f1-ebook-day3', { step_key: 'day1-welcome', channel: 'personal' })), LEAVE);
  assert.deepEqual(decide(emailRow('f1-ebook-day3', { status: 'failed', attempts: MAX_ATTEMPTS - 1 })), SEND);
  // Failed three times: it stays "failed" with its error, and is never tried or relabelled again.
  assert.deepEqual(decide(emailRow('f1-ebook-day3', { status: 'failed', attempts: MAX_ATTEMPTS })), LEAVE);
  assert.deepEqual(decide(emailRow('f1-ebook-day3', { status: 'failed', attempts: MAX_ATTEMPTS, due_on: addDays(TODAY, -9) })), LEAVE);
  assert.equal(MAX_ATTEMPTS, 3);
});

//------------------------------------------------------------------------------
// The daily send (stand-ins for the database, the consent store and Resend)
//------------------------------------------------------------------------------
const ADDRESS = 'PO Box 000, Test City, UT 00000';
const unsubLink = (personId: string) => `https://www.brettlechtenberg.com/api/unsubscribe?token=${personId}.test-signature`;
const FORMS_GHL_OFF = Object.fromEntries(Object.keys(LEAD_FORMS).map((id) => [id, { ghlCopy: false }]));

function world(rows: FollowupRow[], opts: { consent?: Record<string, Exclude<Consent, 'unknown'> | 'throws'>; sendFails?: (m: OutgoingFollowup, n: number) => string | null } = {}) {
  const table = rows.map((r) => ({ ...r }));
  const sent: OutgoingFollowup[] = [];
  const tried: OutgoingFollowup[] = [];
  const log: HubLogRow[] = [];
  const calls = { listDue: 0, rowsFor: 0, consent: 0, claim: 0, save: 0 };
  const get = (id: string) => table.find((r) => r.id === id)!;
  const deps = (o: Partial<SendDeps> = {}): SendDeps => {
    const todayYmd = o.todayYmd ?? TODAY;
    const nowIso = o.nowIso ?? `${todayYmd}T14:30:00.000Z`;
    return {
      switchValue: 'on', mailingAddress: ADDRESS, replyTo: BRETT_EMAIL, todayYmd, nowIso, batchId: '00000000-0000-4000-8000-000000000001',
      forms: FORMS_GHL_OFF,
      unsubscribeUrl: unsubLink,
      consent: async (personId) => {
        calls.consent++;
        const answer = opts.consent?.[personId] ?? 'yes';
        if (answer === 'throws') throw new Error('contact_consent read failed: timeout');
        return answer;
      },
      listDue: async () => {
        calls.listDue++;
        return table.filter((r) => r.channel === 'email' && r.due_on <= todayYmd && ['pending', 'failed', 'sending'].includes(r.status)).sort((a, b) => a.due_on.localeCompare(b.due_on)).map((r) => ({ ...r }));
      },
      rowsFor: async (emails) => { calls.rowsFor++; return table.filter((r) => emails.includes(r.email)).map((r) => ({ ...r })); },
      // As the database does it: only if the row is still exactly as this run read it.
      claim: async (row) => {
        calls.claim++;
        const cur = get(row.id);
        if (cur.status !== row.status || cur.attempts !== row.attempts || !['pending', 'failed'].includes(cur.status)) return false;
        Object.assign(cur, { status: 'sending', updated_at: nowIso });
        return true;
      },
      save: async (id, patch, onlyIf) => {
        calls.save++;
        if (onlyIf && (get(id).status !== onlyIf.status || get(id).attempts !== onlyIf.attempts)) return false;
        Object.assign(get(id), patch);
        return true;
      },
      sendEmail: async (m) => {
        tried.push(m);
        const error = opts.sendFails?.(m, tried.length) ?? null;
        if (error) return { ok: false, error };
        sent.push(m);
        return { ok: true, providerMessageId: `resend-${sent.length}` };
      },
      logMessage: async (entry) => { log.push(entry); },
      ...o,
    };
  };
  return { table, sent, tried, log, calls, get, deps, run: (o: Partial<SendDeps> = {}) => runFollowupEmails(deps(o)) };
}

test('the send: one due email goes once, as the instant emails do, and the row and the hub log say so', async () => {
  const r = emailRow('f1-ebook-day3', { id: 'row-a' });
  const w = world([r, { ...emailRow('f2-ebook-day10', { id: 'row-b', due_on: addDays(TODAY, 7) }) }]);
  const out = await w.run();
  assert.deepEqual(out, { on: true, due: 1, sent: 1, skipped: 0, failed: 0, held: 0, notes: [] });
  assert.equal(w.sent.length, 1);
  const m = w.sent[0];
  const mail = followupEmail(r);
  assert.equal(m.to, 'ana@example.com');
  assert.equal(m.subject, 'One strategy to try with your team this week');
  assert.equal(m.replyTo, 'brett@brettlechtenberg.com');
  assert.ok(m.text.startsWith(mail.text) && m.html.startsWith(mail.html));
  assert.equal(m.unsubscribeUrl, unsubLink('person-ana'));
  assert.equal(m.idempotencyKey, followupIdempotencyKey(r));
  assert.match(m.idempotencyKey, /^followup-f1-ebook-day3-[0-9a-f]{40}$/);
  assert.equal(m.hubMessageId, hubMessageIdFor(m.idempotencyKey, 1));
  assert.match(m.hubMessageId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  const after = w.get('row-a');
  assert.deepEqual([after.status, after.attempts, after.done_on, after.done_by, after.done_at, after.error], ['sent', 1, TODAY, 'System', NOW, null]);
  assert.deepEqual(after.history, [{ action: 'sent', on: TODAY, by: 'System', at: NOW }]);
  assert.equal(w.get('row-b').status, 'pending');
  assert.deepEqual(w.log, [{
    id: m.hubMessageId, recipient_name: 'Ana Lopez', channel: 'email', to_value: 'ana@example.com', contact_id: 'person-ana', provider: 'resend',
    provider_message_id: 'resend-1', direction: 'outbound', subject: m.subject, body: m.text, status: 'sent', error: null,
    sent_by: 'followup:f1-ebook-day3', batch_id: '00000000-0000-4000-8000-000000000001',
  }]);
  // From is the Resend helper's own, the one the instant emails use and the page names.
  assert.ok(DOC.includes('- **From:** Brett Lechtenberg (brett@auth.brettlechtenberg.com)'));
  assert.ok(read('../src/lib/messaging/resend.ts').includes('process.env.RESEND_FROM ?? "Brett Lechtenberg <brett@auth.brettlechtenberg.com>"'));
  assert.ok(DOC.includes(`- **Replies go to:** ${BRETT_EMAIL}`));
});

test('the footer: the person\'s own unsubscribe link and the mailing address, in the text and in the HTML, under every email', async () => {
  const rows = EMAIL_STEPS.map((step, i) => emailRow(step, { id: `f-${i}`, email: `p${i}@example.com`, person_id: `person-${i}` }));
  const w = world(rows);
  await w.run({ mailingAddress: '  PO Box 000,\n Test City & Co, UT 00000 ' });
  assert.equal(w.sent.length, 12);
  w.sent.forEach((m, i) => {
    const link = unsubLink(`person-${i}`);
    assert.ok(m.text.endsWith(`\n\nStay sharp,\nBrett Lechtenberg\n\n--\nBrett Lechtenberg\nPO Box 000, Test City & Co, UT 00000\nUnsubscribe: ${link}`), m.subject);
    assert.ok(m.html.endsWith(`Brett Lechtenberg<br>PO Box 000, Test City &amp; Co, UT 00000<br><a href="${link}" style="color:#6b7280">Unsubscribe</a></div>`), m.subject);
    assert.equal(m.unsubscribeUrl, link);
    // Nobody gets another person's link.
    assert.equal((m.text + m.html).split('/api/unsubscribe?token=').length - 1, 2);
    assert.equal((m.text + m.html).split(`token=person-${i}.`).length - 1, 2);
  });
  const foot = emailFooter('https://x.example/u?token=a&b', ADDRESS);
  assert.ok(foot.text.includes(ADDRESS) && foot.text.includes('https://x.example/u?token=a&b'));
  assert.ok(foot.html.includes(ADDRESS) && foot.html.includes('href="https://x.example/u?token=a&amp;b"'));
  assert.doesNotMatch(foot.text + foot.html, /—|–/);
});

test('fail closed: the switch must be exactly "on"; otherwise nothing is read, written or sent', async () => {
  for (const switchValue of [undefined, '', 'off', 'ON', 'On', 'on ', ' on', 'true', '1', 'yes']) {
    const w = world([emailRow('f1-ebook-day3')]);
    const out = await w.run({ switchValue });
    assert.deepEqual(out, { on: false, due: 0, sent: 0, skipped: 0, failed: 0, held: 0, notes: ['off: BL_FOLLOWUP_EMAILS is not "on"'] }, String(switchValue));
    assert.equal(w.tried.length, 0);
    assert.deepEqual(w.calls, { listDue: 0, rowsFor: 0, consent: 0, claim: 0, save: 0 });
    assert.equal(w.table[0].status, 'pending');
  }
});

test('fail closed: no mailing address, or no working unsubscribe secret, and nothing is sent', async () => {
  for (const mailingAddress of [undefined, '', '   ', '\n']) {
    const w = world([emailRow('f1-ebook-day3')]);
    const out = await w.run({ mailingAddress });
    assert.equal(out.on, false);
    assert.match(out.notes[0], /no mailing address is set \(BL_MAILING_ADDRESS\)/);
    assert.equal(w.tried.length, 0);
    assert.deepEqual(w.calls, { listDue: 0, rowsFor: 0, consent: 0, claim: 0, save: 0 });
  }
  const bad: SendDeps['unsubscribeUrl'][] = [
    () => { throw new Error('UNSUBSCRIBE_HMAC_SECRET not set.'); },
    () => '',
    () => 'http://www.brettlechtenberg.com/api/unsubscribe?token=x',
  ];
  for (const unsubscribeUrl of bad) {
    const w = world([emailRow('f1-ebook-day3')]);
    const out = await w.run({ unsubscribeUrl });
    assert.equal(out.on, false);
    assert.match(out.notes[0], /the unsubscribe link cannot be made \(UNSUBSCRIBE_HMAC_SECRET\)/);
    assert.equal(w.tried.length, 0);
    assert.equal(w.table[0].status, 'pending');
  }
  // The secret going missing part-way through a run: that email is not claimed and not sent.
  let n = 0;
  const w = world([emailRow('f1-ebook-day3')]);
  const out = await w.run({ unsubscribeUrl: (id) => { if (++n > 1) throw new Error('UNSUBSCRIBE_HMAC_SECRET not set.'); return unsubLink(id); } });
  assert.equal(w.tried.length, 0);
  assert.equal(w.calls.claim, 0);
  assert.equal(w.table[0].status, 'pending');
  assert.match(out.notes[0], /problem with one email \(f1-ebook-day3\)/);
});

test('fail closed: a consent lookup error holds the email; "no" and "unsubscribed" skip it with the reason; zero sends', async () => {
  const rows = [
    emailRow('f1-ebook-day3', { id: 'err', email: 'err@example.com', person_id: 'p-err' }),
    emailRow('f1-ebook-day3', { id: 'no', email: 'no@example.com', person_id: 'p-no' }),
    emailRow('f1-ebook-day3', { id: 'unsub', email: 'unsub@example.com', person_id: 'p-unsub' }),
    emailRow('f1-ebook-day3', { id: 'nobody', email: 'nobody@example.com', person_id: null }),
  ];
  const w = world(rows, { consent: { 'p-err': 'throws', 'p-no': 'no', 'p-unsub': 'unsubscribed' } });
  const before = { ...w.get('err') };
  const out = await w.run();
  assert.equal(w.tried.length, 0);
  assert.equal(w.calls.claim, 0);
  assert.deepEqual([out.sent, out.skipped, out.held, out.failed], [0, 3, 1, 0]);
  assert.deepEqual(out.notes, ['held: could not check their OK to be emailed']);
  // Held: the row is untouched, so the next run looks again.
  assert.deepEqual(w.get('err'), before);
  assert.deepEqual([w.get('no').status, w.get('no').note], ['skipped', 'No OK to be emailed on file']);
  assert.deepEqual([w.get('unsub').status, w.get('unsub').note], ['skipped', 'Unsubscribed']);
  assert.deepEqual([w.get('nobody').status, w.get('nobody').note], ['skipped', 'No CRM record, so their OK to be emailed could not be checked']);
  assert.deepEqual(w.get('no').history, [{ action: 'skipped', on: TODAY, by: 'System', at: NOW, note: 'No OK to be emailed on file' }]);
  assert.deepEqual([w.get('no').done_on, w.get('no').done_by], [TODAY, 'System']);
  assert.equal(w.table.length, 4);

  // Decision (d): the lookup keeps failing. Still held on day 3; on day 4 the late rule closes it, unsent.
  assert.equal((await w.run({ todayYmd: addDays(TODAY, 3) })).held, 1);
  assert.equal(w.get('err').status, 'pending');
  const day4 = await w.run({ todayYmd: addDays(TODAY, 4) });
  assert.deepEqual([day4.skipped, day4.held], [1, 0]);
  assert.deepEqual([w.get('err').status, w.get('err').note], ['skipped', 'More than 3 days late, so not sent']);
  assert.equal(w.tried.length, 0);
  // The lookup coming back the next day sends it.
  const back = world([rows[0]], { consent: { 'p-err': 'throws' } });
  await back.run();
  assert.equal((await world(back.table).run({ todayYmd: addDays(TODAY, 1) })).sent, 1);
});

test('a skipped email is marked skipped with its reason and is never deleted or sent', async () => {
  const rows = [
    emailRow('f1-ebook-day3', { id: 'quiz-taker', email: 'q@example.com', person_id: 'p-q' }),
    { ...emailRow('f4-quiz-day3', { id: 'their-f4', email: 'q@example.com', person_id: 'p-q' }) },
    emailRow('f6-speaking-day4', { id: 'talked', email: 't@example.com', person_id: 'p-t' }),
    { ...emailRow('f6-speaking-day4', { id: 'talked-touch', email: 't@example.com', person_id: 'p-t', step_key: 'speaking-day1-reply', channel: 'personal', status: 'done', outcome: 'talked' }) },
    emailRow('f3-ebook-day21', { id: 'late', email: 'l@example.com', person_id: 'p-l', due_on: addDays(TODAY, -4) }),
    emailRow('f5-quiz-day10', { id: 'no-gap', email: 'g@example.com', person_id: 'p-g', detail: null }),
    emailRow('f8-apply-day4', { id: 'test', email: 'brett+edgetest-9@brettlechtenberg.com', person_id: 'p-x' }),
  ];
  const w = world(rows);
  const out = await w.run();
  assert.deepEqual([out.due, out.sent, out.skipped], [6, 1, 5]);
  assert.deepEqual(w.sent.map((m) => [m.to, m.subject]), [['q@example.com', 'One step for your #1 team gap']]);
  assert.deepEqual(Object.fromEntries(w.table.filter((r) => r.status === 'skipped').map((r) => [r.id, r.note])), {
    'quiz-taker': 'Took the quiz, so they get the quiz emails instead',
    talked: 'Brett already talked with them',
    late: 'More than 3 days late, so not sent',
    'no-gap': 'No quiz result was saved for this person',
    test: 'Test address',
  });
  assert.equal(w.table.length, rows.length);
  for (const r of w.table.filter((x) => x.status === 'skipped')) assert.ok(r.note && r.note.length <= 300 && !/—|–/.test(r.note));
  // Nothing about a skip goes in the message log: only real tries do.
  assert.equal(w.log.length, 1);
});

test('a second run sends nothing twice', async () => {
  const rows = EMAIL_STEPS.slice(0, 5).map((step, i) => emailRow(step, { id: `s-${i}`, email: `s${i}@example.com`, person_id: `ps-${i}` }));
  const w = world(rows);
  assert.equal((await w.run()).sent, 5);
  const again = await w.run();
  assert.deepEqual([again.due, again.sent, again.skipped, again.failed, again.held], [0, 0, 0, 0, 0]);
  await w.run({ todayYmd: addDays(TODAY, 1) });
  assert.equal(w.tried.length, 5);
  assert.equal(new Set(w.tried.map((m) => m.idempotencyKey)).size, 5);
  assert.equal(new Set(w.log.map((l) => l.id)).size, 5);
  // The key is the row's own for good: the same on any later try, different for another row or another person.
  const a = emailRow('f1-ebook-day3', { id: 'k1' });
  const retried: FollowupRow = { ...a, attempts: 2, status: 'failed' };
  assert.equal(followupIdempotencyKey(retried), followupIdempotencyKey(a));
  assert.notEqual(followupIdempotencyKey({ ...a, id: 'k2' }), followupIdempotencyKey(a));
  assert.notEqual(followupIdempotencyKey({ ...a, email: 'someone@else.com' }), followupIdempotencyKey(a));
  // Resend answering "I already have this key" does not say whether it went: never called sent, flagged, and never tried again.
  const dup = world([emailRow('f1-ebook-day3', { id: 'dup' })], { sendFails: () => 'invalid_idempotent_request: This idempotency key has been used' });
  const dupRun = await dup.run();
  assert.deepEqual([dupRun.sent, dupRun.failed, dup.get('dup').status, dup.get('dup').attempts], [0, 1, 'failed', MAX_ATTEMPTS]);
  assert.match(dup.get('dup').error ?? '', /may have gone/);
  assert.deepEqual(dup.log.map((l) => l.status), ['failed']);
  await dup.run({ todayYmd: addDays(TODAY, 1) });
  await dup.run({ todayYmd: addDays(TODAY, 2) });
  assert.equal(dup.tried.length, 1);
});

test('two runs at once: a row claimed by another run is not sent', async () => {
  const w = world([emailRow('f1-ebook-day3', { id: 'race' })]);
  // Both runs read the row while it is pending; the first claim wins.
  const staleRead = [{ ...w.get('race') }];
  const [first, second] = await Promise.all([w.run({ listDue: async () => staleRead.map((r) => ({ ...r })) }), w.run({ listDue: async () => staleRead.map((r) => ({ ...r })) })]);
  assert.equal(first.sent + second.sent, 1);
  assert.equal(w.tried.length, 1);
  assert.equal(w.get('race').attempts, 1);
  // A run that read the row before another run finished it cannot send it either.
  const third = await w.run({ listDue: async () => staleRead.map((r) => ({ ...r })) });
  assert.equal(third.sent, 0);
  assert.equal(w.tried.length, 1);
  // Claimed elsewhere a moment ago (status "sending"): left alone.
  const busy = world([emailRow('f1-ebook-day3', { id: 'busy', status: 'sending', updated_at: `${TODAY}T14:29:30.000Z` })]);
  const out = await busy.run();
  assert.deepEqual([out.sent, out.failed, busy.tried.length, busy.calls.save, busy.get('busy').status], [0, 0, 0, 0, 'sending']);
  // Brett pressed Skip between the read and the claim: not sent.
  const clicked = world([emailRow('f1-ebook-day3', { id: 'clicked' })]);
  const read1 = [{ ...clicked.get('clicked') }];
  clicked.get('clicked').status = 'skipped';
  assert.equal((await clicked.run({ listDue: async () => read1 })).sent, 0);
  assert.equal(clicked.tried.length, 0);
  assert.equal(clicked.get('clicked').status, 'skipped');
});

test('"Stop all follow-ups": the person\'s waiting emails are never sent, and a later one is skipped too', async () => {
  const rows = [
    emailRow('f1-ebook-day3', { id: 'due-today' }),
    emailRow('f2-ebook-day10', { id: 'later', due_on: addDays(TODAY, 7) }),
    { ...emailRow('f1-ebook-day3', { id: 'touch', step_key: 'day1-welcome', channel: 'personal' }) },
    emailRow('f1-ebook-day3', { id: 'someone-else', email: 'bo@example.com', person_id: 'p-bo' }),
  ];
  const w = world(rows);
  // Brett presses "Stop all follow-ups" for Ana: what the route does to her waiting rows.
  for (const r of w.table.filter((x) => x.email === 'ana@example.com' && STOPPABLE.includes(x.status))) Object.assign(r, stopPatch(r, 'Brett', TODAY, NOW, 'Follow-ups stopped by Brett'));
  assert.deepEqual(w.table.map((r) => r.status), ['stopped', 'stopped', 'stopped', 'pending']);
  assert.deepEqual((await w.run()).sent, 1);
  await w.run({ todayYmd: addDays(TODAY, 7) });
  assert.deepEqual(w.sent.map((m) => m.to), ['bo@example.com']);
  // She sends another form later: the new email row is skipped, because she was stopped.
  w.table.push(emailRow('f6-speaking-day4', { id: 'new-form', due_on: addDays(TODAY, 8) }));
  await w.run({ todayYmd: addDays(TODAY, 8) });
  assert.equal(w.sent.length, 1);
  assert.deepEqual([w.get('new-form').status, w.get('new-form').note], ['skipped', 'Follow-ups were stopped for this person']);
  // Stop pressed after the run read the row but before it claimed it: not sent.
  const race = world([emailRow('f1-ebook-day3', { id: 'race' })]);
  const readBefore = [{ ...race.get('race') }];
  Object.assign(race.get('race'), stopPatch(race.get('race'), 'Brett', TODAY, NOW, 'Follow-ups stopped by Brett'));
  const raced = await race.run({ listDue: async () => readBefore });
  assert.deepEqual([raced.sent, raced.skipped, race.tried.length], [0, 0, 0]);
  // His click stands exactly as he made it: the run does not write over it.
  assert.deepEqual([race.get('race').status, race.get('race').done_by, race.get('race').note], ['stopped', 'Brett', 'Follow-ups stopped by Brett']);
  assert.deepEqual(race.get('race').history.map((h) => h.action), ['stopped']);
});

test('the status line on the Follow-Up List: on, or the one reason why not, by the same check the run uses', () => {
  const ok = { switchValue: 'on', mailingAddress: ADDRESS, unsubscribeUrl: unsubLink };
  assert.deepEqual(emailSetup(ok), { ready: true, address: ADDRESS });
  const reason = (o: Partial<typeof ok> & { switchValue?: string; mailingAddress?: string }) => { const s = emailSetup({ ...ok, ...o }); return s.ready ? 'on' : SETUP_WORDS[s.reason]; };
  assert.equal(reason({ switchValue: undefined }), 'switched off');
  assert.equal(reason({ switchValue: 'ON' }), 'switched off');
  assert.equal(reason({ mailingAddress: '  ' }), 'no mailing address set');
  assert.equal(reason({ mailingAddress: undefined }), 'no mailing address set');
  assert.equal(reason({ unsubscribeUrl: () => { throw new Error('UNSUBSCRIBE_HMAC_SECRET not set.'); } }), 'the unsubscribe link is not set up');
  // Off wins over everything else, so "switched off" is what Brett reads until he turns it on.
  assert.equal(reason({ switchValue: 'off', mailingAddress: '' }), 'switched off');
  const live = read('../src/lib/followup-send-live.ts');
  assert.match(live, /export function followupEmailStatus\(\)[\s\S]*?emailSetup\(\{ switchValue: process\.env\.BL_FOLLOWUP_EMAILS, mailingAddress: process\.env\.BL_MAILING_ADDRESS, unsubscribeUrl \}\)/);
});

test('a send that was started and never finished is flagged once and never tried again', async () => {
  const w = world([emailRow('f1-ebook-day3', { id: 'stuck', status: 'sending', updated_at: `${addDays(TODAY, -1)}T14:30:05.000Z` })]);
  const out = await w.run();
  assert.deepEqual([out.sent, out.failed, w.tried.length], [0, 1, 0]);
  const r = w.get('stuck');
  assert.deepEqual([r.status, r.attempts], ['failed', MAX_ATTEMPTS]);
  assert.match(r.error ?? '', /started and never finished.*can never go twice/);
  assert.ok((r.error ?? '').length <= 300);
  for (const day of [1, 2, 5]) await w.run({ todayYmd: addDays(TODAY, day) });
  assert.equal(w.tried.length, 0);
  assert.equal(w.get('stuck').status, 'failed');
});

test('at most 40 emails a run: the rest wait, untouched, for the next run', async () => {
  assert.equal(MAX_EMAILS_PER_RUN, 40);
  const rows = Array.from({ length: 45 }, (_, i) => emailRow('f1-ebook-day3', { id: `cap-${i}`, email: `cap${i}@example.com`, person_id: `pc-${i}` }));
  const w = world(rows);
  const out = await w.run();
  assert.deepEqual([out.due, out.sent, out.held], [45, 40, 5]);
  assert.deepEqual(out.notes, ['held for the next run: the limit of 40 emails a run was reached']);
  assert.equal(w.tried.length, 40);
  assert.equal(w.table.filter((r) => r.status === 'pending' && r.attempts === 0 && r.history.length === 0).length, 5);
  assert.equal(w.calls.consent, 40);
  const next = await w.run({ todayYmd: addDays(TODAY, 1) });
  assert.deepEqual([next.due, next.sent, next.held], [5, 5, 0]);
  assert.equal(new Set(w.tried.map((m) => m.to)).size, 45);
  // Failed tries count toward the 40 too: it is a limit on what is handed to Resend.
  const failing = world(rows, { sendFails: () => 'rate_limit_exceeded' });
  const f = await failing.run();
  assert.deepEqual([f.failed, f.held, failing.tried.length], [40, 5, 40]);
  // Close to the job's time limit: the rest waits the same way.
  let asked = 0;
  const slow = world(rows.slice(0, 6));
  const s = await slow.run({ outOfTime: () => ++asked > 2 });
  assert.deepEqual([s.sent, s.held, slow.tried.length], [2, 4, 2]);
  assert.deepEqual(s.notes, ['held for the next run: the job was close to its time limit']);
});

test('late emails are skipped, never sent late: 3 days late still goes, 4 does not', async () => {
  const rows = [0, 1, 2, 3, 4, 5, 30].map((late) => emailRow('f2-ebook-day10', { id: `late-${late}`, email: `late${late}@example.com`, person_id: `pl-${late}`, due_on: addDays(TODAY, -late) }));
  const w = world(rows);
  const out = await w.run();
  assert.deepEqual([out.due, out.sent, out.skipped], [7, 4, 3]);
  assert.deepEqual(w.sent.map((m) => m.to).sort(), ['late0@example.com', 'late1@example.com', 'late2@example.com', 'late3@example.com']);
  for (const late of [4, 5, 30]) assert.deepEqual([w.get(`late-${late}`).status, w.get(`late-${late}`).note], ['skipped', 'More than 3 days late, so not sent']);
});

test('failed, then retried on later runs, up to 3 tries and never past the 3-day rule', async () => {
  // Fails on day 0, goes on day 1.
  const w = world([emailRow('f1-ebook-day3', { id: 'retry' })], { sendFails: (_m, n) => (n === 1 ? 'application_error: Resend is down' : null) });
  const day0 = await w.run();
  assert.deepEqual([day0.sent, day0.failed], [0, 1]);
  assert.deepEqual([w.get('retry').status, w.get('retry').attempts, w.get('retry').error, w.get('retry').done_on], ['failed', 1, 'application_error: Resend is down', null]);
  // The next day's run tries again, under the same key.
  const day1 = await w.run({ todayYmd: addDays(TODAY, 1) });
  assert.deepEqual([day1.sent, day1.failed], [1, 0]);
  assert.deepEqual([w.get('retry').status, w.get('retry').attempts, w.get('retry').error, w.get('retry').done_on], ['sent', 2, null, addDays(TODAY, 1)]);
  assert.deepEqual(w.get('retry').history.map((h) => h.action), ['failed', 'sent']);
  assert.equal(w.tried[0].idempotencyKey, w.tried[1].idempotencyKey);
  // A retry is the same request to Resend (same key, same tag), so Resend can answer what the first try got.
  assert.deepEqual(w.tried[0], w.tried[1]);
  // Each try has its own line in the hub's log (the log is insert-only).
  assert.deepEqual(w.log.map((l) => [l.status, l.provider, l.error]), [['failed', null, 'application_error: Resend is down'], ['sent', 'resend', null]]);
  assert.notEqual(w.log[0].id, w.log[1].id);
  assert.equal(w.tried.length, 2);

  // Always failing: three tries on three days, then it stays "failed" for good.
  const down = world([emailRow('f1-ebook-day3', { id: 'down' })], { sendFails: () => `boom ${'x'.repeat(400)}` });
  for (const day of [0, 1, 2, 3, 4, 9]) await down.run({ todayYmd: addDays(TODAY, day) });
  assert.equal(down.tried.length, 3);
  assert.deepEqual([down.get('down').status, down.get('down').attempts, down.get('down').error?.length], ['failed', 3, 300]);

  // A failed row whose day is more than 3 days gone is skipped, not retried.
  const old = world([emailRow('f1-ebook-day3', { id: 'old', status: 'failed', attempts: 1, error: 'boom', due_on: addDays(TODAY, -4) })]);
  await old.run();
  assert.deepEqual([old.tried.length, old.get('old').status, old.get('old').note], [0, 'skipped', 'More than 3 days late, so not sent']);

  // The sender itself blowing up is a failed try, not a crash; the other emails still go.
  const thrown = world([emailRow('f1-ebook-day3', { id: 't1', email: 't1@example.com' }), emailRow('f1-ebook-day3', { id: 't2', email: 't2@example.com' })]);
  let n = 0;
  const out = await thrown.run({ sendEmail: async () => { if (++n === 1) throw new Error('socket hang up'); return { ok: true, providerMessageId: 'x' }; } });
  assert.deepEqual([out.sent, out.failed], [1, 1]);
  assert.deepEqual([thrown.get('t1').status, thrown.get('t1').error, thrown.get('t2').status], ['failed', 'socket hang up', 'sent']);
});

test('application emails F8 to F10 are held while GoHighLevel still gets a copy of that form', async () => {
  const steps = ['f8-apply-day4', 'f9-apply-day10', 'f10-apply-day21'] as const;
  const rows: FollowupRow[] = [
    ...steps.map((step, i) => emailRow(step, { id: `ghl-${i}`, email: `apply${i}@example.com`, person_id: `pa-${i}` })),
    emailRow('f6-speaking-day4', { id: 'speaking', email: 'dana@example.com', person_id: 'pd' }),
  ];
  const on = { ...FORMS_GHL_OFF, 'masters-edge-apply': { ghlCopy: true } };
  const w = world(rows);
  const before = w.table.map((r) => ({ ...r }));
  const out = await w.run({ forms: on });
  assert.deepEqual([out.sent, out.held, out.skipped], [1, 3, 0]);
  assert.deepEqual(w.sent.map((m) => m.to), ['dana@example.com']);
  assert.deepEqual(out.notes, ['held: GoHighLevel still gets a copy of the "masters-edge-apply" form, so its own emails are still going out']);
  // Held rows are untouched.
  assert.deepEqual(w.table.slice(0, 3), before.slice(0, 3));
  // Still held 3 days on; after that the late rule closes them, unsent.
  assert.equal((await w.run({ forms: on, todayYmd: addDays(TODAY, 3) })).held, 3);
  const day4 = await w.run({ forms: on, todayYmd: addDays(TODAY, 4) });
  assert.deepEqual([day4.skipped, day4.held, w.tried.length], [3, 0, 1]);
  // Once the copy is off for that form, they go.
  const off = world(rows.slice(0, 3));
  assert.equal((await off.run({ forms: FORMS_GHL_OFF })).sent, 3);
  // With nothing handed in, the site's own switches decide. The application still goes to GoHighLevel, so its three are
  // held and every other form's emails go.
  const real = world(rows);
  const r = await real.run({ forms: undefined });
  assert.deepEqual([r.sent, r.held], [1, 3]);
  assert.deepEqual(real.sent.map((m) => m.to), ['dana@example.com']);
  for (const [id, form] of Object.entries(LEAD_FORMS)) assert.equal(form.ghlCopy, id === 'masters-edge-apply', id);
});

test('someone who applied while GoHighLevel still got the application never gets F8 to F10', async () => {
  assert.equal(APPLICATION_EMAILS_FROM, '2027-01-02');
  const WHY = 'Applied before the site took over these emails';
  for (const step of ['f8-apply-day4', 'f9-apply-day10', 'f10-apply-day21'] as const) {
    const due = (leadOn: string) => emailRow(step, { lead_on: leadOn, due_on: addDays(leadOn, STEPS[step].day) });
    const on = (leadOn: string) => decideEmail(due(leadOn), [], { todayYmd: addDays(leadOn, STEPS[step].day), consent: 'yes' });
    assert.deepEqual(on('2027-01-01'), skipped(WHY), step);
    assert.deepEqual(on('2027-01-02'), SEND, step);
    assert.deepEqual(on('2027-03-15'), SEND, step);
  }
  // Only the application set: someone who sent another form on 1 Jan gets that form's emails.
  for (const step of EMAIL_STEPS.filter((k) => STEP_FORM[k] !== 'masters-edge-apply')) {
    const row = emailRow(step, { lead_on: '2027-01-01', due_on: addDays('2027-01-01', STEPS[step].day) });
    assert.deepEqual(decideEmail(row, [], { todayYmd: row.due_on, consent: 'yes' }), SEND, step);
  }
  // In a run: marked skipped with the reason, nothing sent, the row kept.
  const w = world([emailRow('f8-apply-day4', { id: 'early', lead_on: '2027-01-01', due_on: '2027-01-05' }), emailRow('f8-apply-day4', { id: 'after', email: 'sam@example.com', person_id: 'p-sam', lead_on: '2027-01-02', due_on: '2027-01-06' })]);
  const out = await w.run({ todayYmd: '2027-01-06' });
  assert.deepEqual([out.sent, out.skipped], [1, 1]);
  assert.deepEqual(w.sent.map((m) => m.to), ['sam@example.com']);
  assert.deepEqual([w.get('early').status, w.get('early').note], ['skipped', WHY]);
});

//------------------------------------------------------------------------------
// The instant emails did not change when they began sharing compose() with the follow-ups
//------------------------------------------------------------------------------
test('the four approved instant emails (all six quiz results) are byte for byte what they were before Stage 4', () => {
  const base = { firstName: "Al <b>&'\"", lastName: 'Lee', email: 'a@b.co', phone: '', company: 'Acme & Co', details: [], ghlPayload: {}, consentShown: true };
  const lead = (formId: string, extra: object = {}) => ({ ...base, formId, ...extra }) as unknown as Lead;
  const out: unknown[] = [ebookEmail(lead('ebook')), bookBrettEmail(lead('book-brett')), applyEmail(lead('masters-edge-apply'))];
  for (const gap of GAP_IDS) out.push(quizEmail(lead('team-quiz', { quiz: { topGap: gap, scores: [], answers: [] } })));
  assert.equal(out.length, 9);
  // sha256 of these nine emails (subject, text, HTML) at commit 847a083, the last one before compose() was touched.
  assert.equal(createHash('sha256').update(JSON.stringify(out)).digest('hex'), '0ee2a9cd1f3a50ab8e8c77c121379a670b8e4659082587d1ae240b1f0421f5a1');
});

//------------------------------------------------------------------------------
// The preview (/api/hub/followup-emails): the email as it would go, never sent
//------------------------------------------------------------------------------
test('the preview: every email by its number, with a sample footer; a placeholder unsubscribe link, never a person\'s own', () => {
  for (const d of docEmails()) {
    for (const step of [d.number, d.number.toLowerCase(), ` ${d.number} `]) {
      const p = previewEmail({ step, first: d.name, mailingAddress: ADDRESS });
      assert.ok(p.ok, step);
      if (!p.ok) continue;
      const mail = built(d);
      assert.deepEqual([p.step, p.stepKey, p.day, p.subject], [d.number, stepOf(d.number), d.day, d.subject]);
      assert.equal(p.text, `${mail.text}\n\n--\nBrett Lechtenberg\n${ADDRESS}\nUnsubscribe: ${PREVIEW_UNSUBSCRIBE_URL}`);
      assert.ok(p.html.startsWith(mail.html) && p.html.includes(`<a href="${PREVIEW_UNSUBSCRIBE_URL}"`) && p.html.includes(ADDRESS));
    }
  }
  assert.equal(PREVIEW_UNSUBSCRIBE_URL, 'https://www.brettlechtenberg.com/api/unsubscribe?token=preview-only');
  // No address set: the words say so, in the text and the HTML; nothing is made up.
  for (const mailingAddress of [undefined, '', '  ']) {
    const p = previewEmail({ step: 'F1', mailingAddress });
    assert.ok(p.ok && p.text.includes(`\nBrett Lechtenberg\n${NO_ADDRESS_WORDS}\nUnsubscribe: `) && p.html.includes(`<br>${NO_ADDRESS_WORDS}<br>`));
  }
  assert.equal(NO_ADDRESS_WORDS, '[mailing address not set]');
  // The sample name, and what no first name looks like.
  const named = previewEmail({ step: 'F6', first: 'Dana' });
  assert.ok(named.ok && named.text.startsWith('Hi Dana,\n'));
  const sample = previewEmail({ step: 'F6' });
  assert.ok(sample.ok && sample.text.startsWith('Hi Alex,\n'));
  const nameless = previewEmail({ step: 'F6', first: '' });
  assert.ok(nameless.ok && nameless.text.startsWith('Hi there,\n'));
  const nasty = previewEmail({ step: 'F6', first: '<script>alert(1)</script>' });
  assert.ok(nasty.ok && !nasty.html.includes('<script>') && nasty.html.includes('&lt;script&gt;'));
  // F4 and F5 by quiz gap; the Vision Gap when none is named.
  for (const gap of GAP_IDS) {
    const p = previewEmail({ step: 'F4', gap, first: 'Pat' });
    assert.ok(p.ok && p.gap === gap && p.text.includes(`your #1 gap: ${gapName(gap)}.`) && p.text.includes(GAP_STEPS[gap]), gap);
    const five = previewEmail({ step: 'F5', gap });
    assert.ok(five.ok && five.text.includes(`The quiz named your #1 gap: ${gapName(gap)}.`), gap);
  }
  const plain = previewEmail({ step: 'F4' });
  assert.ok(plain.ok && plain.gap === 'gap-vision');
  const other = previewEmail({ step: 'F1', gap: 'gap-hiring' });
  assert.ok(other.ok && other.gap === null);
  // Anything else is refused with a plain sentence.
  for (const step of [null, '', 'F0', 'F13', 'f1-ebook-day3', 'day1-welcome', '1']) assert.deepEqual(previewEmail({ step }), { ok: false, error: 'Pick an email with ?step=F1 up to ?step=F12.' }, String(step));
  const bad = previewEmail({ step: 'F4', gap: 'gap-nope' });
  assert.ok(!bad.ok && /Unknown quiz gap/.test(bad.error) && bad.error.includes('gap-vision'));
  // The route: behind the hub login, and it never sends or touches the database.
  const route = read('../src/app/api/hub/followup-emails/route.ts');
  assert.match(route, /export async function GET\(request: Request\) \{\n  const denied = await requireHubSession\(\);\n  if \(denied\) return denied;/);
  assert.doesNotMatch(route, /sendEmail|runFollowupEmails|getServiceSupabase|unsubscribeToken|export async function (POST|PUT|PATCH|DELETE)/);
});

//------------------------------------------------------------------------------
// The live wrapper (read as text: it needs the real database, so node --test cannot load it)
//------------------------------------------------------------------------------
test('the live wrapper: both settings come from the environment as they are, and the unsubscribe headers are honest', () => {
  const live = read('../src/lib/followup-send-live.ts');
  assert.ok(live.includes('switchValue: process.env.BL_FOLLOWUP_EMAILS,'));
  assert.ok(live.includes('mailingAddress: process.env.BL_MAILING_ADDRESS,'));
  assert.ok(live.includes('replyTo: process.env.HUB_REPLY_TO_EMAIL ?? BRETT_EMAIL,'));
  assert.ok(live.includes('consent: emailConsentState,'));
  assert.ok(live.includes("import { sendEmail } from './messaging/resend';"));
  assert.ok(live.includes('unsubscribeToken(personId)'));
  // No postal address is written in code anywhere in the follow-up emails.
  for (const file of ['followup-send-live.ts', 'followup-send.ts', 'followup-emails.ts']) {
    assert.doesNotMatch(read(`../src/lib/${file}`), /\b(PO Box|P\.O\.|Suite|Street|Ave(nue)?|UT \d{5}|\d{5}-\d{4})\b/i, file);
  }
  // A failed consent lookup throws instead of reading as "no".
  const consent = read('../src/lib/messaging/consent.ts');
  assert.match(consent, /export async function emailConsentState[\s\S]*?if \(error\) throw new Error\(`contact_consent read failed/);
  // The Resend helper adds List-Unsubscribe and the one-click header, and /api/unsubscribe really takes that POST.
  const resend = read('../src/lib/messaging/resend.ts');
  assert.ok(resend.includes('headers["List-Unsubscribe"] = `<${args.unsubscribeUrl}>`;'));
  assert.ok(resend.includes('headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";'));
  assert.ok(read('../src/app/api/unsubscribe/route.ts').includes('export const POST = (r: Request) => handle(r, false);'));
});
