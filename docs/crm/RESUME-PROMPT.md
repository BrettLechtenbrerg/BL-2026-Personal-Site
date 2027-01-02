# Edge CRM (GHL replacement) — Resume Prompt

**Updated:** September 17, 2026 (Phase 1 shipped · Phase 2 plan drafted, awaiting approval · Lightfield assessed, recommend not adopting)

> **2 Jan 2027: Part B is COMPLETE. brettlechtenberg.com no longer uses GoHighLevel for anything** (all six stages live; what is left is a short list of small items at the top of `NEXT_SESSION.md`).
>
> **1 Jan 2027: Phase 2 is BUILT and LIVE as "Part B, Stage 1" of the Edge cutover plan** (plan `~/.gg/plans/bl-off-ghl-part-b.md`,
> approved by Brett). All five forms file in Twenty through `/api/lead`, and since Brett's yes that evening the site sends
> the form emails itself (`docs/crm/LEAD-EMAILS-FOR-BRETT.md`); Stages 2 (booking link) and 3 (client system in the hub, reports on) are live too; Stage 4 (twelve automatic follow-up emails) was switched on 2 Jan 2027, and from that day no form goes to GoHighLevel. The state, what is next and what is open are in the first block of the repo's
> `NEXT_SESSION.md`. The "NEXT" and "Decisions open" parts of the prompt below are out of date (decided 1 Jan 2027, see
> `DECISIONS.md`): no Turnstile, no Cal.com, Twenty's standard stages.

> **18 Nov 2026: texting decided + Text button live.** No SMS8/MacroDroid (Mint bans automated texting). Automatic texts
> later via **Telnyx**, a new number per business; **never Twilio or GoHighLevel**. Free tap-to-text is live in the BL Comms
> Hub (Compose → Text (my phone)) and the TSAI Follow-Up List. Research: `~/dev/TSAI-Site/docs/crm/SMS-TEXTING-RESEARCH.md`.

> **2 Nov 2026: first TSAI form built on Edge CRM** (free *Powerful AI Strategies* PDF for GEW Utah guests,
> totalsuccessai.com/gew). Code: TSAI-Site branch `wip/2026-11-02-gew-book-download` (`lib/lead.ts`, `/api/lead`, `/gew`),
> not deployed. Brett's answers: one Twenty workspace for BL + TSAI; TSAI sender info@totalsuccessai.com; Manny gets Twenty
> access later. Waiting on Brett: Twenty key "TSAI-Site" + totalsuccessai.com in Resend. Plan + state:
> `~/Desktop/TSAI - Total Success AI/Projects/GEW Utah 2026 - AI Marketing Workshop (Nov 16)/BOOK-DOWNLOAD-PLAN.md`.

> **31 Oct 2026 — Brett: "build our own CRM and get rid of Go High Level" is the NEXT session's first job.** Pick up at
> Phase 2 (still awaiting approval). The full list of GHL touch points left on the site (booking link, Book Brett,
> Apply, free eBook, quiz and workbook webhooks, hub merge vars) is in the "▶ RESUME HERE" block of the repo's
> `NEXT_SESSION.md`. Note the Apply form's tags changed 31 Oct (prices removed): me-lead, ME - Group Coaching Interest,
> ME - Personal Coaching Interest, ME - Wants Call.

**How to restart:** open a new session and say
> "I want to work on the CRM system for brettlechtenberg.com — read `~/Desktop/EDGE-CRM-RESUME-PROMPT.md` and pick up where we left off."

That file is a copy of this one. All project docs live in the repo at `docs/crm/`.

---

```
Resume the Edge CRM project — replacing GoHighLevel on brettlechtenberg.com (pilot).

Repo: /Users/brettlechtenberg/dev/BL-2026-Personal-Site  (ONLY this path)
Live: https://www.brettlechtenberg.com   Deploy: `npx vercel --prod --yes`

READ FIRST, in order:
  1. docs/crm/DECISIONS.md          — every decision so far (do not re-litigate)
  2. docs/crm/03-BL-PILOT-PLAN.md   — phases, what's done, what's next
  3. docs/crm/02-ARCHITECTURE.md    — diagram + how the pieces fit
  4. docs/COMMS_HUB.md              — the existing /hub we're re-wiring off GHL
  5. CLAUDE.md                      — project rules
  (docs/crm/06-LIGHTFIELD-ASSESSMENT.md — Sept 17 competitor check; 3 items folded into Phase 3)

FIRST COMMANDS:
  git -C /Users/brettlechtenberg/dev/BL-2026-Personal-Site pull --ff-only
  bash /Users/brettlechtenberg/dev/BL-2026-Personal-Site/scripts/academy-batch-ctl.sh status
  claude mcp list | grep twenty        # expect "✔ Connected"

The Academy NotebookLM LaunchAgent may still be running (auto commits + deploys
every 20 min). If running: pull before editing; don't deploy by hand mid-tick.

STATE: Phase 1 SHIPPED (commit 42ac491 + phone fix). /hub sends email via Resend,
  leads from Twenty, log + inbox from hub_messages. GHL fully out of the hub.
  ✅ Twenty Cloud workspace: brettlechtenberg.twenty.com (has AI-generated sample
     fields + a "New opportunity follow-up" workflow — reshape via API later)
  ✅ Vercel env (production, sensitive): TWENTY_API_KEY, RESEND_API_KEY
  ✅ Twenty MCP wired in Claude Code (user scope, OAuth) — Claude can read/write the CRM
  ✅ Resend: existing Free account, auth.brettlechtenberg.com verified
  ✅ Phase 1 built + verified live (docs/crm/04-PHASE1-PLAN.md)
  ✅ Migration 20260907090000_crm_phase1.sql applied in Supabase (bl-comms-hub)
  ✅ Vercel env also has UNSUBSCRIBE_HMAC_SECRET, HUB_USERNAME/PASSWORD reset
  ✅ Resend webhook live (all email events) → /api/webhooks/resend, secret in Vercel
  ⏳ Cal.com account — not created yet (needed in Phase 3)
  ⏸ SMS/Twilio — paused by Brett until Phase 6

NEXT: Get Brett's answers to the 4 Phase 2 decisions, then BUILD Phase 2.
  Plan: docs/crm/05-PHASE2-PLAN.md (drafted, NOT yet approved). Decisions open:
    1. Stages NEW→REVIEW→CONTACTED→BOOKED→MISSED→ENROLLED→LOST — OK or rename?
    2. One pipeline for all 5 forms (my pick) vs separate?
    3. Form submit = email-marketing consent w/ copy under button — OK?
    4. Delete /api/workbook-lead + /api/team-lead outright (my pick) vs alias?
    5. Dual-send to GHL until Phase 3 (my pick) vs clean cut?
  Brett understands: GHL stays live; BL forms just stop feeding it. Cancel = Phase 5.
  Brett's Phase 2 to-do: create free Cloudflare Turnstile site (~5 min) when asked.

SEPT 17 SESSION (notes only, nothing built): assessed Lightfield (lightfield.app) —
  legit, recommended NOT adopting (Brett to confirm). Added to Phase 3: verify Twenty
  Gmail/Calendar sync, `stage_history` table, Fathom summary → Twenty note.
  Brett ALREADY USES FATHOM as his meeting recorder — never build recording.
```

---

## Quick facts

- **Twenty:** https://brettlechtenberg.twenty.com — Settings → MCP & APIs for keys/webhooks.
- **Resend:** shared with Speaker's Edge (`speakers-edge-next` ADR 0003). 100 emails/day cap on Free.
- **GHL still live** on BL until Phase 5 cutover; env vars `GHL_*` untouched so far.
- **Other sites:** PMMA and TSAI are NOT in scope until the BL pilot passes its definition of done.
- **Source of truth is `docs/crm/` in this repo.** The only Desktop copies are this resume prompt (`~/Desktop/EDGE-CRM-RESUME-PROMPT.md` and `~/Desktop/BL - Brett Lechtenberg/Projects/_Resume Prompts Archive/`); the analysis/architecture/plan docs live here only.
