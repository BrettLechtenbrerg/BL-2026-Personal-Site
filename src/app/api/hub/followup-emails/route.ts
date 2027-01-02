//==============================================================================
// POWER HUB — automatic follow-up email preview (hub session only; NEVER sends anything)
//==============================================================================
// GET ?step=F1..F12            the email as it would go, with a sample footer
//     &gap=<quiz gap id>       F4 and F5 only (default gap-vision)
//     &first=<first name>      the sample first name (default Alex; empty shows "Hi there,")
//     &format=html             the email itself as a page
// The footer shows the real mailing address if BL_MAILING_ADDRESS is set (else
// "[mailing address not set]") and a placeholder unsubscribe link, never a
// person's own. Nothing is read from or written to the database.
// The real send is the cron (src/app/api/cron/client-system), only when the
// settings allow it. Wording: src/lib/followup-emails.ts.
//==============================================================================

import { NextResponse } from 'next/server';
import { requireHubSession } from '@/lib/hub-session';
import { previewEmail } from '@/lib/followup-send';
import { followupEmailStatus } from '@/lib/followup-send-live';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireHubSession();
  if (denied) return denied;
  const q = new URL(request.url).searchParams;
  const mail = previewEmail({ step: q.get('step'), gap: q.get('gap'), first: q.get('first'), mailingAddress: process.env.BL_MAILING_ADDRESS });
  if (!mail.ok) return NextResponse.json({ error: mail.error }, { status: 400 });
  if (q.get('format') === 'html') return new NextResponse(mail.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const { step, stepKey, day, gap, subject, text, html } = mail;
  return NextResponse.json({ preview: true, sent: false, ...followupEmailStatus(), step, stepKey, day, gap, subject, text, html });
}
