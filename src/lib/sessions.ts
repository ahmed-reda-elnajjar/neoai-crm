// Course session schedules shown on /sessions. To add a course or change an
// instructor, edit this list (dates are Cairo dates, YYYY-MM-DD).

export type Session = {
  n: number;
  date: string; // Cairo date
  title: string;
  instructors: string[]; // empty = not decided yet
  note?: string; // e.g. "Graduation"
};

export type Course = {
  id: string;
  name: string;
  round?: string; // e.g. "Round 1 · الحد"
  short: string; // short label on the weekly list
  tagline: string;
  weekday: string; // shown on the cards
  start: string; // "18:00" Cairo
  end: string; // "22:00" Cairo
  topics?: string[]; // what the course covers, when topics are not split by session
  sessions: Session[];
};

const AHMED = "م. أحمد النجار";

export const COURSES: Course[] = [
  {
    id: "ai-powered-marketing-lab",
    name: "AI-Powered Marketing Lab",
    round: "Round 1 · الحد",
    short: "ماركتينج · راوند 1",
    tagline: "8 Sundays. One new marketer.",
    weekday: "الحد",
    start: "18:00",
    end: "22:00",
    sessions: [
      { n: 1, date: "2026-12-13", title: "AI Foundations & Brand-grounded Prompting", instructors: ["م. وائل خطاب", AHMED] },
      { n: 2, date: "2026-12-20", title: "Marketing Measurement & Economics", instructors: ["بسمة عزت"] },
      { n: 3, date: "2026-12-27", title: "Customer Research & Insight", instructors: ["بسمة عزت"] },
      { n: 4, date: "2027-01-03", title: "Paid Media & Experimentation", instructors: ["بسمة عزت"] },
      { n: 5, date: "2027-01-10", title: "Content, Creative & AI Video", instructors: ["عبد الله مجدي"] },
      { n: 6, date: "2027-01-17", title: "SEO & GEO: Be Found in AI Search", instructors: ["بسمة عزت"] },
      { n: 7, date: "2027-01-24", title: "No-Code Marketing Automation", instructors: [AHMED] },
      {
        n: 8,
        date: "2027-01-31",
        title: "Looker Studio Dashboard & Capstone",
        instructors: ["فريق الإنستراكتورز كله"],
        note: "Graduation 🎓",
      },
    ],
  },
  {
    id: "ai-powered-marketing-lab-r2",
    name: "AI-Powered Marketing Lab",
    round: "Round 2 · الأربع",
    short: "ماركتينج · راوند 2",
    tagline: "8 Wednesdays. One new marketer.",
    weekday: "أربع",
    start: "18:00",
    end: "22:00",
    // Same instructors as Round 1, session by session.
    sessions: [
      { n: 1, date: "2026-12-23", title: "AI Foundations & Brand-grounded Prompting", instructors: ["م. وائل خطاب", AHMED] },
      { n: 2, date: "2026-12-30", title: "Marketing Measurement & Economics", instructors: ["بسمة عزت"] },
      { n: 3, date: "2027-01-06", title: "Customer Research & Insight", instructors: ["بسمة عزت"] },
      { n: 4, date: "2027-01-13", title: "Paid Media & Experimentation", instructors: ["بسمة عزت"] },
      { n: 5, date: "2027-01-20", title: "Content, Creative & AI Video", instructors: ["عبد الله مجدي"] },
      { n: 6, date: "2027-01-27", title: "SEO & GEO: Be Found in AI Search", instructors: ["بسمة عزت"] },
      { n: 7, date: "2027-02-03", title: "No-Code Marketing Automation", instructors: [AHMED] },
      {
        n: 8,
        date: "2027-02-10",
        title: "Looker Studio Dashboard & Capstone",
        instructors: ["فريق الإنستراكتورز كله"],
        note: "Graduation 🎓",
      },
    ],
  },
  {
    id: "ai-powered-marketing-lab-r3",
    name: "AI-Powered Marketing Lab",
    round: "Round 3 · السبت",
    short: "ماركتينج · راوند 3",
    tagline: "8 Saturdays. One new marketer.",
    weekday: "سبت",
    start: "14:00",
    end: "18:00",
    // Same instructors as Round 1, session by session.
    sessions: [
      { n: 1, date: "2026-12-26", title: "AI Foundations & Brand-grounded Prompting", instructors: ["م. وائل خطاب", AHMED] },
      { n: 2, date: "2027-01-02", title: "Marketing Measurement & Economics", instructors: ["بسمة عزت"] },
      { n: 3, date: "2027-01-09", title: "Customer Research & Insight", instructors: ["بسمة عزت"] },
      { n: 4, date: "2027-01-16", title: "Paid Media & Experimentation", instructors: ["بسمة عزت"] },
      { n: 5, date: "2027-01-23", title: "Content, Creative & AI Video", instructors: ["عبد الله مجدي"] },
      { n: 6, date: "2027-01-30", title: "SEO & GEO: Be Found in AI Search", instructors: ["بسمة عزت"] },
      { n: 7, date: "2027-02-06", title: "No-Code Marketing Automation", instructors: [AHMED] },
      {
        n: 8,
        date: "2027-02-13",
        title: "Looker Studio Dashboard & Capstone",
        instructors: ["فريق الإنستراكتورز كله"],
        note: "Graduation 🎓",
      },
    ],
  },
  {
    id: "ai-automation-lab",
    name: "AI Automation Lab",
    round: "سبت وتلات",
    short: "أوتوميشن",
    tagline: "4 sessions. One smart workflow.",
    weekday: "سبت وتلات",
    start: "18:00",
    end: "21:00",
    sessions: [
      { n: 1, date: "2026-12-26", title: "From a Daily Task to a Process Map", instructors: [AHMED] },
      { n: 2, date: "2026-12-29", title: "Build Your First Connected Workflow", instructors: [AHMED] },
      { n: 3, date: "2027-01-02", title: "Add Intelligence to the Workflow", instructors: [AHMED] },
      { n: 4, date: "2027-01-05", title: "Test the System & Measure Its Impact", instructors: [AHMED], note: "Final project ✅" },
    ],
  },
  {
    id: "claude-master",
    name: "Claude Master",
    round: "اتنين وخميس",
    short: "كلود ماستر",
    tagline: "4 sessions. Master Claude.",
    weekday: "اتنين وخميس",
    start: "18:00",
    end: "21:00",
    topics: ["Claude tools", "Presentations", "Images & videos", "Analysis", "Connectors", "Plugins", "Claude Code", "AI agents"],
    sessions: [
      { n: 1, date: "2027-01-04", title: "Claude Master", instructors: [AHMED] },
      { n: 2, date: "2027-01-07", title: "Claude Master", instructors: [AHMED] },
      { n: 3, date: "2027-01-11", title: "Claude Master", instructors: [AHMED] },
      { n: 4, date: "2027-01-14", title: "Claude Master", instructors: [AHMED] },
    ],
  },
  {
    id: "claude-master-r2",
    name: "Claude Master",
    round: "Round 2 · اتنين وجمعة",
    short: "كلود ماستر · راوند 2",
    tagline: "4 sessions. Master Claude.",
    weekday: "اتنين وجمعة",
    start: "18:00",
    end: "22:00",
    topics: ["Claude tools", "Presentations", "Images & videos", "Analysis", "Connectors", "Plugins", "Claude Code", "AI agents"],
    sessions: [
      { n: 1, date: "2027-01-18", title: "Claude Master", instructors: [AHMED] },
      { n: 2, date: "2027-01-22", title: "Claude Master", instructors: [AHMED] },
      { n: 3, date: "2027-01-25", title: "Claude Master", instructors: [AHMED] },
      { n: 4, date: "2027-01-29", title: "Claude Master", instructors: [AHMED] },
    ],
  },
];
