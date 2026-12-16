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
  const intervalMinutes = input.trafficIntervalMinutes === undefined ? 15 : input.trafficIntervalMinutes;
  if (intervalMinutes !== 15 && intervalMinutes !== 60) throw new Error("Invalid visitor interval length");
  const intervalDuration = intervalMinutes * 60_000;
  const collectedAt = input.collectedAt;
  const today = liveDate(now);
  const time = calgaryClock.format(now);
  if (input.schemaVersion !== 1 || input.date !== date || typeof collectedAt !== "string" ||
    !Number.isFinite(Date.parse(collectedAt)) || Date.parse(collectedAt) > +now + 120_000 ||
    liveDate(new Date(collectedAt)) < date || !Array.isArray(input.traffic) ||
    !Array.isArray(input.ticketRows) || input.traffic.length > 420 / intervalMinutes || input.ticketRows.length > 50_000) {
    throw new Error("Invalid live report");
  }

  const offset = new Intl.DateTimeFormat("en-CA", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(date + "T18:00:00Z")).find((part) => part.type === "timeZoneName")!.value.slice(3);
  // Valido cada intervalo antes de mostrar los datos de Spark
  const records: LiveAttendance[] = input.traffic.map((row) => {
    if (!row || typeof row.time !== "string" || !interval.test(row.time) ||
      (intervalMinutes === 60 && !row.time.endsWith(":00")) ||
      !validCount(row.entrants) || !validCount(row.exits)) throw new Error("Invalid visitor interval");
    const startsAt = new Date(date + "T" + row.time + ":00" + offset).toISOString();
    if (Date.parse(startsAt) + intervalDuration > +now) throw new Error("Unfinished visitor interval");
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
    expected += intervalDuration;
  }

  const ticketRows = input.ticketRows as Omit<SparkUsageRow, "AccessCode">[];
  if (ticketRows.some((row) => !row || typeof row.ScanTime !== "string" ||
    !row.ScanTime.startsWith(date + " ") || !interval.test(row.ScanTime.slice(11, 16)) ||
    typeof row.ReportGroup !== "string" || !validCount(row.Qty) ||
    Date.parse(row.ScanTime.replace(" ", "T") + offset) + 900_000 > +now)) {
    throw new Error("Invalid ticket interval");
  }
  const collected = calgaryClock.format(new Date(collectedAt));
  const cutoff = liveDate(new Date(collectedAt)) > date || collected >= "16:00" ? "16:00"
    : collected.slice(0, 3) + String(Math.floor(Number(collected.slice(3)) / 15) * 15).padStart(2, "0");
  const ticketCutoff = input.ticketCutoff ?? cutoff;
  if (typeof ticketCutoff !== "string" || (ticketCutoff !== "16:00" && !interval.test(ticketCutoff)) ||
      ticketCutoff > cutoff || ticketRows.some(row => row.ScanTime.slice(11, 16) >= ticketCutoff)) {
    throw new Error("Invalid ticket cutoff");
  }
  const ticketScans = summarizeSparkUsage(ticketRows)[0] ?? sparkUsageDay(date, []);
  const entrants = records.reduce((sum, row) => sum + row.entrants, 0);
  const exits = records.reduce((sum, row) => sum + row.exits, 0);
  if (!validCount(entrants) || !validCount(exits)) throw new Error("Invalid visitor totals");

  const opening = +new Date(date + "T09:00:00" + offset);
  const closing = +new Date(date + "T16:00:00" + offset);
  const closed = date < today || (date === today && time >= "16:30");
  // Doy el mismo margen de 15 minutos para recibir la lectura de cada puerta
  const through = Math.min(+now - (closed ? 0 : 900_000), closing);
  const expectedCount = Math.max(0, Math.floor((through - opening) / intervalDuration));
  return {
    source: "live" as const, date, timeZone, intervalMinutes, records, ticketScans, collectedAt, ticketCutoff,
    delayed: !closed && +now - Date.parse(collectedAt) > 20 * 60_000,
    incompleteAttendance: records.filter((row) => Date.parse(row.startsAt) + intervalDuration <= through).length < expectedCount,
    summary: { entrants, exits, estimatedOccupancy: records.at(-1)?.occupancy ?? null },
  };
}

export type LiveReport = ReturnType<typeof liveReport>;

