--==============================================================================
-- BL CLIENT SYSTEM: FOLLOW-UP LIST + UPGRADE INVITATIONS + REPORT LOG
-- + payer email on budget entries (Edge cutover Part B, Stage 3; 1 Jan 2027)
--==============================================================================
-- The ONE paste for the whole build. NEW tables + one added column only.
-- Nothing existing is changed or deleted. Safe to run twice.
--
-- bl_followups       one row per follow-up touch per lead. One schedule per
--                    person per step: (email, step_key) is unique. Rows are
--                    never deleted by the site; Done / Skip / Undo / Stop only
--                    change status, and every click lands in history.
-- bl_upgrades        one row per upgrade invitation (coaching, The Master's
--                    Edge Program, AI Advisory, speaking): invited -> call ->
--                    proposal -> result, each step dated and named. Cancelled,
--                    never deleted. Only one open invitation per person.
-- bl_upgrade_fit     Brett's "good fit" tick per person (before any invite).
-- bl_report_sends    one row per daily / weekly report sent (no repeats).
-- bl_budget_entries  + payer_email: who paid (from Stripe, or linked by hand),
--                    so the Client Journey knows who bought what.
--
-- Service role only (RLS on, no policies, anon + authenticated revoked),
-- explicit grants (Supabase no longer adds them automatically), same lockdown
-- as bl_budget_* and hub_messages.
--==============================================================================

CREATE TABLE IF NOT EXISTS public.bl_followups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 200),
  first_name  text CHECK (first_name IS NULL OR char_length(first_name) <= 60),
  last_name   text CHECK (last_name IS NULL OR char_length(last_name) <= 60),
  business    text CHECK (business IS NULL OR char_length(business) <= 120),
  person_id   text CHECK (person_id IS NULL OR char_length(person_id) <= 60),
  form_id     text NOT NULL CHECK (form_id ~ '^[a-z0-9-]{2,40}$'),
  -- a few words about what they sent (the quiz's #1 gap, "Workbook: completed")
  detail      text CHECK (detail IS NULL OR char_length(detail) <= 120),
  lead_on     date NOT NULL,
  step_key    text NOT NULL CHECK (step_key ~ '^[a-z0-9-]{2,40}$'),
  -- personal touches only for now; 'email' is kept for the automatic emails of a later stage
  channel     text NOT NULL CHECK (channel IN ('email', 'personal')),
  due_on      date NOT NULL,
  status      text NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'sending', 'sent', 'done', 'skipped', 'failed', 'stopped')),
  -- what happened (talked, emailed, left_message, booked_call, not_interested, other)
  outcome     text CHECK (outcome IS NULL OR outcome ~ '^[a-z_]{2,40}$'),
  done_on     date,
  done_by     text CHECK (done_by IS NULL OR char_length(done_by) BETWEEN 1 AND 40),
  done_at     timestamptz,
  note        text CHECK (note IS NULL OR char_length(note) <= 300),
  error       text CHECK (error IS NULL OR char_length(error) <= 300),
  attempts    smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 50),
  -- every click: [{ "action": "done", "on": "2027-01-05", "by": "Brett", "at": "<timestamp>" }, ...]
  history     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email, step_key)
);
CREATE INDEX IF NOT EXISTS bl_followups_due_idx ON public.bl_followups (due_on) WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS bl_followups_lead_on_idx ON public.bl_followups (lead_on);

CREATE TABLE IF NOT EXISTS public.bl_upgrades (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 200),
  name             text CHECK (name IS NULL OR char_length(name) <= 120),
  person_id        text CHECK (person_id IS NULL OR char_length(person_id) <= 60),
  offer            text NOT NULL CHECK (offer IN ('coaching', 'masters_edge', 'ai_advisory', 'speaking')),
  -- why they were ready (e.g. "Paid for a coaching session (2027-01-12)")
  ready_reason     text CHECK (ready_reason IS NULL OR char_length(ready_reason) <= 300),
  -- "Invite anyway" note when the records say not ready yet
  override_note    text CHECK (override_note IS NULL OR char_length(override_note) <= 300),
  missing_at_start text CHECK (missing_at_start IS NULL OR char_length(missing_at_start) <= 300),
  -- recorded afterwards for an upgrade that already happened
  recorded_after   boolean NOT NULL DEFAULT false,

  invited_on       date NOT NULL,
  invited_by       text NOT NULL CHECK (char_length(invited_by) BETWEEN 1 AND 40),
  call_on          date,
  call_set_by      text CHECK (call_set_by IS NULL OR char_length(call_set_by) BETWEEN 1 AND 40),
  call_held_on     date,
  call_held_by     text CHECK (call_held_by IS NULL OR char_length(call_held_by) BETWEEN 1 AND 40),
  proposal_on      date,
  proposal_by      text CHECK (proposal_by IS NULL OR char_length(proposal_by) BETWEEN 1 AND 40),
  proposal_cents   integer CHECK (proposal_cents IS NULL OR proposal_cents BETWEEN 0 AND 100000000),

  result           text CHECK (result IS NULL OR result IN ('signed', 'not_yet', 'declined')),
  result_on        date,
  result_by        text CHECK (result_by IS NULL OR char_length(result_by) BETWEEN 1 AND 40),
  result_cents     integer CHECK (result_cents IS NULL OR result_cents BETWEEN 0 AND 100000000),

  notes            text CHECK (notes IS NULL OR char_length(notes) <= 300),
  -- every click: [{ "step": "call_held", "on": "2027-01-12", "by": "Brett", "at": "<timestamp>" }, ...]
  history          jsonb NOT NULL DEFAULT '[]'::jsonb,

  cancelled_at     timestamptz,
  cancelled_by     text CHECK (cancelled_by IS NULL OR char_length(cancelled_by) BETWEEN 1 AND 40),
  cancel_reason    text CHECK (cancel_reason IS NULL OR char_length(cancel_reason) <= 300),

  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK ((result IS NULL) = (result_on IS NULL))
);
-- Only one open invitation per person (open = not cancelled and no result yet).
CREATE UNIQUE INDEX IF NOT EXISTS bl_upgrades_one_open
  ON public.bl_upgrades (email) WHERE cancelled_at IS NULL AND result IS NULL;
CREATE INDEX IF NOT EXISTS bl_upgrades_email_idx ON public.bl_upgrades (email);

CREATE TABLE IF NOT EXISTS public.bl_upgrade_fit (
  email      text PRIMARY KEY CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 200),
  good_fit   boolean NOT NULL,
  note       text CHECK (note IS NULL OR char_length(note) <= 300),
  set_by     text NOT NULL CHECK (char_length(set_by) BETWEEN 1 AND 40),
  set_at     timestamptz NOT NULL DEFAULT now(),
  history    jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.bl_report_sends (
  report      text NOT NULL CHECK (report IN ('daily', 'weekly')),
  -- daily: the day covered; weekly: the Monday the email was sent
  report_date date NOT NULL,
  sent_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report, report_date)
);

ALTER TABLE public.bl_budget_entries ADD COLUMN IF NOT EXISTS payer_email text
  CHECK (payer_email IS NULL OR (payer_email = lower(payer_email) AND char_length(payer_email) BETWEEN 3 AND 200));
CREATE INDEX IF NOT EXISTS bl_budget_entries_payer_email_idx ON public.bl_budget_entries (payer_email);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bl_followups', 'bl_upgrades', 'bl_upgrade_fit', 'bl_report_sends']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bl_followups, public.bl_upgrades, public.bl_upgrade_fit TO service_role;
GRANT SELECT, INSERT, DELETE ON public.bl_report_sends TO service_role;

-- Tell the site's API about the new tables and column right away.
NOTIFY pgrst, 'reload schema';

-- Check: ONE row. "all good" = every table exists, is locked (RLS on, no access for
-- the public keys) and the new column is there. Otherwise it names what is missing.
SELECT CASE WHEN problems = '' THEN 'all good' ELSE 'missing: ' || problems END AS result
FROM (
  SELECT concat_ws(', ',
    CASE WHEN NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'bl_followups' AND rowsecurity) THEN 'bl_followups' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'bl_upgrades' AND rowsecurity) THEN 'bl_upgrades' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'bl_upgrade_fit' AND rowsecurity) THEN 'bl_upgrade_fit' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'bl_report_sends' AND rowsecurity) THEN 'bl_report_sends' END,
    CASE WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bl_budget_entries' AND column_name = 'payer_email') THEN 'payer_email column' END,
    CASE WHEN EXISTS (SELECT 1 FROM information_schema.role_table_grants WHERE table_schema = 'public'
                        AND table_name IN ('bl_followups', 'bl_upgrades', 'bl_upgrade_fit', 'bl_report_sends')
                        AND grantee IN ('anon', 'authenticated')) THEN 'lock (public keys still have access)' END,
    CASE WHEN NOT has_table_privilege('service_role', 'public.bl_followups', 'INSERT')
           OR NOT has_table_privilege('service_role', 'public.bl_upgrades', 'UPDATE')
           OR NOT has_table_privilege('service_role', 'public.bl_upgrade_fit', 'INSERT')
           OR NOT has_table_privilege('service_role', 'public.bl_report_sends', 'INSERT') THEN 'site access (service_role grants)' END
  ) AS problems
) c;
