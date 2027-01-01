//==============================================================================
// Budget: is the payer_email column there yet? (Edge cutover Part B, Stage 3; 1 Jan 2027)
//==============================================================================
// bl_budget_entries.payer_email arrives with the client-system SQL paste
// (supabase/migrations/20270101210000_create_bl_client_system.sql). Until then
// every budget read and write goes without it, so the Budget page behaves as
// it always has. Pure (no imports): scripts/budget-unit-test.ts loads it.
//==============================================================================

/** The database saying "there is no payer_email column" (a read, a filter or a write). */
export const isMissingPayerEmail = (message: string) =>
  /payer_email/.test(message) && /does not exist|schema cache/i.test(message);

type Probe = () => PromiseLike<{ error: { message: string } | null }>;

/**
 * Remembers the answer: "yes" for good (a column does not go away), "no" for a
 * minute (so the page picks the column up soon after the SQL is pasted). Any
 * other error counts as "no" for this one call and is not remembered.
 */
export function linkCheck(ttlMs = 60_000, now: () => number = Date.now) {
  let yes = false;
  let noUntil = 0;
  return async (probe: Probe): Promise<boolean> => {
    if (yes) return true;
    if (now() < noUntil) return false;
    const { error } = await probe();
    if (!error) { yes = true; return true; }
    if (isMissingPayerEmail(error.message)) noUntil = now() + ttlMs;
    return false;
  };
}

/** The first of these that is a real address (Stripe: card details, then the customer, then the receipt address). */
export function firstPayerEmail(...candidates: unknown[]): string | null {
  for (const c of candidates) {
    const e = cleanPayerEmail(c);
    if (e) return e;
  }
  return null;
}

/** A typed email address, tidied; null when it is empty or not an address. */
export function cleanPayerEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}
