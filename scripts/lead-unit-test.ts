// Unit tests for the lead intake (src/lib/lead.ts, src/lib/crm/twenty.ts, src/content/lead-forms.ts):
//   node --test --experimental-strip-types scripts/lead-unit-test.ts
// A small stand-in CRM (in memory) answers the Twenty calls, so "no duplicate person or card" is checked for real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateLead, recordLead, captureLead, cardName, noteMarkdown, newLeadNotice, isTestEmail, idempotencyKey,
  ebookEmail, quizEmail, bookBrettEmail, applyEmail, QUIZ_URL, SPEAKING_URL,
  type FollowupLead, type FollowupResult, type Lead, type LeadDeps, type OutgoingEmail,
} from '../src/lib/lead.ts';
import { scheduleLead } from '../src/lib/followups-store.ts';
import { BOOK_URL, BOOK_TITLE, BOTH_ALLOWED, BRETT_EMAIL, CONSENT_LINE, LEAD_FORMS, type LeadForm, type LeadFormId } from '../src/content/lead-forms.ts';
import { spamReasonIn } from '../src/lib/spam-signals.ts';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function standInCrm(seed: { people?: Row[] } = {}) {
  const db = { people: [...(seed.people ?? [])] as Row[], cards: [] as Row[], notes: [] as Row[], targets: [] as Row[] };
  const calls: { method: string; path: string; body?: Row; auth: string }[] = [];
  let n = 0;
  let down = false;
  const reply = (status: number, json: unknown) => ({ ok: status < 300, status, json: async () => json, text: async () => JSON.stringify(json) });
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Row) : undefined;
    const path = u.pathname.replace(/^\/rest/, '');
    calls.push({ method, path, body, auth: (init?.headers as Row)?.Authorization });
    if (down) return reply(503, {});
    const filter = u.searchParams.get('filter') ?? '';
    if (method === 'GET' && path === '/people') {
      const email = /emails\.primaryEmail\[eq\]:"([^"]*)"/.exec(filter)?.[1];
      return reply(200, { data: { people: db.people.filter((p) => p.emails?.primaryEmail === email).slice(0, 1) } });
    }
    if (method === 'POST' && path === '/people') {
      const row = { id: `p${++n}`, ...body };
      db.people.push(row);
      return reply(201, { data: { createPerson: { id: row.id } } });
    }
    if (method === 'PATCH' && path.startsWith('/people/')) {
      Object.assign(db.people.find((p) => p.id === path.split('/')[2]) ?? {}, body);
      return reply(200, { data: {} });
    }
    if (method === 'GET' && path === '/opportunities') {
      const personId = /^pointOfContactId\[eq\]:"([^"]*)"$/.exec(filter)?.[1];
      return reply(200, { data: { opportunities: db.cards.filter((c) => c.pointOfContactId === personId) } });
    }
    if (method === 'POST' && path === '/opportunities') {
      const row = { id: `c${++n}`, ...body };
      db.cards.push(row);
      return reply(201, { data: { createOpportunity: { id: row.id } } });
    }
    if (method === 'POST' && path === '/notes') {
      const row = { id: `n${++n}`, ...body };
      db.notes.push(row);
      return reply(201, { data: { createNote: { id: row.id } } });
    }
    if (method === 'POST' && path === '/noteTargets') {
      db.targets.push(body!);
      return reply(201, { data: {} });
    }
    return reply(404, {});
  }) as unknown as typeof fetch;
  return { db, calls, fetch: fetchFn, setDown: (v: boolean) => { down = v; } };
}

// The world around captureLead: stand-in CRM, a GoHighLevel webhook recorder, an outbox and a consent book.
function world(opts: { forms?: Partial<Record<LeadFormId, Partial<LeadForm>>>; ghlStatus?: number; consent?: 'granted' | 'kept-unsubscribed' | 'throws'; mailFails?: string[]; people?: Row[]; followups?: FollowupResult | 'throws' } = {}) {
  const crm = standInCrm({ people: opts.people });
  const ghl: { url: string; body: Row }[] = [];
  const outbox: OutgoingEmail[] = [];
  const consents: { contactId: string; source: string }[] = [];
  const scheduled: FollowupLead[] = [];
  const forms = Object.fromEntries(
    (Object.keys(LEAD_FORMS) as LeadFormId[]).map((id) => [id, { ...LEAD_FORMS[id], emailOn: false, ghlCopy: true, ...(opts.forms?.[id] ?? {}) }]),
  ) as Record<LeadFormId, LeadForm>;
  const deps: LeadDeps = {
    twentyKey: 'test-key',
    twentyUrl: 'https://crm.test/rest',
    forms,
    env: {
      GHL_EBOOK_WEBHOOK_URL: 'https://ghl.test/ebook',
      GHL_BOOK_BRETT_WEBHOOK_URL: 'https://ghl.test/book-brett',
      GHL_APPLY_WEBHOOK_URL: 'https://ghl.test/apply',
      GHL_TEAM_WEBHOOK_URL: 'https://ghl.test/team',
      GHL_WORKBOOK_STARTED_URL: 'https://ghl.test/wb-started',
      GHL_WORKBOOK_COMPLETED_URL: 'https://ghl.test/wb-completed',
    },
    fetch: (async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('https://ghl.test/')) {
        ghl.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        const status = opts.ghlStatus ?? 200;
        return { ok: status < 300, status, json: async () => ({}), text: async () => '' };
      }
      return crm.fetch(url, init);
    }) as unknown as typeof fetch,
    sendEmail: async (m) => {
      outbox.push(m);
      return opts.mailFails?.includes(m.kind) ? { ok: false, error: 'resend 500' } : { ok: true };
    },
    grantConsent: async (contactId, source) => {
      if (opts.consent === 'throws') throw new Error('contact_consent upsert failed: down');
      consents.push({ contactId, source });
      return opts.consent ?? 'granted';
    },
    // Only worlds that ask for a Follow-Up List get one, as on the site before this was added.
    ...(opts.followups
      ? {
          scheduleFollowups: async (l: FollowupLead) => {
            scheduled.push(l);
            if (opts.followups === 'throws') throw new Error('database unreachable');
            return opts.followups as FollowupResult;
          },
        }
      : {}),
  };
  return { crm, ghl, outbox, consents, scheduled, deps, forms };
}

const lead = (formId: string, body: Row, opts?: { consentShown?: boolean }): Lead => {
  const r = validateLead(formId, body, { now: new Date('2027-01-01T12:00:00Z'), ...opts });
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.lead;
};

const EBOOK = { form_id: 'ebook', firstName: 'Maria', lastName: 'DeLaCruz', email: 'Maria@Example.com', tags: ['rockstar ebook'], hp_leave_blank: '', _elapsed_ms: 9000 };
const SPEAK = {
  form_id: 'book-brett', name: 'Dana Reyes', email: 'dana@acme.com', phone: '(801) 555-0143', organization: 'Acme Corp', role: 'Event Planner',
  eventType: 'Corporate Keynote', eventDate: '2027-05-14', location: 'Park City, UT', audienceSize: '100-250',
  audienceDescription: 'Sales managers', goals: 'Tools for pressure', budget: '$5,000 - $10,000', howHeard: 'Referral', message: 'We need AV details.',
  hp_leave_blank: '', _elapsed_ms: 40000,
};
const APPLY = {
  form_id: 'masters-edge-apply', firstName: 'Sam', lastName: 'Lee', full_name: 'Sam Lee', email: 'sam@lee.co', phone: '8015550199',
  company_name: 'Lee & Co', job_title: 'Founder', revenue_range: '$250K - $500K', referral_source: 'Podcast',
  main_challenge: 'Too many fires', success_outcome: 'A calm week', investment_preference: 'Personal Coaching (one-on-one with Brett)',
  additional_info: 'None provided', tags: 'me-lead, ME - Personal Coaching Interest', source: "Master's Edge Program Application", submitted_at: '2027-01-01T12:00:00.000Z',
};
const QUIZ = {
  form_id: 'team-quiz', name: 'Pat Kim', email: 'pat@kim.org', topGap: 'gap-vision',
  scores: { 'gap-recognition': 1, 'gap-connection': 0, 'gap-ownership': 2, 'gap-feedback': 1, 'gap-vision': 3, 'gap-hiring': 0 },
  answers: { 'How much real ownership do your team members have?': 'They do exactly what I say, nothing more' },
};
const WORKBOOK = { form_id: 'workbook', name: 'Lou Park', email: 'lou@park.io', workbook: 'masters-edge', workbook_name: "The Master's Edge — Four Weeks to Peak Performance", event: 'started', timestamp: '2027-01-01T12:00:00.000Z' };

test('validation: the five forms, and what is refused', () => {
  assert.deepEqual(Object.keys(LEAD_FORMS).sort(), ['book-brett', 'ebook', 'masters-edge-apply', 'team-quiz', 'workbook']);
  const e = lead('ebook', EBOOK);
  assert.equal(e.email, 'maria@example.com');
  assert.equal(`${e.firstName} ${e.lastName}`, 'Maria DeLaCruz');
  assert.equal(e.consentShown, true);
  const s = lead('book-brett', SPEAK);
  assert.equal(s.firstName, 'Dana'); assert.equal(s.lastName, 'Reyes'); assert.equal(s.company, 'Acme Corp'); assert.equal(s.phone, '(801) 555-0143');
  const a = lead('masters-edge-apply', APPLY);
  assert.equal(a.firstName, 'Sam'); assert.equal(a.company, 'Lee & Co');
  assert.equal(lead('masters-edge-apply', { ...APPLY, firstName: '', lastName: '', full_name: 'Sam Q Lee' }).lastName, 'Q Lee');
  const q = lead('team-quiz', QUIZ);
  assert.equal(q.quiz?.topGap, 'gap-vision');
  assert.deepEqual(q.quiz?.scores[0], ['gap-vision', 3]);
  const w = lead('workbook', WORKBOOK);
  assert.equal(w.event, 'started'); assert.deepEqual(w.details, ['Workbook: started']);
  assert.equal(lead('workbook', { ...WORKBOOK, event: 'completed' }).event, 'completed');
  assert.equal(lead('workbook', { ...WORKBOOK, name: '' }).firstName, '');

  const refused = (formId: unknown, body: Row) => { const r = validateLead(formId, body); assert.equal(r.ok, false); return r.ok ? null : r; };
  assert.equal(refused('contact', EBOOK)?.error, 'Unknown form.');
  assert.equal(refused(undefined, EBOOK)?.error, 'Unknown form.');
  assert.equal(refused('constructor', EBOOK)?.error, 'Unknown form.');
  assert.equal(refused('ebook', { ...EBOOK, email: 'not-an-email' })?.error, 'Please enter a valid email address.');
  assert.equal(refused('ebook', { ...EBOOK, email: ['a@b.com'] })?.error, 'Please enter a valid email address.');
  assert.equal(refused('ebook', { ...EBOOK, firstName: ' ' })?.error, 'Please enter your first name.');
  assert.equal(refused('book-brett', { ...SPEAK, name: '' })?.error, 'Please enter your name.');
  assert.equal(refused('team-quiz', { ...QUIZ, topGap: 'gap-made-up' })?.error, 'Missing quiz result.');
  assert.equal(refused('team-quiz', { ...QUIZ, name: '' })?.error, 'Name and email are required.');
  assert.equal(refused('book-brett', { ...SPEAK, message: 'x'.repeat(21000) })?.status, 413);
  // Line breaks and other control characters never reach an email subject or the CRM.
  assert.equal(lead('ebook', { ...EBOOK, firstName: 'Ma\r\nBcc: x@y.z' }).firstName, 'Ma  Bcc: x@y.z');
});

test('spam: the filter reads every form\u2019s own field names', () => {
  for (const body of [EBOOK, SPEAK, APPLY, QUIZ, WORKBOOK]) assert.equal(spamReasonIn(body), null, body.form_id);
  assert.equal(spamReasonIn({ ...EBOOK, firstName: 'qLpZmXwTyVbNrKs' }), 'random-text-firstName');
  assert.equal(spamReasonIn({ ...SPEAK, message: 'cveyQWXcRnQplXSeWVxDI' }), 'random-text-message');
  assert.equal(spamReasonIn({ ...SPEAK, email: 'bmoore76@team.hollylodge.co' }), 'blocked-domain');
  assert.equal(spamReasonIn({ ...APPLY, full_name: 'RWxHkaUBcnVnHJPjsCHU' }), 'random-text-full_name');
  assert.equal(spamReasonIn({ ...APPLY, company_name: 'xQwErTyUiOpAsDf' }), 'random-text-company_name');
  assert.equal(spamReasonIn({ ...QUIZ, name: 'RWxHkaUBcnVnHJPjsCHU' }), 'random-text-name');
  assert.equal(spamReasonIn({ ...WORKBOOK, email: 'l.e.k.uv.i.m.o.v.u.j353@gmail.com' }), 'gmail-dot-stuffing');
});

test('CRM: a new person (Business = BL), one card in stage NEW, one note on both', async () => {
  const w = world();
  const r = await recordLead(lead('book-brett', SPEAK), w.deps);
  assert.ok(r.ok);
  assert.deepEqual(w.crm.db.people, [{
    id: 'p1', name: { firstName: 'Dana', lastName: 'Reyes' }, emails: { primaryEmail: 'dana@acme.com', additionalEmails: [] }, business: ['BL'],
    phones: { primaryPhoneNumber: '8015550143', primaryPhoneCallingCode: '+1', primaryPhoneCountryCode: 'US', additionalPhones: [] },
  }]);
  assert.deepEqual(w.crm.db.cards, [{ id: 'c2', name: 'BL · Speaking inquiry · Dana Reyes', stage: 'NEW', pointOfContactId: 'p1' }]);
  assert.equal(w.crm.db.notes.length, 1);
  assert.equal(w.crm.db.notes[0].title, 'BL · Speaking inquiry');
  assert.deepEqual(w.crm.db.targets, [{ noteId: 'n3', targetOpportunityId: 'c2' }, { noteId: 'n3', targetPersonId: 'p1' }]);
  assert.ok(w.crm.calls.every((c) => c.auth === 'Bearer test-key'));
  assert.ok(r.ok && r.isNewPerson && r.isNewCard && r.noted);
});

test('CRM: the same email never makes a second person or a second card for the same form', async () => {
  const w = world();
  await recordLead(lead('ebook', EBOOK), w.deps);
  const again = await recordLead(lead('ebook', { ...EBOOK, email: 'MARIA@example.com ' }), w.deps);
  assert.ok(again.ok && !again.isNewPerson && !again.isNewCard && !again.noted);
  assert.equal(w.crm.db.people.length, 1); assert.equal(w.crm.db.cards.length, 1);
  assert.equal(w.crm.db.notes.length, 1, 'a second eBook request says nothing new: no second note');

  // Another form from the same person: same person, a second card.
  await recordLead(lead('team-quiz', { ...QUIZ, name: 'Maria DeLaCruz', email: 'maria@example.com' }), w.deps);
  assert.equal(w.crm.db.people.length, 1);
  assert.deepEqual(w.crm.db.cards.map((c) => c.name), ['BL · Free eBook · Maria DeLaCruz', 'BL · Rockstar Team quiz · Maria DeLaCruz']);
  // A quiz retake is new information: same card, one more note.
  await recordLead(lead('team-quiz', { ...QUIZ, name: 'Maria DeLaCruz', email: 'maria@example.com', topGap: 'gap-hiring' }), w.deps);
  assert.equal(w.crm.db.cards.length, 2); assert.equal(w.crm.db.notes.length, 3);
  // Workbook: "started" then "completed" share one card, each with its own note.
  await recordLead(lead('workbook', WORKBOOK), w.deps);
  await recordLead(lead('workbook', { ...WORKBOOK, event: 'completed' }), w.deps);
  assert.equal(w.crm.db.cards.filter((c) => c.name === "BL · Master's Edge workbook · Lou Park").length, 1);
  assert.match(w.crm.db.notes.at(-1)!.bodyV2.markdown, /Workbook: completed/);
});

test('CRM: one card per person per form, whatever name was typed that time', async () => {
  // The workbook can send "started" before the name is typed (found on the live check, 1 Jan 2027).
  const w = world();
  await recordLead(lead('workbook', { ...WORKBOOK, name: '' }), w.deps);
  assert.deepEqual(w.crm.db.cards.map((c) => c.name), ["BL · Master's Edge workbook · lou@park.io"]);
  assert.deepEqual(w.crm.db.people[0].name, { firstName: '', lastName: '' });
  const done = await recordLead(lead('workbook', { ...WORKBOOK, event: 'completed' }), w.deps);
  assert.ok(done.ok && !done.isNewCard && !done.isNewPerson);
  assert.equal(w.crm.db.cards.length, 1, 'no second card once the name is known');
  assert.deepEqual(w.crm.db.people[0].name, { firstName: 'Lou', lastName: 'Park' }, 'the missing name is filled in');
  assert.equal(w.crm.db.notes.length, 2);
  // "Bob" one day, "Robert" the next: still one card for that form, and the name on file is kept.
  await recordLead(lead('ebook', { ...EBOOK, firstName: 'Bob', lastName: 'Stone', email: 'bob@stone.com' }), w.deps);
  await recordLead(lead('ebook', { ...EBOOK, firstName: 'Robert', lastName: 'Stone', email: 'bob@stone.com' }), w.deps);
  assert.deepEqual(w.crm.db.cards.filter((c) => c.pointOfContactId === w.crm.db.people[1].id).map((c) => c.name), ['BL · Free eBook · Bob Stone']);
  assert.equal(w.crm.db.people[1].name.firstName, 'Bob');
  // A different form from the same person is still its own card.
  await recordLead(lead('book-brett', { ...SPEAK, email: 'bob@stone.com' }), w.deps);
  assert.equal(w.crm.db.cards.filter((c) => c.pointOfContactId === w.crm.db.people[1].id).length, 2);
});

test('CRM: a person already there keeps their name and phone, and is marked BL', async () => {
  const w = world({ people: [{ id: 'old1', name: { firstName: 'Daniela', lastName: 'Reyes' }, emails: { primaryEmail: 'dana@acme.com' }, business: ['TSAI'], phones: { primaryPhoneNumber: '3855550100' } }] });
  const r = await recordLead(lead('book-brett', SPEAK), w.deps);
  assert.ok(r.ok && !r.isNewPerson && r.personId === 'old1');
  assert.equal(w.crm.db.people.length, 1);
  assert.deepEqual(w.crm.db.people[0].business, ['TSAI', 'BL']);
  assert.equal(w.crm.db.people[0].phones.primaryPhoneNumber, '3855550100');
  assert.equal(w.crm.db.people[0].name.firstName, 'Daniela');
  // No number on file: the one they typed fills it. Already BL: nothing to change.
  const w2 = world({ people: [{ id: 'old2', emails: { primaryEmail: 'dana@acme.com' }, business: ['BL'] }] });
  await recordLead(lead('book-brett', SPEAK), w2.deps);
  assert.equal(w2.crm.db.people[0].phones.primaryPhoneNumber, '8015550143');
  const w3 = world({ people: [{ id: 'old3', name: { firstName: 'Maria', lastName: 'D' }, emails: { primaryEmail: 'maria@example.com' }, business: ['BL'] }] });
  await recordLead(lead('ebook', EBOOK), w3.deps);
  assert.equal(w3.crm.calls.filter((c) => c.method === 'PATCH').length, 0);
});

test('CRM: card names', () => {
  assert.equal(cardName(lead('masters-edge-apply', APPLY)), "BL · Master's Edge application · Sam Lee");
  assert.equal(cardName(lead('workbook', { ...WORKBOOK, name: '' })), "BL · Master's Edge workbook · lou@park.io");
  assert.equal(cardName(lead('ebook', { ...EBOOK, firstName: 'Jo "JJ"', lastName: 'O\\Neil' })), 'BL · Free eBook · Jo JJ ONeil');
});

test('note: every answer they gave, and the consent wording', () => {
  const speak = noteMarkdown(lead('book-brett', SPEAK));
  for (const want of [
    'Brand: BL (Brett Lechtenberg)', 'Form: book-brett', 'Where: Book Brett form (brettlechtenberg.com/book-brett)', 'Phone: (801) 555-0143',
    'Organization: Acme Corp', 'Role: Event Planner', 'Event type: Corporate Keynote', 'Tentative date: 2027-05-14', 'Location: Park City, UT',
    'Audience size: 100-250', 'Audience: Sales managers', 'What they want the audience to walk away with: Tools for pressure',
    'Budget range: $5,000 - $10,000', 'How they heard about Brett: Referral', 'Anything else: We need AV details.',
    `Consent: "${CONSENT_LINE}" (shown on the form when they sent it)`,
  ]) assert.ok(speak.includes(want), want);
  const apply = noteMarkdown(lead('masters-edge-apply', APPLY));
  for (const want of ['Company: Lee & Co', 'Role: Founder', 'Annual revenue: $250K - $500K', "How they heard about The Master's Edge: Podcast", '#1 challenge right now: Too many fires', 'A successful outcome after 12 weeks: A calm week', 'Coaching option: Personal Coaching (one-on-one with Brett)'])
    assert.ok(apply.includes(want), want);
  const quiz = noteMarkdown(lead('team-quiz', QUIZ));
  assert.ok(quiz.includes('Rockstar Team quiz: #1 gap is Gap #5: The Vision Gap'));
  assert.ok(quiz.includes('Gap #5: The Vision Gap 3; Gap #3: The Ownership Gap 2'));
  assert.ok(quiz.includes('1. How much real ownership do your team members have? → They do exactly what I say, nothing more'));
  assert.ok(quiz.includes(`Asked for: free PDF of ${BOOK_TITLE}`));
  assert.ok(noteMarkdown(lead('workbook', WORKBOOK)).includes('Consent: "By entering your email you agree to get emails from Brett Lechtenberg. You can unsubscribe at any time."'));
  // An older copy of the page had no consent line: nothing is claimed.
  const old = noteMarkdown(lead('ebook', EBOOK, { consentShown: false }));
  assert.ok(old.includes('Consent: not recorded')); assert.ok(!old.includes(CONSENT_LINE));
});

test('consent: recorded against the CRM person with the form as its source', async () => {
  const w = world();
  const r = await captureLead(lead('ebook', EBOOK), w.deps);
  assert.equal(r.consent, 'granted');
  assert.deepEqual(w.consents, [{ contactId: 'p1', source: 'form:ebook' }]);

  const old = world();
  assert.equal((await captureLead(lead('ebook', EBOOK, { consentShown: false }), old.deps)).consent, 'not-shown');
  assert.equal(old.consents.length, 0, 'no consent line shown, no consent written');

  const unsub = world({ consent: 'kept-unsubscribed' });
  const u = await captureLead(lead('ebook', EBOOK), unsub.deps);
  assert.equal(u.consent, 'kept-unsubscribed');
  assert.match(unsub.outbox.at(-1)!.text, /OK to be emailed: they unsubscribed earlier, so it stays off/);

  const broken = world({ consent: 'throws' });
  const b = await captureLead(lead('ebook', EBOOK), broken.deps);
  assert.equal(b.consent, 'failed'); assert.equal(b.ok, true);
  assert.match(broken.outbox.at(-1)!.subject, /^Action needed: /);
  assert.match(broken.outbox.at(-1)!.text, /Their OK to be emailed did NOT save/);
});

test('emails: wording and links of the four visitor emails', () => {
  const e = ebookEmail(lead('ebook', EBOOK));
  assert.equal(e.subject, 'Your free copy of How to Build a Rockstar Team');
  assert.ok(e.text.startsWith('Hi Maria,\n\n'));
  assert.ok(e.text.includes(BOOK_URL) && e.html.includes(`href="${BOOK_URL}"`));
  assert.ok(e.text.includes(QUIZ_URL) && e.html.includes(`href="${QUIZ_URL}"`));
  assert.ok(e.text.endsWith('Stay sharp,\nBrett Lechtenberg'));

  const q = quizEmail(lead('team-quiz', QUIZ));
  assert.ok(q.text.includes('Hi Pat,'));
  assert.ok(q.text.includes('Your #1 gap: The Vision Gap.'));
  assert.ok(q.text.includes('Where to start: Strategy 15: Communicate the Vision.'));
  assert.ok(q.text.includes(BOOK_URL) && q.html.includes(`href="${BOOK_URL}"`));
  const hiring = quizEmail(lead('team-quiz', { ...QUIZ, topGap: 'gap-hiring' }));
  assert.ok(hiring.text.includes('Your #1 gap: The Hiring Gap.') && hiring.text.includes('Bonus: Hiring a Great Team'));
  assert.ok(quizEmail(lead('team-quiz', { ...QUIZ, topGap: 'gap-ownership' })).html.includes('Give Them Ownership &amp; Control'));

  const s = bookBrettEmail(lead('book-brett', SPEAK));
  assert.equal(s.subject, 'I got your speaking request');
  assert.ok(s.text.includes('speak at your event for Acme Corp. Your request came through.'));
  assert.ok(s.text.includes("- You'll hear back within 48 hours with availability and next steps."));
  assert.ok(s.text.includes(SPEAKING_URL) && s.html.includes(`href="${SPEAKING_URL}"`));
  assert.ok(bookBrettEmail(lead('book-brett', { ...SPEAK, organization: '' })).text.includes('speak at your event. Your request came through.'));

  const a = applyEmail(lead('masters-edge-apply', APPLY));
  assert.equal(a.subject, "I got your Master's Edge application");
  assert.ok(a.text.includes('Hi Sam,') && a.text.includes('- I personally review every application.') && a.text.includes("- You'll hear back within 48 hours with next steps."));

  for (const m of [e, q, s, a]) {
    assert.ok(!/[\u2014\u2013]/.test(m.text), 'no long dashes');
    assert.ok(!/\$\d/.test(m.text), 'never a price');
    assert.ok(!/undefined|null|\{\{/.test(m.text + m.html));
    assert.ok(!/leadconnector|gohighlevel/i.test(m.text + m.html));
  }
  // A name typed with HTML in it is shown as text, never run.
  const x = ebookEmail(lead('ebook', { ...EBOOK, firstName: '<b>Al</b>' }));
  assert.ok(x.html.includes('Hi &lt;b&gt;Al&lt;/b&gt;,') && !x.html.includes('<b>Al'));
});

test('emails off: the visitor gets nothing from this site, Brett gets the notice', async () => {
  for (const [formId, body] of [['ebook', EBOOK], ['team-quiz', QUIZ], ['book-brett', SPEAK], ['masters-edge-apply', APPLY], ['workbook', WORKBOOK]] as const) {
    const w = world({ forms: { [formId]: { emailOn: false, ghlCopy: true } } });
    const r = await captureLead(lead(formId, body), w.deps);
    assert.equal(r.ok, true, formId);
    assert.equal(r.visitorEmail, formId === 'workbook' ? 'none' : 'off', formId);
    assert.equal(w.outbox.length, 1, formId);
    const n = w.outbox[0];
    assert.equal(n.kind, 'notice'); assert.equal(n.to, BRETT_EMAIL); assert.equal(n.replyTo, lead(formId, body).email);
    assert.ok(n.subject.startsWith(`New lead: ${LEAD_FORMS[formId].label}${formId === 'workbook' ? ' (started)' : ''} · `), n.subject);
    assert.equal(w.ghl.length, 1, formId);
  }
});

test('emails on: one email to the visitor, then the notice; a repeat carries the same key', async () => {
  const kinds = { ebook: 'ebook', 'team-quiz': 'quiz', 'book-brett': 'book-brett', 'masters-edge-apply': 'masters-edge-apply' } as const;
  for (const [formId, body] of [['ebook', EBOOK], ['team-quiz', QUIZ], ['book-brett', SPEAK], ['masters-edge-apply', APPLY]] as const) {
    const w = world({ forms: { [formId]: { emailOn: true, ghlCopy: false } } });
    const l = lead(formId, body);
    const r = await captureLead(l, w.deps);
    assert.equal(r.visitorEmail, 'sent', formId); assert.equal(r.ghl, 'off'); assert.equal(w.ghl.length, 0);
    assert.deepEqual(w.outbox.map((m) => m.kind), [kinds[formId], 'notice']);
    const [mail, notice] = w.outbox;
    assert.equal(mail.to, l.email); assert.equal(mail.contactId, 'p1'); assert.equal(mail.replyTo, undefined);
    assert.ok(mail.html && mail.text);
    assert.match(notice.text, /Their email from this site: sent/); assert.match(notice.text, /GoHighLevel copy: off/);
    await captureLead(l, w.deps);
    assert.equal(w.outbox[2].idempotencyKey, mail.idempotencyKey, 'a double click is one email');
    assert.notEqual(mail.idempotencyKey, notice.idempotencyKey);
    assert.match(mail.idempotencyKey, /^lead-[a-z-]+-[0-9a-f]{40}$/);
  }
  const k = (gap: string) => { const m = quizEmail(lead('team-quiz', { ...QUIZ, topGap: gap })); return idempotencyKey('quiz', 'pat@kim.org', m.subject, m.text); };
  assert.notEqual(k('gap-vision'), k('gap-hiring'), 'a retake with a new result still gets its email');
  // The workbook has no email of its own, whatever its switch says.
  const wb = world({ forms: { workbook: { emailOn: true, ghlCopy: false } } });
  assert.equal((await captureLead(lead('workbook', WORKBOOK), wb.deps)).visitorEmail, 'none');
  assert.deepEqual(wb.outbox.map((m) => m.kind), ['notice']);
});

test('a failed visitor email is reported to Brett with the link to send by hand', async () => {
  const w = world({ forms: { ebook: { emailOn: true, ghlCopy: false } }, mailFails: ['ebook'] });
  const r = await captureLead(lead('ebook', EBOOK), w.deps);
  assert.equal(r.visitorEmail, 'failed'); assert.equal(r.ok, true);
  const n = w.outbox.at(-1)!;
  assert.match(n.subject, /^Action needed: New lead: Free eBook · Maria DeLaCruz$/);
  assert.ok(n.text.includes(`Their email from this site did NOT go out (resend 500). Send the book by hand: ${BOOK_URL}`));
});

test('GoHighLevel copy: on, off, its address only from settings, test addresses skipped', async () => {
  const on = world();
  const r = await captureLead(lead('ebook', EBOOK), on.deps);
  assert.equal(r.ghl, 'sent');
  assert.deepEqual(on.ghl, [{ url: 'https://ghl.test/ebook', body: { firstName: 'Maria', lastName: 'DeLaCruz', email: 'Maria@Example.com', tags: ['rockstar ebook'] } }]);

  // Each form goes to its own address, with the fields GoHighLevel has always received.
  const speak = world(); await captureLead(lead('book-brett', SPEAK), speak.deps);
  assert.equal(speak.ghl[0].url, 'https://ghl.test/book-brett');
  const { form_id: _f, hp_leave_blank: _h, _elapsed_ms: _e, ...speakFields } = SPEAK; void _f; void _h; void _e;
  assert.deepEqual(speak.ghl[0].body, speakFields);
  const apply = world(); await captureLead(lead('masters-edge-apply', APPLY), apply.deps);
  assert.equal(apply.ghl[0].url, 'https://ghl.test/apply'); assert.equal(apply.ghl[0].body.tags, 'me-lead, ME - Personal Coaching Interest');
  const quiz = world(); await captureLead(lead('team-quiz', QUIZ), quiz.deps);
  assert.equal(quiz.ghl[0].url, 'https://ghl.test/team');
  assert.deepEqual(quiz.ghl[0].body, {
    email: 'pat@kim.org', firstName: 'Pat Kim', name: 'Pat Kim', contactEmail: 'pat@kim.org', first_name: 'Pat Kim',
    topGap: 'gap-vision', gapName: 'Gap #5: The Vision Gap (Communicate the Vision)', gapTag: 'gap-vision',
    gapScores: [
      'Gap #5: The Vision Gap (Communicate the Vision): 3', 'Gap #3: The Ownership Gap (Ownership & Control): 2',
      'Gap #1: The Recognition Gap (Treat Them Like Rockstars): 1', 'Gap #4: The Feedback Gap (Feedback & Investing in Progress): 1',
      'Gap #2: The Connection Gap (Make Them Feel Like Family): 0', 'Gap #6: The Hiring Gap (Hiring a Great Team): 0',
    ].join('\n'),
    gapAnswers: 'How much real ownership do your team members have?: They do exactly what I say, nothing more',
    bookUrl: BOOK_URL, quizType: 'rockstar-team', source: 'rockstar-team-quiz', timestamp: '2027-01-01T12:00:00.000Z',
  });
  const wb = world();
  await captureLead(lead('workbook', WORKBOOK), wb.deps);
  await captureLead(lead('workbook', { ...WORKBOOK, event: 'completed' }), wb.deps);
  assert.deepEqual(wb.ghl.map((g) => g.url), ['https://ghl.test/wb-started', 'https://ghl.test/wb-completed']);
  const { form_id: _w, ...wbFields } = WORKBOOK; void _w;
  assert.deepEqual(wb.ghl[0].body, wbFields);

  const off = world({ forms: { ebook: { ghlCopy: false } } });
  assert.equal((await captureLead(lead('ebook', EBOOK), off.deps)).ghl, 'off');
  assert.equal(off.ghl.length, 0);

  // Brett's own test addresses leave nothing in GoHighLevel, but show that the address is in place.
  const t = world();
  const tr = await captureLead(lead('ebook', { ...EBOOK, email: 'brett+edgetest-1@brettlechtenberg.com' }), t.deps);
  assert.equal(tr.ghl, 'skipped-test'); assert.equal(t.ghl.length, 0);
  assert.match(t.outbox[0].subject, /^\[TEST\] New lead: /);
  assert.ok(isTestEmail('Brett+EdgeTest-ebook@brettlechtenberg.com') && !isTestEmail('brett@brettlechtenberg.com') && !isTestEmail('brett+edgetest@evil.com'));

  // No address in settings: nothing is posted anywhere, and Brett is told which setting is missing.
  const missing = world();
  missing.deps.env = {};
  const m = await captureLead(lead('ebook', EBOOK), missing.deps);
  assert.equal(m.ghl, 'no-webhook'); assert.equal(missing.ghl.length, 0); assert.equal(m.ok, true);
  assert.match(missing.outbox[0].text, /address is missing from the site settings \(GHL_EBOOK_WEBHOOK_URL\)/);

  const failed = world({ ghlStatus: 500 });
  const f = await captureLead(lead('ebook', EBOOK), failed.deps);
  assert.equal(f.ghl, 'failed'); assert.equal(f.ok, true);
  assert.match(failed.outbox[0].text, /GoHighLevel did not receive its copy/);
});

test('no GoHighLevel address is written in the code', () => {
  for (const file of ['src/content/lead-forms.ts', 'src/lib/lead.ts', 'src/lib/lead-route.ts', 'src/app/api/lead/route.ts', 'src/app/api/ghl-form/route.ts', 'src/app/api/team-lead/route.ts', 'src/app/api/workbook-lead/route.ts'])
    assert.ok(!/leadconnectorhq|msgsndr|webhook-trigger/.test(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')), file);
});

test('the CRM is down: the lead still reaches Brett, and the notice says so', async () => {
  const w = world({ forms: { ebook: { emailOn: true, ghlCopy: false } } });
  w.crm.setDown(true);
  const r = await captureLead(lead('ebook', EBOOK), w.deps);
  assert.equal(r.ok, true); assert.equal(r.crm.ok, false); assert.equal(r.consent, 'no-person');
  assert.deepEqual(w.outbox.map((m) => m.kind), ['ebook', 'notice'], 'the gift email still goes out');
  assert.equal(w.outbox[0].contactId, undefined);
  assert.match(w.outbox[1].subject, /^Action needed: /);
  assert.match(w.outbox[1].text, /TO DO:\n- Your CRM did NOT save it \(Twenty GET \/people 503\)\. Add them by hand\./);
  assert.match(w.outbox[1].text, /Your CRM: NOT saved/);

  // No CRM key at all behaves the same way.
  const noKey = world();
  noKey.deps.twentyKey = '';
  const saved = process.env.TWENTY_API_KEY; delete process.env.TWENTY_API_KEY;
  const nk = await captureLead(lead('ebook', EBOOK), { ...noKey.deps, twentyKey: undefined });
  if (saved !== undefined) process.env.TWENTY_API_KEY = saved;
  assert.equal(nk.crm.ok, false); assert.equal(nk.ok, true);
});

test('everything down: the visitor is told, never a false success', async () => {
  const w = world({ ghlStatus: 500, mailFails: ['notice'] });
  w.crm.setDown(true);
  const r = await captureLead(lead('book-brett', SPEAK), w.deps);
  assert.equal(r.ok, false); assert.equal(r.noticeSent, false);
  // The notice alone is enough for a person to see it.
  const onlyMail = world({ ghlStatus: 500 });
  onlyMail.crm.setDown(true);
  assert.equal((await captureLead(lead('book-brett', SPEAK), onlyMail.deps)).ok, true);
});

test('the notice to Brett lists what they sent', () => {
  const l = lead('book-brett', SPEAK);
  const n = newLeadNotice(l, { crm: { ok: true, personId: 'p', opportunityId: 'c', isNewPerson: true, isNewCard: true, noted: true }, consent: 'granted', ghl: 'sent', visitorEmail: 'off' });
  assert.equal(n.subject, 'New lead: Speaking inquiry · Dana Reyes');
  for (const want of ['Name: Dana Reyes', 'Email: dana@acme.com', 'Phone: (801) 555-0143', 'Form: Speaking inquiry (Book Brett form (brettlechtenberg.com/book-brett))', 'Event type: Corporate Keynote', 'Your CRM: saved (card "BL · Speaking inquiry · Dana Reyes")', 'OK to be emailed: recorded', 'Their email from this site: off for now', 'GoHighLevel copy: sent'])
    assert.ok(n.text.includes(want), want);
  assert.ok(!n.text.includes('TO DO:') && !/\n\n\n/.test(n.text));
});

test('the switches: no form can send the visitor two emails', () => {
  for (const id of Object.keys(LEAD_FORMS) as LeadFormId[]) {
    const f = LEAD_FORMS[id];
    if (!BOTH_ALLOWED.includes(id)) assert.ok(!(f.emailOn && f.ghlCopy), `${id}: its own email and GoHighLevel's copy are both on`);
    // Until the site's own follow-up emails are switched on, the application must keep going to GoHighLevel.
    // When it goes off, set APPLICATION_EMAILS_FROM (src/lib/followup-send.ts) to that day in the same commit.
    if (id === 'masters-edge-apply') assert.equal(f.ghlCopy, true);
    assert.ok(f.consent.includes('Brett Lechtenberg') && /unsubscribe/i.test(f.consent), id);
  }
  assert.deepEqual(BOTH_ALLOWED, ['masters-edge-apply']);
});

test('the live switches after Brett\'s yes on 1 Jan 2027', () => {
  const live = Object.fromEntries((Object.keys(LEAD_FORMS) as LeadFormId[]).map((id) => [id, [LEAD_FORMS[id].emailOn, LEAD_FORMS[id].ghlCopy]]));
  assert.deepEqual(live, {
    ebook: [true, false],
    'team-quiz': [true, false],
    'masters-edge-apply': [true, true],
    'book-brett': [true, false],
    workbook: [false, false],
  });
});

//------------------------------------------------------------------------------
// Follow-Up List at intake (Edge cutover Part B, Stage 3)
//------------------------------------------------------------------------------
const ADDED: FollowupResult = { ok: true, added: 2 };
const TEST_EBOOK = { ...EBOOK, email: 'brett+edgetest-fu1@brettlechtenberg.com' };

test('Follow-Up List: every form hands over who they are, the form, and what they sent', async () => {
  const want = {
    ebook: { email: 'maria@example.com', firstName: 'Maria', lastName: 'DeLaCruz', business: '', personId: 'p1', formId: 'ebook', detail: null },
    'team-quiz': { email: 'pat@kim.org', firstName: 'Pat', lastName: 'Kim', business: '', personId: 'p1', formId: 'team-quiz', detail: 'Quiz: Gap #5: The Vision Gap' },
    'book-brett': { email: 'dana@acme.com', firstName: 'Dana', lastName: 'Reyes', business: 'Acme Corp', personId: 'p1', formId: 'book-brett', detail: null },
    'masters-edge-apply': { email: 'sam@lee.co', firstName: 'Sam', lastName: 'Lee', business: 'Lee & Co', personId: 'p1', formId: 'masters-edge-apply', detail: null },
    workbook: { email: 'lou@park.io', firstName: 'Lou', lastName: 'Park', business: '', personId: 'p1', formId: 'workbook', event: 'started', detail: 'Workbook: started' },
  };
  for (const [formId, body] of [['ebook', EBOOK], ['team-quiz', QUIZ], ['book-brett', SPEAK], ['masters-edge-apply', APPLY], ['workbook', WORKBOOK]] as const) {
    const w = world({ followups: ADDED });
    const r = await captureLead(lead(formId, body), w.deps);
    assert.equal(r.ok, true, formId);
    assert.equal(r.followups, 'added', formId);
    assert.deepEqual(w.scheduled, [want[formId]], formId);
    const notice = w.outbox.at(-1)!;
    assert.equal(notice.kind, 'notice');
    assert.match(notice.text, /\nGoHighLevel copy: sent\nFollow-Up List: added\n\nReply to this email/, formId);
    assert.ok(!notice.subject.startsWith('Action needed'), formId);
  }
  const done = world({ followups: { ok: true, added: 1 } });
  await captureLead(lead('workbook', { ...WORKBOOK, event: 'completed' }), done.deps);
  assert.deepEqual([done.scheduled[0].event, done.scheduled[0].detail], ['completed', 'Workbook: completed']);
});

test('Follow-Up List: someone who already has every step is not added twice, and the notice says so', async () => {
  const w = world({ followups: { ok: true, added: 0 } });
  const r = await captureLead(lead('ebook', EBOOK), w.deps);
  assert.equal(r.followups, 'already');
  assert.match(w.outbox.at(-1)!.text, /\nFollow-Up List: already on it \(no new steps for this form\)\n/);
});

test('Follow-Up List: Brett\'s test addresses are never added, and their notice has no line for it', async () => {
  const w = world({ followups: ADDED });
  const r = await captureLead(lead('ebook', TEST_EBOOK), w.deps);
  assert.equal(r.ok, true);
  assert.equal(r.followups, 'skipped-test');
  assert.deepEqual(w.scheduled, []);
  assert.match(w.outbox.at(-1)!.subject, /^\[TEST\] New lead: /);
  assert.ok(!w.outbox.at(-1)!.text.includes('Follow-Up List'));
});

test('Follow-Up List: a failure never blocks or fails the lead; Brett is told', async () => {
  for (const followups of [{ ok: false, added: 0, error: 'Supabase POST bl_followups 500' }, 'throws'] as const) {
    const w = world({ forms: { ebook: { emailOn: true, ghlCopy: false } }, followups });
    const r = await captureLead(lead('ebook', EBOOK), w.deps);
    const reason = followups === 'throws' ? 'database unreachable' : 'Supabase POST bl_followups 500';
    assert.equal(r.ok, true);
    assert.equal(r.followups, 'failed');
    assert.equal(r.followupsError, reason);
    // Everything else still happened: the person is in the CRM, consent is saved, their email and the notice went.
    assert.equal(r.crm.ok, true); assert.equal(r.consent, 'granted'); assert.equal(r.visitorEmail, 'sent'); assert.equal(r.noticeSent, true);
    assert.deepEqual(w.outbox.map((m) => m.kind), ['ebook', 'notice']);
    assert.ok(w.outbox[1].text.includes(`\nFollow-Up List: NOT added (${reason})\n`));
  }
});

test('Follow-Up List: before the database step is run, the lead and the notice are exactly as they were', async () => {
  const before = world();
  const notSetUp = world({ followups: { ok: false, added: 0, error: 'not set up yet', notSetUp: true } });
  const a = await captureLead(lead('book-brett', SPEAK), before.deps);
  const b = await captureLead(lead('book-brett', SPEAK), notSetUp.deps);
  assert.deepEqual([a.followups, b.followups], ['off', 'not-set-up']);
  assert.equal(b.followupsError, undefined);
  assert.equal(notSetUp.scheduled.length, 1);
  assert.deepEqual(notSetUp.outbox.map((m) => [m.kind, m.to, m.subject, m.text]), before.outbox.map((m) => [m.kind, m.to, m.subject, m.text]));
  assert.ok(!notSetUp.outbox.at(-1)!.text.includes('Follow-Up List'));
  assert.deepEqual({ ...b, followups: 'off' }, a);
});

test('Follow-Up List: the CRM being down does not keep a lead off the list', async () => {
  const w = world({ followups: ADDED });
  w.crm.setDown(true);
  const r = await captureLead(lead('book-brett', SPEAK), w.deps);
  assert.equal(r.crm.ok, false);
  assert.equal(r.followups, 'added');
  assert.equal(w.scheduled[0].personId, null);
  assert.equal(w.scheduled[0].email, 'dana@acme.com');
  assert.match(w.outbox.at(-1)!.text, /Your CRM: NOT saved[\s\S]*Follow-Up List: added/);
});

test('Follow-Up List: wired to the real store, a speaking inquiry becomes its two touches and its two automatic emails in bl_followups', async () => {
  const posts: { url: string; rows: Row[] }[] = [];
  const db = (async (url: string, init?: RequestInit) => {
    const rows = JSON.parse(String(init?.body)) as Row[];
    posts.push({ url: String(url), rows });
    return new Response(JSON.stringify(rows), { status: 201 });
  }) as unknown as typeof fetch;
  const w = world();
  w.deps.scheduleFollowups = (l) => scheduleLead({ ...l, leadOn: '2027-01-04' }, { fetch: db, supabaseUrl: 'https://db.example', supabaseKey: 'service-key' });
  const r = await captureLead(lead('book-brett', SPEAK), w.deps);
  assert.equal(r.followups, 'added');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, 'https://db.example/rest/v1/bl_followups?on_conflict=email,step_key');
  assert.deepEqual(posts[0].rows.map((x) => [x.email, x.first_name, x.last_name, x.business, x.person_id, x.form_id, x.step_key, x.channel, x.lead_on, x.due_on]), [
    ['dana@acme.com', 'Dana', 'Reyes', 'Acme Corp', 'p1', 'book-brett', 'speaking-day1-reply', 'personal', '2027-01-04', '2027-01-05'],
    ['dana@acme.com', 'Dana', 'Reyes', 'Acme Corp', 'p1', 'book-brett', 'speaking-day7-checkin', 'personal', '2027-01-04', '2027-01-11'],
    ['dana@acme.com', 'Dana', 'Reyes', 'Acme Corp', 'p1', 'book-brett', 'f6-speaking-day4', 'email', '2027-01-04', '2027-01-08'],
    ['dana@acme.com', 'Dana', 'Reyes', 'Acme Corp', 'p1', 'book-brett', 'f7-speaking-day12', 'email', '2027-01-04', '2027-01-16'],
  ]);
  // The table is not there yet: the real store says so and the lead goes through untouched.
  const missing = world();
  missing.deps.scheduleFollowups = (l) => scheduleLead(l, {
    fetch: (async () => new Response(JSON.stringify({ code: 'PGRST205' }), { status: 404 })) as unknown as typeof fetch, supabaseUrl: 'https://db.example', supabaseKey: 'service-key',
  });
  const m = await captureLead(lead('book-brett', SPEAK), missing.deps);
  assert.deepEqual([m.ok, m.followups, m.noticeSent], [true, 'not-set-up', true]);
});

test('the intake stays loadable by node --test, and the site hands it the Follow-Up List', () => {
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  for (const file of ['src/lib/lead.ts', 'src/lib/followups.ts', 'src/lib/followups-store.ts', 'src/lib/followups-sweep.ts'])
    assert.ok(!/from\s+['"]@\//.test(read(file)), `${file} must not import from '@/'`);
  assert.match(read('src/lib/lead-route.ts'), /scheduleFollowups: \(l\) => scheduleLead\(l\)/);
});
