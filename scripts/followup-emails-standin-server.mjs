#!/usr/bin/env node
// Stand-ins for a LOCAL run of the daily job (/api/cron/client-system) with the automatic follow-up emails, so nothing
// real is touched: the database (Supabase), the CRM (Twenty) and email (Resend) all answer from this one small server.
//   node scripts/followup-emails-standin-server.mjs [port]     (default 4598)
// It starts with four rows in its bl_followups: an F1 due today for a person who said yes to email, one for a person
// with no OK on file, one for a person who unsubscribed, and an F2 due next week. Then start the site from a folder
// with no .env file, with stand-in settings only:
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:4598/supabase SUPABASE_SERVICE_ROLE_KEY=standin TWENTY_API_URL=http://localhost:4598/twenty/rest
//   TWENTY_API_KEY=standin RESEND_BASE_URL=http://localhost:4598/resend RESEND_API_KEY=re_standin CRON_SECRET=standin-cron
//   UNSUBSCRIBE_HMAC_SECRET=standin-unsub [BL_FOLLOWUP_EMAILS=on] [BL_MAILING_ADDRESS="PO Box 000, Test City, UT 00000"] npx next dev -p 3461
//   curl -H "Authorization: Bearer standin-cron" http://localhost:3461/api/cron/client-system
// GET /state shows the rows, the emails that reached "Resend" and the hub log. POST /reset puts the three rows back.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const port = Number(process.argv[2] || 4598);
const denver = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(d);
const today = denver(new Date());
const nextWeek = denver(new Date(Date.now() + 7 * 86400000));

const row = (o) => ({
  id: randomUUID(), first_name: "Ana", last_name: "Standin", business: null, form_id: "ebook", detail: null,
  // 1 Jan 2027 is the first day leads count; due_on is set by hand so the run has something due whatever today is.
  lead_on: "2027-01-01", step_key: "f1-ebook-day3", channel: "email", due_on: today, status: "pending", outcome: null,
  done_on: null, done_by: null, done_at: null, note: null, error: null, attempts: 0, history: [],
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...o,
});
const seed = () => [
  row({ email: "ana@standin.example", person_id: "standin-person-yes" }),
  row({ email: "bo@standin.example", first_name: "Bo", person_id: "standin-person-no-consent" }),
  row({ email: "cy@standin.example", first_name: "Cy", person_id: "standin-person-unsubscribed" }),
  row({ email: "ana@standin.example", person_id: "standin-person-yes", step_key: "f2-ebook-day10", due_on: nextWeek }),
];
const consent = [
  { contact_id: "standin-person-yes", email_marketing: true, email_unsubscribed_at: null },
  { contact_id: "standin-person-unsubscribed", email_marketing: false, email_unsubscribed_at: "2027-01-01T18:00:00.000Z" },
];
const db = { followups: seed(), consent, emails: [], hubMessages: [], requests: [] };

const send = (res, status, json) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(json === undefined ? "" : JSON.stringify(json));
};

// The few PostgREST filters the site uses: eq, lte, gte, in.(a,b).
function matches(record, params) {
  for (const [key, value] of params) {
    if (["select", "order", "limit", "on_conflict"].includes(key)) continue;
    const have = record[key] === null || record[key] === undefined ? null : String(record[key]);
    const [op, ...rest] = value.split(".");
    const arg = rest.join(".");
    if (op === "eq" && have !== arg) return false;
    if (op === "lte" && !(have !== null && have <= arg)) return false;
    if (op === "gte" && !(have !== null && have >= arg)) return false;
    if (op === "in" && !arg.replace(/^\(|\)$/g, "").split(",").map((v) => v.replace(/^"|"$/g, "")).includes(have ?? "")) return false;
  }
  return true;
}

createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = raw ? JSON.parse(raw) : undefined; } catch { body = raw; }
  const u = new URL(req.url, `http://localhost:${port}`);
  const path = u.pathname;
  const params = [...u.searchParams.entries()];
  if (path === "/state") return send(res, 200, db);
  if (path === "/reset" && req.method === "POST") {
    Object.assign(db, { followups: seed(), emails: [], hubMessages: [], requests: [] });
    return send(res, 200, { ok: true });
  }
  db.requests.push(`${req.method} ${path}`);

  // Twenty: no new lead cards, so the sweep adds nothing.
  if (path === "/twenty/rest/opportunities" && req.method === "GET") return send(res, 200, { data: { opportunities: [] }, pageInfo: { hasNextPage: false } });

  // Resend
  if (path === "/resend/emails" && req.method === "POST") {
    const idempotencyKey = req.headers["idempotency-key"];
    const before = db.emails.find((e) => e.idempotencyKey && e.idempotencyKey === idempotencyKey);
    if (before) return send(res, 200, { id: before.id });
    const id = randomUUID();
    db.emails.push({ id, idempotencyKey, ...body });
    return send(res, 200, { id });
  }

  // Supabase (PostgREST)
  if (path === "/supabase/rest/v1/bl_followups") {
    const hit = db.followups.filter((r) => matches(r, params));
    if (req.method === "GET") return send(res, 200, hit);
    if (req.method === "PATCH") {
      for (const r of hit) Object.assign(r, body);
      return send(res, 200, hit);
    }
    if (req.method === "POST") return send(res, 201, []);
  }
  if (path === "/supabase/rest/v1/contact_consent" && req.method === "GET") return send(res, 200, db.consent.filter((r) => matches(r, params)));
  if (path === "/supabase/rest/v1/hub_messages" && req.method === "POST") {
    db.hubMessages.push(body);
    return send(res, 201);
  }
  return send(res, 404, { error: "stand-in: no such route" });
}).listen(port, () => console.log(`follow-up stand-ins listening on http://localhost:${port} (today ${today})`));
