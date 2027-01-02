// Unit tests for the automatic follow-up emails (src/lib/followup-emails.ts, followup-send.ts, and their days in followups.ts):
//   node --test --experimental-strip-types scripts/followup-emails-unit-test.ts
// The wording tests read the page Brett approved (docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md), so the code cannot drift from it.
// Stand-ins only: no database, no Twenty, no email leaves this file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BOOKING_URL, GAP_STEPS, emailNumber, emailSubject, followupEmail, gapFromDetail, gapName } from '../src/lib/followup-emails.ts';
import { EMAIL_LATE_DAYS, STEPS, addDays, buildSchedule, emailStepsFor, isEmailStep, type EmailStepKey, type FollowupRow, type StepKey } from '../src/lib/followups.ts';
import { applyEmail, bookBrettEmail, ebookEmail, quizEmail, type Lead } from '../src/lib/lead.ts';
import { QUIZ_GAPS, type QuizGapId } from '../src/content/lead-forms.ts';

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
