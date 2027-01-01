'use client';

//==============================================================================
// POWER HUB — Upgrade Invitations
//==============================================================================
// People with a payment linked to them, or an Academy member of 60+ days, and
// ticked "good fit" by Brett, are invited to the next step: invited → call set
// → call held → proposal sent → result. Every step is dated; Undo takes back
// the last step; Cancel closes an invitation (never deleted).
// Rules: src/lib/upgrades.ts. API: /api/hub/upgrades. Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { useState } from 'react';
import Link from 'next/link';
import { Ban, Check, RotateCcw, Send, ThumbsDown, ThumbsUp } from 'lucide-react';
import {
  Notices, PageHeader, PageWaiting, btn, btnMain, btnPlain, btnQuiet, card, field, fmtDay, h2, money, useHubAction, useHubData,
} from '@/components/hub/client/api';

interface Candidate {
  email: string; name: string; business: string | null; stage: string; qualifies: boolean; reasons: string[]; missing: string[];
  goodFit: boolean | null; ready: boolean; suggested: string | null; suggestedLabel: string | null; fitNote: string | null; fitBy: string | null;
}
interface Invite {
  id: string; email: string; name: string; offer: string; offerLabel: string; invitedOn: string; invitedBy: string;
  callOn: string | null; callSetBy: string | null; callHeldOn: string | null; callHeldBy: string | null;
  proposalOn: string | null; proposalBy: string | null; proposalCents: number | null;
  result: string | null; resultLabel: string | null; resultOn: string | null; resultBy: string | null; resultCents: number | null;
  recordedAfter: boolean; overrideNote: string | null; readyReason: string | null; notes: string | null;
  cancelled: boolean; cancelledBy: string | null; cancelReason: string | null;
  next: 'call_set' | 'call_held' | 'proposal' | 'result' | null; nextLabel: string | null; stage: string;
}
interface Data {
  today: string; you: string; offers: Record<string, string>; results: Record<string, string>;
  ready: Candidate[]; needsFit: Candidate[]; notFit: Candidate[]; fitNotQualified: Candidate[];
  open: Invite[]; closed: Invite[]; everyone: { email: string; name: string }[];
}
type Act = (body: Record<string, unknown>, ok: string) => void;

const API = '/api/hub/upgrades';
const TITLE = 'Upgrade Invitations';
const DEFAULT_OFFER = 'coaching';
const dollars = (s: string) => { const n = Number(s.replace(/[$,\s]/g, '')); return s.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
const person = (email: string) => `/hub/journey?email=${encodeURIComponent(email)}`;

function InviteStart({ c, offers, busy, onStart, onFit }: {
  c: Candidate; offers: Record<string, string>; busy: boolean;
  onStart: (offer: string, note: string) => void; onFit: (fit: boolean) => void;
}) {
  const [offer, setOffer] = useState(c.suggested ?? DEFAULT_OFFER);
  const [note, setNote] = useState('');
  return (
    <li className={`border rounded-xl p-4 ${c.ready ? 'border-emerald-200 bg-emerald-50' : 'border-gray-200 bg-gray-50'}`}>
      <p className="font-bold text-gray-900"><Link href={person(c.email)} className="hover:underline">{c.name}</Link>{c.business ? <span className="font-normal text-gray-600"> · {c.business}</span> : null}</p>
      {c.reasons.length > 0 && <p className="text-sm text-gray-700">{c.reasons.join(' · ')}</p>}
      {c.missing.length > 0 && <p className="text-sm text-amber-800">{c.missing.join(' · ')}</p>}
      {c.suggestedLabel && <p className="text-sm text-gray-700">Suggested: <strong>{c.suggestedLabel}</strong></p>}
      {c.goodFit !== null && <p className="text-xs text-gray-500">{c.goodFit ? 'Good fit' : 'Not a good fit'}{c.fitBy ? ` (${c.fitBy})` : ''}{c.fitNote ? `: ${c.fitNote}` : ''}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {c.goodFit !== true && <button disabled={busy} onClick={() => onFit(true)} className={`${btn} bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50`}><ThumbsUp size={15} /> Good fit</button>}
        {c.goodFit !== false && <button disabled={busy} onClick={() => onFit(false)} className={btnPlain}><ThumbsDown size={15} /> Not a fit</button>}
        <label className="sr-only" htmlFor={`of-${c.email}`}>Invite {c.name} to</label>
        <select id={`of-${c.email}`} value={offer} onChange={(e) => setOffer(e.target.value)} className={`${field} max-w-full`}>
          {Object.entries(offers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {!c.ready && (
          <>
            <label className="sr-only" htmlFor={`ov-${c.email}`}>Why invite {c.name} anyway</label>
            <input id={`ov-${c.email}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Why invite anyway? (needed)" className={`${field} flex-1 min-w-[180px]`} />
          </>
        )}
        <button disabled={busy || (!c.ready && !note.trim())} onClick={() => onStart(offer, note)} className={btnMain}><Send size={15} /> {c.ready ? 'Invite' : 'Invite anyway'}</button>
      </div>
    </li>
  );
}

function OpenInvite({ u, data, busy, act }: { u: Invite; data: Data; busy: boolean; act: Act }) {
  const [on, setOn] = useState(data.today);
  const [result, setResult] = useState('signed');
  const [amount, setAmount] = useState('');
  const step = u.next ?? 'result';
  const stamps = [
    `Invited ${fmtDay(u.invitedOn)} by ${u.invitedBy}`,
    u.callOn && `Call set for ${fmtDay(u.callOn)}${u.callSetBy ? ` by ${u.callSetBy}` : ''}`,
    u.callHeldOn && `Call held ${fmtDay(u.callHeldOn)}${u.callHeldBy ? ` by ${u.callHeldBy}` : ''}`,
    u.proposalOn && `Proposal ${fmtDay(u.proposalOn)}${u.proposalBy ? ` by ${u.proposalBy}` : ''}${u.proposalCents ? ` (${money(u.proposalCents)})` : ''}`,
  ].filter(Boolean) as string[];
  return (
    <li className="border border-sky-200 bg-sky-50 rounded-xl p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="font-bold text-gray-900"><Link href={person(u.email)} className="hover:underline">{u.name}</Link> <span className="font-normal text-gray-600">· {u.offerLabel}</span></p>
        <p className="text-sm font-semibold text-[#7A1526]">{u.stage}</p>
      </div>
      <p className="text-sm text-gray-700">{stamps.join(' · ')}</p>
      {u.overrideNote && <p className="text-xs text-amber-800">Invited anyway: {u.overrideNote}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-sm text-gray-700" htmlFor={`d-${u.id}`}>{step === 'call_set' ? 'Call date' : 'Date'}<span className="sr-only"> for {u.name}</span></label>
        <input id={`d-${u.id}`} type="date" value={on} onChange={(e) => setOn(e.target.value)} max={step === 'call_set' ? undefined : data.today} className={field} />
        {step === 'result' && (
          <>
            <label className="sr-only" htmlFor={`r-${u.id}`}>Result for {u.name}</label>
            <select id={`r-${u.id}`} value={result} onChange={(e) => setResult(e.target.value)} className={field}>
              {Object.entries(data.results).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </>
        )}
        {(step === 'proposal' || (step === 'result' && result === 'signed')) && (
          <>
            <label className="sr-only" htmlFor={`a-${u.id}`}>Amount in dollars for {u.name} (optional)</label>
            <input id={`a-${u.id}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$ (optional)" className={`${field} w-32`} />
          </>
        )}
        <button disabled={busy} onClick={() => act({ action: 'step', id: u.id, step, on, ...(step === 'result' ? { result } : {}), cents: dollars(amount) }, `${u.name}: ${u.nextLabel} saved.`)}
          className={btnMain}><Check size={15} /> {u.nextLabel}</button>
        {step !== 'proposal' && step !== 'result' && (
          <button disabled={busy} onClick={() => act({ action: 'step', id: u.id, step: 'proposal', on: on > data.today ? data.today : on, cents: dollars(amount) }, `${u.name}: proposal saved.`)}
            className={btnPlain}>Proposal sent (no call)</button>
        )}
        {(u.callOn || u.callHeldOn || u.proposalOn) && (
          <button disabled={busy} onClick={() => act({ action: 'undo', id: u.id }, `${u.name}: last step taken back.`)} className={btnQuiet}><RotateCcw size={15} /> Undo<span className="sr-only"> the last step for {u.name}</span></button>
        )}
        <button disabled={busy} onClick={() => { const r = window.prompt(`Cancel the invitation for ${u.name}? It stays on record.\n\nReason (optional):`, ''); if (r !== null) act({ action: 'cancel', id: u.id, reason: r }, `Invitation cancelled for ${u.name}.`); }}
          className={`${btn} text-red-700 hover:bg-red-50`}><Ban size={15} /> Cancel<span className="sr-only"> the invitation for {u.name}</span></button>
      </div>
    </li>
  );
}

function RecordAfter({ data, busy, act }: { data: Data; busy: boolean; act: Act }) {
  const [email, setEmail] = useState('');
  const [offer, setOffer] = useState(DEFAULT_OFFER);
  const [on, setOn] = useState(data.today);
  const [amount, setAmount] = useState('');
  const label = 'text-xs text-gray-600 flex flex-col gap-1';
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act({ action: 'record_after', email, offer, on, cents: dollars(amount) }, 'Upgrade recorded.'); }}>
      <label className={`${label} min-w-[200px] flex-1`}>Who
        <select value={email} onChange={(e) => setEmail(e.target.value)} className={field} required>
          <option value="">Choose a person</option>
          {data.everyone.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
        </select>
      </label>
      <label className={label}>Upgraded to
        <select value={offer} onChange={(e) => setOffer(e.target.value)} className={field}>
          {Object.entries(data.offers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className={label}>Date
        <input type="date" value={on} max={data.today} onChange={(e) => setOn(e.target.value)} className={field} />
      </label>
      <label className={label}>Amount (optional)
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$" className={`${field} w-32`} />
      </label>
      <button disabled={busy || !email} className={btnPlain}><Check size={15} /> Record it</button>
    </form>
  );
}

export default function UpgradesPage() {
  const { data, error: loadError, notSetUp, reload } = useHubData<Data>(API);
  const { busy, notice, error, act } = useHubAction(API, reload);

  if (!data) return <PageWaiting title={TITLE} subtitle="The next step for ready clients" error={loadError} notSetUp={notSetUp} />;

  const on = (key: string): Act => (body, ok) => { act(key, body, ok); };
  const candidates = [...data.ready, ...data.needsFit, ...data.fitNotQualified];
  return (
    <div className="pb-12">
      <PageHeader title={TITLE} subtitle="Coaching, The Master's Edge Program, AI Advisory and speaking" />
      <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-5xl">
        <Notices notice={notice} error={error || loadError} />
        <section className={card} aria-labelledby="open">
          <h2 id="open" className={h2}>Open invitations ({data.open.length})</h2>
          {data.open.length === 0 ? <p className="text-gray-600 text-sm">None open.</p> : (
            <ul className="space-y-3">{data.open.map((u) => <OpenInvite key={`${u.id}-${u.next}`} u={u} data={data} busy={busy === u.id} act={on(u.id)} />)}</ul>
          )}
        </section>
        <section className={card} aria-labelledby="ready">
          <h2 id="ready" className={h2}>Ready, or waiting for your “good fit” tick ({candidates.length})</h2>
          <p className="text-sm text-gray-600 mb-3">Ready = at least one payment linked to them, or an Academy member for 60 days or more, and ticked “good fit” by you.</p>
          {candidates.length === 0 ? <p className="text-gray-600 text-sm">Nobody yet. Academy members show up after 60 days; buyers once their payment is linked to them on the Budget page.</p> : (
            <ul className="space-y-3">{candidates.map((c) => (
              <InviteStart key={`${c.email}-${c.suggested}`} c={c} offers={data.offers} busy={busy === c.email}
                onStart={(offer, note) => act(c.email, { action: 'start', email: c.email, offer, override_note: note }, `${c.name} invited.`)}
                onFit={(fit) => act(c.email, { action: 'set_fit', email: c.email, good_fit: fit }, fit ? `${c.name}: good fit.` : `${c.name}: not a fit.`)} />
            ))}</ul>
          )}
          {data.notFit.length > 0 && <p className="text-xs text-gray-500 mt-3">Marked not a fit: {data.notFit.map((c) => c.name).join(', ')}.</p>}
        </section>
        <section className={card} aria-labelledby="after">
          <h2 id="after" className={h2}>Record an upgrade that already happened</h2>
          <RecordAfter data={data} busy={busy === 'after'} act={on('after')} />
        </section>
        <section className={card} aria-labelledby="closed">
          <h2 id="closed" className={h2}>Closed ({data.closed.length})</h2>
          {data.closed.length === 0 ? <p className="text-gray-600 text-sm">None yet.</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {data.closed.map((u) => (
                <li key={u.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span><strong>{u.name}</strong> · {u.offerLabel} · {u.stage}{u.resultBy ? ` by ${u.resultBy}` : ''}{u.cancelledBy ? ` by ${u.cancelledBy}` : ''}{u.recordedAfter ? ' · recorded afterwards' : ''}{u.resultCents ? ` · ${money(u.resultCents)}` : ''}</span>
                  {!u.cancelled && <button disabled={busy === u.id} onClick={() => act(u.id, { action: 'undo', id: u.id }, `${u.name}: result taken back.`)} className={btnQuiet}><RotateCcw size={15} /> Undo<span className="sr-only"> the result for {u.name}</span></button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
