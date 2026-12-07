import { addDays, demoDate, isReportDate, timeZone } from "./demo-data.ts";
import { sparkUsageDay, summarizeSparkUsage, type SparkUsageRow } from "./spark-usage-report.ts";

const interval = /^(?:09|1[0-5]):(?:00|15|30|45)$/;
const calgaryClock = new Intl.DateTimeFormat("en-GB", {
  timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export type LiveAttendance = {
  time: string;
  startsAt: string;
  entrants: number;
  exits: number;
  occupancy: number | null;
};

export function liveDate(now = new Date()) {
  return addDays(demoDate(now), 1);
}

function validCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function liveReport(payload: unknown, date: string, now = new Date()) {
  if (!isReportDate(date) || !payload || typeof payload !== "object") throw new Error("Invalid live report");
  const input = payload as Record<string, unknown>;
  const collectedAt = input.collectedAt;
  const today = liveDate(now);
  const time = calgaryClock.format(now);
  if (input.schemaVersion !== 1 || input.date !== date || typeof collectedAt !== "string" ||
    !Number.isFinite(Date.parse(collectedAt)) || Date.parse(collectedAt) > +now + 120_000 ||
    liveDate(new Date(collectedAt)) < date || !Array.isArray(input.traffic) ||
    !Array.isArray(input.ticketRows) || input.traffic.length > 28 || input.ticketRows.length > 50_000) {
    throw new Error("Invalid live report");
  }

  const offset = new Intl.DateTimeFormat("en-CA", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(date + "T18:00:00Z")).find((part) => part.type === "timeZoneName")!.value.slice(3);
  // Valido cada intervalo antes de mostrar los datos de Spark
  const records: LiveAttendance[] = input.traffic.map((row) => {
    if (!row || typeof row.time !== "string" || !interval.test(row.time) ||
      !validCount(row.entrants) || !validCount(row.exits)) throw new Error("Invalid visitor interval");
    const startsAt = new Date(date + "T" + row.time + ":00" + offset).toISOString();
    if (Date.parse(startsAt) + 900_000 > +now) throw new Error("Unfinished visitor interval");
    return { time: row.time, startsAt, entrants: row.entrants, exits: row.exits, occupancy: null };
  }).sort((a, b) => a.time.localeCompare(b.time));
  if (new Set(records.map((row) => row.time)).size !== records.length) throw new Error("Duplicate visitor interval");

  let occupancy = validCount(input.openingOccupancy) ? input.openingOccupancy : null;
  let expected = +new Date(date + "T09:00:00" + offset);
  for (const row of records) {
    if (+new Date(row.startsAt) !== expected) occupancy = null;
    if (occupancy !== null) {
      const estimate: number = occupancy + row.entrants - row.exits;
      occupancy = validCount(estimate) ? estimate : null;
    }
    row.occupancy = occupancy;
    expected += 900_000;
  }

  const ticketRows = input.ticketRows as Pick<SparkUsageRow, "ScanTime" | "ReportGroup" | "Qty">[];
  if (ticketRows.some((row) => !row || typeof row.ScanTime !== "string" ||
    !row.ScanTime.startsWith(date + " ") || !interval.test(row.ScanTime.slice(11, 16)) ||
    typeof row.ReportGroup !== "string" || !validCount(row.Qty) ||
    Date.parse(row.ScanTime.replace(" ", "T") + offset) + 900_000 > +now)) {
    throw new Error("Invalid ticket interval");
  }
  const ticketScans = summarizeSparkUsage(ticketRows)[0] ?? sparkUsageDay(date, []);
  const entrants = records.reduce((sum, row) => sum + row.entrants, 0);
  const exits = records.reduce((sum, row) => sum + row.exits, 0);
  if (!validCount(entrants) || !validCount(exits)) throw new Error("Invalid visitor totals");

  const finalInterval = date + "T15:45:00" + offset;
  const closed = date < today || (date === today && time >= "16:30");
  const through = Math.min(+now, +new Date(finalInterval) + 900_000);
  const expectedCount = Math.max(0, Math.min(28, Math.floor((through - +new Date(date + "T09:00:00" + offset)) / 900_000)));
  return {
    source: "live" as const, date, timeZone, records, ticketScans, collectedAt,
    delayed: !closed && +now - Date.parse(collectedAt) > 20 * 60_000,
    incompleteAttendance: records.length < Math.max(0, expectedCount - (closed ? 0 : 1)),
    summary: { entrants, exits, estimatedOccupancy: records.at(-1)?.occupancy ?? null },
  };
}

export type LiveReport = ReturnType<typeof liveReport>;

