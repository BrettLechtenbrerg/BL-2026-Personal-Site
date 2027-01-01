//==============================================================================
// CRM — Twenty client (People only, for now)
//==============================================================================
// Server-only. Talks to the Twenty Cloud REST API for this workspace:
//   https://brettlechtenberg.twenty.com/rest
// Auth: Bearer TWENTY_API_KEY (Vercel env, sensitive).
//
// Shapes are mapped to the hub's existing `HubLead` / `ContactWriteResult`
// types so the /hub routes and page keep their contracts (they used to come
// from src/lib/ghl-*.ts). Best-effort: never throws — returns { ok:false }.
//
// Field shapes verified against twentyhq/twenty main (Sept 2026):
//   name:   { firstName, lastName }
//   emails: { primaryEmail, additionalEmails }
//   phones: { primaryPhoneNumber, primaryPhoneCallingCode, primaryPhoneCountryCode }
// List envelope: { data: { people: [...] }, pageInfo: { endCursor, hasNextPage }, totalCount }
// Filter syntax: ?filter=emails.primaryEmail[eq]:"x"   Duplicate create ⇒ 400 "A duplicate entry was detected".
//==============================================================================

const BASE = process.env.TWENTY_API_URL ?? "https://brettlechtenberg.twenty.com/rest";
const PAGE_LIMIT = 60;
const MAX_PAGES = 20; // 1,200 people — plenty for this site; truncated flag past that.

export interface HubLead {
  contact_id: string;
  first_name: string;
  last_name: string;
  /** Display name — first + last, falling back to email/phone. */
  name: string;
  email: string | null;
  phone: string | null;
  tags: string[];
  /** ISO timestamp when the person was created. */
  date_added: string | null;
}

export interface HubLeadsResult {
  ok: boolean;
  leads: HubLead[];
  tags: Array<{ tag: string; count: number }>;
  truncated: boolean;
  error?: string;
}

export interface ContactWriteResult {
  ok: boolean;
  contactId?: string;
  /** True when Twenty reports a duplicate email/phone. */
  duplicate?: boolean;
  error?: string;
}

interface TwentyPerson {
  id: string;
  createdAt?: string;
  name?: { firstName?: string | null; lastName?: string | null } | null;
  emails?: { primaryEmail?: string | null } | null;
  phones?: {
    primaryPhoneNumber?: string | null;
    primaryPhoneCallingCode?: string | null;
  } | null;
  jobTitle?: string | null;
}

function headers(): Record<string, string> | null {
  const key = process.env.TWENTY_API_KEY;
  if (!key) return null;
  return {
    Authorization: `Bearer ${key}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

/** null ⇒ no API key or network failure (logged). Never throws. */
async function twentyFetch(path: string, init?: RequestInit): Promise<Response | null> {
  const h = headers();
  if (!h) return null;
  const go = () => fetch(`${BASE}${path}`, { ...init, headers: { ...h, ...(init?.headers ?? {}) } });
  try {
    const res = await go();
    // Single retry on rate limit — Twenty Cloud is ~100 req/min per workspace.
    if (res.status !== 429) return res;
    await new Promise((r) => setTimeout(r, 1500));
    return await go();
  } catch (err) {
    console.error("[twenty] fetch failed:", path, err instanceof Error ? err.message : err);
    return null;
  }
}

function toLead(p: TwentyPerson): HubLead | null {
  if (!p.id) return null;
  const first = (p.name?.firstName ?? "").trim();
  const last = (p.name?.lastName ?? "").trim();
  const email = (p.emails?.primaryEmail ?? "").trim() || null;
  const rawPhone = (p.phones?.primaryPhoneNumber ?? "").trim();
  const code = (p.phones?.primaryPhoneCallingCode ?? "").trim();
  const phone = rawPhone ? (rawPhone.startsWith("+") ? rawPhone : `${code}${rawPhone}`) : null;
  const name = [first, last].filter(Boolean).join(" ") || email || phone || "Lead";
  return {
    contact_id: p.id,
    first_name: first,
    last_name: last,
    name,
    email,
    phone,
    // simplification: tags are not modelled in Twenty People yet; the hub's
    // tag filter shows empty until a "tags" multi-select field is added.
    tags: [],
    date_added: p.createdAt ?? null,
  };
}

const q = (s: string) => `"${s.replace(/["\\]/g, "")}"`;

/**
 * Twenty stores phones split: national number + calling code + ISO country.
 * simplification: US/Canada only (+1) — all of Brett's contacts today. Accepts
 * "8017183851", "(801) 718-3851", "+1 801 718 3851", "18017183851".
 */
function normalizeUsPhone(raw: string): { national: string; callingCode: "+1"; countryCode: "US" } | null {
  const digits = raw.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length !== 10) return null;
  return { national, callingCode: "+1", countryCode: "US" };
}

//------------------------------------------------------------------------------
// Read
//------------------------------------------------------------------------------

let cache: { result: HubLeadsResult; loadedAt: number } | null = null;
const CACHE_TTL_MS = 60_000;

/** Drop the cached pull so the next fetch hits Twenty — call after create/delete. */
export function clearLeadsCache(): void {
  cache = null;
}

/** Every person in the workspace, newest first. */
export async function fetchLeads(): Promise<HubLeadsResult> {
  if (cache && Date.now() - cache.loadedAt < CACHE_TTL_MS) return cache.result;

  const leads: HubLead[] = [];
  let cursor: string | null = null;
  let truncated = false;

  for (let page = 0; page < MAX_PAGES; page++) {
    const qs = new URLSearchParams({
      limit: String(PAGE_LIMIT),
      order_by: "createdAt[DescNullsLast]",
      depth: "0",
    });
    if (cursor) qs.set("starting_after", cursor);

    const res = await twentyFetch(`/people?${qs}`);
    if (!res) {
      return { ok: false, leads: [], tags: [], truncated: false, error: "CRM unreachable or TWENTY_API_KEY not set." };
    }
    if (!res.ok) {
      return {
        ok: false,
        leads: [],
        tags: [],
        truncated: false,
        error: `Twenty people fetch failed (${res.status}).`,
      };
    }
    const body = (await res.json().catch(() => ({}))) as {
      data?: { people?: TwentyPerson[] };
      pageInfo?: { endCursor?: string | null; hasNextPage?: boolean };
    };
    for (const p of body.data?.people ?? []) {
      const lead = toLead(p);
      if (lead) leads.push(lead);
    }
    if (!body.pageInfo?.hasNextPage || !body.pageInfo.endCursor) break;
    cursor = body.pageInfo.endCursor;
    if (page === MAX_PAGES - 1) truncated = true;
  }

  const result: HubLeadsResult = { ok: true, leads, tags: [], truncated };
  cache = { result, loadedAt: Date.now() };
  return result;
}

/** First person matching an email or phone — used for dedupe before create. */
export async function findLead(args: { email?: string; phone?: string }): Promise<HubLead | null> {
  const clauses: string[] = [];
  if (args.email) clauses.push(`emails.primaryEmail[eq]:${q(args.email.toLowerCase())}`);
  const phone = args.phone ? normalizeUsPhone(args.phone)?.national : undefined;
  if (phone) clauses.push(`phones.primaryPhoneNumber[eq]:${q(phone)}`);
  if (clauses.length === 0) return null;
  const filter = clauses.length === 1 ? clauses[0] : `or(${clauses.join(",")})`;
  const res = await twentyFetch(`/people?limit=1&depth=0&filter=${encodeURIComponent(filter)}`);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => ({}))) as { data?: { people?: TwentyPerson[] } };
  const first = body.data?.people?.[0];
  return first ? toLead(first) : null;
}

//------------------------------------------------------------------------------
// Write
//------------------------------------------------------------------------------

export async function createLead(args: {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
}): Promise<ContactWriteResult> {
  const existing = await findLead({ email: args.email, phone: args.phone });
  if (existing) {
    return {
      ok: false,
      duplicate: true,
      contactId: existing.contact_id,
      error: "A contact with this email or phone already exists.",
    };
  }

  const body: Record<string, unknown> = {
    name: { firstName: args.firstName, lastName: args.lastName ?? "" },
  };
  if (args.email) body.emails = { primaryEmail: args.email.toLowerCase(), additionalEmails: [] };
  if (args.phone) {
    const p = normalizeUsPhone(args.phone);
    if (!p) return { ok: false, error: "Phone must be a 10-digit US number (or +1XXXXXXXXXX)." };
    body.phones = {
      primaryPhoneNumber: p.national,
      primaryPhoneCallingCode: p.callingCode,
      primaryPhoneCountryCode: p.countryCode,
      additionalPhones: [],
    };
  }

  const res = await twentyFetch("/people", { method: "POST", body: JSON.stringify(body) });
  if (!res) return { ok: false, error: "CRM unreachable or TWENTY_API_KEY not set." };
  const data = (await res.json().catch(() => ({}))) as {
    data?: { createPerson?: { id?: string } };
    messages?: string[];
    error?: string;
  };
  if (res.ok) {
    clearLeadsCache();
    return { ok: true, contactId: data.data?.createPerson?.id };
  }
  const msg = data.messages?.join(" ") ?? data.error ?? res.statusText;
  if (/duplicate/i.test(msg)) {
    return { ok: false, duplicate: true, error: "A contact with this email or phone already exists." };
  }
  return { ok: false, error: `Twenty create failed (${res.status}): ${msg}` };
}

export async function deleteLead(contactId: string): Promise<ContactWriteResult> {
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) return { ok: false, error: "Invalid contact id." };
  const res = await twentyFetch(`/people/${contactId}`, { method: "DELETE" });
  if (!res) return { ok: false, error: "CRM unreachable or TWENTY_API_KEY not set." };
  if (res.ok) {
    clearLeadsCache();
    return { ok: true, contactId };
  }
  return { ok: false, error: `Twenty delete failed (${res.status}).` };
}

//------------------------------------------------------------------------------
// Lead intake (Edge cutover Part B, 1 Jan 2027): person + card + note.
// Used by src/lib/lead.ts. These THROW with a short reason (recordLead reports
// it to Brett); `deps` lets scripts/lead-unit-test.ts stand in for the CRM.
//------------------------------------------------------------------------------

export interface TwentyDeps {
  fetch?: typeof fetch;
  twentyKey?: string;
  /** Full REST base, e.g. https://brettlechtenberg.twenty.com/rest */
  twentyUrl?: string;
}

/** Value of the People "Business" field for brettlechtenberg.com leads (the "BL contacts" view filters on it). */
export const TWENTY_BUSINESS = "BL";

type Json = Record<string, unknown>;

export async function twentyCall(deps: TwentyDeps, path: string, init?: { method?: string; body?: Json }): Promise<Json> {
  const key = deps.twentyKey ?? process.env.TWENTY_API_KEY;
  if (!key) throw new Error("TWENTY_API_KEY not set");
  const base = (deps.twentyUrl ?? process.env.TWENTY_API_URL ?? BASE).replace(/\/+$/, "");
  const method = init?.method ?? "GET";
  const res = await (deps.fetch ?? fetch)(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const body = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) throw new Error(`Twenty ${method} ${path.split("?")[0]} ${res.status}`);
  return body;
}

const dig = (o: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Json)[k] : undefined), o);
const filterQs = (filter: string) => `limit=1&depth=0&filter=${encodeURIComponent(filter)}`;

/**
 * The person with this email, made if missing. Never a second person for one email.
 * A person already there keeps their name; they are marked BL, and a phone they
 * typed fills an empty Phones field only (a number already there is never replaced).
 */
export async function findOrCreatePerson(
  p: { firstName: string; lastName: string; email: string; phone?: string },
  deps: TwentyDeps = {},
): Promise<{ personId: string; isNew: boolean }> {
  const email = p.email.toLowerCase();
  const phone = p.phone ? normalizeUsPhone(p.phone) : null;
  const phones = phone
    ? { primaryPhoneNumber: phone.national, primaryPhoneCallingCode: phone.callingCode, primaryPhoneCountryCode: phone.countryCode, additionalPhones: [] }
    : null;
  const found = dig(await twentyCall(deps, `/people?${filterQs(`emails.primaryEmail[eq]:${q(email)}`)}`), "data", "people", "0") as Json | undefined;
  const foundId = typeof found?.id === "string" ? found.id : undefined;
  if (!foundId) {
    const made = await twentyCall(deps, "/people", {
      method: "POST",
      body: {
        name: { firstName: p.firstName, lastName: p.lastName },
        emails: { primaryEmail: email, additionalEmails: [] },
        business: [TWENTY_BUSINESS],
        ...(phones ? { phones } : {}),
      },
    });
    const personId = dig(made, "data", "createPerson", "id");
    if (typeof personId !== "string" || !personId) throw new Error("Twenty person id missing");
    clearLeadsCache();
    return { personId, isNew: true };
  }
  const has = Array.isArray(found?.business) ? (found.business as unknown[]) : [];
  const patch: Json = {};
  // A person saved without a name (the workbook can send the email before the name is typed) gets it now.
  if (p.firstName && !dig(found, "name", "firstName") && !dig(found, "name", "lastName")) {
    patch.name = { firstName: p.firstName, lastName: p.lastName };
  }
  if (!has.includes(TWENTY_BUSINESS)) patch.business = [...has, TWENTY_BUSINESS];
  if (phones && !dig(found, "phones", "primaryPhoneNumber")) patch.phones = phones;
  if (Object.keys(patch).length) {
    // Labels on a person who is already there never block the lead.
    await twentyCall(deps, `/people/${encodeURIComponent(foundId)}`, { method: "PATCH", body: patch }).catch(() => undefined);
  }
  return { personId: foundId, isNew: false };
}

/**
 * One card per person per form: a second download doesn't add a second card. New cards start in stage NEW.
 * `prefix` ("BL · <form> · ") finds the person's card for that form whatever name was typed that time (a workbook
 * started before the name was typed, "Bob" one day and "Robert" the next).
 */
export async function findOrCreateCard(
  c: { name: string; prefix?: string; personId: string },
  deps: TwentyDeps = {},
): Promise<{ opportunityId: string; isNew: boolean }> {
  const qs = `limit=60&depth=0&filter=${encodeURIComponent(`pointOfContactId[eq]:${q(c.personId)}`)}`;
  const cards = dig(await twentyCall(deps, `/opportunities?${qs}`), "data", "opportunities");
  const existing = (Array.isArray(cards) ? (cards as Json[]) : []).find(
    (o) => typeof o?.name === "string" && (o.name === c.name || (!!c.prefix && o.name.startsWith(c.prefix))),
  )?.id;
  if (typeof existing === "string" && existing) return { opportunityId: existing, isNew: false };
  const made = await twentyCall(deps, "/opportunities", {
    method: "POST",
    body: { name: c.name, stage: "NEW", pointOfContactId: c.personId },
  });
  const opportunityId = dig(made, "data", "createOpportunity", "id");
  if (typeof opportunityId !== "string" || !opportunityId) throw new Error("Twenty opportunity id missing");
  return { opportunityId, isNew: true };
}

/** A note shown on both the card and the person. */
export async function addNote(
  n: { title: string; markdown: string; personId: string; opportunityId: string },
  deps: TwentyDeps = {},
): Promise<{ noteId: string }> {
  const made = await twentyCall(deps, "/notes", { method: "POST", body: { title: n.title, bodyV2: { markdown: n.markdown } } });
  const noteId = dig(made, "data", "createNote", "id");
  if (typeof noteId !== "string" || !noteId) throw new Error("Twenty note id missing");
  for (const target of [{ targetOpportunityId: n.opportunityId }, { targetPersonId: n.personId }]) {
    await twentyCall(deps, "/noteTargets", { method: "POST", body: { noteId, ...target } });
  }
  return { noteId };
}
