//==============================================================================
// Phone numbers for the Text and Call buttons on the Follow-Up List. Server only.
// Looks each person up in Twenty (People, Phones). Read-only, except addPhone,
// which fills in a number only for someone who has none in Twenty yet.
// Ported from TSAI-Site lib/text-phones.ts (BL has no sign-up phone table and
// no stop list: these are one-to-one texts Brett sends from his own phone).
//==============================================================================
import { twentyCall } from './crm/twenty';
import { twentyPhone, twentyPhoneValue } from './messaging/text-link';

/** Most people looked up per page load (each is one Twenty call). */
export const MAX_LOOKUPS = 30;

type Who = { email: string; personId?: string | null };
type Person = { id?: unknown; phones?: unknown };

const quote = (s: string) => `"${s.replace(/["\\]/g, '')}"`;
const firstPerson = async (filter: string): Promise<Person | undefined> => {
  const body = (await twentyCall({}, `/people?limit=1&depth=0&filter=${encodeURIComponent(filter)}`)) as { data?: { people?: Person[] } };
  return body.data?.people?.[0];
};

async function findPerson(p: Who): Promise<{ id: string; phones: unknown } | null> {
  const byEmail = `emails.primaryEmail[eq]:${quote(p.email)}`;
  let person = await firstPerson(p.personId ? `id[eq]:${quote(p.personId)}` : byEmail);
  // The card's person may have been merged away; try the email too.
  if (!person && p.personId) person = await firstPerson(byEmail);
  return typeof person?.id === 'string' ? { id: person.id, phones: person.phones } : null;
}

/** email → "+1XXXXXXXXXX" for everyone who has a US number on file. Never throws: no number just means no Text button. */
export async function phonesFor(people: Who[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Map(people.map((p) => [p.email, p])).values()].slice(0, MAX_LOOKUPS);
  if (!unique.length || !process.env.TWENTY_API_KEY) return out;
  const found = await Promise.allSettled(unique.map(async (p) => [p.email, twentyPhone((await findPerson(p))?.phones)] as const));
  for (const f of found) if (f.status === 'fulfilled' && f.value[1]) out.set(f.value[0], f.value[1]);
  return out;
}

export type AddPhoneResult = { ok: true } | { ok: false; error: string; status: number };
/** Saves a number in Twenty for someone who has none. A number already there is never replaced. */
export async function addPhone(p: Who, e164: string): Promise<AddPhoneResult> {
  if (!process.env.TWENTY_API_KEY) return { ok: false, error: 'The CRM key is not set up.', status: 503 };
  const person = await findPerson(p);
  if (!person) return { ok: false, error: 'This person is not in the contact list (Twenty) yet.', status: 404 };
  if (twentyPhone(person.phones)) return { ok: false, error: 'They already have a phone number in Twenty. Change it there if it is wrong.', status: 409 };
  await twentyCall({}, `/people/${encodeURIComponent(person.id)}`, { method: 'PATCH', body: { phones: twentyPhoneValue(e164) } });
  return { ok: true };
}
