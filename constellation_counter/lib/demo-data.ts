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
  const offset = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  }).formatToParts(noon).find((part) => part.type === "timeZoneName")!.value.slice(3);
  return new Date(date + "T" + time + ":00" + offset).toISOString();
}

export function makeDemoReport(date: string) {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const seed = Number(date.replaceAll("-", ""));
  const weekend = day === 0 || day === 6;
  const admissions = (weekend ? 1440 : 860) + (seed * 73 % 331);
  const repeatEntries = Math.round(admissions * 0.06);
  const admissionsByType = [
    { type: "Adult", sold: Math.floor(admissions * 0.32) },
    { type: "Child", sold: Math.floor(admissions * 0.22) },
    { type: "Student", sold: Math.floor(admissions * 0.04) },
    { type: "Senior", sold: Math.floor(admissions * 0.06) },
    { type: "Family package", sold: Math.floor(admissions * 0.035) },
  ];

  const arrivals: number[] = [];
  const departures = Array<number>(28).fill(0);
  const weights = Array.from({ length: 25 }, (_, quarter) => {
    const morning = Math.exp(-((quarter - (weekend ? 9 : 6)) ** 2) / 29);
    const afternoon = Math.exp(-((quarter - 18) ** 2) / 24);
    const schoolGroup = (day === 2 || day === 4) && quarter === 4 ? 1.25 : 0;
    return 0.12 + morning + (weekend ? 0.85 : 0.5) * afternoon + schoolGroup;
  });
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let weightSoFar = 0;
  let allocated = 0;
  weights.forEach((weight, quarter) => {
    weightSoFar += weight;
    const totalArrivals = Math.round(admissions * weightSoFar / totalWeight);
    const count = totalArrivals - allocated;
    allocated = totalArrivals;
    arrivals.push(count);

    const shortVisit = Math.floor(count * 0.2);
    const typicalVisit = Math.floor(count * 0.55);
    departures[Math.min(27, quarter + 4)] += shortVisit;
    departures[Math.min(27, quarter + 8)] += typicalVisit;
    departures[Math.min(27, quarter + 11)] += count - shortVisit - typicalVisit;
  });

  let occupancy = 0;
  const records = [];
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
      sold: admissionsByType.reduce((sum, item) => sum + item.sold, 0),
      byType: admissionsByType,
      admissionScans: admissions,
    },
    records,
  };
}

export type DemoReport = ReturnType<typeof makeDemoReport>;
