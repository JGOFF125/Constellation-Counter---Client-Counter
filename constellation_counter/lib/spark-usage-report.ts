export type SparkUsageRow = {
  ScanTime: string;
  AccessCode: number;
  AccessCodeName: string;
  ReportGroup: string;
  Qty: number;
};

type GroupCount = { group: string; scans: number };

export type SparkUsageDay = {
  date: string;
  scans: number;
  groups: GroupCount[];
  intervals: { time: string; groups: GroupCount[] }[];
};

const intervalStart = /^(20\d{2}-\d{2}-\d{2})[ T]((?:[01]\d|2[0-3]):(?:00|15|30|45)):00(?:\.0{1,7})?$/;

function groupCounts(counts: Map<string, number>): GroupCount[] {
  return [...counts].sort(([a], [b]) => a.localeCompare(b, "en-CA"))
    .map(([group, scans]) => ({ group, scans }));
}

export function sparkUsageDay(
  date: string,
  intervals: SparkUsageDay["intervals"],
  groups: readonly string[] = [],
): SparkUsageDay {
  let total = 0;
  const counts = new Map(groups.map((group) => [group, 0]));
  for (const { groups: intervalGroups } of intervals) {
    for (const { group, scans } of intervalGroups) {
      total += scans;
      counts.set(group, (counts.get(group) ?? 0) + scans);
    }
  }
  if (!Number.isSafeInteger(total)) throw new Error("The daily scan count is too large");
  return { date, scans: total, groups: groupCounts(counts), intervals };
}

export function summarizeSparkUsage(rows: Iterable<Pick<SparkUsageRow, "ScanTime" | "ReportGroup" | "Qty">>) {
  // Agrupo por día, intervalo y categoría
  const days = new Map<string, Map<string, Map<string, number>>>();
  let record = 1;
  for (const { ScanTime, ReportGroup, Qty } of rows) {
    record += 1;
    // I keep ScanTime as exported because the view doesn't include a time zone
    const match = intervalStart.exec(ScanTime.trim());
    const date = match?.[1];
    const time = match?.[2];
    const dayStart = new Date(date + "T00:00:00Z");
    const group = ReportGroup.trim();
    if (!date || !time || !Number.isFinite(+dayStart) || dayStart.toISOString().slice(0, 10) !== date ||
        !group || !Number.isSafeInteger(Qty) || Qty < 0) {
      throw new Error(`Invalid interval, report group or scan count on data record ${record}`);
    }

    const day = days.get(date) ?? new Map();
    const interval = day.get(time) ?? new Map();
    interval.set(group, (interval.get(group) ?? 0) + Qty);
    day.set(time, interval);
    days.set(date, day);
  }

  return [...days.keys()].sort().reverse().map((date) => {
    const day = days.get(date)!;
    const intervals = [...day.keys()].sort().reverse()
      .map((time) => ({ time, groups: groupCounts(day.get(time)!) }));
    return sparkUsageDay(date, intervals);
  });
}
