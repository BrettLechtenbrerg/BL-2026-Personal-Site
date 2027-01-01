'use client';

//==============================================================================
// POWER HUB — Client Journey
//==============================================================================
// Each person from first contact to ongoing client in 7 steps / 100 points
// (src/lib/journey.ts). Overview: leads, calls, clients, rates, needs action;
// click a person for their full journey. Read-only. API: /api/hub/journey
// Docs: docs/HUB-CLIENT-SYSTEM.md
//==============================================================================

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Circle, CircleDot } from 'lucide-react';
import { PageHeader, PageWaiting, card, fmtDay, h2, link, money, useHubData } from '@/components/hub/client/api';

type Stage = 'lead' | 'talked' | 'client' | 'academy' | 'ongoing';
type StepState = 'done' | 'doing' | 'todo';
interface Row {
  email: string; name: string; business: string | null; source: string; firstContact: string | null; stage: Stage;
  score: number; nextStep: string; needsAction: number; overdue: number; paidCents: number; steps: StepState[];
}
interface Overview {
  since: string; leads: number; calls: number; clients: number; academyMembers: number; ongoing: number;
  callRate: number; clientRate: number; needsAction: number; avgScore: number;
  bySource: { source: string; leads: number; clients: number }[];
}
interface ListData {
  today: string; since: string; steps: { num: number; title: string; worth: number; description: string }[];
  stageLabels: Record<Stage, string>; overview: Overview; people: Row[];
}
interface Person {
  email: string; name: string; business: string | null; source: string; firstContact: string | null; stage: Stage; score: number;
  steps: { num: number; title: string; worth: number; earned: number; state: StepState; detail: string }[];
  nextStep: string; needsAction: string[]; paidCents: number; payments: { on: string; cents: number; item: string }[];
  academySince: string | null; upgrade: { offer: string; state: string } | null;
  followups: { step: string; title: string; due: string; status: string; on: string | null; by: string | null; note: string | null }[];
}
interface PersonData { today: string; stageLabels: Record<Stage, string>; person: Person }

const TITLE = 'Client Journey';
const STATE_ICON = { done: CheckCircle2, doing: CircleDot, todo: Circle } as const;
const STATE_COLOR = { done: 'text-emerald-600', doing: 'text-amber-500', todo: 'text-gray-300' } as const;
const STATE_WORD = { done: 'Done', doing: 'Under way', todo: 'Not yet' } as const;
const FILTERS = [['all', 'Everyone'], ['action', 'Needs action'], ['lead', 'Leads'], ['client', 'Clients'], ['academy', 'Academy + ongoing']] as const;
type Filter = (typeof FILTERS)[number][0];

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className="text-2xl font-extrabold text-gray-900">{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function PersonView({ email }: { email: string }) {
  const { data, error, notSetUp } = useHubData<PersonData>(`/api/hub/journey?email=${encodeURIComponent(email)}`);
  if (!data) return <PageWaiting title={TITLE} subtitle="One person, step by step" error={error} notSetUp={notSetUp} />;
  const p = data.person;
  return (
    <div className="pb-12">
      <PageHeader title={p.name} subtitle={`${data.stageLabels[p.stage]} · ${p.score} of 100 points${p.business ? ` · ${p.business}` : ''}`} />
      <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-4xl">
        <Link href="/hub/journey" className="inline-flex items-center gap-1 min-h-[40px] text-sm text-[#9B1B30] hover:underline"><ArrowLeft size={14} /> Everyone</Link>
        <section className={card} aria-label="Summary">
          <p className="text-sm text-gray-700 break-words"><a className={`${link} break-all`} href={`mailto:${p.email}`}>{p.email}</a> · came from {p.source}{p.firstContact ? ` on ${fmtDay(p.firstContact)}` : ''}</p>
          <p className="mt-2 font-semibold text-gray-900">Next: {p.nextStep}</p>
          {p.needsAction.length > 1 && <ul className="mt-1 list-disc pl-5 text-sm text-orange-800">{p.needsAction.slice(1).map((n) => <li key={n}>{n}</li>)}</ul>}
        </section>
        <section className={card} aria-labelledby="steps">
          <h2 id="steps" className={h2}>The 7 steps</h2>
          <ol className="space-y-2">
            {p.steps.map((s) => {
              const Icon = STATE_ICON[s.state];
              return (
                <li key={s.num} className="flex gap-3">
                  <Icon size={20} className={`${STATE_COLOR[s.state]} shrink-0 mt-0.5`} role="img" aria-label={STATE_WORD[s.state]} />
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">{s.num}. {s.title} <span className="font-normal text-gray-500">· {s.earned} of {s.worth}</span></p>
                    <p className="text-sm text-gray-700">{s.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <section className={card} aria-labelledby="touches">
          <h2 id="touches" className={h2}>Follow-up touches</h2>
          {p.followups.length === 0 ? <p className="text-gray-600 text-sm">Not on the Follow-Up List.</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {p.followups.map((f) => (
                <li key={f.step} className="py-2 flex flex-wrap justify-between gap-2">
                  <span>{f.title}{f.note ? <span className="text-gray-500"> · {f.note}</span> : null}</span>
                  <span className="text-gray-600 capitalize">{f.status}{f.on ? ` ${fmtDay(f.on)}` : ` · due ${fmtDay(f.due)}`}{f.by ? ` by ${f.by}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={card} aria-labelledby="pays">
          <h2 id="pays" className={h2}>Purchases{p.paidCents ? ` (${money(p.paidCents)})` : ''}</h2>
          {p.payments.length === 0 ? <p className="text-gray-600 text-sm">No payment is linked to this person yet. Link one on the <Link className={link} href="/hub/budget">Budget page</Link> (“Link to person”).</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {p.payments.map((x, i) => <li key={i} className="py-2 flex justify-between gap-2"><span>{x.item}</span><span className="text-gray-600 whitespace-nowrap">{fmtDay(x.on)} · {money(x.cents)}</span></li>)}
            </ul>
          )}
          {p.academySince && <p className="text-sm text-gray-700 mt-2">Academy member since {fmtDay(p.academySince)}.</p>}
          {p.upgrade && <p className="text-sm text-gray-700 mt-1">Upgrade invitation ({p.upgrade.offer.replace(/_/g, ' ')}): {p.upgrade.state}. <Link className={link} href="/hub/upgrades">Open Upgrades</Link></p>}
        </section>
      </div>
    </div>
  );
}

function JourneyList() {
  const { data, error, notSetUp } = useHubData<ListData>('/api/hub/journey');
  const [filter, setFilter] = useState<Filter>('all');
  const rows = useMemo(() => (data?.people ?? []).filter((p) =>
    filter === 'all' ? true : filter === 'action' ? p.needsAction > 0 : filter === 'lead' ? p.stage === 'lead' || p.stage === 'talked'
      : filter === 'client' ? p.stage === 'client' : p.stage === 'academy' || p.stage === 'ongoing'), [data, filter]);
  if (!data) return <PageWaiting title={TITLE} subtitle="From first contact to ongoing client" error={error} notSetUp={notSetUp} />;
  const o = data.overview;
  return (
    <div className="pb-12">
      <PageHeader title={TITLE} subtitle={`First contact since ${fmtDay(o.since, true)} · 7 steps, 100 points`} />
      <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-6xl">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          <Stat label="Leads" value={o.leads} />
          <Stat label="Calls" value={o.calls} sub={`${o.callRate}% of leads`} />
          <Stat label="Clients" value={o.clients} sub={`${o.clientRate}% of leads`} />
          <Stat label="Academy" value={o.academyMembers} sub="members, all time" />
          <Stat label="Ongoing" value={o.ongoing} sub="all time" />
          <Stat label="Needs action" value={o.needsAction} />
          <Stat label="Average score" value={o.avgScore} sub="of 100" />
        </div>
        {o.bySource.length > 0 && (
          <section className={card} aria-labelledby="src">
            <h2 id="src" className={h2}>Where leads came from</h2>
            <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 text-sm">
              {o.bySource.map((s) => <li key={s.source} className="flex justify-between gap-3"><span>{s.source}</span><span className="text-gray-600 whitespace-nowrap">{s.leads} lead{s.leads === 1 ? '' : 's'} · {s.clients} client{s.clients === 1 ? '' : 's'}</span></li>)}
            </ul>
          </section>
        )}
        <section className={card} aria-labelledby="people">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 id="people" className={`${h2} mb-0`}>People ({rows.length})</h2>
            <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
              {FILTERS.map(([k, label]) => (
                <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
                  className={`px-3 py-1.5 min-h-[40px] rounded-lg text-sm font-semibold border ${filter === k ? 'bg-[#9B1B30] text-white border-[#9B1B30]' : 'bg-white text-gray-700 border-gray-300'}`}>{label}</button>
              ))}
            </div>
          </div>
          {rows.length === 0 ? <p className="text-gray-600 text-sm">Nobody here yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-gray-500 border-b border-gray-200">
                    <th scope="col" className="py-2 pr-3">Person</th><th scope="col" className="py-2 pr-3">Steps</th><th scope="col" className="py-2 pr-3 text-right">Score</th>
                    <th scope="col" className="py-2 pr-3">Stage</th><th scope="col" className="py-2">Next</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    const done = p.steps.filter((s) => s === 'done').length;
                    return (
                      <tr key={p.email} className="border-b border-gray-100 align-top">
                        <td className="py-2 pr-3">
                          <Link href={`/hub/journey?email=${encodeURIComponent(p.email)}`} className="font-semibold text-[#9B1B30] hover:underline">{p.name}</Link>
                          <div className="text-xs text-gray-500">{p.source}{p.firstContact ? ` · ${fmtDay(p.firstContact)}` : ''}</div>
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span className="sr-only">{done} of 7 steps done</span>
                          {p.steps.map((s, i) => { const Icon = STATE_ICON[s]; return <Icon key={i} size={15} className={`inline ${STATE_COLOR[s]}`} aria-hidden="true" />; })}
                        </td>
                        <td className="py-2 pr-3 text-right font-bold">{p.score}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{data.stageLabels[p.stage]}{p.paidCents ? <div className="text-xs text-gray-500">{money(p.paidCents)}</div> : null}</td>
                        <td className={`py-2 min-w-[180px] ${p.needsAction ? 'text-orange-800' : 'text-gray-700'}`}>{p.nextStep}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className={card} aria-labelledby="how">
          <h2 id="how" className={h2}>How the score works</h2>
          <ol className="text-sm text-gray-700 space-y-1">{data.steps.map((s) => <li key={s.num}><strong>{s.num}. {s.title} ({s.worth})</strong>: {s.description}</li>)}</ol>
        </section>
      </div>
    </div>
  );
}

function JourneyPage() {
  const email = useSearchParams().get('email');
  return email ? <PersonView key={email} email={email} /> : <JourneyList />;
}

export default function Page() {
  return <Suspense fallback={null}><JourneyPage /></Suspense>;
}
