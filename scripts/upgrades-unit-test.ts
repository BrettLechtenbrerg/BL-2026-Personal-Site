// Unit tests for src/lib/upgrades.ts:  node --test --experimental-strip-types scripts/upgrades-unit-test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACADEMY_READY_DAYS, OFFERS, cancelPatch, isOffer, nextStep, readiness, stageText, stepPatch, suggestedOffer, undoPatch, type UpgradeRow } from '../src/lib/upgrades.ts';
import type { AcademyIn, PaymentIn } from '../src/lib/journey.ts';

const T = '2027-03-20';
const NOW = '2027-03-20T18:00:00.000Z';
const pay = (o: Partial<PaymentIn>): PaymentIn => ({ id: 'p', paid_on: '2027-03-05', amount_cents: 4900, line_key: 'other_income', item: 'Rockstar Teams course', payer: null, payer_email: 'a@b.co', voided_at: null, ...o });
const member = (since: string): AcademyIn => ({ email: 'a@b.co', name: 'A', since, courses: 1 });
const up = (o: Partial<UpgradeRow> = {}): UpgradeRow => ({
  id: 'u', email: 'a@b.co', name: 'Ana', person_id: null, offer: 'coaching', ready_reason: null, override_note: null, missing_at_start: null,
  recorded_after: false, invited_on: '2027-03-16', invited_by: 'Brett', call_on: null, call_set_by: null, call_held_on: null, call_held_by: null,
  proposal_on: null, proposal_by: null, proposal_cents: null, result: null, result_on: null, result_by: null, result_cents: null, notes: null,
  history: [], cancelled_at: null, cancelled_by: null, cancel_reason: null, created_at: NOW, updated_at: NOW, ...o,
});

test('the four offers', () => {
  assert.deepEqual(OFFERS, { coaching: 'Individual Coaching', masters_edge: "The Master's Edge Program", ai_advisory: 'AI Advisory', speaking: 'Speaking or training' });
  assert.ok(isOffer('masters_edge') && !isOffer('consulting') && !isOffer(null));
});

test('ready = (a counted payment OR Academy access for 60+ days) AND the good-fit tick', () => {
  assert.equal(ACADEMY_READY_DAYS, 60);
  const buyer = readiness({ academy: null, payments: [pay({})], goodFit: true }, T);
  assert.deepEqual([buyer.qualifies, buyer.ready, buyer.missing.length], [true, true, 0]);
  assert.match(buyer.reasons[0], /Paid for Rockstar Teams course \(2027-03-05\)/);

  const longMember = readiness({ academy: member('2027-01-19T09:00:00Z'), payments: [], goodFit: true }, T); // exactly 60 days
  assert.equal(longMember.ready, true);
  assert.match(longMember.reasons[0], /Academy member since 2027-01-19/);

  const newMember = readiness({ academy: member('2027-01-20T09:00:00Z'), payments: [], goodFit: true }, T); // 59 days
  assert.deepEqual([newMember.qualifies, newMember.ready], [false, false]);
  assert.match(newMember.missing[0], /only since 2027-01-20 \(60 days needed\)/);

  const noTick = readiness({ academy: null, payments: [pay({})], goodFit: null }, T);
  assert.deepEqual([noTick.qualifies, noTick.ready], [true, false]);
  assert.match(noTick.missing.join(), /good fit/);
  const notFit = readiness({ academy: null, payments: [pay({})], goodFit: false }, T);
  assert.equal(notFit.ready, false);
  assert.match(notFit.missing.join(), /not a good fit/);

  const nobody = readiness({ academy: null, payments: [], goodFit: true }, T);
  assert.deepEqual([nobody.qualifies, nobody.ready, nobody.suggested], [false, false, null]);
  assert.match(nobody.missing[0], /No payment linked/);
});

test('only counted payments make someone ready: voided, refunds and "not BL business" do not', () => {
  const r = readiness({ academy: null, payments: [pay({ voided_at: 'x' }), pay({ amount_cents: -4900 }), pay({ line_key: 'not_counted' })], goodFit: true }, T);
  assert.deepEqual([r.qualifies, r.ready], [false, false]);
  assert.equal(readiness({ academy: null, payments: [pay({ line_key: null })], goodFit: true }, T).ready, true);
  assert.match(readiness({ academy: null, payments: [pay({ paid_on: '2027-02-01' }), pay({ item: null })], goodFit: true }, T).reasons[0], /^2 payments, the latest for a purchase \(2027-03-05\)/);
});

test('suggested offer: coaching buyer → Master\'s Edge; consulting buyer → AI Advisory; anyone else ready → coaching', () => {
  const ready = (payments: PaymentIn[], academy: AcademyIn | null = null) => readiness({ academy, payments, goodFit: true }, T);
  assert.equal(ready([pay({ line_key: 'individual_coaching' })]).suggested, 'masters_edge');
  assert.equal(ready([pay({ line_key: 'group_coaching' })]).suggested, 'masters_edge');
  assert.equal(ready([pay({ line_key: 'company_consulting' })]).suggested, 'ai_advisory');
  assert.equal(ready([pay({ line_key: 'hourly_consulting' })]).suggested, 'ai_advisory');
  assert.equal(ready([pay({ line_key: 'other_income' })]).suggested, 'coaching');
  assert.equal(ready([pay({ line_key: null })]).suggested, 'coaching');
  assert.equal(ready([], member('2026-11-01T00:00:00Z')).suggested, 'coaching');
  // The latest coaching or consulting payment decides; a voided one is ignored.
  assert.equal(suggestedOffer([pay({ line_key: 'individual_coaching', paid_on: '2027-01-05' }), pay({ line_key: 'hourly_consulting', paid_on: '2027-02-05' }), pay({ line_key: 'other_income', paid_on: '2027-03-01' })]), 'ai_advisory');
  assert.equal(suggestedOffer([pay({ line_key: 'hourly_consulting', paid_on: '2027-01-05' }), pay({ line_key: 'group_coaching', paid_on: '2027-02-05' })]), 'masters_edge');
  assert.equal(suggestedOffer([pay({ line_key: 'individual_coaching', voided_at: 'x' })]), 'coaching');
});

test('steps in order, stamped with date + name; proposal or result may come without a call', () => {
  const u = up();
  assert.equal(nextStep(u), 'call_set');
  const set = stepPatch(u, 'call_set', 'Brett', '2027-03-24', T, NOW);
  assert.ok(set.ok && set.patch.call_on === '2027-03-24' && set.patch.call_set_by === 'Brett');
  assert.equal(stepPatch(u, 'call_held', 'Brett', T, T, NOW).ok, false);
  assert.ok(stepPatch(u, 'proposal', 'Brett', T, T, NOW).ok);
  assert.equal(stepPatch(up({ call_on: '2027-03-18' }), 'call_held', 'Brett', '2027-03-21', T, NOW).ok, false); // future
  assert.equal(stepPatch(u, 'proposal', 'Brett', '2027-03-10', T, NOW).ok, false); // before the invitation
  assert.equal(stepPatch(u, 'result', 'Brett', T, T, NOW).ok, false); // needs a result
  const res = stepPatch(u, 'result', 'Brett', T, T, NOW, { result: 'signed', cents: 250000 });
  assert.ok(res.ok && res.patch.result === 'signed' && res.patch.result_cents === 250000);
  if (res.ok) assert.deepEqual(res.patch.history, [{ step: 'result', on: T, by: 'Brett', at: NOW }]);
  const no = stepPatch(u, 'result', 'Brett', T, T, NOW, { result: 'declined', cents: 250000 });
  assert.ok(no.ok && no.patch.result_cents === null);
  assert.equal(stepPatch(up({ result: 'declined', result_on: T }), 'call_set', 'Brett', T, T, NOW).ok, false);
  assert.equal(nextStep(up({ call_on: '2027-03-17', call_held_on: '2027-03-17', proposal_on: '2027-03-18' })), 'result');
  assert.equal(nextStep(up({ cancelled_at: NOW })), null);
});

test('undo takes back the last step only; cancel closes, never deletes', () => {
  const full = up({ call_on: '2027-03-17', call_held_on: '2027-03-17', proposal_on: '2027-03-18', result: 'not_yet', result_on: T });
  const u1 = undoPatch(full, 'Brett', T, NOW);
  assert.ok(u1.ok && u1.patch.result === null && !('proposal_on' in u1.patch));
  const u2 = undoPatch(up({ call_on: '2027-03-17' }), 'Brett', T, NOW);
  assert.ok(u2.ok && u2.patch.call_on === null);
  assert.equal(undoPatch(up(), 'Brett', T, NOW).ok, false);
  const c = cancelPatch(up(), 'Brett', 'Wrong person', T, NOW);
  assert.ok(c.ok && c.patch.cancelled_by === 'Brett' && c.patch.cancel_reason === 'Wrong person' && c.patch.cancelled_at === NOW);
  assert.equal(cancelPatch(up({ cancelled_at: NOW }), 'Brett', null, T, NOW).ok, false);
  assert.equal(undoPatch(up({ cancelled_at: NOW }), 'Brett', T, NOW).ok, false);
  assert.equal(stageText(up({ call_on: '2027-03-24' })), 'Call set for 2027-03-24');
  assert.equal(stageText(up()), 'Invited: set the call');
  assert.equal(stageText(up({ cancelled_at: NOW, cancel_reason: 'Wrong person' })), 'Cancelled: Wrong person');
});
