# Edge CRM — Decision Log

Append-only. One line per decision. Newest at the bottom.

| Date | Decision | Why |
|---|---|---|
| 2026-09-06 | Replace GHL; pilot on brettlechtenberg.com first | GHL has no workflow-builder API — Claude can't finish automations. BL is lowest risk (no team, no SMS). |
| 2026-09-06 | Architecture = Twenty CRM (brain) + Edge CRM in this repo (hands) | Twenty gives board/notes/MCP day one; sends, waits, webhooks stay as code Claude owns. |
| 2026-09-06 | Twenty **Cloud** ($9), workspace `brettlechtenberg.twenty.com` | No server to babysit for the pilot; self-host escape hatch (AGPL). |
| 2026-09-06 | Drip engine = **Vercel Workflows** | Lives in this repo, plain TS, unlimited sleep, no extra deploy. |
| 2026-09-06 | Email = existing **Resend Free** account, `auth.brettlechtenberg.com` | Already verified (Speaker's Edge). 100/day cap OK for test. Pro ($20) only at cutover if needed. |
| 2026-09-06 | **SMS paused** until rest of system is built (Phase 6) | Brett's call. `sms()` stubbed; Twilio stays the provider when enabled. |
| 2026-09-06 | Keep existing **Google Calendar** | Same one GHL syncs; Cal.com connects to it. |
| 2026-09-06 | Booking = **Cal.com Cloud**, not Google booking page or TidyCal | Zoom in invites required (Google = Meet only); TidyCal has no webhooks. |
| 2026-09-06 | Spam gate = port PMMA `botDefense.ts` + Turnstile + rate limit + quarantine stage | GHL webhooks accept anything; that's the root cause of spam. |
| 2026-09-06 | Twenty MCP via **OAuth** in Claude Code (user scope) | No key in config files. |
| 2026-09-06 | Secrets only in Vercel env (sensitive): `TWENTY_API_KEY`, `RESEND_API_KEY` | Never in git or chat. |
| 2026-09-06 | Phase 1 approved; replies via Reply-To `brett@brettlechtenberg.com` + Twenty Gmail sync, no Resend inbound yet | Zero DNS/risk on Free plan; Resend receiving revisited at Phase 5 with Pro domain. |
| 2026-09-06 | **Phase 1 SHIPPED** — hub runs with zero GHL calls; first email sent via Resend, logged, threaded | Verified live: Twenty leads picker, Add lead (US phone normalized), send → inbox in seconds, Log + Inbox tabs. Hub creds reset (`brett`). |
| 2026-09-06 | Gmail "be careful" banner on `auth.` sender is expected, Brett-only | Same display name as his Workspace account; goes away with `mail.` domain on Resend Pro at cutover. |
| 2026-09-06 | Phase 2 plan drafted (docs/crm/05-PHASE2-PLAN.md); 4 decisions explained, **awaiting Brett's answers** | Root cause of spam found: 3 forms POST browser→GHL webhook directly, no gate. |
| 2026-09-06 | Phase 2 will **dual-send** (Twenty + existing GHL webhooks) until Phase 3 rebuilds follow-ups | Brett's call pending; my pick = dual-send so no follow-up emails silently stop. GHL not cancelled until Phase 5. |
| 2026-09-17 | **Lightfield evaluated; recommendation = don't adopt** (docs/crm/06-LIGHTFIELD-ASSESSMENT.md). Brett to confirm. | Legit ($47M a16z Series A) but built for B2B outbound sales teams; automations start at $999/mo, no SMS, no booking. Stay on Edge CRM. |
| 2026-09-17 | Steal one idea from Lightfield: every interaction auto-lands in the record with time preserved | Three Phase 3 items: verify Twenty Gmail/Calendar sync, `stage_history` table, Fathom summary → Twenty note. No recording/enrichment/prospecting agents. |
| 2026-09-17 | **Fathom** is the meeting recorder (Brett already uses it) — never build recording/transcription | Ingest its summaries via `/api/fathom` in Phase 3. |
| 2026-11-02 | **First TSAI form goes on Edge CRM, not GHL:** free *Powerful AI Strategies* PDF for GEW Utah guests (totalsuccessai.com/gew, live by 13 Nov). Built as an early Phase 2 slice (`/api/lead`, gate, Twenty person + opportunity, Resend email) | Brett's call. Plan: `~/Desktop/TSAI - Total Success AI/Projects/GEW Utah 2026 - AI Marketing Workshop (Nov 16)/BOOK-DOWNLOAD-PLAN.md`. Open: one Twenty workspace or two, Manny's access, consent line, sender. |
| 2026-11-02 | GEW answers: **one Twenty workspace for BL + TSAI** (TSAI label in card name + note until a Brand field is approved); TSAI sender **info@totalsuccessai.com**; consent line approved; **Manny gets Twenty access later**, when TSAI contacts need working (check seat cost first). Built on TSAI-Site branch `gew-book-download` (`lib/lead.ts`, `/api/lead`, `/gew`). | Brett's answers. No `lead_events` table yet: TSAI Supabase holds real data, new table waits for his OK. |
| 2026-11-18 | **Texting = Telnyx, a new texting number for each business (BL, TSAI, PMMA);** no SMS8/MacroDroid on the Mint iPhones | Mint Mobile's terms ban automated/relayed business texting (risk: losing the line). Telnyx ≈ $15–22/mo for ~850 texts vs SMS8 ≈ $90–135. URLs and emails unchanged. Research: `~/dev/TSAI-Site/docs/crm/SMS-TEXTING-RESEARCH.md`. Phase 6 still waits for Brett's go. |
| 2026-11-18 | **Stand-alone rule: Edge CRM uses no GoHighLevel and no Twilio** for any business (Brett) | Texting goes through Telnyx (its own carrier network) behind one `sms()` adapter, so the provider can be swapped without touching workflows. |
| 2027-01-01 | **Part B approved** (plan `~/.gg/plans/bl-off-ghl-part-b.md`); approving it was Brett's yes to the seven B0 suggestions: Twenty's standard stages, one pipeline with cards "BL · form · name", a form counts as OK to be emailed with a line under the button, one `/api/lead` replaces the old routes, GoHighLevel keeps a copy during the side-by-side check, the TSAI spam filter instead of Turnstile, a Google Calendar booking page instead of Cal.com | Brett. This replaces the stages, Turnstile and Cal.com lines of `05-PHASE2-PLAN.md`. |
| 2027-01-01 | **Stage 1, Release 1 LIVE:** all five forms file in Twenty through `/api/lead`; a notice to brett@ for every lead; emails to visitors written but off until Brett OKs the wording (`LEAD-EMAILS-FOR-BRETT.md`) | One switch pair per form (`emailOn`, `ghlCopy` in `src/content/lead-forms.ts`), never both on except the Master's Edge application (its GoHighLevel nurture emails stay until Stage 4). |
| 2027-01-01 | **Unsubscribes always win:** sending a form again never turns emails back on for someone who unsubscribed, bounced or complained (`grantFormConsent`) | Rule from the Edge cutover plan ("Unsubscribes always win"). |
| 2027-01-01 | **One card per person per form**, matched by person + form, not by the name typed | Live check: the workbook can send its email before the name is typed. |
| 2027-01-01 | **Test addresses** `brett+edgetest-…@brettlechtenberg.com` are never forwarded to GoHighLevel; the answer tells the tester what happened | Live checks leave nothing in GoHighLevel. |
| 2027-01-01 | **GoHighLevel webhook addresses live only in Vercel settings**, never in the code | This repo is public on GitHub. The old addresses are still in its history. |
