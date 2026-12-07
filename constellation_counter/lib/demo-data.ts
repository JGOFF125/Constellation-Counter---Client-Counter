import { makeDemoTicketScans } from "./demo-ticket-scans.ts";
import footfall from "../data/melbourne-footfall.json" with { type: "json" };

export const timeZone = "America/Edmonton";
export const demoCollection = "demoDailyReports";

const calgaryDate = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function demoDate(now = new Date()) {
  return addDays(calgaryDate.format(now), -1);
}

export function addDays(date: string, days: number) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function isReportDate(date: string) {
  return /^20\d{2}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date + "T00:00:00Z"))
    && addDays(date, 0) === date;
}

function calgaryTimestamp(date: string, time: string) {
  const noon = new Date(date + "T18:00:00Z");
  // Tomo en cuenta el horario de verano de Calgary
  const offset = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  }).formatToParts(noon).find((part) => part.type === "timeZoneName")!.value.slice(3);
  return new Date(date + "T" + time + ":00" + offset).toISOString();
}

function hourlyProfile(weekend: boolean) {
  const samples = Array.from({ length: 7 }, () => [] as number[]);
  for (const [date, hour, count] of footfall.rows as [string, number, number][]) {
    const day = new Date(date + "T00:00:00Z").getUTCDay();
    if ((day === 0 || day === 6) === weekend) samples[hour - 9].push(count);
  }

  return samples.map((counts) => {
    const sorted = counts.sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return (sorted[middle] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2;
  });
}

const weekdayFootfall = hourlyProfile(false);
const weekendFootfall = hourlyProfile(true);

export function makeDemoReport(date: string) {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const seed = Number(date.replaceAll("-", ""));
  const weekend = day === 0 || day === 6;
  // I use Spark's annual attendance to set the overall scale
  const admissions = (weekend ? 1450 : 970) + (seed * 73 % 301) - 150;
  const repeatEntries = Math.round(admissions * 0.06);
  const ticketCategories = [
    { type: "Paid admissions", sold: Math.floor(admissions * 0.72) },
    { type: "Comp admissions", sold: Math.floor(admissions * 0.05) },
    { type: "Memberships", sold: Math.floor(admissions * 0.19) },
  ];

  const arrivals: number[] = [];
  const departures = Array<number>(28).fill(0);
  const weights = Array.from({ length: 25 }, (_, quarter) => {
    const morning = Math.exp(-((quarter - (weekend ? 9 : 6)) ** 2) / 29);
    const afternoon = Math.exp(-((quarter - 18) ** 2) / 24);
    const schoolGroup = (day === 2 || day === 4) && quarter === 4 ? 1.25 : 0;
    return 0.12 + morning + (weekend ? 0.85 : 0.5) * afternoon + schoolGroup;
  });
  // I use the sensor readings for the shape of the day
  const profile = weekend ? weekendFootfall : weekdayFootfall;
  const observedWeights = weights.map((_, quarter) => profile[Math.floor(quarter / 4)]);
  const observedTotal = observedWeights.reduce((sum, weight) => sum + weight, 0);
  const modeledTotal = weights.reduce((sum, weight) => sum + weight, 0);
  let weightSoFar = 0;
  let allocated = 0;
  weights.forEach((weight, quarter) => {
    weightSoFar += 0.6 * weight / modeledTotal + 0.4 * observedWeights[quarter] / observedTotal;
    const totalArrivals = Math.round(admissions * weightSoFar);
    const count = totalArrivals - allocated;
    allocated = totalArrivals;
    arrivals.push(count);

    // Reparto las salidas según cuánto dura cada visita
    const shortVisit = Math.floor(count * 0.2);
    const typicalVisit = Math.floor(count * 0.55);
    departures[Math.min(27, quarter + 4)] += shortVisit;
    departures[Math.min(27, quarter + 8)] += typicalVisit;
    departures[Math.min(27, quarter + 11)] += count - shortVisit - typicalVisit;
  });

  let occupancy = 0;
  const records = [];
  // Sumo entradas y resto salidas para ver cuántos quedan
  for (let quarter = 0; quarter < 28; quarter++) {
    const time = String(9 + Math.floor(quarter / 4)).padStart(2, "0") + ":" +
      String(quarter % 4 * 15).padStart(2, "0");
    const reentries = Math.round(repeatEntries * (quarter + 1) / 28) - Math.round(repeatEntries * quarter / 28);
    const entrants = (arrivals[quarter] ?? 0) + reentries;
    const exits = departures[quarter] + reentries;
    occupancy += entrants - exits;
    records.push({ time, startsAt: calgaryTimestamp(date, time), entrants, exits, occupancy });
  }

  return {
    schemaVersion: 1 as const,
    source: "synthetic" as const,
    date,
    timeZone,
    intervalMinutes: 15,
    sensor: { siteCode: "DEMO-SPARK", location: "Main entrance" },
    summary: {
      entrants: admissions + repeatEntries,
      exits: admissions + repeatEntries,
      peakOccupancy: Math.max(...records.map((record) => record.occupancy)),
      estimatedOccupancyAtClose: occupancy,
    },
    tickets: {
      sold: ticketCategories.reduce((sum, item) => sum + item.sold, 0),
      byType: ticketCategories,
      admissionScans: admissions,
    },
    records,
    ticketScans: makeDemoTicketScans(date, records),
  };
}

export type DemoReport = ReturnType<typeof makeDemoReport>;
