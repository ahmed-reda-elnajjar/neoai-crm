// Daily tasks per salesperson, rising while the team gets used to the plan.
// The numbers change by themselves on the date below; nobody has to do anything.
// Names are the CRM names, in lower case.

export const RAMP_START = "2026-12-26"; // first day of the first step
const STEP_DAYS = 3; // working days per step (Friday is off)

const RAMP: Record<string, readonly [number, number, number]> = {
  ibrahim: [30, 35, 40],
  dena: [30, 35, 40],
  retaj: [30, 40, 45],
  sief: [15, 20, 25],
};
// Before the first step: a few tasks only, to learn the page. They come on top of whatever
// was already done that day.
const TRAINING: Record<string, number> = { sief: 5 };
const TRAINING_DEFAULT = 10;
export const isTraining = (day: string) => day < RAMP_START;
const DEFAULT = 30; // someone who joins later, until they get a line above
const OUT = new Set(["nourhan"]); // not part of the daily plan

// Leaving the sales team (ahmed, 2 Jan 2027): they keep their own customers until those are moved,
// but get no share of the new ones.
const LEAVING = new Set(["mohab", "abdullah"]);

export const getsNew = (name: string) => !LEAVING.has(name.trim().toLowerCase());
export const inPlan = (name: string) => !OUT.has(name.trim().toLowerCase());

const next = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
const isFriday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay() === 5;

// The first day of each step.
export const STEP_STARTS: string[] = (() => {
  const starts = [RAMP_START];
  let day = RAMP_START;
  while (starts.length < 3) {
    for (let left = STEP_DAYS; left > 0; day = next(day)) if (!isFriday(day)) left--;
    while (isFriday(day)) day = next(day);
    starts.push(day);
  }
  return starts;
})();

export const stepOn = (day: string) =>
  Math.max(
    0,
    STEP_STARTS.findLastIndex((s) => s <= day),
  );
export const rampOf = (name: string) => RAMP[name.trim().toLowerCase()] ?? ([DEFAULT, DEFAULT, DEFAULT] as const);
export const trainingOf = (name: string) => TRAINING[name.trim().toLowerCase()] ?? TRAINING_DEFAULT;
export const targetOn = (name: string, day: string) => (isTraining(day) ? trainingOf(name) : rampOf(name)[stepOn(day)]);

// The next change after `day`, or null when the numbers stay as they are.
export function nextTarget(name: string, day: string): { from: string; n: number } | null {
  const step = isTraining(day) ? 0 : stepOn(day) + 1;
  return step < STEP_STARTS.length ? { from: STEP_STARTS[step], n: rampOf(name)[step] } : null;
}
