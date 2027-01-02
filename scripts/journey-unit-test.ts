// Unit tests for src/lib/journey.ts:  node --test --experimental-strip-types scripts/journey-unit-test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOURNEY_STEPS, academyMembers, allJourneys, isCountedPayment, overview, personJourney, type AcademyIn, type PaymentIn, type UpgradeIn } from '../src/lib/journey.ts';
import { LATE_START_NOTE, type FollowupRow } from '../src/lib/followups.ts';

const T = '2027-01-20';
const fu = (o: Partial<FollowupRow>): FollowupRow => ({
  id: Math.random().toString(36), email: 'ana@example.com', first_name: 'Ana', last_name: 'Lopez', business: 'Ana Bakes', person_id: null,
  form_id: 'ebook', detail: null, lead_on: '2027-01-10', step_key: 'day1-welcome', channel: 'personal', due_on: '2027-01-11',
  status: 'pending', outcome: null, done_on: null, done_by: null, done_at: null, note: null, error: null, attempts: 0, history: [],
  created_at: '', updated_at: '', ...o,
});
const pay = (o: Partial<PaymentIn>): PaymentIn => ({ id: 'p', paid_on: '2027-01-15', amount_cents: 4900, line_key: 'other_income', item: 'Workshop', payer: 'Ana', payer_email: 'ana@example.com', voided_at: null, ...o });
const up = (o: Partial<UpgradeIn>): UpgradeIn => ({
  id: 'u', email: 'ana@example.com', name: 'Ana', offer: 'coaching', invited_on: '2027-01-18', invited_by: 'Brett', call_on: null, call_held_on: null,
  proposal_on: null, result: null, result_on: null, cancelled_at: null, recorded_after: false, ...o,
});
const member = (o: Partial<AcademyIn> = {}): AcademyIn => ({ email: 'ana@example.com', name: 'Ana Lopez', since: '2027-01-16T10:00:00Z', courses: 1, ...o });
const person = (o: { followups?: FollowupRow[]; payments?: PaymentIn[]; academy?: AcademyIn | null; upgrades?: UpgradeIn[] }, today = T) =>
  personJourney({ email: 'ana@example.com', followups: [], payments: [], academy: null, upgrades: [], ...o }, today);
const step = (j: ReturnType<typeof person>, key: string) => j.steps.find((s) => s.key === key)!;

test('the 7 steps add up to 100 with the approved points', () => {
  assert.deepEqual(JOURNEY_STEPS.map((s) => s.worth), [10, 15, 20, 20, 10, 10, 15]);
  assert.equal(JOURNEY_STEPS.reduce((s, x) => s + x.worth, 0), 100);
  assert.deepEqual(JOURNEY_STEPS.map((s) => s.key), ['first_contact', 'followups', 'call', 'first_purchase', 'engaged', 'upgrade', 'ongoing']);
});

test('a brand-new lead: first contact only, next step is the first touch', () => {
  const j = personJourney({ email: 'Ana@Example.com', followups: [fu({ due_on: '2027-01-21' })], payments: [], academy: null, upgrades: [] }, T);
  assert.equal(j.score, 10);
  assert.equal(j.stage, 'lead');
  assert.equal(j.email, 'ana@example.com');
  assert.equal(j.name, 'Ana Lopez');
  assert.equal(j.business, 'Ana Bakes');
  assert.equal(j.source, 'Free eBook');
  assert.equal(j.firstContact, '2027-01-10');
  assert.equal(step(j, 'followups').detail, 'None due yet');
  assert.equal(j.nextStep, 'Personal welcome on 2027-01-21');
});

test('follow-ups: personal touches only, so automatic emails never raise or lower anyone\'s score', () => {
  const touches = [
    fu({ step_key: 'day1-welcome', due_on: '2027-01-11', status: 'done', done_on: '2027-01-11' }),
    fu({ step_key: 'day14-checkin', due_on: '2027-01-24', status: 'pending' }),
  ];
  const mail = (o: Partial<FollowupRow>) => fu({ channel: 'email', step_key: 'f1-ebook-day3', due_on: '2027-01-13', ...o });
  const alone = person({ followups: touches });
  assert.equal(step(alone, 'followups').earned, 15);
  // Emails that are due and waiting (the switch is off), failed, sent, skipped or stopped: the same score, detail and next step.
  for (const status of ['pending', 'failed', 'sending', 'sent', 'skipped', 'stopped'] as const) {
    const j = person({ followups: [...touches, mail({ status }), mail({ step_key: 'f2-ebook-day10', due_on: '2027-01-20', status })] });
    assert.equal(step(j, 'followups').earned, 15, status);
    assert.equal(step(j, 'followups').detail, '1 of 1 due done', status);
    assert.equal(j.score, alone.score, status);
    assert.equal(j.overdue, 0, status);
    assert.deepEqual(j.needsAction, [], status);
    assert.equal(j.nextStep, 'Personal check-in on 2027-01-24', status);
    // They still show in the person's history.
    assert.equal(j.followups.filter((f) => f.channel === 'email').length, 2, status);
  }
  // A sent email does not make up for a personal touch that was not done.
  const behind = person({ followups: [fu({ step_key: 'day1-welcome', due_on: '2027-01-11', status: 'pending' }), mail({ status: 'sent' })] });
  assert.equal(step(behind, 'followups').earned, 0);
  assert.equal(step(behind, 'followups').detail, '0 of 1 due done, 1 overdue');
  // Only emails so far (a workbook lead before day 14): nothing of Brett's is due yet.
  const only = person({ followups: [mail({ form_id: 'workbook', step_key: 'f11-workbook-day3', status: 'pending' }), fu({ form_id: 'workbook', step_key: 'day14-checkin', due_on: '2027-01-24' })] });
  assert.equal(step(only, 'followups').detail, 'None due yet');
});

test('follow-ups: part points for what is done; overdue shows as needs action; system skips ignored', () => {
  const j = person({ followups: [
    fu({ step_key: 'day1-welcome', due_on: '2027-01-11', status: 'done', done_on: '2027-01-11' }),
    fu({ step_key: 'speaking-day1-reply', form_id: 'book-brett', due_on: '2027-01-12', status: 'skipped', note: 'They called me first' }),
    fu({ step_key: 'apply-day7-checkin', form_id: 'masters-edge-apply', due_on: '2027-01-17', status: 'skipped', note: LATE_START_NOTE }),
    fu({ step_key: 'day14-checkin', due_on: '2027-01-19', status: 'pending' }),
    fu({ step_key: 'apply-day14-checkin', form_id: 'masters-edge-apply', due_on: '2027-01-24', status: 'pending' }),
  ] });
  assert.equal(step(j, 'followups').earned, 10); // 2 of 3 due → 15 × 2/3
  assert.equal(step(j, 'followups').state, 'doing');
  assert.equal(step(j, 'followups').detail, '2 of 3 due done, 1 overdue');
  assert.equal(j.overdue, 1);
  assert.match(j.needsAction[0], /Personal check-in \(was due 2027-01-19\)/);
  assert.equal(j.nextStep, j.needsAction[0]);
  assert.equal(j.followups.length, 5);
});

test('a call: a follow-up marked "booked a call", or an upgrade invitation\'s call', () => {
  const booked = person({ followups: [fu({ status: 'done', outcome: 'booked_call', done_on: '2027-01-11' })] });
  assert.equal(booked.callOn, '2027-01-11');
  assert.equal(step(booked, 'call').earned, 20);
  assert.equal(booked.stage, 'talked');
  assert.equal(person({ upgrades: [up({ call_on: '2027-01-25' })] }).callOn, '2027-01-25');
  assert.equal(person({ upgrades: [up({ call_on: '2027-01-19', call_held_on: '2027-01-19' })] }).callOn, '2027-01-19');
  assert.equal(person({ followups: [fu({ status: 'done', outcome: 'talked', done_on: '2027-01-11' })] }).callOn, null);
});

test('engaged = a paid Academy course OR two or more counted payments', () => {
  const none = person({ payments: [pay({})] });
  assert.equal(step(none, 'engaged').earned, 0);
  assert.equal(step(none, 'first_purchase').earned, 20);
  assert.equal(none.stage, 'client');

  const academy = person({ academy: member() });
  assert.equal(step(academy, 'engaged').earned, 10);
  assert.equal(step(academy, 'engaged').detail, 'Academy member since 2027-01-16');
  assert.equal(step(academy, 'first_purchase').earned, 0);
  assert.equal(step(academy, 'ongoing').earned, 0);
  assert.equal(academy.stage, 'academy');
  assert.equal(academy.source, 'Academy');
  assert.equal(academy.name, 'Ana Lopez');
  assert.equal(academy.firstContact, '2027-01-16');
  assert.equal(academy.academySince, '2027-01-16');

  const two = person({ payments: [pay({}), pay({ id: 'p2', paid_on: '2027-01-18' })] });
  assert.equal(step(two, 'engaged').earned, 10);
  assert.equal(step(two, 'engaged').detail, '2 payments');
});

test('ongoing client = counted payments in two or more different months, or a signed upgrade', () => {
  const sameMonth = person({ payments: [pay({}), pay({ id: 'p2', paid_on: '2027-01-18' })] });
  assert.equal(step(sameMonth, 'ongoing').earned, 0);
  assert.equal(sameMonth.stage, 'client');

  const twoMonths = person({ payments: [pay({}), pay({ id: 'p2', paid_on: '2027-02-02' })] }, '2027-02-05');
  assert.equal(step(twoMonths, 'ongoing').earned, 15);
  assert.equal(step(twoMonths, 'ongoing').detail, 'Paid in 2 months');
  assert.equal(twoMonths.stage, 'ongoing');

  const signed = person({ upgrades: [up({ result: 'signed', result_on: '2027-01-19' })] });
  assert.equal(step(signed, 'ongoing').earned, 15);
  assert.equal(signed.stage, 'ongoing');
  assert.deepEqual(signed.upgrade, { offer: 'coaching', state: 'signed' });
  assert.equal(step(person({ upgrades: [up({ result: 'declined', result_on: '2027-01-19' })] }), 'ongoing').earned, 0);
  // Academy access alone, however long, is engaged but not ongoing.
  assert.equal(step(person({ academy: member({ since: '2026-06-01T00:00:00Z' }) }), 'ongoing').earned, 0);
});

test('booked call + two months of payments + Academy + upgrade invitation = 100', () => {
  const j = person({
    followups: [fu({ status: 'done', outcome: 'booked_call', done_on: '2027-01-11' })],
    payments: [pay({}), pay({ paid_on: '2027-02-02', id: 'p2' })],
    academy: member(),
    upgrades: [up({})],
  }, '2027-02-05');
  assert.equal(j.score, 100);
  assert.ok(j.steps.every((s) => s.state === 'done'));
  assert.equal(j.stage, 'ongoing');
  assert.equal(j.paidCents, 9800);
  assert.deepEqual(j.upgrade, { offer: 'coaching', state: 'invited' });
  assert.match(j.needsAction.join(), /set the call/);
});

test('voided payments, refunds and "not BL business" never count; unfiled payments do', () => {
  assert.equal(isCountedPayment(pay({ voided_at: 'x' })), false);
  assert.equal(isCountedPayment(pay({ amount_cents: -4900 })), false);
  assert.equal(isCountedPayment(pay({ line_key: 'not_counted' })), false);
  assert.equal(isCountedPayment(pay({ line_key: null })), true);
  const j = person({ payments: [pay({ voided_at: 'x' }), pay({ amount_cents: -4900, paid_on: '2027-02-01' }), pay({ line_key: 'not_counted', paid_on: '2027-03-01' })] }, '2027-03-05');
  assert.equal(j.payments.length, 0);
  assert.equal(j.paidCents, 0);
  assert.equal(j.score, 0);
  assert.equal(j.stage, 'lead');
  assert.equal(step(j, 'followups').detail, 'Not on the Follow-Up List');
});

test('first contact is the earliest form, whichever row is due first', () => {
  const j = person({ followups: [
    fu({ form_id: 'book-brett', lead_on: '2027-01-15', step_key: 'speaking-day1-reply', due_on: '2027-01-16' }),
    fu({ form_id: 'ebook', lead_on: '2027-01-05', step_key: 'day14-checkin', due_on: '2027-01-19' }),
  ] });
  assert.equal(j.source, 'Free eBook');
  assert.equal(j.firstContact, '2027-01-05');
});

test('everyone + overview: one person per email, rates over the cohort', () => {
  const people = allJourneys({
    followups: [fu({}), fu({ email: 'cy@example.com', first_name: 'Cy', form_id: 'team-quiz', status: 'done', outcome: 'booked_call', done_on: '2027-01-12' })],
    payments: [pay({ payer_email: 'Ana@Example.com' }), pay({ payer_email: null })],
    academy: [member({ email: 'old@example.com', name: 'Old', since: '2026-06-01T00:00:00Z' })],
    upgrades: [up({ cancelled_at: 'x' })],
  }, T);
  assert.equal(people.length, 3);
  const o = overview(people, '2027-01-01');
  assert.equal(o.leads, 2);
  assert.equal(o.calls, 1);
  assert.equal(o.clients, 1);
  assert.equal(o.callRate, 50);
  assert.equal(o.clientRate, 50);
  assert.equal(o.academyMembers, 1);
  assert.equal(o.ongoing, 0);
  assert.equal(o.needsAction, 1);
  assert.deepEqual(o.byStage, { lead: 0, talked: 1, client: 1, academy: 0, ongoing: 0 });
  assert.deepEqual(o.bySource.map((s) => s.source).sort(), ['Free eBook', 'Rockstar Team quiz']);
  // a cancelled invitation scores nothing
  assert.equal(people.find((p) => p.email === 'ana@example.com')!.steps[5].earned, 0);
});

test('Academy members: one line per person with a paid course; admins and free access left out', () => {
  const users = [
    { id: 'u1', name: 'Ana Ruiz', email: 'Ana@Example.com ', role: 'member' },
    { id: 'u2', name: 'Brett', email: 'brett@site.test', role: 'admin' },
    { id: 'u3', name: '', email: 'cy@example.com', role: 'member' },
    { id: 'u4', name: 'No Email', email: null, role: 'member' },
  ];
  const access = [
    { user_id: 'u1', course_id: 'framework', source: 'stripe', created_at: '2026-11-20T10:00:00Z' },
    { user_id: 'u1', course_id: 'business-tools', source: 'legacy', created_at: '2026-09-07T10:00:00Z' },
    { user_id: 'u1', course_id: 'free-intro', source: 'stripe', created_at: '2026-01-01T10:00:00Z' },
    { user_id: 'u2', course_id: 'framework', source: 'admin', created_at: '2026-09-01T10:00:00Z' },
    { user_id: 'u3', course_id: 'framework', source: 'free', created_at: '2026-10-01T10:00:00Z' },
    { user_id: 'u3', course_id: 'business-tools', source: 'admin', created_at: '2026-12-01T10:00:00Z' },
    { user_id: 'u4', course_id: 'framework', source: 'stripe', created_at: '2026-12-01T10:00:00Z' },
    { user_id: 'gone', course_id: 'framework', source: 'stripe', created_at: '2026-12-01T10:00:00Z' },
  ];
  const got = academyMembers(access, users, ['framework', 'business-tools']);
  assert.deepEqual(got, [
    { email: 'ana@example.com', name: 'Ana Ruiz', since: '2026-09-07T10:00:00Z', courses: 2 },
    { email: 'cy@example.com', name: 'cy', since: '2026-12-01T10:00:00Z', courses: 1 },
  ]);
});
