//==============================================================================
// Lead intake: the shared handler behind /api/lead (and, for one release, the
// three older routes that now only pass through to it).
//   spam filter -> validateLead -> captureLead (CRM, consent, emails, GHL copy)
// The logic lives in src/lib/lead.ts; this file only plugs in the real email
// sender (Resend), consent store (Supabase) and Follow-Up List (Supabase).
//==============================================================================

import { createHash, randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { BRETT_EMAIL } from "@/content/lead-forms";
import { checkBotSignals, rejectBot } from "@/lib/bot-protection";
import { captureLead, isTestEmail, validateLead, type OutgoingEmail, type SendResult } from "@/lib/lead";
import { scheduleLead } from "@/lib/followups-store";
import { grantFormConsent } from "@/lib/messaging/consent";
import { sendEmail } from "@/lib/messaging/resend";
import { textToEmailHtml } from "@/lib/messaging-render";
import { getServiceSupabase } from "@/lib/supabase-admin";

export async function readJsonObject(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

// Resend refuses a repeat key whose message differs at all, so the id we tag the email with must be the same on a
// repeat: it is worked out from the key (and the day, since Resend forgets a key after 24 hours).
function messageIdFor(idempotencyKey: string): string {
  const h = createHash("sha256").update(`${idempotencyKey}|${new Date().toISOString().slice(0, 10)}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function deliver(m: OutgoingEmail): Promise<SendResult> {
  const hubMessageId = messageIdFor(m.idempotencyKey);
  const r = await sendEmail({
    to: m.to,
    subject: m.subject,
    html: m.html ?? textToEmailHtml(m.text),
    text: m.text,
    hubMessageId,
    replyTo: m.replyTo ?? process.env.HUB_REPLY_TO_EMAIL ?? BRETT_EMAIL,
    idempotencyKey: m.idempotencyKey,
  });
  // Resend already has this exact email (a double click, or two requests at once): it went, or is going, once.
  if (!r.ok && /idempoten/i.test(r.error ?? "")) return { ok: true };
  // An email to a lead goes in the hub's log, so delivery and bounces are tracked like any hub email.
  if (m.kind !== "notice") {
    try {
      const { error } = await getServiceSupabase().from("hub_messages").insert({
        id: hubMessageId,
        recipient_name: m.recipientName || null,
        channel: "email",
        to_value: m.to,
        contact_id: m.contactId ?? null,
        provider: r.ok ? "resend" : null,
        provider_message_id: r.providerMessageId ?? null,
        direction: "outbound",
        subject: m.subject,
        body: m.text,
        status: r.ok ? "sent" : "failed",
        error: r.ok ? null : (r.error ?? "Send failed."),
        sent_by: `lead-intake:${m.kind}`,
        batch_id: randomUUID(),
      });
      // 23505 = this email is already in the log (the repeat above).
      if (error && error.code !== "23505") console.error("[lead] hub_messages insert failed:", error.message);
    } catch (e) {
      console.error("[lead] hub_messages insert failed:", e instanceof Error ? e.message : e);
    }
  }
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? "Send failed." };
}

export async function handleLead(
  request: NextRequest,
  body: Record<string, unknown>,
  formId: unknown,
  opts: { consentShown: boolean },
) {
  const verdict = checkBotSignals(request, body);
  if (!verdict.ok) return rejectBot(verdict);

  const checked = validateLead(formId, body, opts);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: checked.status });
  const { lead } = checked;

  const r = await captureLead(lead, { sendEmail: deliver, grantConsent: grantFormConsent, scheduleFollowups: (l) => scheduleLead(l) });
  if (!r.ok) {
    // It reached neither the CRM, GoHighLevel nor Brett's inbox: say so, never a false "success".
    console.error(`[lead] ${lead.formId} LOST: nothing received it.`);
    return NextResponse.json(
      { error: `We could not send this form. Please email ${BRETT_EMAIL}.` },
      { status: 502 },
    );
  }
  return NextResponse.json({
    success: true,
    // Brett's own test addresses get the outcome back, so a live check needs no log reading.
    ...(isTestEmail(lead.email)
      ? {
          test: {
            crm: r.crm.ok ? { personId: r.crm.personId, opportunityId: r.crm.opportunityId, noted: r.crm.noted } : { error: r.crm.error },
            consent: r.consent,
            ghl: r.ghl,
            visitorEmail: r.visitorEmail,
            followups: r.followups,
            notice: r.noticeSent,
          },
        }
      : {}),
  });
}
