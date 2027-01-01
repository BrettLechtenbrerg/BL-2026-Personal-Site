// Unit tests for src/lib/bl-reports.ts:  node --test --experimental-strip-types scripts/bl-reports-unit-test.ts
// 2027: Mon 11 Jan, Tue 12 Jan, Sat 16 Jan, Sun 17 Jan, Mon 18 Jan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BL_REPORT_TO, buildDailyEmail, buildWeeklyEmail, computeDaily, computeWeekly, dailyReportDay, isMonday, plural, runReports, scrub,
  type ReportInput, type ReportPayment, type RunDeps,
} from '../src/lib/bl-reports.ts';
import { LATE_START_NOTE, type FollowupRow } from '../src/lib/followups.ts';
import type { UpgradeRow } from '../src/lib/upgrades.ts';

const SITE = 'https://www.brettlechtenberg.com';
const fu = (o: Partial<FollowupRow>): FollowupRow => ({
  id: Math.random().toString(36), email: 'ana@example.com', first_name: 'Ana', last_name: 'Lopez', business: null, person_id: null,
  form_id: 'ebook', detail: null, lead_on: '2027-01-11', step_key: 'day1-welcome', channel: 'personal', due_on: '2027-01-12',
  status: 'pending', outcome: null, done_on: null, done_by: null, done_at: null, note: null, error: null, attempts: 0, history: [],
  created_at: '', updated_at: '', ...o,
});
const pay = (o: Partial<ReportPayment>): ReportPayment => ({ paid_on: '2027-01-12', amount_cents: 4900, line_key: 'individual_coaching', item: 'Coaching session', payer: 'Ana', payer_email: 'ana@example.com', voided_at: null, source: 'stripe', ...o });
const input = (o: Partial<ReportInput>): ReportInput => ({ followups: [], payments: [], upgrades: [], names: new Map(), ...o });
const upgrade = (o: Partial<UpgradeRow>): UpgradeRow => ({
  id: 'u', email: 'ana@example.com', name: 'Ana Lopez', person_id: null, offer: 'masters_edge', ready_reason: null, override_note: null, missing_at_start: null,
  recorded_after: false, invited_on: '2027-01-11', invited_by: 'Brett', call_on: null, call_set_by: null, call_held_on: null, call_held_by: null,
  proposal_on: null, proposal_by: null, proposal_cents: null, result: null, result_on: null, result_by: null, result_cents: null, notes: null,
  history: [], cancelled_at: null, cancelled_by: null, cancel_reason: null, created_at: '', updated_at: '', ...o,
});
// An email address or a phone number in any common form.
const ADDRESS = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;

test('reports go to Brett only unless BL_REPORT_TO says otherwise', () => {
  assert.equal(DEFAULT_BL_REPORT_TO, 'brett@brettlechtenberg.com');
});

test('which report: daily Tue–Sat about the day before; weekly on Mondays', () => {
  assert.equal(dailyReportDay('2027-01-12'), '2027-01-11'); // Tue → Mon
  assert.equal(dailyReportDay('2027-01-16'), '2027-01-15'); // Sat → Fri
  assert.equal(dailyReportDay('2027-01-17'), null); // Sun
  assert.equal(dailyReportDay('2027-01-18'), null); // Mon
  assert.ok(isMonday('2027-01-18'));
  assert.ok(!isMonday('2027-01-12'));
});

test('daily maths: new leads, touches done/not done, calls, payments', () => {
  const d = computeDaily(input({
    followups: [
      fu({ email: 'new@example.com', first_name: 'Neo', lead_on: '2027-01-12', due_on: '2027-01-13', form_id: 'team-quiz' }),
      fu({ status: 'done', done_on: '2027-01-12', done_by: 'Brett', outcome: 'booked_call' }),
      fu({ email: 'bo@example.com', first_name: 'Bo', due_on: '2027-01-12' }),
      fu({ email: 'cy@example.com', first_name: 'Cy', due_on: '2027-01-07', lead_on: '2027-01-06' }),
      fu({ email: 'old@example.com', status: 'skipped', done_on: '2027-01-12', done_by: 'System', note: LATE_START_NOTE }),
      fu({ email: 'dee@example.com', first_name: 'Dee', status: 'skipped', done_on: '2027-01-12', done_by: 'Brett' }),
    ],
    payments: [pay({}), pay({ payer_email: null, amount_cents: 10000 }), pay({ line_key: 'not_counted', amount_cents: 99999 }), pay({ voided_at: 'x' }), pay({ paid_on: '2027-01-11' })],
  }), '2027-01-12');
  assert.deepEqual(d.newLeads, [{ name: 'Neo Lopez', what: 'Rockstar Team quiz' }]);
  assert.deepEqual(d.touchesDone.map((l) => [l.name, l.what, l.by]), [['Ana Lopez', 'Personal welcome: Booked a call', 'Brett'], ['Dee Lopez', 'Personal welcome (skipped)', 'Brett']]);
  assert.deepEqual(d.dueNotDone.map((l) => l.name), ['Bo Lopez']);
  assert.equal(d.olderOverdue, 1);
  assert.equal(d.callsBooked.length, 1);
  assert.deepEqual([d.payments.count, d.payments.totalCents, d.payments.unlinked], [2, 14900, 1]);
  assert.deepEqual(d.payments.linked, [{ name: 'Ana Lopez', what: 'Coaching session' }]);
});

test('daily email: subject counts, BL wording, and nothing TSAI had that BL does not', () => {
  const d = computeDaily(input({ followups: [fu({ email: 'bo@example.com', first_name: 'Bo', due_on: '2027-01-12' })], payments: [pay({})] }), '2027-01-12');
  const m = buildDailyEmail(d, SITE);
  assert.equal(m.subject, 'BL daily: Tue, Jan 12 · 0 new leads · 1 touch to do');
  assert.match(m.text, /^Good morning Brett\. Here is Tuesday, January 12 on brettlechtenberg\.com\./);
  assert.match(m.text, /DUE AND NOT DONE \(1\)\n- Bo Lopez: Personal welcome \(Tue, Jan 12\)/);
  assert.match(m.text, /PAYMENTS \(1, \$49\)\n- Ana: Coaching session/); // no follow-up row: the name on the payment
  assert.match(m.html, /https:\/\/www\.brettlechtenberg\.com\/hub\/follow-ups/);
  assert.doesNotMatch(m.text + m.html, /Lab|GoHighLevel|GHL|recurring|Manny|TSAI|Total Success|FOLLOWUPS|emails? (sent|waiting)|—/i);
  const quiet = buildDailyEmail(computeDaily(input({}), '2027-01-12'), SITE);
  assert.equal(quiet.subject, 'BL daily: Tue, Jan 12 · 0 new leads · all touches done');
});

test('privacy: no email address and no phone number in either report, whatever the records hold', () => {
  const data = input({
    followups: [
      // No name on file: the report shows the part before the @, never the address.
      fu({ email: 'dana.reyes@acme.com', first_name: null, last_name: null, lead_on: '2027-01-12', due_on: '2027-01-12', form_id: 'book-brett', step_key: 'speaking-day1-reply' }),
      fu({ email: 'sam@lee.co', first_name: 'Sam', last_name: '(801) 555-0143', status: 'done', done_on: '2027-01-12', done_by: 'Brett', outcome: 'booked_call', note: 'his cell is 801-555-0143' }),
      fu({ email: 'pat@kim.org', first_name: 'pat@kim.org', last_name: null, due_on: '2027-01-08', lead_on: '2027-01-07' }),
      fu({ email: 'lou@park.io', first_name: 'Lou', last_name: 'Park', due_on: '2027-01-19', lead_on: '2027-01-12', step_key: 'day14-checkin' }),
    ],
    payments: [
      pay({ payer_email: 'nofollowup@buyer.com', payer: 'buyer@buyer.com', item: 'Invoice for jo@buyer.com, call +1 801.555.0199' }),
      pay({ payer_email: 'known@buyer.com', item: 'Retainer 8015550111' }),
      pay({ paid_on: '2027-01-13', payer_email: 'dana.reyes@acme.com' }),
    ],
    upgrades: [
      upgrade({ email: 'noname@client.com', name: null, call_on: '2027-01-20', call_set_by: 'Brett', history: [{ step: 'invited', on: '2027-01-12', by: 'Brett', at: '' }, { step: 'call_set', on: '2027-01-12', by: 'Brett', at: '' }] }),
      upgrade({ id: 'u2', email: 'signed@client.com', name: 'signed@client.com', result: 'signed', result_on: '2027-01-14', result_by: 'Brett', history: [{ step: 'result', on: '2027-01-14', by: 'Brett', at: '' }] }),
    ],
    names: new Map([['known@buyer.com', 'Kay Known']]),
  });
  const daily = buildDailyEmail(computeDaily(data, '2027-01-12'), SITE);
  const weekly = buildWeeklyEmail(computeWeekly(data, '2027-01-18'), SITE);
  for (const m of [daily, weekly]) {
    const all = `${m.subject}\n${m.text}\n${m.html}`;
    assert.doesNotMatch(all, ADDRESS);
    assert.doesNotMatch(all, /@/);
    assert.doesNotMatch(all, PHONE);
    assert.doesNotMatch(all, /555/);
  }
  // The people are still there, by name.
  assert.match(daily.text, /dana\.reyes: Speaking inquiry/);
  assert.match(daily.text, /dana\.reyes: Personal reply to the speaking request/);
  assert.match(daily.text, /Kay Known: Retainer \[phone\]/);
  assert.match(daily.text, /\[email\]: Invoice for \[email\], call \[phone\]/);
  assert.match(daily.text, /noname: Upgrade call set for 2027-01-20/);
  assert.match(weekly.text, /Signed: \[email\]: The Master's Edge Program/);
  assert.match(weekly.text, /Lou Park: Personal check-in \(Tue, Jan 19\)/);
});

test('scrub leaves names, dates and money alone', () => {
  for (const s of ['Ana Lopez: Personal welcome (Tue, Jan 12), Brett', 'Upgrade call set for 2027-01-20', '3 payments, $1,234,567.50', 'Acme 2027 retreat, 250 people', 'Order 12345678']) assert.equal(scrub(s), s);
  assert.equal(scrub('write to Dana.Reyes+x@acme.co.uk today'), 'write to [email] today');
  for (const p of ['801-555-0143', '(801) 555-0143', '801.555.0143', '8015550143', '+1 801 555 0143', '1-801-555-0143']) assert.equal(scrub(`call ${p} now`), 'call [phone] now', p);
});

test('weekly maths + email: leads by source, done, this week, overdue, upgrades, payments', () => {
  const up = upgrade({
    call_on: '2027-01-19', call_set_by: 'Brett',
    history: [{ step: 'invited', on: '2027-01-11', by: 'Brett', at: '' }, { step: 'call_set', on: '2027-01-13', by: 'Brett', at: '' }],
  });
  const w = computeWeekly(input({
    followups: [
      fu({ status: 'done', done_on: '2027-01-12', done_by: 'Brett' }),
      fu({ email: 'bo@example.com', first_name: 'Bo', lead_on: '2027-01-12', form_id: 'book-brett', step_key: 'speaking-day1-reply', due_on: '2027-01-13' }),
      fu({ email: 'bo@example.com', first_name: 'Bo', lead_on: '2027-01-12', form_id: 'book-brett', step_key: 'speaking-day7-checkin', due_on: '2027-01-19' }),
      fu({ email: 'cy@example.com', first_name: 'Cy', lead_on: '2027-01-14', due_on: '2027-01-20' }),
      fu({ email: 'old@example.com', first_name: 'Old', lead_on: '2027-01-04', status: 'done', done_on: '2027-01-05', done_by: 'Brett' }),
    ],
    payments: [pay({ paid_on: '2027-01-13' }), pay({ paid_on: '2027-01-18' }), pay({ paid_on: '2027-01-14', line_key: 'not_counted' })],
    upgrades: [up],
  }), '2027-01-18');
  assert.equal(w.newLeads, 3);
  assert.deepEqual(w.bySource, [{ source: 'Free eBook', count: 2 }, { source: 'Speaking inquiry', count: 1 }]);
  assert.deepEqual(w.done.map((l) => [l.name, l.what, l.on]), [
    ['Ana Lopez', "Upgrade (The Master's Edge Program): invited", '2027-01-11'],
    ['Ana Lopez', 'Personal welcome', '2027-01-12'],
    ['Ana Lopez', "Upgrade (The Master's Edge Program): call set", '2027-01-13'],
  ]);
  assert.deepEqual(w.dueThisWeek.map((l) => [l.name, l.what]), [['Bo Lopez', 'Check-in'], ['Cy Lopez', 'Personal welcome']]);
  assert.deepEqual(w.overdue, [{ name: 'Bo Lopez', count: 1, oldest: '2027-01-13' }]);
  assert.equal(w.upgrades.open.length, 1);
  assert.equal(w.callsBooked.length, 1);
  assert.deepEqual(w.sales, { count: 1, totalCents: 4900 });
  const m = buildWeeklyEmail(w, SITE);
  assert.equal(m.subject, 'BL weekly: 3 new leads last week · 2 touches this week · 1 overdue');
  assert.match(m.text, /^Good morning Brett\. Last week \(Mon, Jan 11 to Sun, Jan 17\) and this week on brettlechtenberg\.com\./);
  assert.match(m.text, /PAYMENTS LAST WEEK\n- 1 payment, \$49/);
  assert.match(m.text, /Ana Lopez: The Master's Edge Program: Call set for 2027-01-19/);
  assert.match(m.html, /\/hub\/upgrades/);
  assert.doesNotMatch(m.text + m.html, /Lab|GoHighLevel|GHL|recurring|Manny|TSAI|Total Success|FOLLOWUPS|emails? sent|—|@/i);
});

function runDeps(over: Partial<RunDeps> = {}) {
  const claimed: string[] = []; const sent: string[] = []; const released: string[] = [];
  const d: RunDeps = {
    enabled: true,
    claim: async (k, date) => { const key = `${k}:${date}`; if (claimed.includes(key)) return false; claimed.push(key); return true; },
    release: async (k, date) => { released.push(`${k}:${date}`); },
    buildDaily: async (date) => ({ subject: `daily ${date}`, text: '', html: '' }),
    buildWeekly: async (m) => ({ subject: `weekly ${m}`, text: '', html: '' }),
    send: async (m) => { sent.push(m.subject); return { ok: true }; },
    ...over,
  };
  return { d, claimed, sent, released };
}

test('run: off switch sends nothing; Monday = weekly only; never twice; a failed send is released', async () => {
  const off = runDeps({ enabled: false });
  assert.match((await runReports('2027-01-12', off.d)).daily, /off \(BL_REPORTS is not "on"\)/);
  assert.deepEqual([off.sent, off.claimed], [[], []]);
  const mon = runDeps();
  const r = await runReports('2027-01-18', mon.d);
  assert.equal(r.daily, 'not due');
  assert.deepEqual(mon.sent, ['weekly 2027-01-18']);
  const sun = runDeps();
  assert.deepEqual(await runReports('2027-01-17', sun.d), { daily: 'not due', weekly: 'not due' });
  const tue = runDeps();
  await runReports('2027-01-12', tue.d);
  assert.match((await runReports('2027-01-12', tue.d)).daily, /already sent/);
  assert.deepEqual(tue.sent, ['daily 2027-01-11']);
  const fail = runDeps({ send: async () => ({ ok: false, error: 'resend 500' }) });
  assert.match((await runReports('2027-01-13', fail.d)).daily, /send failed/);
  assert.deepEqual(fail.released, ['daily:2027-01-12']);
  const broken = runDeps({ buildDaily: async () => { throw new Error('tables missing'); } });
  assert.equal((await runReports('2027-01-13', broken.d)).daily, 'error: tables missing');
  assert.deepEqual(broken.released, ['daily:2027-01-12']);
});

test('plurals: touch → touches, lead → leads', () => {
  assert.equal(plural(0, 'touch'), '0 touches');
  assert.equal(plural(1, 'touch'), '1 touch');
  assert.equal(plural(2, 'new lead'), '2 new leads');
  assert.equal(plural(3, 'older touch'), '3 older touches');
});
