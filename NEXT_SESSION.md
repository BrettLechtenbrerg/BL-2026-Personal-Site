# BL 2026 Personal Site — Next Session Restart Prompt

**▶ 2 Jan 2027: brettlechtenberg.com is OFF GoHighLevel. All six stages of Part B are done and live** (plan `~/.gg/plans/bl-off-ghl-part-b.md`). Brett the same morning: "lets do any cleanup you can acxtually do right now", so Stage 6 was not held for the two quiet weeks (every GoHighLevel workflow was already in Draft by then, so there was nothing left to compare).
- **Stage 6 LIVE (`2be602e`):** `/api/ghl-form`, `/api/team-lead` and `/api/workbook-lead` are gone (404 live), all "send GoHighLevel a copy" code is gone (`ghlCopy`, `ghlEnv`, the webhook call, the notice lines), a unit test fails if any trace comes back under `src/`. Checked before release: unit tests 141 + 4, type check, lint, build, and all five forms through the real route against the stand-ins (5 people, 5 cards, 5 notes, 9 emails, 5 consent rows). After release: fresh backup first (`bl-supabase-2027-01-02-14-41-05.zip`), 8 pages 200, cron 401 without its key, one live test lead (`brett+edgetest-stage6`: CRM, consent, email and notice all fine; records in the CRM trash; emails logged as handled).
- **Vercel:** the eight unused GoHighLevel settings were removed from Production (six webhook addresses, `GHL_PIT_TOKEN`, `GHL_LOCATION_ID`). Nothing with "GHL" in its name is left there.
- **GoHighLevel itself:** all nine workflows are in Draft (0 published), read back with the read-only key. Undo: publish a workflow again.
- **First daily job with the follow-up emails on: SEEN, 2 Jan 7:41 AM** (Vercel starts it some minutes after 7:30): `followupEmails: due 0, sent 0, skipped 0, held 0, failed 0`; the daily report email "BL daily: Fri, Jan 1" reached his inbox. Not seen yet: a real follow-up email going out (none is due before 4 Jan).
- **Left, all small, none blocking:** (1) DONE 2 Jan 2027 (Brett signed in, agent browser): the integrations "BL Coms Hub" and "Edge CRM read-only (2 Jan 2027)" are deleted in GoHighLevel ("Flo Chief of Staff" stays), the read-only key is refused (401) and its file is in the Trash. (2) Old GoHighLevel booking link outside the site, checked 2 Jan 2027: the three Gmail signatures (Brett, GIFT, TSAI), the four PDFs in `public/` and speaktobrett.com (lands on `/contact`) are clean. Swapped in two of Brett's working documents (the speaker directory kit in the SEO-AEO Upgrade project and the old Master's Edge landing page spec). The old style mock-up preview site (bl-style-preview.vercel.app) was removed 2 Jan 2027 on Brett's word (Vercel project deleted; the folder `~/dev/bl-style-mockups` is kept for the Horizon rule and its pages now carry the new link). Not checkable from here: LinkedIn, printed cards, anything others hold. The old GoHighLevel booking calendar was switched to Inactive the same day (Brett: "yes you can switch them off if you feel that is best"; not deleted): the old link now shows "404 Page Not Found", so anyone still holding it cannot book there. (3) The old webhook addresses are still in this public repo's git history; harmless now that the workflows are off. (4) `consentShown` in `src/lib/lead.ts` is now always true (the old routes were its only "false"); it and its two tests can be simplified. (5) Not built: texting; a booked call does not add the person to the Follow-Up List. (6) No DMARC record on the domain. (7) DONE 2 Jan 2027: the Master's Edge page now says "30-minute conversation" and "Book a 30-Minute Conversation", matching the 30-minute booking page.
- **▶ RESUME HERE (session closed 2 Jan 2027).** Part B is finished; nothing is half done. In order:
  1. **This folder is on branch `wip/2027-01-01-bl-lead-intake`** (on GitHub). It holds notes-only commits that are not in `main` yet, and `main` on GitHub has two newer commits from another session (the phone alert for speaking requests, `5d2f828` and `99c5bc8`). First step next time: bring the two together (merge `origin/main` into the notes, or the notes into `main`; notes only, `NEXT_SESSION.md` should merge cleanly) before any new work. Do not build on this branch without doing that: it lacks the phone alert code.
  2. **Watch on 4 Jan 2027:** the first real follow-up email is due. Check the daily job's line in the Vercel logs (`vercel logs --environment production --no-branch --since 40m -q "followupEmails" --expand`, within about 40 minutes of 7:40 AM Mountain) and the "BL daily" email: `sent` should be above 0 and `failed` 0.
  3. **Waiting on Brett:** he checks LinkedIn and anything printed for the old booking link (the new one: `links.booking` in `src/lib/utils.ts`). speaktobrett.com forwards to `/contact` at the domain registrar; if he wants it to open the calendar directly, he signs in there.
  4. **Not checked:** whether any calls were already booked on the old GoHighLevel calendar before it was switched to Inactive (2 Jan, about 8:20 AM). His Google calendars showed no clash with the new booking page on the days checked (4 Jan to 5 Feb).
  5. **Later, none urgent:** items (4), (5) and (6) in the line above; the leftover `git stash` (patch copy in the Trash).

**▶ 1 Jan 2027 (evening): Stage 1 of "brettlechtenberg.com off GoHighLevel" is DONE and LIVE. The site sends the form emails itself.** Plan: `~/.gg/plans/bl-off-ghl-part-b.md` (Edge cutover Part B, six stages; Brett approved it 1 Jan 2027, which was also his yes to the seven B0 decisions). Say "resume the Edge cutover plan, Part B".
- **LIVE (Release 1 `c1bf38a` + `9aac695`, Release 2 `ffc9aa4`):** the eBook box, Rockstar Team quiz, Master's Edge application, Book Brett and the workbook post to one door, `/api/lead` (`src/lib/lead-route.ts` → `src/lib/lead.ts` → `src/lib/crm/twenty.ts`). Each lead: spam filter → person in Twenty (Business = BL, never a second person for one email) → one card per person per form, "BL · form · name", stage NEW → a note with every answer and the consent wording → a row in `contact_consent` (an earlier unsubscribe is never undone) → the visitor's email → a notice to brett@ for every lead (reply goes to the person; "Action needed:" when something failed).
- **The switches** (`src/content/lead-forms.ts`), after Brett's "yes, to the emails and consent" (1 Jan 2027): eBook, quiz and Book Brett send their own email and **no longer go to GoHighLevel**; the workbook has no email and no longer goes to GoHighLevel; **the Master's Edge application sends its "got it" email AND still goes to GoHighLevel** (its nurture emails live there until Stage 4; Brett gets two notices per application until then). A unit test pins these five settings and refuses any other form with both on.
- **The wording Brett approved:** `docs/crm/LEAD-EMAILS-FOR-BRETT.md` (four emails, two consent lines). The code that sends it: `src/lib/lead.ts`. From "Brett Lechtenberg" at brett@auth.brettlechtenberg.com, replies to his inbox.
- **Checked after Release 2:** 53 unit tests (20 in `scripts/lead-unit-test.ts`), type check, lint, build; fresh database backup first (`bl-supabase-2027-01-01-21-13-53.zip`); one live test per form with `brett+edgetest-…` addresses: the four emails and five `[TEST]` notices arrived in brett@ (logged as handled), four `hub_messages` rows with `sent_by` `lead-intake:…`, GoHighLevel "off" for four forms and "skipped-test" for the application, no second person or card in Twenty. The test records were read back from Twenty field by field (people with Business BL, cards in stage NEW, notes with every answer and the consent line) and then **moved to Twenty's trash** (5 people, 5 cards, 10 notes; Twenty empties its trash after 14 days). Still in the database, harmless: 5 `contact_consent` rows and 4 `hub_messages` rows for the test addresses.
- **Stage 2, booking: DONE and LIVE (`9b5ddc6`, 1 Jan 2027).** Brett: "can you create the bookign link? i give yo upersmission". His Brett calendar already had a booking page from 5 Nov 2026 ("Talk With Brett - Total Success AI"; TSAI's own page moved to info@ on 15 Nov). In the agent browser (one-job OK, logged in `~/.agent-browser/README.md`) only its title was changed, to **"Talk With Brett"**. Link: `https://calendar.app.google/z7Zr68hMH8KqZpwB9`, now `links.booking` in `src/lib/utils.ts`. Checked live: 14 pages carry the new link and none the GoHighLevel one; the header button at 1280 and 390 wide; the booking page opens logged out with open times; Twenty's Google connection for brett@ is on and calendar events are arriving, so bookings show in the CRM. The page: 30 minutes, Google Meet, Monday to Thursday 9 to 5 Mountain Time, asks first name, last name, email and phone. **Changed 2 Jan 2027 on Brett's word ("set it up so … the next avaiable time is at 11am"):** Buffer time 30 minutes (was off) and Thursday 9 AM to 1 PM (was 9 to 5); the page now offers times on the hour only. Checked before the change: every offered time for 4 Jan to 5 Feb against his three calendars, no clash. **Thursdays show no times at all** because an all-day weekly invitation on his Brett calendar ("Gift Connect DE Team Mtg weekly", every Thursday since June 2025, showing as busy) blocks the day; Brett (2 Jan): "tak this all day meeting off of my calendar all together … remvoe it and don't notify her". **Removed 2 Jan 2027** from the Brett calendar with no notice sent (Google keeps it in the calendar's trash for 30 days; its details are saved in `~/Backups/calendar-2027-01-02/`); the auto-sync then removed its copies from the GIFT and TSAI calendars. Thursdays now offer 10:00 on the public page (checked logged out). **Thursday afternoon, Brett's word the same day ("make appoitnmetn slots open at 3 and 3:30"):** a second Thursday period 3 to 4 PM was added; Thursdays now offer 3:00 PM. 3:30 cannot show while the buffer is 30 minutes (slots are an hour apart) and his weekly 3:45 PM meeting stands; told to Brett. The front-door rules now note this exception to "week ends 1 PM Thursday". **Later the same morning:** Brett had his own weekly Thursday 3:45 PM training taken off the calendar "for now" (ended after 31 Dec 2026; details in `~/Backups/calendar-2027-01-02/`; he will reschedule it) and asked for 3:00 and 3:30 both, with one blocking the other. Thursday afternoon is now two periods (3:00–3:30, 3:30–4:00), so both show. **Tested with one real booking (removed at once): booking 3:00 does NOT hide 3:30.** Google's buffer only spaces slots inside one period. **Settled by Brett ("lets make this simple and only have a 3pm on thursdays"):** the 3:30 period was removed; Thursday is 9 AM to 1 PM plus 3:00 to 3:30 PM. Checked logged out for five weeks: Thursday offers 3:00 PM (and 10:00 AM when free), never 3:30. If he ever wants two neighbouring times again, Google cannot block one after the other; the calendar sync (`~/dev/daily-briefing`, `bookingBuffers`) would have to add the gap. The buffer is only between booking slots; it does not add a gap next to his other meetings. **Still for Brett:** one button on `/masters-edge-program` says "Book a 15-Minute Conversation" but the page books 30 minutes (copy not changed).
- **Stage 3, the client system in the hub: CODE LIVE (`37cd023`, 1 Jan 2027), WAITING ON BRETT for two things.** Brett: "you have my permission to do what you need to do" (the shape and the timed job). Built by a helper on `wip/2027-01-01-bl-client-system` (merged, worktree removed), reviewed and released by the main session. What it is: `docs/HUB-CLIENT-SYSTEM.md`. Brett's page: `docs/crm/STAGE-3-FOR-BRETT.md` (Chrome tab "BL Stage 3").
  - **(1) The SQL paste (DONE, see below).** `supabase/migrations/20270101210000_create_bl_client_system.sql` (on his clipboard 1 Jan; re-load it with `pbcopy <` that file if needed): `bl_followups`, `bl_upgrades`, `bl_upgrade_fit`, `bl_report_sends`, and the column `bl_budget_entries.payer_email`. Until it is run, `/hub/follow-ups`, `/hub/journey` and `/hub/upgrades` say "not set up yet" and everything else behaves as before. **After he says it ran:** `node scripts/client-system-db-check.mjs` (read-only) should say "all good"; then one real (not `edgetest`) check that a new lead lands on the Follow-Up List, or ask Brett to look at the page.
  - **(2) Yes or no on the report emails** (daily Tue to Sat and weekly Monday, to brett@ only; sample on his page). On yes: add `BL_REPORTS=on` in Vercel (Production) and redeploy. Off until then.
  - **How it works:** new form leads get personal touches by form (`src/lib/followups.ts`; no automatic emails, those are Stage 4); `captureLead` calls the injected `scheduleFollowups` (never blocks a lead; test addresses are skipped); one timed job `/api/cron/client-system` at 14:30 UTC (sweep of Twenty, then reports); Stripe payments are linked to people by `payer_email` and checks or cash by hand on the Budget page; the Budget code notices the new column within about a minute of the paste.
  - **Checked:** 102 unit tests + 4, type check, lint, build; the three pages and the Budget page in a browser at 1280 and 390 wide against a stand-in database; after release the new routes answer 401 when not signed in, seven pages open, and a test lead went through (`followups: skipped-test`; its test person, card and note are in Twenty's trash). Backup first: `bl-supabase-2027-01-01-23-17-22.zip`.
  - **Not exercised yet:** a real report send, the Stripe email fill, and the pages against the real database (all need the paste first). Small things seen: the Journey's "Next" column shows dates as 2027-01-02; on a phone that table scrolls sideways inside its own box; bookings do not put a person on the Follow-Up List.
- **The SQL paste is DONE (Brett, 1 Jan 2027, evening: "it says all good").** Checked against the real database: the four tables and `payer_email` are there; with a local copy of the site (throwaway login, no email key) the follow-ups, journey, upgrades, both report previews and the budget routes all answered 200; `scheduleLead` wrote the right touches for all five forms with test addresses (11 rows), which were then removed (0 rows left). So the next real lead lands on the Follow-Up List, and Brett's notice says "Follow-Up List: added". **His yes on the report emails came later the same evening (see below).** Not seen yet: the three pages on the live site under his own login (only he can sign in), a real report send, and Stripe filling in a payer's email. `scripts/client-system-db-check.mjs` needs `SUPABASE_ACCESS_TOKEN`, which is empty here; a one-row read of each table with the service key does the same job.
- **Stage 4 is DONE: the automatic follow-up emails are SWITCHED ON (2 Jan 2027, `aa7e7bd`), and no form goes to GoHighLevel any more.** Brett, 2 Jan: "lets send everything to the physical address we use for personal mastery martial arts" (the school's Sandy address; it is only in Vercel as `BL_MAILING_ADDRESS`, and the exception is written on his facts sheet). Set in Vercel Production: `BL_MAILING_ADDRESS`, `BL_FOLLOWUP_EMAILS=on`. In the same release the application's `ghlCopy` went off and `APPLICATION_EMAILS_FROM` is `2027-01-02` (no application had come in on 1 or 2 Jan before it, checked in Twenty). Checked: 141 unit tests + 4, type check, lint, build; backup first (`bl-supabase-2027-01-02-12-26-47.zip`); after the deploy seven pages 200, a test application answered `ghl: "off"` (its records are in Twenty's trash, its two emails logged as handled). **Not seen yet:** a daily job run with the switch on (first one 7:30 AM Mountain on 2 Jan; look for `followupEmails` in the `[cron/client-system]` log line in Vercel, or the "Automatic emails are on" line on `/hub/follow-ups`), and a real follow-up email (the first can be due 4 Jan at the earliest). **The two-week side-by-side watch for Stage 6 starts 2 Jan 2027, so clean-up is possible from 16 Jan on Brett's yes.** The bullets just below describe the day before the switch-on and are kept for the how and why.
- **(History, 1 Jan evening) Stage 4 code went live switched off (`7c02ef7`), waiting on a mailing address.** Brett approved the twelve emails (F1 to F12) as written ("yes, turn them oall on as they are"); the page is `docs/crm/FOLLOWUP-EMAILS-FOR-BRETT.md` and a unit test ties the code's wording to it. How it works: `docs/HUB-CLIENT-SYSTEM.md` ("automatic follow-up emails"). Code: `src/lib/followup-emails.ts` (words), `followups.ts` (days), `followup-send.ts` (rules and the send), `followup-send-live.ts`; the daily job `/api/cron/client-system` sends them between the sweep and the reports, at most 40 a run.
  - **Nothing sends until BOTH are set in Vercel (Production) and the site is redeployed:** `BL_FOLLOWUP_EMAILS=on` and `BL_MAILING_ADDRESS` (a real postal address for the footer; US law on promotional email wants one; his facts sheet says Sandy, Utah only and never a street address, so he must choose a PO box or business mailbox; never make one up). Engineering guidance, not legal advice. Until then the Follow-Up List page says "Automatic emails: no mailing address set" or "switched off", and each waiting email is skipped once it is more than 3 days late (never sent late).
  - **The Master's Edge application STILL goes to GoHighLevel** (`ghlCopy: true` in `src/content/lead-forms.ts`), so its GoHighLevel emails keep going and F8 to F10 are held. **On switch-on day, in one commit:** set that `ghlCopy` to false, set `APPLICATION_EMAILS_FROM` in `src/lib/followup-send.ts` to that day (so earlier applicants, who are in GoHighLevel's set, never get both), update the two tests that pin the switches (`scripts/lead-unit-test.ts`, `scripts/followup-emails-unit-test.ts`), release, then set the two Vercel settings and redeploy. Then check the next morning's job in the Vercel log (`[cron/client-system]` line, `followupEmails`).
  - **Checked:** 141 unit tests + 4, type check, lint, build. A local run of the real daily job against stand-ins (`node scripts/followup-emails-standin-server.mjs`, how-to at its top): switch off sends nothing; no address sends nothing; with both, one email to the person who said yes (unsubscribe link and address in text and HTML, List-Unsubscribe headers, same From and Reply-To as the form emails), the no-consent and unsubscribed people skipped with the reason, a second run sends nothing. The Follow-Up List's "Automatic emails" section at 1280 and 390 wide and the F8 preview were looked at in a browser. After release: seven pages 200, the new routes 401 when not signed in, a test application went through (`ghl: skipped-test`, `followups: skipped-test`; its person, card and note are in Twenty's trash; both test emails logged as handled). Backup first: `bl-supabase-2027-01-02-03-26-29.zip`.
  - **Not exercised:** a real send through Resend, and the real database's part of the send (claiming a row), since no real email row is due before 4 Jan. Preview any email signed in: `/api/hub/followup-emails?step=F1&format=html` (F1 to F12; `&gap=` for F4).
  - **Changed by the main session after the helper's build:** (1) if Resend answers that an email's key was already used, the row is marked failed with a note and never tried again, instead of being called "sent"; (2) a retry is the same request to Resend; (3) the application kept on GoHighLevel until switch-on (the helper had turned it off).
  - A leftover `git stash` in this repo ("revert attempt of 91b9e6c") is the main session's scratch; safe to drop.
- **The report emails are ON (Brett: "yes, turn them oall on", 1 Jan 2027):** `BL_REPORTS=on` is in Vercel Production. First daily report is due about 7:30 AM Mountain on Sat 2 Jan; **not yet seen arriving** (check brett@ with `mail.mjs search`, and the `bl_report_sends` table).
- **Stage 5, calendar half DONE 2 Jan 2027:** on Brett's pick by name (his words and every name are on the page outside this repo, `~/.gg/plans/bl-stage5-contacts-for-brett.md`) 48 people were labelled BL, 2 TSAI and 3 GIFT in Twenty (only people with no label were touched; the other 30 found by the rule stay unlabelled, as does everyone else). Correction from Brett the same day: one person moved from BL to TSAI, so the totals are 47 BL, 3 TSAI, 3 GIFT. **GoHighLevel key: DONE 2 Jan 2027.** Brett: "you make the key for me i give you permsission take care of all the steps you possibly can" (one-job OK and what was done: `~/.agent-browser/README.md`). His GoHighLevel login is an agency with 46 sub-accounts; brettlechtenberg.com's is the sub-account "Brett Lechtenberg" (its ID matches the site's old webhook addresses). A view-only integration "Edge CRM read-only (2 Jan 2027)" (contacts, custom fields, forms, workflows, tags) was added; its token is in `~/.config/bl/ghl-readonly` (owner-only; never in chat, git or Vercel; use it as `$(cat ~/.config/bl/ghl-readonly)` with header `Version: 2021-07-28` against `services.leadconnectorhq.com`). A read worked, a write was refused. Signed out, agent browser stopped. **Dry run done:** the sub-account has only 25 contacts, none unsubscribed; raw export in `~/Backups/ghl-bl-2027-01-02/contacts.json` (owner-only, outside every repo). Groups shown to Brett in the chat: 6 to leave out (himself, two family, three December "speaker form" entries that look like mass pitches), 13 already in Twenty (1 already BL, 6 labelled TSAI, 6 unlabelled), 6 not in Twenty. **Brett's yes, 2 Jan (one friend is "definately bl", fine to be on two lists; "yes you can copy as grouped abvoe"): DONE.** 5 unlabelled people got BL; 7 got TSAI and BL (the six already TSAI, plus one on Brett's word); 6 new people were added as BL; the 6 left out were not touched. Read back: 65 people carried BL. **Duplicates merged, 2 Jan (Brett: "yes", and he named the main address for each):** two people who each had four records are now one record each, main address as Brett said, the other addresses kept as extras; one of them no longer carries a GIFT CONNECT tie, on Brett's word. The eight records as they were before: `~/Backups/twenty-2027-01-02-merge/people-before-merge.json` (owner-only, outside every repo). Read back: **62 people carry BL in Twenty.** **Stage 5 is complete.** Rule for these notes: this repo is public, so no contact names or addresses here; they live on the page outside the repo. Stage 6 (remove `/api/ghl-form`, `/api/team-lead`, `/api/workbook-lead`, the GoHighLevel webhook settings and code; check the hub's "My tools" tiles) can start on Brett's yes from 16 Jan 2027, after two quiet weeks. **Stage 6 prepared, NOT released (2 Jan 2027):** branch `wip/2027-01-16-bl-ghl-cleanup` (commit `2b26b58`, on top of this branch) removes the three old routes and all the GoHighLevel copy code; on it the unit tests (141 + 4), the type check, lint and a build pass. To release on Brett's yes: check `main` has not moved in those files, merge, push, test one form live with a `brett+edgetest-…` address, then remove the six unused `GHL_*` settings from Vercel (his yes covers that too; ask). **"My tools" tiles checked 2 Jan:** all five dashboards have a tile (`src/lib/my-tools.ts`) and their six links answered 200; nothing to rebuild. Importing a contact never gives an OK to be emailed: no `contact_consent` row is made.
- **(History) Stage 5 started 2 Jan 2027; the list before Brett's pick.** Brett OK'd the rule ("we can use your new rule that is fine. we can simply keep refining"): a calendar contact counts when they were on an event of 10 people or fewer in the last 12 months. Run read-only with the Twenty tools: 1,332 unlabelled calendar contacts, 1,716 events and 5,255 attendee entries in the 12 months (the 74,121 quoted to Brett earlier wrongly included future repeating events; corrected to him), **83 people found**. About 30 are clearly not BL (meeting rooms, calendar system addresses, his own other addresses, family, GIFT CONNECT, Murray Chamber/city/schools), so they were NOT bulk-marked; 53 are his to judge. His page with every name: `~/.gg/plans/bl-stage5-contacts-for-brett.md` (kept out of this public repo on purpose; `mdview --title "BL Contacts List"`; on 2 Jan Chrome could not be checked, error -1743). **On his pick:** set `business` to `["BL"]` on the chosen people with the Twenty update tool (all have no label today, so nothing is overwritten), read back the count. How the large meetings were left out: by title (Ambassador Check In, GIFT CONNECT, Chamber Board, P4P, Grand Opening, Honorary Colonels, Meet the Mayor!, Holiday Party) plus three 13-person events by id. **Done:** a "BL contacts" view in Twenty (people whose Business contains BL, newest first; view id `01a2d669-af12-748e-93ac-e46448fa8aff`). **Still needed for the GoHighLevel half:** a read-only key from the BL GoHighLevel account.
- **GoHighLevel side, checked and partly switched off 2 Jan 2027** (Brett: "yes switch off your recommendations now. i give you persmission to do them witout me."; he signed in, agent browser, logged in `~/.agent-browser/README.md`). Read-only audit first: the site has no link, script or form pointing at GoHighLevel; the domain's mail records are Google only; GoHighLevel's own nine forms last had a submission in June 2025. **Seven workflows switched from Published to Draft** (Calendar Booking Appointment, How To Build A Rockstar Team, Local Legend Cheat Sheet Follow up, Quiz - Book Lead, Speaker Contact Form, Workbook Completed, Workbook Started); read back with the read-only key: 1 published, 8 draft. **"Master's Edge Nurture" switched to Draft too, the same morning** (Brett: "lets switch off the old system now"; 0 people were active in it). Read back: **0 published, 9 draft: nothing in GoHighLevel runs for brettlechtenberg.com any more.** Undo: open the workflow in GoHighLevel and publish it again. **Add to Stage 6:** remove `GHL_PIT_TOKEN` and `GHL_LOCATION_ID` from Vercel too (unused by the code); strip the old webhook addresses from `SESSION_LOG.md` and `STATE.md` (they stay in git history); afterwards Brett can delete the "BL Coms Hub" and "Edge CRM read-only" integrations in GoHighLevel. Still pointing at GoHighLevel outside the site, for Brett to look at: anywhere the old booking link was pasted (email signature, LinkedIn, cards, PDFs). Not replaced: texting; a booked call does not add the person to the Follow-Up List. Unrelated: the domain has no DMARC record.
- **(History) NEXT as it stood on 1 Jan:** all done on 2 Jan 2027; see the block at the top of this page.
- **(a) below is FIXED, 2 Jan 2027** (Brett: "yes, lets fix resend but do as much as you can"; he signed in to Resend in the agent browser): the webhook was there and enabled but listened only for `email.complained`. `email.delivered` and `email.bounced` were added (three events now); the signing secret was not touched. Proof: one live test lead (`brett+edgetest-webhook`), two `email.delivered` events at Resend, HTTP 200, answer `{"ok":true,"matched":true}`; its CRM records are in the CRM trash. Resend's list showed 15 emails, all delivered, none bounced, so nothing was missed in the four months. Not tested: a real bounce or complaint (same route and same signature check; the unit of code that switches the OK off was not exercised live).
- **Found, not changed (Brett's call):** (a) **the "delivered" stamp never arrives.** `hub_messages.delivered_at` is empty for all four test emails although they reached the inbox, and for the one Comms Hub email from 7 Sep 2026 too. The site's side is set (`/api/webhooks/resend` answers, its secret is in Vercel), so the webhook in Resend's dashboard is probably missing, pointed elsewhere, or not sending "email.delivered". The same webhook handles bounces and spam complaints, so today those would not switch a person's emails off either. The Resend key here can only send, so a session cannot look; Brett checks Resend → Webhooks (endpoint `https://www.brettlechtenberg.com/api/webhooks/resend`, events delivered, bounced, complained). (b) **This GitHub repo is public**, so the three old GoHighLevel webhook addresses are still readable in its history; only making new addresses in GoHighLevel closes that (Stage 6 removes GoHighLevel altogether). (c) On a phone the eBook pop-up sits partly under the site header (cover and the X are hidden; the form and button work); it was like that before. (d) After Book Brett is sent, "Request Received" appears above where the visitor is looking; also as before.
- **Later clean-up:** `/api/ghl-form`, `/api/team-lead`, `/api/workbook-lead` only pass through to the new intake; remove them in Stage 6 with the last GoHighLevel settings.
- **Twenty from GG Coder:** the Twenty tools have no "move to trash" tool; setting `deletedAt` on a record with the update tool does it (shows under "See deleted", can be restored). Never use the permanent-delete tool.
- **Local form test (no real service touched):** `node scripts/lead-standin-server.mjs` (port 4599: stand-ins for Twenty, Resend and Supabase; `GET /state` shows what arrived), then start the site with the settings listed at the top of that file on port 3457. The bot filter drops a form sent in under 2.5 seconds, and allows 5 sends per 10 minutes per address, so wait 3 seconds before each send and restart the site after five.

**▶ 1 Jan 2027: the database now has a weekly backup, and the Terms page covers Academy courses (live).** Brett, after the Total Success AI Lab join work: "How much of this still needs to be done to the brettlechtenberg.com lms, website, email follow up etc? Whatever has not been done ... lets do it now." Site code changed: the Terms page and the Unlock course button only.
- **Checked against the Total Success AI work:** this site already sells its courses through its own Stripe checkout (no GoHighLevel payment link), has no monthly membership, no weekly call and no call reminders, and no "built on Go High Level" wording. So the join build, the manage/cancel page and the reminders do not apply here. The Academy has **one account (Brett's)**; nobody to bring in by hand.
- **DONE: weekly database backup.** `~/dev/bl-supabase-backup` (GitHub `BrettLechtenbrerg/bl-supabase-backup`, private), job `com.bl.supabase-backup`, Mondays 9:30 AM, iMac only, zips in `~/Backups/bl-supabase-weekly/` (newest 8). First runs 1 Jan 2027 (by hand and through the job): 30 tables, 105 rows, 1 uploaded file; restore test OK (46 of 46 keys and links). The Daily Briefing's step 2k warns if a run is missing or failed. Listed in Limits section 7. **This project's `SUPABASE_ACCESS_TOKEN` is empty in `.env.local`**, so unique and check rules are not in the zip and Supabase's own backup plan could not be read (README there).
- **DONE and LIVE, Terms page (Brett: "yes", course purchases are non-refundable as the Terms already said):** `src/app/terms/page.tsx` has a "Master's Edge Academy Courses" part under "5. Payment Terms" (`#academy-courses`: free account, one payment per course, nothing renews, price shown before paying, Stripe, non-refundable unless otherwise specified in writing, his email for questions); "Last Updated: January 1, 2027". `UnlockCourseButton.tsx` shows "One payment, nothing renews. Non-refundable. Terms" under every Unlock course button (course list and locked lesson). Checked locally at 1280 and 390 wide, then live.
- **NOT DONE, the big one: email follow-up.** This site has no follow-up emails of its own. The five forms (eBook box, Book Brett, Master's Edge application, team quiz, workbook) and the "Talk With Brett" booking widget still go to GoHighLevel. That is Part B (B0 to B8) of `~/dev/TSAI-Site/docs/crm/EDGE-CUTOVER-PLAN-2026.md`, about five working days, and it starts with Brett's yes to the suggestions under "My suggestions for the BL decisions (B0)". Say "resume the Edge cutover plan, Part B".
- **Small and optional:** a buyer gets no email from the site after a course purchase (access opens on the page; Stripe's own receipt depends on Brett's Stripe settings), and Brett gets no notice of a sale except through the Budget import.

**▶ Session closed 29 Dec 2026 (evening). Nothing is half-done and nothing from it is waiting on Brett.** Everything in the block below is live, checked and on GitHub. Next time, start from whatever Brett asks for; older open items are further down this page (first: the Vercel storage figure, Session 45).

**29 Dec 2026 (later): short reel everywhere the full reel is, and 15 event photos on the Media Kit, LIVE** (`331c86b`, Brett: "ensure the short and long reels appear in all the same place on the site" and "add some pictures in the stage and event photo section… its really sparse").
- **/media-kit, Speaker Footage:** both reels side by side (same `reel-pair` as /speaking), a download button under each.
- **/book-brett:** both reels stacked in the "See Brett in Action" sidebar card. The Matt Gibbons quote moved under the form (`.book-main`) so the two columns stay even (1610 vs 1577 px at 1440 wide); `horizon-check` PASS on both pages.
- **/media-kit, Stage and Event Photos:** 2 → 15 (`eventPhotos` in `src/app/media-kit/page.tsx`): the six other /speaking gallery photos plus seven new files in `public/speaking-gallery/` (2 Juan Diego stage stills from the reel's clean wide renders, 2 GEW Utah "Make AI Your Ally" stills, Park City April and October 2026, BBSI). Real photos only, none of the reel's AI-made pictures.
- **Samples line (Brett, same evening: "ensure that it is clear that these are just a few samples"):** "Just a few samples from Brett's recent keynotes, workshops, and trainings." sits under the Stage and Event Photos heading (`.kit-lede`); the note under the grid now reads "Looking for a different event, a different shot, or a higher resolution?"
- **Phoenix (USA Martial Arts) pictures: left out, and Brett confirmed it (29 Dec: "no phoenix at the moment").** Students, many of them children, are in them. Don't add or re-offer them unless he brings it up.
- **Park City dates (April and October 2026) and all the captions: confirmed by Brett** ("the dates and what you have are all good nothing else is needed"). Nothing open from this work.

**29 Dec 2026: speaker reels v5.13 (full, 3:27) and v8 (short, 1:26), LIVE** (`dd6f0d0`, Brett: "yes i approve you changing both of these on my website and they become the new source of truth"). Only `public/videos/sizzle-reel-2026.mp4` and `sizzle-reel-short-2026.mp4` changed: no blurred sides any more, same length and sound, so captions and posters are unchanged. Live files match the masters byte for byte; both play on /speaking (and, since later that day, both on /media-kit and /book-brett). Masters, rollback and history: `~/Desktop/BL - Brett Lechtenberg/Projects/Brett's Sizzle Reel/RESUME_PROMPT.md`.

**8 Dec 2026: new home page hero, LIVE** (`2273a95`, Brett: "lets make the change now"; pushed from the MacBook from a clean worktree, Vercel auto-deploy, checked live at 1440 and 390 wide). Eyebrow "Peak Performance Coaching · AI Advisory" (on phones the dot hides and it breaks into two lines), headline "Learn to Perform at Your Best / When the Pressure Is On", lede "The mindset and skills to stay sharp when stress is high: Clarify what matters, Simplify how you work, Maximize your results. Then put AI to work on the rest." Only `src/app/page.tsx` changed. **Same day, speaking page hero LIVE (`242c82e`):** lines "Train Your People to Perform" / "Under Pressure", shorter lede that keeps "changed, not just entertained"; only `src/app/speaking/page.tsx` changed; checked live at 1440 and 390 wide. The home page card "Your Audience Leaves Changed, Not Just Entertained" (page.tsx line 51) was left as is. The spam-signals work below was not touched and is still not live. Record: `~/Desktop/BL - Brett Lechtenberg/Projects/2027 Growth System/HERO-PREVIEW-B.md`.

## ▶ RESUME HERE (1 Dec 2026, Session 46: Academy videos on unlisted YouTube + smaller Deep Dives, both live)

**2 Dec 2026 (Session 47): speaker-form spam, LIVE 29 Dec 2026 (Brett: "make the propossed change live").** A "Speaker form filled out"
notice arrived 1 Dec 8:49 PM Mountain: "Dave Moore, New York Savings", bmoore76@team.hollylodge.co. It is a sales pitch from a
business-loan company (hollylodge.co, registered 6 Aug 2026, forwards to marinerco.co "Mariner Business Funding"). Brett: "ditch
this turkey and add them to any lists you can".
- **Done:** `src/lib/spam-signals.ts` now refuses the email domains `hollylodge.co` and `marinerco.co` (subdomains
  too; reason `blocked-domain`, same 422 answer). Tests 4 of 4 pass, tsc and eslint clean. New spam domains go in
  `BLOCKED_EMAIL_DOMAINS`.
- **Not done:** the contact in GoHighLevel (no working GHL key on this Mac: `.env.local` holds empty values; Brett deletes it or
  marks it DND in the dashboard). Not in Twenty (checked). Which door it used is unknown (site form or the public GHL webhook; see
  the ⭐ open item below), so the block only helps for entries that come through the site.
- **Offered, not decided:** refuse entries with the same text pasted into several boxes; an abuse report to the registrar (Dynadot).

**State (1 Dec 2026):** live and checked. Plan `~/.gg/plans/bl-academy-videos-to-youtube.md`; project notes `~/Desktop/BL - Brett Lechtenberg/Projects/Academy Videos to YouTube - Dec 2026/RESUME-PROMPT.md`.
- **`6f9c2b5`:** each of the 44 lessons plays its own unlisted YouTube video (`videoUrl`; links in the project's `youtube-links.json`); `videoFiles` removed; TV-appearance stand-ins no longer used (`PLACEHOLDER_VIDEOS` kept: `academy-lesson.mjs` writes `PLACEHOLDER_VIDEO(n)` for new lessons). The 44 `video-overview.mp4` are in `~/Backups/bl-academy-videos-2026-12-01/` (and in git history, and still on R2, unused).
- **`eab5d7b`:** 44 Deep Dives re-encoded mono AAC 96 kbps at the same loudness (left = right in every original): 1.67 → 0.65 GB; originals `~/Backups/bl-academy-audio-2026-12-01/originals/`. R2: 88 of 88 copies verified (0.77 GB).
- **Live-checked** with a temporary member (deleted): Fire Yourself, Master's Garden, Rockstar Team: YouTube video + both audio players play.
- **Found:** BL deploys already left media out since 18 Nov (R2), so this did NOT reduce Vercel storage; the 75% must come from other projects (not measured yet).
- **Batch job stopped (Brett: "do as you see fit"):** the retired agent `com.brettlechtenberg.academy-notebooklm` was still loaded (it bootouts the new label `academy-batch.bl`, so it never removed itself). With the mp4s gone it started re-making videos (Fire Yourself, 1 Dec 10:51; that file is in the video backup). Plist moved to `~/.Trash/academy-batch-stopped-2026-12-01/`. **Don't restart a BL batch until it counts a real `videoUrl` as done** (Forge PARKED #17).
- **New BL lessons:** video → YouTube Unlisted, then `videoUrl`; don't install `video-overview.mp4`.

## Earlier (18 Nov 2026, Session 45: academy lesson media on Cloudflare R2 + Read Aloud on all 44 lessons, both live)

**State at close (18 Nov 2026):** everything is committed, on GitHub and live. Nothing is half-done. Brett played lessons and a Read Aloud signed in on the live site ("it sounds good"). First thing next time: open item 1 below (Vercel storage figure).

**18 Nov 2026 (Session 45): LESSON MEDIA ON R2, LIVE (main `a0a4394`; Brett's "go"; plan `~/.gg/plans/bl-academy-media-to-r2.md`):**
- **Why:** Vercel's storage warning. The 89 lesson video and audio files (3.37 GB, 44 lessons) made every deployment about 3.3 GB.
- **What changed:** the live site plays them from the private Cloudflare R2 bucket `bl-academy-media` (Brett's Cloudflare account,
  free tier) through a members-only gate. Signed out -> "Not signed in"; course not owned -> refused. The Vercel build copies any new
  media to R2, checks it, then leaves it out of the deployment. **Nothing was deleted:** the files are still in the repo and on GitHub.
- **Checked:** 89 of 89 copies match the originals (size + fingerprint, and a full download-and-compare). Vercel build passed and left
  3.37 GB out. Live, signed out: lesson files locked, 12 other pages and images unchanged. **Brett, signed in on the live site
  (18 Nov): videos, quiz and flashcards worked.** Not checked: a real iPhone.
- **How it works, commands, keys, undo:** `docs/ACADEMY.md` -> "Lesson media on R2". Undo = revert `a0a4394` and redeploy.
- **Open from this session:**
  1. **Confirm the storage figure with Brett in the Vercel dashboard** (19 Nov or later). One 3.3 GB deployment from 16 Nov remains
     as a quick rollback; Vercel drops it by itself once three newer ones exist.
  2. **Read Aloud for all 44 lessons: PUBLISHED 18 Nov (Brett's "go"; the commit after `86b1be3`).** Woman's voice `af_heart`, the same as the
     Parent Training System (Brett heard a sample and chose it); narrator label is now "your Master's Edge guide" (profile
     `~/dev/academy-forge/brands/bl/academy.json`, config regenerated with the generator only). 44
     `public/academy/<slug>/read-aloud.m4a` (117 MB, 2.6 hours; on R2, 132 of 132 copies verified); Rockstar Team was redone to match.
     Made with `node scripts/academy-lesson.mjs narrate <slug>`. Only one lesson was listened to before release; Brett played a Read Aloud live afterwards. Sword in the Shrine and The Master's Edge
     Framework read the OLD pillar order aloud until that open item is fixed (then re-narrate those two, free).
     **PDF downloads: still only Rockstar Team has one;** PDFs for the other 43 would have to be written first (not started).
  3. Empty, misspelled bucket `bl-academy-meida` in Cloudflare: unused, Brett can delete it.
  4. Later, Brett's call: take the media out of the repo (grows about 80 MB a lesson); same set-up for TSAI in its own Cloudflare
     account (then the gate moves into the Academy Forge).

## Earlier: 16 Nov 2026, Session 44: speed, mobile, clean-up and Google SEO pass, all live

**State at close (16 Nov 2026):** everything is committed, on GitHub and live on www.brettlechtenberg.com. Nothing from Session 44 is
unfinished. Commits: speed + mobile `8cacacb`, clean-up `8279efa`, old homepage sections removed `c4186bd` (restore tag
`pre-old-sections-removal-2026-11-16`), Google SEO pass `f581308`. Details of each are in the Session 44 entry just below.

**WHAT'S NEXT (the list Brett chose to keep, 16 Nov 2026: "i like your list so we are going to keep it"):**
1. **Three public GoHighLevel webhook addresses** (the only item with a security angle; about 15 minutes of Brett's time in the GHL
   dashboard). Steps: "⭐ FIRST OPEN ITEM" below.
2. **Brett, in Google Search Console (10 minutes):** confirm the site is included in "Search generative AI features"; look at the Core
   Web Vitals and Pages reports. Until then the "meets Google's standards" answer covers only what can be checked from outside.
3. **Google PageSpeed scores:** not run on 16 Nov (free daily quota used up). Re-run on another day:
   `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=<page>&strategy=mobile`.
4. **Pricing for coaching and the 12-Week Program** (removed 31 Oct): once Brett sets it, it goes back on the program page and Stripe
   payments get connected ("Brett's plan" item 3 below).
5. **Edge CRM, retiring Go High Level** ("Brett's plan" item 1 below; say "resume Edge CRM"). Phase 2 plan waits for Brett's approval.
6. **Power Hub Budget:** expenses side next; monthly backup of the budget data outside Supabase still open (`docs/BUDGET.md`).
7. **Optional, Brett's call:** AVIF images (smaller, but more Vercel image-processing use); shrink the blog image PNGs (1.5-2.7 MB, also the
   social-share images, so their addresses would change); check the site on a real phone; remove `src/components/ui/AnimatedCounter.tsx`
   and `TiltCard.tsx` (only the removed old homepage sections used them; they never reach visitors).
8. **Parked, from older notes, not re-checked on 16 Nov:** the published book's About the Author + Amazon description say "seven books"
   (book project); /books top image is the pre-publication mockup; /speaking: America First letter of recommendation to replace a quote
   card when it arrives, and the speaking stats bar to verify or retire; hub emails landing in spam (sending-domain setup).


**16 Nov 2026 (Session 44): SPEED + MOBILE PASS, LIVE (Brett: "make any of your suggested changes live and committed"; main `8cacacb`, checked on www.brettlechtenberg.com):**
all 19 public pages tested at iPhone size on slow 4G (main content in 1.2-2.9 s, no sideways scroll, no broken images). Changes:
- **Sizzle reel loads only on tap** (`LiveClip` `preload="none"`; it pulled ~4 MB per visit). Measured live, phone: /speaking 5.6 -> 1.4 MB,
  /book-brett 4.9 -> 0.8 MB, /media-kit 5.4 -> 1.2 MB; the reel still plays on tap on all three.
- **/books "Bestseller" badge** ran past the card edge on phones and at 900-1023px: it now sits above the title there (`horizon.css` `.book-head`).
- **Source images shrunk** (about 43 MB -> 4 MB): `speaking-gallery/speaking-1/2/3` and `referral-community` and `books/travel-safety-program`
  are now `.jpg` (the `.png` files are gone); `murray-chamber-2.jpeg`, `speaking-4.jpg`, the six `images/quiz/gap-*.webp` and
  `books/reclaiming-the-clock.png` were re-saved smaller under the same names. Not touched: media-kit download photos, blog images (their
  addresses are shared on social), `usa-today/`.
- **Security headers** in `next.config.ts`: nosniff, Referrer-Policy, Permissions-Policy (camera, microphone, location off),
  `frame-ancestors 'self' https://*.brettlechtenberg.com`. No full Content-Security-Policy (would need every script source listed).
- **/quiz-results-gallery** (internal preview): first card image preloads (3.5 -> 2.9 s), 11px labels -> 12px.
- **brettlechtenberg.com -> www is now a permanent (308) redirect** (Vercel project domain setting, changed through `vercel api`; was 307).
- **Clean-up (Brett: "remove the clip and any unnecessary clutter"):** 18 files that no page used were removed from `public/` (13 MB):
  `videos/juan-diego-clip.mp4` + poster (old /speaking clip, replaced by the sizzle reel), the stock `heroes/speaking.jpg`, `heroes/about.jpg`,
  `heroes/ai-advisory-hero.webp`, `books/masters-edge-devices.jpg`, `-shelf.jpg` and `masters-edge.png`, `usa-today/usa-today-logo.png`, four
  unused `logos/*.svg` and the five Next.js starter icons. All are in git history. Kept: `google609cf9c0414c568d.html` (Google Search Console
  proof) and the two square blog images (used for social posts).
- **Old homepage sections removed (Brett: "remove the old pieces as long as we can find them later"):** the eight pre-Horizon components in
  `src/components/sections/` (Hero, LogoScroller, Testimonials, Credibility, Solution, Pathways, MediaFeature, QuizPromo; imported nowhere
  since 30 Oct) and the old homepage banner `public/heroes/homepage.jpg` (only Hero used it). To get them back:
  `git checkout pre-old-sections-removal-2026-11-16 -- src/components/sections public/heroes/homepage.jpg` (tag is on GitHub; the whole old
  site is also at `pre-horizon-2026-10-30`). The four style options (A-D) are a separate project, `~/dev/bl-style-mockups`, untouched.
- **Google SEO check (16 Nov, against Google Search Central's documentation changelog to 12 Nov 2026 + its May 2026 AI-features guide):** all 22
  sitemap pages scanned. Fixed: `/og-image.jpg` did not exist (7 pages pointed their share/preview image at it; 4 more had none): it is now a
  real 1200x630 JPG (the dual portrait on black, same picture as `brett-hero.webp`) and every page uses it or its own image; page titles no
  longer repeat "Brett Lechtenberg" twice (root template adds it once; blog titles 20 characters shorter); sitemap no longer stamps every
  static page with the build time as "last changed" (blog posts keep their real dates); WebSite schema lost its SearchAction (no site
  search; Google retired the search box); Article publisher logo pointed at a missing `/icon.png` (now `/logo.jpg`); `og:type` on every
  page; /privacy and /terms no longer share the homepage's `og:url`. Check script idea: every sitemap page must have one h1, canonical =
  its own address, a share image that loads, and no brand twice in the title.
  Known and left: FAQPage on blog posts and Course on /masters-edge give no Google rich result any more (FAQ retired 7 May 2026, course
  info in 2025) but are harmless and other engines read them; `llms.txt` is ignored by Google (fine to keep); home description is 250
  characters (Google trims it). **Brett, in Search Console:** confirm the site is included in "Search generative AI features" (now required
  to appear in AI Overviews / AI Mode), and look at the Core Web Vitals and Pages reports.
Lint 0/0, tsc and build pass. Left as is: AVIF images (would raise Vercel image-processing use: a cost decision for Brett), blog image PNGs (1.5-2.7 MB each, also the
social-share images), Google PageSpeed scores (free daily quota was used up on 16 Nov; re-run another day).

**15 Nov 2026 (Session 43): /hub/tools "My tools" LIVE** (5 dashboard tiles with live status, `src/lib/my-tools.ts`,
`/api/hub/tools`, test `scripts/my-tools-unit-test.ts`), /coaching FAQ links launch.brettlechtenberg.com, dashboards added
to `docs/BUSINESS-ASSETS.md`. Commit `bc2b066`, deployed with `vercel --prod`. Full record:
`~/Desktop/BL - Brett Lechtenberg/Projects/Connect Dashboards - Nov 2026/RESUME-PROMPT.md`.

**⭐ FIRST OPEN ITEM (raise with Brett): three public GoHighLevel webhook addresses.** The eBook, Book Brett and
Master's Edge application webhook addresses are public (this repo is public and they were in the site's code until
10 Nov; they are still the fallbacks in `src/app/api/ghl-form/route.ts`). A spammer who has them can skip the site
and post straight to GoHighLevel. Brett, 10 Nov: "no time now". The fix, when he is ready:
1. Brett makes three new Inbound Webhook addresses in the GHL dashboard (one per workflow: free eBook, Book Brett,
   Master's Edge application). Walk him through one at a time; GHL workflows cannot be edited through the API.
2. Save each in Vercel (production) as `GHL_EBOOK_WEBHOOK_URL`, `GHL_BOOK_BRETT_WEBHOOK_URL`,
   `GHL_APPLY_WEBHOOK_URL` (the route already reads them first). Never paste them into the repo or the notes.
3. Remove the three fallback addresses from `src/app/api/ghl-form/route.ts`, redeploy, test each form with a real
   entry (Brett's OK first: it creates a real lead), then turn the old webhook triggers off in GHL.
Also ask Brett whether spam still arrives; have him forward any that gets through, then widen
`src/lib/spam-signals.ts` (tests first). Offered, not decided: Cloudflare Turnstile as a second layer.

**12 Nov 2026 (Session 42, last), /media-kit BOTTOM BAND, LIVE (Brett: "push it all live … this is our new source of truth"):**
the last stock photo (`/heroes/speaking.jpg`, another speaker) is gone from the site: "Ready to Book Brett?" now sits over Brett smiling at
the room (Phoenix 10:59.7, wider camera), placed at the left edge so he shows beside the panel (`media-kit-final-phoenix-3.jpg`, 2760x1080:
the frame plus a blurred extension to the right). horizon-check PASS.

**12 Nov 2026 (Session 42, later), MORE BACKGROUND VIDEOS, LIVE (Brett: "all of these updates … are great. lets make this live and our new source of truth"; main `a7bb3c8`, every video and still checked byte-identical on www.brettlechtenberg.com):**
Brett: "go with your suggestions … different clips for each page … keep it private". Every page now has its own clip (grey, 10 s, still =
first frame): /book-brett hero = Phoenix 3:56 (Brett head to knees, `book-brett-hero-phoenix.mp4`); /media-kit hero = NO video (Brett didn't
like it): a still of Brett smiling (Phoenix 10:08.9, `media-kit-brett-smile3.jpg`, `beside` layout; 300px of blurred wall added above
the frame so the menu bar never covers his face); /testimonials hero = the earlier USA Martial Arts talk 11:59.5 (`testimonials-hero-usama.mp4`,
source `Brett's Sizzle Reel/Source Videos/Brett_Lechtenberg_Speech USAMA.mov`); /speaking bottom band = Phoenix wide, room raising hands 0:06
(`speaking-final-phoenix.mp4`, `FinalCta` has a new `video` prop); homepage Speaking card = Brett smiling, same moment (`speaking-card-phoenix-smile2.jpg`; first pick had "a weird expression").
Image files get a new name when replaced: Next/Vercel cache optimized images by URL.
Then (Brett: /speaking "initial image is a little frozen … should at least have my eyes open"; "both could use a better smile"): /speaking
hero still = the loop's frame at 1.5 s (`speaking-phoenix-2.jpg`, eyes open) and `PageHero videoStart={1.5}`: `HeroVideo` now loads, waits
1.5 s (was 2.9 s), seeks to `start` and plays, then fades in, so the photo-to-video change is seamless. Card + /media-kit = Phoenix 10:06.6
(big smile, eyes open): `speaking-card-phoenix-smile3.jpg`, `media-kit-brett-smile4.jpg`.
This replaces every use of the stock `/heroes/speaking.jpg` except the /media-kit bottom band. `HeroVideo` now takes an `id` (toggle via
`aria-controls`) so a page can have two, and loads only when near the screen. horizon-check PASS on all five pages; lint + build pass.

**12 Nov 2026 (Session 42), /speaking HERO VIDEO, LIVE (Brett approved; main `27440b5`, verified on brettlechtenberg.com, horizon-check PASS live):** the
stock "speaker on stage" hero photo is replaced by a 10-second grey loop of Brett from the Phoenix "Raise Your Stone" talk (Brett picked
take "C3", source 11:49.66; `public/videos/speaking-hero-phoenix.mp4`, 0.8 MB; still = its first frame, `public/heroes/speaking-phoenix.jpg`).
`PageHero` has a new optional `video` prop (`src/components/horizon/HeroVideo.tsx`): loads only on screens 768px+ with motion allowed and
Data Saver off (phones and reduce-motion keep the still), fades in after the hero's load animation, pause/play button (WCAG 2.2.2), same
`--pos`/`--shift` as the photo (shift 18% on wide screens keeps Brett left of the copy and a child at the frame edge out of view).
horizon-check PASS (1440/1920/2560). The bottom "First Step" band still uses the stock photo. Project notes:
`~/Desktop/BL - Brett Lechtenberg/Projects/Website Background Video - Nov 2026/`.

**12 Nov 2026 (Session 42), SIZZLE REEL v5.10 LIVE:** `public/videos/sizzle-reel-2026.mp4` replaced with v5.10 (Brett approved):
three shots from the 7 Nov Phoenix "Raise Your Stone" talk + background music down 40%. Same length (3:26.6), so the "3:27"
captions on /speaking, /media-kit and /book-brett are unchanged; poster unchanged (same opening). Master + rollback (v5.7 archive):
`~/Desktop/BL - Brett Lechtenberg/Projects/Brett's Sizzle Reel/00 CURRENT - APPROVED (v5.10 FINAL, 12 Nov 2026)/`.

**10 Nov 2026 (Session 41), LIVE (main `eec1779`, Vercel Ready, re-tested on brettlechtenberg.com): SPAM FILTER.**
Brett was getting fake leads on the PMMA site (example: `l.e.k.uv.i.m.o.v.u.j353@gmail.com`, message
`cveyQWXcRnQplXSeWVxDI`), sent by a real browser so the usual bot checks pass; he asked for the same fix here.
Same filter as the PMMA site (`src/lib/spam-signals.ts`, layer 5 of `checkBotSignals`): refuses a Gmail address with
4+ dots and a name, company or message that is one random mixed-case word; answers 422 "please email brett@" (never a
silent drop). The eBook box, /book-brett and /masters-edge-program/apply used to post straight from the browser to
GoHighLevel with no checks; they now go through `/api/ghl-form` (bot gate + filter, body forwarded unchanged, so the
GHL workflows see the same fields). `/api/workbook-lead` got the gate too; honeypot is now read-only + hidden (TSAI's
4 Nov AutoFill fix). /book-brett no longer shows "Request Received" when the filter refuses. Tests:
`node --test --experimental-strip-types scripts/spam-signals-unit-test.ts` (3). Live checks 10 Nov: spam refused on
all five forms (eBook, Book Brett, Apply, team quiz, workbook) and in a real browser on the three page forms; a
real-person entry was tested only locally against a stand-in (a live one would create a real GHL lead). Sister
changes the same day: PMMA `0ddcfa2`, TSAI-Site `418dc50`.

**State before Session 41:** everything committed, pushed and live (main = `a3763b7`, Vercel Ready, checked on brettlechtenberg.com).
Session 40 = the site no longer looks narrow on big monitors (see the "Session 40" entry below; no open items from it;
next is still Brett's plan below, item 1 = own CRM). Earlier state: main was `ddff9f2` / `horizon-inner` before Sessions 38–40. Horizon redesign
COMPLETE on every public page; workbook typing fix + samurai background; Bill's quote = book back cover; no prices on
the site; full-site ESLint 0/0. Details in the Session 37 entries below.

**1 Nov 2026 (Session 38), LIVE (main f3b33f9):** /masters-edge book band cover is now the `Book3D` (real spine, hover
turn, `.cover-3d`); /books free Rockstar Team eBook is a straight `Book3D` from the real eBook cover
(`public/horizon/books/rockstar-team-cover.jpg`, page 1 of the PDF), tilted white card removed, hover turn on the whole card.
Workbook (`/masters-edge/workbook`): toolbar now pinned at the very top (`sticky top-0`, no `pt-24`); it had left
room for a site menu the workbook never had, showing a gap above it (main 4efb144).

**1 Nov 2026 (Session 39), LIVE (main dd2cbcb): POWER HUB + BUDGET & SALES.** `/hub` is now the **Power Hub** (left
menu: Dashboard (Budget) · Monthly Setup · Messaging · Academy · CRM soon); login lands on `/hub/budget`, a port of the
PMMA Budget fitted to Brett: 6 income lines (group / individual coaching, company / hourly consulting at $500/hr, other,
not-BL-business), Stripe read-only catch-up (`BL_STRIPE_READ_KEY`), checks / transfers / cash / other, calendar-day pace,
Clients + Needs-attention cards, CSV, 19th/20th reminders (OFF). 5 new `bl_budget_*` tables (Brett ran the SQL; RLS on).
New `HUB_PASSWORD` set by Brett. November set up by Brett. Everything: `docs/BUDGET.md`. Plan item 2 below = DONE (income
side); expenses come after the income dashboard is proven. Open: monthly CSV backup outside Supabase + check Supabase
backups (free plan); Stripe matching words are guesses until real BL payments arrive.

**1 Nov 2026 (Session 40), LIVE: WIDE SCREENS.** Brett: the site looked narrow on big monitors. Every size, gap and
font in `src/styles/horizon.css` is now `calc(Npx * var(--bl-k))`; `--bl-k` = 1 below 1680px (phones/tablets/laptops
pixel-identical to before, checked on all 19 pages), then 1.08 / 1.15 / 1.24 / 1.32 at 1680 / 1880 / 2160 / 2440px.
Section padding (`--sec-pad`), footer padding, form-card padding and the praise quote mark stay unscaled so empty
bands stay under the Horizon 220px limit. Quiz + Privacy/Terms (Tailwind) scale via Tailwind's size variables on
`.quiz-host` / `.legal`. **Any new CSS in horizon.css: write px sizes as `calc(Npx * var(--bl-k))`.** All pages pass
`horizon-check.cjs` at 1440/1920/2560; no sideways scroll up to 3840px.

**NEXT SESSION — Brett's plan (31 Oct 2026):**
1. **Build our own CRM and retire Go High Level.** This CONTINUES the existing **Edge CRM** project (say "resume Edge
   CRM"; notes `docs/crm/RESUME-PROMPT.md` + `docs/crm/DECISIONS.md`): Phase 1 shipped 17 Sep 2026 (/hub off GHL: Twenty
   CRM + Resend); Phase 2 plan (`docs/crm/05-PHASE2-PLAN.md`) has been waiting for Brett's approval since then. Start there,
   don't start a new CRM. **2 Nov 2026: TSAI's first form (GEW free book, totalsuccessai.com/gew) was built on Edge CRM** in
   TSAI-Site branch `wip/2026-11-02-gew-book-download` (see `docs/crm/RESUME-PROMPT.md`); reuse its `lib/lead.ts` pattern here. Every GHL touch point still on this site today (move each one over, then remove GHL):
   - Booking link `links.booking` in `src/lib/utils.ts` (GHL booking widget) — used by every "Talk With Brett" button.
   - Book Brett form → GHL webhook (`src/app/book-brett/page.tsx`).
   - 12-Week Program application → GHL webhook + tags (`src/app/masters-edge-program/apply/page.tsx`; tags
     me-lead, ME - Group Coaching Interest, ME - Personal Coaching Interest, ME - Wants Call).
   - Free eBook form → GHL webhook (`src/components/ui/EbookModal.tsx`).
   - Rockstar Team Quiz → `/api/team-lead` → env `GHL_TEAM_WEBHOOK_URL` (`src/app/api/team-lead/route.ts`).
   - Workbook started/completed → `/api/workbook-lead` → env `GHL_WORKBOOK_STARTED_URL` / `GHL_WORKBOOK_COMPLETED_URL`.
   - Comms Hub messaging (`src/lib/messaging-render.ts`, "GHL lead" merge vars; hub email deliverability item below).
   Supabase (project `yrfsquzzbgnmkfbuapfk`, already used by the Academy + Comms Hub) is the natural home for contacts.
   Plan first, keep every form working during the switch, and test with webhooks intercepted (never real test leads).
   Load the `durable` skill before creating or reshaping any stored data.
2. ~~**Build our own budgeting workflows**~~ DONE 1 Nov 2026 (income side: Power Hub → Budget, `docs/BUDGET.md`); expenses next, after it's proven.
3. **Connect the site to the Brettlechtenberg Stripe account** (`acct_16xJo3Kq6AqfCeIO`). The Academy already uses it
   (see "STATE AT END OF SESSION 30": `src/lib/stripe.ts`, `api/academy/checkout`, `api/stripe/webhook`; key in Vercel
   prod + `.env.local`, rotate with `scripts/add-stripe-key.sh`). Next: coaching/program payments once Brett sets his
   new pricing models (prices were removed 31 Oct; they go back in the 12-Week Program "Two Ways to Work With Brett"
   section and the Apply options).


**Updated:** September 27, 2026 (end of Session 32: website copy + one-sheets)
**Since then:** Oct 9, 2026, Session 33: TSAI logo image fixed on /about and /ai-advisory (`0def7f4`, live).
Oct 11, 2026, Session 34: sizzle reel v5 (3:25) replaced v3.1 in `public/videos/sizzle-reel-2026.mp4`; captions 2:56 -> 3:25 on /speaking,
/media-kit, /book-brett (`a482d98`, live, verified). Reel project: `~/Desktop/BL - Brett Lechtenberg/Projects/Brett's Sizzle Reel/RESUME_PROMPT.md`.
Oct 18, 2026, Session 35: sizzle reel v5.7 (3:27) replaced v5 in `public/videos/sizzle-reel-2026.mp4`; captions 3:25 -> 3:27
(v5 archived in the reel project for rollback).
Oct 16, 2026: Academy Forge engine upgrade (`0e93315`, live via vercel --prod): the academy gained "Back to main site"
(header, menu moves to a second row; and a big button at the foot of every academy page), Change password on Profile,
and the light/dark fix. Member surveys are installed but OFF (`src/content/academy/surveys.ts` empty) until Brett
approves `~/Desktop/BL - Brett Lechtenberg/Projects/Academy Upgrade - Oct 2026/Survey questions - DRAFT for approval.md`;
before turning them on, paste `supabase/academy-schema.sql` in BL's Supabase SQL editor (no access token here).
Later on Oct 16 (`0c5b17b`, live): surveys turned ON with PROPOSED questions so Brett can try them (database done; Brett is
on the survey team). Wording edits go in `src/content/academy/surveys.ts`.
Restore tag `pre-engine-upgrade-2026-10-16`. Engine notes: `~/dev/academy-forge/RESUME-PROMPT.md`.
Oct 20, 2026, Session 36: THE MASTER'S EDGE BOOK IS OUT (published Oct 19: paperback amazon.com/dp/B0HNHZ2D7M,
Kindle amazon.com/dp/B0HNJ378J6). Every "coming October 2026" is now "out now": /books/masters-edge rebuilt (real cover,
Buy Paperback / Kindle buttons, about-the-book, 19 chapters, Sam Beard quote, Book JSON-LD with ISBN, new OG image
public/books/masters-edge-og.jpg), /books card, /masters-edge (new book band), /media-kit (bio + real cover), /about,
/speaking, llms.txt, Academy book-course banner (public/academy/covers/masters-edge-book.jpg), both one-sheets
re-rendered + synced. Later Oct 20: Brett confirmed EIGHT books (5 bestsellers); count updated site-wide (home, /about, /books, /media-kit,
/speaking, /book-brett, /masters-edge-program) + one-sheets, business card, pull-up banner re-rendered and synced.
Still open: the published book's About the Author + KDP description still say "seven books" (book project, not this repo); /books hero background
still uses the old stack mockup (pre-publication cover, dimmed); Bill's quote deliberately NOT added to the book page.
Nothing else changed; the state below still holds.

**Oct 30, 2026, Session 37: HORIZON REDESIGN LIVE (Version D).** Brett approved and it went live on main.
New home page plus new header and footer on all 20 public pages, built from the Horizon master
(`~/dev/pts-style-mockups/HORIZON-D-MASTER.md`, tag `horizon-d-master`) in Brett's brand (Montserrat + Inter;
cranberry/gold/black/white). Same words, links, numbers, forms, academy, analytics and SEO. Files: `src/styles/horizon.css`
(scoped `.bl-h`), `src/components/horizon/HorizonMotion.tsx`, `src/components/layout/Header.tsx` + `Footer.tsx`, motion flag in
`src/app/layout.tsx`, photos in `public/horizon/` (Limitless hero from Brett's original file; compass + climber CC0 rawpixel).
Good Things Utah video loads from YouTube only on Play (Brett OK'd). "How Brett Works With You" = three cards side by side
(Brett: the sideways strip looked out of balance on full screen). Inner pages kept their own content; only header/footer changed.
**Restore point:** tag `pre-horizon-2026-10-30` (main before this). Every change must pass
`node ~/dev/pts-style-mockups/_tools/horizon-check.cjs https://www.brettlechtenberg.com/` (empty band ≤ 220px).
Not done (Brett's call): restyling the inner pages' own content in Horizon.

**Oct 30, 2026, Session 37 (later): HORIZON INNER PAGES, GROUP 1 LIVE (About, Coaching, The Master's Edge).**
Brett chose **Option A**: dark Horizon tops and feature bands, warm off-white (`--paper`) for reading sections; gold never as
text on light. Shared kit: `src/components/horizon/kit.tsx` (HorizonPage, PageHero, FinalCta, Btn) + the inner-page block
in `src/styles/horizon.css` (`.bl-h-page`, `.sec-paper` / `.sec-night`, cards, quotes, honors). `HorizonMotion` now runs on
any page with `.bl-h-motion` (home + inner). The header stays transparent over photo tops only on paths listed in
`src/components/horizon/pages.ts`: **add each page there when it is converted.** About: top photo = Brett receiving his
8th Dan certificate from Grand Master Na (`public/horizon/about-8th-dan-certificate.jpg`, Brett's pick; the karate kid
"has nothing to do with me"); The Journey = travelling golden line (`src/app/about/Journey.tsx`); "Also" = five honor cards.
Words checked word-for-word against the live pages (only change: About's five typed "•" became drawn dots).
**Restore point:** tag `pre-horizon-inner-2026-10-30`. **Next:** Group 2 (Speaking, AI Advisory, 12-Week Program,
Testimonials), then 3 (Books, Master's Edge book, Media Kit, Blog), then 4 (Book Brett, Contact, Apply, Thank-you, Quiz,
Privacy, Terms: look only, forms and quiz logic untouched). Each group: preview + Brett's OK before main.

**Oct 30, 2026, Session 37 (later): HORIZON INNER PAGES, GROUP 2 LIVE (Speaking, AI Advisory, 12-Week Program, Testimonials).**
Kit additions in `src/components/horizon/kit.tsx`: `LogoStrip` (single client-logo list; home uses it too), `VideoPoster`
(YouTube loads only on Play), `Stats`. Speaking talks = `src/app/speaking/TalkCard.tsx` (flagship open, others collapse);
12-Week questions = `src/app/masters-edge-program/ProgramFaq.tsx` (all answers show without JS). Word check vs live:
AI Advisory + Program identical; Speaking only its 4 counters (real numbers instead of "0+"); Testimonials only the 6
initials badges (now real photos). AI Advisory top = `public/horizon/ai-advisory-soft.jpg`; video posters in
`public/horizon/video/`. **Hover pop** on every box (Brett's request), site-wide at the end of `horizon.css`: uses the
`translate`/`scale` properties because the scroll-in animation leaves an inline `transform` that cancels :hover transforms.
**Gap check at 2560x1300:** the official `horizon-check.cjs` ignores a SIZES env var; patch a copy to test Brett's screen.
**Next:** Group 3 (Books, Master's Edge book, Media Kit, Blog + posts), then Group 4.

**Oct 31, 2026, Session 37 (cont.): HORIZON GROUP 3 LIVE (Books, The Master's Edge book, Media Kit, Blog + 5 posts).**
- `Book3D` in `src/components/horizon/kit.tsx`: a real cover on a CSS 3D book. Master's Edge + Powerful AI use their
  real spines (cut from the print cover PDFs into `public/horizon/books/*-spine.jpg`). Desktop's 3D "Bullyproof" image is
  Volume 4, a different book: do not use it.
- Blog posts: progress bar, sticky "In this article" guide (`src/app/blog/[slug]/PostToc.tsx`), numbered sections,
  drop cap, "Keep reading". Post dates format in UTC (were a day early when built in Utah).
- Flow state post: **no Jamie Wheal** (Brett has no relationship with him), Flow Research Collective / Kotler down to
  one plain-text credit, and **no links to the Flow Research Collective anywhere** (no ongoing relationship).
- **Fonts are stored with the site** (`src/fonts/`, `next/font/local` in `src/app/layout.tsx`): builds no longer
  download from Google Fonts, which failed two Vercel builds. Never switch back to `next/font/google`.
- Readability scan of all converted pages: `/tmp/g1/contrast.cjs` (recreate if gone) – all pass.
- **SEO fix:** `/masters-edge-program`, `/apply`, `/thank-you`, `/privacy`, `/terms` were inheriting the home page's
  canonical (root layout default). Each page now sets `alternates.canonical` to itself; thank-you (noindex) is out
  of the sitemap. **Every new page must set its own canonical.**
**Oct 31, 2026, Session 37 (cont.): HORIZON GROUP 4 LIVE. Every public page is now in the Horizon design.**
Book Brett, Contact, Apply, Thank-you, Rockstar Quiz, Privacy, Terms. Forms unchanged in behaviour (submit handlers
byte-identical to before; same field names, required marks, options, Go High Level webhooks, tags, redirect); labels
now tied to fields. `src/components/RockstarTeamQuiz.tsx` untouched (it sits outside the Horizon wrapper in
`.quiz-host`). Privacy/Terms legal text untouched, shown in `.legal` / `.legal-sheet` (plain CSS, outside `.bl-h`).
Quiz top photo `public/horizon/quiz-team-soft.jpg` (lightly smoothed America First team photo). Books: free-eBook
form loads on demand (`next/dynamic` in `src/app/books/BooksClient.tsx`). **Testing forms:** intercept the webhooks
(never submit test data to the real Go High Level hooks or `/api/team-lead`).
**Not converted on purpose:** `/academy` (own design), `/hub`, `/quiz-results-gallery`.
Books top photo = `public/horizon/books-shelf-soft.jpg` (lighter copy): live slow-phone LCP ~2.0–2.6s (was ~3.0s).
**Workbook (`/masters-edge/workbook`, hidden course):** typing bug fixed 31 Oct (helpers moved outside the page; test:
type a sentence into every box in all 4 weeks). Background = the site's samurai drawing, greyscale at 30% (Brett).
Full-site ESLint is now 0 errors / 0 warnings: keep it that way.
**No prices on the site (Brett, 31 Oct 2026: changing his pricing models).** 12-Week Program "Investment" section is now
"Two Ways to Work With Brett" (Group Coaching = the cohort; Personal Coaching = one-on-one, links to /coaching); details
and investment "shared personally in your conversation with Brett". Apply form question is now "Which coaching option
are you interested in?" (group / personal / not-sure). Go High Level tags: "me-lead" and "ME - Wants Call" unchanged;
"ME - Founding Member Interest" / "ME - Pay in Full Interest" replaced by "ME - Group Coaching Interest" /
"ME - Personal Coaching Interest"; field `investment_preference` kept (now holds the option label).
**Restore points:** `pre-horizon-2026-10-30` (before any Horizon), `pre-horizon-inner-2026-10-30` (home only).

A copy of this file is also at `~/Desktop/BL - Brett Lechtenberg/Projects/_Resume Prompts Archive/Collected 2026-09-28/From Desktop/BrettLechtenberg-Site-RESUME-PROMPT.txt`
(filed off the Desktop 2026-09-28; move log: `~/Documents/File Organization Records/2026-09-28/MOVE-LOG.md`).
Paste the block below into a fresh session.

---

```
Resume work on brettlechtenberg.com (website, speaker one-sheets, and the Master's Edge Academy LMS).

Repo: /Users/brettlechtenberg/dev/BL-2026-Personal-Site  (ONLY this path)
Live: https://www.brettlechtenberg.com   Deploy: `git push origin main`
      (Vercel GitHub auto-deploy fired on every push Sep 27 2026, ~5-9 min per build;
       check `vercel ls --yes`. Fallback only if nothing builds: `npx vercel --prod --yes`)
      PUSH NOTE: the Mac's active gh account is PMMARocks, which gets 403 on this repo.
       Run `gh auth switch -u BrettLechtenbrerg` before pushing (or push with that token).

ADD A LESSON (the usual job now — one line, the `academy` skill does the rest):
  Take ~/Desktop/<file> and add it as a lesson in the business-tools course in the BL.com academy.
  Cheat sheet: ~/Desktop/LMS-HOW-TO.md · prompts: ~/dev/academy-forge/docs/lms/PROMPTS.md · resume: Academy: resume ~/Desktop/LMS - <Title>/

ACADEMY ENGINE (Sep 19 2026): the Academy is now the shared **Academy Forge** engine
  (~/dev/academy-forge — one engine, four brands: BL.com · PMMA · TSAI · GIFT CONNECT).
  BL is consumer #1. Engine files under src/app/academy, src/components/academy, src/lib/academy-*
  are OVERWRITTEN by `bash ~/dev/academy-forge/install.sh bl` — fix engine bugs in the Forge, then reinstall.
  Brand values: src/content/academy.config.ts (generated from brands/bl/academy.json). Tag `pre-academy-forge` = before.

READ FIRST, in order:
  1. docs/SESSION-NOTES.md  — top section (Session 31: Lesson Forge; Session 30: paywall)
  2. docs/ACADEMY.md        — how the Academy is built; "Paywall" section
  3. CLAUDE.md              — project rules + page inventory

FIRST COMMANDS:
  git -C /Users/brettlechtenberg/dev/BL-2026-Personal-Site pull
  git -C /Users/brettlechtenberg/dev/BL-2026-Personal-Site status

STATE AT END OF SESSION 32 (Sep 27, 2026) — everything committed, pushed, deployed, verified live:
- Did ALL of Website-Fixes-For-Coding-Agent.md (tasks 1-5) and
  Speaker-Sheet-Changes-For-Coding-Agent.md (both now in ~/Desktop/Brett's Personal File Website -
  Resume - Coaching Programs 2026/Website and Speaker One-Sheet - Sept 2026/). Brett's writing rules = section 2
  of the website file; the terminology rules are now in CLAUDE.md "Credential Standards".
- /speaking: new wording, testimonials (Lindsey Powers under the reel; Danny Larson,
  Sam Beard, Bill Schuffenhauer in grid), Flow Research Collective pull quote, gallery
  captions with real event names, logo strip in Brett's client order (USA Martial Arts hidden).
- /media-kit: 10 talks, new bios/intros, reel under the one-sheet, Stage and Event Photos,
  Master's Edge cover. Talk subtitles now MATCH /speaking; A Category of One uses
  "Position Yourself So Far Ahead That Comparison Becomes Irrelevant" everywhere.
- /books: Powerful AI Strategies for Business Owners added (cover public/books/powerful-ai-strategies.jpg,
  Amazon dp/B0HH6YZYQV). The Master's Edge = "Coming October 2026".
- /masters-edge: Layer 1 The Science (Three Pillars: First Principles, Frontloading, Flow),
  Layer 2 The Methodology (Mind, Skills, Systems: Mindset Mastery, Skillset Enhancement,
  Systems Design), Layer 3 The Transformation. Workbook pairs them per week.
- Site-wide copy sweep: no em dashes, banned words, acronyms or AI-sounding phrasing
  (two bee sub-agents + manual passes).
- One-sheets rebuilt from scripts/one-sheet/*.html (website + agency), synced to all three
  branding folders. render.cjs now prints a page-fit check and accepts CHROMIUM_PATH.

DONE (Oct 31 2026): Bill Schuffenhauer's quote now matches the back cover of The Master's Edge everywhere
(source of truth, see CLAUDE.md). Both one-sheet PDFs re-rendered and synced to the three branding folders.

OPEN QUESTIONS FOR BRETT (nothing blocked; don't guess):
- RESOLVED Oct 20 2026: Brett says 8 books, 5 bestsellers.
- Pull-up banner (scripts/one-sheet/pullup-banner.html) still says "8 U.S. Presidents";
  one-sheets and website now say "8 United States Presidents". Re-render banner if Brett wants.
- Agency one-sheet page 2 bottom sits ~0.3in into the margin (was like this before Sep 27;
  nothing is cut off). Tighten only if Brett asks.

STATE AT END OF SESSION 31 (Sep 19, 2026):
- Academy Lesson Forge built: scripts/academy-lesson.mjs (init/validate/add/price/
  produce/narrate/ship/status/run), lesson.json schema, docs/lms/*, skill
  ~/.gg/skills/academy.md, narration via ~/dev/audiobook-studio/narrate.sh
  (Kokoro am_michael). Parked ideas: docs/lms/PARKED.md.

STATE AT END OF SESSION 30 (Sep 8, 2026) — everything committed, pushed, deployed:
- Academy per-course PAYWALL is LIVE and smoke-tested in production.
  Signup is free/open (enrollment code EDGE2026 is RETIRED). Each course is a
  one-time Stripe purchase: Framework $99, Business Tools $499, Reclaiming the
  Clock $499, Master's Edge Book $999 — or free with that course's gift code:
  FRAMEWORK-3CTT · TOOLS-V384 · CLOCK-2JJU · BOOK-SXBP (unlimited redemptions).
  Ownership = me_course_access table. Brett's account owns all 4 (legacy).
- Stripe: account "Brettlechtenberg" (acct_16xJo3Kq6AqfCeIO), LIVE mode.
  Products/prices/coupons/webhook all created there. Secret key is in Vercel
  prod + .env.local only (rotate with scripts/add-stripe-key.sh). Stripe CLI is
  paired to that account (`stripe login` if it expired).
- Code map: src/lib/academy-access.ts (ownership), src/lib/stripe.ts,
  api/academy/checkout, api/stripe/webhook, academy/checkout/success,
  modules/[slug]/page.tsx (server-side Locked panel), ModulesGrid (Unlock button).
- NotebookLM batch FINISHED all 43 modules Sep 8 16:16 UTC; LaunchAgent unloaded.
  Nothing is running in the background.
- Brett's operator one-pager: ~/Desktop/Academy-Course-Access-Guide.pdf
  (regenerate: python3 scripts/academy-onepager.py ~/Desktop/Academy-Course-Access-Guide.pdf)

KNOWN LIMITS / IDEAS (not started):
- Media files under public/academy/<slug>/ are public by URL (lesson text,
  flashcards, quizzes ARE gated). Upgrade: private Supabase Storage + signed URLs.
- Gift codes are unlimited-use; make single-use ones in Stripe → Coupons when needed.
- Preview mode still ON inside owned courses (all modules open); linear
  unlock is one commented line in unlockedSlugs() (src/content/academy/modules.ts).
- Sizzle-reel homepage placement (see STATE.md). Quizzes stay hand-written.

Supabase project ref: yrfsquzzbgnmkfbuapfk (Comms Hub + Academy share it).
If paused, docs/SESSION-NOTES.md has the one-line restore command.
Management API token is in macOS Keychain: security find-generic-password -s "Supabase CLI" -w
```

---

## Quick facts (if the docs are unavailable)

- **Working dir:** `/Users/brettlechtenberg/dev/BL-2026-Personal-Site`
  (NEVER `~/Desktop/Claude Projects/...` — dead iCloud copy, corrupts git)
- **GitHub:** https://github.com/BrettLechtenbrerg/BL-2026-Personal-Site
  (gh account `BrettLechtenbrerg`)
- **Academy admin:** `brett@brettlechtenberg.com` (`me_users.role = 'admin'`);
  signup is open (no code); admin review at `/hub/academy`.
- **Stripe:** dashboard.stripe.com → account **Brettlechtenberg** (not
  "Personal Mastery M…"). Webhook endpoint `we_1UDY6lKq6AqfCeIObUIYlrqP`.
- **NotebookLM:** Google AI Pro account, logged in via `notebooklm` CLI
  (`~/.notebooklm/profiles/default/`). Re-auth: `notebooklm login --browser chrome`.
- **Supabase keep-alive:** Vercel cron daily + GitHub Actions 2×/day
  (`.github/workflows/supabase-keepalive.yml`), auto-restores if paused.

## Older open items (pre-Academy, still parked)

- **Hub email → spam** — needs GHL dedicated sending domain DNS. Hub SMS parked
  (location has no phone number). Context: `docs/COMMS_HUB.md`.
- **Speaking stats verification** — 100+/50+/10K+ bar omitted; verify or retire.
- **AFCU letter of recommendation** (Lindsey Powers) — replace her text quote
  card on /speaking when it arrives.
- Sizzle reel v3.1 swipe-cut variant awaiting Brett + Rupert review.
