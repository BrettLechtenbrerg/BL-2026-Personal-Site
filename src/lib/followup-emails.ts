//==============================================================================
// The twelve automatic follow-up emails, F1 to F12 (Edge cutover Part B, Stage 4)
//==============================================================================
// Wording OK'd by Brett on 1 Jan 2027, word for word from
// docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md. scripts/followup-emails-unit-test.ts
// reads that page and fails if a subject, a sentence or a link here drifts from
// it. Change the page and get Brett's yes first, then change this file.
//
// Words only: who gets which email and when is in followups.ts (the days) and
// followup-send.ts (who is skipped, the footer, the send).
// Pure: no database, no '@/' imports, so node --test loads it.
//==============================================================================

import { QUIZ_URL, SIGN_OFF, compose, type Block } from './lead.ts';
import { BOOK_TITLE, QUIZ_GAPS, SITE, type QuizGapId } from '../content/lead-forms.ts';
import { isEmailStep, type EmailStepKey, type FollowupRow } from './followups.ts';

// The "Talk With Brett" booking page (links.booking in src/lib/utils.ts; the unit test checks they match).
export const BOOKING_URL = 'https://calendar.app.google/z7Zr68hMH8KqZpwB9';
export const PROGRAM_URL = `${SITE}/masters-edge-program`;
export const WORKBOOK_URL = `${SITE}/masters-edge/workbook`;

const NO_PITCH = 'It is free, with no pitch and no pressure.';
const ONE_LINE = 'A one-line reply is perfect.';
const STRIP_QUESTION = '"What do I actually know to be true, and what am I just assuming?"';
const KEEP_CUTTING = 'Keep cutting until you reach the real problem.';

const change = (walkingIn: string, walkingOut: string): Block => ({ bullets: [`**Walking in:** ${walkingIn}`, `**Walking out:** ${walkingOut}`] });

/** F4: the one step for each #1 gap, taken from that gap's part of the book. */
export const GAP_STEPS: Record<QuizGapId, string> = {
  'gap-recognition': 'Pick one person, name one specific thing they did well, and tell them in those words.',
  'gap-connection': 'Ask one person on your team a question that shows you care, and remember the answer.',
  'gap-ownership': 'Give one person a project of their own, set the boundaries, and ask their opinion.',
  'gap-feedback': 'Start one day by making sure everyone knows what they are supposed to do, and end it with feedback.',
  'gap-vision': 'Tell your team where the business is going and how you plan to get there, then let each person find their place in it.',
  'gap-hiring': 'Write down exactly how someone on your team earns their next pay raise, and tell them.',
};

/** "The Vision Gap", as the quiz result screen and the instant quiz email name it. */
export const gapName = (gap: QuizGapId) => QUIZ_GAPS[gap].label.replace(/^Gap #\d: /, '');

/** The row's `detail` ("Quiz: Gap #5: The Vision Gap", saved at intake) → the gap. null = no quiz result on the row. */
export function gapFromDetail(detail: string | null | undefined): QuizGapId | null {
  const found = (Object.keys(QUIZ_GAPS) as QuizGapId[]).find((id) => detail?.trim() === `Quiz: ${QUIZ_GAPS[id].label}`);
  return found ?? null;
}

type Body = (p: { gap: QuizGapId | null }) => Block[];
const needGap = (gap: QuizGapId | null): QuizGapId => {
  if (!gap) throw new Error('No quiz result on this row');
  return gap;
};

const EMAILS: Record<EmailStepKey, { subject: string; body: Body }> = {
  'f1-ebook-day3': {
    subject: 'One strategy to try with your team this week',
    body: () => [
      `A few days ago you asked for ${BOOK_TITLE}.`,
      'Fifteen strategies is a lot to start at once.',
      'Here is the one I would start with.',
      'Strategy 8: thank them, and be specific with your praise.',
      '"Good job" is easy to say and easy to forget.',
      '"Great job with X" tells a person you saw the work.',
      'Here is how to try it this week:',
      { steps: ['Pick one person on your team.', 'Name one specific thing they did well.', 'Tell them, in those words.'] },
      'Here is what changes for a team led this way:',
      change('good work that mostly goes unnoticed.', 'people who know their work is seen.'),
      'Everyone wants to feel that the work they do is appreciated.',
      'Who on your team has earned that thank-you this week?',
    ],
  },
  'f2-ebook-day10': {
    subject: 'Which part of the book should you read first?',
    body: () => [
      'The book has fifteen strategies, and no team needs all of them at once.',
      'The free Rockstar Team quiz finds the one gap that is costing your team the most.',
      'It is six quick questions and takes about two minutes.',
      "At the end you see your team's #1 gap and the part of the book written for it.",
      'Here is what that changes:',
      change('fifteen good ideas and no clear place to begin.', 'one gap, one part of the book, one place to start.'),
      { before: '', link: 'Take the free Rockstar Team quiz', url: QUIZ_URL },
    ],
  },
  'f3-ebook-day21': {
    subject: 'One idea to keep from the book',
    body: () => [
      'This is my last note about the book.',
      'If you keep one idea from it, I hope it is this one.',
      'Your customers will be treated the same way you treat your team.',
      'Here is what that changes for an owner:',
      change('the customer experience and the team as two separate problems.', 'one problem, and a clear place to start: the team.'),
      'You already care about your people, or you would not have asked for the book.',
      { before: 'If it would help to talk through what your team needs most, you can ', link: 'pick a time to talk with me here', after: '.', url: BOOKING_URL },
      NO_PITCH,
      'Either way, I wish you and your team well.',
    ],
  },
  'f4-quiz-day3': {
    subject: 'One step for your #1 team gap',
    body: ({ gap }) => [
      `A few days ago the Rockstar Team quiz showed your #1 gap: ${gapName(needGap(gap))}.`,
      'Knowing the gap is a good start.',
      'One small step with your team is what begins to close it.',
      'Here is the one I would start with.',
      GAP_STEPS[needGap(gap)],
      `You will find more like it in the part of the book written for this gap, ${QUIZ_GAPS[needGap(gap)].chapter}.`,
      'Here is what changes when you take that step:',
      change('a gap with a name.', 'one thing done about it, this week.'),
      'Which day this week will you try it?',
      ONE_LINE,
    ],
  },
  'f5-quiz-day10': {
    subject: 'Before anyone gives you advice about your team',
    body: ({ gap }) => [
      'This is my last note about your quiz result.',
      `The quiz named your #1 gap: ${gapName(needGap(gap))}.`,
      'Six questions can name a gap.',
      "They can't show how it plays out on your team.",
      'I often say that prescription without diagnosis is malpractice.',
      'So before I give anyone advice, I ask four things:',
      { steps: ['Where are you now?', 'Where do you want to be?', 'What tools do you already have?', 'What is the gap in the middle?'] },
      'Here is what answering them is built to do:',
      change('a name for the gap.', 'a clear picture of that gap on your own team.'),
      { before: 'If you would like to talk through your result with me, you can ', link: 'pick a time here', after: '.', url: BOOKING_URL },
      NO_PITCH,
      'Either way, I wish you and your team well.',
    ],
  },
  'f6-speaking-day4': {
    subject: 'One sentence that sharpens your event',
    body: () => [
      'Thank you again for thinking of me for your event.',
      'The form asked what you want your audience to walk away with.',
      'Here is one way to sharpen that answer, whoever is on your stage.',
      'Finish this sentence: "On Monday, my people will ______."',
      'It is easy to plan an event around a topic.',
      'That one sentence plans it around what your people will do next.',
      'Here is what it changes:',
      change('a date, a room and a topic.', 'one clear thing your people will use after the event ends.'),
      'How would you finish that sentence for your audience?',
      ONE_LINE,
    ],
  },
  'f7-speaking-day12': {
    subject: 'A last note about your event',
    body: () => [
      'This is my last note for now about your event.',
      'Plans change and dates move, and that is completely fine.',
      'Every talk I give is customized for the people in the room.',
      'That starts with a brief call about your audience, your goals and your vision for the event.',
      'Here is what that call is for:',
      change("a speaker's name and a topic.", 'a clear picture of how a talk could fit your people.'),
      { before: 'If your event is still ahead, you can ', link: 'pick a time for that call here', after: '.', url: BOOKING_URL },
      'If your plans have changed, no reply is needed.',
      'Either way, I wish you a great event.',
    ],
  },
  'f8-apply-day4': {
    subject: 'One question for your #1 challenge',
    body: () => [
      "Your application to The Master's Edge Program asked for the #1 challenge you are facing right now.",
      'Here is one question to put to that challenge this week.',
      STRIP_QUESTION,
      KEEP_CUTTING,
      'Here is how to try it:',
      { steps: ['Write down the problem as you see it today.', 'Write down the assumption underneath it.', 'Write the real problem in one sentence.'] },
      'This is First Principles thinking, and it is where the program begins.',
      'Here is what it changes:',
      change('the problem everyone assumed.', 'the real one, in one sentence.'),
      'What did your one sentence turn out to be?',
      ONE_LINE,
    ],
  },
  'f9-apply-day10': {
    subject: 'How the 12 weeks are built',
    body: () => [
      { before: 'Here is how the 12 weeks of ', link: "The Master's Edge Program", after: ' are built.', url: PROGRAM_URL },
      {
        steps: [
          '**Clarify** (weeks 1 to 4). See where your time, energy, attention and leadership are being drained.',
          '**Simplify** (weeks 5 to 8). Build cleaner systems for decisions, leadership and execution.',
          '**Maximize** (weeks 9 to 12). Create the conditions for deeper focus and for staying steady when pressure rises.',
        ],
      },
      'Every week builds on the last.',
      'Here is what the program is designed to change:',
      change('scattered and reactive, with a business that depends on you more than it should.', 'clear and structured, with a new way of running your week.'),
      'Which of the three would help you most right now?',
      'A one-word reply is perfect.',
    ],
  },
  'f10-apply-day21': {
    subject: 'The first step is a conversation',
    body: () => [
      "This is my last note for now about your application to The Master's Edge Program.",
      'The first step is always a conversation.',
      'No pitch and no pressure.',
      'We talk about where you are, where you want to go, and whether the program is the right next step.',
      'Here is what that conversation is for:',
      change('wondering whether this is the right fit.', 'knowing, one way or the other.'),
      { before: 'If we have not talked yet, you can ', link: 'pick a time here', after: '.', url: BOOKING_URL },
      'Either way, I wish you well with the work ahead.',
    ],
  },
  'f11-workbook-day3': {
    subject: 'Your workbook, and the Week 1 habit',
    body: () => [
      "A few days ago you started The Master's Edge workbook.",
      'If you do one thing with it this week, make it the Week 1 habit.',
      'It is called Strip & Aim.',
      'Each morning, before email, take your biggest challenge and ask one question.',
      STRIP_QUESTION,
      KEEP_CUTTING,
      'Then name the one target it points to.',
      'Here is what that habit changes:',
      change('a morning that starts in the inbox.', 'a morning that starts on your real target.'),
      'Your answers save on the device you used, so you can pick up where you left off.',
      { before: '', link: 'Open your workbook', url: WORKBOOK_URL },
    ],
  },
  'f12-workbook-done-day7': {
    subject: 'Your first weekly review',
    body: () => [
      "A week ago you saved your copy of The Master's Edge workbook.",
      'The workbook has a last page.',
      'The habit from Week 4 keeps going.',
      'It is the Three-Part Review, and this week is a good time for your first one.',
      'Once a week, ask three questions:',
      {
        steps: [
          '**Mindset:** am I focused, resilient and confident on my real target?',
          '**Skillset:** which one capability am I sharpening?',
          '**Systems:** is my environment serving the work or sabotaging it?',
        ],
      },
      'The pieces stack, so the weakest one caps the whole system.',
      'Here is what the weekly review changes:',
      change('four weeks of good work.', 'one weekly habit that keeps it going.'),
      { before: 'If you would like to talk through your weakest area and your 30-day move, you can ', link: 'pick a time here', after: '.', url: BOOKING_URL },
    ],
  },
};

/** "F4" for 'f4-quiz-day3': the email's number on the page Brett approved. */
export const emailNumber = (step: EmailStepKey) => `F${step.slice(1, step.indexOf('-'))}`;
export const emailSubject = (step: EmailStepKey) => EMAILS[step].subject;
/** The two quiz emails name the person's #1 gap, so they need the quiz result on the row. */
export const needsQuizGap = (step: string) => step === 'f4-quiz-day3' || step === 'f5-quiz-day10';

export interface FollowupMail {
  number: string;
  subject: string;
  text: string;
  html: string;
}

/** The email for one row, without the footer (followup-send.ts adds the unsubscribe link and the mailing address). */
export function followupEmail(row: Pick<FollowupRow, 'step_key' | 'first_name' | 'detail'>): FollowupMail {
  if (!isEmailStep(row.step_key)) throw new Error(`Not an automatic email: ${row.step_key}`);
  const { subject, body } = EMAILS[row.step_key];
  // No first name on the row: the same "Hi there" the Follow-Up List's text messages use.
  const hi = `Hi ${row.first_name?.trim() || 'there'},`;
  return { number: emailNumber(row.step_key), ...compose(subject, [hi, ...body({ gap: gapFromDetail(row.detail) }), SIGN_OFF]) };
}
