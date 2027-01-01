import { NextRequest, NextResponse } from "next/server";
import { handleLead, readJsonObject } from "@/lib/lead-route";

// OLD ROUTE, kept for one release (1 Jan 2027): the Master's Edge workbook now posts to /api/lead. A workbook still
// open in someone's browser from before the release posts here; it is passed to the same intake (no consent line
// was shown).
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  return handleLead(request, body, "workbook", { consentShown: false });
}
