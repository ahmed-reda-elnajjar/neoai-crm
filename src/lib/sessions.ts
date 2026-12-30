// Course session schedules shown on /sessions. To add a course or change an
// instructor, edit this list (dates are Cairo dates, YYYY-MM-DD).

export type Session = {
  n: number;
  date: string; // Cairo date
  title: string;
  instructors: string[]; // empty = not decided yet
  note?: string; // e.g. "Graduation"
  label?: string; // card header instead of "SESSION 0n", e.g. "BONUS Q&A 1"
  short?: string; // calendar label instead of "محاضرة n", e.g. "Q&A 1"
  start?: string; // this session's own Cairo start, when it differs from the course
  end?: string; // this session's own Cairo end
  proposed?: boolean; // date not confirmed yet: shown as "مقترح"
};

export type Course = {
  id: string;
  name: string;
  round?: string; // e.g. "Round 1 · الحد"
  short: string; // short label on the weekly list
  tagline: string;
  weekday: string; // shown on the cards
  start: string; // "18:00" Cairo
  end?: string; // "22:00" Cairo; leave out when only the start time is known
  scheduleNote?: string; // extra line under the header, e.g. Ramadan hours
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
    // New round from Ahmed's Dec 30 2026 message: Sat/Tue 16, 19, 23, 26 Jan 2027, 6-9 PM Cairo.
    // No instructor or session topics given yet.
    id: "ai-automation-lab-r2",
    name: "AI Automation Lab",
    round: "Round 2 · سبت وتلات",
    short: "أوتوميشن · راوند 2",
    tagline: "4 sessions. One smart workflow.",
    weekday: "سبت وتلات",
    start: "18:00",
    end: "21:00",
    scheduleNote: "الاشتراك: أونلاين 2,950 جنيه · أوفلاين 3,950 جنيه",
    sessions: [
      { n: 1, date: "2027-01-16", title: "AI Automation Lab", instructors: [] },
      { n: 2, date: "2027-01-19", title: "AI Automation Lab", instructors: [] },
      { n: 3, date: "2027-01-23", title: "AI Automation Lab", instructors: [] },
      { n: 4, date: "2027-01-26", title: "AI Automation Lab", instructors: [] },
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
  {
    // Online program with SmarThinkerz Academy (Oman). Source: Wael's "Oman Schedule"
    // mail, Dec 24 2026, given in Oman time (UTC+4); times here are Cairo (2 hours behind).
    // Wael asked to confirm the bonus Q&A and compensation dates: those stay proposed.
    id: "smarthinkerz-oman",
    name: "AI-Powered Marketing",
    round: "SmarThinkerz · عمان",
    short: "عمان · SmarThinkerz",
    tagline: "8 sessions. With SmarThinkerz Academy.",
    weekday: "سبت",
    start: "17:00",
    end: "21:00",
    scheduleNote: "سيشنز رمضان من 7 لـ 10 بالليل · كل المواعيد بتوقيت القاهرة (عمان +2 ساعة)",
    sessions: [
      { n: 1, date: "2027-01-16", title: "Session 1", instructors: [] },
      { n: 2, date: "2027-01-23", title: "Session 2", instructors: [] },
      { n: 3, date: "2027-01-30", title: "Session 3", instructors: [] },
      { n: 4, date: "2027-02-03", title: "Bonus Q&A 1", instructors: [], label: "BONUS Q&A 1", short: "Q&A 1", start: "19:00", end: "20:00", proposed: true },
      { n: 5, date: "2027-02-06", title: "Session 4", instructors: [], label: "SESSION 04", short: "محاضرة 4" },
      { n: 6, date: "2027-02-13", title: "Ramadan Session 5", instructors: [], label: "SESSION 05", short: "محاضرة 5", start: "19:00", end: "22:00" },
      { n: 7, date: "2027-02-17", title: "Compensation Session 1", instructors: [], label: "COMPENSATION 1", short: "تعويض 1", start: "19:00", end: "21:00", proposed: true },
      { n: 8, date: "2027-02-20", title: "Ramadan Session 6", instructors: [], label: "SESSION 06", short: "محاضرة 6", start: "19:00", end: "22:00" },
      { n: 9, date: "2027-02-24", title: "Bonus Q&A 2", instructors: [], label: "BONUS Q&A 2", short: "Q&A 2", start: "19:00", end: "20:00", proposed: true },
      { n: 10, date: "2027-02-27", title: "Ramadan Session 7", instructors: [], label: "SESSION 07", short: "محاضرة 7", start: "19:00", end: "22:00" },
      { n: 11, date: "2027-03-03", title: "Compensation Session 2", instructors: [], label: "COMPENSATION 2", short: "تعويض 2", start: "19:00", end: "21:00", proposed: true },
      { n: 12, date: "2027-03-06", title: "Ramadan Session 8", instructors: [], label: "SESSION 08", short: "محاضرة 8", start: "19:00", end: "22:00" },
    ],
  },
  {
    // One live talk with SmarThinkerz: Sun 3 Jan 2027, 8 PM Muscat = 6 PM Cairo. End time not given.
    id: "smarthinkerz-talk",
    name: "Business Leaders Talk",
    round: "SmarThinkerz",
    short: "Business Leaders Talk",
    tagline: "One live talk. With SmarThinkerz Academy.",
    weekday: "الحد 3 يناير",
    start: "18:00",
    sessions: [{ n: 1, date: "2027-01-03", title: "Business Leaders Talk", instructors: [], label: "LIVE TALK", short: "Talk" }],
  },
];

// A session's own Cairo times (fall back to the course's).
export const sStart = (c: Course, s: Session) => s.start ?? c.start;
export const sEnd = (c: Course, s: Session) => s.end ?? s.start ?? c.end;
