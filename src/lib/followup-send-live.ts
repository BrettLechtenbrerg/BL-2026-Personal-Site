//==============================================================================
// The automatic follow-up emails: the real database, consent store and sender
// (server only). Rules, wording and the run itself: src/lib/followup-send.ts
//==============================================================================
// OFF until BL_FOLLOWUP_EMAILS is exactly "on" AND BL_MAILING_ADDRESS is set
// (both in Vercel). The mailing address is never written in code.
// Sends go through the same Resend helper as the instant emails (same From),
// with the same Reply-To, and land in the hub's message log the same way.
//==============================================================================
import { randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BRETT_EMAIL, SITE } from '../content/lead-forms';
import { denverDate } from './budget';
import { CT, must } from './client-db';
import { FOLLOWUP_COLS, type FollowupRow } from './followups';
import { SETUP_WORDS, emailSetup, type SendDeps } from './followup-send';
import { emailConsentState, unsubscribeToken } from './messaging/consent';
import { sendEmail } from './messaging/resend';

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? SITE).replace(/\/$/, '');
// The same link the Comms Hub puts under its marketing emails (src/lib/messaging/send.ts); /api/unsubscribe takes GET and POST.
const unsubscribeUrl = (personId: string) => `${site()}/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken(personId))}`;

/** For the Follow-Up List page: are the automatic emails going out, and if not, why (a few plain words). */
export function followupEmailStatus(): { on: boolean; why: string | null } {
  const setup = emailSetup({ switchValue: process.env.BL_FOLLOWUP_EMAILS, mailingAddress: process.env.BL_MAILING_ADDRESS, unsubscribeUrl });
  return setup.ready ? { on: true, why: null } : { on: false, why: SETUP_WORDS[setup.reason] };
}

/** `budgetMs`: how long the run may take before the rest waits for tomorrow (the cron also sweeps and reports in its 60 seconds). */
export function liveFollowupEmailDeps(db: SupabaseClient, now = new Date(), budgetMs = 35_000): SendDeps {
  const todayYmd = denverDate(now);
  const deadline = Date.now() + budgetMs;
  return {
    switchValue: process.env.BL_FOLLOWUP_EMAILS,
    mailingAddress: process.env.BL_MAILING_ADDRESS,
    replyTo: process.env.HUB_REPLY_TO_EMAIL ?? BRETT_EMAIL,
    todayYmd,
    nowIso: now.toISOString(),
    batchId: randomUUID(),
    unsubscribeUrl,
    consent: emailConsentState,
    outOfTime: () => Date.now() >= deadline,
    listDue: async () =>
      must(await db.from(CT.followups).select(FOLLOWUP_COLS)
        .eq('channel', 'email').lte('due_on', todayYmd).in('status', ['pending', 'failed', 'sending'])
        .order('due_on').limit(1000)) as unknown as FollowupRow[],
    rowsFor: async (emails) => {
      const rows: FollowupRow[] = [];
      for (let i = 0; i < emails.length; i += 100) {
        rows.push(...(must(await db.from(CT.followups).select(FOLLOWUP_COLS).in('email', emails.slice(i, i + 100)).limit(5000)) as unknown as FollowupRow[]));
      }
      return rows;
    },
    // One UPDATE that only matches a row still exactly as it was read: of two runs, the database lets one through.
    claim: async (row) => {
      const { data, error } = await db.from(CT.followups).update({ status: 'sending', updated_at: new Date().toISOString() })
        .eq('id', row.id).eq('status', row.status).eq('attempts', row.attempts).in('status', ['pending', 'failed']).select('id');
      if (error) throw new Error(error.message);
      return Boolean(data?.length);
    },
    save: async (id, patch, onlyIf) => {
      const update = db.from(CT.followups).update(patch).eq('id', id);
      const { data, error } = await (onlyIf ? update.eq('status', onlyIf.status).eq('attempts', onlyIf.attempts) : update).select('id');
      if (error) throw new Error(error.message);
      return Boolean(data?.length);
    },
    sendEmail,
    logMessage: async (entry) => {
      try {
        const { error } = await db.from('hub_messages').insert(entry);
        // 23505 = this try is already in the log.
        if (error && error.code !== '23505') console.error('[followup-emails] hub_messages insert failed:', error.message);
      } catch (e) {
        console.error('[followup-emails] hub_messages insert failed:', e instanceof Error ? e.message : e);
      }
    },
  };
}
