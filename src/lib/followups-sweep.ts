// Daily sweep for the Follow-Up List: every BL lead card made in Twenty since the start date
// (or the last 35 days) gets its follow-up schedule, so a lead whose schedule could not be
// saved when the form came in is never forgotten. Twenty is only READ here.
// A card's name does not say whether a workbook was finished, so a workbook lead found only by
// the sweep gets the day 14 check-in.
// Plain fetch (no '@/' imports) so node --test can load it (scripts/followups-unit-test.ts).
import { twentyCall, type TwentyDeps } from './crm/twenty.ts';
import { isTestEmail } from './lead.ts';
import { FRESH_START, addDays, buildSchedule, formFromCardName, type ScheduleRow } from './followups.ts';
import { insertSchedule, type StoreDeps } from './followups-store.ts';
import { denverDate } from './budget.ts';

export const SWEEP_DAYS = 35;
const PAGE = 200;
const MAX_PAGES = 10;

export interface SweepResult { cards: number; people: number; added: number }

interface Card {
  name?: unknown;
  createdAt?: unknown;
  pointOfContact?: { id?: unknown; name?: { firstName?: unknown; lastName?: unknown }; emails?: { primaryEmail?: unknown } } | null;
}
type PageInfo = { hasNextPage?: boolean; endCursor?: string | null };
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function sweepTwenty(todayYmd: string, deps: TwentyDeps & StoreDeps = {}, nowIso = new Date().toISOString()): Promise<SweepResult> {
  const from = [FRESH_START, addDays(todayYmd, -SWEEP_DAYS)].sort()[1];
  // Midnight in Denver is 06:00 or 07:00 UTC; starting at 06:00 never misses a lead (a few extra are filtered below).
  const filter = `and(name[like]:"BL · %",createdAt[gte]:"${from}T06:00:00Z")`;
  const cards: Card[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = (await twentyCall(deps, `/opportunities?limit=${PAGE}&depth=1&filter=${encodeURIComponent(filter)}${cursor ? `&starting_after=${encodeURIComponent(cursor)}` : ''}`)) as {
      data?: { opportunities?: Card[]; pageInfo?: PageInfo };
      pageInfo?: PageInfo;
    };
    cards.push(...(res.data?.opportunities ?? []));
    const info: PageInfo | undefined = res.pageInfo ?? res.data?.pageInfo;
    if (!info?.hasNextPage || !info.endCursor) break;
    cursor = info.endCursor;
  }
  // Earliest card per person wins (their first contact).
  cards.sort((a, b) => str(a.createdAt).localeCompare(str(b.createdAt)));
  const seen = new Set<string>();
  const rows: ScheduleRow[] = [];
  for (const c of cards) {
    const formId = formFromCardName(str(c.name));
    const p = c.pointOfContact;
    const email = str(p?.emails?.primaryEmail).trim().toLowerCase();
    const createdAt = str(c.createdAt);
    if (!formId || !email.includes('@') || isTestEmail(email) || seen.has(email) || !createdAt) continue;
    const leadOn = denverDate(new Date(createdAt));
    if (leadOn < from) continue;
    seen.add(email);
    rows.push(...buildSchedule({
      email, firstName: str(p?.name?.firstName) || null, lastName: str(p?.name?.lastName) || null,
      personId: str(p?.id) || null, formId, leadOn,
    }, todayYmd, nowIso));
  }
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) added += await insertSchedule(rows.slice(i, i + 500), deps);
  return { cards: cards.length, people: seen.size, added };
}
