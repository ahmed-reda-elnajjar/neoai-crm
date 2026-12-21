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
  tagline: string;
  weekday: string; // shown on the cards
  start: string; // "18:00" Cairo
  end: string; // "22:00" Cairo
  sessions: Session[];
};

export const COURSES: Course[] = [
  {
    id: "ai-powered-marketing-lab",
    name: "AI-Powered Marketing Lab",
    tagline: "8 Sundays. One new marketer.",
    weekday: "الحد",
    start: "18:00",
    end: "22:00",
    sessions: [
      { n: 1, date: "2026-12-13", title: "AI Foundations & Brand-grounded Prompting", instructors: ["م. وائل خطاب", "م. أحمد النجار"] },
      { n: 2, date: "2026-12-20", title: "Marketing Measurement & Economics", instructors: ["بسمة عزت"] },
      { n: 3, date: "2026-12-27", title: "Customer Research & Insight", instructors: [] },
      { n: 4, date: "2027-01-03", title: "Paid Media & Experimentation", instructors: ["بسمة عزت"] },
      { n: 5, date: "2027-01-10", title: "Content, Creative & AI Video", instructors: ["عبد الله مجدي"] },
      { n: 6, date: "2027-01-17", title: "SEO & GEO: Be Found in AI Search", instructors: ["بسمة عزت"] },
      { n: 7, date: "2027-01-24", title: "No-Code Marketing Automation", instructors: ["م. أحمد النجار"] },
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
    id: "ai-automation-lab",
    name: "AI Automation Lab",
    tagline: "4 sessions. One smart workflow.",
    weekday: "سبت وتلات",
    start: "18:00",
    end: "21:00",
    sessions: [
      { n: 1, date: "2026-12-26", title: "From a Daily Task to a Process Map", instructors: [] },
      { n: 2, date: "2026-12-29", title: "Build Your First Connected Workflow", instructors: [] },
      { n: 3, date: "2027-01-02", title: "Add Intelligence to the Workflow", instructors: [] },
      { n: 4, date: "2027-01-05", title: "Test the System & Measure Its Impact", instructors: [], note: "Final project ✅" },
    ],
  },
];
