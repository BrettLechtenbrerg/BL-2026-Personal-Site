import { NextRequest, NextResponse } from "next/server";
import { handleLead, readJsonObject } from "@/lib/lead-route";

// OLD ROUTE, kept for one release (1 Jan 2027): the eBook box, Book Brett and the Master's Edge application now post
// to /api/lead. A page still open in someone's browser from before the release posts here; it is passed to the same
// intake. That older page had no consent line under its button, so no OK to be emailed is recorded for it.
// The three GoHighLevel webhook addresses that used to be written here now live only in the site settings.
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  return handleLead(request, body, body.form, { consentShown: false });
}
