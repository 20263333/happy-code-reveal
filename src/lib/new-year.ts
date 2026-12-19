/** December's calendar progress, ending at midnight in Tajikistan (UTC+5). */
export function newYearProgress(now: number): number {
  const start = Date.parse("2026-12-01T00:00:00+05:00");
  const end = Date.parse("2027-01-01T00:00:00+05:00");
  return Math.max(0, Math.min(1, (now - start) / (end - start)));
}
