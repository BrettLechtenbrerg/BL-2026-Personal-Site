'use client';

//==============================================================================
// POWER HUB — Follow-Up List
//==============================================================================
// Every lead since 1 Jan 2027 has a short schedule of personal touches
// (src/lib/followups.ts). They show here on the day they are due: Done (with
// what happened), Skip, Undo, or stop all follow-ups for a person. Nothing
// here sends an email or a text by itself: the Text button opens Messages on
// the iPhone or Mac with the message filled in, and Brett presses Send.
// The automatic emails (F1 to F12, sent by the daily job) have their own
// section at the bottom: on or why not, what is coming, what went or was skipped.
// API: /api/hub/followups. Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { useState, useSyncExternalStore } from 'react';
import { Check, Loader2, Mail, MessageSquare, Phone, RefreshCw, RotateCcw, SkipForward, UserRound, XCircle } from 'lucide-react';
import {
  Notices, PageHeader, PageWaiting, btn, btnMain, btnPlain, btnQuiet, card, field, fmtDay, h2, link, useHubAction, useHubData,
} from '@/components/hub/client/api';
import { isApple, showPhone, smsHref, telHref } from '@/lib/messaging/text-link';

interface Item {
  id: string; name: string; email: string; business: string | null; source: string; leadOn: string;
  step: string; title: string; hint: string; dueOn: string; status: string;
  outcome: string | null; outcomeLabel: string | null; doneOn: string | null; doneBy: string | null;
  note: string | null; detail: string | null;
  phone?: string | null; textBody?: string;
}
interface EmailItem extends Item { error: string | null; attempts: number }
interface Data {
  today: string; you: string; people: number; outcomes: Record<string, string>;
  overdue: Item[]; dueToday: Item[]; upcoming: Item[]; recent: Item[];
  autoEmails: { on: boolean; why: string | null; waiting: EmailItem[]; recent: EmailItem[] };
}

const API = '/api/hub/followups';
const TITLE = 'Follow-Up List';
const noSubscribe = () => () => {};
const firstName = (item: Item) => item.name.split(' ')[0];

// Text from your own phone: the message is filled in and can be changed before Send.
function TextBox({ item, phone, apple, onTexted }: { item: Item; phone: string; apple: boolean; onTexted: () => void }) {
  const [body, setBody] = useState(item.textBody ?? '');
  const first = firstName(item);
  return (
    <div className="mt-3 bg-white border border-gray-200 rounded-lg p-3">
      <label htmlFor={`t-${item.id}`} className="block text-sm font-semibold text-gray-800">Text message to {first} <span className="font-normal text-gray-600">· {showPhone(phone)}</span></label>
      <textarea id={`t-${item.id}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={600} rows={4} className={`${field} mt-1 w-full`} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <a href={smsHref(phone, body, apple)} onClick={onTexted} className={btnMain}><MessageSquare size={16} /> Text {first}</a>
        <a href={telHref(phone)} className={btnPlain}><Phone size={16} /> Call {first}</a>
        <span className="text-xs text-gray-600">Opens Messages on your iPhone or Mac. You press Send, then Done here.</span>
      </div>
    </div>
  );
}

// No number on file: type one and it is saved in Twenty (only when Twenty has none).
function AddPhone({ item, busy, onSave }: { item: Item; busy: boolean; onSave: (phone: string) => void }) {
  const [phone, setPhone] = useState('');
  const [open, setOpen] = useState(false);
  const first = firstName(item);
  if (!open) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen(true)} className={btnMain}><MessageSquare size={16} /> Text or call {first}</button>
        <span className="text-xs text-gray-600">No phone on file yet</span>
      </div>
    );
  }
  return (
    <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); onSave(phone); }}>
      <label className="w-full text-sm font-semibold text-gray-800" htmlFor={`p-${item.id}`}>{first}&apos;s mobile number (saved in Twenty, then the Text and Call buttons appear)</label>
      <input id={`p-${item.id}`} type="tel" autoComplete="off" autoFocus value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} placeholder="801-555-1234" className={`${field} w-40`} />
      <button disabled={busy || !phone.trim()} className={btnPlain}>Save to Twenty</button>
    </form>
  );
}

function TouchCard({ item, outcomes, busy, apple, overdue, onDone, onSkip, onStop, onPhone }: {
  item: Item; outcomes: Record<string, string>; busy: boolean; overdue: boolean; apple: boolean;
  onDone: (outcome: string, note: string) => void; onSkip: (note: string) => void; onStop: () => void; onPhone: (phone: string) => void;
}) {
  const [outcome, setOutcome] = useState('');
  const [note, setNote] = useState('');
  return (
    <li className={`border rounded-xl p-4 ${overdue ? 'border-orange-200 bg-orange-50' : 'border-sky-200 bg-sky-50'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold text-gray-900">{item.name}{item.business ? <span className="font-normal text-gray-600"> · {item.business}</span> : null}</p>
        <p className={`text-sm ${overdue ? 'text-orange-800 font-semibold' : 'text-gray-600'}`}>{overdue ? 'Was due ' : 'Due '}{fmtDay(item.dueOn)}</p>
      </div>
      <p className="text-sm text-gray-700 mt-0.5"><UserRound size={14} className="inline -mt-0.5" aria-hidden="true" /> {item.title} · came from {item.source} on {fmtDay(item.leadOn)}{item.detail ? ` · ${item.detail}` : ''}</p>
      <p className="text-sm text-gray-600">{item.hint}</p>
      <p className="text-sm mt-1 break-all"><a className={link} href={`mailto:${item.email}`}>{item.email}</a></p>
      {item.phone ? <TextBox item={item} phone={item.phone} apple={apple} onTexted={() => { if (!outcome) setOutcome('emailed'); }} />
        : <AddPhone item={item} busy={busy} onSave={onPhone} />}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`o-${item.id}`}>What happened with {item.name}</label>
        <select id={`o-${item.id}`} value={outcome} onChange={(e) => setOutcome(e.target.value)} className={field}>
          <option value="">What happened?</option>
          {Object.entries(outcomes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="sr-only" htmlFor={`n-${item.id}`}>Note about {item.name}</label>
        <input id={`n-${item.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note (optional)" className={`${field} flex-1 min-w-[160px]`} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => onDone(outcome, note)} className={btnMain}><Check size={16} /> Done</button>
        <button disabled={busy} onClick={() => onSkip(note)} className={btnPlain}><SkipForward size={16} /> Skip</button>
        <button disabled={busy} onClick={onStop} className={`${btn} text-red-700 hover:bg-red-50`}><XCircle size={16} /> Stop all follow-ups for {firstName(item)}</button>
      </div>
    </li>
  );
}

// When a waiting automatic email goes, or why it has not gone.
function emailWhen(item: EmailItem, today: string, on: boolean): string {
  if (item.status === 'failed') return item.attempts >= 3 ? 'Did not send after 3 tries' : 'Did not send; it will be tried again';
  if (item.status === 'sending') return 'Sending now';
  if (item.dueOn > today) return fmtDay(item.dueOn);
  return on ? `Due ${fmtDay(item.dueOn)}, goes with the next morning run` : `Was due ${fmtDay(item.dueOn)}, waiting`;
}

export default function FollowUpsPage() {
  const { data, error: loadError, notSetUp, reload } = useHubData<Data>(API);
  const { busy, notice, error, act } = useHubAction(API, reload);
  const apple = useSyncExternalStore(noSubscribe, () => isApple(navigator.userAgent), () => true);

  if (!data) return <PageWaiting title={TITLE} subtitle="Nobody forgotten" error={loadError} notSetUp={notSetUp} />;

  const stoppedToo = (ok: string) => (r: { stopped?: number }) => `${ok}${r.stopped ? ` (${r.stopped} other touch${r.stopped === 1 ? '' : 'es'} stopped)` : ''}`;
  const stop = (item: Item) => {
    if (!window.confirm(`Stop every waiting follow-up and automatic email for ${item.name}? You can undo each one later.`)) return;
    act(item.id, { action: 'stop', email: item.email }, `Follow-ups stopped for ${item.name}.`);
  };
  const due = [...data.overdue, ...data.dueToday];
  const auto = data.autoEmails;

  return (
    <div className="pb-12">
      <PageHeader title={TITLE} subtitle={`${fmtDay(data.today, true)} · ${data.people} ${data.people === 1 ? 'person' : 'people'} on the list · personal touches first, automatic emails below`} />
      <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-5xl">
        <Notices notice={notice} error={error || loadError} />

        <section className={card} aria-labelledby="todo">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 id="todo" className={`${h2} mb-0`}>Personal touches to do ({due.length})</h2>
            <button disabled={busy === 'sweep'} className={btnPlain}
              onClick={() => act('sweep', { action: 'sweep' }, (r: { people?: number; added?: number }) => `Checked Twenty: ${r.people ?? 0} ${r.people === 1 ? 'person' : 'people'} found, ${r.added ?? 0} new ${r.added === 1 ? 'touch' : 'touches'} added.`)}>
              {busy === 'sweep' ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Check Twenty for new leads
            </button>
          </div>
          {due.length === 0 ? <p className="text-gray-600">Nothing due today.</p> : (
            <ul className="space-y-3">
              {due.map((item) => (
                <TouchCard key={item.id} item={item} outcomes={data.outcomes} busy={busy === item.id} overdue={item.dueOn < data.today} apple={apple}
                  onDone={(outcome, note) => act(item.id, { action: 'done', id: item.id, outcome, note }, stoppedToo(`Marked done: ${item.name}.`))}
                  onSkip={(note) => act(item.id, { action: 'skip', id: item.id, note }, `Skipped: ${item.name}.`)}
                  onStop={() => stop(item)}
                  onPhone={(phone) => act(item.id, { action: 'phone', id: item.id, phone }, `Phone saved in Twenty for ${item.name}. The Text and Call buttons are ready.`)} />
              ))}
            </ul>
          )}
        </section>

        <section className={card} aria-labelledby="next">
          <h2 id="next" className={h2}>Personal touches coming up, next 7 days ({data.upcoming.length})</h2>
          {data.upcoming.length === 0 ? <p className="text-gray-600">Nothing scheduled.</p> : (
            <ul className="divide-y divide-gray-100">
              {data.upcoming.map((item) => (
                <li key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span><strong>{item.name}</strong> · {item.title} · {item.source}</span>
                  <span className="text-gray-600">{fmtDay(item.dueOn)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card} aria-labelledby="done">
          <h2 id="done" className={h2}>Done in the last 7 days ({data.recent.length})</h2>
          {data.recent.length === 0 ? <p className="text-gray-600">Nothing yet.</p> : (
            <ul className="divide-y divide-gray-100">
              {data.recent.map((item) => (
                <li key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <strong>{item.name}</strong> · {item.title} · <span className="capitalize">{item.status}</span>
                    {item.doneOn ? ` ${fmtDay(item.doneOn)}` : ''}{item.doneBy ? ` by ${item.doneBy}` : ''}
                    {item.outcomeLabel ? ` · ${item.outcomeLabel}` : ''}{item.note ? ` · “${item.note}”` : ''}
                  </span>
                  <button disabled={busy === item.id} onClick={() => act(item.id, { action: 'undo', id: item.id }, `Undone: ${item.name} is back on the list.`)} className={btnQuiet}>
                    <RotateCcw size={15} /> Undo<span className="sr-only"> {item.title} for {item.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={card} aria-labelledby="auto">
          <h2 id="auto" className={h2}><Mail size={18} className="inline -mt-1" aria-hidden="true" /> Automatic emails</h2>
          <p className={`text-sm rounded-lg px-3 py-2 ${auto.on ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'}`}>
            {auto.on
              ? 'Automatic emails are on. The site sends each one on its day, in the morning.'
              : `Automatic emails are not going out: ${auto.why}. Nothing is sent until that changes; an email more than 3 days late is skipped, never sent late.`}
          </p>
          <h3 className="font-semibold text-gray-900 mt-4">Coming up, next 7 days ({auto.waiting.length})</h3>
          {auto.waiting.length === 0 ? <p className="text-gray-600 text-sm">None.</p> : (
            <ul className="divide-y divide-gray-100">
              {auto.waiting.map((item) => (
                <li key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span><strong>{item.name}</strong> · {item.title}</span>
                  <span className={item.status === 'failed' ? 'text-orange-800' : 'text-gray-600'}>{emailWhen(item, data.today, auto.on)}</span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="font-semibold text-gray-900 mt-4">Sent or skipped, last 7 days ({auto.recent.length})</h3>
          {auto.recent.length === 0 ? <p className="text-gray-600 text-sm">None yet.</p> : (
            <ul className="divide-y divide-gray-100">
              {auto.recent.map((item) => (
                <li key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <strong>{item.name}</strong> · {item.title} · <span className="capitalize">{item.status}</span>
                    {item.doneOn ? ` ${fmtDay(item.doneOn)}` : ''}{item.status !== 'sent' && item.note ? ` · ${item.note}` : ''}
                  </span>
                  {/* Only what a person closed can be put back; a sent email cannot be unsent. */}
                  {item.status !== 'sent' && item.doneBy && item.doneBy !== 'System' ? (
                    <button disabled={busy === item.id} onClick={() => act(item.id, { action: 'undo', id: item.id }, `Undone: the email to ${item.name} is waiting again.`)} className={btnQuiet}>
                      <RotateCcw size={15} /> Undo<span className="sr-only"> {item.title} for {item.name}</span>
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
