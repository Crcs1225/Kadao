/** Problems testers find in Kadao itself (the "Report a problem" page). Not trip reports: those are about a driver. */
export const BUG_SEVERITIES = ["blocked", "annoying", "small"] as const;
export type BugSeverity = (typeof BUG_SEVERITIES)[number];
export const BUG_SEVERITY_LABEL: Record<BugSeverity, string> = { blocked: "I can't continue", annoying: "Annoying", small: "Small" };

export const BUG_STATUSES = ["new", "checking", "fixed", "wont_fix"] as const;
export type BugStatus = (typeof BUG_STATUSES)[number];
export const BUG_STATUS_LABEL: Record<BugStatus, string> = { new: "New", checking: "Checking", fixed: "Fixed", wont_fix: "Won't fix" };

export const MAX_BUG_SCREENSHOTS = 3;
/** Per account and Manila day: enough for a testing session, too few to flood the admins. */
export const MAX_BUG_REPORTS_PER_DAY = 5;
export const MAX_BUG_REPLY = 1000;
/** Said in the privacy policy: a report and its screenshots go this long after it was marked Fixed or Won't fix. */
export const BUG_REPORT_RETENTION_DAYS = 180;

export const BUG_TEXT_LIMITS = {
  whatHappened: { min: 5, max: 1000 },
  steps: { min: 5, max: 2000 },
  expected: { min: 3, max: 1000 },
  phoneModel: { min: 2, max: 80 },
  /** Empty when the problem is on the website. */
  appVersion: { min: 0, max: 40 },
} as const;
export type BugTextField = keyof typeof BUG_TEXT_LIMITS;
export type BugText = Record<BugTextField, string>;

export const isBugClosed = (status: BugStatus) => status === "fixed" || status === "wont_fix";

/** The fields that are too short, too long or too many (empty list = the report can be sent). */
export function bugReportProblems(report: BugText & { screenshots: number }): (BugTextField | "screenshots")[] {
  const problems: (BugTextField | "screenshots")[] = (Object.keys(BUG_TEXT_LIMITS) as BugTextField[]).filter((field) => {
    const { length } = report[field].trim();
    return length < BUG_TEXT_LIMITS[field].min || length > BUG_TEXT_LIMITS[field].max;
  });
  if (report.screenshots > MAX_BUG_SCREENSHOTS) problems.push("screenshots");
  return problems;
}
