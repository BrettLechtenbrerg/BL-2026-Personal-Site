// Unit tests for the Follow-Up List (src/lib/followups.ts, followups-store.ts, followups-sweep.ts):
//   node --test --experimental-strip-types scripts/followups-unit-test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FOLLOWUPS_START, FRESH_START, LATE_START_NOTE, STEPS, STOPPABLE, addDays, buildSchedule, clickPatch, formFromCardName, groupList, isStartSkip,
  sourceWords, stepsFor, stopPatch, touchText, type FollowupRow, type StepKey,
} from '../src/lib/followups.ts';
import { insertSchedule, scheduleLead } from '../src/lib/followups-store.ts';
import { sweepTwenty } from '../src/lib/followups-sweep.ts';
import { LEAD_FORMS } from '../src/content/lead-forms.ts';

const NOW = '2027-01-12T20:00:00.000Z';
const BOOKING = 'https://calendar.example/talk';
// The automatic emails on the same schedule have their own tests (scripts/followup-emails-unit-test.ts).
const personal = <T extends { channel?: unknown }>(rows: T[]) => rows.filter((r) => r.channel === 'personal');

test('the schedule table: which touches each form gets, on which day, under which name', () => {
  const table = (formId: string, event?: string) => stepsFor(formId, event).map((k) => [STEPS[k].day, STEPS[k].title, STEPS[k].channel]);
  assert.deepEqual(table('book-brett'), [[1, 'Personal reply to the speaking request', 'personal'], [7, 'Check-in', 'personal']]);
  assert.deepEqual(table('masters-edge-apply'), [[1, 'Personal reply to the application', 'personal'], [7, 'Check-in', 'personal'], [14, 'Check-in', 'personal']]);
  assert.deepEqual(table('ebook'), [[1, 'Personal welcome', 'personal'], [14, 'Personal check-in', 'personal']]);
  assert.deepEqual(table('team-quiz'), table('ebook'));
  assert.deepEqual(table('workbook', 'completed'), [[1, 'Congratulate them on finishing the workbook', 'personal']]);
  assert.deepEqual(table('workbook', 'started'), [[14, 'Personal check-in', 'personal']]);
  assert.deepEqual(table('workbook'), table('workbook', 'started'));
});

test('the personal touches are their own list: none of them sends an email', () => {
  for (const [formId, event] of [['book-brett'], ['masters-edge-apply'], ['ebook'], ['team-quiz'], ['workbook', 'started'], ['workbook', 'completed'], ['other']]) {
    assert.ok(stepsFor(formId, event).every((k) => STEPS[k].channel === 'personal'), formId);
  }
});

test('one schedule per person per step: another form only adds the steps they do not have yet', () => {
  assert.deepEqual(stepsFor('team-quiz'), stepsFor('ebook'));
  assert.ok(stepsFor('workbook', 'started').every((k) => stepsFor('ebook').includes(k)));
  const others = new Set<StepKey>([...stepsFor('ebook'), ...stepsFor('workbook', 'completed')]);
  for (const k of [...stepsFor('book-brett'), ...stepsFor('masters-edge-apply')]) assert.ok(!others.has(k), k);
  assert.ok(stepsFor('book-brett').every((k) => !stepsFor('masters-edge-apply').includes(k)));
});

test('a new lead: every row pending, due on its day, email lower-cased', () => {
  const rows = buildSchedule({ email: ' Dana@Acme.com ', firstName: 'Dana', lastName: 'Reyes', business: 'Acme Corp', personId: 'p1', formId: 'book-brett', leadOn: '2027-01-04' }, '2027-01-04', NOW);
  assert.deepEqual(personal(rows).map((r) => [r.step_key, r.channel, r.due_on, r.status]), [
    ['speaking-day1-reply', 'personal', '2027-01-05', 'pending'],
    ['speaking-day7-checkin', 'personal', '2027-01-11', 'pending'],
  ]);
  assert.ok(rows.every((r) => r.email === 'dana@acme.com' && r.business === 'Acme Corp' && r.person_id === 'p1' && r.history.length === 0));
  const apply = buildSchedule({ email: 'sam@lee.co', formId: 'masters-edge-apply', leadOn: '2027-01-04' }, '2027-01-04', NOW);
  assert.deepEqual(personal(apply).map((r) => r.due_on), ['2027-01-05', '2027-01-11', '2027-01-18']);
  const done = buildSchedule({ email: 'lou@park.io', formId: 'workbook', event: 'completed', detail: 'Workbook: completed', leadOn: '2027-01-04' }, '2027-01-04', NOW);
  assert.deepEqual(personal(done).map((r) => [r.step_key, r.due_on, r.detail]), [['workbook-day1-congrats', '2027-01-05', 'Workbook: completed']]);
});

test('the start date is 1 Jan 2027: earlier leads get nothing; a bad address gets nothing', () => {
  assert.equal(FOLLOWUPS_START, '2027-01-01');
  assert.equal(FRESH_START, '2027-01-01');
  assert.equal(buildSchedule({ email: 'a@b.co', formId: 'ebook', leadOn: '2026-12-31' }, '2027-01-01').length, 0);
  assert.equal(personal(buildSchedule({ email: 'a@b.co', formId: 'ebook', leadOn: '2027-01-01' }, '2027-01-01')).length, 2);
  assert.equal(buildSchedule({ email: 'nobody', formId: 'ebook', leadOn: '2027-01-10' }, '2027-01-10').length, 0);
});

test('a lead found late: no pile of stale work, only the latest past touch stays', () => {
  const rows = buildSchedule({ email: 'b@b.co', formId: 'masters-edge-apply', leadOn: '2027-01-02' }, '2027-01-20', NOW);
  assert.deepEqual(Object.fromEntries(personal(rows).map((r) => [r.step_key, r.status])), { 'apply-day1-reply': 'skipped', 'apply-day7-checkin': 'skipped', 'apply-day14-checkin': 'pending' });
  const skipped = rows.find((r) => r.step_key === 'apply-day1-reply')!;
  assert.equal(skipped.note, LATE_START_NOTE);
  assert.deepEqual(skipped.history, [{ action: 'skipped', on: '2027-01-20', by: 'System', at: NOW }]);
  assert.ok(isStartSkip(skipped) && !isStartSkip({ note: 'called, left a message' }) && !isStartSkip({ note: null }));
  // 2 days late is still fine
  const fresh = buildSchedule({ email: 'c@b.co', formId: 'ebook', leadOn: '2027-01-10' }, '2027-01-13', NOW);
  assert.deepEqual(personal(fresh).map((r) => r.status), ['pending', 'pending']);
});

test('Twenty card names → form, for all five BL forms', () => {
  for (const [id, form] of Object.entries(LEAD_FORMS)) assert.equal(formFromCardName(`BL · ${form.label} · Ana Lopez`), id);
  assert.equal(formFromCardName('BL · Speaking inquiry · Dana Reyes'), 'book-brett');
  assert.equal(formFromCardName("BL · Master's Edge application · Sam Lee"), 'masters-edge-apply');
  assert.equal(formFromCardName('BL · Something new · Ana'), 'other');
  assert.equal(formFromCardName('TSAI · Contact form · Ana'), null);
  assert.equal(formFromCardName('BL · Ana'), null);
  assert.deepEqual(stepsFor('other'), ['day1-welcome', 'day14-checkin']);
  assert.equal(sourceWords('book-brett').label, 'Speaking inquiry');
  assert.equal(sourceWords('other').label, 'Website');
});

const row = (o: Partial<FollowupRow>): FollowupRow => ({
  id: o.id ?? 'r1', email: 'ana@example.com', first_name: 'Ana', last_name: 'Lopez', business: null, person_id: null,
  form_id: 'ebook', detail: null, lead_on: '2027-01-11', step_key: 'day1-welcome',
  channel: 'personal', due_on: '2027-01-12', status: 'pending', outcome: null, done_on: null, done_by: null, done_at: null,
  note: null, error: null, attempts: 0, history: [], created_at: NOW, updated_at: NOW, ...o,
});

test('the list: overdue, today, next 7 days, recently closed', () => {
  const g = groupList([
    row({ id: 'a', due_on: '2027-01-08' }),
    row({ id: 'b', due_on: '2027-01-12' }),
    row({ id: 'c', due_on: '2027-01-18', step_key: 'day14-checkin' }),
    row({ id: 'f', status: 'done', done_on: '2027-01-11', done_at: NOW }),
    row({ id: 's', status: 'stopped', done_on: '2027-01-12', done_at: '2027-01-12T21:00:00.000Z' }),
    row({ id: 'g', status: 'skipped', done_on: '2027-01-12', note: LATE_START_NOTE }),
    row({ id: 'o', status: 'done', done_on: '2027-01-02', done_at: NOW }),
    row({ id: 'h', due_on: '2027-02-28' }),
  ], '2027-01-12');
  assert.deepEqual(g.overdue.map((r) => r.id), ['a']);
  assert.deepEqual(g.today.map((r) => r.id), ['b']);
  assert.deepEqual(g.upcoming.map((r) => r.id), ['c']);
  assert.deepEqual(g.recent.map((r) => r.id), ['s', 'f']);
});

test('the list keeps automatic emails apart: never among the personal touches, in their own waiting and recent groups', () => {
  const mail = (o: Partial<FollowupRow>) => row({ channel: 'email', step_key: 'f1-ebook-day3', ...o });
  const g = groupList([
    row({ id: 'touch-soon', due_on: '2027-01-15', step_key: 'day14-checkin' }),
    row({ id: 'touch-done', status: 'done', done_on: '2027-01-11', done_at: NOW }),
    mail({ id: 'm-soon', due_on: '2027-01-14' }),
    mail({ id: 'm-today', due_on: '2027-01-12' }),
    mail({ id: 'm-waiting', due_on: '2027-01-10' }), // due already, not sent (the switch is off)
    mail({ id: 'm-failed', due_on: '2027-01-11', status: 'failed', attempts: 1, error: 'boom' }),
    mail({ id: 'm-far', due_on: '2027-01-30' }),
    mail({ id: 'm-sent', status: 'sent', done_on: '2027-01-11', done_by: 'System', done_at: '2027-01-11T14:30:00.000Z' }),
    mail({ id: 'm-skipped', status: 'skipped', done_on: '2027-01-12', done_by: 'System', done_at: '2027-01-12T14:30:00.000Z', note: 'Unsubscribed' }),
    mail({ id: 'm-stopped', status: 'stopped', done_on: '2027-01-12', done_by: 'Brett', done_at: '2027-01-12T18:00:00.000Z' }),
    mail({ id: 'm-old', status: 'sent', done_on: '2027-01-02', done_at: '2027-01-02T14:30:00.000Z' }),
    mail({ id: 'm-start-skip', status: 'skipped', done_on: '2027-01-12', note: LATE_START_NOTE }),
  ], '2027-01-12');
  assert.deepEqual([g.overdue, g.today].map((x) => x.length), [0, 0]);
  assert.deepEqual(g.upcoming.map((r) => r.id), ['touch-soon']);
  assert.deepEqual(g.recent.map((r) => r.id), ['touch-done']);
  assert.deepEqual(g.emailsWaiting.map((r) => r.id), ['m-waiting', 'm-failed', 'm-today', 'm-soon']);
  assert.deepEqual(g.emailsRecent.map((r) => r.id), ['m-stopped', 'm-skipped', 'm-sent']);
  for (const list of [g.overdue, g.today, g.upcoming, g.recent]) assert.ok(list.every((r) => r.channel === 'personal'));
});

test('"Stop all follow-ups" closes the person\'s waiting automatic emails with the personal touches', () => {
  assert.deepEqual(STOPPABLE, ['pending', 'failed']);
  const rows = [
    row({ id: 'touch', status: 'pending' }),
    row({ id: 'mail', channel: 'email', step_key: 'f1-ebook-day3', status: 'pending' }),
    row({ id: 'mail-failed', channel: 'email', step_key: 'f2-ebook-day10', status: 'failed', attempts: 1, history: [{ action: 'failed', on: '2027-01-11', by: 'System', at: NOW }] }),
    row({ id: 'mail-sent', channel: 'email', step_key: 'f3-ebook-day21', status: 'sent' }),
    row({ id: 'mail-sending', channel: 'email', step_key: 'f4-quiz-day3', status: 'sending' }),
  ];
  // What the route does: every row of the person in a stoppable status, no matter the channel.
  const stopped = rows.filter((r) => STOPPABLE.includes(r.status)).map((r) => ({ ...r, ...stopPatch(r, 'Brett', '2027-01-12', NOW, 'Follow-ups stopped by Brett') } as FollowupRow));
  assert.deepEqual(stopped.map((r) => [r.id, r.status, r.done_by, r.done_on, r.note]), [
    ['touch', 'stopped', 'Brett', '2027-01-12', 'Follow-ups stopped by Brett'],
    ['mail', 'stopped', 'Brett', '2027-01-12', 'Follow-ups stopped by Brett'],
    ['mail-failed', 'stopped', 'Brett', '2027-01-12', 'Follow-ups stopped by Brett'],
  ]);
  assert.deepEqual(stopped[2].history.map((h) => h.action), ['failed', 'stopped']);
  // A stopped email can be put back by hand, like a stopped touch.
  const undo = clickPatch(stopped[1], 'undo', 'Brett', '2027-01-13', NOW);
  assert.ok(undo.ok && undo.patch.status === 'pending');
  // The route asks for the person's rows by status only: nothing in it narrows "stop" to one channel.
  const route = readFileSync(new URL('../src/app/api/hub/followups/route.ts', import.meta.url), 'utf8');
  assert.equal(route.split(".in('status', STOPPABLE)").length - 1, 2);
  assert.equal(route.split('stopPatch(').length - 1, 2);
  assert.doesNotMatch(route, /\.eq\('channel'/);
});

test('Done / Skip / Undo stamp the date and the name, and keep the history', () => {
  const done = clickPatch(row({}), 'done', 'Brett', '2027-01-12', NOW, { outcome: 'booked_call', note: 'Call Tue' });
  assert.ok(done.ok);
  if (done.ok) {
    assert.equal(done.patch.status, 'done');
    assert.equal(done.patch.done_by, 'Brett');
    assert.equal(done.patch.done_on, '2027-01-12');
    assert.equal(done.patch.outcome, 'booked_call');
    assert.deepEqual(done.patch.history, [{ action: 'done', on: '2027-01-12', by: 'Brett', at: NOW, outcome: 'booked_call', note: 'Call Tue' }]);
  }
  assert.equal(clickPatch(row({ status: 'done' }), 'done', 'Brett', '2027-01-12', NOW).ok, false);
  // The model still holds email steps for a later stage: they can be skipped, never marked done by hand or unsent.
  assert.equal(clickPatch(row({ channel: 'email' }), 'done', 'Brett', '2027-01-12', NOW).ok, false);
  assert.equal(clickPatch(row({ status: 'sent', channel: 'email' }), 'undo', 'Brett', '2027-01-12', NOW).ok, false);
  const skip = clickPatch(row({}), 'skip', 'Brett', '2027-01-12', NOW);
  assert.ok(skip.ok && skip.patch.status === 'skipped' && skip.patch.done_by === 'Brett');
  const undo = clickPatch(row({ status: 'done', history: [{ action: 'done', on: '2027-01-12', by: 'Brett', at: NOW }] }), 'undo', 'Brett', '2027-01-13', NOW);
  assert.ok(undo.ok && undo.patch.status === 'pending' && (undo.patch.history as unknown[]).length === 2 && undo.patch.done_by === null && undo.patch.outcome === null);
  assert.ok(clickPatch(row({ status: 'stopped' }), 'undo', 'Brett', '2027-01-13', NOW).ok);
  assert.equal(clickPatch(row({}), 'undo', 'Brett', '2027-01-12', NOW).ok, false);
});

test('addDays crosses months and years', () => {
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(addDays('2026-12-25', 14), '2027-01-08');
});

test('Text button messages: Brett\'s voice, signed Brett, the booking link handed in, no em dash', () => {
  assert.equal(touchText('day1-welcome', 'Sam', 'ebook', BOOKING),
    "Hi Sam, it's Brett Lechtenberg. I saw you downloaded my free book, How to Build a Rockstar Team. Thank you! What are you working on right now?\n\nBrett");
  assert.match(touchText('day1-welcome', 'Sam', 'team-quiz', BOOKING), /took my Rockstar Team quiz/);
  assert.match(touchText('day1-welcome', '', 'ebook', BOOKING), /^Hi there, it's Brett/);
  assert.match(touchText('speaking-day1-reply', 'Dana', 'book-brett', BOOKING), /Thank you for asking about having me speak at your event/);
  assert.match(touchText('apply-day1-reply', 'Sam', 'masters-edge-apply', BOOKING), /Thank you for applying to The Master's Edge Program/);
  assert.match(touchText('workbook-day1-congrats', 'Lou', 'workbook', BOOKING), /Congratulations on finishing The Master's Edge workbook/);
  assert.match(touchText('day14-checkin', 'Lou', 'workbook', BOOKING), /How is the workbook going\?/);
  assert.match(touchText('day14-checkin', 'Sam', 'ebook', BOOKING), /How are things going with your team\?/);
  const withLink: StepKey[] = ['speaking-day1-reply', 'speaking-day7-checkin', 'apply-day1-reply', 'apply-day7-checkin', 'apply-day14-checkin', 'day14-checkin'];
  for (const step of Object.keys(STEPS) as StepKey[]) {
    const t = touchText(step, 'Sam', 'ebook', BOOKING);
    assert.match(t, /^Hi Sam, it's Brett/, step);
    assert.match(t, /\n\nBrett$/, step);
    assert.doesNotMatch(t, /—|–|undefined|Total Success/, step);
    assert.equal(t.includes(BOOKING), withLink.includes(step), step);
    assert.ok(t.length < 320, step);
  }
});

//------------------------------------------------------------------------------
// Saving the schedule (stand-in for Supabase's REST API)
//------------------------------------------------------------------------------
const standInDb = (status: number, body: unknown = null) => {
  const calls: { url: string; headers: Record<string, string>; rows: Record<string, unknown>[] }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const rows = JSON.parse(String(init?.body));
    calls.push({ url: String(url), headers: init?.headers as Record<string, string>, rows });
    return new Response(JSON.stringify(body ?? rows), { status });
  }) as unknown as typeof fetch;
  return { calls, deps: { fetch: f, supabaseUrl: 'https://db.example', supabaseKey: 'service-key' } };
};

test('saving: one POST to bl_followups that never overwrites a touch the person already has', async () => {
  const db = standInDb(201);
  const r = await scheduleLead({ email: 'Dana@Acme.com', firstName: 'Dana', formId: 'book-brett', leadOn: '2027-01-04' }, db.deps);
  assert.deepEqual(r, { ok: true, added: 4 });
  assert.equal(db.calls.length, 1);
  assert.equal(db.calls[0].url, 'https://db.example/rest/v1/bl_followups?on_conflict=email,step_key');
  assert.match(db.calls[0].headers.Prefer, /resolution=ignore-duplicates/);
  assert.deepEqual(personal(db.calls[0].rows).map((x) => [x.email, x.step_key]), [['dana@acme.com', 'speaking-day1-reply'], ['dana@acme.com', 'speaking-day7-checkin']]);
  // The two automatic emails for a speaking inquiry go in with the same POST.
  assert.deepEqual(db.calls[0].rows.filter((x) => x.channel === 'email').map((x) => [x.email, x.step_key]), [['dana@acme.com', 'f6-speaking-day4'], ['dana@acme.com', 'f7-speaking-day12']]);
  // Someone who already has every step: the database returns nothing new.
  assert.deepEqual(await scheduleLead({ email: 'dana@acme.com', formId: 'book-brett', leadOn: '2027-01-04' }, standInDb(201, []).deps), { ok: true, added: 0 });
  // Nothing to add (before the start date): the database is not called at all.
  const none = standInDb(201);
  assert.deepEqual(await scheduleLead({ email: 'old@acme.com', formId: 'ebook', leadOn: '2026-12-01' }, none.deps), { ok: true, added: 0 });
  assert.equal(none.calls.length, 0);
});

test('saving never throws: table not there yet, database error, settings missing', async () => {
  const lead = { email: 'dana@acme.com', formId: 'book-brett', leadOn: '2027-01-04' };
  const missing = await scheduleLead(lead, standInDb(404, { code: 'PGRST205', message: "Could not find the table 'public.bl_followups' in the schema cache" }).deps);
  assert.deepEqual(missing, { ok: false, added: 0, error: 'not set up yet', notSetUp: true });
  const down = await scheduleLead(lead, standInDb(500, { message: 'boom' }).deps);
  assert.equal(down.ok, false);
  assert.equal(down.notSetUp, undefined);
  assert.match(down.error ?? '', /bl_followups 500/);
  const thrown = await scheduleLead(lead, { supabaseUrl: 'https://db.example', supabaseKey: 'k', fetch: (async () => { throw new Error('network down'); }) as unknown as typeof fetch });
  assert.deepEqual(thrown, { ok: false, added: 0, error: 'network down' });
  await assert.rejects(insertSchedule(buildSchedule({ ...lead }, '2027-01-04'), { supabaseUrl: '', supabaseKey: '' }), /Supabase env not set/);
});

//------------------------------------------------------------------------------
// The sweep (stand-ins for Twenty and Supabase)
//------------------------------------------------------------------------------
test('the sweep: reads Twenty (GET only), first card per person, skips other brands, old cards and test addresses', async () => {
  const calls: { url: string; method: string; body?: Record<string, unknown>[] }[] = [];
  const opp = (name: string, email: string, createdAt: string) => ({ name, createdAt, pointOfContact: { id: `p-${email}`, name: { firstName: 'Ana', lastName: 'L' }, emails: { primaryEmail: email } } });
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (String(url).startsWith('https://crm.test/')) {
      const page2 = String(url).includes('starting_after');
      return new Response(JSON.stringify(page2
        ? { data: { opportunities: [opp('BL · Speaking inquiry · Ana L', 'ana@example.com', '2027-02-03T18:00:00Z')] }, pageInfo: { hasNextPage: false } }
        : { data: { opportunities: [
            opp('BL · Free eBook · Ana L', 'Ana@Example.com', '2027-02-12T18:00:00Z'),
            opp('PMMA · Trial · Bo', 'bo@example.com', '2027-02-12T18:00:00Z'),
            opp('BL · Rockstar Team quiz · Cy', 'cy@example.com', '2027-01-05T18:00:00Z'), // older than the 35 days looked at
            opp('BL · Free eBook · Brett Test', 'brett+edgetest-7@brettlechtenberg.com', '2027-02-13T18:00:00Z'),
          ] }, pageInfo: { hasNextPage: true, endCursor: 'c1' } }));
    }
    return new Response(String(init?.body), { status: 201 });
  }) as unknown as typeof fetch;
  const deps = { fetch: f, twentyKey: 'k', twentyUrl: 'https://crm.test/rest', supabaseUrl: 'https://db.example', supabaseKey: 's' };
  const r = await sweepTwenty('2027-02-14', deps, NOW);
  const crm = calls.filter((c) => c.url.startsWith('https://crm.test/'));
  assert.equal(crm.length, 2);
  assert.ok(crm.every((c) => c.method === 'GET'));
  assert.deepEqual(r, { cards: 5, people: 1, added: 4 });
  const inserted = calls.find((c) => c.url.startsWith('https://db.example'))!.body!;
  // Ana's first card (the speaking inquiry, 3 Feb) wins. Both touches are past: only the latest stays to do.
  assert.deepEqual(personal(inserted).map((x) => [x.email, x.form_id, x.step_key, x.status, x.person_id]), [
    ['ana@example.com', 'book-brett', 'speaking-day1-reply', 'skipped', 'p-ana@example.com'],
    ['ana@example.com', 'book-brett', 'speaking-day7-checkin', 'pending', 'p-ana@example.com'],
  ]);
  // Her automatic emails: day 4 (7 Feb) is long past, so it is never sent; day 12 (15 Feb) is still ahead.
  assert.deepEqual(inserted.filter((x) => x.channel === 'email').map((x) => [x.step_key, x.due_on, x.status]), [
    ['f6-speaking-day4', '2027-02-07', 'skipped'],
    ['f7-speaking-day12', '2027-02-15', 'pending'],
  ]);
  const filter = decodeURIComponent(crm[0].url);
  assert.match(filter, /name\[like\]:"BL · %"/);
  assert.match(filter, /createdAt\[gte\]:"2027-01-10T06:00:00Z"/);

  // Early in the year the sweep never looks before the start date, and with no cards the database is not touched.
  const early: string[] = [];
  const empty = (async (url: string) => { early.push(String(url)); return new Response(JSON.stringify({ data: { opportunities: [] } })); }) as unknown as typeof fetch;
  assert.deepEqual(await sweepTwenty('2027-01-20', { ...deps, fetch: empty }, NOW), { cards: 0, people: 0, added: 0 });
  assert.equal(early.length, 1);
  assert.match(decodeURIComponent(early[0]), /createdAt\[gte\]:"2027-01-01T06:00:00Z"/);
});
