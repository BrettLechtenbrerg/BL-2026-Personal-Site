#!/usr/bin/env node
// Stand-ins for a LOCAL test of the lead forms, so nothing real is touched: the CRM (Twenty), email (Resend),
// GoHighLevel's webhooks and the database (Supabase) all answer from this one small server.
//   node scripts/lead-standin-server.mjs [port] [log file]     (default 4599, /tmp/bl-lead-standin.jsonl)
// Then start the site with (see NEXT_SESSION.md, "Local form test"):
//   TWENTY_API_URL=http://localhost:4599/twenty/rest TWENTY_API_KEY=standin RESEND_BASE_URL=http://localhost:4599/resend
//   RESEND_API_KEY=re_standin NEXT_PUBLIC_SUPABASE_URL=http://localhost:4599/supabase SUPABASE_SERVICE_ROLE_KEY=standin
//   GHL_EBOOK_WEBHOOK_URL=http://localhost:4599/ghl/ebook ... npx next dev -p 3457
// Every request is appended to the log file as one JSON line; GET /state returns what the stand-in CRM holds.
import { createServer } from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const port = Number(process.argv[2] || 4599);
const logFile = process.argv[3] || "/tmp/bl-lead-standin.jsonl";
writeFileSync(logFile, "");
const db = { people: [], cards: [], notes: [], targets: [], emails: [], ghl: [], consent: [], hubMessages: [] };

const send = (res, status, json) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(json === undefined ? "" : JSON.stringify(json));
};

createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = raw ? JSON.parse(raw) : undefined; } catch { body = raw; }
  const u = new URL(req.url, `http://localhost:${port}`);
  const path = u.pathname;
  if (path !== "/state") appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), method: req.method, path, query: u.search, body }) + "\n");
  const filter = u.searchParams.get("filter") ?? "";

  if (path === "/state") return send(res, 200, db);

  // Twenty
  if (path === "/twenty/rest/people" && req.method === "GET") {
    const email = /emails\.primaryEmail\[eq\]:"([^"]*)"/.exec(filter)?.[1];
    return send(res, 200, { data: { people: db.people.filter((p) => p.emails?.primaryEmail === email).slice(0, 1) } });
  }
  if (path === "/twenty/rest/people" && req.method === "POST") {
    const row = { id: randomUUID(), ...body };
    db.people.push(row);
    return send(res, 201, { data: { createPerson: { id: row.id } } });
  }
  if (path.startsWith("/twenty/rest/people/") && req.method === "PATCH") {
    Object.assign(db.people.find((p) => p.id === path.split("/").pop()) ?? {}, body);
    return send(res, 200, { data: {} });
  }
  if (path === "/twenty/rest/opportunities" && req.method === "GET") {
    const m = /name\[eq\]:"([^"]*)",pointOfContactId\[eq\]:"([^"]*)"/.exec(filter);
    return send(res, 200, { data: { opportunities: db.cards.filter((c) => c.name === m?.[1] && c.pointOfContactId === m?.[2]).slice(0, 1) } });
  }
  if (path === "/twenty/rest/opportunities" && req.method === "POST") {
    const row = { id: randomUUID(), ...body };
    db.cards.push(row);
    return send(res, 201, { data: { createOpportunity: { id: row.id } } });
  }
  if (path === "/twenty/rest/notes" && req.method === "POST") {
    const row = { id: randomUUID(), ...body };
    db.notes.push(row);
    return send(res, 201, { data: { createNote: { id: row.id } } });
  }
  if (path === "/twenty/rest/noteTargets" && req.method === "POST") {
    db.targets.push(body);
    return send(res, 201, { data: {} });
  }

  // Resend
  if (path === "/resend/emails" && req.method === "POST") {
    db.emails.push({ ...body, idempotencyKey: req.headers["idempotency-key"] });
    return send(res, 200, { id: randomUUID() });
  }

  // GoHighLevel webhooks
  if (path.startsWith("/ghl/") && req.method === "POST") {
    db.ghl.push({ hook: path.slice(5), body });
    return send(res, 200, { status: "ok" });
  }

  // Supabase (PostgREST)
  if (path === "/supabase/rest/v1/contact_consent" && req.method === "GET") return send(res, 200, []);
  if (path === "/supabase/rest/v1/contact_consent" && req.method === "POST") {
    db.consent.push(body);
    return send(res, 201);
  }
  if (path === "/supabase/rest/v1/hub_messages" && req.method === "POST") {
    db.hubMessages.push(body);
    return send(res, 201);
  }
  return send(res, 404, { error: "stand-in: no such route" });
}).listen(port, () => console.log(`stand-ins listening on http://localhost:${port} (log: ${logFile})`));
