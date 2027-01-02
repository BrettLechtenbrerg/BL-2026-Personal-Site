// Edge CRM lead intake for brettlechtenberg.com (Edge cutover Part B, Stage 1; 1 Jan 2027): our own CRM, not GoHighLevel.
// Ported from TSAI-Site lib/lead.ts: form -> /api/lead -> spam filter -> Twenty person + card + note -> consent -> emails.
// Kept free of '@/' imports so node --test can load it (scripts/lead-unit-test.ts); the real email sender and
// consent store are handed in by src/lib/lead-route.ts.
import { createHash } from "node:crypto";
import { addNote, findOrCreateCard, findOrCreatePerson, type TwentyDeps } from "./crm/twenty.ts";
import {
  BOOK_TITLE,
  BOOK_URL,
  BRETT_EMAIL,
  GHL_GAP_NAMES,
  LEAD_FORMS,
  QUIZ_GAPS,
  SITE,
  isLeadFormId,
  type LeadForm,
  type LeadFormId,
  type QuizGapId,
} from "../content/lead-forms.ts";

export interface Lead {
  formId: LeadFormId;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  /** "Label: value" lines, one per answer they gave: the CRM note and the notice to Brett both show them. */
  details: string[];
  quiz?: { topGap: QuizGapId; scores: [QuizGapId, number][]; answers: [string, string][] };
  /** Workbook only. */
  event?: "started" | "completed";
  /** What GoHighLevel has always received for this form, field names unchanged. */
  ghlPayload: Record<string, unknown>;
  /** False when an older copy of a page (no consent line under the button) sent it. */
  consentShown: boolean;
}

export type EmailKind = "ebook" | "quiz" | "book-brett" | "masters-edge-apply" | "notice";
export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  /** Resend drops a repeat of the very same email for 24 hours (double clicks, retries). */
  idempotencyKey: string;
  kind: EmailKind;
  /** The Twenty person, when the email goes to the lead (so it shows in the hub's log and inbox). */
  contactId?: string;
  recipientName?: string;
}
export type SendResult = { ok: true } | { ok: false; error: string };
export type ConsentResult = "granted" | "kept-unsubscribed";

/** What the Follow-Up List is told about a lead (scheduleLead in src/lib/followups-store.ts takes this shape). */
export interface FollowupLead {
  email: string;
  firstName: string;
  lastName: string;
  business: string;
  /** The Twenty person; null when the CRM did not save them. */
  personId: string | null;
  formId: LeadFormId;
  event?: "started" | "completed";
  detail: string | null;
}
export interface FollowupResult {
  ok: boolean;
  added: number;
  error?: string;
  /** The Follow-Up List's table is not in the database yet. */
  notSetUp?: boolean;
}

export interface LeadDeps extends TwentyDeps {
  sendEmail?: (m: OutgoingEmail) => Promise<SendResult>;
  grantConsent?: (contactId: string, source: string) => Promise<ConsentResult>;
  /** Puts the lead's personal touches on the Follow-Up List (/hub/follow-ups). Never blocks or fails the lead. */
  scheduleFollowups?: (lead: FollowupLead) => Promise<FollowupResult>;
  /** Settings (Vercel env): the GoHighLevel webhook addresses live only here. */
  env?: Record<string, string | undefined>;
  /** The switches per form; tests pass their own. */
  forms?: Record<LeadFormId, LeadForm>;
  noticeTo?: string;
  now?: Date;
}

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY_CHARS = 20_000;
// Added by useBotProtection; never stored or forwarded.
const NOT_FORWARDED = ["form", "form_id", "hp_leave_blank", "_elapsed_ms"];

export const splitName = (full: unknown) => {
  const [firstName = "", ...rest] = clean(full, 120).split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
};

// Brett's live-test addresses (brett+edgetest...@brettlechtenberg.com): never forwarded to GoHighLevel, so tests
// leave nothing there; the Twenty records made with them go to the CRM trash after each test.
export const isTestEmail = (email: string) => /^brett\+edgetest[a-z0-9-]*@brettlechtenberg\.com$/i.test(email.trim());

const line = (label: string, v: unknown, max = 2000) => {
  const value = clean(v, max);
  return value ? [`${label}: ${value}`] : [];
};

type Checked = { ok: true; lead: Lead } | { ok: false; error: string; status: number };
const bad = (error: string, status = 400): Checked => ({ ok: false, error, status });

export function validateLead(
  formId: unknown,
  body: Record<string, unknown>,
  opts: { consentShown?: boolean; now?: Date } = {},
): Checked {
  if (!isLeadFormId(formId)) return bad("Unknown form.");
  const email = clean(body.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return bad("Please enter a valid email address.");

  const passthrough: Record<string, unknown> = { ...body };
  for (const k of NOT_FORWARDED) delete passthrough[k];
  if (JSON.stringify(passthrough).length > MAX_BODY_CHARS) return bad("That is too long to send.", 413);

  const base = {
    formId,
    email,
    phone: clean(body.phone, 40),
    company: "",
    details: [] as string[],
    ghlPayload: passthrough,
    consentShown: opts.consentShown ?? true,
  };

  if (formId === "ebook") {
    const firstName = clean(body.firstName, 60);
    if (!firstName) return bad("Please enter your first name.");
    return { ok: true, lead: { ...base, firstName, lastName: clean(body.lastName, 60) } };
  }

  if (formId === "book-brett") {
    const { firstName, lastName } = splitName(body.name);
    if (!firstName) return bad("Please enter your name.");
    return {
      ok: true,
      lead: {
        ...base,
        firstName,
        lastName,
        company: clean(body.organization, 120),
        details: [
          ...line("Organization", body.organization, 120),
          ...line("Role", body.role, 120),
          ...line("Event type", body.eventType, 80),
          ...line("Tentative date", body.eventDate, 40),
          ...line("Location", body.location, 160),
          ...line("Audience size", body.audienceSize, 40),
          ...line("Audience", body.audienceDescription, 400),
          ...line("What they want the audience to walk away with", body.goals),
          ...line("Budget range", body.budget, 60),
          ...line("How they heard about Brett", body.howHeard, 200),
          ...line("Anything else", body.message),
        ],
      },
    };
  }

  if (formId === "masters-edge-apply") {
    const split = splitName(body.full_name);
    const firstName = clean(body.firstName, 60) || split.firstName;
    if (!firstName) return bad("Please enter your name.");
    return {
      ok: true,
      lead: {
        ...base,
        firstName,
        lastName: clean(body.lastName, 60) || split.lastName,
        company: clean(body.company_name, 120),
        details: [
          ...line("Company", body.company_name, 120),
          ...line("Role", body.job_title, 120),
          ...line("Annual revenue", body.revenue_range, 60),
          ...line("How they heard about The Master's Edge", body.referral_source, 80),
          ...line("#1 challenge right now", body.main_challenge),
          ...line("A successful outcome after 12 weeks", body.success_outcome),
          ...line("Coaching option", body.investment_preference, 160),
          ...line("Anything else", body.additional_info),
        ],
      },
    };
  }

  if (formId === "team-quiz") {
    const name = clean(body.name, 120);
    const { firstName, lastName } = splitName(name);
    if (!firstName) return bad("Name and email are required.");
    const topGap = clean(body.topGap, 40);
    if (!Object.hasOwn(QUIZ_GAPS, topGap)) return bad("Missing quiz result.");
    const rawScores = body.scores && typeof body.scores === "object" ? (body.scores as Record<string, unknown>) : {};
    const scores = (Object.keys(QUIZ_GAPS) as QuizGapId[])
      .flatMap((gap): [QuizGapId, number][] => {
        const n = Number(rawScores[gap]);
        return Object.hasOwn(rawScores, gap) && Number.isFinite(n) && n >= 0 && n <= 3 ? [[gap, Math.round(n)]] : [];
      })
      .sort(([, a], [, b]) => b - a);
    const rawAnswers = body.answers && typeof body.answers === "object" ? (body.answers as Record<string, unknown>) : {};
    const answers = Object.entries(rawAnswers)
      .slice(0, 12)
      .flatMap(([q, a]): [string, string][] => (clean(q, 200) && clean(a, 200) ? [[clean(q, 200), clean(a, 200)]] : []));
    const gap = topGap as QuizGapId;
    return {
      ok: true,
      lead: {
        ...base,
        firstName,
        lastName,
        quiz: { topGap: gap, scores, answers },
        // The same fields, in the same words, as the old /api/team-lead.
        ghlPayload: {
          email,
          firstName: name,
          name,
          contactEmail: email,
          first_name: name,
          topGap: gap,
          gapName: GHL_GAP_NAMES[gap],
          gapTag: gap,
          gapScores: scores.map(([g, s]) => `${GHL_GAP_NAMES[g]}: ${s}`).join("\n"),
          gapAnswers: answers.map(([q, a]) => `${q}: ${a}`).join("\n"),
          bookUrl: BOOK_URL,
          quizType: "rockstar-team",
          source: "rockstar-team-quiz",
          timestamp: (opts.now ?? new Date()).toISOString(),
        },
      },
    };
  }

  // workbook: name and email typed on the first page; "completed" when they export or email it.
  const event = body.event === "completed" ? "completed" : "started";
  return {
    ok: true,
    lead: { ...base, ...splitName(body.name), event, details: [`Workbook: ${event}`] },
  };
}

const formsOf = (deps: LeadDeps) => deps.forms ?? LEAD_FORMS;
export const fullName = (lead: Lead) => [lead.firstName, lead.lastName].filter(Boolean).join(" ");
// Quotes are dropped so the card can be found again by its exact name.
const cardPrefix = (lead: Lead, forms: Record<LeadFormId, LeadForm>) => `BL · ${forms[lead.formId].label} · `;
export const cardName = (lead: Lead, forms: Record<LeadFormId, LeadForm> = LEAD_FORMS) =>
  `${cardPrefix(lead, forms)}${(fullName(lead) || lead.email).replace(/["\\]/g, "")}`;

const quizLines = (lead: Lead) =>
  lead.quiz
    ? [
        `Rockstar Team quiz: #1 gap is ${QUIZ_GAPS[lead.quiz.topGap].label}`,
        ...(lead.quiz.scores.length ? [`Gap scores (0 best, 3 worst): ${lead.quiz.scores.map(([g, s]) => `${QUIZ_GAPS[g].label} ${s}`).join("; ")}`] : []),
        ...lead.quiz.answers.map(([q, a], i) => `${i + 1}. ${q} → ${a}`),
      ]
    : [];

export const consentNote = (lead: Lead, forms: Record<LeadFormId, LeadForm> = LEAD_FORMS) =>
  lead.consentShown
    ? `Consent: "${forms[lead.formId].consent}" (shown on the form when they sent it)`
    : "Consent: not recorded (sent from an older copy of the page, before the consent line was added)";

export function noteMarkdown(lead: Lead, forms: Record<LeadFormId, LeadForm> = LEAD_FORMS) {
  const form = forms[lead.formId];
  return [
    "Brand: BL (Brett Lechtenberg)",
    `Form: ${lead.formId}`,
    `Where: ${form.where}`,
    form.giftUrl ? `Asked for: free PDF of ${BOOK_TITLE}` : "",
    lead.phone ? `Phone: ${lead.phone}` : "",
    ...quizLines(lead),
    ...lead.details,
    consentNote(lead, forms),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type CrmResult =
  | { ok: true; personId: string; opportunityId: string; isNewPerson: boolean; isNewCard: boolean; noted: boolean }
  | { ok: false; error: string };

export async function recordLead(lead: Lead, deps: LeadDeps = {}): Promise<CrmResult> {
  const forms = formsOf(deps);
  try {
    const person = await findOrCreatePerson(
      { firstName: lead.firstName, lastName: lead.lastName, email: lead.email, phone: lead.phone },
      deps,
    );
    const card = await findOrCreateCard({ name: cardName(lead, forms), prefix: cardPrefix(lead, forms), personId: person.personId }, deps);
    // A second eBook request says nothing new; a quiz retake, a new inquiry or "workbook completed" does.
    const noted = card.isNew || lead.details.length > 0 || !!lead.quiz;
    if (noted) {
      await addNote(
        {
          title: `BL · ${forms[lead.formId].label}`,
          markdown: noteMarkdown(lead, forms),
          personId: person.personId,
          opportunityId: card.opportunityId,
        },
        deps,
      );
    }
    return { ok: true, personId: person.personId, opportunityId: card.opportunityId, isNewPerson: person.isNew, isNewCard: card.isNew, noted };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

//------------------------------------------------------------------------------
// Emails. Wording OK'd by Brett on 1 Jan 2027; each form's switch is emailOn in lead-forms.ts.
//------------------------------------------------------------------------------

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#9B1B30;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">${esc(label)}</a>`;

export type Block =
  | string
  | { button: string; url: string }
  | { bullets: string[] }
  | { steps: string[] }
  | { link: string; url: string; before: string; after?: string };

// **words** in a list line: plain in the text version, bold in the HTML one.
const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1");
const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

// One list of blocks gives both the plain-text and the HTML version, so the two can never drift apart.
export function compose(subject: string, blocks: Block[]) {
  const text = blocks
    .map((b) =>
      typeof b === "string"
        ? b
        : "button" in b
          ? `${b.button}:\n${b.url}`
          : "bullets" in b
            ? b.bullets.map((x) => `- ${plain(x)}`).join("\n")
            : "steps" in b
              ? b.steps.map((x, i) => `${i + 1}. ${plain(x)}`).join("\n")
              : `${b.before}${b.link}${b.after ?? ""}\n${b.url}`,
    )
    .join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:560px">
${blocks
  .map((b) =>
    typeof b === "string"
      ? `<p>${esc(b).replace(/\n/g, "<br>")}</p>`
      : "button" in b
        ? `<p>${button(b.url, b.button)}</p>`
        : "bullets" in b
          ? `<ul>${b.bullets.map((x) => `<li>${rich(x)}</li>`).join("")}</ul>`
          : "steps" in b
            ? `<ol>${b.steps.map((x) => `<li>${rich(x)}</li>`).join("")}</ol>`
            : `<p>${esc(b.before)}<a href="${b.url}" style="color:#9B1B30;font-weight:bold">${esc(b.link)}</a>${esc(b.after ?? "")}</p>`,
  )
  .join("\n")}
</div>`;
  return { subject, text, html };
}

export const SIGN_OFF = "Stay sharp,\nBrett Lechtenberg";
const REPLY_LINE = "If you have a question, just reply to this email.";
export const QUIZ_URL = `${SITE}/rockstar-team-quiz`;
export const SPEAKING_URL = `${SITE}/speaking`;

export function ebookEmail(lead: Lead) {
  return compose(`Your free copy of ${BOOK_TITLE}`, [
    `Hi ${lead.firstName},`,
    `Here is your free copy of ${BOOK_TITLE}.`,
    { button: "Download the book (PDF)", url: BOOK_URL },
    "It is my guide to building, leading and keeping a team of motivated people who perform at their best.",
    {
      before: "A good next step: ",
      link: "take the free Rockstar Team quiz",
      after: ". Six quick questions show you your team's #1 gap, and which part of the book to read first.",
      url: QUIZ_URL,
    },
    REPLY_LINE,
    SIGN_OFF,
  ]);
}

export function quizEmail(lead: Lead) {
  if (!lead.quiz) throw new Error("quizEmail needs a quiz result");
  const gap = QUIZ_GAPS[lead.quiz.topGap];
  return compose(`Your #1 team gap, and the book for it`, [
    `Hi ${lead.firstName},`,
    "Thank you for taking the Rockstar Team quiz.",
    `Your #1 gap: ${gap.label.replace(/^Gap #\d: /, "")}.`,
    `Here is your free copy of ${BOOK_TITLE}.`,
    { button: "Download the book (PDF)", url: BOOK_URL },
    `Where to start: ${gap.chapter}. That is the part of the book written for this gap.`,
    "Your next step: read that part first, then pick one strategy and use it with your team this week.",
    REPLY_LINE,
    SIGN_OFF,
  ]);
}

export function bookBrettEmail(lead: Lead) {
  return compose("I got your speaking request", [
    `Hi ${lead.firstName},`,
    `Thank you for asking about having me speak at your event${lead.company ? ` for ${lead.company}` : ""}. Your request came through.`,
    "Here is what happens next:",
    {
      bullets: [
        "You'll hear back within 48 hours with availability and next steps.",
        "Then a brief call, so I understand your audience, your goals and your vision for the event.",
        "Every presentation is customized for the people in your room.",
      ],
    },
    { before: "While you wait, ", link: "you can see the speaker reel and recent talks here", after: ".", url: SPEAKING_URL },
    "If anything changes on your side (the date, the place, the audience), just reply to this email.",
    SIGN_OFF,
  ]);
}

export function applyEmail(lead: Lead) {
  return compose("I got your Master's Edge application", [
    `Hi ${lead.firstName},`,
    "Thank you for applying to The Master's Edge Program. Your application came through.",
    "Here is what happens next:",
    {
      bullets: [
        "I personally review every application.",
        "You'll hear back within 48 hours with next steps.",
      ],
    },
    "If you think of anything you would like to add, just reply to this email.",
    SIGN_OFF,
  ]);
}

const VISITOR_EMAILS: Record<Exclude<EmailKind, "notice">, (lead: Lead) => { subject: string; text: string; html: string }> = {
  ebook: ebookEmail,
  quiz: quizEmail,
  "book-brett": bookBrettEmail,
  "masters-edge-apply": applyEmail,
};

// The same email to the same person is sent once; a different one (a quiz retake with a new gap) still goes.
export const idempotencyKey = (kind: EmailKind, to: string, subject: string, text: string) =>
  `lead-${kind}-${createHash("sha256").update([kind, to, subject, text].join("\n")).digest("hex").slice(0, 40)}`;

async function send(deps: LeadDeps, m: Omit<OutgoingEmail, "idempotencyKey">): Promise<SendResult> {
  if (!deps.sendEmail) return { ok: false, error: "email sender not set" };
  try {
    return await deps.sendEmail({ ...m, idempotencyKey: idempotencyKey(m.kind, m.to, m.subject, m.text) });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export type GhlStatus = "sent" | "failed" | "skipped-test" | "no-webhook" | "off";
export type VisitorEmailStatus = "sent" | "failed" | "off" | "none";
export type ConsentStatus = ConsentResult | "failed" | "not-shown" | "no-person";
// "already": they had every step this form gives. "not-set-up": the table is not in the database yet. "off": no list handed in.
export type FollowupStatus = "added" | "already" | "failed" | "not-set-up" | "skipped-test" | "off";

export interface CaptureResult {
  /** The lead landed somewhere a person will see it (the CRM, GoHighLevel or Brett's inbox). */
  ok: boolean;
  crm: CrmResult;
  consent: ConsentStatus;
  consentError?: string;
  ghl: GhlStatus;
  visitorEmail: VisitorEmailStatus;
  visitorEmailError?: string;
  followups: FollowupStatus;
  followupsError?: string;
  noticeSent: boolean;
}

/** The setting that holds this lead's GoHighLevel address (the workbook has one for "completed"). */
export const ghlEnvName = (lead: Lead, forms: Record<LeadFormId, LeadForm> = LEAD_FORMS) => {
  const names = forms[lead.formId].ghlEnv;
  return lead.event === "completed" && names.completed ? names.completed : names.default;
};

const followupLine = (r: { followups?: FollowupStatus; followupsError?: string }) =>
  r.followups === "added"
    ? ["Follow-Up List: added"]
    : r.followups === "already"
      ? ["Follow-Up List: already on it (no new steps for this form)"]
      : r.followups === "failed"
        ? [`Follow-Up List: NOT added (${r.followupsError ?? "unknown reason"})`]
        : [];

export function newLeadNotice(
  lead: Lead,
  r: Omit<CaptureResult, "ok" | "noticeSent" | "followups"> & { followups?: FollowupStatus },
  forms: Record<LeadFormId, LeadForm> = LEAD_FORMS,
) {
  const form = forms[lead.formId];
  const problems = [
    r.crm.ok ? "" : `Your CRM did NOT save it (${r.crm.error}). Add them by hand.`,
    r.visitorEmail === "failed"
      ? `Their email from this site did NOT go out (${r.visitorEmailError ?? "unknown reason"}).${form.giftUrl ? ` Send the book by hand: ${form.giftUrl}` : " Reply to them by hand."}`
      : "",
    r.ghl === "failed" ? "GoHighLevel did not receive its copy, so its emails for this form did not go out. Follow up by hand." : "",
    r.ghl === "no-webhook"
      ? `GoHighLevel's copy is on for this form, but its address is missing from the site settings (${ghlEnvName(lead, forms)}), so GoHighLevel's emails did not go out. Follow up by hand.`
      : "",
    r.consent === "failed" ? `Their OK to be emailed did NOT save (${r.consentError ?? "unknown reason"}).` : "",
  ].filter(Boolean);
  const who = fullName(lead) || lead.email;
  const lines = [
    ...(problems.length ? ["TO DO:", ...problems.map((p) => `- ${p}`), ""] : []),
    "Someone just sent a form on brettlechtenberg.com.",
    "",
    `Name: ${who}`,
    `Email: ${lead.email}`,
    ...(lead.phone ? [`Phone: ${lead.phone}`] : []),
    `Form: ${form.label} (${form.where})`,
    ...quizLines(lead),
    ...lead.details,
    "",
    `Your CRM: ${r.crm.ok ? `saved (card "${cardName(lead, forms)}")` : "NOT saved"}`,
    `OK to be emailed: ${
      { granted: "recorded", "kept-unsubscribed": "they unsubscribed earlier, so it stays off", failed: "NOT recorded", "not-shown": "not recorded (an older copy of the page sent this)", "no-person": "not recorded (no CRM record)" }[r.consent]
    }`,
    `Their email from this site: ${
      { sent: "sent", failed: "NOT sent", off: "off for now", none: "none for this form" }[r.visitorEmail]
    }`,
    `GoHighLevel copy: ${
      { sent: "sent", failed: "FAILED", "skipped-test": "skipped (test address)", "no-webhook": "address missing in settings", off: "off" }[r.ghl]
    }`,
    ...followupLine(r),
    "",
    "Reply to this email to write to them directly.",
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""));
  const flag = `${isTestEmail(lead.email) ? "[TEST] " : ""}${problems.length ? "Action needed: " : ""}`;
  // The workbook sends two: one when they start, one when they export it.
  return { subject: `${flag}New lead: ${form.label}${lead.event ? ` (${lead.event})` : ""} · ${who}`, text: lines.join("\n") };
}

// One intake for every form: CRM and GoHighLevel's copy side by side, then consent, the Follow-Up List, the
// visitor's email (when on) and the notice to Brett. Nothing here throws.
export async function captureLead(lead: Lead, deps: LeadDeps = {}): Promise<CaptureResult> {
  const forms = formsOf(deps);
  const form = forms[lead.formId];
  const env = deps.env ?? process.env;
  const f = deps.fetch ?? fetch;

  const url = (env[ghlEnvName(lead, forms)] ?? "").trim();
  let ghl: GhlStatus = !form.ghlCopy ? "off" : !/^https?:\/\//.test(url) ? "no-webhook" : isTestEmail(lead.email) ? "skipped-test" : "sent";
  const ghlCall: Promise<boolean | null> =
    ghl === "sent"
      ? f(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lead.ghlPayload) })
          .then((r) => {
            if (!r.ok) console.error(`[lead] ${lead.formId} GoHighLevel copy failed:`, r.status);
            return r.ok;
          })
          .catch((e) => {
            console.error(`[lead] ${lead.formId} GoHighLevel copy error:`, e instanceof Error ? e.message : e);
            return false;
          })
      : Promise.resolve(null);
  const [crm, ghlOk] = await Promise.all([recordLead(lead, deps), ghlCall]);
  if (ghlOk === false) ghl = "failed";
  if (!crm.ok) console.error(`[lead] ${lead.formId} CRM write failed:`, crm.error);

  let consent: ConsentStatus = !lead.consentShown ? "not-shown" : !crm.ok ? "no-person" : "failed";
  let consentError: string | undefined;
  if (crm.ok && lead.consentShown) {
    try {
      if (!deps.grantConsent) throw new Error("consent store not set");
      consent = await deps.grantConsent(crm.personId, `form:${lead.formId}`);
    } catch (e) {
      consentError = e instanceof Error ? e.message : String(e);
      console.error(`[lead] ${lead.formId} consent failed:`, consentError);
    }
  }

  // Brett's test addresses never land on the Follow-Up List. The CRM being down does not stop a real lead getting there.
  let followups: FollowupStatus = !deps.scheduleFollowups ? "off" : isTestEmail(lead.email) ? "skipped-test" : "failed";
  let followupsError: string | undefined;
  if (deps.scheduleFollowups && followups === "failed") {
    try {
      const r = await deps.scheduleFollowups({
        email: lead.email,
        firstName: lead.firstName,
        lastName: lead.lastName,
        business: lead.company,
        personId: crm.ok ? crm.personId : null,
        formId: lead.formId,
        ...(lead.event ? { event: lead.event } : {}),
        detail: lead.quiz ? `Quiz: ${QUIZ_GAPS[lead.quiz.topGap].label}` : lead.event ? `Workbook: ${lead.event}` : null,
      });
      if (r.ok) followups = r.added > 0 ? "added" : "already";
      else if (r.notSetUp) followups = "not-set-up";
      else followupsError = r.error ?? "unknown reason";
    } catch (e) {
      followupsError = e instanceof Error ? e.message : String(e);
    }
    if (followupsError) console.error(`[lead] ${lead.formId} Follow-Up List failed:`, followupsError);
  }

  let visitorEmail: VisitorEmailStatus = !form.email ? "none" : form.emailOn ? "sent" : "off";
  let visitorEmailError: string | undefined;
  if (form.email && form.emailOn) {
    const sent = await send(deps, {
      kind: form.email,
      to: lead.email,
      ...VISITOR_EMAILS[form.email](lead),
      ...(crm.ok ? { contactId: crm.personId } : {}),
      recipientName: fullName(lead),
    });
    if (!sent.ok) {
      visitorEmail = "failed";
      visitorEmailError = sent.error;
      console.error(`[lead] ${lead.formId} visitor email failed:`, sent.error);
    }
  }

  const partial = { crm, consent, consentError, ghl, visitorEmail, visitorEmailError, followups, followupsError };
  const notice = await send(deps, {
    kind: "notice",
    to: deps.noticeTo ?? env.LEAD_NOTICE_TO ?? BRETT_EMAIL,
    replyTo: lead.email,
    ...newLeadNotice(lead, partial, forms),
  });
  if (!notice.ok) console.error(`[lead] ${lead.formId} notice to Brett failed:`, notice.error);

  return { ok: crm.ok || ghl === "sent" || notice.ok, ...partial, noticeSent: notice.ok };
}
