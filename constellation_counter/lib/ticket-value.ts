import type { SparkUsageDay } from "./spark-usage-report.ts";

// Only match known admission names, other passes can have a different price
export const fares = {
  Adult: 3395, Child: 2495, Senior: 2995, Student: 2995,
  "Fair Entry child": 624, "Fair Entry senior": 749,
} as const;

const admissionNames = new Map<string, keyof typeof fares>([
  ["ADMISSION ADULT", "Adult"], ["TIMED ADMISSION ADULT PREPAID", "Adult"],
  ["ADMISSION CHILD", "Child"], ["TIMED ADMISSION CHILD PREPAID", "Child"],
  ["TIMED ADMISSION SENIOR PREPAID", "Senior"],
  ["TIMED ADMISSION STUDENT PREPAI", "Student"], ["TIMED ADMISSION STUDENT PREPAID", "Student"],
  ["FAIR ENTRY CHILD TIMED", "Fair Entry child"], ["FAIR ENTRY SENIOR TIMED", "Fair Entry senior"],
]);

export type ScanValue = { label: string; scans: number; cents: number; recorded: boolean };

export function scanValue(group: string, name: string | undefined, scans: number, net?: number): ScanValue | undefined {
  if (net !== undefined) {
    if (!Number.isSafeInteger(net) || net < 0 || (!scans && net)) throw new Error("Invalid scanned ticket amount");
    return { label: group, scans, cents: net, recorded: true };
  }
  const fare = group === "ADM-PAID" && name ? admissionNames.get(name.trim().toUpperCase()) : undefined;
  if (!fare) return;
  const cents = scans * fares[fare];
  if (!Number.isSafeInteger(cents)) throw new Error("Ticket amount is too large");
  return { label: fare, scans, cents, recorded: false };
}

export function previousDate(date: string) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export function ticketValue(day: SparkUsageDay, before = "24:00") {
  const lines = new Map<string, ScanValue>();
  let cents = 0, counted = 0, total = 0;
  let recorded: boolean | undefined;
  for (const interval of day.intervals) {
    if (interval.time >= before) continue;
    for (const group of interval.groups) total += group.scans;
    for (const value of interval.values ?? []) {
      if (recorded !== undefined && recorded !== value.recorded) throw new Error("Inconsistent ticket values");
      recorded = value.recorded;
      const line = lines.get(value.label) ?? { ...value, scans: 0, cents: 0 };
      line.scans += value.scans;
      line.cents += value.cents;
      lines.set(value.label, line);
      counted += value.scans;
      cents += value.cents;
    }
  }
  if (!Number.isSafeInteger(cents) || counted > total) throw new Error("Invalid ticket total");
  return { cents, counted, total, recorded, lines: [...lines.values()].sort((a,b) => b.cents - a.cents) };
}
