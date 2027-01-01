# BL Power Hub: the client system (Edge cutover Part B, Stage 3)

Built 1 Jan 2027 on branch `wip/2027-01-01-bl-client-system`, ported from TSAI-Site's client system and fitted to
brettlechtenberg.com. Four pieces, all behind the hub login:

| Piece | Page | What it does |
|---|---|---|
| Follow-Up List | `/hub/follow-ups` | Every new lead gets a short schedule of **personal** touches. Done, Skip, Undo, Stop all. |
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

Schedule by form (days after the lead came in; all are personal touches, nothing is sent automatically):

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

## Client Journey

| # | Step | Points | Earned when |
|---|---|---|---|
| 1 | First contact | 10 | Came in through a form, a payment or the Academy |
| 2 | Follow-ups | 15 | The touches due so far are done (part points for part done) |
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

- **Daily**, Tuesday to Saturday mornings, about the day before: new leads, touches done, touches due and not done, calls booked, upgrade steps, payments.
- **Weekly**, Monday mornings: last week and the week ahead.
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
`CRON_SECRET` and refuses to run without it. It does the sweep, then the reports (only when `BL_REPORTS=on`).

## Files

| Piece | File |
|---|---|
| Rules (pure, tested) | `src/lib/followups.ts`, `journey.ts`, `upgrades.ts`, `bl-reports.ts`, `budget-link.ts` |
| Saving the schedule, the sweep | `src/lib/followups-store.ts`, `followups-sweep.ts` |
| Loaders, report sending, phone lookup | `src/lib/client-db.ts`, `bl-reports-live.ts`, `text-phones.ts` |
| API (hub login) | `src/app/api/hub/followups`, `journey`, `upgrades`, `reports` |
| Cron | `src/app/api/cron/client-system/route.ts` |
| Pages | `src/app/hub/follow-ups`, `journey`, `upgrades`; shared pieces `src/components/hub/client/api.tsx` |
| Menu | `src/components/hub/HubShell.tsx` |

## Tests

```
for f in scripts/*unit-test*.ts; do node --test --experimental-strip-types "$f" || break; done
npx tsc --noEmit
```

The client system's own files: `followups-unit-test.ts`, `journey-unit-test.ts`, `upgrades-unit-test.ts`,
`bl-reports-unit-test.ts`, plus the Follow-Up List cases in `lead-unit-test.ts` and the `payer_email` cases in
`budget-unit-test.ts`. They use stand-ins: no real database, CRM or email.

## Not built yet

- **Automatic follow-up emails.** Stage 3 is personal touches only. The automatic emails come in Stage 4.
- No stop list for texts: these are one-to-one texts from Brett's own phone.
- A workbook lead found only by the sweep gets the day 14 check-in (a card's name does not say whether the workbook was finished).
