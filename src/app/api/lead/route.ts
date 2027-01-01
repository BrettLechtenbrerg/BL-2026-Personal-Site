import { NextRequest, NextResponse } from "next/server";
import { handleLead, readJsonObject } from "@/lib/lead-route";

// Edge CRM intake: every public form on the site posts here (src/content/lead-forms.ts lists them).
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  return handleLead(request, body, body.form_id, { consentShown: true });
}
