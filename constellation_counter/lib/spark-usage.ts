import { parse } from "csv-parse/browser/esm/sync";

type GroupCount = { group: string; scans: number };
type MutableDay = { scans: number; groups: Map<string, number>; intervals: Map<string, Map<string, number>> };

const requiredColumns = ["ScanTime", "AccessCode", "AccessCodeName", "ReportGroup", "Qty"];
const intervalStart = /^(20\d{2}-\d{2}-\d{2})[ T]((?:[01]\d|2[0-3]):(?:00|15|30|45)):00(?:\.0{1,7})?$/;

export function parseSparkUsage(csv: string) {
  const [header, ...rows] = parse(csv, { bom: true, skip_empty_lines: true, trim: true });
  if (!header || new Set(header).size !== header.length || requiredColumns.some((column) => !header.includes(column))) {
    throw new Error("Choose the Spark CSV export with ScanTime, AccessCode, AccessCodeName, ReportGroup and Qty");
  }
  if (!rows.length) throw new Error("This export has no ticket scan rows");

  const timeIndex = header.indexOf("ScanTime");
  const groupIndex = header.indexOf("ReportGroup");
  const qtyIndex = header.indexOf("Qty");
  const days = new Map<string, MutableDay>();

  for (const [index, row] of rows.entries()) {
    // I keep ScanTime as exported because the view doesn't include a time zone
    const match = intervalStart.exec(row[timeIndex].trim());
    const date = match?.[1];
    const time = match?.[2];
    const dayStart = new Date(date + "T00:00:00Z");
    const group = row[groupIndex].trim();
    const quantity = row[qtyIndex].trim();
    const scans = Number(quantity);
    if (!date || !time || !Number.isFinite(+dayStart) || dayStart.toISOString().slice(0, 10) !== date ||
        !group || !/^\d+$/.test(quantity) || !Number.isSafeInteger(scans)) {
      throw new Error(`Invalid interval, report group or scan count on CSV record ${index + 2}`);
    }

    const day = days.get(date) ?? { scans: 0, groups: new Map(), intervals: new Map() };
    if (!Number.isSafeInteger(day.scans + scans)) throw new Error("The daily scan count is too large");
    day.scans += scans;
    day.groups.set(group, (day.groups.get(group) ?? 0) + scans);
    const interval = day.intervals.get(time) ?? new Map<string, number>();
    interval.set(group, (interval.get(group) ?? 0) + scans);
    day.intervals.set(time, interval);
    days.set(date, day);
  }

  function groupCounts(counts: Map<string, number>): GroupCount[] {
    return [...counts].sort(([a], [b]) => a.localeCompare(b, "en-CA"))
      .map(([group, scans]) => ({ group, scans }));
  }

  return [...days.keys()].sort().reverse().map((date) => {
    const day = days.get(date)!;
    return {
      date,
      scans: day.scans,
      groups: groupCounts(day.groups),
      intervals: [...day.intervals.keys()].sort().reverse()
        .map((time) => ({ time, groups: groupCounts(day.intervals.get(time)!) })),
    };
  });
}

export type SparkUsageDay = ReturnType<typeof parseSparkUsage>[number];
