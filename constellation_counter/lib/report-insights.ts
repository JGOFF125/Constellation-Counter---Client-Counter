import type { LiveAttendance } from "./live-report";
import { sparkUsageDay, type SparkUsageDay } from "./spark-usage-report.ts";

const groupNames: Readonly<Record<string, string>> = {
  "ADM-PAID": "Paid admissions",
  "ADM-COMP": "Complimentary admissions",
  MEMBERSHIP: "Memberships",
  SCHOOL: "School",
  DOME: "Dome",
  CONNECTIONS: "Connections",
  BIRTHDAY: "Birthday",
  GROUP: "Group",
  CAMP: "Camp",
  FACILITY: "Facility",
  SPONSOR: "Sponsor",
};

export function groupName(group: string) {
  return Object.hasOwn(groupNames, group) ? groupNames[group] : group;
}

export function count(n: number | null) {
  return n === null ? "—" : n.toLocaleString("en-CA");
}

export function share(n: number, total: number) {
  if (!total) return "—";
  const pct = 100 * n / total;
  if (n && pct < 0.1) return "<0.1%";
  return pct.toLocaleString("en-CA", { maximumFractionDigits: 1 }) + "%";
}

export type SortOrder = "most" | "fewest" | "name";
export function rankedGroups(day: SparkUsageDay, order: SortOrder) {
  return day.groups.toSorted((a, b) => {
    const delta = order === "name" ? 0 : order === "most" ? b.scans - a.scans : a.scans - b.scans;
    return delta || groupName(a.group).localeCompare(groupName(b.group), "en-CA") || a.group.localeCompare(b.group);
  });
}

export function pieSlices(day: SparkUsageDay) {
  const groups = rankedGroups(day, "most").filter(row => row.scans > 0);
  const main = groups.length > 5 ? groups.slice(0, 4) : groups;
  const slices = main.map(row => ({ label: groupName(row.group), scans: row.scans }));
  if (main.length < groups.length) {
    slices.push({ label: `Other (${groups.length - main.length} types)`, scans: groups.slice(4).reduce((sum, g) => sum + g.scans, 0) });
  }
  return slices;
}

export function ticketSelection(day: SparkUsageDay, group: string) {
  if (!group) return day;
  const intervals = day.intervals.map(row => ({
    time: row.time, groups: row.groups.filter(g => g.group === group),
  })).filter(row => row.groups.length);
  return sparkUsageDay(day.date, intervals, [group]);
}

export function ticketTrend(day: SparkUsageDay, group: string) {
  // Si hay registros del intervalo pero ninguno de este tipo, no hubo escaneos de ese tipo
  return day.intervals.map(({ time, groups }) => ({
    time, values: [groups.reduce((sum, g) => !group || g.group === group ? sum + g.scans : sum, 0)],
  })).sort((a, b) => a.time.localeCompare(b.time));
}

export function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export function endTime(time: string, interval: number) {
  const end = minutes(time) + interval;
  return [Math.floor(end / 60), end % 60].map(n => String(n).padStart(2, "0")).join(":");
}

export function hourlyRows(records: LiveAttendance[]) {
  // Solo armo horas completas con los cuatro intervalos de la demo
  return records.flatMap((row, i) => {
    if (!row.time.endsWith(":00")) return [];
    const hour = records.slice(i, i + 4);
    if (hour.length !== 4 || hour.some((r, j) => minutes(r.time) !== minutes(row.time) + j * 15)) return [];
    return [{
      ...row, entrants: hour.reduce((sum, r) => sum + r.entrants, 0),
      exits: hour.reduce((sum, r) => sum + r.exits, 0), occupancy: hour[3].occupancy,
    }];
  });
}

export function peak<T>(rows: T[], value: (row: T) => number | null) {
  return rows.reduce<T | undefined>((best, row) =>
    (value(row) ?? 0) > (best ? value(best) ?? 0 : 0) ? row : best, undefined);
}

// Dejo el hueco entre lecturas para que no se confunda con un cero
export function mapSlots<T extends { time: string }>(points: T[], interval: number) {
  if (!points.length || (interval !== 15 && interval !== 60)) return [];
  const byTime = new Map(points.map(row => [row.time, row]));
  const start = points[0].time;
  const span = minutes(points.at(-1)!.time) - minutes(start);
  return Array.from({ length: 1 + Math.floor(span / interval) }, (_, i) => {
    const time = endTime(start, i * interval);
    return { time, row: byTime.get(time) };
  });
}
