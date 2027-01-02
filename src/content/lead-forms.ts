// The five public forms on brettlechtenberg.com and how each one is handled (Edge cutover, Part B, Stage 1; 1 Jan 2027).
// No imports: the pages, /api/lead and node --test all load it.
//
// The two switches per form:
//   emailOn  - this site sends the visitor's email. Brett OK'd the wording on 1 Jan 2027 (docs/crm/LEAD-EMAILS-FOR-BRETT.md).
//   ghlCopy  - GoHighLevel still gets a copy, so its own emails keep going out. Off for every form but the application.
// Never both on for a form whose GoHighLevel workflow emails the visitor (two emails); scripts/lead-unit-test.ts checks it.

export const SITE = "https://www.brettlechtenberg.com";
export const BRETT_EMAIL = "brett@brettlechtenberg.com";
export const BOOK_TITLE = "How to Build a Rockstar Team";
export const BOOK_URL = `${SITE}/books/how-to-build-a-rockstar-team.pdf`;

// Shown under the button on every form; the same words are saved in the CRM note as the person's OK.
export const CONSENT_LINE =
  "By sending this form you agree to get emails from Brett Lechtenberg. You can unsubscribe at any time.";

// The workbook has no Send button: the line sits under its email box.
export const WORKBOOK_CONSENT_LINE =
  "By entering your email you agree to get emails from Brett Lechtenberg. You can unsubscribe at any time.";

// The six gaps of the Rockstar Team quiz (labels and book chapters as on the quiz result screen).
export const QUIZ_GAPS = {
  "gap-recognition": { label: "Gap #1: The Recognition Gap", chapter: "Strategies 1 to 8: Treat Them Like Rockstars" },
  "gap-connection": { label: "Gap #2: The Connection Gap", chapter: "Strategies 9 to 10: Make Them Feel Like Family" },
  "gap-ownership": { label: "Gap #3: The Ownership Gap", chapter: "Strategies 11 to 12: Give Them Ownership & Control" },
  "gap-feedback": { label: "Gap #4: The Feedback Gap", chapter: "Strategies 13 to 14: Feedback & Investing in Progress" },
  "gap-vision": { label: "Gap #5: The Vision Gap", chapter: "Strategy 15: Communicate the Vision" },
  "gap-hiring": { label: "Gap #6: The Hiring Gap", chapter: "Bonus: Hiring a Great Team (Including Millennials)" },
} as const;
export type QuizGapId = keyof typeof QUIZ_GAPS;

// The names GoHighLevel's quiz workflow has always received (old /api/team-lead); kept word for word.
export const GHL_GAP_NAMES: Record<QuizGapId, string> = {
  "gap-recognition": "Gap #1: The Recognition Gap (Treat Them Like Rockstars)",
  "gap-connection": "Gap #2: The Connection Gap (Make Them Feel Like Family)",
  "gap-ownership": "Gap #3: The Ownership Gap (Ownership & Control)",
  "gap-feedback": "Gap #4: The Feedback Gap (Feedback & Investing in Progress)",
  "gap-vision": "Gap #5: The Vision Gap (Communicate the Vision)",
  "gap-hiring": "Gap #6: The Hiring Gap (Hiring a Great Team)",
};

export interface LeadForm {
  /** Short name used in the CRM card: "BL · <label> · <name>". */
  label: string;
  /** Where the form lives, for the CRM note and the notice to Brett. */
  where: string;
  consent: string;
  /** The free download this form promises, if any. */
  giftUrl: string | null;
  /** Which email the visitor gets from this site once emailOn is true. */
  email: "ebook" | "quiz" | "book-brett" | "masters-edge-apply" | null;
  emailOn: boolean;
  ghlCopy: boolean;
  /** Names of the settings (Vercel env) holding this form's GoHighLevel webhook address. Never the address itself. */
  ghlEnv: { default: string; completed?: string };
}

export const LEAD_FORMS = {
  ebook: {
    label: "Free eBook",
    where: "Free eBook box (Books page)",
    consent: CONSENT_LINE,
    giftUrl: BOOK_URL,
    email: "ebook",
    emailOn: true,
    ghlCopy: false,
    ghlEnv: { default: "GHL_EBOOK_WEBHOOK_URL" },
  },
  "team-quiz": {
    label: "Rockstar Team quiz",
    where: "Rockstar Team quiz (brettlechtenberg.com/rockstar-team-quiz)",
    consent: CONSENT_LINE,
    giftUrl: BOOK_URL,
    email: "quiz",
    emailOn: true,
    ghlCopy: false,
    ghlEnv: { default: "GHL_TEAM_WEBHOOK_URL" },
  },
  // Stays on GoHighLevel until the site's own follow-up emails (F8 to F10, src/lib/followup-emails.ts) are switched on
  // in Vercel; while this is on, F8 to F10 are held. WHEN THIS GOES OFF: in the same commit set APPLICATION_EMAILS_FROM
  // (src/lib/followup-send.ts) to that day, so people already in GoHighLevel's set never get both.
  "masters-edge-apply": {
    label: "Master's Edge application",
    where: "Master's Edge Program application (brettlechtenberg.com/masters-edge-program/apply)",
    consent: CONSENT_LINE,
    giftUrl: null,
    email: "masters-edge-apply",
    emailOn: true,
    ghlCopy: true,
    ghlEnv: { default: "GHL_APPLY_WEBHOOK_URL" },
  },
  "book-brett": {
    label: "Speaking inquiry",
    where: "Book Brett form (brettlechtenberg.com/book-brett)",
    consent: CONSENT_LINE,
    giftUrl: null,
    email: "book-brett",
    emailOn: true,
    ghlCopy: false,
    ghlEnv: { default: "GHL_BOOK_BRETT_WEBHOOK_URL" },
  },
  workbook: {
    label: "Master's Edge workbook",
    where: "Master's Edge workbook (brettlechtenberg.com/masters-edge/workbook)",
    consent: WORKBOOK_CONSENT_LINE,
    giftUrl: null,
    email: null,
    emailOn: false,
    ghlCopy: false,
    ghlEnv: { default: "GHL_WORKBOOK_STARTED_URL", completed: "GHL_WORKBOOK_COMPLETED_URL" },
  },
} as const satisfies Record<string, LeadForm>;

export type LeadFormId = keyof typeof LEAD_FORMS;
export const isLeadFormId = (v: unknown): v is LeadFormId => typeof v === "string" && Object.hasOwn(LEAD_FORMS, v);
// The one form allowed to have emailOn and ghlCopy both true: its GoHighLevel emails are the nurture set, which stays
// there until F8 to F10 are switched on. Every other form would send the visitor two emails.
export const BOTH_ALLOWED: LeadFormId[] = ["masters-edge-apply"];
