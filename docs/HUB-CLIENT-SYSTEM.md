# BL Power Hub: the client system (Edge cutover Part B, Stages 3 and 4)

Built 1 Jan 2027 on branch `wip/2027-01-01-bl-client-system`, ported from TSAI-Site's client system and fitted to
brettlechtenberg.com. Stage 4 (branch `wip/2027-01-02-bl-followup-emails`) added the twelve automatic follow-up
emails. Five pieces, all behind the hub login:

| Piece | Page | What it does |
|---|---|---|
| Follow-Up List | `/hub/follow-ups` | Every new lead gets a short schedule of **personal** touches. Done, Skip, Undo, Stop all. |
| Automatic emails | section on `/hub/follow-ups` | Twelve emails (F1 to F12) the site sends on set days. **Off** until `BL_FOLLOWUP_EMAILS=on` and `BL_MAILING_ADDRESS` is set. |
| Client Journey | `/hub/journey` | Each person from first contact to ongoing client: 7 steps, 100 points. Read-only. |
| Upgrade Invitations | `/hub/upgrades` | Who is ready for the next offer, and each invitation step by step. |
| Reports | email + preview | A daily and a weekly summary to Brett. **Off** until `BL_REPORTS=on`. |

**Nothing goes live until the one SQL paste is run** (see "The database step"). Until then each page shows one
sentence ("The database tables for this page are not set up yet."), leads come in exactly as before, and the Budget
page behaves exactly as before.

## Follow-Up List

A lead is put on the list the moment a form is sent (`captureLead` in `src/lib/lead.ts` calls `scheduleFollowups`,
wired in `src/lib/lead-route.ts`). A problem here never blocks or fails a lead; test addresses are skipped. The
notice Brett gets for a new lead has one more line ("Follow-Up List: added").

**Alert on Brett's iPhone (2 Jan 2027):** a speaking request (`book-brett` only) also buzzes his phone through the
Pushover app: name, organization, tentative date. Code: `src/lib/phone-alert.ts`, called from `captureLead`. Off until
`PUSHOVER_APP_TOKEN` and `PUSHOVER_USER_KEY` are set in Vercel (Production); `bash ~/dev/daily-briefing/phone-alert-setup.sh`
asks Brett for both, hidden. If it fails, the emails still go and the notice says "Alert on your phone: NOT sent".
Planner replies in his inbox are watched from the iMac: `~/dev/daily-briefing/reply-watch.mjs`.

Personal touches by form (days after the lead came in). The automatic emails on the same schedule are in the next
section:

| Form | Day 1 | Day 7 | Day 14 |
|---|---|---|---|
| `book-brett` (speaking request) | Personal reply to the speaking request | Check-in | |
| `masters-edge-apply` (application) | Personal reply to the application | Check-in | Check-in |
| `ebook`, `team-quiz` | Personal welcome | | Personal check-in |
| `workbook`, finished | Congratulate them on finishing the workbook | | |
| `workbook`, started | | | Personal check-in |

- One schedule per person per step: a second form only adds steps they do not already have.
- Done asks what happened; "Not interested" stops the rest. Every click is stamped with "Brett" and kept in the row's history. Rows are never deleted.
- A lead found late does not get a pile of stale touches: anything more than 2 days past is skipped, except the latest one.
- Leads before 1 Jan 2027 (`FRESH_START`) are left alone.
- **Text and Call buttons:** the phone comes from Twenty (People, Phones). Text opens Messages on the iPhone or Mac with a message filled in; Brett presses Send. No phone on file: type one and it is saved in Twenty (only when Twenty has none).
- **"Check Twenty for new leads"** and the daily cron run the sweep: every `BL · …` card made in the last 35 days gets its schedule if it has none. Twenty is only read.

## Automatic follow-up emails (Stage 4)

Twelve short emails, F1 to F12, fill the days between the instant email and Brett's personal touches. **Brett
approved the wording on 1 Jan 2027, exactly as written in `docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md`.** The words live in
`src/lib/followup-emails.ts`; `scripts/followup-emails-unit-test.ts` reads that page and fails if a subject, a
sentence or a link in the code differs from it. To change wording: change the page, get Brett's yes, then change the
code.

| Form | Emails (day after the form) |
|---|---|
| Free eBook | F1 day 3, F2 day 10, F3 day 21 |
| Rockstar Team quiz | F4 day 3 (six versions, one per #1 gap), F5 day 10 |
| Speaking inquiry | F6 day 4, F7 day 12 |
| Master's Edge application | F8 day 4, F9 day 10, F10 day 21 |
| Workbook, started | F11 day 3 |
| Workbook, completed | F12 day 7 |

Each email is a row in `bl_followups` with `channel = 'email'` (step keys `f1-ebook-day3` to
`f12-workbook-done-day7`), added when the form comes in, or by the sweep. No new table and no new SQL.

**The two settings (Vercel env).** Nothing is sent unless both are right:

- `BL_FOLLOWUP_EMAILS` must be exactly `on`. Anything else, or missing, is off.
- `BL_MAILING_ADDRESS` must hold a postal address (US law wants one on promotional email). It is never written in code
  and never made up.

**Fail closed.** Nothing is sent unless all of these hold: the switch is on; the mailing address is set; the
unsubscribe link can be made (`UNSUBSCRIBE_HMAC_SECRET`); and that person's OK to be emailed was looked up in
`contact_consent` and the answer was yes. A lookup that fails is never read as a yes or a no: the email waits for the
next run.

**Every email** goes through the same Resend helper as the instant emails (same From, same Reply-To), carries a
footer in the text and the HTML with the person's own unsubscribe link and the mailing address, has the
`List-Unsubscribe` and one-click headers (`/api/unsubscribe` takes GET and POST), and is logged in `hub_messages`
with `sent_by` `followup:<step key>`.

**Who is skipped.** A skipped email is marked `skipped` with the reason in its note. It is never deleted.

- Standing list, for all twelve: no OK to be emailed on file, or unsubscribed; Brett pressed "Stop all" for them or
  marked them "Not interested"; the lead came in before 1 Jan 2027; a test address; no CRM record (their OK cannot be
  looked up).
- F1, F2, F3: anyone who took the quiz (they get the quiz set instead).
- F3, F5, F12: anyone who booked a call.
- F6, F7, F10: anyone Brett marked "Talked with them" or "Booked a call".
- F11: anyone who has saved the finished workbook.
- F4, F5: skipped when no quiz result was saved with the lead (a quiz lead found only by the sweep).
- F8, F9, F10: anyone who applied before 2 Jan 2027 (`APPLICATION_EMAILS_FROM`), while GoHighLevel still got the
  application. (The old rule that held these three while a form's GoHighLevel copy was on went in Stage 6, with the
  GoHighLevel copy code.)
- **The 3-day rule:** an email more than 3 days late is skipped, never sent late.

**The send.** Once a day from the cron, at most **40 emails a run**; the rest wait for the next run. Each row is
claimed first (`pending` to `sending`, only if it is still as the run read it), so two runs can never both send it,
and a click on the Follow-Up List made in the meantime is never written over. A send that fails is tried again on
later runs, up to 3 tries, still under the 3-day rule; after 3 it stays `failed` with its error. A send that was
started and never finished is marked failed and not tried again, so it can never go twice.

**On the page.** `/hub/follow-ups` has a section "Automatic emails": one line saying whether they are on or why not
("switched off", "no mailing address set"), what is coming in the next 7 days, and what was sent or skipped in the
last 7 days with the reason. They never appear among the personal touches, and they never count in the Client
Journey score. "Stop all follow-ups" closes a person's waiting emails too.

**Preview, never sends**, behind the hub login: `/api/hub/followup-emails?step=F1` (up to `F12`). Add
`&gap=gap-hiring` for F4 and F5 (`gap-recognition`, `gap-connection`, `gap-ownership`, `gap-feedback`, `gap-vision`,
`gap-hiring`), `&first=Dana` for the sample first name, `&format=html` to see the email itself. The footer shows the
real mailing address if it is set, else "[mailing address not set]", and a placeholder unsubscribe link.

**GoHighLevel.** Since Stage 4 (2 Jan 2027) no form sends GoHighLevel a copy: the application's GoHighLevel emails
are replaced by F8 to F10. The GoHighLevel copy code was removed in Stage 6, with the three old form routes
(`/api/ghl-form`, `/api/team-lead`, `/api/workbook-lead`); every form posts to `/api/lead`.

## Client Journey

| # | Step | Points | Earned when |
|---|---|---|---|
| 1 | First contact | 10 | Came in through a form, a payment or the Academy |
| 2 | Follow-ups | 15 | The personal touches due so far are done (part points for part done). Automatic emails never count |
| 3 | Call | 20 | A call booked with Brett (a follow-up outcome or an upgrade invitation) |
| 4 | First purchase | 20 | A first counted payment linked to them |
| 5 | Engaged | 10 | Has a paid Academy course, or 2 or more counted payments |
| 6 | Upgrade invitation | 10 | Invited to the next step |
| 7 | Ongoing client | 15 | Counted payments in 2 or more different months, or a signed upgrade |

A counted payment is not voided, is money in (not a refund) and is not filed as "Not BL business". Academy access
counts when it is to a paid course (sources `stripe`, `legacy`, `admin`); free access and admin logins do not count.
If the Academy tables cannot be read, the pages still work with "no Academy data".

## Upgrade Invitations

**Ready** = (at least one counted payment linked to them **or** Academy access for 60 days or more) **and** Brett's
"good fit" tick. Not ready can still be invited with a note saying why.

Offers: `coaching` (Individual Coaching), `masters_edge` (The Master's Edge Program), `ai_advisory` (AI Advisory),
`speaking` (Speaking or training). Suggested offer, from their latest coaching or consulting payment:

| Their latest such payment | Suggested |
|---|---|
| Individual or Group Coaching | The Master's Edge Program |
| Company or Hourly Consulting | AI Advisory |
| Neither (Academy or other income only) | Individual Coaching |

Steps: invited → call set → call held → proposal sent → result (Signed, Not yet, Said no). Undo takes back the last
step; Cancel closes an invitation and keeps it on record. One open invitation per person.

## Reports

- **Daily**, Tuesday to Saturday mornings, about the day before: new leads, automatic emails sent and how many are waiting, touches done, touches due and not done, calls booked, upgrade steps, payments.
- **Weekly**, Monday mornings: last week (with the automatic emails sent, counted by email) and the week ahead.
- Names, sources and step names only. **No email addresses or phone numbers** (a safety net also blanks any that slip into a note).
- Switches (Vercel env): `BL_REPORTS=on` turns them on (anything else is off). `BL_REPORT_TO` is who gets them (default `brett@brettlechtenberg.com`; commas for more than one).
- `bl_report_sends` stops the same report going twice.
- Preview without sending, behind the hub login: `/api/hub/reports?kind=daily|weekly&date=YYYY-MM-DD` (add `&format=html` to see the email itself).

## Budget page: linking payments to people

The Journey and the readiness rule need to know whose payment each one is. `bl_budget_entries.payer_email` holds it:

- Stripe payments fill it in themselves (card details, then the customer, then the receipt address). The first budget cron after the SQL paste looks back to 1 Nov 2026 once so older payments get theirs.
- Adding a check, transfer or cash payment: the optional **"Their email"** field.
- Any payment: **"Link to person"** (or "Change person") under the payer's name.
- An email typed by hand is never overwritten by Stripe. One limit: if you clear the email on a Stripe payment, the next Stripe check fills it back in.
- Until the column exists, the field and the button are hidden and everything else on the page works as before (`payerEmailReady` in `src/lib/budget-db.ts`; it picks the column up within a minute of the paste).

## The database step (one paste, by Brett)

`supabase/migrations/20270101210000_create_bl_client_system.sql`, pasted into the Supabase SQL editor. New things
only, safe to run twice, and it ends with one row that should say **all good**:

- `bl_followups`: one row per touch per lead, `(email, step_key)` unique.
- `bl_upgrades`: one row per invitation; one open invitation per person.
- `bl_upgrade_fit`: Brett's "good fit" tick per person.
- `bl_report_sends`: which report went on which day.
- `bl_budget_entries.payer_email`: the new column.

All four tables have row level security on and are closed to the public keys; only the site's service role reads or
writes them. Check afterwards without changing anything: `node scripts/client-system-db-check.mjs` (prints "all good"
or what is missing).

## Cron

`/api/cron/client-system`, daily at **14:30 UTC** (7:30 AM Utah in winter, 8:30 AM in summer), in `vercel.json`. It
runs half an hour after the budget cron's Stripe check so the daily report sees yesterday's late payments. It needs
`CRON_SECRET` and refuses to run without it. It does the sweep, then the automatic emails that are due (only when
`BL_FOLLOWUP_EMAILS=on` and `BL_MAILING_ADDRESS` is set), then the reports (only when `BL_REPORTS=on`). Each step has
its own try/catch, so one failing never stops the others; the answer and the log line show `sweep`, `followupEmails`
(the numbers, or the one reason nothing ran) and `reports`.

## Files

| Piece | File |
|---|---|
| Rules (pure, tested) | `src/lib/followups.ts`, `journey.ts`, `upgrades.ts`, `bl-reports.ts`, `budget-link.ts` |
| Automatic emails: the words, the rules and the send (pure, tested) | `src/lib/followup-emails.ts`, `followup-send.ts` |
| Automatic emails: the real database, consent and sender | `src/lib/followup-send-live.ts`, `messaging/consent.ts`, `messaging/resend.ts` |
| Saving the schedule, the sweep | `src/lib/followups-store.ts`, `followups-sweep.ts` |
| Loaders, report sending, phone lookup | `src/lib/client-db.ts`, `bl-reports-live.ts`, `text-phones.ts` |
| API (hub login) | `src/app/api/hub/followups`, `journey`, `upgrades`, `reports`, `followup-emails` (preview) |
| Cron | `src/app/api/cron/client-system/route.ts` |
| Pages | `src/app/hub/follow-ups`, `journey`, `upgrades`; shared pieces `src/components/hub/client/api.tsx` |
| Menu | `src/components/hub/HubShell.tsx` |

## Tests

```
for f in scripts/*unit-test*.ts; do node --test --experimental-strip-types "$f" || break; done
npx tsc --noEmit
```

The client system's own files: `followups-unit-test.ts`, `journey-unit-test.ts`, `upgrades-unit-test.ts`,
`bl-reports-unit-test.ts`, `followup-emails-unit-test.ts` (the wording against the approved page, the days, every
skip rule, fail closed, the footer, no double send, the cap, late, retry, claim, the preview), plus the Follow-Up List
cases in `lead-unit-test.ts` and the `payer_email` cases in `budget-unit-test.ts`. They use stand-ins: no real
database, CRM or email.

## Not built yet

- A quiz lead found only by the sweep has no quiz result on its row, so it gets neither F4 nor F5 (and, as a quiz
  taker, not the eBook set either).
- A lead saved while the CRM was down has no CRM record on its row, so its automatic emails are skipped (their OK to
  be emailed cannot be looked up).
- Two sets can overlap for one person (an eBook reader who also applies): each set runs on its own days.
- No stop list for texts: these are one-to-one texts from Brett's own phone.
- A workbook lead found only by the sweep gets the day 14 check-in (a card's name does not say whether the workbook was finished).
